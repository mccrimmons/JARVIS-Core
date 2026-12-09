import asyncio
import pytest
from pydantic import ValidationError

from app.assist_voice import AssistVoiceError, transcribe
from app.main import HAConfirmation


def test_transcribe_rejects_unexpected_sample_rate():
    with pytest.raises(AssistVoiceError, match="16 kHz"):
        asyncio.run(transcribe(b"\\x00" * 1600, sample_rate=48000))


def test_confirmation_requires_a_real_boolean():
    assert HAConfirmation(action_id="abc", approved=True).approved is True
    with pytest.raises(ValidationError):
        HAConfirmation(action_id="abc", approved="false")
