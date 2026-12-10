# Security Policy

JARVIS Core 0.2.0 is experimental. Do not expose it directly to the internet or use it as a safety-critical controller.

## Reporting a vulnerability

Do not publish secrets, household data or exploit details in a public issue. Use GitHub's private vulnerability reporting feature where available.

## Privileged Home Assistant access

The app configuration enables `homeassistant_api: true`. The resulting Supervisor token has administrator-level access to the Home Assistant Core API and is not scoped to the JARVIS action allowlist.

The action allowlist, confirmation flow and state verification reduce accidental or model-generated misuse, but they are application safeguards. They are not a separate Home Assistant permission boundary. A compromised app backend could potentially use the broader token permission.

## Safe configuration

- Keep the app behind authenticated Home Assistant Ingress.
- Never publish, reverse-proxy publicly or port-forward the app's port 8000.
- Do not expose the app container to untrusted clients or networks.
- Keep Home Assistant and the app updated.
- Store OpenRouter credentials only in Home Assistant app options or secure environment variables.
- Never put API keys in frontend `VITE_` variables or commit them.
- Never commit Home Assistant tokens, personal configuration, SQLite databases or logs containing credentials.
- Test first on a non-critical Home Assistant installation.

## Provider privacy

Live Home Assistant entity context is supplied only to the local Ollama provider. OpenRouter receives cloud-safe conversation history and does not receive the live entity snapshot or local/Home Assistant-only assistant replies. Do not treat automatic provider routing as a privacy classifier.
