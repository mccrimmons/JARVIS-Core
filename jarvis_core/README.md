# JARVIS Core 0.2.0

JARVIS Core is a Home Assistant app providing AI chat, provider routing, persistent conversation history and guarded Home Assistant integration.

## Installation

Install this app from the JARVIS Core repository through Home Assistant Apps. Configure Ollama and/or OpenRouter in the app Configuration panel, then start the app and open JARVIS from the sidebar.

## Home Assistant access

Version 0.2.0 enables the Home Assistant API proxy with `homeassistant_api: true`. This gives the app's Supervisor token administrator-level access to Home Assistant's Core API. Treat the app as a privileged integration and do not expose it outside Home Assistant.

JARVIS reads live states for supported entities and supplies the live snapshot only to the local Ollama provider. The OpenRouter provider receives no live Home Assistant entity snapshot and excludes local-only assistant replies from its conversation history. If cloud generation fails and the request falls back to the local provider, only the local provider receives Home Assistant context.

The guarded action API currently permits only:
- lights: turn on, turn off, toggle
- switches: turn on, turn off, toggle
- scenes: activate
- climate: set temperature, set HVAC mode, turn on, turn off

Switch and climate operations, and light turn-off operations, require an explicit confirmation. Climate targets are limited to 5°C through 30°C. Locks, alarms, covers, user administration, configuration changes and arbitrary service calls are not exposed.

## Security and limitations

The Supervisor token is privileged and is not a per-service scoped token. The allowlist and confirmation flow are application safeguards, not a separate Home Assistant permission boundary. Anyone able to compromise the app backend could potentially use its Home Assistant API permission. Keep the app updated, use authenticated Home Assistant Ingress, never publish or forward port 8000, and do not expose the app container to untrusted clients.

Pending confirmations are stored in the app's SQLite database, expire after two minutes and are consumed once. Device-state verification polls for the expected result for up to five seconds. Toggle verification requires a change from the recorded prior state. Scenes and devices that do not report an expected state are reported as submitted but unverified.

## Voice

The microphone button captures browser audio and sends 16 kHz mono PCM to the preferred Home Assistant Assist pipeline for speech recognition. Assistant replies can be spoken using the pipeline's configured text-to-speech engine. Configure Whisper as the STT provider and Piper as the TTS provider in Home Assistant Assist before using voice. Browser microphone permission is required; use the Home Assistant Ingress panel over HTTPS.

## Persistent data

Conversation history remains in `/data/jarvis.sqlite3`. Updating the app does not require deleting app data or reinstalling.
