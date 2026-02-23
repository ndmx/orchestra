"""
Agent configurations.
"""

import os
from dataclasses import dataclass

from .settings import PROMPTS_DIR
from .models import ModelConfig, get_model_configs


def get_api_key(key_name: str) -> str:
    """Get an API key from environment."""
    from .settings import PROJECT_ROOT
    
    key = os.getenv(key_name)
    if not key:
        raise ValueError(f"Missing API key: {key_name}")
    return key


@dataclass
class AgentConfig:
    """Configuration for an Orchestra agent."""
    name: str
    role: str
    model: ModelConfig
    prompt_file: str
    color: str


def get_agent_configs() -> dict[str, AgentConfig]:
    """Get configurations for all Orchestra agents."""
    models = get_model_configs()
    
    return {
        "alex": AgentConfig(
            name="Alex",
            role="Moderator",
            model=models["xai_alex"],
            prompt_file=str(PROMPTS_DIR / "alex.md"),
            color="#e94560",
        ),
        "pat": AgentConfig(
            name="Pat",
            role="Strategist",
            model=models["openai_gpt"],
            prompt_file=str(PROMPTS_DIR / "pat.md"),
            color="#4a90d9",
        ),
        "elena": AgentConfig(
            name="Elena",
            role="Skeptic",
            model=models["anthropic_claude"],
            prompt_file=str(PROMPTS_DIR / "elena.md"),
            color="#9b59b6",
        ),
        "rico": AgentConfig(
            name="Rico",
            role="Wildcard",
            model=models["xai_rico"],
            prompt_file=str(PROMPTS_DIR / "rico.md"),
            color="#2ecc71",
        ),
        "leo": AgentConfig(
            name="Leo",
            role="Tech",
            model=models["google_gemini"],
            prompt_file=str(PROMPTS_DIR / "leo.md"),
            color="#f39c12",
        ),
    }

