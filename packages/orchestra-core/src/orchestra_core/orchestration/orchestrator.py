"""
Orchestrator: backward-compatible facade over the ScenarioEngine.

The conversation flow that used to be hardcoded here lives in scenario files now
(orchestra_core/scenarios/*.yaml) executed by ScenarioEngine. This class keeps the
API the desktop and web apps already use: process_user_input(_stream), state,
conversation_log, agents, clear_session, get_session_data.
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
    ):
        self.scenario = load_scenario(scenario)
        configs = agent_configs if agent_configs is not None else get_agent_configs()

        agents: dict[str, Agent] = {}
        for name in self.scenario.cast:
            if name not in configs:
                raise ValueError(
                    f"Scenario '{self.scenario.name}' casts unknown agent '{name}'"
                )
            if name == self.scenario.moderator:
                agents[name] = UnifiedAlexAgent(configs[name])
            else:
                agents[name] = Agent(configs[name])
        logger.info(
            f"Initialized scenario '{self.scenario.name}' with cast {list(agents)}"
        )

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

    async def process_user_input(self, user_input: str) -> list[AgentResponse]:
        return await self.engine.run(user_input)

    def process_user_input_stream(self, user_input: str) -> AsyncIterator[dict]:
        return self.engine.run_stream(user_input)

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
