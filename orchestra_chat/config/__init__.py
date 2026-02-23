"""Configuration module for Orchestra."""

from .settings import (
    PROJECT_ROOT,
    ASSETS_DIR,
    CHATS_DIR,
    PROMPTS_DIR,
    TIMING,
    MOTTO,
)
from .models import ModelConfig, get_model_configs
from .agents import AgentConfig, get_agent_configs, get_api_key

