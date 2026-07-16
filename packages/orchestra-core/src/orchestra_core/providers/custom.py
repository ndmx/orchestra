"""
Bring-your-own provider: any OpenAI-compatible endpoint.

Covers OpenRouter, Groq, Together, Mistral, local Ollama/LM Studio/vLLM, or a
user's own gateway — anything speaking the /v1/chat/completions dialect. The app
user supplies base_url + model name (+ key if the endpoint wants one), so a
persona can run on whatever brain they prefer.
"""

import logging
from typing import AsyncIterator, Optional

from openai import AsyncOpenAI

from .base import BaseProvider

logger = logging.getLogger("orchestra.providers.custom")


class OpenAICompatibleProvider(BaseProvider):
    """Chat-completions provider against a user-supplied base_url."""

    def __init__(self, config):
        super().__init__(config)
        self.client = AsyncOpenAI(
            api_key=config.api_key or "not-needed",   # local endpoints accept anything
            base_url=config.base_url,
        )

    async def generate(self, system_prompt: str, messages: list[dict]) -> str:
        full_messages = [{"role": "system", "content": system_prompt}] + messages
        logger.debug(f"Custom API call: {self.config.base_url} model={self.config.model_name}")
        try:
            response = await self.client.chat.completions.create(
                model=self.config.model_name,
                messages=full_messages,
                max_completion_tokens=self.config.max_tokens,
            )
            return response.choices[0].message.content
        except Exception as e:
            logger.error(f"Custom provider error ({self.config.base_url}): {e}")
            raise

    async def generate_stream(
        self, system_prompt: str, messages: list[dict]
    ) -> AsyncIterator[str]:
        full_messages = [{"role": "system", "content": system_prompt}] + messages
        try:
            stream = await self.client.chat.completions.create(
                model=self.config.model_name,
                messages=full_messages,
                max_completion_tokens=self.config.max_tokens,
                stream=True,
            )
            async for chunk in stream:
                if chunk.choices and chunk.choices[0].delta.content:
                    yield chunk.choices[0].delta.content
        except Exception as e:
            logger.error(f"Custom provider streaming error ({self.config.base_url}): {e}")
            yield f" [interrupted: {str(e)[:50]}]"

    async def generate_with_search(
        self, system_prompt: str, messages: list[dict],
        search_query: Optional[str] = None,
    ) -> dict:
        response = await self.generate(system_prompt, messages)
        return {"response": response, "sources": []}
