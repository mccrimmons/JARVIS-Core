import { FormEvent, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Volume2, VolumeX } from 'lucide-react';
import { useJarvisStore } from '../../state/useJarvisStore';
import { HudPanel } from './HudPanel';

function resampleToPcm16(input: Float32Array, sourceRate: number, targetRate = 16000): Int16Array {
  if (!Number.isFinite(sourceRate) || sourceRate <= 0 || !Number.isFinite(targetRate) || targetRate <= 0) {
    throw new Error('Invalid audio sample rate');
  }
  if (input.length === 0) return new Int16Array(0);

  const ratio = sourceRate / targetRate;
  const outputLength = Math.floor(input.length / ratio);
  const output = new Int16Array(outputLength);

  // A windowed-sinc low-pass filter removes frequencies that would alias
  // when reducing the microphone stream to the 16 kHz Assist input rate.
  const cutoff = Math.min(1, targetRate / sourceRate);
  const radius = 16 / cutoff;
  const sinc = (value: number) => {
    if (Math.abs(value) < 1e-8) return 1;
    const angle = Math.PI * value;
    return Math.sin(angle) / angle;
  };

  for (let i = 0; i < outputLength; i++) {
    const centre = i * ratio;
    const first = Math.max(0, Math.ceil(centre - radius));
    const last = Math.min(input.length - 1, Math.floor(centre + radius));
    let weighted = 0;
    let weightTotal = 0;

    for (let sampleIndex = first; sampleIndex <= last; sampleIndex++) {
      const distance = sampleIndex - centre;
      const windowPosition = distance / radius;
      const window = 0.5 * (1 + Math.cos(Math.PI * windowPosition));
      const weight = cutoff * sinc(cutoff * distance) * window;
      weighted += input[sampleIndex] * weight;
      weightTotal += weight;
    }

    const sample = weightTotal === 0 ? 0 : weighted / weightTotal;
    const clipped = Math.max(-1, Math.min(1, sample));
    output[i] = Math.round(clipped * (clipped < 0 ? 32768 : 32767));
  }

  return output;
}


export function ConversationPanel() {
  const { state, sendMessage, toggleMic, toggleTts, confirmHaAction, setVoicePipelineState, reportVoiceError } = useJarvisStore();
  const { messages, voice, backend } = state;
  const [input, setInput] = useState('');
  const [provider, setProvider] = useState<'auto' | 'local' | 'cloud'>('auto');
  const [cloudModels, setCloudModels] = useState<Array<{ id: string; name: string; free: boolean }>>([]);
  const [cloudModel, setCloudModel] = useState('');
  const [cloudModelsStatus, setCloudModelsStatus] = useState('Loading cloud models...');

  useEffect(() => {
    const url = new URL('./api/openrouter/models', document.baseURI);
    fetch(url)
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('OpenRouter model list unavailable')))
      .then((result: { configured: boolean; items: Array<{ id: string; name: string; free: boolean }> }) => {
        setCloudModels(result.items ?? []);
        setCloudModel((current) => current || result.items?.[0]?.id || '');
        setCloudModelsStatus(result.configured ? 'OpenRouter models loaded' : 'OpenRouter API key not configured');
      })
      .catch(() => setCloudModelsStatus('Could not load OpenRouter models'));
  }, []);
  const feedRef = useRef<HTMLDivElement>(null);

  const lastSpokenId = useRef<string | null>([...messages].reverse().find((message) => message.role === 'assistant')?.id ?? null);
  const speechContext = useRef<AudioContext | null>(null);
  const speechSource = useRef<AudioBufferSourceNode | null>(null);

  const unlockSpeechAudio = () => {
    if (!window.AudioContext) return;
    if (!speechContext.current || speechContext.current.state === 'closed') {
      speechContext.current = new window.AudioContext();
    }
    if (speechContext.current.state === 'suspended') {
      void speechContext.current.resume().catch((error) => {
        console.warn('JARVIS audio context could not resume:', error);
      });
    }
  };

  useEffect(() => {
    if (!voice.micActive) return;
    let active = true;
    let stream: MediaStream | null = null;
    let context: AudioContext | null = null;
    let processor: ScriptProcessorNode | null = null;
    let silentOutput: GainNode | null = null;
    let stopTimer: ReturnType<typeof setTimeout> | null = null;
    const chunks: Float32Array[] = [];
    const preRoll: Float32Array[] = [];
    let preRollSamples = 0;
    let capturedSamples = 0;
    let voicedSamples = 0;
    let silentSamples = 0;
    let speechDetected = false;
    let stopRequested = false;
    const maxRecordingSeconds = 30;
    const silenceSeconds = 0.85;
    const preRollSeconds = 0.3;
    const minSpeechSeconds = 0.25;
    const speechThreshold = 0.01;

    const stopCapture = () => {
      if (stopRequested) return;
      stopRequested = true;
      toggleMic();
    };

    const start = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        if (!active) { stream.getTracks().forEach((track) => track.stop()); return; }
        context = speechContext.current && speechContext.current.state !== 'closed'
          ? speechContext.current
          : new AudioContext();
        speechContext.current = context;
        await context.resume();
        const source = context.createMediaStreamSource(stream);
        processor = context.createScriptProcessor(4096, 1, 1);
        const maxSamples = Math.floor(context.sampleRate * maxRecordingSeconds);
        const preRollLimit = Math.floor(context.sampleRate * preRollSeconds);
        const silenceLimit = Math.floor(context.sampleRate * silenceSeconds);
        const minSpeechSamples = Math.floor(context.sampleRate * minSpeechSeconds);

        processor.onaudioprocess = (event) => {
          if (!active || stopRequested) return;
          const frame = new Float32Array(event.inputBuffer.getChannelData(0));
          let energy = 0;
          for (let index = 0; index < frame.length; index++) energy += frame[index] * frame[index];
          const rms = Math.sqrt(energy / Math.max(1, frame.length));
          const voiced = rms >= speechThreshold;

          if (!speechDetected) {
            preRoll.push(frame);
            preRollSamples += frame.length;
            while (preRollSamples > preRollLimit && preRoll.length > 1) {
              preRollSamples -= preRoll.shift()!.length;
            }
            if (voiced) {
              speechDetected = true;
              chunks.push(...preRoll);
              capturedSamples = preRollSamples;
              voicedSamples += frame.length;
              preRoll.length = 0;
              preRollSamples = 0;
            }
          } else {
            chunks.push(frame);
            capturedSamples += frame.length;
            if (voiced) {
              voicedSamples += frame.length;
              silentSamples = 0;
            } else {
              silentSamples += frame.length;
            }
            if (silentSamples >= silenceLimit) stopCapture();
          }

          if (capturedSamples >= maxSamples) stopCapture();
        };

        source.connect(processor);
        // Keep ScriptProcessor active without routing live microphone audio to the speakers.
        silentOutput = context.createGain();
        silentOutput.gain.value = 0;
        processor.connect(silentOutput);
        silentOutput.connect(context.destination);
        stopTimer = setTimeout(stopCapture, maxRecordingSeconds * 1000);
      } catch (error) {
        reportVoiceError(error instanceof Error ? error.message : 'Microphone permission was denied.');
      }
    };

    void start();
    return () => {
      active = false;
      if (stopTimer) clearTimeout(stopTimer);
      if (processor) { processor.disconnect(); processor.onaudioprocess = null; }
      if (silentOutput) silentOutput.disconnect();
      if (stream) stream.getTracks().forEach((track) => track.stop());
      const rate = context?.sampleRate ?? 48000;
      // Keep the shared AudioContext alive for speech output after capture ends.

      if (!speechDetected || voicedSamples < Math.floor(rate * minSpeechSeconds)) {
        reportVoiceError("I didn't detect enough speech. Move closer to the microphone and try again.");
        return;
      }

      setVoicePipelineState('processing');
      try {
        const input = new Float32Array(capturedSamples);
        let inputOffset = 0;
        for (const chunk of chunks) {
          input.set(chunk, inputOffset);
          inputOffset += chunk.length;
        }
        const pcm = resampleToPcm16(input, rate);
        if (pcm.length === 0) throw new Error('The microphone recording was too short to process.');
        const url = new URL('./api/voice/transcribe?sample_rate=16000', document.baseURI);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 120000);
        fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: pcm.buffer as ArrayBuffer,
          signal: controller.signal,
        })
          .then(async (response) => {
            if (response.ok) return response.json();
            const body = await response.text();
            let detail = body;
            try {
              const parsed = JSON.parse(body) as { detail?: string };
              detail = parsed.detail || body;
            } catch {
              // Preserve plain-text errors returned by a proxy or older backend.
            }
            throw new Error(detail || 'Speech recognition failed.');
          })
          .then((result: { text?: string }) => {
            const transcript = result.text?.trim();
            if (!transcript) throw new Error('Whisper returned an empty transcript.');
            console.info('JARVIS voice capture transcribed:', {
              recordingSeconds: Number((capturedSamples / rate).toFixed(2)),
              voicedSeconds: Number((voicedSamples / rate).toFixed(2)),
              transcriptCharacters: transcript.length,
            });
            sendMessage(transcript, provider, cloudModel || undefined);
            setVoicePipelineState('idle');
          })
          .catch((error: unknown) => {
            reportVoiceError(error instanceof Error && error.name === 'AbortError'
              ? 'Speech recognition timed out. Please try again.'
              : error instanceof Error ? error.message : 'Speech recognition failed.');
          })
          .finally(() => clearTimeout(timeout));
      } catch (error) {
        reportVoiceError(error instanceof Error ? error.message : 'The microphone recording could not be processed.');
      }
    };
  }, [voice.micActive]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    const releaseAudio = (stop = true) => {
      const current = speechSource.current;
      if (!current) return;
      current.onended = null;
      if (stop) {
        try { current.stop(); } catch { /* The source may already have ended. */ }
      }
      current.disconnect();
      if (speechSource.current === current) speechSource.current = null;
    };

    // Stop any previous reply before starting another one.
    releaseAudio();

    const latest = [...messages].reverse().find((message) => message.role === 'assistant');
    if (!latest || !voice.ttsEnabled || latest.id === lastSpokenId.current) {
      return () => {
        active = false;
        controller.abort();
      };
    }

    const url = new URL('./api/voice/speak', document.baseURI);
    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: latest.content }),
      signal: controller.signal,
    })
      .then(async (response) => {
        if (response.ok) return response.blob();
        const body = await response.text();
        let detail = body;
        try {
          const parsed = JSON.parse(body) as { detail?: string };
          detail = parsed.detail || body;
        } catch {
          // Keep the response text when the server does not return JSON.
        }
        throw new Error(detail || 'Speech output failed');
      })
      .then(async (blob) => {
        if (!active) return;
        const audioContext = speechContext.current;
        if (!audioContext) {
          throw new Error('Audio playback is locked. Click Send or the microphone button once, then try again.');
        }
        if (audioContext.state !== 'running') await audioContext.resume();
        const audioBuffer = await audioContext.decodeAudioData(await blob.arrayBuffer());
        if (!active) return;

        const source = audioContext.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(audioContext.destination);
        speechSource.current = source;
        setVoicePipelineState('speaking');
        source.onended = () => {
          if (speechSource.current === source) {
            source.disconnect();
            speechSource.current = null;
          }
          if (active) setVoicePipelineState('idle');
        };
        source.start(0);
        lastSpokenId.current = latest.id;
        console.info('JARVIS speech playback started:', {
          mimeType: blob.type || 'unknown',
          bytes: blob.size,
          durationSeconds: Number(audioBuffer.duration.toFixed(2)),
          sampleRate: audioBuffer.sampleRate,
        });
      })
      .catch((error: unknown) => {
        if (!active || (error instanceof Error && error.name === 'AbortError')) return;
        const detail = error instanceof Error ? error.message : 'Unknown browser audio error';
        reportVoiceError(`Speech playback failed: ${detail}`);
        console.warn('JARVIS speech playback failed:', error);
      });

    return () => {
      active = false;
      controller.abort();
      releaseAudio();
    };
  }, [messages.length, voice.ttsEnabled]);

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [messages.length]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    unlockSpeechAudio();
    sendMessage(input, provider, cloudModel || undefined);
    setInput('');
  };

  return (
    <HudPanel
      title="Conversation & Voice"
      subtitle="Local Assistant Channel"
      badge={backend.mode}
      className="panel-conversation"
      headerRight={
        <div className="voice-controls-inline">
          <span className="voice-state-chip">
            {voice.pipelineState === 'error'
              ? 'VOICE ERROR'
              : voice.pipelineState !== 'idle'
                ? `VOICE ${voice.pipelineState.toUpperCase()}`
                : voice.micActive
                  ? 'LISTENING'
                  : voice.backendReady
                    ? 'VOICE READY'
                    : 'VOICE STANDBY'}
          </span>
          <button
            type="button"
            className={`hud-icon-btn ${voice.micActive ? 'is-armed' : ''}`}
            onClick={() => { unlockSpeechAudio(); toggleMic(); }}
            title="Start or stop microphone capture using Home Assistant Assist"
            aria-label="Toggle microphone"
          >
            {voice.micActive ? <Mic size={14} /> : <MicOff size={14} />}
          </button>
          <button
            type="button"
            className={`hud-icon-btn ${voice.ttsEnabled ? 'is-armed' : ''}`}
            onClick={toggleTts}
            title="Toggle spoken replies using the configured Home Assistant TTS engine"
            aria-label="Toggle voice output"
          >
            {voice.ttsEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
          </button>
        </div>
      }
    >
      <div ref={feedRef} className="chat-feed">
        {messages.map((msg) => (
          <div key={msg.id} className={`chat-bubble chat-role-${msg.role}`}>
            <div className="chat-bubble-meta">
              <span>
                {msg.role === 'user'
                  ? 'OPERATOR'
                  : msg.role === 'assistant'
                    ? 'J.A.R.V.I.S.'
                    : 'SYSTEM'}
              </span>
              <span>
                {msg.source === 'live' ? 'LIVE' : 'SIMULATED'} ·{' '}
                {new Date(msg.timestamp).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
            <p className="chat-bubble-text">{msg.content}</p>
          </div>
        ))}
      </div>

      {state.pendingAction && (
        <div className="ha-action-confirmation" role="alert">
          <p>JARVIS wants to {state.pendingAction.service.replace('_', ' ')} <strong>{(state.pendingAction.name || state.pendingAction.entity_id)}</strong>.</p>
          <button type="button" className="hud-mini-btn" onClick={() => confirmHaAction(state.pendingAction!.id, true)}>Confirm</button>
          <button type="button" className="hud-mini-btn" onClick={() => confirmHaAction(state.pendingAction!.id, false)}>Cancel</button>
        </div>
      )}

      <form
        className={`chat-input-row ${provider === 'cloud' ? 'is-cloud' : ''}`}
        onSubmit={handleSubmit}
        style={{
          display: 'flex',
          flex: '0 0 78px',
          flexDirection: 'column',
          gap: '8px',
          width: '100%',
          height: '78px',
          minHeight: '78px',
          minWidth: 0,
          margin: 0,
          padding: 0,
          overflow: 'visible',
          boxSizing: 'border-box',
        }}
      >
        <div
          className="chat-provider-controls"
          style={{
            display: 'flex',
            flex: '0 0 30px',
            alignItems: 'center',
            gap: '8px',
            width: '100%',
            height: '30px',
            minWidth: 0,
          }}
        >
        <select
          aria-label="JARVIS AI provider"
          className="hud-select"
          value={provider}
          onChange={(e) => setProvider(e.target.value as 'auto' | 'local' | 'cloud')}
        >
          <option value="auto">AUTO ROUTING</option>
          <option value="local">LOCAL OLLAMA</option>
          <option value="cloud">OPENROUTER</option>
        </select>
        {provider === 'cloud' && (
          <select
            aria-label="OpenRouter model"
            className="hud-select"
            value={cloudModel}
            onChange={(e) => setCloudModel(e.target.value)}
            disabled={cloudModels.length === 0}
            title={cloudModelsStatus}
          >
            {cloudModels.length === 0 ? <option value="">{cloudModelsStatus}</option> : cloudModels.map((model) => (
              <option key={model.id} value={model.id}>{model.name}{model.free ? ' · FREE' : ''}</option>
            ))}
          </select>
        )}
        </div>
        <div
          className="chat-message-controls"
          style={{
            display: 'flex',
            flex: '0 0 38px',
            alignItems: 'stretch',
            gap: '8px',
            width: '100%',
            height: '38px',
            minWidth: 0,
          }}
        >
          <input
            type="text"
            className="chat-input"
            placeholder="Message JARVIS..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            style={{
              display: 'block',
              flex: '1 1 0',
              width: 0,
              height: '38px',
              minHeight: '38px',
              minWidth: 0,
              boxSizing: 'border-box',
            }}
          />
          <button
            type="submit"
            className="chat-send-btn"
            disabled={!input.trim()}
            style={{
              display: 'inline-flex',
              flex: '0 0 94px',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              width: '94px',
              height: '38px',
              minHeight: '38px',
              minWidth: '94px',
              whiteSpace: 'nowrap',
              boxSizing: 'border-box',
              padding: '0 8px',
            }}
          >
            <Send size={14} />
            <span>Transmit</span>
          </button>
        </div>
      </form>
    </HudPanel>
  );
}
