"""
Agent configurations.
"""

from dataclasses import dataclass
from typing import Optional

from ..keystore import KeyStore
from .settings import PROMPTS_DIR
from .models import ModelConfig, get_model_configs


@dataclass
class AgentConfig:
    """Configuration for an Orchestra agent."""
    name: str
    role: str
    model: ModelConfig
    prompt_file: str
    color: str


def get_agent_configs(keystore: Optional[KeyStore] = None) -> dict[str, AgentConfig]:
    """Get configurations for all Orchestra agents (keys via the given KeyStore)."""
    models = get_model_configs(keystore)
    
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

