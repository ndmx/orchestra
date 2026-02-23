"""Base Agent class."""

import json
import logging
from pathlib import Path
from typing import Optional

from config import MOTTO
from config.agents import AgentConfig
from providers import get_provider
from .response import AgentResponse

logger = logging.getLogger("orchestra.agent")


class Agent:
    """Base class for Orchestra agents."""
    
    def __init__(self, config: AgentConfig):
        self.config = config
        self.name = config.name
        self.role = config.role
        self.color = config.color
        self.provider = get_provider(config.model)
        self.system_prompt = self._load_prompt()
        self.conversation_memory: list[dict] = []
    
    def _load_prompt(self) -> str:
        """Load the agent's prompt from its .md file."""
        prompt_path = Path(self.config.prompt_file)
        if not prompt_path.exists():
            raise FileNotFoundError(f"Prompt file not found: {prompt_path}")
        
        # Load the shared context
        system_prompt_path = prompt_path.parent / "system_prompt.md"
        system_context = ""
        if system_prompt_path.exists():
            system_context = system_prompt_path.read_text()
        
        base_prompt = prompt_path.read_text()
        
        context = f"""
{system_context}

---

# You Are {self.name}

{base_prompt}
"""
        return context
    
    def add_to_memory(self, role: str, content: str, speaker: Optional[str] = None):
        """Add a message to the agent's conversation memory."""
        msg = {"role": role, "content": content}
        if speaker:
            msg["speaker"] = speaker
        self.conversation_memory.append(msg)
    
    def get_context_messages(self, max_messages: int = 20) -> list[dict]:
        """Get recent conversation context for the model."""
        recent = self.conversation_memory[-max_messages:]
        
        formatted = []
        for msg in recent:
            if msg["role"] == "user":
                speaker = msg.get("speaker", "Guest")
                formatted.append({
                    "role": "user",
                    "content": f"[{speaker}]: {msg['content']}"
                })
            else:
                formatted.append({
                    "role": "assistant",
                    "content": msg["content"]
                })
        
        return formatted
    
    async def generate_response(
        self,
        current_input: str,
        speaker: str = "Guest",
        context_override: Optional[str] = None,
    ) -> AgentResponse:
        """Generate a response from this agent."""
        self.add_to_memory("user", current_input, speaker)
        messages = self.get_context_messages()
        
        if context_override:
            messages.append({
                "role": "user",
                "content": f"[DIRECTOR NOTE]: {context_override}"
            })
        
        try:
            logger.debug(f"{self.name}: Calling provider.generate()...")
            raw_response = await self.provider.generate(
                self.system_prompt,
                messages,
            )
            logger.debug(f"{self.name}: Raw response length: {len(raw_response) if raw_response else 0}")
            
            response_data = self._parse_response(raw_response)
            self.add_to_memory("assistant", response_data["content"])
            
            return AgentResponse(
                agent_name=self.name,
                agent_role=self.role,
                content=response_data["content"],
                signal=response_data.get("signal", "none"),
                wants_floor=response_data.get("wants_floor", False),
                urgency=response_data.get("urgency", 1),
            )
        except Exception as e:
            import traceback
            logger.error(f"{self.name}: Error generating response: {e}")
            logger.error(traceback.format_exc())
            
            error_response = f"[{self.name} error: {str(e)[:100]}]"
            return AgentResponse(
                agent_name=self.name,
                agent_role=self.role,
                content=error_response,
                signal="none",
            )
    
    def _parse_response(self, raw: str) -> dict:
        """Parse the JSON response from the model."""
        if not raw or not raw.strip():
            logger.warning(f"{self.name}: Empty raw response!")
            return {
                "content": "[No response]",
                "signal": "none",
                "wants_floor": False,
                "urgency": 1,
            }
        
        try:
            json_str = raw
            if "```json" in raw:
                json_str = raw.split("```json")[1].split("```")[0]
            elif "```" in raw:
                parts = raw.split("```")
                if len(parts) >= 2:
                    json_str = parts[1]
            
            parsed = json.loads(json_str.strip())
            
            if "content" not in parsed or not parsed["content"]:
                logger.warning(f"{self.name}: Parsed JSON has no content, using raw")
                return {
                    "content": raw.strip(),
                    "signal": parsed.get("signal", "none"),
                    "wants_floor": parsed.get("wants_floor", False),
                    "urgency": parsed.get("urgency", 1),
                }
            
            return parsed
        except json.JSONDecodeError as e:
            logger.debug(f"{self.name}: JSON parse failed ({e}), using raw content")
            return {
                "content": raw.strip(),
                "signal": "none",
                "wants_floor": False,
                "urgency": 1,
            }
    
    def clear_memory(self):
        """Clear conversation memory for a new session."""
        self.conversation_memory = []

