import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import {
  DOMAIN_MAP,
  NEURAL_DOMAINS,
  PERFORMANCE_PRESETS,
} from '../config/domains';
import { activityEngine } from '../services/activityEngine';
import {
  buildSimulatedPromptSequence,
  SIMULATION_SCENARIOS,
  triggerDomainPing,
} from '../services/simulationDriver';
import {
  getDefaultBackendWsUrl,
  JarvisWebSocketClient,
} from '../services/wsClient';
import {
  BackendConnectionStatus,
  ChatMessage,
  DomainId,
  DomainRuntimeState,
  JarvisEvent,
  NeuralPulse,
  NeuralSequence,
  OllamaStatus,
  PerformancePreset,
  TimelineEntry,
  VisualPerformanceSettings,
  VoiceControlState,
} from '../types/neural';

interface JarvisState {
  domains: Record<DomainId, DomainRuntimeState>;
  pulses: NeuralPulse[];
  activeSequence: NeuralSequence | null;
  timeline: TimelineEntry[];
  messages: ChatMessage[];
  ollama: OllamaStatus;
  backend: BackendConnectionStatus;
  voice: VoiceControlState;
  visualSettings: VisualPerformanceSettings;
  selectedDomainId: DomainId | null;
  autoSimulation: boolean;
  clientFps: number | null;
  pendingAction: { id: string; domain: string; service: string; entity_id: string; name?: string; service_data: Record<string, unknown> } | null;
}

type InternalAction =
  | { type: 'JARVIS_EVENT'; event: JarvisEvent }
  | { type: 'TICK_DECAY'; now: number }
  | { type: 'SELECT_DOMAIN'; domainId: DomainId | null }
  | { type: 'SELECT_MODEL'; modelName: string | null }
  | { type: 'UPDATE_VISUAL_SETTINGS'; patch: Partial<VisualPerformanceSettings> }
  | { type: 'APPLY_PRESET'; preset: PerformancePreset }
  | { type: 'TOGGLE_AUTO_SIMULATION' }
  | { type: 'SET_CLIENT_FPS'; fps: number }
  | { type: 'SET_VOICE'; patch: Partial<VoiceControlState> }
  | { type: 'SET_BACKEND_STATUS'; patch: Partial<BackendConnectionStatus> };

function createInitialDomains(): Record<DomainId, DomainRuntimeState> {
  const result = {} as Record<DomainId, DomainRuntimeState>;
  for (const domain of NEURAL_DOMAINS) {
    result[domain.id] = {
      id: domain.id,
      activation: 0,
      status: 'standby',
      currentTask: null,
      lastActiveAt: null,
      pulseCount: 0,
      source: 'simulated',
    };
  }
  return result;
}

const INITIAL_STATE: JarvisState = {
  domains: createInitialDomains(),
  pulses: [],
  activeSequence: null,
  timeline: [
    {
      id: 'init-0',
      timestamp: Date.now(),
      domainId: 'core',
      title: 'Control centre initialised',
      detail: 'Waiting for live backend telemetry. Simulation controls are available while disconnected.',
      source: 'simulated',
    },
  ],
  messages: [
    {
      id: 'welcome-1',
      role: 'system',
      content:
        'J.A.R.V.I.S. Control Centre ready. Connect the FastAPI backend for live telemetry, or use the clearly labelled simulation controls while developing.',
      timestamp: Date.now(),
      source: 'simulated',
    },
  ],
  ollama: {
    connectionState: 'disconnected',
    endpoint: null,
    availableModels: [],
    selectedModel: null,
    lastCheckedAt: null,
    note: 'Not connected — awaiting FastAPI backend for dynamic Ollama model discovery.',
  },
  backend: {
    wsState: 'disconnected',
    wsUrl: getDefaultBackendWsUrl(),
    mode: 'simulated',
    note: 'Backend offline — running local event simulation.',
  },
  voice: {
    micActive: false,
    ttsEnabled: false,
    pipelineState: 'idle',
    backendReady: false,
  },
  visualSettings: PERFORMANCE_PRESETS['balanced-1060'],
  selectedDomainId: null,
  autoSimulation: false,
  clientFps: null,
  pendingAction: null,
};

function jarvisReducer(state: JarvisState, action: InternalAction): JarvisState {
  switch (action.type) {
    case 'JARVIS_EVENT': {
      const ev = action.event;
      switch (ev.type) {
        case 'system.status':
          return {
            ...state,
            backend: { ...state.backend, ...ev.payload },
            domains: ev.payload.mode === 'live'
              ? Object.fromEntries(NEURAL_DOMAINS.map((domain) => [domain.id, {
                  ...state.domains[domain.id], activation: 0, status: 'standby' as const,
                  currentTask: null, source: 'live' as const,
                }])) as Record<DomainId, DomainRuntimeState>
              : state.domains,
          };

        case 'ollama.status':
          return {
            ...state,
            ollama: { ...state.ollama, ...ev.payload },
          };

        case 'domain.state': {
          const prev = state.domains[ev.payload.domainId];
          if (!prev) return state;
          return {
            ...state,
            domains: {
              ...state.domains,
              [ev.payload.domainId]: {
                ...prev,
                activation: ev.payload.activation,
                status: ev.payload.status,
                currentTask: ev.payload.currentTask,
                lastActiveAt: ev.timestamp,
                pulseCount: prev.pulseCount + 1,
                source: ev.source,
              },
            },
          };
        }

        case 'sequence.start':
          return {
            ...state,
            activeSequence: {
              id: ev.payload.sequenceId,
              title: ev.payload.title,
              trigger: ev.payload.trigger,
              startedAt: ev.timestamp,
              completedAt: null,
              status: 'running',
              steps: [],
              activeStepIndex: -1,
              source: ev.source,
            },
          };

        case 'sequence.step': {
          const { sequenceId, stepIndex, from, to, action: stepAction, durationMs = 850 } = ev.payload;
          const newPulse: NeuralPulse | null =
            from !== 'user' && from !== to
              ? {
                  id: `pulse-${ev.timestamp}-${Math.random().toString(36).slice(2, 6)}`,
                  from,
                  to,
                  color: DOMAIN_MAP[from === 'core' ? to : from]?.color ?? DOMAIN_MAP[to]?.color ?? '#00e5ff',
                  startedAt: ev.timestamp,
                  durationMs,
                  label: stepAction,
                  source: ev.source,
                }
              : null;

          const nextSeq =
            state.activeSequence && state.activeSequence.id === sequenceId
              ? {
                  ...state.activeSequence,
                  activeStepIndex: stepIndex,
                  steps: [
                    ...state.activeSequence.steps,
                    {
                      stepIndex,
                      from,
                      to,
                      action: stepAction,
                      timestamp: ev.timestamp,
                      source: ev.source,
                    },
                  ],
                }
              : state.activeSequence;

          return {
            ...state,
            activeSequence: nextSeq,
            pulses: newPulse ? [...state.pulses.slice(-18), newPulse] : state.pulses,
          };
        }

        case 'sequence.complete':
          return {
            ...state,
            activeSequence:
              state.activeSequence && state.activeSequence.id === ev.payload.sequenceId
                ? {
                    ...state.activeSequence,
                    status: 'completed',
                    completedAt: ev.timestamp,
                  }
                : state.activeSequence,
          };

        case 'timeline.log': {
          const entry: TimelineEntry = {
            id: `tl-${ev.timestamp}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: ev.timestamp,
            domainId: ev.payload.domainId,
            title: ev.payload.title,
            detail: ev.payload.detail,
            source: ev.source,
          };
          return {
            ...state,
            timeline: [entry, ...state.timeline].slice(0, 40),
          };
        }

        case 'chat.message':
          return {
            ...state,
            messages: [
              ...state.messages.slice(-50),
              {
                id: ev.payload.id,
                role: ev.payload.role,
                content: ev.payload.content,
                timestamp: ev.timestamp,
                source: ev.source,
                sequenceId: ev.payload.sequenceId,
              },
            ],
          };

        case 'ha.confirmation':
          return { ...state, pendingAction: ev.payload };
        case 'ha.action_result':
          return { ...state, pendingAction: null };
        case 'voice.state':
          return {
            ...state,
            voice: { ...state.voice, ...ev.payload },
          };

        default:
          return state;
      }
    }

    case 'TICK_DECAY': {
      const now = action.now;
      const activePulses = state.pulses.filter((p) => now - p.startedAt < p.durationMs + 120);
      let domainsChanged = false;
      const nextDomains = { ...state.domains };

      for (const domain of NEURAL_DOMAINS) {
        const d = nextDomains[domain.id];
        const floor = state.backend.mode === 'live' ? 0 : (domain.isHub ? 0.25 : 0.14);
        if (d.activation > floor + 0.005) {
          const nextActivation = Math.max(floor, d.activation - 0.032);
          const cooledDown = nextActivation <= floor + 0.03;
          nextDomains[domain.id] = {
            ...d,
            activation: nextActivation,
            status: cooledDown ? 'standby' : d.status,
            currentTask: cooledDown ? null : d.currentTask,
          };
          domainsChanged = true;
        }
      }

      if (!domainsChanged && activePulses.length === state.pulses.length) {
        return state;
      }
      return {
        ...state,
        domains: domainsChanged ? nextDomains : state.domains,
        pulses: activePulses,
      };
    }

    case 'SELECT_DOMAIN':
      return { ...state, selectedDomainId: action.domainId };

    case 'SELECT_MODEL':
      return {
        ...state,
        ollama: {
          ...state.ollama,
          selectedModel: action.modelName,
        },
      };

    case 'UPDATE_VISUAL_SETTINGS':
      return {
        ...state,
        visualSettings: {
          ...state.visualSettings,
          ...action.patch,
        },
      };

    case 'APPLY_PRESET':
      return {
        ...state,
        visualSettings: PERFORMANCE_PRESETS[action.preset],
      };

    case 'TOGGLE_AUTO_SIMULATION':
      return {
        ...state,
        autoSimulation: !state.autoSimulation,
      };

    case 'SET_CLIENT_FPS':
      return {
        ...state,
        clientFps: action.fps,
      };

    case 'SET_VOICE':
      return {
        ...state,
        voice: { ...state.voice, ...action.patch },
      };

    case 'SET_BACKEND_STATUS':
      return {
        ...state,
        backend: { ...state.backend, ...action.patch },
      };

    default:
      return state;
  }
}

interface JarvisContextValue {
  state: JarvisState;
  sendMessage: (content: string, provider?: 'auto' | 'local' | 'cloud', cloudModel?: string) => void;
  triggerScenario: (scenarioId: string) => void;
  pingDomain: (domainId: DomainId) => void;
  selectDomain: (domainId: DomainId | null) => void;
  selectModel: (modelName: string | null) => void;
  updateVisualSettings: (patch: Partial<VisualPerformanceSettings>) => void;
  applyPreset: (preset: PerformancePreset) => void;
  toggleAutoSimulation: () => void;
  toggleMic: () => void;
  toggleTts: () => void;
  attemptBackendConnect: () => void;
  reportClientFps: (fps: number) => void;
  confirmHaAction: (actionId: string, approved: boolean) => void;
  setVoicePipelineState: (pipelineState: VoiceControlState['pipelineState']) => void;
  reportVoiceError: (message: string) => void;
}

const JarvisContext = createContext<JarvisContextValue | null>(null);

export const JarvisProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, dispatch] = useReducer(jarvisReducer, INITIAL_STATE);
  const scenarioCursorRef = useRef(0);
  const wsClientRef = useRef<JarvisWebSocketClient | null>(null);

  // Subscribe to canonical event bus (fed by simulation now, FastAPI WS later)
  useEffect(() => {
    const unsubscribe = activityEngine.subscribe((event) => {
      dispatch({ type: 'JARVIS_EVENT', event });
    });
    return () => {
      unsubscribe();
      activityEngine.clearScheduled();
    };
  }, []);

  // Connect to JARVIS Core automatically. Simulation remains available when it is offline.
  useEffect(() => {
    const client = new JarvisWebSocketClient({
      url: getDefaultBackendWsUrl(),
      onStatusChange: (wsState, note) => {
        dispatch({ type: 'SET_BACKEND_STATUS', patch: { wsState, note } });
      },
    });
    wsClientRef.current = client;
    client.connect();
    return () => {
      client.disconnect();
      wsClientRef.current = null;
    };
  }, []);

  // Restore the shared conversation transcript from the backend's persistent store.
  useEffect(() => {
    const historyUrl = new URL('./api/history?conversation_id=default', document.baseURI);
    fetch(historyUrl)
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('History unavailable')))
      .then((result: { items?: Array<{ id: string; role: 'user' | 'assistant' | 'system'; content: string; timestamp: number }> }) => {
        (result.items ?? []).forEach((item) => {
          activityEngine.emit({
            type: 'chat.message',
            timestamp: item.timestamp,
            source: 'live',
            payload: { id: item.id, role: item.role, content: item.content },
          });
        });
      })
      .catch(() => {
        // A missing backend is normal while developing the frontend in simulation mode.
      });
  }, []);

  // Decay domain glow & prune completed signal pulses
  useEffect(() => {
    const timer = window.setInterval(() => {
      dispatch({ type: 'TICK_DECAY', now: Date.now() });
    }, 120);
    return () => window.clearInterval(timer);
  }, []);

  // Ambient simulation loop (only when backend is not live and autoSimulation is enabled)
  useEffect(() => {
    if (!state.autoSimulation || state.backend.mode === 'live') {
      return;
    }

    const runNextScenario = () => {
      const preset = SIMULATION_SCENARIOS[scenarioCursorRef.current % SIMULATION_SCENARIOS.length];
      scenarioCursorRef.current += 1;
      activityEngine.runSequence(preset.plan, 'simulated');
    };

    const initialTimer = window.setTimeout(runNextScenario, 900);
    const interval = window.setInterval(runNextScenario, 8500);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [state.autoSimulation, state.backend.mode]);

  const sendMessage = useCallback(
    (content: string, provider: 'auto' | 'local' | 'cloud' = 'auto', cloudModel?: string) => {
      const trimmed = content.trim();
      if (!trimmed) return;

      const now = Date.now();
      activityEngine.emit({
        type: 'chat.message',
        timestamp: now,
        source: state.backend.mode,
        payload: {
          id: `user-${now}`,
          role: 'user',
          content: trimmed,
        },
      });

      if (state.backend.mode === 'live' && wsClientRef.current) {
        wsClientRef.current.send({
          type: 'chat.prompt',
          content: trimmed,
          model: state.ollama.selectedModel,
          cloud_model: cloudModel,
          provider,
          conversation_id: 'default',
        });
        return;
      }

      const plan = buildSimulatedPromptSequence(trimmed);
      activityEngine.runSequence(plan, 'simulated');
    },
    [state.backend.mode, state.ollama.selectedModel]
  );

  const triggerScenario = useCallback((scenarioId: string) => {
    if (state.backend.mode === 'live') return;
    const preset = SIMULATION_SCENARIOS.find((s) => s.id === scenarioId);
    if (preset) {
      activityEngine.runSequence(preset.plan, 'simulated');
    }
  }, [state.backend.mode]);

  const pingDomain = useCallback((domainId: DomainId) => {
    if (state.backend.mode === 'live') return;
    dispatch({ type: 'SELECT_DOMAIN', domainId });
    triggerDomainPing(domainId);
  }, [state.backend.mode]);

  const selectDomain = useCallback((domainId: DomainId | null) => {
    dispatch({ type: 'SELECT_DOMAIN', domainId });
  }, []);

  const selectModel = useCallback((modelName: string | null) => {
    dispatch({ type: 'SELECT_MODEL', modelName });
  }, []);

  const updateVisualSettings = useCallback((patch: Partial<VisualPerformanceSettings>) => {
    dispatch({ type: 'UPDATE_VISUAL_SETTINGS', patch });
  }, []);

  const applyPreset = useCallback((preset: PerformancePreset) => {
    dispatch({ type: 'APPLY_PRESET', preset });
  }, []);

  const toggleAutoSimulation = useCallback(() => {
    dispatch({ type: 'TOGGLE_AUTO_SIMULATION' });
  }, []);

  const toggleMic = useCallback(() => {
    const nextMic = !state.voice.micActive;
    dispatch({
      type: 'SET_VOICE',
      patch: {
        micActive: nextMic,
        pipelineState: nextMic ? 'listening' : 'idle',
        backendReady: state.backend.mode === 'live',
      },
    });
  }, [state.voice.micActive, state.backend.mode]);

  const toggleTts = useCallback(() => {
    const nextTts = !state.voice.ttsEnabled;
    dispatch({
      type: 'SET_VOICE',
      patch: {
        ttsEnabled: nextTts,
      },
    });
    activityEngine.emit({
      type: 'timeline.log',
      timestamp: Date.now(),
      source: 'live',
      payload: {
        domainId: 'communication',
        title: `Voice Output ${nextTts ? 'Armed' : 'Muted'}`,
        detail: 'Spoken assistant replies are routed through the configured Home Assistant Assist TTS pipeline.',
      },
    });
  }, [state.voice.ttsEnabled]);

  const attemptBackendConnect = useCallback(() => {
    const url = state.backend.wsUrl || getDefaultBackendWsUrl();
    if (!wsClientRef.current) {
      wsClientRef.current = new JarvisWebSocketClient({
        url,
        onStatusChange: (wsState, note) => {
          dispatch({
            type: 'SET_BACKEND_STATUS',
            patch: { wsState, note },
          });
        },
      });
    }
    wsClientRef.current.connect();
  }, [state.backend.wsUrl]);

  const setVoicePipelineState = useCallback((pipelineState: VoiceControlState['pipelineState']) => {
    dispatch({ type: 'SET_VOICE', patch: { pipelineState } });
  }, []);

  const reportVoiceError = useCallback((message: string) => {
    dispatch({ type: 'SET_VOICE', patch: { micActive: false, pipelineState: 'error' } });
    activityEngine.emit({
      type: 'chat.message',
      timestamp: Date.now(),
      source: state.backend.mode,
      payload: {
        id: `voice-error-${Date.now()}`,
        role: 'system',
        content: `Voice error: ${message}`,
      },
    });
  }, [state.backend.mode]);

  const confirmHaAction = useCallback((actionId: string, approved: boolean) => {
    wsClientRef.current?.send({ type: 'ha.confirm', action_id: actionId, approved });
  }, []);

  const reportClientFps = useCallback((fps: number) => {
    dispatch({ type: 'SET_CLIENT_FPS', fps });
  }, []);

  const value = useMemo<JarvisContextValue>(
    () => ({
      state,
      sendMessage,
      triggerScenario,
      pingDomain,
      selectDomain,
      selectModel,
      updateVisualSettings,
      applyPreset,
      toggleAutoSimulation,
      toggleMic,
      toggleTts,
      attemptBackendConnect,
      reportClientFps,
      confirmHaAction,
      setVoicePipelineState,
      reportVoiceError,
    }),
    [
      state,
      sendMessage,
      triggerScenario,
      pingDomain,
      selectDomain,
      selectModel,
      updateVisualSettings,
      applyPreset,
      toggleAutoSimulation,
      toggleMic,
      toggleTts,
      attemptBackendConnect,
      reportClientFps,
      confirmHaAction,
      setVoicePipelineState,
      reportVoiceError,
    ]
  );

  return <JarvisContext.Provider value={value}>{children}</JarvisContext.Provider>;
};

export function useJarvisStore(): JarvisContextValue {
  const ctx = useContext(JarvisContext);
  if (!ctx) {
    throw new Error('useJarvisStore must be used inside JarvisProvider');
  }
  return ctx;
}
