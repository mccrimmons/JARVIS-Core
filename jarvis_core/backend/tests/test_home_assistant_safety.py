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
        {"role": "user", "content": "Explain cloud computing."},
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

    req = SimpleNamespace(provider="local", content="Explain cloud computing.", local_model="local-model", cloud_model="cloud-model")
    answer = run(main.generate_with_fallback(
        req,
        {"local": local_messages, "cloud": cloud_messages},
        {},
    ))

    assert answer[0] == "Cloud response"
    assert received["local"] == local_messages
    assert received["cloud"] == cloud_messages
    assert "PRIVATE HA SNAPSHOT" not in str(received["cloud"])


def test_home_assistant_intent_does_not_fall_back_to_cloud(monkeypatch):
    cloud_called = False

    async def fail_local(messages, model):
        raise main.ProviderError("Ollama timed out")

    async def answer_cloud(messages, model):
        nonlocal cloud_called
        cloud_called = True
        return "Cloud response", "test-cloud-model"

    async def no_broadcast(_event):
        return None

    monkeypatch.setattr(main, "provider_is_configured", lambda *args, **kwargs: True)
    monkeypatch.setattr(main, "ollama_chat", fail_local)
    monkeypatch.setattr(main, "openrouter_chat", answer_cloud)
    monkeypatch.setattr(main, "broadcast", no_broadcast)

    req = SimpleNamespace(
        provider="local",
        content="What is the kitchen temperature?",
        local_model="local-model",
        cloud_model="cloud-model",
    )
    with pytest.raises(main.ProviderError, match="LOCAL: Ollama timed out"):
        run(main.generate_with_fallback(
            req,
            {"local": [{"role": "user", "content": req.content}],
             "cloud": [{"role": "user", "content": req.content}]},
            {},
        ))

    assert cloud_called is False


def test_explicit_instruction_not_to_use_home_assistant_skips_context():
    assert main.requires_ha_context("Reply with exactly OK. Do not use Home Assistant.") is False


def test_simple_local_chat_skips_home_assistant_context(monkeypatch):
    async def unexpected_context():
        raise AssertionError("Simple chat should not fetch Home Assistant context")

    async def no_broadcast(_event):
        return None

    async def answer_local(messages, model):
        return "OK", "test-local-model"

    monkeypatch.setattr(main, "get_options", lambda: {
        "history_limit": 12,
        "ollama_base_url": "http://ollama.local:11434",
        "ollama_model": "test-local-model",
    })
    monkeypatch.setattr(main, "add_message", lambda *args, **kwargs: None)
    monkeypatch.setattr(main, "recent_messages", lambda *args, **kwargs: [])
    monkeypatch.setattr(main.ha, "get_context", unexpected_context)
    monkeypatch.setattr(main, "ollama_chat", answer_local)
    monkeypatch.setattr(main, "provider_is_configured", lambda *args, **kwargs: True)
    monkeypatch.setattr(main, "broadcast", no_broadcast)

    result = run(main.process_chat(main.ChatPrompt(
        content="Reply with exactly OK. Do not use Home Assistant.",
        provider="local",
    )))
    assert result["content"] == "OK"
    assert result["provider"] == "local"


def test_home_assistant_context_is_reused_for_local_prompt(monkeypatch):
    calls = 0
    captured = {}

    async def one_context(message):
        nonlocal calls
        calls += 1
        return [{
            "entity_id": "sensor.kitchen_temperature",
            "name": "Kitchen temperature",
            "domain": "sensor",
            "state": "19",
            "area": "Kitchen",
        }]

    async def no_broadcast(_event):
        return None

    async def answer_local(messages, model):
        captured["messages"] = messages
        return "The kitchen is 19 degrees.", "test-local-model"

    monkeypatch.setattr(main, "get_options", lambda: {
        "history_limit": 12,
        "ollama_base_url": "http://ollama.local:11434",
        "ollama_model": "test-local-model",
    })
    monkeypatch.setattr(main, "add_message", lambda *args, **kwargs: None)
    monkeypatch.setattr(main, "recent_messages", lambda *args, **kwargs: [])
    monkeypatch.setattr(main.ha, "get_context_for_prompt", one_context)
    monkeypatch.setattr(main, "ollama_chat", answer_local)
    monkeypatch.setattr(main, "provider_is_configured", lambda *args, **kwargs: True)
    monkeypatch.setattr(main, "broadcast", no_broadcast)

    result = run(main.process_chat(main.ChatPrompt(
        content="What is the kitchen temperature?",
        provider="local",
    )))
    assert result["provider"] == "local"
    assert calls == 1
    assert "sensor.kitchen_temperature" in str(captured["messages"])



def test_temperature_context_uses_states_without_registry_lookup(monkeypatch):
    async def fake_states():
        return [
            {"entity_id": "sensor.kitchen_temperature", "state": "19.4",
             "attributes": {"friendly_name": "Kitchen temperature", "device_class": "temperature", "unit_of_measurement": "°C"}},
            {"entity_id": "sensor.humidity", "state": "52",
             "attributes": {"friendly_name": "Humidity", "device_class": "humidity", "unit_of_measurement": "%"}},
            {"entity_id": "climate.lounge", "state": "heat",
             "attributes": {"friendly_name": "Lounge thermostat", "current_temperature": 20.1, "temperature": 21, "temperature_unit": "°C"}},
        ]

    monkeypatch.setattr(ha, "states", fake_states)
    result = run(ha.get_temperature_context())
    assert [item["entity_id"] for item in result] == [
        "sensor.kitchen_temperature", "climate.lounge"
    ]
    assert result[0]["state"] == "19.4"
    assert result[1]["temperature"] == 20.1


def test_provider_histories_are_isolated(monkeypatch, tmp_path):
    from app import store

    monkeypatch.setattr(store, "DB_PATH", tmp_path / "history.sqlite3")
    store.add_message("default", "user", "What is the kitchen temperature?", "local", "local-user")
    store.add_message("default", "assistant", "Kitchen is 19 degrees.", "local", "local-assistant")
    store.add_message("default", "assistant", "Action confirmation.", "home_assistant", "ha-assistant")
    store.add_message("default", "user", "Explain photosynthesis.", "cloud", "cloud-user")
    store.add_message("default", "assistant", "Plants convert light to energy.", "cloud", "cloud-assistant")

    cloud = store.recent_messages("default", provider="cloud")
    local = store.recent_messages("default", provider="local")
    assert [item["content"] for item in cloud] == [
        "Explain photosynthesis.", "Plants convert light to energy."
    ]
    assert [item["content"] for item in local] == [
        "What is the kitchen temperature?", "Kitchen is 19 degrees.", "Action confirmation."
    ]


def test_failed_local_turn_is_removed_from_history(monkeypatch):
    deleted = []
    async def no_broadcast(_event):
        return None
    async def fake_context(message):
        return [{"entity_id": "sensor.kitchen_temperature", "name": "Kitchen", "state": "19", "unit": "°C"}]
    async def fail_local(messages, model):
        raise main.ProviderError("Ollama timed out")
    monkeypatch.setattr(main, "get_options", lambda: {
        "history_limit": 12, "ollama_base_url": "http://ollama.local:11434",
        "ollama_model": "test-local-model",
    })
    monkeypatch.setattr(main, "add_message", lambda *args, **kwargs: None)
    monkeypatch.setattr(main, "delete_message", lambda message_id: deleted.append(message_id))
    monkeypatch.setattr(main, "recent_messages", lambda *args, **kwargs: [])
    monkeypatch.setattr(main.ha, "get_context_for_prompt", fake_context)
    monkeypatch.setattr(main, "ollama_chat", fail_local)
    monkeypatch.setattr(main, "provider_is_configured", lambda *args, **kwargs: True)
    monkeypatch.setattr(main, "broadcast", no_broadcast)
    with pytest.raises(main.HTTPException, match="Ollama timed out"):
        run(main.process_chat(main.ChatPrompt(
            content="What is the current temperature in the house?", provider="local"
        )))
    assert len(deleted) == 1


def test_home_assistant_health_check_uses_core_api_root_only(monkeypatch):
    calls = []

    async def fake_request(method, path, **kwargs):
        calls.append((method, path))
        return {"message": "API running."}

    async def fake_states():
        return [{"entity_id": "sensor.room_temperature"}]

    async def fake_registry():
        return {
            "config/entity_registry/list": [],
            "config/device_registry/list": [],
            "config/area_registry/list": [{"area_id": "bedroom", "name": "Bedroom"}],
        }

    monkeypatch.setattr(ha, "request", fake_request)
    monkeypatch.setattr(ha, "states", fake_states)
    monkeypatch.setattr(ha, "registry_data", fake_registry)
    result = run(ha.check_connection())

    assert result == {
        "connected": True,
        "context_available": True,
        "entity_count": 1,
        "area_count": 1,
        "note": "Home Assistant API, live states and room/device registries responding.",
    }
    assert calls == [("GET", "")]



@pytest.mark.parametrize("prompt", [
    "whats the current temp in Blairs bedroom?",
    "What's the current temperature in Blair's bedroom?",
    "Is the living room lamp on?",
    "Is the bedroom bulb switched off?",
    "What is the temperature in the lounge?",
])
def test_household_language_routes_to_local_ha_context(prompt):
    assert main.requires_ha_context(prompt) is True
    assert main.route_provider("auto", prompt, {
        "ollama_base_url": "http://ollama.local:11434",
        "ollama_model": "test-local-model",
        "openrouter_api_key": "test-key",
        "openrouter_model": "openrouter/free",
    }) == "local"


def test_temperature_question_uses_room_aware_context(monkeypatch):
    calls = []
    async def fake_context_for_prompt(message):
        calls.append(message)
        return [{
            "entity_id": "sensor.blairs_bedroom_temperature",
            "name": "Blair's Bedroom Temperature",
            "domain": "sensor",
            "state": "19.2",
            "area": "Blair's Bedroom",
        }]
    async def no_broadcast(_event):
        return None
    async def answer_local(messages, model):
        assert "sensor.blairs_bedroom_temperature" in str(messages)
        return "Blair's bedroom is 19.2°C.", "test-local-model"
    monkeypatch.setattr(main, "get_options", lambda: {
        "history_limit": 12,
        "ollama_base_url": "http://ollama.local:11434",
        "ollama_model": "test-local-model",
    })
    monkeypatch.setattr(main, "add_message", lambda *args, **kwargs: None)
    monkeypatch.setattr(main, "recent_messages", lambda *args, **kwargs: [])
    monkeypatch.setattr(main.ha, "get_context_for_prompt", fake_context_for_prompt)
    monkeypatch.setattr(main, "ollama_chat", answer_local)
    monkeypatch.setattr(main, "provider_is_configured", lambda *args, **kwargs: True)
    monkeypatch.setattr(main, "broadcast", no_broadcast)
    result = run(main.process_chat(main.ChatPrompt(
        content="whats the current temp in Blairs bedroom?",
        provider="auto",
    )))
    assert result["provider"] == "local"
    assert calls == ["whats the current temp in Blairs bedroom?"]
