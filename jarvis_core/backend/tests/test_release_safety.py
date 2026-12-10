import time
from app import store


def test_cloud_history_excludes_local_only_assistant_replies(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "DB_PATH", tmp_path / "test.sqlite3")
    store.add_message("default", "user", "What is the kitchen temperature?", "cloud", "u1")
    store.add_message("default", "assistant", "Kitchen is 19 degrees.", "local", "a1")
    store.add_message("default", "assistant", "Light switched on.", "home_assistant", "a2")
    store.add_message("default", "assistant", "Hello from cloud.", "cloud", "a3")
    history = store.recent_messages("default", provider="cloud", limit=20)
    assert [item["content"] for item in history] == [
        "What is the kitchen temperature?", "Hello from cloud."
    ]


def test_pending_confirmation_is_persisted_and_consumed_once(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "DB_PATH", tmp_path / "test.sqlite3")
    payload = {"entity_id": "switch.test", "service": "turn_on"}
    store.save_pending_action("confirmation-1", payload, time.time() + 120)
    assert store.consume_pending_action("confirmation-1") == payload
    assert store.consume_pending_action("confirmation-1") is None


def test_expired_confirmation_is_not_returned(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "DB_PATH", tmp_path / "test.sqlite3")
    store.save_pending_action("expired", {"entity_id": "switch.test"}, time.time() - 1)
    assert store.consume_pending_action("expired") is None


def test_transcribe_rejects_unexpected_sample_rate():
    import asyncio
    from app.assist_voice import AssistVoiceError, transcribe

    try:
        asyncio.run(transcribe(b"\\x00" * 1600, sample_rate=48000))
    except AssistVoiceError as exc:
        assert "16 kHz" in str(exc)
    else:
        raise AssertionError("Unexpected sample rate should be rejected")
