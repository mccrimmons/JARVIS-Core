import httpx
from .config import get_options

class ProviderError(RuntimeError):
    pass

async def ollama_models():
    base = str(get_options().get("ollama_base_url", "")).rstrip("/")
    if not base:
        return []
    try:
        async with httpx.AsyncClient(timeout=4.0) as client:
            response = await client.get(f"{base}/api/tags")
            response.raise_for_status()
            return [{"name": m.get("name", ""), "parameterSize": ""} for m in response.json().get("models", [])]
    except Exception:
        return []

async def ollama_chat(messages, model=None):
    options = get_options()
    base = str(options.get("ollama_base_url", "") or "").strip().rstrip("/")
    selected = str(model or options.get("ollama_model") or "").strip()
    if not base or not selected:
        raise ProviderError("Local Ollama is not configured. Set its base URL and model in the JARVIS app options.")
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(180.0, connect=5.0)) as client:
            response = await client.post(f"{base}/api/chat", json={
                "model": selected, "messages": messages, "stream": False
            })
            response.raise_for_status()
            return response.json()["message"]["content"], selected
    except httpx.TimeoutException as exc:
        raise ProviderError(
            f"Ollama timed out after 180 seconds ({type(exc).__name__}). "
            "Check the prompt size, model load and Ollama logs."
        ) from exc
    except httpx.HTTPError as exc:
        detail = str(exc) or type(exc).__name__
        raise ProviderError(f"Ollama request failed ({type(exc).__name__}): {detail}") from exc
    except (KeyError, ValueError) as exc:
        raise ProviderError("Ollama returned an unexpected response.") from exc

async def openrouter_chat(messages, selected_model=None):
    options = get_options()
    key = str(options.get("openrouter_api_key", "")).strip()
    model = str(selected_model or options.get("openrouter_model", "")).strip()
    if not key:
        raise ProviderError("OpenRouter is not configured. Add your API key in the JARVIS app options.")
    headers = {
        "Authorization": f"Bearer {key}",
        "Content-Type": "application/json",
        "HTTP-Referer": "http://homeassistant.local",
        "X-Title": "JARVIS Home Assistant",
    }
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(120.0, connect=10.0)) as client:
            response = await client.post(
                "https://openrouter.ai/api/v1/chat/completions",
                headers=headers,
                json={"model": model, "messages": messages, "stream": False},
            )
            response.raise_for_status()
            return response.json()["choices"][0]["message"]["content"], model
    except httpx.HTTPStatusError as exc:
        raise ProviderError(f"OpenRouter returned HTTP {exc.response.status_code}: {exc.response.text[:400]}") from exc
    except httpx.HTTPError as exc:
        raise ProviderError(f"OpenRouter request failed: {exc}") from exc
    except (KeyError, IndexError, ValueError) as exc:
        raise ProviderError("OpenRouter returned an unexpected response.") from exc
