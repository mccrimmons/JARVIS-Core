# JARVIS Core Roadmap

This roadmap reflects the current prototype and intended direction. It is not a delivery commitment.

## Foundation
- [x] Preserve the existing React/Three.js HUD.
- [x] Add a FastAPI backend and WebSocket event stream.
- [x] Add separate Ollama and OpenRouter provider clients.
- [x] Persist provider-isolated conversation transcripts in SQLite.
- [ ] Complete end-to-end installation and runtime validation on Home Assistant OS.
- [ ] Add automated backend and frontend tests.

## Privacy, memory and routing
- [ ] Replace keyword-only Auto routing with explicit, inspectable routing rules.
- [ ] Add user-controlled memory with retention, export and deletion controls.
- [ ] Design safe sharing of selected context between local and cloud providers.
- [ ] Add configurable usage and cost tracking for cloud inference.

## Home Assistant
- [ ] Introduce a narrowly scoped, read-only entity data interface.
- [ ] Add explicit allowlists and audit logging.
- [ ] Keep device control disabled by default.
- [ ] Add device control only after permission boundaries and confirmation flows are tested.

## Voice
- [ ] Add speech-to-text integration.
- [ ] Add Piper text-to-speech playback.
- [ ] Add push-to-talk and configurable wake-word support.

## Community release
- [ ] Publish installation and troubleshooting documentation.
- [ ] Add CI checks and reproducible release builds.
- [ ] Document supported hardware, architectures and known limitations.
