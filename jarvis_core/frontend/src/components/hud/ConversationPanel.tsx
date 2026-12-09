import { FormEvent, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, Volume2, VolumeX } from 'lucide-react';
import { useJarvisStore } from '../../state/useJarvisStore';
import { HudPanel } from './HudPanel';

export function ConversationPanel() {
  const { state, sendMessage, toggleMic, toggleTts, confirmHaAction } = useJarvisStore();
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

  useEffect(() => {
    if (feedRef.current) {
      feedRef.current.scrollTop = feedRef.current.scrollHeight;
    }
  }, [messages.length]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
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
            {voice.backendReady
              ? `Voice: ${voice.pipelineState}`
              : voice.micActive
                ? 'MIC SIMULATED'
                : 'VOICE STANDBY'}
          </span>
          <button
            type="button"
            className={`hud-icon-btn ${voice.micActive ? 'is-armed' : ''}`}
            onClick={toggleMic}
            title="Voice input control (Whisper STT integration pending)"
            aria-label="Toggle microphone"
          >
            {voice.micActive ? <Mic size={14} /> : <MicOff size={14} />}
          </button>
          <button
            type="button"
            className={`hud-icon-btn ${voice.ttsEnabled ? 'is-armed' : ''}`}
            onClick={toggleTts}
            title="Voice output control (Piper TTS integration pending)"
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
          <p>JARVIS wants to {state.pendingAction.service.replace('_', ' ')} <strong>{state.pendingAction.entity_id}</strong>.</p>
          <button type="button" className="hud-mini-btn" onClick={() => confirmHaAction(state.pendingAction!.id, true)}>Confirm</button>
          <button type="button" className="hud-mini-btn" onClick={() => confirmHaAction(state.pendingAction!.id, false)}>Cancel</button>
        </div>
      )}

      <form
        className={`chat-input-row ${provider === 'cloud' ? 'is-cloud' : ''}`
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
