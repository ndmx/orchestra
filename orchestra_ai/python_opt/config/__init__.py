"""Configuration module for Orchestra Desktop App."""

from .settings import (
    PROJECT_ROOT,
    PYTHON_OPT_ROOT,
    ASSETS_DIR,
    CHATS_DIR,
    PROMPTS_DIR,
    TIMING,
    MOTTO,
)

# Re-export shared config
from orchestra_core.config import ModelConfig, get_model_configs, AgentConfig, get_agent_configs
