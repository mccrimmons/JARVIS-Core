# JARVIS Core backend

FastAPI coordinator for the React interface and Home Assistant integration.

## Provider boundary

Ollama and OpenRouter are separate provider destinations. Live Home Assistant entity/device/area context is added only to local Ollama messages. OpenRouter receives cloud-safe conversation history, which excludes local-only and Home Assistant-only assistant replies. Fallback uses the selected provider's own message set and must not forward the local prompt or HA snapshot to OpenRouter.

## Home Assistant integration

The backend reads supported entity states and registry metadata, then exposes an application-level allowlist for lights, switches, scenes and climate actions. Consequential actions use persisted, expiring, consume-once confirmations. Device actions are reported as verified only when the expected state is observed.

The app's Supervisor token is administrator-level. The allowlist is not a separate API permission boundary. Keep the backend behind authenticated Home Assistant Ingress and never expose its port directly.

## Voice

The backend connects to the Home Assistant Assist WebSocket pipeline for STT and TTS. Incoming transcription audio must be 16 kHz mono 16-bit PCM. TTS audio downloads are restricted to the Supervisor host and the expected Home Assistant TTS proxy path.

## Local development

Install requirements from this directory, configure the environment variables supported by `app/config.py`, then run:

```bash
uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Never commit provider keys, Home Assistant tokens, SQLite databases or private household data.
