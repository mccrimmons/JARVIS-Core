"""Guarded Home Assistant API client for JARVIS Core."""
import asyncio
import json
import os
import uuid
from datetime import datetime, timezone
from .store import save_pending_action, consume_pending_action

import httpx
import websockets

ALLOWED = {
    "light": {"turn_on", "turn_off", "toggle"},
    "switch": {"turn_on", "turn_off", "toggle"},
    "scene": {"turn_on"},
    "climate": {"set_temperature", "set_hvac_mode", "turn_on", "turn_off"},
}
CONSEQUENTIAL = {"switch", "climate"}


class HomeAssistantError(RuntimeError):
    pass


def _base():
    return os.getenv("JARVIS_HA_URL", "http://supervisor/core/api").rstrip("/")


def _token():
    token = os.getenv("SUPERVISOR_TOKEN", "")
    if not token:
        raise HomeAssistantError("Home Assistant API access is not enabled for this app.")
    return token


async def request(method, path, **kwargs):
    headers = {"Authorization": f"Bearer {_token()}", "Content-Type": "application/json"}
    try:
        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.request(method, f"{_base()}/{path.lstrip('/')}", headers=headers, **kwargs)
            response.raise_for_status()
            return response.json() if response.content else {}
    except httpx.HTTPStatusError as exc:
        raise HomeAssistantError(f"Home Assistant returned HTTP {exc.response.status_code}.") from exc
    except httpx.HTTPError as exc:
        raise HomeAssistantError(f"Home Assistant connection failed: {exc}") from exc


async def registry_data():
    token = _token()
    ws = await websockets.connect(os.getenv("JARVIS_HA_WS_URL", "ws://supervisor/core/websocket"), max_size=20 * 1024 * 1024)
    try:
        greeting = json.loads(await ws.recv())
        if greeting.get("type") != "auth_required":
            raise HomeAssistantError("Unexpected Home Assistant WebSocket handshake.")
        await ws.send(json.dumps({"type": "auth", "access_token": token}))
        auth = json.loads(await ws.recv())
        if auth.get("type") != "auth_ok":
            raise HomeAssistantError("Home Assistant WebSocket authentication failed.")
        output = {}
        for index, command in enumerate(("config/entity_registry/list", "config/device_registry/list", "config/area_registry/list"), start=10):
            await ws.send(json.dumps({"id": index, "type": command}))
            response = json.loads(await ws.recv())
            if not response.get("success"):
                raise HomeAssistantError("Could not retrieve Home Assistant room and device registry.")
            output[command] = response.get("result", [])
        return output
    except (OSError, websockets.WebSocketException) as exc:
        raise HomeAssistantError("Could not connect to Home Assistant registry WebSocket.") from exc
    finally:
        await ws.close()


async def states():
    return await request("GET", "states")

async def check_connection():
    """Verify the API, live entity states and registry access used by chat context."""
    await request("GET", "")
    rows = await states()
    registry = await registry_data()
    relevant = sum(
        1 for row in rows
        if row.get("entity_id", "").split(".", 1)[0] in {
            "light", "switch", "scene", "climate", "sensor", "binary_sensor",
            "fan", "cover", "media_player",
        }
    )
    return {
        "connected": True,
        "context_available": True,
        "entity_count": relevant,
        "area_count": len(registry["config/area_registry/list"]),
        "note": "Home Assistant API, live states and room/device registries responding.",
    }


async def get_temperature_context():
    """Return only temperature-capable entities without loading device registries."""
    rows = await states()
    entities = []
    for row in rows:
        entity_id = row.get("entity_id", "")
        domain = entity_id.split(".", 1)[0]
        attrs = row.get("attributes") or {}
        device_class = attrs.get("device_class")
        if domain == "sensor" and device_class == "temperature":
            entities.append({
                "entity_id": entity_id,
                "name": attrs.get("friendly_name", entity_id),
                "state": row.get("state"),
                "unit": attrs.get("unit_of_measurement"),
                "device_class": device_class,
            })
        elif domain == "climate":
            entities.append({
                "entity_id": entity_id,
                "name": attrs.get("friendly_name", entity_id),
                "state": row.get("state"),
                "temperature": attrs.get("current_temperature"),
                "target_temperature": attrs.get("temperature"),
                "unit": attrs.get("temperature_unit", "°C"),
                "hvac_mode": attrs.get("hvac_mode"),
            })
    return entities


async def get_context():
    rows = await states()
    registry = await registry_data()
    entity_registry = {item.get("entity_id"): item for item in registry["config/entity_registry/list"]}
    devices = {item.get("id"): item for item in registry["config/device_registry/list"]}
    areas = {item.get("area_id"): item.get("name") for item in registry["config/area_registry/list"]}
    entities = []
    for row in rows:
        entity_id = row.get("entity_id", "")
        domain = entity_id.split(".", 1)[0]
        if domain not in {"light", "switch", "scene", "climate", "sensor", "binary_sensor", "fan", "cover", "media_player"}:
            continue
        attrs = row.get("attributes") or {}
        registered = entity_registry.get(entity_id, {})
        device = devices.get(registered.get("device_id"), {})
        area_id = registered.get("area_id") or device.get("area_id")
        entities.append({
            "entity_id": entity_id,
            "name": attrs.get("friendly_name", entity_id),
            "domain": domain,
            "state": row.get("state"),
            "area_id": area_id,
            "area": areas.get(area_id),
            "device_name": device.get("name_by_user") or device.get("name"),
            "manufacturer": device.get("manufacturer"),
            "model": device.get("model"),
            "unit": attrs.get("unit_of_measurement"),
            "temperature": attrs.get("current_temperature"),
            "target_temperature": attrs.get("temperature"),
            "hvac_mode": attrs.get("hvac_mode"),
        })
    return entities


async def propose_action(domain, service, entity_id, service_data=None):
    if domain not in ALLOWED or service not in ALLOWED[domain]:
        raise HomeAssistantError("That Home Assistant action is not permitted by JARVIS.")
    if not isinstance(entity_id, str) or not entity_id.startswith(domain + "."):
        raise HomeAssistantError("A valid target entity is required.")
    data = dict(service_data or {})
    allowed_fields = set()
    if domain == "climate" and service == "set_temperature":
        allowed_fields = {"temperature"}
        temperature = data.get("temperature")
        if not isinstance(temperature, (int, float)) or not 5 <= float(temperature) <= 30:
            raise HomeAssistantError("Climate target must be between 5°C and 30°C.")
    elif domain == "climate" and service == "set_hvac_mode":
        allowed_fields = {"hvac_mode"}
        if data.get("hvac_mode") not in {"off", "heat", "cool", "auto", "heat_cool", "dry", "fan_only"}:
            raise HomeAssistantError("That HVAC mode is not supported.")
    if set(data) - allowed_fields:
        raise HomeAssistantError("The requested service data contains unsupported fields.")
    current_states = {row.get("entity_id"): row for row in await states()}
    current = current_states.get(entity_id)
    if not current:
        raise HomeAssistantError("That Home Assistant entity does not exist.")
    data["entity_id"] = entity_id
    pending_id = str(uuid.uuid4())
    needs_confirmation = domain in CONSEQUENTIAL or (domain == "light" and service == "turn_off")
    item = {
        "id": pending_id, "domain": domain, "service": service,
        "entity_id": entity_id, "name": (current.get("attributes") or {}).get("friendly_name", entity_id), "service_data": data,
        "requires_confirmation": needs_confirmation,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "before_state": current.get("state"),
    }
    if needs_confirmation:
        save_pending_action(pending_id, item, datetime.now(timezone.utc).timestamp() + 120)
        return {"status": "confirmation_required", "action": item}
    return await execute_action(item)


async def execute_action(item):
    domain, service = item["domain"], item["service"]
    before = item.get("before_state")
    await request("POST", f"services/{domain}/{service}", json=item["service_data"])
    deadline = asyncio.get_running_loop().time() + 5.0
    result, attrs, verified = None, {}, False
    while True:
        rows = await states()
        result = next((row for row in rows if row.get("entity_id") == item["entity_id"]), None)
        attrs = (result or {}).get("attributes") or {}
        state = (result or {}).get("state")
        if service == "turn_on":
            verified = state == "on" if domain in {"light", "switch"} else state not in {"off", "unavailable", "unknown", None}
        elif service == "turn_off":
            verified = state == "off"
        elif service == "toggle":
            expected = "off" if before == "on" else "on" if before == "off" else None
            verified = expected is not None and state == expected
        elif service == "set_temperature":
            try: verified = abs(float(attrs.get("temperature", -999)) - float(item["service_data"]["temperature"])) < 0.2
            except (TypeError, ValueError): verified = False
        elif service == "set_hvac_mode":
            verified = attrs.get("hvac_mode") == item["service_data"]["hvac_mode"]
        if verified or asyncio.get_running_loop().time() >= deadline: break
        await asyncio.sleep(0.25)
    return {"status": "executed" if verified else "submitted_unverified", "verified": verified,
            "entity_id": item["entity_id"], "state": result.get("state") if result else None,
            "attributes": attrs}


async def confirm_action(action_id, approved):
    item = consume_pending_action(action_id)
    if not item:
        raise HomeAssistantError("That confirmation has expired or no longer exists.")
    created = datetime.fromisoformat(item["created_at"])
    if (datetime.now(timezone.utc) - created).total_seconds() > 120:
        raise HomeAssistantError("That confirmation expired after two minutes. Please request the action again.")
    if not approved:
        return {"status": "cancelled", "entity_id": item["entity_id"]}
    return await execute_action(item)
