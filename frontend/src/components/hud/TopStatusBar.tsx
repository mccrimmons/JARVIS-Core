import { useState } from 'react';
import {
  Activity,
  Cpu,
  Pause,
  Play,
  PlugZap,
  SlidersHorizontal,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useJarvisStore } from '../../state/useJarvisStore';
import { PerformancePreset } from '../../types/neural';

export function TopStatusBar() {
  const {
    state,
    selectModel,
    toggleAutoSimulation,
    applyPreset,
    updateVisualSettings,
    attemptBackendConnect,
  } = useJarvisStore();

  const [settingsOpen, setSettingsOpen] = useState(false);

  const { ollama, backend, visualSettings, clientFps, pulses, autoSimulation } = state;

  const isBackendLive = backend.wsState === 'connected';

  return (
    <header className="top-status-bar">
      <div className="brand-cluster">
        <div className="brand-emblem" aria-hidden="true">
          <span className="brand-ring" />
          <span className="brand-core" />
        </div>
        <div>
          <div className="brand-title-row">
            <h1 className="brand-title">J.A.R.V.I.S.</h1>
            <span className={`mode-pill ${isBackendLive ? 'is-live' : 'is-sim'}`}>
              {isBackendLive ? 'LIVE BACKEND' : 'SIMULATED MODE'}
            </span>
          </div>
          <p className="brand-subtitle">Local Neural Control Centre // Milestone 1</p>
        </div>
      </div>

      <div className="status-telemetry-row">
        {/* Ollama / Model Discovery Status (never hardcoded) */}
        <div className="status-chip" title={ollama.note}>
          <Cpu size={14} className={ollama.connectionState === 'connected' ? 'icon-cyan' : 'icon-amber'} />
          <div className="status-chip-text">
            <span className="status-label">OLLAMA ENGINE</span>
            <span className="status-value">
              {ollama.connectionState === 'connected' ? 'Connected' : 'Awaiting Backend'}
            </span>
          </div>
          <select
            aria-label="Ollama Model Selector"
            className="hud-select"
            value={ollama.selectedModel ?? ''}
            disabled={ollama.availableModels.length === 0}
            onChange={(e) => selectModel(e.target.value || null)}
          >
            {ollama.availableModels.length === 0 ? (
              <option value="">No models discovered</option>
            ) : (
              ollama.availableModels.map((m) => (
                <option key={m.name} value={m.name}>
                  {m.name}
                  {m.parameterSize ? ` (${m.parameterSize})` : ''}
                </option>
              ))
            )}
          </select>
        </div>

        {/* FastAPI WebSocket Status */}
        <div className="status-chip" title={backend.note}>
          {isBackendLive ? (
            <Wifi size={14} className="icon-cyan" />
          ) : (
            <WifiOff size={14} className="icon-muted" />
          )}
          <div className="status-chip-text">
            <span className="status-label">FASTAPI WS</span>
            <span className="status-value">
              {backend.wsState === 'connected'
                ? 'Live'
                : backend.wsState === 'connecting'
                  ? 'Connecting...'
                  : 'Offline'}
            </span>
          </div>
          {!isBackendLive && (
            <button
              type="button"
              className="hud-mini-btn"
              onClick={attemptBackendConnect}
              title={`Probe ${backend.wsUrl ?? 'ws://127.0.0.1:8000/ws/neural'}`}
            >
              <PlugZap size={12} />
              <span>Probe WS</span>
            </button>
          )}
        </div>

        {/* Genuine Client Render Metrics */}
        <div className="status-chip" title="Genuine browser WebGL frame rate & active in-flight neural pulses">
          <Activity size={14} className="icon-cyan" />
          <div className="status-chip-text">
            <span className="status-label">CLIENT RENDER</span>
            <span className="status-value">
              {clientFps !== null ? `${clientFps} FPS` : '-- FPS'} · {pulses.length} pulses
            </span>
          </div>
        </div>
      </div>

      <div className="top-controls">
        <button
          type="button"
          className={`hud-btn ${autoSimulation ? 'is-active' : ''}`}
          onClick={toggleAutoSimulation}
          disabled={isBackendLive}
          title={isBackendLive ? 'Disabled while live backend is driving events' : 'Toggle ambient simulated neural sequences'}
        >
          {autoSimulation ? <Pause size={14} /> : <Play size={14} />}
          <span>{autoSimulation ? 'Sim Active' : 'Sim Paused'}</span>
        </button>

        <div className="settings-anchor">
          <button
            type="button"
            className={`hud-btn ${settingsOpen ? 'is-active' : ''}`}
            onClick={() => setSettingsOpen((prev) => !prev)}
            title="Configure 3D particle density & GPU performance (GTX 1060 6GB presets)"
          >
            <SlidersHorizontal size={14} />
            <span>Visuals</span>
          </button>

          {settingsOpen && (
            <div className="visual-settings-popover">
              <div className="popover-header">
                <span>Render &amp; Performance</span>
                <span className="preset-tag">GTX 1060 6GB Tuned</span>
              </div>

              <div className="preset-row">
                {(['performance', 'balanced-1060', 'high'] as PerformancePreset[]).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={`preset-btn ${visualSettings.preset === preset ? 'is-active' : ''}`}
                    onClick={() => applyPreset(preset)}
                  >
                    {preset === 'performance'
                      ? 'Performance'
                      : preset === 'balanced-1060'
                        ? 'Balanced (1060)'
                        : 'High Detail'}
                  </button>
                ))}
              </div>

              <label className="setting-slider">
                <div className="setting-slider-head">
                  <span>Particle Density</span>
                  <span>{visualSettings.particleCount}</span>
                </div>
                <input
                  type="range"
                  min={600}
                  max={3600}
                  step={200}
                  value={visualSettings.particleCount}
                  onChange={(e) =>
                    updateVisualSettings({ particleCount: Number(e.target.value) })
                  }
                />
              </label>

              <label className="setting-slider">
                <div className="setting-slider-head">
                  <span>Animation Intensity</span>
                  <span>{visualSettings.animationIntensity.toFixed(2)}x</span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={1.5}
                  step={0.05}
                  value={visualSettings.animationIntensity}
                  onChange={(e) =>
                    updateVisualSettings({ animationIntensity: Number(e.target.value) })
                  }
                />
              </label>

              <label className="setting-slider">
                <div className="setting-slider-head">
                  <span>Max Render DPR</span>
                  <span>{visualSettings.maxDpr}x</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={2}
                  step={0.25}
                  value={visualSettings.maxDpr}
                  onChange={(e) => updateVisualSettings({ maxDpr: Number(e.target.value) })}
                />
              </label>

              <div className="setting-toggles">
                <label className="toggle-row">
                  <input
                    type="checkbox"
                    checked={visualSettings.showOrbitalRings}
                    onChange={(e) =>
                      updateVisualSettings({ showOrbitalRings: e.target.checked })
                    }
                  />
                  <span>Orbital HUD Rings</span>
                </label>
                <label className="toggle-row">
                  <input
                    type="checkbox"
                    checked={visualSettings.autoRotate}
                    onChange={(e) => updateVisualSettings({ autoRotate: e.target.checked })}
                  />
                  <span>Auto-Orbit Sphere</span>
                </label>
                <label className="toggle-row">
                  <input
                    type="checkbox"
                    checked={visualSettings.showScanlines}
                    onChange={(e) =>
                      updateVisualSettings({ showScanlines: e.target.checked })
                    }
                  />
                  <span>Holographic Scanline Overlay</span>
                </label>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
