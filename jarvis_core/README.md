# JARVIS Core local Home Assistant app

For Home Assistant OS. Install the contents of this folder directly into `/local_apps/jarvis_core/` using Terminal & SSH or Samba. The `Dockerfile`, `config.yaml`, and `run.sh` must be directly inside that folder.

Then go to Settings → Apps, open the top-right menu, choose Check for updates, find JARVIS Core under Local apps and install it. Configure provider settings in the app Configuration tab, start it, then open JARVIS from the sidebar.

The first build downloads Node and Python dependencies and may take several minutes. This app uses Home Assistant Ingress and does not publish an unauthenticated LAN port.

Ollama's URL must be reachable from inside the JARVIS app container. `localhost` means the JARVIS container itself, not the HA host or another app.

Core v1 includes real text chat, provider routing, WebSocket events, and SQLite persistence. It does not yet control HA entities, process microphone audio, or speak through Piper. No HA token is configured.
