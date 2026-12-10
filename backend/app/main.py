import json, logging, uuid, os, httpx, re
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, StrictBool

from .config import get_options
from .providers import ollama_models, ollama_chat, openrouter_chat, ProviderError
from .store import add_message, delete_message, recent_messages, list_conversations, connect
from . import home_assistant as ha
from . import assist_voice

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("jarvis")
app = FastAPI(title="JARVIS Core", version="0.2.8")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
                   allow_methods=["GET", "POST"], allow_headers=["Content-Type"])
clients: set[WebSocket] = set()
frontend_dir = Path(os.getenv("JARVIS_FRONTEND_DIR", Path(__file__).resolve().parents[2] / "frontend" / "dist"))

class ChatPrompt(BaseModel):
    content: str = Field(min_length=1, max_length=12000)
    conversation_id: str = Field(default="default", min_length=1, max_length=100)
    provider: Literal["auto", "local", "cloud"] = "auto"
    local_model: str | None = None
    cloud_model: str | None = None

def event(kind, payload, source="live"):
    return {"type": kind, "timestamp": int(datetime.now(timezone.utc).timestamp()*1000),
            "source": source, "payload": payload}

async def broadcast(data):
    dead = []
    for ws in list(clients):
        try:
            await ws.send_json(data)
        except Exception:
            dead.append(ws)
    for ws in dead:
        clients.discard(ws)

def provider_is_configured(provider, options, local_model=None, cloud_model=None):
    if provider == "local":
        return bool(
            str(options.get("ollama_base_url", "")).strip()
            and str(local_model or options.get("ollama_model", "")).strip()
        )
    return bool(
        str(options.get("openrouter_api_key", "")).strip()
        and str(cloud_model or options.get("openrouter_model", "")).strip()
    )


def _household_intent(message):
    """Recognise ordinary household/device language that requires live HA data."""
    text = re.sub(r"[^a-z0-9_']+", " ", message.lower()).strip()
    if re.search(r"\b(?:do not|don't|dont)\s+(?:use|access|check|query)\s+(?:home assistant|ha)\b", text):
        return False
    patterns = (
        r"\b(?:home assistant|ha)\b",
        r"\b(?:light|lights|lamp|lamps|bulb|bulbs|switch|socket|plug)s?\b",
        r"\b(?:temperature|temp|thermostat|thermostats|heating|hvac)\b",
        r"\b(?:door|gate|window|curtain|blind|lock)s?\b",
        r"\b(?:washing machine|dishwasher|dryer|oven|fridge|freezer)\b",
        r"\b(?:garden|rain|sensor|automation|script|scene)s?\b",
        r"\b(?:bedroom|bathroom|kitchen|living room|lounge|hallway|office|sunroom|nursery)\b",
        r"\b(?:turn on|turn off|switch on|switch off|is .* on|is .* off)\b",
        r"\b(?:what is|what's|whats|check|tell me)\b.*\b(?:on|off|open|closed|running|available)\b",
    )
    return any(re.search(pattern, text) for pattern in patterns)


def requires_ha_context(message):
    return _household_intent(message)


def is_temperature_question(message):
    return bool(re.search(r"\b(?:temperature|temp|thermostat|how warm|how cold)\b", message.lower()))


def route_provider(requested, message, options):
    # Household intent is a hard privacy boundary, not a user-selectable
    # provider preference. Never send household prompts to a cloud provider.
    if _household_intent(message):
        return "local"
    if requested in ("local", "cloud"):
        return requested
    preferred = "local" if _household_intent(message) else (
        "cloud" if options.get("openrouter_api_key") else "local"
    )
    alternative = "cloud" if preferred == "local" else "local"
    if provider_is_configured(preferred, options):
        return preferred
    if provider_is_configured(alternative, options):
        return alternative
    return preferred


async def generate_with_fallback(req, messages_by_provider, options):
    primary = route_provider(req.provider, req.content, options)
    secondary = "cloud" if primary == "local" else "local"
    attempts = [primary]
    # HA-context requests must fail locally. The cloud provider has no live HA
    # snapshot, and retrying there would produce a misleading answer.
    local_ha_request = primary == "local" and requires_ha_context(req.content)
    if not local_ha_request and provider_is_configured(secondary, options, req.local_model, req.cloud_model):
        attempts.append(secondary)

    failures = []
    for index, provider in enumerate(attempts):
        model_choice = req.cloud_model if provider == "cloud" else req.local_model
        try:
            if provider == "cloud":
                answer, model = await openrouter_chat(messages_by_provider['cloud'], model_choice)
            else:
                answer, model = await ollama_chat(messages_by_provider['local'], model_choice)
            return answer, provider, model, index > 0, failures
        except ProviderError as exc:
            failures.append(f"{provider.upper()}: {exc}")
            log.warning("%s provider attempt failed: %s", provider, exc)
            if index + 1 < len(attempts):
                await broadcast(event("timeline.log", {
                    "domainId": "core",
                    "title": f"{provider.upper()} unavailable, trying fallback",
                    "detail": str(exc),
                }))

    raise ProviderError(" | ".join(failures) if failures else f"{primary.upper()} is not configured.")


async def process_chat(req):
    options = get_options()
    cid = req.conversation_id.strip() or "default"
    history_limit = max(2, min(int(options.get("history_limit", 12)), 30))
    selected = route_provider(req.provider, req.content, options)

    # Persist the user turn only after required Home Assistant context is available.
    user_message_id = str(uuid.uuid4())

    # Resolve guarded actions deterministically. Fetch live HA context only when
    # the request actually needs it, then reuse that snapshot for the local prompt.
    command = req.content.strip().lower()
    action_match = re.match(r"^(?:(?:please|can you|could you|would you)\s+)?(turn on|turn off|switch on|switch off|toggle|activate|set)\s+(?:the\s+)?(.+?)(?:\s+to\s+(\d+(?:\.\d+)?))?(?:\s+degrees?)?$", command)
    needs_ha_context = bool(action_match) or (selected == "local" and requires_ha_context(req.content))
    entities_for_action = None
    context_error = None

    if needs_ha_context:
        try:
            # Explicit device commands need the complete entity list for safe
            # target resolution. Read-only questions get a small room-aware
            # snapshot so the local model is not swamped with the whole house.
            if action_match:
                entities_for_action = await ha.get_context()
            else:
                entities_for_action = await ha.get_context_for_prompt(req.content)
        except ha.HomeAssistantError as exc:
            context_error = str(exc)
            log.warning("Home Assistant context retrieval unavailable: %s", exc)

    if action_match and entities_for_action is not None:
        verb, target, number = action_match.groups()
        candidates = [item for item in entities_for_action
            if target in item["name"].lower() or target == item["entity_id"].lower() or (item.get("area") and item["area"].lower() in target and (("light" in target and item["domain"] == "light") or ("switch" in target and item["domain"] == "switch") or ("climate" in target and item["domain"] == "climate") or ("scene" in target and item["domain"] == "scene")))]
        if len(candidates) == 1:
            entity = candidates[0]
            domain = entity["domain"]
            service = None
            service_data = {}
            if verb in ("turn on", "switch on") and domain in ("light", "switch", "climate"):
                service = "turn_on"
            elif verb in ("turn off", "switch off") and domain in ("light", "switch", "climate"):
                service = "turn_off"
            elif verb == "toggle" and domain in ("light", "switch"):
                service = "toggle"
            elif verb == "activate" and domain == "scene":
                service = "turn_on"
            elif verb == "set" and number and domain == "climate":
                service = "set_temperature"
                service_data["temperature"] = float(number)
            if service:
                outcome = await ha.propose_action(domain, service, entity["entity_id"], service_data)
                if outcome["status"] == "confirmation_required":
                    await broadcast(event("ha.confirmation", outcome["action"]))
                    answer = f"I can {service.replace('_', ' ')} {entity['name']}. Please confirm the action."
                else:
                    answer = f"Action submitted for {entity['name']}. Current state: {outcome.get('state') or 'not yet verified'}."
                mid = str(uuid.uuid4())
                add_message(cid, "assistant", answer, "home_assistant", mid)
                await broadcast(event("chat.message", {"id":mid,"role":"assistant","content":answer}))
                return {"id":mid,"content":answer,"provider":"home_assistant","model":"guarded-action","fallback_used":False,"conversation_id":cid}
        elif len(candidates) > 1:
            answer = "I found more than one matching device: " + ", ".join(item["name"] for item in candidates[:8]) + ". Which one did you mean?"
            mid = str(uuid.uuid4())
            add_message(cid, "assistant", answer, "home_assistant", mid)
            await broadcast(event("chat.message", {"id":mid,"role":"assistant","content":answer}))
            return {"id":mid,"content":answer,"provider":"home_assistant","model":"entity-resolver","fallback_used":False,"conversation_id":cid}

    if needs_ha_context and entities_for_action is None:
        raise HTTPException(status_code=503, detail=f"Home Assistant context is required but unavailable: {context_error or 'no context returned'}")

    add_message(cid, "user", req.content, selected, user_message_id)

    system_prompt = str(options.get("system_prompt", "")).strip()
    base_messages = ([{"role": "system", "content": system_prompt}] if system_prompt else [])
    # Live household questions depend on the current snapshot, not a long
    # transcript. Keep only the latest two local turns to reduce prompt size
    # and prevent stale device readings from competing with live state.
    history_for_request = min(history_limit, 2) if needs_ha_context else history_limit
    cloud_history = recent_messages(cid, provider="cloud", limit=history_for_request)
    local_history = recent_messages(cid, provider="local", limit=history_for_request)
    cloud_messages = base_messages + cloud_history
    local_messages = list(base_messages)
    if entities_for_action is not None:
        snapshot = json.dumps(entities_for_action, ensure_ascii=False, separators=(",", ":"))
        local_messages.append({"role": "system", "content": (
            "HOME ASSISTANT LIVE CONTEXT (read-only snapshot): " + snapshot +
            "\nUse only these current entities and states to answer household questions. "
            "If the requested entity is absent, say you cannot verify it. "
            "Never claim to change a device from chat alone. Device actions must use the guarded JARVIS action API."
        )})
    local_messages += local_history
    if needs_ha_context:
        prompt_chars = sum(len(str(item.get("content", ""))) for item in local_messages)
        log.info(
            "HA prompt prepared: entities=%d history_messages=%d prompt_chars=%d",
            len(entities_for_action or []), len(local_history), prompt_chars,
        )
    messages_by_provider = {"local": local_messages, "cloud": cloud_messages}

    sequence_id = str(uuid.uuid4())
    await broadcast(event("sequence.start", {
        "sequenceId": sequence_id, "title": "Live request pipeline",
        "trigger": f"{selected.upper()} conversation request",
    }))
    await broadcast(event("sequence.step", {
        "sequenceId": sequence_id, "stepIndex": 0, "from": "user", "to": "core",
        "action": "Accept request and select provider",
    }))
    await broadcast(event("domain.state", {
        "domainId": "core", "activation": 0.92, "status": "active",
        "currentTask": f"Routing request to {selected} intelligence",
    }))
    await broadcast(event("timeline.log", {
        "domainId": "core", "title": "Request routed",
        "detail": (f"{selected.upper()} selected. HA context requests remain local-only."
                   if selected == "local" and needs_ha_context else
                   f"{selected.upper()} selected. Automatic fallback is enabled where configured."),
    }))

    try:
        answer, actual_provider, model, fallback_used, failures = await generate_with_fallback(
            req, messages_by_provider, options
        )
    except ProviderError as exc:
        delete_message(user_message_id)
        await broadcast(event("timeline.log", {
            "domainId": "core", "title": "All configured providers failed", "detail": str(exc)
        }))
        await broadcast(event("sequence.complete", {
            "sequenceId": sequence_id, "summary": "Request failed. No provider returned a response.",
        }))
        raise HTTPException(status_code=503, detail=str(exc)) from exc

    answer = str(answer).strip()
    if not answer:
        delete_message(user_message_id)
        raise HTTPException(status_code=502, detail=f"{actual_provider.upper()} returned an empty response.")

    mid = str(uuid.uuid4())
    add_message(cid, "assistant", answer, actual_provider, mid)
    delivery_detail = f"{actual_provider.upper()} · {model}"
    if fallback_used:
        delivery_detail = f"Fallback succeeded: {delivery_detail}. Primary failure: {failures[0]}"
    await broadcast(event("timeline.log", {
        "domainId": "communication", "title": "Response delivered", "detail": delivery_detail
    }))
    await broadcast(event("domain.state", {
        "domainId": "communication", "activation": 0.85, "status": "active",
        "currentTask": f"Response delivered via {actual_provider}{' (fallback)' if fallback_used else ''}",
    }))
    await broadcast(event("sequence.step", {
        "sequenceId": sequence_id, "stepIndex": 1, "from": "core", "to": "communication",
        "action": f"Deliver response via {actual_provider} ({model})",
    }))
    await broadcast(event("sequence.complete", {
        "sequenceId": sequence_id, "summary": "Provider response delivered to the conversation.",
    }))
    await broadcast(event("chat.message", {
        "id": mid, "role": "assistant", "content": answer,
        "provider": actual_provider, "model": model, "fallback": fallback_used,
    }))
    return {
        "id": mid, "content": answer, "provider": actual_provider, "model": model,
        "fallback_used": fallback_used, "conversation_id": cid,
    }

@app.on_event("startup")
async def startup():
    with connect():
        pass
    log.info("JARVIS Core started")

@app.get("/api/health")
async def health():
    options = get_options()
    models = await ollama_models()
    local_configured = provider_is_configured("local", options)
    cloud_configured = provider_is_configured("cloud", options)
    return {
        "status": "ok",
        "version": app.version,
        "providers": {
            "openrouter": {
                "configured": cloud_configured,
                "model": options.get("openrouter_model") if cloud_configured else None,
            },
            "ollama": {
                "configured": local_configured,
                "reachable": bool(models),
                "model": options.get("ollama_model") or None,
                "available_models": models,
            },
            "fallback": {
                "enabled": local_configured and cloud_configured,
                "policy": "retry with the other configured provider after a provider error or timeout",
            },
        },
        "home_assistant": await ha_health(),
    }

async def ha_health():
    try:
        return await ha.check_connection()
    except ha.HomeAssistantError as exc:
        return {"connected": False, "note": str(exc)}


@app.post("/api/voice/transcribe")
async def voice_transcribe(request: Request):
    try:
        pcm = await request.body()
        transcript = await assist_voice.transcribe(pcm, int(request.query_params.get("sample_rate", "16000")))
        return {"text": transcript}
    except (assist_voice.AssistVoiceError, ValueError) as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.post("/api/voice/speak")
async def voice_speak(request: Request):
    try:
        body = await request.json()
        text_to_speak = str(body.get("text", "")).strip()
        if not text_to_speak:
            raise HTTPException(status_code=400, detail="Speech text is required.")
        audio, mime_type = await assist_voice.speak(text_to_speak)
        return Response(content=audio, media_type=mime_type, headers={"Cache-Control": "no-store"})
    except assist_voice.AssistVoiceError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


@app.get("/api/ha/entities")
async def ha_entities():
    try:
        return {"items": await ha.get_context()}
    except ha.HomeAssistantError as exc:
        raise HTTPException(status_code=503, detail=str(exc)) from exc


class HAAction(BaseModel):
    domain: str
    service: str
    entity_id: str
    service_data: dict = Field(default_factory=dict)


class HAConfirmation(BaseModel):
    action_id: str
    approved: StrictBool


@app.post("/api/ha/actions")
async def ha_action(req: HAAction):
    try:
        result = await ha.propose_action(req.domain, req.service, req.entity_id, req.service_data)
        if result["status"] == "confirmation_required":
            await broadcast(event("ha.confirmation", result["action"]))
        else:
            await broadcast(event("ha.action_result", result))
        return result
    except ha.HomeAssistantError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/ha/confirm")
async def ha_confirm(req: HAConfirmation):
    try:
        result = await ha.confirm_action(req.action_id, req.approved)
        detail = "Action cancelled." if result["status"] == "cancelled" else (f"Action verified for {result.get('entity_id')}: {result.get('state')}." if result.get("verified") else f"Home Assistant accepted the request for {result.get('entity_id')}, but the resulting state could not be verified.")
        message_id = str(uuid.uuid4())
        add_message("default", "assistant", detail, "home_assistant", message_id)
        await broadcast(event("ha.action_result", result))
        await broadcast(event("chat.message", {"id":message_id,"role":"assistant","content":detail}))
        return result
    except ha.HomeAssistantError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.get("/api/openrouter/models")
async def openrouter_models():
    options = get_options()
    key = str(options.get("openrouter_api_key", "")).strip()
    configured_model = str(options.get("openrouter_model", "")).strip()
    if not key:
        return {"configured": False, "items": []}
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(20.0, connect=8.0)) as client:
            response = await client.get(
                "https://openrouter.ai/api/v1/models",
                headers={"Authorization": f"Bearer {key}", "HTTP-Referer": "http://homeassistant.local",
                         "X-Title": "JARVIS Home Assistant"},
            )
            response.raise_for_status()
            raw_models = response.json().get("data", [])
        items = []
        for item in raw_models:
            pricing = item.get("pricing") or {}
            is_free = float(pricing.get("prompt", 1) or 0) == 0 and float(pricing.get("completion", 1) or 0) == 0
            if is_free:
                items.append({"id": item.get("id", ""), "name": item.get("name") or item.get("id"), "free": True})
        items.sort(key=lambda item: item["name"].lower())
        if configured_model and configured_model != "openrouter/free" and configured_model not in {item["id"] for item in items}:
            items.insert(0, {"id": configured_model, "name": f"{configured_model} (configured)", "free": False})
        items.insert(0, {"id": "openrouter/free", "name": "Auto-select free model", "free": True})
        return {"configured": True, "items": items}
    except httpx.HTTPStatusError as exc:
        raise HTTPException(status_code=502, detail=f"OpenRouter model list returned HTTP {exc.response.status_code}.")
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"Could not retrieve OpenRouter models: {exc}")

@app.get("/api/history")
async def history(conversation_id: str = "default"):
    from .store import conversation_history
    return {"items": conversation_history(conversation_id)}

@app.get("/api/conversations")
async def conversations():
    return {"items":list_conversations()}

@app.post("/api/chat")
async def chat(req: ChatPrompt):
    return await process_chat(req)

@app.websocket("/ws/neural")
async def neural_socket(ws: WebSocket):
    await ws.accept()
    clients.add(ws)
    options = get_options()
    models = await ollama_models()
    await ws.send_json(event("system.status", {"wsState":"connected","mode":"live",
        "note":"Connected to JARVIS Core. Simulation should be paused."}))
    await ws.send_json(event("ollama.status", {
        "connectionState":"connected" if models else ("error" if options.get("ollama_base_url") else "disconnected"),
        "endpoint":options.get("ollama_base_url") or None,"availableModels":models,
        "selectedModel":options.get("ollama_model") or None,
        "lastCheckedAt":int(datetime.now(timezone.utc).timestamp()*1000),
        "note":"Ollama reachable." if models else "Ollama is not configured or unreachable."}))
    await ws.send_json(event("timeline.log", {"domainId":"core","title":"JARVIS Core connected",
        "detail":"Live backend event stream established."}))
    try:
        while True:
            try:
                data = json.loads(await ws.receive_text())
            except (json.JSONDecodeError, TypeError):
                continue
            if data.get("type") == "ha.confirm":
                try:
                    approved = data.get("approved")
                    if type(approved) is not bool:
                        raise ha.HomeAssistantError("Confirmation must be an explicit true or false value.")
                    result = await ha.confirm_action(str(data.get("action_id", "")), approved)
                    await broadcast(event("ha.action_result", result))
                    summary = "Action cancelled." if result["status"] == "cancelled" else (f"Action verified for {result.get('entity_id')}: {result.get('state')}." if result.get("verified") else f"Home Assistant accepted the request for {result.get('entity_id')}, but the resulting state could not be verified.")
                    message_id = str(uuid.uuid4())
                    add_message("default", "assistant", summary, "home_assistant", message_id)
                    await broadcast(event("chat.message", {"id":message_id,"role":"assistant","content":summary}))
                except ha.HomeAssistantError as exc:
                    await broadcast(event("ha.action_result", {"status":"error"}))
                    await broadcast(event("chat.message", {"id":str(uuid.uuid4()),"role":"assistant","content":f"Action failed: {exc}"}))
            if data.get("type") == "chat.prompt":
                try:
                    await process_chat(ChatPrompt(content=str(data.get("content","")),
                        conversation_id=str(data.get("conversation_id","default")),
                        provider=data.get("provider","auto"), local_model=data.get("model"), cloud_model=data.get("cloud_model")))
                except HTTPException as exc:
                    await ws.send_json(event("chat.message", {"id":str(uuid.uuid4()),
                        "role":"assistant","content":f"JARVIS could not complete that request: {exc.detail}"}))
    except WebSocketDisconnect:
        pass
    finally:
        clients.discard(ws)

if frontend_dir.exists():
    app.mount("/assets", StaticFiles(directory=frontend_dir / "assets"), name="assets")
    @app.get("/{path:path}")
    async def frontend(path: str):
        candidate = frontend_dir / path
        return FileResponse(candidate if path and candidate.is_file() else frontend_dir / "index.html")
