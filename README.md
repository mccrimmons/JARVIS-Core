# JARVIS Core

An open-source, self-hosted AI assistant prototype for Home Assistant, combining a custom React/Three.js interface with a FastAPI backend, local Ollama models and optional OpenRouter cloud reasoning.

> **Development status:** early prototype. The Home Assistant app package is experimental. Review the security notes and test on a non-critical Home Assistant instance before relying on it.

## What is included

- React, TypeScript and Three.js HUD.
- FastAPI backend with WebSocket events.
- Ollama and OpenRouter provider clients.
- SQLite persistence for conversation transcripts.
- Home Assistant local app package using Ingress.
- Provider selection: Auto, Local Ollama or OpenRouter.

## Current limitations

- Home Assistant entity access and device control are **not implemented** in this release.
- Microphone capture, speech recognition and Piper playback are **not implemented** in this release.
- Persistent transcripts are stored, but there is no cross-provider long-term memory system yet. Provider histories are isolated.
- Auto provider selection uses simple keyword heuristics. It is not an intelligent privacy classifier.
- The Home Assistant package has not yet been fully validated through a clean end-to-end install on multiple systems.

## Security and privacy

- Never commit API keys, passwords, Home Assistant tokens, database files or personal configuration.
- OpenRouter credentials belong in the Home Assistant app configuration, not in frontend code.
- Local and cloud provider histories are isolated. Do not assume local prompts are automatically suitable for cloud processing.
- No Home Assistant token or entity-control permission is requested by this release.
- The Ingress interface relies on Home Assistant authentication. Keep Home Assistant itself secured and updated.

## Install on Home Assistant OS

1. Copy `home_assistant_app/jarvis_core` into the Home Assistant `/local_apps` directory.
2. In Home Assistant, open **Settings → Apps**, open the menu and select **Check for updates**.
3. Find **JARVIS Core** under Local apps and install it.
4. Configure Ollama and OpenRouter in the app configuration.
5. Open JARVIS through its Home Assistant sidebar panel.

See [the app README](home_assistant_app/jarvis_core/README.md) and [deployment notes](DEPLOYMENT-NOTES.md).

## Development

Requirements: Python 3.12+ and Node.js 22+.

### Backend

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
cd backend
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### Frontend

In a second terminal:

```powershell
cd frontend
npm ci
npm run dev
```

The Vite development server proxies API and WebSocket requests to the backend. Keep provider keys in environment variables or the local Home Assistant app options. Never place secrets in Vite `VITE_` variables because those are bundled into browser assets.

## Configuration

See `.env.example` for the supported local-development environment variables. In the Home Assistant app, configure providers through the app options UI.

## Contributing

Issues and pull requests are welcome. Please avoid including credentials, personal Home Assistant data, logs containing tokens, or private household information in public reports.

## Licence

MIT. See [LICENSE](LICENSE).
