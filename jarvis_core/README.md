# JARVIS Core 0.2.0

JARVIS Core is a Home Assistant app providing AI chat, provider routing, persistent conversation history and guarded Home Assistant integration.

## Installation

Install this app from the JARVIS Core repository through Home Assistant Apps. Configure Ollama and/or OpenRouter in the app Configuration panel, then start the app and open JARVIS from the sidebar.

## Home Assistant access

Version 0.2.0 enables the Home Assistant API proxy with `homeassistant_api: true`. This gives the app's Supervisor token administrator-level access to Home Assistant's Core API. Treat the app as a privileged integration and do not expose it outside Home Assistant.

JARVIS reads live states for supported entities and supplies a bounded snapshot to the AI provider. The guarded action API currently permits only:
- lights: turn on, turn off, toggle
- switches: turn on, turn off, toggle
- scenes: activate
- climate: set temperature, set HVAC mode, turn on, turn off

Switch and climate operations, and light turn-off operations, require an explicit confirmation. Climate targets are limited to 5°C through 30°C. Locks, alarms, covers, user administration, configuration changes and arbitrary service calls are not exposed.

## Security and limitations

The allowlist and confirmation flow are application safeguards, not a separate Home Assistant permission boundary. Anyone able to compromise the app backend could potentially use its Home Assistant API permission. Keep the app updated and restrict access to the Home Assistant interface.

The backend verifies the entity state after a service call and reports whether it was verified. A submitted service call is not described as successful unless a resulting state can be read.

## Voice

The microphone button captures browser audio and sends 16 kHz mono PCM to the preferred Home Assistant Assist pipeline for speech recognition. Assistant replies can be spoken using the pipeline's configured text-to-speech engine. Configure Whisper as the STT provider and Piper as the TTS provider in Home Assistant Assist before using voice. Browser microphone permission is required; use the Home Assistant Ingress panel over HTTPS.

## Persistent data

Conversation history remains in `/data/jarvis.sqlite3`. Updating the app does not require deleting app data or reinstalling.
