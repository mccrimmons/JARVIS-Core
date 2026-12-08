# Deployment notes

Prepared for Home Assistant OS local apps, not yet built on the Dell.

1. Make a full Home Assistant backup.
2. Confirm `/local_apps` is accessible through Terminal & SSH or Samba.
3. Copy the contents of `home_assistant_app/jarvis_core` directly into `/local_apps/jarvis_core`.
4. In Settings → Apps, choose Check for updates, find JARVIS Core under Local apps and install.
5. Configure provider settings in the app Configuration tab, start it, then open JARVIS from the sidebar.

The first build downloads Node and Python dependencies. The app uses HA Ingress and does not publish an unauthenticated host port. `localhost` inside the app container is not the HA host or another app.

No HA token is included. Device access is deferred until a constrained read-only boundary is designed and tested.
