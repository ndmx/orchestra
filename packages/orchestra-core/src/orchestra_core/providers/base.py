"""Base provider abstract class."""

from abc import ABC, abstractmethod
from typing import AsyncIterator, Optional


class BaseProvider(ABC):
    """Abstract base class for AI providers."""
    
    def __init__(self, config):
        self.config = config
    
    @abstractmethod
    async def generate(
        self,
        system_prompt: str,
        messages: list[dict],
        temperature: Optional[float] = None,
    ) -> str:
        """Generate a response from the model."""
        pass
    
    async def generate_stream(
        self,
        system_prompt: str,
        messages: list[dict],
        temperature: Optional[float] = None,
    ) -> AsyncIterator[str]:
        """Generate a streaming response. Override for true streaming, else falls back to full generation."""
        result = await self.generate(system_prompt, messages, temperature)
        yield result
    
    @abstractmethod
    async def generate_with_search(
        self,
        system_prompt: str,
        messages: list[dict],
        search_query: Optional[str] = None,
    ) -> dict:
        """Generate a response with optional web search."""
        pass

