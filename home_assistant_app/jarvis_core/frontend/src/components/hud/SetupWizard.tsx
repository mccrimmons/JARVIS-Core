import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckCircle2, Circle, ExternalLink, RefreshCw, Settings2, X } from 'lucide-react';
import './SetupWizard.css';

type Health = {
  version?: string;
  providers?: {
    openrouter?: { configured?: boolean; model?: string | null };
    ollama?: { configured?: boolean; reachable?: boolean; model?: string | null; available_models?: unknown[] };
  };
  home_assistant?: { connected?: boolean; entity_count?: number; note?: string };
};
type Check = 'pass' | 'warn' | 'fail';

function Status({ status }: { status: Check }) {
  return status === 'pass'
    ? <CheckCircle2 size={16} className="setup-icon-pass" />
    : status === 'fail'
      ? <Circle size={16} className="setup-icon-fail" />
      : <Circle size={16} className="setup-icon-warn" />;
}

export function SetupWizard() {
  const [open, setOpen] = useState(false);
  const [health, setHealth] = useState<Health | null>(null);
  const [cloudTest, setCloudTest] = useState<Check>('warn');
  const [cloudNote, setCloudNote] = useState('Not checked yet');
  const [loading, setLoading] = useState(false);
  const [lastChecked, setLastChecked] = useState<string | null>(null);
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const currentRequest = ++requestId.current;
    setLoading(true);
    try {
      const response = await fetch(new URL('./api/health', document.baseURI), { cache: 'no-store' });
      if (!response.ok) throw new Error(`Health check returned HTTP ${response.status}`);
      const data = await response.json() as Health;
      if (currentRequest !== requestId.current) return;
      setHealth(data);
      if (data.providers?.openrouter?.configured) {
        try {
          const modelsResponse = await fetch(new URL('./api/openrouter/models', document.baseURI), { cache: 'no-store' });
          if (!modelsResponse.ok) throw new Error(`OpenRouter returned HTTP ${modelsResponse.status}`);
          const models = await modelsResponse.json();
          if (currentRequest !== requestId.current) return;
          setCloudTest(models.configured && Array.isArray(models.items) ? 'pass' : 'fail');
          setCloudNote(models.configured ? 'API key accepted and model catalogue retrieved.' : 'API key is not configured.');
        } catch (error) {
          setCloudTest('fail');
          setCloudNote(error instanceof Error ? error.message : 'OpenRouter connection failed.');
        }
      } else {
        setCloudTest('warn');
        setCloudNote('Add an API key in the Home Assistant app configuration to test OpenRouter.');
      }
      if (currentRequest === requestId.current) setLastChecked(new Date().toLocaleTimeString());
    } catch (error) {
      if (currentRequest !== requestId.current) return;
      setHealth(null);
      setCloudTest('fail');
      setCloudNote(error instanceof Error ? error.message : 'Could not reach the JARVIS backend.');
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const dismissed = window.localStorage.getItem('jarvis.setup.dismissed') === 'true';
    if (!dismissed) setOpen(true);
  }, [refresh]);

  const ollama = health?.providers?.ollama;
  const ha = health?.home_assistant;
  const ollamaStatus: Check = !health ? 'warn' : ollama?.reachable ? 'pass' : ollama?.configured ? 'fail' : 'warn';
  const haStatus: Check = !health ? 'warn' : ha?.connected ? 'pass' : 'fail';
  const complete = Boolean(ollama?.reachable && ha?.connected);

  const dismiss = () => {
    setOpen(false);
    window.localStorage.setItem('jarvis.setup.dismissed', 'true');
  };

  return (
    <>
      {!open && (
        <button type="button" className="setup-launcher" onClick={() => setOpen(true)}>
          <Settings2 size={15} /> Setup &amp; diagnostics
        </button>
      )}
      {open && (
        <div className="setup-backdrop" role="presentation">
          <section className="setup-dialog" role="dialog" aria-modal="true" aria-labelledby="setup-title">
            <header className="setup-header">
              <div>
                <span className="setup-kicker">J.A.R.V.I.S. // INITIALISATION</span>
                <h2 id="setup-title">System setup</h2>
                <p>Check local intelligence, optional cloud access and the Home Assistant bridge.</p>
              </div>
              <button type="button" className="setup-close" onClick={dismiss} aria-label="Close setup"><X size={18} /></button>
            </header>

            <div className="setup-privacy-note">
              <strong>Privacy boundary</strong>
              Home Assistant device context stays with local Ollama. OpenRouter is used for cloud conversations and never receives the live Home Assistant snapshot. API keys remain in Home Assistant app configuration, not in this browser.
            </div>

            <div className="setup-checks">
              <article className="setup-check">
                <Status status={ollamaStatus} />
                <div className="setup-check-copy">
                  <strong>Local intelligence · Ollama</strong>
                  <span>{!health ? 'Status unavailable · backend health check failed' : ollama?.reachable ? `Connected · ${ollama.available_models?.length ?? 0} models discovered` : ollama?.configured ? 'Configured but not reachable' : 'Missing Ollama URL or model in app options'}</span>
                  <small>{ollama?.model ? `Selected model: ${ollama.model}` : 'Enter the Dell Ollama URL and model in app configuration.'}</small>
                </div>
                <span className={`setup-state setup-${ollamaStatus}`}>{ollamaStatus === 'pass' ? 'READY' : ollamaStatus === 'fail' ? 'CHECK' : 'SETUP'}</span>
              </article>

              <article className="setup-check">
                <Status status={cloudTest} />
                <div className="setup-check-copy">
                  <strong>Cloud intelligence · OpenRouter <em className="setup-optional">OPTIONAL</em></strong>
                  <span>{health?.providers?.openrouter?.configured ? cloudNote : 'Not configured'}</span>
                  <small>{health?.providers?.openrouter?.model ? `Configured model: ${health.providers.openrouter.model}` : 'Optional. Only needed for cloud-powered conversations.'}</small>
                </div>
                <span className={`setup-state setup-${cloudTest}`}>{cloudTest === 'pass' ? 'READY' : cloudTest === 'fail' ? 'CHECK' : 'SETUP'}</span>
              </article>

              <article className="setup-check">
                <Status status={haStatus} />
                <div className="setup-check-copy">
                  <strong>Home Assistant bridge</strong>
                  <span>{ha?.connected ? (ha.note ?? 'Home Assistant Core API responding.') : ha?.note ?? 'Home Assistant connection status unavailable.'}</span>
                  <small>Live device context and guarded actions are handled locally.</small>
                </div>
                <span className={`setup-state setup-${haStatus}`}>{haStatus === 'pass' ? 'READY' : 'CHECK'}</span>
              </article>
            </div>

            <div className="setup-instructions">
              <h3>Configure in Home Assistant</h3>
              <ol>
                <li>Open <strong>Settings → Apps → JARVIS Core → Configuration</strong>.</li>
                <li>Set <strong>Ollama Base URL</strong> to the Dell's reachable LAN address, for example <code>http://192.168.6.44:11434</code>, and enter the model name.</li>
                <li>Optionally add an <strong>OpenRouter API key</strong> and choose a model for cloud conversations. Local Home Assistant features do not require it.</li>
                <li>Save the configuration, restart the JARVIS app, then run these checks again.</li>
              </ol>
              <p className="setup-warning">Do not use localhost for Ollama on another computer. Never paste API keys into this page. If settings were just changed, restart the app and run checks again.</p>
            </div>

            <footer className="setup-footer">
              <span>{lastChecked ? `Last checked ${lastChecked}` : 'Waiting for first check'}{complete ? ' · Local core ready' : ''}{health?.version ? ` · v${health.version}` : ''}</span>
              <div>
                <button type="button" className="setup-refresh" onClick={() => void refresh()} disabled={loading}>
                  <RefreshCw size={14} className={loading ? 'setup-spinning' : ''} /> {loading ? 'Checking…' : 'Run checks'}
                </button>
                <button type="button" className="setup-done" onClick={dismiss}>Continue to JARVIS</button>
              </div>
            </footer>
            <a className="setup-doc-link" href="https://github.com/mccrimmons/JARVIS-Core/blob/main/jarvis_core/DOCS.md" target="_blank" rel="noreferrer">
              Full setup documentation <ExternalLink size={12} />
            </a>
          </section>
        </div>
      )}
    </>
  );
}
