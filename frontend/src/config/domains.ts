import { DomainConfig, DomainId, PerformancePreset, VisualPerformanceSettings } from '../types/neural';

/**
 * Reusable, data-driven registry of JARVIS's six neural domains.
 * Adding capabilities or adjusting 3D coordinates here automatically updates
 * both the 3D neural sphere and all HUD dashboard panels.
 */
export const NEURAL_DOMAINS: DomainConfig[] = [
  {
    id: 'core',
    name: 'Core Intelligence',
    shortName: 'CORE',
    color: '#00e5ff',
    glowColor: '#40f0ff',
    position: [0, 0, 0],
    isHub: true,
    geometryType: 'core-nucleus',
    responsibilities: ['Reasoning', 'Planning', 'Orchestration'],
    capabilities: [
      { id: 'ollama-orchestrator', label: 'Local LLM Reasoning', plannedBackend: 'Ollama' },
      { id: 'task-router', label: 'Multi-Domain Routing', plannedBackend: 'FastAPI' },
    ],
  },
  {
    id: 'memory',
    name: 'Memory',
    shortName: 'MEM',
    color: '#a855f7',
    glowColor: '#c084fc',
    position: [-2.62, 1.38, -1.06],
    geometryType: 'crystal-lattice',
    responsibilities: ['User Context', 'Preferences', 'History'],
    capabilities: [
      { id: 'conversation-store', label: 'Conversation Persistence', plannedBackend: 'SQLite' },
      { id: 'context-recall', label: 'Semantic Recall', plannedBackend: 'Local Embeddings' },
    ],
  },
  {
    id: 'perception',
    name: 'Perception',
    shortName: 'PERC',
    color: '#3b82f6',
    glowColor: '#60a5fa',
    position: [-2.36, -1.56, 1.38],
    geometryType: 'wave-sensor',
    responsibilities: ['Speech', 'Audio', 'Images', 'Camera'],
    capabilities: [
      { id: 'stt-whisper', label: 'Speech Recognition', plannedBackend: 'Whisper' },
      { id: 'vision-input', label: 'Visual Input Stream', plannedBackend: 'Local Vision' },
    ],
  },
  {
    id: 'communication',
    name: 'Communication',
    shortName: 'COMM',
    color: '#14b8a6',
    glowColor: '#2dd4bf',
    position: [2.36, -1.56, 1.38],
    geometryType: 'harmonic-rings',
    responsibilities: ['Voice', 'Notifications', 'Responses'],
    capabilities: [
      { id: 'tts-piper', label: 'Speech Synthesis', plannedBackend: 'Piper TTS' },
      { id: 'hud-dispatch', label: 'HUD Response Stream', plannedBackend: 'WebSocket' },
    ],
  },
  {
    id: 'integrations',
    name: 'Integrations',
    shortName: 'INTG',
    color: '#f59e0b',
    glowColor: '#fbbf24',
    position: [2.62, 1.32, -1.12],
    geometryType: 'modular-nodes',
    responsibilities: ['Home Assistant', 'Android', 'APIs'],
    capabilities: [
      { id: 'home-assistant', label: 'Home Automation', plannedBackend: 'Local HA API' },
      { id: 'android-bridge', label: 'Device Bridge', plannedBackend: 'Local Sync' },
    ],
  },
  {
    id: 'knowledge',
    name: 'Knowledge & Research',
    shortName: 'KNOW',
    color: '#22c55e',
    glowColor: '#4ade80',
    position: [0.0, 2.75, 1.52],
    geometryType: 'poly-archive',
    responsibilities: ['Files', 'Documents', 'Research'],
    capabilities: [
      { id: 'local-rag', label: 'Local Document Index', plannedBackend: 'SQLite + Local Index' },
      { id: 'file-analysis', label: 'Workspace Analysis', plannedBackend: 'FastAPI Worker' },
    ],
  },
];

export const DOMAIN_MAP: Record<DomainId, DomainConfig> = NEURAL_DOMAINS.reduce(
  (acc, domain) => {
    acc[domain.id] = domain;
    return acc;
  },
  {} as Record<DomainId, DomainConfig>
);

export const INTER_DOMAIN_LINKS: Array<[DomainId, DomainId]> = [
  // Radial primary trunks to Core Intelligence Hub
  ['core', 'memory'],
  ['core', 'perception'],
  ['core', 'communication'],
  ['core', 'integrations'],
  ['core', 'knowledge'],
  // Outer cortical perimeter connections
  ['perception', 'memory'],
  ['memory', 'knowledge'],
  ['knowledge', 'integrations'],
  ['integrations', 'communication'],
  ['perception', 'communication'],
  // Cross-sphere inter-domain exchange pathways
  ['perception', 'knowledge'],
  ['memory', 'integrations'],
  ['knowledge', 'communication'],
  ['memory', 'communication'],
  ['perception', 'integrations'],
];

export const PERFORMANCE_PRESETS: Record<PerformancePreset, VisualPerformanceSettings> = {
  performance: {
    preset: 'performance',
    particleCount: 900,
    animationIntensity: 0.75,
    showOrbitalRings: true,
    showScanlines: false,
    autoRotate: true,
    maxDpr: 1,
  },
  'balanced-1060': {
    preset: 'balanced-1060',
    particleCount: 1800,
    animationIntensity: 1.0,
    showOrbitalRings: true,
    showScanlines: true,
    autoRotate: true,
    maxDpr: 1.5,
  },
  high: {
    preset: 'high',
    particleCount: 3200,
    animationIntensity: 1.25,
    showOrbitalRings: true,
    showScanlines: true,
    autoRotate: true,
    maxDpr: 2,
  },
};
