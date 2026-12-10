export type DomainId =
  | 'core'
  | 'memory'
  | 'perception'
  | 'communication'
  | 'integrations'
  | 'knowledge';

export type DataSourceMode = 'simulated' | 'live';

export type DomainGeometryType =
  | 'core-nucleus'
  | 'crystal-lattice'
  | 'wave-sensor'
  | 'harmonic-rings'
  | 'modular-nodes'
  | 'poly-archive';

export interface DomainCapability {
  id: string;
  label: string;
  plannedBackend?: string;
}

export interface DomainConfig {
  id: DomainId;
  name: string;
  shortName: string;
  color: string;
  glowColor: string;
  position: [number, number, number];
  isHub?: boolean;
  geometryType: DomainGeometryType;
  responsibilities: string[];
  capabilities: DomainCapability[];
}

export type DomainHealthStatus =
  | 'standby'
  | 'active'
  | 'simulated'
  | 'offline'
  | 'degraded';

export interface DomainRuntimeState {
  id: DomainId;
  activation: number; // 0 to 1
  status: DomainHealthStatus;
  currentTask: string | null;
  lastActiveAt: number | null;
  pulseCount: number;
  source: DataSourceMode;
}

export interface NeuralPulse {
  id: string;
  from: DomainId;
  to: DomainId;
  color: string;
  startedAt: number;
  durationMs: number;
  label: string;
  source: DataSourceMode;
}

export interface SequenceStep {
  stepIndex: number;
  from: DomainId | 'user';
  to: DomainId;
  action: string;
  timestamp: number;
  source: DataSourceMode;
}

export interface NeuralSequence {
  id: string;
  title: string;
  trigger: string;
  startedAt: number;
  completedAt: number | null;
  status: 'running' | 'completed';
  steps: SequenceStep[];
  activeStepIndex: number;
  source: DataSourceMode;
}

export interface TimelineEntry {
  id: string;
  timestamp: number;
  domainId: DomainId;
  title: string;
  detail: string;
  source: DataSourceMode;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  timestamp: number;
  source: DataSourceMode;
  sequenceId?: string;
}

export interface DiscoveredModel {
  name: string;
  sizeLabel?: string;
  parameterSize?: string;
}

export interface OllamaStatus {
  connectionState: 'disconnected' | 'connecting' | 'connected' | 'error';
  endpoint: string | null;
  availableModels: DiscoveredModel[];
  selectedModel: string | null;
  lastCheckedAt: number | null;
  note: string;
}

export interface BackendConnectionStatus {
  wsState: 'disconnected' | 'connecting' | 'connected' | 'error';
  wsUrl: string | null;
  mode: DataSourceMode;
  note: string;
}

export interface VoiceControlState {
  micActive: boolean;
  ttsEnabled: boolean;
  pipelineState: 'idle' | 'listening' | 'processing' | 'speaking' | 'error';
  backendReady: boolean;
}

export type PerformancePreset = 'performance' | 'balanced-1060' | 'high';

export interface VisualPerformanceSettings {
  preset: PerformancePreset;
  particleCount: number;
  animationIntensity: number; // 0.25 - 1.5
  showOrbitalRings: boolean;
  showScanlines: boolean;
  autoRotate: boolean;
  maxDpr: number;
}

/**
 * Canonical WebSocket / Event Bus schema shared between the local simulation driver
 * and the future Python FastAPI WebSocket backend (/ws/neural).
 */
export type JarvisEvent =
  | {
      type: 'system.status';
      timestamp: number;
      source: DataSourceMode;
      payload: Partial<BackendConnectionStatus>;
    }
  | {
      type: 'ollama.status';
      timestamp: number;
      source: DataSourceMode;
      payload: Partial<OllamaStatus>;
    }
  | {
      type: 'domain.state';
      timestamp: number;
      source: DataSourceMode;
      payload: {
        domainId: DomainId;
        activation: number;
        status: DomainHealthStatus;
        currentTask: string | null;
      };
    }
  | {
      type: 'sequence.start';
      timestamp: number;
      source: DataSourceMode;
      payload: {
        sequenceId: string;
        title: string;
        trigger: string;
      };
    }
  | {
      type: 'sequence.step';
      timestamp: number;
      source: DataSourceMode;
      payload: {
        sequenceId: string;
        stepIndex: number;
        from: DomainId | 'user';
        to: DomainId;
        action: string;
        durationMs?: number;
      };
    }
  | {
      type: 'sequence.complete';
      timestamp: number;
      source: DataSourceMode;
      payload: {
        sequenceId: string;
        summary: string;
      };
    }
  | {
      type: 'timeline.log';
      timestamp: number;
      source: DataSourceMode;
      payload: {
        domainId: DomainId;
        title: string;
        detail: string;
      };
    }
  | {
      type: 'chat.message';
      timestamp: number;
      source: DataSourceMode;
      payload: {
        id: string;
        role: 'user' | 'assistant' | 'system';
        content: string;
        sequenceId?: string;
      };
    }
  | {
      type: 'voice.state';
      timestamp: number;
      source: DataSourceMode;
      payload: Partial<VoiceControlState>;
    }
  | {
      type: 'ha.confirmation';
      timestamp: number;
      source: DataSourceMode;
      payload: { id: string; domain: string; service: string; entity_id: string; name?: string; service_data: Record<string, unknown>; requires_confirmation: boolean };
    }
  | {
      type: 'ha.action_result';
      timestamp: number;
      source: DataSourceMode;
      payload: { status: string; entity_id?: string; state?: string };
    };
