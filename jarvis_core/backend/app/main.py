import json, logging, uuid, os, httpx
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .config import get_options
from .providers import ollama_models, ollama_chat, openrouter_chat, ProviderError
from .store import add_message, recent_messages, list_conversations, connect

logging.basicConfig(level=logging.INFO)
log = logging.getLogger("jarvis")
app = FastAPI(title="JARVIS Core", version="0.1.1")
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

def route_provider(requested, text, options):
    if requested in ("local", "cloud"):
        return requested
    local_terms = ("home assistant", "lights", "light ", "switch", "socket", "plug",
        "temperature", "thermostat", "door", "gate", "window", "washing machine",
        "dishwasher", "garden", "rain", "sensor", "automation", "script", "scene",
        "turn on", "turn off")
    if any(term in text.lower() for term in local_terms):
        return "local"
    return "cloud" if options.get("openrouter_api_key") else "local"

async def process_chat(req):
    options = get_options()
    provider = route_provider(req.provider, req.content, options)
    cid = req.conversation_id.strip() or "default"
    add_message(cid, "user", req.content, provider, str(uuid.uuid4()))
    history = recent_messages(cid, provider, max(2, min(int(options.get("history_limit", 12)), 30)))
    messages = [{"role": "system", "content": str(options.get("system_prompt", ""))}] + history
    await broadcast(event("domain.state", {"domainId":"core","activation":0.92,
        "status":"active","currentTask":f"Routing request to {provider} intelligence"}))
    await broadcast(event("timeline.log", {"domainId":"core","title":"Request routed",
        "detail":f"{provider.upper()} provider selected. Provider histories are isolated."}))
    try:
        answer, model = await (openrouter_chat(messages, req.cloud_model) if provider == "cloud"
                               else ollama_chat(messages, req.local_model))
    except ProviderError as exc:
        await broadcast(event("timeline.log", {"domainId":"core","title":"Provider unavailable","detail":str(exc)}))
        raise HTTPException(status_code=503, detail=str(exc))
    answer = str(answer).strip() or "I didn't receive a usable response from the model."
    mid = str(uuid.uuid4())
    add_message(cid, "assistant", answer, provider, mid)
    await broadcast(event("timeline.log", {"domainId":"communication","title":"Response delivered",
        "detail":f"{provider.upper()} · {model}"}))
    await broadcast(event("domain.state", {"domainId":"communication","activation":0.85,
        "status":"active","currentTask":f"Response delivered via {provider}"}))
    await broadcast(event("chat.message", {"id":mid,"role":"assistant","content":answer}))
    return {"id":mid,"content":answer,"provider":provider,"model":model,"conversation_id":cid}

@app.on_event("startup")
async def startup():
    with connect():
        pass
    log.info("JARVIS Core started")

@app.get("/api/health")
async def health():
    options = get_options()
    models = await ollama_models()
    return {"status":"ok","version":app.version,
        "providers":{
            "openrouter":{"configured":bool(options.get("openrouter_api_key")),
                          "model":options.get("openrouter_model") if options.get("openrouter_api_key") else None},
            "ollama":{"configured":bool(options.get("ollama_base_url") and options.get("ollama_model")),
                      "reachable":bool(models),"model":options.get("ollama_model") or None,
                      "available_models":models}},
        "home_assistant":{"connected":False,
          "note":"Not connected in Core v1. HA access is deliberately deferred until a read-only boundary is designed."}}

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
