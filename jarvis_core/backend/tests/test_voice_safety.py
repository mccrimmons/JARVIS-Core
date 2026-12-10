import asyncio
import pytest
from pydantic import ValidationError

from app.assist_voice import AssistVoiceError, transcribe
from app.main import HAConfirmation, route_provider


def test_transcribe_rejects_unexpected_sample_rate():
    with pytest.raises(AssistVoiceError, match="16 kHz"):
        asyncio.run(transcribe(b"\\x00" * 1600, sample_rate=48000))


def test_confirmation_requires_a_real_boolean():
    assert HAConfirmation(action_id="abc", approved=True).approved is True
    with pytest.raises(ValidationError):
        HAConfirmation(action_id="abc", approved="false")



class HangingAssistSocket:
    async def recv(self):
        await asyncio.sleep(1)


def test_assist_websocket_receive_has_a_timeout():
    from app.assist_voice import _receive

    with pytest.raises(AssistVoiceError, match="timed out"):
        asyncio.run(_receive(
            HangingAssistSocket(),
            timeout=0.001,
            timeout_message="Assist pipeline timed out.",
        ))



def test_tts_public_home_assistant_url_is_routed_through_supervisor():
    from app.assist_voice import _supervisor_tts_url

    result = _supervisor_tts_url(
        "http://homeassistant.local:8123/api/tts_proxy/abc.mp3"
    )
    assert result == "http://supervisor/core/api/tts_proxy/abc.mp3"


def test_tts_supervisor_relative_url_is_preserved():
    from app.assist_voice import _supervisor_tts_url

    result = _supervisor_tts_url("/core/api/tts_proxy/abc.mp3")
    assert result == "http://supervisor/core/api/tts_proxy/abc.mp3"


def test_tts_rejects_non_proxy_url_paths():
    from app.assist_voice import _supervisor_tts_url

    with pytest.raises(AssistVoiceError, match="unsupported speech-audio URL"):
        _supervisor_tts_url("http://example.com/private/file.mp3")



def test_tts_download_auth_uses_supervisor_bearer_token(monkeypatch):
    from app.assist_voice import _tts_download_headers

    monkeypatch.setenv("SUPERVISOR_TOKEN", "test-supervisor-token")
    assert _tts_download_headers() == {
        "Authorization": "Bearer test-supervisor-token"
    }


def test_household_requests_are_forced_to_local_even_when_cloud_requested():
    options = {
        "ollama_base_url": "http://ollama:11434",
        "ollama_model": "qwen2.5:3b-instruct-16k",
        "openrouter_api_key": "configured",
        "openrouter_model": "openrouter/free",
    }
    assert route_provider("cloud", "What's the temperature in the kitchen?", options) == "local"


def test_general_requests_can_still_use_cloud_when_requested():
    options = {
        "ollama_base_url": "http://ollama:11434",
        "ollama_model": "qwen2.5:3b-instruct-16k",
        "openrouter_api_key": "configured",
        "openrouter_model": "openrouter/free",
    }
    assert route_provider("cloud", "Explain how transformer models work.", options) == "cloud"
