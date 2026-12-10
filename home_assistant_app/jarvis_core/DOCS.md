# JARVIS Core documentation

## Install

Install the JARVIS Core repository from **Settings → Apps → Repositories** using:

`https://github.com/mccrimmons/JARVIS-Core`

After Home Assistant refreshes the repository, install JARVIS Core, configure one or both providers, start the app and open it from the sidebar.

## Configure providers

- Ollama: use a base URL reachable from the app container and the exact model tag installed on the Ollama host. For a separate machine, use its LAN IP and port. `localhost` refers to the app container itself.
- OpenRouter: enter the API key and model ID in the Home Assistant app Configuration tab. This is optional for local-only use.
- Voice: configure a Home Assistant Assist pipeline with a speech-to-text provider such as Whisper and a text-to-speech provider such as Piper. Grant browser microphone permission.

## Security

The app requests Home Assistant Core API access through `homeassistant_api: true`, which gives its Supervisor token administrator-level API access. The in-app action allowlist and confirmation flow are not a separate permission boundary. Use authenticated Ingress only. Do not expose port 8000 or forward it from your router.

Live Home Assistant context is sent only to local Ollama. OpenRouter receives cloud-safe conversation messages without the live entity snapshot or local/Home Assistant-only assistant replies.

## Data and troubleshooting

Conversation history and pending confirmations are stored in `/data/jarvis.sqlite3`. Back up the app through Home Assistant backups.

- Provider connection errors: verify the base URL, model name and network reachability from the app container.
- OpenRouter errors: verify the API key and model ID in app options.
- No voice input: check browser microphone permission and the Assist STT pipeline.
- No spoken reply: check the Assist TTS pipeline and speaker/browser playback.
- Home Assistant action unavailable: check the app log, entity availability and whether the requested action is within the allowlist. Some devices may accept a service call but not expose a state that can be verified.

Review the app README and SECURITY.md before enabling this experimental integration on a household installation.
