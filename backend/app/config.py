import json, os
from pathlib import Path
from functools import lru_cache

OPTIONS_PATH = Path(os.getenv("JARVIS_OPTIONS_PATH", "/data/options.json"))
DEFAULTS = {
    "openrouter_api_key": "",
    "openrouter_model": "anthropic/claude-sonnet-4",
    "ollama_base_url": "",
    "ollama_model": "",
    "system_prompt": "You are JARVIS, a composed, capable British household assistant. Be concise, accurate and conversational. Never claim to have performed an action unless a connected tool confirms it. You currently have no Home Assistant device-control tools.",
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
    return data
