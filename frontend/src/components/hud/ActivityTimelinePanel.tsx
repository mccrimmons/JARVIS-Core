import { DOMAIN_MAP } from '../../config/domains';
import { useJarvisStore } from '../../state/useJarvisStore';
import { HudPanel } from './HudPanel';

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function ActivityTimelinePanel() {
  const { state } = useJarvisStore();
  const { timeline, backend } = state;

  return (
    <HudPanel
      title="Recent Activity Timeline"
      subtitle="Event Bus Telemetry"
      badge={backend.mode}
      className="panel-timeline"
    >
      <div className="timeline-list">
        {timeline.map((item) => {
          const domain = DOMAIN_MAP[item.domainId];
          return (
            <div key={item.id} className="timeline-item">
              <div
                className="timeline-rail-dot"
                style={{ backgroundColor: domain.color }}
              />
              <div className="timeline-content">
                <div className="timeline-item-top">
                  <span className="timeline-title">{item.title}</span>
                  <span className="timeline-time">
                    [{item.source === 'live' ? 'LIVE' : 'SIM'}] {formatTime(item.timestamp)}
                  </span>
                </div>
                <p className="timeline-detail">{item.detail}</p>
              </div>
            </div>
          );
        })}
      </div>
    </HudPanel>
  );
}
