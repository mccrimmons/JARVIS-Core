import { DomainId, JarvisEvent } from '../types/neural';

export type JarvisEventListener = (event: JarvisEvent) => void;

export interface SequenceStepPlan {
  from: DomainId | 'user';
  to: DomainId;
  action: string;
  delayMs: number;
  pulseDurationMs?: number;
}

export interface SequencePlan {
  title: string;
  trigger: string;
  steps: SequenceStepPlan[];
  completionSummary: string;
  replyText?: string;
}

/**
 * Event-driven neural activity engine.
 * Emits canonical JarvisEvent objects that match the planned FastAPI WebSocket contract,
 * allowing simulated scenarios and future backend streams to drive the exact same store & 3D scene.
 */
class NeuralActivityEngine {
  private listeners = new Set<JarvisEventListener>();
  private activeTimers = new Set<number>();

  subscribe(listener: JarvisEventListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  emit(event: JarvisEvent): void {
    this.listeners.forEach((listener) => listener(event));
  }

  clearScheduled(): void {
    this.activeTimers.forEach((id) => window.clearTimeout(id));
    this.activeTimers.clear();
  }

  runSequence(plan: SequencePlan, source: 'simulated' | 'live' = 'simulated'): string {
    const sequenceId = `seq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const now = Date.now();

    this.emit({
      type: 'sequence.start',
      timestamp: now,
      source,
      payload: {
        sequenceId,
        title: plan.title,
        trigger: plan.trigger,
      },
    });

    this.emit({
      type: 'timeline.log',
      timestamp: now,
      source,
      payload: {
        domainId: plan.steps[0]?.to ?? 'core',
        title: plan.title,
        detail: `Initiated via ${plan.trigger}`,
      },
    });

    let elapsed = 0;
    plan.steps.forEach((step, idx) => {
      elapsed += step.delayMs;
      const timerId = window.setTimeout(() => {
        this.activeTimers.delete(timerId);
        const stepTime = Date.now();

        this.emit({
          type: 'sequence.step',
          timestamp: stepTime,
          source,
          payload: {
            sequenceId,
            stepIndex: idx,
            from: step.from,
            to: step.to,
            action: step.action,
            durationMs: step.pulseDurationMs ?? 850,
          },
        });

        this.emit({
          type: 'domain.state',
          timestamp: stepTime,
          source,
          payload: {
            domainId: step.to,
            activation: step.to === 'core' ? 1 : 0.92,
            status: source === 'simulated' ? 'simulated' : 'active',
            currentTask: step.action,
          },
        });
      }, elapsed);

      this.activeTimers.add(timerId);
    });

    const completeTimer = window.setTimeout(() => {
      this.activeTimers.delete(completeTimer);
      const doneTime = Date.now();

      this.emit({
        type: 'sequence.complete',
        timestamp: doneTime,
        source,
        payload: {
          sequenceId,
          summary: plan.completionSummary,
        },
      });

      this.emit({
        type: 'timeline.log',
        timestamp: doneTime,
        source,
        payload: {
          domainId: plan.steps[plan.steps.length - 1]?.to ?? 'communication',
          title: `${plan.title} complete`,
          detail: plan.completionSummary,
        },
      });

      if (plan.replyText) {
        this.emit({
          type: 'chat.message',
          timestamp: doneTime,
          source,
          payload: {
            id: `msg-${doneTime}-${Math.random().toString(36).slice(2, 6)}`,
            role: 'assistant',
            content: plan.replyText,
            sequenceId,
          },
        });
      }
    }, elapsed + 700);

    this.activeTimers.add(completeTimer);
    return sequenceId;
  }
}

export const activityEngine = new NeuralActivityEngine();
