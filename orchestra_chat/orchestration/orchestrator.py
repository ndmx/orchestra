"""Main Orchestrator for conversation flow."""

import asyncio
import logging
from typing import Optional, Callable
from datetime import datetime

from config import get_agent_configs, TIMING
from agents import Agent, UnifiedAlexAgent, AgentResponse
from .state import Phase, ConversationState

logger = logging.getLogger("orchestra.orchestrator")


class Orchestrator:
    """
    Manages the Orchestra conversation flow.
    Coordinates all agents and maintains conversation state.
    """
    
    def __init__(self, log_callback: Optional[Callable[[str], None]] = None):
        self.agents: dict[str, Agent] = {}
        self.state = ConversationState()
        self.conversation_log: list[dict] = []
        self.log_callback = log_callback
        self._initialize_agents()
    
    def _log(self, message: str):
        """Log a message to both logger and callback."""
        logger.debug(message)
        if self.log_callback:
            self.log_callback(message)
    
    def _initialize_agents(self):
        """Initialize all Orchestra agents."""
        logger.info("Initializing Orchestra agents...")
        configs = get_agent_configs()
        
        logger.debug("Creating Alex (Moderator)...")
        self.agents["alex"] = UnifiedAlexAgent(configs["alex"])
        
        for name in ["pat", "elena", "rico", "leo"]:
            logger.debug(f"Creating {name.capitalize()}...")
            self.agents[name] = Agent(configs[name])
        
        logger.info("All agents initialized successfully")
    
    def get_agent(self, name: str) -> Optional[Agent]:
        """Get an agent by name."""
        return self.agents.get(name.lower())
    
    async def process_user_input(self, user_input: str) -> list[AgentResponse]:
        """Process user input and let the conversation flow."""
        logger.info(f"Processing: {user_input[:50]}...")
        self._log_message("guest", user_input)
        self.state.voices_heard = ["guest"]
        
        # Everyone hears what the guest said
        for agent in self.agents.values():
            agent.add_to_memory("user", user_input, "Guest")
        
        responses: list[AgentResponse] = []
        
        alex_response = await self._frame_with_alex(user_input, responses)
        opener = await self._choose_opener(user_input, alex_response)
        
        await self._run_opener(opener, alex_response, responses)
        
        leo_task = asyncio.create_task(self._leo_background_search(user_input))
        await self._run_heat_phase(opener, responses)
        await self._maybe_include_leo(leo_task, responses)
        
        await self._land_topic(opener, responses)
        
        # Reset state for next topic
        self.state.phase = Phase.IDLE
        self.state.exchanges_in_heat = 0
        
        logger.info(f"Done. {len(responses)} responses.")
        return responses

    async def _frame_with_alex(self, user_input: str, responses: list[AgentResponse]) -> AgentResponse:
        """Have Alex frame the conversation."""
        logger.debug("Alex responding...")
        self.state.phase = Phase.ARRIVAL
        alex = self.agents["alex"]
        alex_response = await alex.generate_response(user_input, speaker="Guest")
        responses.append(alex_response)
        self._log_message("alex", alex_response.content)
        self._broadcast_response("alex", alex_response)
        self.state.voices_heard.append("alex")
        return alex_response

    async def _choose_opener(self, user_input: str, alex_response: AgentResponse) -> str:
        """Let Alex decide who should open."""
        routing = await self._get_alex_routing(user_input, alex_response)
        opener = routing.get("route_to", "rico")
        logger.debug(f"Opener: {opener}")
        
        self.state.phase = Phase.EXPLORATION
        self.state.current_topic = user_input[:100]
        self.state.opener = opener
        return opener

    async def _run_opener(self, opener: str, alex_response: AgentResponse, responses: list[AgentResponse]):
        """Give the opener space to start."""
        if opener not in self.agents or opener == "alex":
            return
        logger.debug(f"{opener.capitalize()} opening...")
        opener_agent = self.agents[opener]
        opener_response = await opener_agent.generate_response(
            f"Alex: {alex_response.content}",
            speaker="Alex"
        )
        responses.append(opener_response)
        self._log_message(opener, opener_response.content)
        self._broadcast_response(opener, opener_response)
        self.state.voices_heard.append(opener)

    async def _run_heat_phase(self, opener: str, responses: list[AgentResponse]):
        """Let others respond and build heat."""
        logger.debug("Others responding...")
        self.state.phase = Phase.HEAT
        
        others = [name for name in ["elena", "rico", "pat"] if name != opener]
        for agent_name in others[:2]:
            logger.debug(f"{agent_name.capitalize()}...")
            agent = self.agents[agent_name]
            response = await agent.generate_response(
                "Conversation continues.",
                speaker=opener.capitalize()
            )
            responses.append(response)
            self._log_message(agent_name, response.content)
            self._broadcast_response(agent_name, response)
            self.state.voices_heard.append(agent_name)
            self.state.exchanges_in_heat += 1

    async def _maybe_include_leo(self, leo_task: asyncio.Task, responses: list[AgentResponse]):
        """Include Leo's background search if available."""
        try:
            leo_response = await asyncio.wait_for(leo_task, timeout=5.0)
            if leo_response and leo_response.content:
                responses.append(leo_response)
                self._log_message("leo", leo_response.content)
                self._broadcast_response("leo", leo_response)
                self.state.voices_heard.append("leo")
        except asyncio.TimeoutError:
            logger.debug("Leo background search timed out.")
        except Exception as e:
            logger.error(f"Leo: {e}")

    async def _land_topic(self, opener: str, responses: list[AgentResponse]):
        """Let someone land the thread."""
        logger.debug("Landing...")
        self.state.phase = Phase.LANDING
        
        closer = "pat" if opener != "pat" else "elena"
        closer_agent = self.agents[closer]
        
        landing_response = await closer_agent.generate_response(
            "Landing time.",
            speaker="Alex"
        )
        responses.append(landing_response)
        self._log_message(closer, landing_response.content)
        self._broadcast_response(closer, landing_response)
    
    async def _get_alex_routing(self, user_input: str, setup_response: AgentResponse) -> dict:
        """Extract routing decision from Alex's response."""
        content_lower = setup_response.content.lower()
        
        if any(word in content_lower for word in ["pat", "strategist", "business", "money"]):
            return {"route_to": "pat", "phase": "first_pass"}
        elif any(word in content_lower for word in ["elena", "skeptic", "data", "fact"]):
            return {"route_to": "elena", "phase": "first_pass"}
        elif any(word in content_lower for word in ["rico", "wildcard", "people", "react"]):
            return {"route_to": "rico", "phase": "first_pass"}
        
        topic_lower = user_input.lower()
        if any(word in topic_lower for word in ["money", "business", "stock", "market", "economy"]):
            return {"route_to": "pat", "phase": "first_pass"}
        elif any(word in topic_lower for word in ["law", "regulation", "policy", "data", "study"]):
            return {"route_to": "elena", "phase": "first_pass"}
        else:
            return {"route_to": "rico", "phase": "first_pass"}
    
    async def _leo_background_search(self, topic: str) -> Optional[AgentResponse]:
        """Leo searches for evidence in the background."""
        leo = self.agents["leo"]
        try:
            response = await leo.generate_response(
                topic,
                speaker="SYSTEM",
                context_override="Search for relevant facts, statistics, or sources about this topic."
            )
            return response
        except Exception:
            return None
    
    def _broadcast_response(self, speaker: str, response: AgentResponse):
        """Broadcast a response to all other agents' memories."""
        for name, agent in self.agents.items():
            if name != speaker:
                agent.add_to_memory(
                    "user",
                    f"[{speaker.upper()}]: {response.content}",
                    speaker.capitalize()
                )
    
    def _log_message(self, speaker: str, content: str):
        """Log a message to the conversation log."""
        self.conversation_log.append({
            "timestamp": datetime.now().isoformat(),
            "speaker": speaker,
            "content": content,
            "phase": self.state.phase.value,
        })
    
    def get_conversation_log(self) -> list[dict]:
        """Get the full conversation log."""
        return self.conversation_log
    
    def clear_session(self):
        """Clear all agent memories and conversation state."""
        for agent in self.agents.values():
            agent.clear_memory()
        self.state = ConversationState()
        self.conversation_log = []
    
    def get_session_data(self) -> dict:
        """Get the current session data for saving."""
        return {
            "topic": self.state.current_topic,
            "conversation": self.conversation_log,
            "phase": self.state.phase.value,
        }

