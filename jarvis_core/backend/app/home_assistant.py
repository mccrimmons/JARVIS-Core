"""Guarded Home Assistant API client for JARVIS Core."""
import asyncio
import json
import os
import uuid
from datetime import datetime, timezone

import httpx

ALLOWED = {
    "light": {"turn_on", "turn_off", "toggle"},
    "switch": {"turn_on", "turn_off", "toggle"},
    "scene": {"turn_on"},
    "climate": {"set_temperature", "set_hvac_mode", "turn_on", "turn_off"},
}
CONSEQUENTIAL = {"switch", "climate"}
PENDING = {}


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


async def states():
    return await request("GET", "states")


async def get_context():
    rows = await states()
    entities = []
    for row in rows:
        entity_id = row.get("entity_id", "")
        domain = entity_id.split(".", 1)[0]
        if domain not in {"light", "switch", "scene", "climate", "sensor", "binary_sensor", "fan", "cover", "media_player"}:
            continue
        attrs = row.get("attributes") or {}
        entities.append({
            "entity_id": entity_id,
            "name": attrs.get("friendly_name", entity_id),
            "domain": domain,
            "state": row.get("state"),
            "area_id": attrs.get("area_id"),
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
    data["entity_id"] = entity_id
    if domain == "climate" and service == "set_temperature":
        temperature = data.get("temperature")
        if not isinstance(temperature, (int, float)) or not 5 <= float(temperature) <= 30:
            raise HomeAssistantError("Climate target must be between 5°C and 30°C.")
    pending_id = str(uuid.uuid4())
    needs_confirmation = domain in CONSEQUENTIAL or (domain == "light" and service == "turn_off")
    item = {
        "id": pending_id, "domain": domain, "service": service,
        "entity_id": entity_id, "service_data": data,
        "requires_confirmation": needs_confirmation,
        "created_at": datetime.now(timezone.utc).isoformat(),
    }
    if needs_confirmation:
        PENDING[pending_id] = item
        return {"status": "confirmation_required", "action": item}
    return await execute_action(item)


async def execute_action(item):
    domain, service = item["domain"], item["service"]
    await request("POST", f"services/{domain}/{service}", json=item["service_data"])
    await asyncio.sleep(0.5)
    rows = await states()
    targets = {row["entity_id"]: row for row in rows if row.get("entity_id") == item["entity_id"]}
    result = targets.get(item["entity_id"])
    return {
        "status": "executed" if result else "submitted_unverified",
        "entity_id": item["entity_id"],
        "state": result.get("state") if result else None,
        "attributes": result.get("attributes", {}) if result else {},
    }


async def confirm_action(action_id, approved):
    item = PENDING.pop(action_id, None)
    if not item:
        raise HomeAssistantError("That confirmation has expired or no longer exists.")
    if not approved:
        return {"status": "cancelled", "entity_id": item["entity_id"]}
    return await execute_action(item)
