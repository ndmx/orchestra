"""Agent response data structures."""

from dataclasses import dataclass, field


@dataclass
class AgentResponse:
    """Structured response from an agent."""
    agent_name: str
    agent_role: str
    content: str
    signal: str = "none"  # none, agreement, disagreement, reaction, fact_check, evidence
    wants_floor: bool = False
    urgency: int = 1  # 1-5 scale
    sources: list = field(default_factory=list)  # For Leo's evidence
    thinking: str = ""  # Internal monologue (thought_trace)

