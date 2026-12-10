# JARVIS Core

An experimental, self-hosted AI assistant for Home Assistant. JARVIS combines a React/Three.js interface, FastAPI backend, local Ollama intelligence and optional OpenRouter reasoning.

## Included in 0.2.0

- Home Assistant entity, device and area awareness, including live state snapshots.
- Guarded actions for lights, switches, scenes and climate devices.
- Persistent, expiring confirmations for consequential actions.
- Expected-state verification after supported actions.
- Home Assistant Assist voice input and spoken replies through the configured STT/TTS pipeline.
- SQLite conversation history.
- Local Ollama and OpenRouter provider routing.

## Provider privacy boundary

Live Home Assistant context is added only to the local Ollama request. OpenRouter receives the user's message and cloud-safe conversation history, not the live Home Assistant snapshot or local/Home Assistant-only assistant replies. If local generation fails and fallback is used, OpenRouter receives its own cloud-safe message set, not the local prompt.

Do not treat automatic routing as a privacy classifier. Choose Local Ollama when a request needs live household context. Keep API keys in Home Assistant app options or secure environment variables, never in frontend code.

## Install in Home Assistant

1. Open **Settings → Apps**.
2. Open the app-store menu and select **Repositories**.
3. Add `https://github.com/mccrimmons/JARVIS-Core`.
4. Wait for Home Assistant to refresh, then find **JARVIS Core** and select **Install**.
5. In the app's Configuration tab, enter the provider settings you intend to use.
6. Start the app and open JARVIS from the Home Assistant sidebar.

### Provider configuration

- **Ollama:** enter a base URL reachable from the JARVIS app container and the exact installed model name. For Ollama on another machine, use that machine's LAN address, for example `http://192.168.1.20:11434`. Do not use `localhost` unless Ollama is running inside the same container.
- **OpenRouter:** enter the API key and model ID in the app Configuration tab. This is optional if using local Ollama only.
- **System prompt:** adjust the assistant's behaviour in the app options.

### Voice configuration

Configure a Home Assistant Assist pipeline with a speech-to-text provider such as Whisper and a text-to-speech provider such as Piper. Allow microphone access in the browser and open JARVIS through authenticated Home Assistant Ingress over HTTPS.

## Home Assistant permissions and safety

**Important:** `homeassistant_api: true` enables a Supervisor token with administrator-level access to the Home Assistant Core API. It is not a narrowly scoped per-service token. The JARVIS allowlist and confirmation checks are application safeguards, not an independent Home Assistant permission boundary.

The app currently exposes only these action families:
- Lights: turn on, turn off, toggle.
- Switches: turn on, turn off, toggle.
- Scenes: activate.
- Climate: set temperature, set HVAC mode, turn on, turn off.

Switch and climate actions, and light turn-off actions, require confirmation. Climate targets are restricted to 5°C to 30°C. Locks, alarms, covers, user administration, configuration changes and arbitrary service calls are not exposed.

Keep the app updated, use Home Assistant Ingress, do not publish or forward port 8000, and do not expose the app container to untrusted networks. Test first on a non-critical Home Assistant installation. This is an experimental release, not a safety-critical controller.

See [the app documentation](jarvis_core/README.md), [deployment notes](DEPLOYMENT-NOTES.md) and [security policy](SECURITY.md).

## Development

Requirements: Python 3.12+ and Node.js 22+.

Backend:
```bash
pip install -r backend/requirements.txt
cd backend
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Frontend, in a second terminal:
```bash
cd frontend
npm ci
npm run dev
```

Run backend safety tests from the repository root:
```bash
PYTHONPATH=jarvis_core/backend pytest -q jarvis_core/backend/tests
```

Run the frontend production build from `jarvis_core/frontend` with `npm ci && npm run build`.

Never commit API keys, Home Assistant tokens, database files, private household data or logs containing credentials.

## Licence

MIT. See [LICENSE](LICENSE).
