"""OpenAI/GPT provider."""

import logging
from typing import AsyncIterator, Optional

from openai import AsyncOpenAI

from .base import BaseProvider

logger = logging.getLogger("orchestra.providers.openai")


class OpenAIProvider(BaseProvider):
    """Provider for OpenAI GPT models."""
    
    def __init__(self, config):
        super().__init__(config)
        self.client = AsyncOpenAI(api_key=config.api_key)
    
    async def generate(
        self,
        system_prompt: str,
        messages: list[dict],
        temperature: Optional[float] = None,
    ) -> str:
        temp = temperature if temperature is not None else self.config.temperature
        
        full_messages = [{"role": "system", "content": system_prompt}] + messages
        
        logger.debug(f"OpenAI API call: model={self.config.model_name}")
        
        try:
            # Newer models use max_completion_tokens
            response = await self.client.chat.completions.create(
                model=self.config.model_name,
                messages=full_messages,
                temperature=temp,
                max_completion_tokens=self.config.max_tokens,
            )
            
            content = response.choices[0].message.content
            logger.debug(f"OpenAI response received: {len(content) if content else 0} chars")
            return content
        except Exception as e:
            logger.error(f"OpenAI API error: {e}")
            raise
    
    async def generate_stream(
        self,
        system_prompt: str,
        messages: list[dict],
        temperature: Optional[float] = None,
    ) -> AsyncIterator[str]:
        """Stream response tokens from OpenAI."""
        temp = temperature if temperature is not None else self.config.temperature
        full_messages = [{"role": "system", "content": system_prompt}] + messages
        
        logger.debug(f"OpenAI streaming call: model={self.config.model_name}")
        
        try:
            stream = await self.client.chat.completions.create(
                model=self.config.model_name,
                messages=full_messages,
                temperature=temp,
                max_completion_tokens=self.config.max_tokens,
                stream=True,
            )
            
            async for chunk in stream:
                if chunk.choices and chunk.choices[0].delta.content:
                    yield chunk.choices[0].delta.content
        except Exception as e:
            logger.error(f"OpenAI streaming error: {e}")
            yield f" [interrupted: {str(e)[:50]}]"
    
    async def generate_with_search(
        self,
        system_prompt: str,
        messages: list[dict],
        search_query: Optional[str] = None,
    ) -> dict:
        response = await self.generate(system_prompt, messages)
        return {"response": response, "sources": []}

