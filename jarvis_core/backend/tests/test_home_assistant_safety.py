import asyncio
from datetime import datetime, timezone
from types import SimpleNamespace

import pytest

from app import home_assistant as ha
from app import main


def run(coro):
    return asyncio.run(coro)


def test_action_allowlist_rejects_unapproved_domains():
    with pytest.raises(ha.HomeAssistantError, match="not permitted"):
        run(ha.propose_action("lock", "unlock", "lock.front_door"))


def test_light_action_rejects_unapproved_service_fields(monkeypatch):
    async def fake_states():
        return [{"entity_id": "light.desk", "state": "off", "attributes": {}}]

    monkeypatch.setattr(ha, "states", fake_states)
    with pytest.raises(ha.HomeAssistantError, match="unsupported fields"):
        run(ha.propose_action("light", "turn_on", "light.desk", {"brightness": 120}))


def test_climate_temperature_is_range_checked_before_api_call():
    with pytest.raises(ha.HomeAssistantError, match="between 5"):
        run(ha.propose_action("climate", "set_temperature", "climate.lounge", {"temperature": 31}))


def test_switch_action_persists_confirmation_and_before_state(monkeypatch):
    saved = {}

    async def fake_states():
        return [{
            "entity_id": "switch.desk",
            "state": "off",
            "attributes": {"friendly_name": "Desk"},
        }]

    def fake_save(action_id, payload, expires_at):
        saved.update(id=action_id, payload=payload, expires_at=expires_at)

    monkeypatch.setattr(ha, "states", fake_states)
    monkeypatch.setattr(ha, "save_pending_action", fake_save)

    result = run(ha.propose_action("switch", "turn_on", "switch.desk"))

    assert result["status"] == "confirmation_required"
    assert saved["payload"]["before_state"] == "off"
    assert saved["payload"]["name"] == "Desk"
    assert saved["payload"]["service_data"]["entity_id"] == "switch.desk"
    assert saved["expires_at"] > datetime.now(timezone.utc).timestamp()


def test_execute_action_reports_verified_device_transition(monkeypatch):
    calls = []

    async def fake_request(method, path, **kwargs):
        calls.append((method, path, kwargs))

    async def fake_states():
        return [{"entity_id": "switch.desk", "state": "on", "attributes": {}}]

    monkeypatch.setattr(ha, "request", fake_request)
    monkeypatch.setattr(ha, "states", fake_states)

    result = run(ha.execute_action({
        "domain": "switch",
        "service": "turn_on",
        "entity_id": "switch.desk",
        "service_data": {"entity_id": "switch.desk"},
        "before_state": "off",
    }))

    assert calls[0][0:2] == ("POST", "services/switch/turn_on")
    assert result["status"] == "executed"
    assert result["verified"] is True
    assert result["state"] == "on"


def test_confirmation_is_consumed_once(monkeypatch):
    payload = {
        "id": "confirmation-1",
        "domain": "switch",
        "service": "turn_on",
        "entity_id": "switch.desk",
        "service_data": {"entity_id": "switch.desk"},
        "before_state": "off",
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    remaining = [payload]

    def fake_consume(action_id):
        assert action_id == "confirmation-1"
        return remaining.pop(0) if remaining else None

    async def fake_execute(item):
        return {"status": "executed", "verified": True, "entity_id": item["entity_id"]}

    monkeypatch.setattr(ha, "consume_pending_action", fake_consume)
    monkeypatch.setattr(ha, "execute_action", fake_execute)

    first = run(ha.confirm_action("confirmation-1", True))
    assert first["verified"] is True

    with pytest.raises(ha.HomeAssistantError, match="expired or no longer exists"):
        run(ha.confirm_action("confirmation-1", True))


def test_local_provider_failure_falls_back_without_sending_local_context_to_cloud(monkeypatch):
    local_messages = [
        {"role": "system", "content": "PRIVATE HA SNAPSHOT: kitchen is 19 degrees"},
        {"role": "user", "content": "What is the kitchen temperature?"},
    ]
    cloud_messages = [
        {"role": "user", "content": "What can you tell me about the weather?"},
    ]
    received = {}

    async def fail_local(messages, model):
        received["local"] = messages
        raise main.ProviderError("Ollama unavailable")

    async def answer_cloud(messages, model):
        received["cloud"] = messages
        return "Cloud response", "test-cloud-model"

    async def no_broadcast(_event):
        return None

    monkeypatch.setattr(main, "provider_is_configured", lambda *args, **kwargs: True)
    monkeypatch.setattr(main, "ollama_chat", fail_local)
    monkeypatch.setattr(main, "openrouter_chat", answer_cloud)
    monkeypatch.setattr(main, "broadcast", no_broadcast)

    req = SimpleNamespace(provider="local", content="What is the kitchen temperature?", local_model="local-model", cloud_model="cloud-model")
    answer = run(main.generate_with_fallback(
        req,
        {"local": local_messages, "cloud": cloud_messages},
        {},
    ))

    assert answer[0] == "Cloud response"
    assert received["local"] == local_messages
    assert received["cloud"] == cloud_messages
    assert "PRIVATE HA SNAPSHOT" not in str(received["cloud"])
