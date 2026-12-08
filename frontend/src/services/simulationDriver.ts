import { DomainId } from '../types/neural';
import { activityEngine, SequencePlan } from './activityEngine';

export interface ScenarioPreset {
  id: string;
  label: string;
  description: string;
  plan: SequencePlan;
}

export const SIMULATION_SCENARIOS: ScenarioPreset[] = [
  {
    id: 'voice-home-command',
    label: 'Voice → Home Automation',
    description: 'Perception → Core → Memory → Integrations → Core → Communication',
    plan: {
      title: 'Voice Command Routing',
      trigger: 'Simulated Voice Input',
      completionSummary: 'Simulated home action & voice confirmation trace completed.',
      steps: [
        { from: 'user', to: 'perception', action: 'Capture audio waveform & parse intent', delayMs: 80, pulseDurationMs: 750 },
        { from: 'perception', to: 'core', action: 'Classify command & plan execution', delayMs: 650, pulseDurationMs: 800 },
        { from: 'core', to: 'memory', action: 'Retrieve room context & user preferences', delayMs: 700, pulseDurationMs: 850 },
        { from: 'memory', to: 'integrations', action: 'Dispatch local device state query', delayMs: 750, pulseDurationMs: 850 },
        { from: 'integrations', to: 'core', action: 'Verify state transition acknowledgment', delayMs: 700, pulseDurationMs: 800 },
        { from: 'core', to: 'communication', action: 'Format spoken confirmation', delayMs: 650, pulseDurationMs: 850 },
      ],
    },
  },
  {
    id: 'deep-research',
    label: 'Document Research',
    description: 'Perception → Core → Knowledge & Research → Memory → Core → Communication',
    plan: {
      title: 'Knowledge Synthesis',
      trigger: 'Simulated Research Query',
      completionSummary: 'Simulated local document lookup and synthesis sequence completed.',
      steps: [
        { from: 'user', to: 'perception', action: 'Tokenise query & constraints', delayMs: 80, pulseDurationMs: 700 },
        { from: 'perception', to: 'core', action: 'Decompose research sub-questions', delayMs: 600, pulseDurationMs: 800 },
        { from: 'core', to: 'knowledge', action: 'Scan local document index', delayMs: 680, pulseDurationMs: 900 },
        { from: 'knowledge', to: 'memory', action: 'Cross-reference prior project notes', delayMs: 760, pulseDurationMs: 850 },
        { from: 'memory', to: 'core', action: 'Synthesise grounded response plan', delayMs: 720, pulseDurationMs: 850 },
        { from: 'core', to: 'communication', action: 'Stream structured HUD output', delayMs: 650, pulseDurationMs: 850 },
      ],
    },
  },
  {
    id: 'memory-consolidation',
    label: 'Context Consolidation',
    description: 'Core → Memory → Knowledge → Core',
    plan: {
      title: 'Background Context Sync',
      trigger: 'Simulated Telemetry Cycle',
      completionSummary: 'Simulated episodic memory indexing cycle completed.',
      steps: [
        { from: 'core', to: 'memory', action: 'Evaluate recent interaction salience', delayMs: 100, pulseDurationMs: 850 },
        { from: 'memory', to: 'knowledge', action: 'Link entity references to local archive', delayMs: 750, pulseDurationMs: 900 },
        { from: 'knowledge', to: 'core', action: 'Confirm context graph consistency', delayMs: 750, pulseDurationMs: 850 },
      ],
    },
  },
];

export function triggerDomainPing(domainId: DomainId): void {
  const stepsByDomain: Record<DomainId, SequencePlan['steps']> = {
    core: [
      { from: 'core', to: 'core', action: 'Intensify Core Intelligence reasoning lattice', delayMs: 60, pulseDurationMs: 750 },
      { from: 'core', to: 'memory', action: 'Core lattice sync → Memory', delayMs: 220, pulseDurationMs: 750 },
      { from: 'core', to: 'knowledge', action: 'Core lattice sync → Knowledge', delayMs: 220, pulseDurationMs: 750 },
    ],
    perception: [
      { from: 'user', to: 'perception', action: 'Capture external sensory stream', delayMs: 60, pulseDurationMs: 650 },
      { from: 'perception', to: 'core', action: 'Stream parsed sensory signal → Core Intelligence', delayMs: 420, pulseDurationMs: 850 },
    ],
    memory: [
      { from: 'core', to: 'memory', action: 'Request context recall from Memory', delayMs: 80, pulseDurationMs: 780 },
      { from: 'memory', to: 'core', action: 'Return retrieved context trace → Core', delayMs: 640, pulseDurationMs: 820 },
    ],
    integrations: [
      { from: 'core', to: 'integrations', action: 'Dispatch command → Integrations', delayMs: 80, pulseDurationMs: 780 },
      { from: 'integrations', to: 'core', action: 'Return integration telemetry response → Core', delayMs: 680, pulseDurationMs: 820 },
    ],
    knowledge: [
      { from: 'core', to: 'knowledge', action: 'Initiate local knowledge scan', delayMs: 80, pulseDurationMs: 800 },
      { from: 'memory', to: 'knowledge', action: 'Cross-reference prior context with archive', delayMs: 320, pulseDurationMs: 820 },
      { from: 'knowledge', to: 'core', action: 'Consolidate & return findings → Core', delayMs: 660, pulseDurationMs: 850 },
    ],
    communication: [
      { from: 'core', to: 'communication', action: 'Dispatch coordinated outward response', delayMs: 80, pulseDurationMs: 850 },
    ],
  };

  activityEngine.runSequence(
    {
      title: `Domain Activity: ${domainId.toUpperCase()}`,
      trigger: 'Manual Cluster Inspection',
      completionSummary: `Simulated ${domainId} pathway cycle completed.`,
      steps: stepsByDomain[domainId],
    },
    'simulated'
  );
}

export function buildSimulatedPromptSequence(userPrompt: string): SequencePlan {
  const lower = userPrompt.toLowerCase();
  const involvesIntegrations =
    lower.includes('light') ||
    lower.includes('home') ||
    lower.includes('phone') ||
    lower.includes('android') ||
    lower.includes('device') ||
    lower.includes('turn ');
  const involvesKnowledge =
    lower.includes('file') ||
    lower.includes('doc') ||
    lower.includes('research') ||
    lower.includes('search') ||
    lower.includes('read') ||
    lower.includes('find');

  const steps: SequencePlan['steps'] = [
    { from: 'user', to: 'perception', action: 'Ingest user input stream', delayMs: 60, pulseDurationMs: 650 },
    { from: 'perception', to: 'core', action: 'Route intent to Core Intelligence', delayMs: 550, pulseDurationMs: 750 },
    { from: 'core', to: 'memory', action: 'Check local context & user preferences', delayMs: 620, pulseDurationMs: 780 },
  ];

  if (involvesKnowledge) {
    steps.push({
      from: 'memory',
      to: 'knowledge',
      action: 'Query local knowledge & file workspace',
      delayMs: 660,
      pulseDurationMs: 820,
    });
    steps.push({
      from: 'knowledge',
      to: 'core',
      action: 'Return matched local context',
      delayMs: 680,
      pulseDurationMs: 780,
    });
  } else if (involvesIntegrations) {
    steps.push({
      from: 'memory',
      to: 'integrations',
      action: 'Prepare local integration adapter call',
      delayMs: 660,
      pulseDurationMs: 820,
    });
    steps.push({
      from: 'integrations',
      to: 'core',
      action: 'Simulated integration preview ready',
      delayMs: 680,
      pulseDurationMs: 780,
    });
  } else {
    steps.push({
      from: 'memory',
      to: 'core',
      action: 'Assemble reasoning context',
      delayMs: 640,
      pulseDurationMs: 780,
    });
  }

  steps.push({
    from: 'core',
    to: 'communication',
    action: 'Deliver simulated HUD response',
    delayMs: 620,
    pulseDurationMs: 800,
  });

  return {
    title: 'Prompt Orchestration',
    trigger: 'Conversation Input',
    steps,
    completionSummary: 'Simulated prompt routing finished (FastAPI + Ollama backend not yet connected).',
    replyText:
      `[SIMULATED RESPONSE] Received: "${userPrompt}". ` +
      `Neural routing traced across ${steps.map((s) => s.to).join(' → ')}. ` +
      `Live Ollama inference, Whisper/Piper voice, and SQLite memory will activate once the FastAPI backend is connected.`,
  };
}
