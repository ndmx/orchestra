"""
Routing policies: who speaks next.

`LlmRouting` finally wires up UnifiedAlexAgent.generate_routing() — the full LLM
director (room-dynamics analysis, smart fallback) that existed but was never called.
`KeywordRouting` preserves the old substring heuristics as the fallback.
"""

import logging
from typing import Optional, Protocol

logger = logging.getLogger("orchestra.routing")


class RoutingPolicy(Protocol):
    async def choose(
        self,
        user_input: str,
        moderator_content: str,
        candidates: list[str],
        moderator=None,
        responses: Optional[dict] = None,
    ) -> str: ...


class KeywordRouting:
    """Legacy substring heuristics (ported from the old orchestrator)."""

    NAME_HINTS = {
        "pat": ["pat", "strategist", "business", "money"],
        "elena": ["elena", "skeptic", "data", "fact"],
        "rico": ["rico", "wildcard", "people", "react"],
    }
    TOPIC_HINTS = {
        "pat": ["money", "business", "stock", "market", "economy"],
        "elena": ["law", "regulation", "policy", "data", "study"],
    }
    DEFAULT = "rico"

    async def choose(self, user_input, moderator_content, candidates,
                     moderator=None, responses=None) -> str:
        if not candidates:
            raise ValueError("Routing called with no candidates")
        content_lower = (moderator_content or "").lower()
        for name, hints in self.NAME_HINTS.items():
            if name in candidates and any(w in content_lower for w in hints):
                return name

        topic_lower = (user_input or "").lower()
        for name, hints in self.TOPIC_HINTS.items():
            if name in candidates and any(w in topic_lower for w in hints):
                return name

        if self.DEFAULT in candidates:
            return self.DEFAULT
        return candidates[0]


class LlmRouting:
    """Ask the moderator (UnifiedAlexAgent) who should speak next.

    Falls back to KeywordRouting when the moderator has no routing capability,
    errors out, or routes outside the candidate set (e.g. "guest").
    """

    def __init__(self):
        self.fallback = KeywordRouting()

    async def choose(self, user_input, moderator_content, candidates,
                     moderator=None, responses=None) -> str:
        if not candidates:
            raise ValueError("Routing called with no candidates")
        if moderator is not None and hasattr(moderator, "generate_routing"):
            try:
                routing = await moderator.generate_routing(
                    user_input, "Guest", responses or {},
                    record_memory=False,  # director call, not an on-air turn
                )
                route_to = (routing.get("route_to") or "").lower()
                if route_to in candidates:
                    logger.info(f"LLM routing -> {route_to}")
                    return route_to
                logger.info(
                    f"LLM routed to '{route_to}' (not a candidate); using fallback"
                )
            except Exception as e:
                logger.warning(f"LLM routing failed ({e}); using fallback")
        return await self.fallback.choose(
            user_input, moderator_content, candidates, moderator, responses
        )


def get_routing_policy(name: str) -> RoutingPolicy:
    return {"llm": LlmRouting, "keyword": KeywordRouting}.get(name, KeywordRouting)()
