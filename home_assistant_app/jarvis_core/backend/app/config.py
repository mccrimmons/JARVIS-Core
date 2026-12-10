import json, os
from pathlib import Path
from functools import lru_cache

OPTIONS_PATH = Path(os.getenv("JARVIS_OPTIONS_PATH", "/data/options.json"))
DEFAULTS = {
    "openrouter_api_key": "",
    "openrouter_model": "anthropic/claude-sonnet-4",
    "ollama_base_url": "",
    "ollama_model": "",
    "system_prompt": "You are JARVIS, a composed, capable British household assistant. Be concise, accurate and conversational. Use supplied live Home Assistant context to answer room, device and state questions. Device actions must use the guarded JARVIS action API. Never claim to have performed an action unless the result is verified.",
    "history_limit": 12,
}

@lru_cache(maxsize=1)
def get_options():
    data = DEFAULTS.copy()
    try:
        if OPTIONS_PATH.exists():
            raw = json.loads(OPTIONS_PATH.read_text(encoding="utf-8"))
            if isinstance(raw, dict):
                data.update({k: v for k, v in raw.items() if k in DEFAULTS})
    except Exception:
        pass
    env_map = {
        "OPENROUTER_API_KEY": "openrouter_api_key",
        "OPENROUTER_MODEL": "openrouter_model",
        "OLLAMA_BASE_URL": "ollama_base_url",
        "OLLAMA_MODEL": "ollama_model",
        "JARVIS_SYSTEM_PROMPT": "system_prompt",
    }
    for env, key in env_map.items():
        if os.getenv(env):
            data[key] = os.environ[env]

    # Normalise provider settings once so routing, health checks and requests
    # all use the same clean values from Supervisor options or environment.
    for key in ("openrouter_api_key", "openrouter_model", "ollama_base_url", "ollama_model"):
        data[key] = str(data.get(key) or "").strip()
    data["ollama_base_url"] = data["ollama_base_url"].rstrip("/")
    return data
