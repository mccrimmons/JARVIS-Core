# JARVIS Core
JARVIS provides a central coordinator and conversation interface.

OpenRouter and Ollama are independent providers. Provider histories are stored separately. No Home Assistant API token or device-control capability is configured in this release.

Conversation messages persist in `/data/jarvis.sqlite3`. Back up app data through Home Assistant backups. Check the app log for startup and provider errors.
