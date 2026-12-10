# JARVIS Core 0.2.0

JARVIS Core is a Home Assistant app providing AI chat, provider routing, persistent conversation history, guarded Home Assistant integration and Assist voice transport.

## Installation

Install this app from the JARVIS Core repository through Home Assistant Apps. Configure Ollama and/or OpenRouter in the app Configuration panel, start the app, then open JARVIS from the sidebar. See the repository [installation guide](../../README.md).

## Home Assistant access

Version 0.2.0 enables the Home Assistant API proxy with `homeassistant_api: true`. This gives the app's Supervisor token administrator-level access to Home Assistant's Core API. Treat the app as a privileged integration and do not expose it outside authenticated Home Assistant Ingress.

JARVIS reads supported live entity states and registry metadata, including device and area associations. The live snapshot is added only to the local Ollama provider context. OpenRouter receives no live Home Assistant snapshot and cloud history excludes local-only and Home Assistant-only assistant replies. A fallback request uses the target provider's own message set.

The guarded action API currently permits only:
- Lights: turn on, turn off, toggle.
- Switches: turn on, turn off, toggle.
- Scenes: activate.
- Climate: set temperature, set HVAC mode, turn on, turn off.

Switch and climate operations, and light turn-off operations, require explicit confirmation. Climate targets are limited to 5°C through 30°C. Locks, alarms, covers, user administration, configuration changes and arbitrary service calls are not exposed.

## Security and limitations

The Supervisor token is privileged and is not a per-service scoped token. The allowlist and confirmation flow are application safeguards, not a separate Home Assistant permission boundary. Anyone able to compromise the app backend could potentially use its Home Assistant API permission. Keep the app updated, use authenticated Home Assistant Ingress, never publish or forward port 8000, and do not expose the app container to untrusted clients.

Pending confirmations are stored in SQLite, expire after two minutes and are consumed once. Device-state verification polls for the expected result for up to five seconds. Toggle verification requires a change from the recorded prior state. Actions that do not report an expected state are returned as submitted but unverified.

## Voice

The microphone button captures browser audio, resamples it to 16 kHz mono PCM and sends it to the configured Home Assistant Assist speech-to-text pipeline. Assistant replies can be spoken using the pipeline's configured text-to-speech engine. Configure Whisper as STT and Piper as TTS in Home Assistant Assist before using voice. Browser microphone permission is required; use the Home Assistant Ingress panel over HTTPS.

## Provider configuration

Set the Ollama base URL to an address reachable from the app container and use the exact model tag installed on the Ollama host. For Ollama on another LAN machine, use its LAN IP and port, not `localhost`. OpenRouter is optional and its API key should be entered only in the app's Configuration panel.

## Persistent data

Conversation history and pending confirmations remain in `/data/jarvis.sqlite3`. Back up app data through Home Assistant backups. Updating the app does not require deleting app data or reinstalling.
