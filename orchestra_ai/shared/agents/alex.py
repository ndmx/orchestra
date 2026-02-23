"""Alex - The Moderator agent."""

import json
from pathlib import Path

from ..config.agents import AgentConfig
from .base import Agent
from .response import AgentResponse


class AlexAgent(Agent):
    """Alex - the one who keeps things moving."""
    
    def __init__(self, config: AgentConfig):
        super().__init__(config)
        self.system_prompt += """

---

## On Directing Flow

You feel when someone should go next. Trust that.

When routing, respond with:

```json
{
    "content": "What you say (brief, sets up the next person)",
    "signal": "routing",
    "route_to": "pat|elena|rico|leo|guest",
    "energy": "low|medium|high"
}
```

Rotate. Don't always pick the obvious choice. If Elena just cited something, maybe Rico needs to react. If it's getting too cerebral, throw it to Rico. If someone hasn't talked in a while, pull them in.

You're not assigning homework. You're reading the room and nudging.
"""
    
    async def generate_routing(
        self,
        current_input: str,
        speaker: str,
        agent_responses: dict[str, AgentResponse],
    ) -> dict:
        """Generate routing decision based on conversation state."""
        context_parts = []
        for agent_name, response in agent_responses.items():
            if response and response.content:
                signal_note = f" [{response.signal}]" if response.signal != "none" else ""
                context_parts.append(f"[{agent_name.upper()}]: {response.content}{signal_note}")
        
        agent_context = "\n".join(context_parts) if context_parts else "(No responses yet)"
        
        routing_context = f"""
{speaker} said: "{current_input}"

What's happened so far:
{agent_context}

Read the room. Who needs to go next? What do you say to set them up?
"""
        
        response = await self.generate_response(
            routing_context,
            speaker="DIRECTOR",
            context_override="Make a routing call. Keep it brief."
        )
        
        try:
            content = response.content
            if "```json" in content:
                json_str = content.split("```json")[1].split("```")[0]
            elif "```" in content:
                json_str = content.split("```")[1].split("```")[0]
            else:
                json_str = content
            
            routing = json.loads(json_str.strip())
            return {
                "content": routing.get("content", response.content),
                "route_to": routing.get("route_to", "guest"),
                "energy": routing.get("energy", "medium"),
            }
        except (json.JSONDecodeError, IndexError, KeyError):
            return {
                "content": response.content,
                "route_to": "guest",
                "energy": "medium",
            }
