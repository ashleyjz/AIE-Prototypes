"""Model providers. API keys stay in the server environment."""

import json
import os
import urllib.error
import urllib.request


class ProviderError(Exception):
    def __init__(self, message, status=None):
        super().__init__(message)
        self.status = status


class ProviderNotConfigured(ProviderError):
    def __init__(self):
        super().__init__(
            "No model is configured. Set GEMINI_API_KEY, OPENAI_API_KEY, or ANTHROPIC_API_KEY in the server environment.",
            status=503,
        )


def parse_model_json(text):
    if not isinstance(text, str) or not text.strip():
        raise ProviderError("The model returned an empty response.", status=502)
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.split("\n", 1)[-1]
        if cleaned.endswith("```"):
            cleaned = cleaned[: cleaned.rfind("```")]
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start >= 0 and end > start:
            try:
                return json.loads(cleaned[start : end + 1])
            except json.JSONDecodeError:
                pass
        raise ProviderError("The model did not return valid JSON.", status=502) from None


def _post_json(url, headers, payload, timeout):
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        detail = ""
        try:
            raw = error.read().decode("utf-8", "replace")
            parsed = json.loads(raw)
            if isinstance(parsed, list) and parsed:
                parsed = parsed[0]
            if isinstance(parsed, dict):
                detail = str(parsed.get("error", {}).get("message", ""))
        except (UnicodeDecodeError, json.JSONDecodeError, AttributeError, TypeError):
            detail = ""
        detail = detail.split(" Learn more")[0].strip()[:240]
        message = f"The model provider returned HTTP {error.code}."
        if detail:
            message = f"{message} {detail}"
        raise ProviderError(message, status=502) from None
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError):
        raise ProviderError("The model provider could not be reached.", status=502) from None


class OpenAICompatibleProvider:
    """Chat Completions API. Works with OpenAI and compatible base URLs."""

    def __init__(self, api_key, base_url, model, timeout=45, label="openai"):
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.timeout = timeout
        self.label = label

    def complete(self, messages, max_tokens=1200):
        return self._call(messages, True, max_tokens)

    def _call(self, messages, json_mode, max_tokens):
        payload = {
            "model": self.model,
            "temperature": 0.4,
            "max_tokens": max_tokens,
            "messages": messages,
        }
        if json_mode:
            payload["response_format"] = {"type": "json_object"}
        try:
            body = _post_json(
                f"{self.base_url}/chat/completions",
                {
                    "Authorization": f"Bearer {self.api_key}",
                    "Content-Type": "application/json",
                },
                payload,
                self.timeout,
            )
        except ProviderError as error:
            if json_mode and error.status == 502 and "HTTP 400" in str(error):
                return self._call(messages, False, max_tokens)
            raise
        try:
            return body["choices"][0]["message"]["content"]
        except (KeyError, IndexError, TypeError):
            raise ProviderError("The model provider returned an unexpected response.", status=502) from None


class AnthropicProvider:
    def __init__(self, api_key, model, timeout=45):
        self.api_key = api_key
        self.model = model
        self.timeout = timeout

    def complete(self, messages, max_tokens=1200):
        system = "\n\n".join(message["content"] for message in messages if message["role"] == "system")
        user_messages = [
            {"role": message["role"], "content": message["content"]}
            for message in messages
            if message["role"] != "system"
        ]
        body = _post_json(
            "https://api.anthropic.com/v1/messages",
            {
                "x-api-key": self.api_key,
                "anthropic-version": "2023-06-01",
                "Content-Type": "application/json",
            },
            {
                "model": self.model,
                "max_tokens": max_tokens,
                "temperature": 0.4,
                "system": system,
                "messages": user_messages,
            },
            self.timeout,
        )
        try:
            return body["content"][0]["text"]
        except (KeyError, IndexError, TypeError):
            raise ProviderError("The model provider returned an unexpected response.", status=502) from None


def configured_provider():
    """Return (provider or None, name, model) without raising."""
    try:
        provider = get_provider()
    except ProviderNotConfigured:
        return None, None, None
    if isinstance(provider, AnthropicProvider):
        return provider, "anthropic", provider.model
    return provider, getattr(provider, "label", "openai"), provider.model


def _gemini_provider(api_key, model):
    return OpenAICompatibleProvider(
        api_key=api_key,
        base_url=os.environ.get("GEMINI_BASE_URL") or "https://generativelanguage.googleapis.com/v1beta/openai",
        model=model or "gemini-3.8-flash",
        label="gemini",
    )


def get_provider():
    choice = os.environ.get("LLM_PROVIDER", "").strip().lower()
    generic = os.environ.get("LLM_API_KEY", "").strip()
    openai_key = os.environ.get("OPENAI_API_KEY", "").strip()
    anthropic_key = os.environ.get("ANTHROPIC_API_KEY", "").strip()
    gemini_key = os.environ.get("GEMINI_API_KEY", "").strip() or os.environ.get("GOOGLE_API_KEY", "").strip()
    model = os.environ.get("LLM_MODEL", "").strip()

    if choice in ("gemini", "google"):
        key = generic or gemini_key
        if not key:
            raise ProviderNotConfigured()
        return _gemini_provider(key, model)
    if choice in ("", "openai"):
        if generic or openai_key:
            return OpenAICompatibleProvider(
                api_key=generic or openai_key,
                base_url=os.environ.get("OPENAI_BASE_URL") or os.environ.get("LLM_BASE_URL") or "https://api.openai.com/v1",
                model=model or os.environ.get("OPENAI_MODEL", "").strip() or "gpt-4o-mini",
            )
        if choice == "" and gemini_key:
            return _gemini_provider(gemini_key, model)
        if choice == "" and anthropic_key:
            return AnthropicProvider(api_key=anthropic_key, model=model or "claude-3-5-haiku-latest")
        raise ProviderNotConfigured()
    if choice == "anthropic":
        if not (generic or anthropic_key):
            raise ProviderNotConfigured()
        return AnthropicProvider(api_key=generic or anthropic_key, model=model or "claude-3-5-haiku-latest")
    raise ProviderNotConfigured()
