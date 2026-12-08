# Security Policy

JARVIS Core is an early-stage project. Do not expose it directly to the internet or use it as a safety-critical controller.

## Reporting a vulnerability

Please do not publish secrets or exploit details in a public issue. Contact the repository maintainer privately through GitHub's security reporting feature where available.

## Safe configuration

- Keep OpenRouter API keys in Home Assistant app options or secure environment variables.
- Never put keys in frontend `VITE_` variables or commit them.
- Do not commit Home Assistant tokens, personal configuration, SQLite databases or logs containing credentials.
- Keep Home Assistant authentication enabled and use Ingress.
- Device control is not part of the current release.
