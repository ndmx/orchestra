"""AI Provider integrations."""

from .base import BaseProvider
from .xai import XAIProvider
from .openai import OpenAIProvider
from .anthropic import AnthropicProvider
from .google import GoogleProvider
from .custom import OpenAICompatibleProvider
from .oauth_responses import OAuthResponsesProvider


def get_provider(config) -> BaseProvider:
    """Factory function to get the appropriate provider for a model config."""
    providers = {
        "xai": XAIProvider,
        "openai": OpenAIProvider,
        "anthropic": AnthropicProvider,
        "google": GoogleProvider,
        "openai_compatible": OpenAICompatibleProvider,
        "oauth_responses": OAuthResponsesProvider,
    }
    
    provider_class = providers.get(config.provider)
    if not provider_class:
        raise ValueError(f"Unknown provider: {config.provider}")
    
    return provider_class(config)

