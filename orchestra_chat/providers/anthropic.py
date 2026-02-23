"""Anthropic/Claude provider."""

import logging
from typing import Optional

import anthropic

from .base import BaseProvider

logger = logging.getLogger("orchestra.providers.anthropic")


class AnthropicProvider(BaseProvider):
    """Provider for Anthropic Claude models."""
    
    def __init__(self, config):
        super().__init__(config)
        self.client = anthropic.AsyncAnthropic(api_key=config.api_key)
    
    async def generate(
        self,
        system_prompt: str,
        messages: list[dict],
        temperature: Optional[float] = None,
    ) -> str:
        temp = temperature if temperature is not None else self.config.temperature
        
        logger.debug(f"Anthropic API call: model={self.config.model_name}")
        
        try:
            response = await self.client.messages.create(
                model=self.config.model_name,
                system=system_prompt,
                messages=messages,
                temperature=temp,
                max_tokens=self.config.max_tokens,
            )
            
            content = response.content[0].text
            logger.debug(f"Anthropic response received: {len(content) if content else 0} chars")
            return content
        except Exception as e:
            logger.error(f"Anthropic API error: {e}")
            raise
    
    async def generate_with_search(
        self,
        system_prompt: str,
        messages: list[dict],
        search_query: Optional[str] = None,
    ) -> dict:
        response = await self.generate(system_prompt, messages)
        return {"response": response, "sources": []}

