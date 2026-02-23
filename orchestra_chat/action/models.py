"""Chat (log) data models."""

from dataclasses import dataclass
from typing import Optional


@dataclass
class ChatMetadata:
    """Metadata for a saved chat log."""
    id: str
    title: str
    created_at: str
    ended_at: Optional[str]
    topics_discussed: list[str]
    message_count: int

