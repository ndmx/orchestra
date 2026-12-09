"""
Orchestrator: backward-compatible facade over the ScenarioEngine.

The conversation flow that used to be hardcoded here lives in scenario files now
(orchestra_core/scenarios/*.yaml) executed by ScenarioEngine. This class keeps the
API the desktop and web apps already use: process_user_input(_stream), state,
conversation_log, agents, clear_session.
"""

import logging
from typing import AsyncIterator, Callable, Optional

from ..agents import Agent, UnifiedAlexAgent, AgentResponse
from ..config import get_agent_configs
from .engine import ScenarioEngine
from .scenario import Scenario, load_scenario

logger = logging.getLogger("orchestra.orchestrator")


class Orchestrator:
    """Runs a scenario (default: the five-voice podcast panel)."""

    def __init__(
        self,
        log_callback: Optional[Callable[[str], None]] = None,
        agent_configs: Optional[dict] = None,
        scenario: "str | Scenario" = "podcast_panel",
        cast_filter: Optional[list[str]] = None,
        memory_briefs: Optional[dict] = None,
        persona_overlays: Optional[dict] = None,
    ):
        """cast_filter limits the show to a subset of the scenario's cast.

        Cast members whose provider has no API key are excluded up front (the
        show runs with whoever is available) instead of erroring at call time.

        memory_briefs maps agent_id -> a season-memory string appended to that
        persona's system prompt (what they remember about the guest / prior shows).

        persona_overlays maps agent_id -> a self-tuning string appended after the
        memory brief (who this persona has become: user-set or self-approved traits).
        """
        memory_briefs = memory_briefs or {}
        persona_overlays = persona_overlays or {}
        self.scenario = load_scenario(scenario)
        configs = agent_configs if agent_configs is not None else get_agent_configs()

        wanted = self.scenario.cast
        if cast_filter is not None and self.scenario.name != "chat_1on1":
            requested = {c.lower() for c in cast_filter}
            wanted = [n for n in wanted if n in requested]

        agents: dict[str, Agent] = {}
        excluded: list[str] = []
        for name in wanted:
            if name not in configs:
                raise ValueError(
                    f"Scenario '{self.scenario.name}' casts unknown agent '{name}'"
                )
            model = configs[name].model
            # Custom endpoints (Ollama...) and OAuth-backed personas run keyless
            if not model.api_key and model.provider not in ("openai_compatible", "oauth_responses"):
                excluded.append(name)
                continue
            if name == self.scenario.moderator:
                agent = UnifiedAlexAgent(configs[name])
            else:
                agent = Agent(configs[name])
            # Keep a pristine base so live refreshes can swap the appended blocks
            # (memory brief + persona overlay) without re-reading the prompt file.
            agent._base_system_prompt = agent.system_prompt
            brief = memory_briefs.get(name)
            if brief:
                agent.system_prompt += brief   # inject what this persona remembers
            overlay = persona_overlays.get(name)
            if overlay:
                agent.system_prompt += overlay   # inject who this persona has become
            agents[name] = agent

        if not agents:
            raise ValueError(
                f"No usable speakers for scenario '{self.scenario.name}': "
                f"cast {wanted} all lack API keys or were filtered out"
            )
        if excluded:
            logger.warning(
                f"Excluded from cast (no API key for their provider): {excluded}"
            )
        logger.info(
            f"Initialized scenario '{self.scenario.name}' with cast {list(agents)}"
        )

        self.excluded_cast = excluded
        self.engine = ScenarioEngine(self.scenario, agents, log_callback=log_callback)

    # --- properties the apps rely on ---

    @property
    def agents(self) -> dict[str, Agent]:
        return self.engine.agents

    @property
    def state(self):
        return self.engine.state

    @property
    def conversation_log(self) -> list[dict]:
        return self.engine.conversation_log

    def get_agent(self, name: str) -> Optional[Agent]:
        return self.engine.agents.get(name.lower())

    # --- conversation API ---

    async def process_user_input(self, user_input: str, speaker: str = "guest") -> list[AgentResponse]:
        return await self.engine.run(user_input, speaker=speaker)

    def process_user_input_stream(self, user_input: str, speaker: str = "guest") -> AsyncIterator[dict]:
        return self.engine.run_stream(user_input, speaker=speaker)

    # --- session API ---

    def get_conversation_log(self) -> list[dict]:
        return self.engine.conversation_log

    def clear_session(self):
        self.engine.clear()

    def get_session_data(self) -> dict:
        return {
            "topic": self.engine.state.current_topic,
            "conversation": self.engine.conversation_log,
            "phase": self.engine.state.phase.value,
            "scenario": self.scenario.name,
        }

