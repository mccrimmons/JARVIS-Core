# Deployment notes

JARVIS Core is distributed as a Home Assistant app repository package.

## Install

1. Take a Home Assistant backup.
2. Open **Settings → Apps → Repositories**.
3. Add `https://github.com/mccrimmons/JARVIS-Core`.
4. Wait for the repository refresh.
5. Find **JARVIS Core**, install it and open the Configuration tab.
6. Configure Ollama and/or OpenRouter, then start the app.
7. Open JARVIS from the Home Assistant sidebar.

The repository contains the root-level `jarvis_core` app directory used by the Home Assistant repository installer. The `home_assistant_app/jarvis_core` directory is retained as a synchronized package copy for local development and packaging workflows.

## Network and permissions

The app uses Home Assistant Ingress and does not require an unauthenticated host port. Do not publish or forward port 8000. The Ollama base URL must be reachable from inside the app container; `localhost` is not the Home Assistant host or another app.

The app declares `homeassistant_api: true`, which provides an administrator-level Supervisor token for the Home Assistant Core API. The app's service allowlist and confirmations are safeguards, not a separate permission boundary. Keep the app behind authenticated Ingress.

## Voice prerequisites

Configure the Home Assistant Assist pipeline with a supported speech-to-text engine (for example Whisper) and text-to-speech engine (for example Piper). Use a browser that can grant microphone access to the authenticated Ingress page.

## Validation

The GitHub Actions workflow runs backend compilation and safety tests, the frontend production build, release mirror checks and the Home Assistant app Docker build.

A green CI run does not replace a clean runtime test on Home Assistant OS. Before relying on the app, test installation, provider connectivity, local/cloud context isolation, Whisper transcription, Piper playback, confirmations, device state verification and app restart behaviour on a non-critical HA instance.
