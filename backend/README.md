# JARVIS Core backend

FastAPI coordinator for the React interface. Local Ollama and OpenRouter are independent providers. Provider histories are isolated in SQLite. A provider failure is returned directly; local requests are never silently forwarded to the cloud.

Home Assistant device access is not implemented in Core v1. No HA API token is requested or stored.

Local development: install requirements, set OPENROUTER_API_KEY / OPENROUTER_MODEL and/or OLLAMA_BASE_URL / OLLAMA_MODEL, then run `uvicorn app.main:app --host 127.0.0.1 --port 8000` from this directory.
