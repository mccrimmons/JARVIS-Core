"""Home Assistant Assist pipeline transport for Whisper STT and Piper TTS."""
import asyncio
import json
import logging
import os
import uuid
from urllib.parse import urlsplit

import httpx
import websockets

log = logging.getLogger("jarvis.voice")


class AssistVoiceError(RuntimeError):
    pass


def _ws_url():
    base = os.getenv("JARVIS_HA_WS_URL", "ws://supervisor/core/websocket")
    return base


def _token():
    token = os.getenv("SUPERVISOR_TOKEN", "")
    if not token:
        raise AssistVoiceError("Home Assistant API access is not enabled for this app.")
    return token


async def _receive(ws, timeout=15, timeout_message="Home Assistant did not respond in time."):
    try:
        return await asyncio.wait_for(ws.recv(), timeout=timeout)
    except asyncio.TimeoutError as exc:
        raise AssistVoiceError(timeout_message) from exc


async def _connect():
    ws = None
    try:
        ws = await websockets.connect(
            _ws_url(), max_size=20 * 1024 * 1024, open_timeout=10, close_timeout=5
        )
        greeting = json.loads(await _receive(
            ws, 10, "Timed out waiting for the Home Assistant WebSocket handshake."
        ))
        if greeting.get("type") != "auth_required":
            raise AssistVoiceError("Unexpected Home Assistant WebSocket handshake.")
        await ws.send(json.dumps({"type": "auth", "access_token": _token()}))
        auth = json.loads(await _receive(
            ws, 10, "Timed out waiting for Home Assistant WebSocket authentication."
        ))
        if auth.get("type") != "auth_ok":
            raise AssistVoiceError("Home Assistant WebSocket authentication failed.")
        return ws
    except AssistVoiceError:
        if ws is not None:
            await ws.close()
        raise
    except (OSError, asyncio.TimeoutError, websockets.WebSocketException, json.JSONDecodeError) as exc:
        if ws is not None:
            await ws.close()
        raise AssistVoiceError("Could not establish the Home Assistant Assist connection.") from exc


async def _command(ws, command):
    command_id = int(uuid.uuid4().int % 2_000_000_000) + 1
    command["id"] = command_id
    await ws.send(json.dumps(command))
    while True:
        try:
            response = json.loads(await _receive(
                ws, 15, "Home Assistant did not acknowledge the Assist command."
            ))
        except json.JSONDecodeError as exc:
            raise AssistVoiceError("Home Assistant returned an invalid Assist acknowledgement.") from exc
        if response.get("id") != command_id:
            continue
        if not response.get("success"):
            raise AssistVoiceError(response.get("error", {}).get("message", "Home Assistant rejected Assist command."))
        return command_id


async def transcribe(pcm: bytes, sample_rate: int = 16000) -> str:
    if sample_rate != 16000:
        raise AssistVoiceError("Audio must be supplied at 16 kHz.")
    if not pcm or len(pcm) < 1600 or len(pcm) % 2:
        raise AssistVoiceError("No usable 16-bit microphone audio was received.")
    if len(pcm) > 12 * 1024 * 1024:
        raise AssistVoiceError("Recording is too long. Please try a shorter message.")
    ws = await _connect()
    try:
        run_id = await _command(ws, {
            "type": "assist_pipeline/run", "start_stage": "stt", "end_stage": "stt",
            "input": {"sample_rate": sample_rate}, "timeout": 90,
        })
        handler = None
        transcript = ""
        while True:
            message = await _receive(
                ws, 100, "Home Assistant speech recognition timed out. Please try again."
            )
            if isinstance(message, bytes):
                continue
            item = json.loads(message)
            if item.get("id") != run_id:
                continue
            if item.get("type") == "event":
                data = item.get("event", {}).get("data", {})
                kind = item.get("event", {}).get("type")
                if kind == "run-start":
                    handler = data.get("runner_data", {}).get("stt_binary_handler_id")
                    if handler is None:
                        raise AssistVoiceError("Assist pipeline did not provide an audio handler.")
                elif kind == "stt-start":
                    if handler is None:
                        raise AssistVoiceError("Assist pipeline did not initialise speech recognition.")
                    for offset in range(0, len(pcm), 32000):
                        await ws.send(bytes([handler]) + pcm[offset:offset + 32000])
                    await ws.send(bytes([handler]))
                elif kind == "stt-end":
                    transcript = (data.get("stt_output") or {}).get("text", "").strip()
                elif kind == "error":
                    raise AssistVoiceError(data.get("message", "Speech recognition failed."))
                elif kind == "run-end":
                    break
        if not transcript:
            raise AssistVoiceError("Whisper did not recognise any speech.")
        return transcript
    except (OSError, websockets.WebSocketException, json.JSONDecodeError) as exc:
        raise AssistVoiceError("The Home Assistant speech recognition stream failed.") from exc
    finally:
        await ws.close()


def _supervisor_tts_url(returned_url: str) -> str:
    """Map HA's relative or public TTS proxy URL onto the internal Supervisor route."""
    parsed = urlsplit(str(returned_url))
    path = parsed.path if parsed.scheme or parsed.netloc else str(returned_url).split("?", 1)[0]
    if path.startswith("/core/api/tts_proxy/"):
        return "http://supervisor" + path
    if path.startswith("/api/tts_proxy/"):
        return "http://supervisor/core" + path
    raise AssistVoiceError("Home Assistant returned an unsupported speech-audio URL path.")


def _tts_download_headers() -> dict[str, str]:
    """Authenticate the internal TTS proxy request with the Supervisor token."""
    return {"Authorization": f"Bearer {_token()}"}


async def speak(text: str) -> tuple[bytes, str]:
    """Generate speech through the configured Assist pipeline and fetch it internally."""
    ws = await _connect()
    stage = "Assist TTS pipeline"
    try:
        run_id = await _command(ws, {
            "type": "assist_pipeline/run", "start_stage": "tts", "end_stage": "tts",
            "input": {"text": text[:4000]}, "timeout": 90,
        })
        output = None
        while True:
            message = await _receive(
                ws, 100, "Home Assistant speech generation timed out. Please try again."
            )
            if isinstance(message, bytes):
                continue
            item = json.loads(message)
            if item.get("id") != run_id:
                continue
            if item.get("type") == "event":
                kind = item.get("event", {}).get("type")
                data = item.get("event", {}).get("data", {})
                if kind == "tts-end":
                    output = data.get("tts_output") or {}
                elif kind == "error":
                    raise AssistVoiceError(
                        f"Home Assistant TTS pipeline error: {data.get('message', 'unknown pipeline error')}"
                    )
                elif kind == "run-end":
                    break

        if not output or not output.get("url") or not output.get("token"):
            raise AssistVoiceError("Assist pipeline completed without returning a speech URL and token.")

        # HA may return a relative URL or an absolute URL based on its public
        # hostname. The add-on must fetch through the Supervisor Core proxy,
        # not depend on the browser-facing hostname being resolvable internally.
        stage = "audio download"
        proxy_url = _supervisor_tts_url(output["url"])
        async with httpx.AsyncClient(timeout=httpx.Timeout(45.0, connect=8.0), follow_redirects=False) as client:
            response = await client.get(proxy_url, headers=_tts_download_headers())
            if response.status_code != 200:
                raise AssistVoiceError(
                    f"Home Assistant audio download returned HTTP {response.status_code}."
                )
            content_type = response.headers.get("content-type", "").split(";", 1)[0].strip()
            if not response.content:
                raise AssistVoiceError("Home Assistant returned an empty speech-audio file.")
            if len(response.content) > 20 * 1024 * 1024:
                raise AssistVoiceError("Generated speech audio exceeded the 20 MB limit.")
            mime_type = content_type or output.get("mime_type") or "audio/ogg"
            if not mime_type.startswith("audio/"):
                raise AssistVoiceError(
                    f"Home Assistant returned a non-audio response ({mime_type})."
                )
            log.info("Assist TTS succeeded: mime_type=%s bytes=%d", mime_type, len(response.content))
            return response.content, mime_type
    except AssistVoiceError as exc:
        log.warning("Assist TTS failed during %s: %s", stage, exc)
        raise
    except (OSError, websockets.WebSocketException, httpx.HTTPError, json.JSONDecodeError) as exc:
        log.exception("Assist TTS transport failure during %s", stage)
        raise AssistVoiceError(f"Home Assistant {stage} failed ({type(exc).__name__}).") from exc
    finally:
        await ws.close()
