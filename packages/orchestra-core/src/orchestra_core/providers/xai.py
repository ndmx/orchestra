"""xAI/Grok provider."""

import logging
from typing import AsyncIterator, Optional

from openai import AsyncOpenAI

from .base import BaseProvider

logger = logging.getLogger("orchestra.providers.xai")


class XAIProvider(BaseProvider):
    """Provider for xAI Grok models (OpenAI-compatible API)."""
    
    def __init__(self, config):
        super().__init__(config)
        self.client = AsyncOpenAI(
            api_key=config.api_key,
            base_url=config.base_url,
        )
    
    async def generate(
        self,
        system_prompt: str,
        messages: list[dict],
        temperature: Optional[float] = None,
    ) -> str:
        temp = temperature if temperature is not None else self.config.temperature
        
        full_messages = [{"role": "system", "content": system_prompt}] + messages
        
        logger.debug(f"XAI API call: model={self.config.model_name}, messages={len(full_messages)}")
        
        try:
            response = await self.client.chat.completions.create(
                model=self.config.model_name,
                messages=full_messages,
                temperature=temp,
                max_tokens=self.config.max_tokens,
            )
            
            content = response.choices[0].message.content
            logger.debug(f"XAI response received: {len(content) if content else 0} chars")
            
            if not content:
                logger.warning("XAI returned empty content!")
                return '{"content": "[No response from model]", "signal": "none"}'
            
            return content
        except Exception as e:
            logger.error(f"XAI API error: {e}")
            raise
    
    async def generate_stream(
        self,
        system_prompt: str,
        messages: list[dict],
        temperature: Optional[float] = None,
    ) -> AsyncIterator[str]:
        """Stream response tokens from xAI (OpenAI-compatible)."""
        temp = temperature if temperature is not None else self.config.temperature
        full_messages = [{"role": "system", "content": system_prompt}] + messages
        
        logger.debug(f"XAI streaming call: model={self.config.model_name}")
        
        try:
            stream = await self.client.chat.completions.create(
                model=self.config.model_name,
                messages=full_messages,
                temperature=temp,
                max_tokens=self.config.max_tokens,
                stream=True,
            )
            
            async for chunk in stream:
                if chunk.choices and chunk.choices[0].delta.content:
                    yield chunk.choices[0].delta.content
        except Exception as e:
            logger.error(f"XAI streaming error: {e}")
            yield f" [interrupted: {str(e)[:50]}]"
    
    async def generate_with_search(
        self,
        system_prompt: str,
        messages: list[dict],
        search_query: Optional[str] = None,
    ) -> dict:
        # xAI doesn't have built-in search
        response = await self.generate(system_prompt, messages)
        return {"response": response, "sources": []}

