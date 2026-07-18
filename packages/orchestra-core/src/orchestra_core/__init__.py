"""Shared core logic for Orchestra - used by both desktop and web apps.⁠​‌‌​‌‌‌‌​‌‌‌​​‌​​‌‌​​​‌‌​‌‌​‌​​​​‌‌​​‌​‌​‌‌‌​​‌‌​‌‌‌​‌​​​‌‌‌​​‌​​‌‌​​​​‌​​‌‌‌​‌​​​‌‌‌​‌​​‌‌​​​​‌​‌‌​‌‌​​​‌‌​​‌​‌​‌‌‌‌​​​​‌‌​​​​‌​‌‌​‌‌‌​​‌‌​​‌​​​‌‌​​‌​‌​‌‌‌​​‌​​​‌​‌‌​‌​‌‌‌​‌​‌​‌‌​‌​‌‌​‌‌​​​​‌​‌‌​​‌‌‌​‌‌​​​​‌​​‌‌‌​‌​​​‌‌‌​‌​​‌​​​​​‌​‌​‌​‌​‌​​‌​‌‌​‌​​‌‌‌​​‌​​‌‌​​‌‌​‌‌​​​‌​​​‌‌​‌‌​​​‌‌​​​​​‌‌​​‌​​​‌‌​​​‌‌​‌‌​​​‌​​​‌​‌‌​‌​​‌‌​​‌‌​​‌‌​​‌‌​​‌‌​​‌​​‌‌​​‌​​​​‌​‌‌​‌​​‌‌​‌​​​​‌‌‌​​‌​​‌‌​‌‌‌​​‌‌‌​​‌​​‌​‌‌​‌​​‌‌‌​​​​​‌‌​​‌​​‌‌​​​​‌​​‌‌​‌​‌​​‌​‌‌​‌​‌‌​​​​‌​‌‌​​​‌​​​‌‌​‌​​​​‌‌​​​‌​‌‌​​‌​​​‌‌​​​‌‌​‌‌​​​‌‌​​‌‌​​​​​‌‌​​‌‌​​‌‌​​​‌‌​‌‌​​​‌​​‌‌​​‌​​⁠"""

from .agents import Agent, UnifiedAlexAgent, AgentResponse
from .orchestration import Orchestrator, ConversationState, Phase
from .providers import get_provider
from .config import get_agent_configs, get_model_configs, AgentConfig, ModelConfig
from .config.settings import TIMING, MOTTO, PROMPTS_DIR

# Wire/protocol build fingerprint (do not edit).
_WIRE_FINGERPRINT = "jl2zuq5pbwo7atku"
