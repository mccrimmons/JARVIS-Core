import { ArrowRight, Sparkles } from 'lucide-react';
import { DOMAIN_MAP } from '../../config/domains';
import { SIMULATION_SCENARIOS } from '../../services/simulationDriver';
import { useJarvisStore } from '../../state/useJarvisStore';
import { HudPanel } from './HudPanel';

export function NeuralSequencePanel() {
  const { state, triggerScenario } = useJarvisStore();
  const { activeSequence, backend } = state;

  return (
    <HudPanel
      title="Neural Activity Sequence"
      subtitle={backend.mode === 'live' ? 'Live request routing events' : 'Simulated process trace'}
      badge={activeSequence?.source ?? backend.mode}
      className="panel-sequence"
    >
      <div className="scenario-triggers">
        {SIMULATION_SCENARIOS.map((sc) => (
          <button
            key={sc.id}
            type="button"
            className="scenario-btn"
            disabled={backend.mode === 'live'}
            onClick={() => triggerScenario(sc.id)}
            title={sc.description}
          >
            <Sparkles size={12} />
            <span>{sc.label}</span>
          </button>
        ))}
      </div>

      {activeSequence ? (
        <div className="sequence-trace-box">
          <div className="sequence-meta-row">
            <span className="sequence-title">{activeSequence.title}</span>
            <span className={`sequence-state ${activeSequence.status}`}>
              {activeSequence.status === 'running' ? 'ROUTING' : 'COMPLETE'}
            </span>
          </div>

          <div className="sequence-chain">
            {activeSequence.steps.map((step, idx) => {
              const target = DOMAIN_MAP[step.to];
              const isCurrent =
                activeSequence.status === 'running' &&
                idx === activeSequence.activeStepIndex;

              return (
                <div key={`${step.stepIndex}-${step.to}`} className="sequence-hop">
                  {idx > 0 && <ArrowRight size={12} className="hop-arrow" />}
                  {idx === 0 && step.from === 'user' && (
                    <>
                      <span className="hop-pill hop-user">USER</span>
                      <ArrowRight size={12} className="hop-arrow" />
                    </>
                  )}
                  <span
                    className={`hop-pill ${isCurrent ? 'is-current' : ''}`}
                    style={{
                      borderColor: target.color,
                      color: isCurrent ? '#ffffff' : target.glowColor,
                      backgroundColor: isCurrent ? `${target.color}33` : 'rgba(6, 17, 38, 0.7)',
                    }}
                  >
                    {target.shortName}
                  </span>
                </div>
              );
            })}
          </div>

          {activeSequence.steps[activeSequence.activeStepIndex] && (
            <div className="sequence-active-detail">
              {activeSequence.steps[activeSequence.activeStepIndex].action}
            </div>
          )}
        </div>
      ) : (
        <div className="empty-hud-note">
          {backend.mode === 'live' ? 'Waiting for the next live backend request.' : 'Awaiting activity. Select a scenario or send a prompt.'}
        </div>
      )}
    </HudPanel>
  );
}
