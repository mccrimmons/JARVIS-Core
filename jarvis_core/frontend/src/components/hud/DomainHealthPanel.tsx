import { Radio } from 'lucide-react';
import { NEURAL_DOMAINS } from '../../config/domains';
import { useJarvisStore } from '../../state/useJarvisStore';
import { HudPanel } from './HudPanel';

export function DomainHealthPanel() {
  const { state, pingDomain } = useJarvisStore();
  const { domains, selectedDomainId, backend } = state;

  const { selectDomain: useSelectDomain } = useJarvisStore();

  const selectedConfig = selectedDomainId
    ? NEURAL_DOMAINS.find((d) => d.id === selectedDomainId)
    : null;

  return (
    <HudPanel
      title="Neural Domains"
      subtitle={backend.mode === 'live' ? 'Live backend event telemetry' : 'Simulation / routing state'}
      badge={backend.mode}
      className="panel-domains"
    >
      <div className="domain-grid">
        {NEURAL_DOMAINS.map((domain) => {
          const rt = domains[domain.id];
          const pct = Math.round(rt.activation * 100);
          const isSelected = selectedDomainId === domain.id;
          const isActive = rt.activation > 0.4;

          return (
            <button
              key={domain.id}
              type="button"
              onClick={() => backend.mode === 'live' ? useSelectDomain(domain.id) : pingDomain(domain.id)}
              className={`domain-card ${isSelected ? 'is-selected' : ''} ${isActive ? 'is-active' : ''}`}
              style={{ '--domain-color': domain.color } as React.CSSProperties}
            >
              <div className="domain-card-top">
                <div className="domain-name-wrap">
                  <span className="domain-dot" style={{ backgroundColor: domain.color }} />
                  <span className="domain-name">{domain.name}</span>
                </div>
                <span className={`domain-status-tag status-${rt.status}`}>
                  {rt.status.toUpperCase()}
                </span>
              </div>

              <div className="domain-bar-track">
                <div
                  className="domain-bar-fill"
                  style={{
                    width: `${pct}%`,
                    backgroundColor: domain.color,
                  }}
                />
              </div>

              <div className="domain-card-meta">
                <span className="domain-task-text">
                  {rt.currentTask ?? (backend.mode === 'live' ? 'No live activity recorded' : domain.responsibilities.join(' · '))}
                </span>
                <span className="domain-ping-hint" title={rt.source === 'live' ? 'Live backend event' : 'Simulated event'}>
                  <Radio size={11} /> {rt.source === 'live' ? 'LIVE' : 'SIM'}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {selectedConfig && (
        <div className="domain-inspector">
          <div className="inspector-head">
            <span style={{ color: selectedConfig.color }}>
              {selectedConfig.name} Capabilities
            </span>
            <span className="inspector-tag">
              {selectedConfig.isHub ? 'CENTRAL HUB' : 'CLUSTER NODE'}
            </span>
          </div>
          <ul className="inspector-list">
            {selectedConfig.capabilities.map((cap) => (
              <li key={cap.id}>
                <span>{cap.label}</span>
                <span className="planned-chip">
                  {cap.plannedBackend ? `Target: ${cap.plannedBackend}` : 'Configured'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </HudPanel>
  );
}
