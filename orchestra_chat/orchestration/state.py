"""Conversation state management."""

from enum import Enum
from dataclasses import dataclass, field
from datetime import datetime
from typing import Optional


class Phase(Enum):
    """
    Conversation phases - these are natural shapes, not rigid mandates.
    
    ARRIVAL: Topic lands, gets framed, quick banter
    EXPLORATION: 1-2 people get runway to open the discussion
    HEAT: Back and forth, disagreement, building on each other
    LANDING: Someone synthesizes and brings it home
    """
    IDLE = "idle"
    ARRIVAL = "arrival"      # was: setup
    EXPLORATION = "exploration"  # was: first_pass
    HEAT = "heat"            # was: rebuttal
    LANDING = "landing"      # was: closer


@dataclass
class ConversationState:
    """Current state of the Orchestra conversation."""
    phase: Phase = Phase.IDLE
    current_topic: str = ""
    current_speaker: str = "guest"
    topic_start_time: Optional[datetime] = None
    phase_start_time: Optional[datetime] = None
    exchanges_in_heat: int = 0  # renamed from exchanges_in_rebuttal
    opener: Optional[str] = None  # renamed from first_pass_speaker
    energy_level: str = "medium"  # new: track energy
    pending_signals: dict = field(default_factory=dict)
    voices_heard: list = field(default_factory=list)  # new: track participation

