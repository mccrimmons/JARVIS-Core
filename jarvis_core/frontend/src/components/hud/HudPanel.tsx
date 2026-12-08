import React from 'react';
import { DataSourceMode } from '../../types/neural';

interface HudPanelProps {
  title: string;
  subtitle?: string;
  badge?: DataSourceMode | 'standby';
  headerRight?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export function HudPanel({
  title,
  subtitle,
  badge,
  headerRight,
  className = '',
  children,
}: HudPanelProps) {
  return (
    <section className={`hud-panel ${className}`}>
      <span className="hud-corner hud-corner-tl" aria-hidden="true" />
      <span className="hud-corner hud-corner-tr" aria-hidden="true" />
      <span className="hud-corner hud-corner-bl" aria-hidden="true" />
      <span className="hud-corner hud-corner-br" aria-hidden="true" />

      <header className="hud-panel-header">
        <div className="hud-panel-title-group">
          <h2 className="hud-panel-title">{title}</h2>
          {subtitle && <span className="hud-panel-subtitle">{subtitle}</span>}
        </div>

        <div className="hud-panel-actions">
          {badge && (
            <span className={`source-badge source-badge-${badge}`}>
              {badge === 'simulated'
                ? 'SIMULATED'
                : badge === 'live'
                  ? 'LIVE'
                  : 'STANDBY'}
            </span>
          )}
          {headerRight}
        </div>
      </header>

      <div className="hud-panel-body">{children}</div>
    </section>
  );
}
