"""
Model configurations for AI providers.
"""

import os
from dataclasses import dataclass
from typing import Optional


@dataclass
class ModelConfig:
    """Configuration for a specific AI model."""
    provider: str
    model_name: str
    api_key: str
    base_url: Optional[str] = None
    temperature: float = 0.7
    max_tokens: int = 1024


def get_api_key(key_name: str) -> str:
    """Get an API key from environment, raise if not found."""
    from .settings import PROJECT_ROOT
    
    key = os.getenv(key_name)
    if not key:
        raise ValueError(
            f"Missing API key: {key_name}. "
            f"Please add it to your .env file in {PROJECT_ROOT}"
        )
    return key


def get_model_configs() -> dict[str, ModelConfig]:
    """Get model configurations for all providers."""
    return {
        "xai_alex": ModelConfig(
            provider="xai",
            model_name="grok-4.5",  # ID requires the dot; "grok-4-5" is model-not-found
            api_key=get_api_key("XAI_API_KEY"),
            base_url="https://api.x.ai/v1",
            temperature=0.7,
        ),
        "xai_rico": ModelConfig(
            provider="xai",
            model_name="grok-4.5",
            api_key=get_api_key("XAI_API_KEY"),
            base_url="https://api.x.ai/v1",
            temperature=0.8,
        ),
        "openai_gpt": ModelConfig(
            provider="openai",
            model_name="gpt-5.6",  # alias routes to gpt-5.6-sol
            api_key=get_api_key("OPENAI_API_KEY"),
            temperature=0.6,
        ),
        "anthropic_claude": ModelConfig(
            provider="anthropic",
            model_name="claude-opus-4-8",
            api_key=get_api_key("ANTHROPIC_API_KEY"),
            temperature=0.5,
        ),
        "google_gemini": ModelConfig(
            provider="google",
            model_name="gemini-3.5-flash",
            api_key=get_api_key("GOOGLE_API_KEY"),
            temperature=0.5,
            max_tokens=2048,  # Ensure complete JSON responses
        ),
    }

