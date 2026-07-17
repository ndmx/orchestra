"""
OAuth-backed provider using the Responses API dialect.

Both subscription paths (xAI SuperGrok, OpenAI Codex) serve inference through the
OpenAI Responses API, not chat.completions:
  - xAI:    POST https://api.x.ai/v1/responses
  - OpenAI: POST https://chatgpt.com/backend-api/codex/responses  (+ account header)

The bearer comes from a token-getter (TokenStore.get_access_token) resolved per
call, so rotation/refresh is transparent. A 401 triggers one forced-refresh
retry; 403 = tier denied, 429 = quota — surfaced distinctly, never as re-login.
"""

import logging
from typing import AsyncIterator, Awaitable, Callable, Optional

from openai import APIStatusError, AsyncOpenAI

from .base import BaseProvider
from ..oauth.errors import QuotaExhausted, ReloginRequired, TierDenied

logger = logging.getLogger("orchestra.providers.oauth")

TokenGetter = Callable[[], Awaitable[str]]


class OAuthResponsesProvider(BaseProvider):
    """Provider whose auth is a refreshing OAuth bearer against a Responses endpoint.

    config.token_getter: async () -> access token
    config.base_url:     Responses base (api.x.ai/v1 or chatgpt.com/backend-api/codex)
    config.extra_headers: optional dict (e.g. {"Chatgpt-Account-Id": ...})
    """

    def __init__(self, config):
        super().__init__(config)
        self._token_getter: TokenGetter = config.token_getter
        self._extra_headers = getattr(config, "extra_headers", None) or {}

    async def _client(self, force_refresh: bool = False) -> AsyncOpenAI:
        # Per-call client so the current (possibly just-refreshed) token is used.
        # force_refresh forces a token refresh even if the JWT isn't near expiry
        # (recovers from a server-side 401 on an otherwise-unexpired token).
        token = await self._token_getter(force=force_refresh)
        return AsyncOpenAI(
            api_key=token,
            base_url=self.config.base_url,
            default_headers=self._extra_headers or None,
        )

    def _to_input(self, system_prompt: str, messages: list[dict]) -> list[dict]:
        """Convert our {role, content} messages to Responses `input` items."""
        items = [{"role": "system", "content": system_prompt}]
        for m in messages:
            role = m.get("role", "user")
            items.append({"role": role, "content": m.get("content", "")})
        return items

    @staticmethod
    def _classify(e: APIStatusError):
        if e.status_code == 401:
            return "refresh"
        if e.status_code == 403:
            return TierDenied(f"subscription tier does not permit this API: {str(e)[:160]}")
        if e.status_code == 429:
            return QuotaExhausted(f"rate/spend limit reached: {str(e)[:160]}")
        return None

    async def generate(self, system_prompt: str, messages: list[dict]) -> str:
        payload = dict(model=self.config.model_name,
                       input=self._to_input(system_prompt, messages),
                       max_output_tokens=self.config.max_tokens)
        for attempt in (1, 2):
            client = await self._client(force_refresh=(attempt == 2))
            try:
                resp = await client.responses.create(**payload)
                return resp.output_text
            except APIStatusError as e:
                action = self._classify(e)
                if action == "refresh" and attempt == 1:
                    logger.info(f"{self.config.model_name}: 401, refreshing token and retrying")
                    continue
                if isinstance(action, Exception):
                    raise action
                raise
        raise ReloginRequired("auth failed after refresh retry")

    async def generate_stream(self, system_prompt: str, messages: list[dict]) -> AsyncIterator[str]:
        payload = dict(model=self.config.model_name,
                       input=self._to_input(system_prompt, messages),
                       max_output_tokens=self.config.max_tokens)
        for attempt in (1, 2):
            client = await self._client(force_refresh=(attempt == 2))
            try:
                stream = await client.responses.create(stream=True, **payload)
                async for event in stream:
                    # Responses streaming: text deltas arrive as output_text.delta
                    delta = getattr(event, "delta", None)
                    if delta and getattr(event, "type", "") == "response.output_text.delta":
                        yield delta
                return
            except APIStatusError as e:
                action = self._classify(e)
                if action == "refresh" and attempt == 1:
                    continue
                # Raise typed auth/tier/quota errors (the agent turns them into a
                # proper error event) instead of leaking them as fake speech.
                if isinstance(action, Exception):
                    raise action
                raise

    async def generate_with_search(self, system_prompt: str, messages: list[dict],
                                   search_query: Optional[str] = None) -> dict:
        return {"response": await self.generate(system_prompt, messages), "sources": []}
