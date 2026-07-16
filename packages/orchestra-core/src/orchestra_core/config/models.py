"""
Model configurations for AI providers.
"""

import os
from dataclasses import dataclass
from typing import Optional

from ..keystore import KeyStore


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
    """Deprecated: env-only lookup. Prefer passing a KeyStore to get_model_configs."""
    return KeyStore().require(key_name)


def get_model_configs(keystore: Optional[KeyStore] = None) -> dict[str, ModelConfig]:
    """Get model configurations for all providers.

    Keys are resolved through the given KeyStore (session-scoped credentials with
    environment fallback). Never reads request-supplied keys from os.environ.
    """
    ks = keystore or KeyStore()
    return {
        "xai_alex": ModelConfig(
            provider="xai",
            model_name="grok-4.5",  # ID requires the dot; "grok-4-5" is model-not-found
            api_key=ks.require("XAI_API_KEY"),
            base_url="https://api.x.ai/v1",
            temperature=0.7,
        ),
        "xai_rico": ModelConfig(
            provider="xai",
            model_name="grok-4.5",
            api_key=ks.require("XAI_API_KEY"),
            base_url="https://api.x.ai/v1",
            temperature=0.8,
        ),
        "openai_gpt": ModelConfig(
            provider="openai",
            model_name="gpt-5.6",  # alias routes to gpt-5.6-sol
            api_key=ks.require("OPENAI_API_KEY"),
            temperature=0.6,
        ),
        "anthropic_claude": ModelConfig(
            provider="anthropic",
            model_name="claude-opus-4-8",
            api_key=ks.require("ANTHROPIC_API_KEY"),
            temperature=0.5,
        ),
        "google_gemini": ModelConfig(
            provider="google",
            model_name="gemini-3.5-flash",
            api_key=ks.require("GOOGLE_API_KEY"),
            temperature=0.5,
            max_tokens=2048,  # Ensure complete JSON responses
        ),
    }

