"""Base provider abstract class."""

from abc import ABC, abstractmethod
from typing import Optional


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
    
    @abstractmethod
    async def generate_with_search(
        self,
        system_prompt: str,
        messages: list[dict],
        search_query: Optional[str] = None,
    ) -> dict:
        """Generate a response with optional web search."""
        pass

