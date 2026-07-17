"""Google/Gemini provider with search grounding."""

import logging
from typing import AsyncIterator

from google import genai
from google.genai import types

from .base import BaseProvider

logger = logging.getLogger("orchestra.providers.google")


class GoogleProvider(BaseProvider):
    """Provider for Google Gemini models with grounding/search."""
    
    def __init__(self, config):
        super().__init__(config)
        self.client = genai.Client(api_key=config.api_key)
        self.model_name = config.model_name
    
    async def generate(
        self,
        system_prompt: str,
        messages: list[dict],
    ) -> str:
        
        # Build content for Gemini
        contents = []
        for msg in messages:
            role = "user" if msg["role"] == "user" else "model"
            contents.append(types.Content(
                role=role,
                parts=[types.Part(text=msg["content"])]
            ))
        
        logger.debug(f"Google API call: model={self.model_name}")
        
        try:
            response = await self.client.aio.models.generate_content(
                model=self.model_name,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=system_prompt,
                    max_output_tokens=self.config.max_tokens,
                ),
            )
            
            logger.debug(f"Google response received: {len(response.text) if response.text else 0} chars")
            return response.text
        except Exception as e:
            logger.error(f"Google API error: {e}")
            raise
    
    async def generate_stream(
        self,
        system_prompt: str,
        messages: list[dict],
    ) -> AsyncIterator[str]:
        """Stream response tokens from Google Gemini."""
        
        contents = []
        for msg in messages:
            role = "user" if msg["role"] == "user" else "model"
            contents.append(types.Content(
                role=role,
                parts=[types.Part(text=msg["content"])]
            ))
        
        logger.debug(f"Google streaming call: model={self.model_name}")
        
        try:
            async for chunk in self.client.aio.models.generate_content_stream(
                model=self.model_name,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=system_prompt,
                    max_output_tokens=self.config.max_tokens,
                ),
            ):
                if chunk.text:
                    yield chunk.text
        except Exception as e:
            logger.error(f"Google streaming error: {e}")
            yield f" [interrupted: {str(e)[:50]}]"

