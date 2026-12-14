"""Base Agent class."""

import json
import logging
from pathlib import Path
from typing import AsyncIterator, Optional

from ..config.agents import AgentConfig
from ..providers import get_provider
from .response import AgentResponse
from .streaming import EnvelopeStreamParser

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
        
        # Load the shared context - prefer unified_system_prompt.md
        prompts_dir = prompt_path.parent
        system_prompt_path = prompts_dir / "unified_system_prompt.md"
        if not system_prompt_path.exists():
            system_prompt_path = prompts_dir / "system_prompt.md"
        
        system_context = ""
        if system_prompt_path.exists():
            system_context = system_prompt_path.read_text(encoding="utf-8")
        
        base_prompt = prompt_path.read_text(encoding="utf-8")

        # Custom display name: the persona card self-references its default name
        # (derived from the prompt filename); rewrite it so a renamed agent stays
        # in character. Cross-references from OTHER personas' cards keep the
        # default name — the room learns the new name through broadcasts.
        default_name = prompt_path.stem.capitalize()
        if self.name and self.name != default_name:
            import re as _re
            base_prompt = _re.sub(rf"\b{default_name}\b", self.name, base_prompt)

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
                thinking=response_data.get("thinking", ""),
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
    
    async def generate_response_stream(
        self,
        current_input: str,
        speaker: str = "Guest",
        context_override: Optional[str] = None,
    ) -> AsyncIterator[dict]:
        """
        Stream a response from this agent at real provider speed.

        The JSON envelope is parsed incrementally (see streaming.EnvelopeStreamParser):
        `thinking` is yielded once its value completes, `content` streams as deltas,
        and metadata (signal/urgency/wants_floor) is yielded after the stream ends,
        parsed from the full buffer.

        Yields dicts:
        - type="thinking" with full thinking text (always precedes content)
        - type="content_chunk" with content deltas
        - type="metadata" with signal, urgency, wants_floor (after content)
        - type="done" with full_content + metadata fields
        """
        self.add_to_memory("user", current_input, speaker)
        messages = self.get_context_messages()

        if context_override:
            messages.append({
                "role": "user",
                "content": f"[DIRECTOR NOTE]: {context_override}"
            })

        try:
            logger.debug(f"{self.name}: Starting streaming response...")

            parser = EnvelopeStreamParser()
            started = False
            async for chunk in self.provider.generate_stream(
                self.system_prompt,
                messages,
            ):
                for kind, text in parser.feed(chunk):
                    if kind == "thinking":
                        if started:
                            # Content arrived before thinking (content-first
                            # envelope): a start event was already synthesized.
                            # Emitting a second thinking event would create a
                            # duplicate agent bubble client-side; the text still
                            # reaches clients via the final done event.
                            continue
                        started = True
                        yield {
                            "type": "thinking",
                            "data": text,
                            "agent_name": self.name,
                            "agent_role": self.role,
                        }
                    else:
                        if not started:
                            # Ensure clients see an agent-start (thinking) event
                            # before any content lands.
                            started = True
                            yield {
                                "type": "thinking",
                                "data": "",
                                "agent_name": self.name,
                                "agent_role": self.role,
                            }
                        yield {
                            "type": "content_chunk",
                            "data": text,
                            "agent_name": self.name,
                        }

            # Authoritative parse of the complete buffer
            response_data = self._parse_response(parser.raw)
            content = response_data.get("content", "")
            self.add_to_memory("assistant", content)

            if not parser.content_emitted and content:
                # Envelope never streamed (plain prose / unexpected shape):
                # emit the parsed content as a single chunk now.
                if not started:
                    yield {
                        "type": "thinking",
                        "data": response_data.get("thinking", ""),
                        "agent_name": self.name,
                        "agent_role": self.role,
                    }
                yield {
                    "type": "content_chunk",
                    "data": content,
                    "agent_name": self.name,
                }

            yield {
                "type": "metadata",
                "agent_name": self.name,
                "agent_role": self.role,
                "signal": response_data.get("signal", "none"),
                "urgency": response_data.get("urgency", 1),
                "wants_floor": response_data.get("wants_floor", False),
            }

            yield {
                "type": "done",
                "agent_name": self.name,
                "agent_role": self.role,
                "full_content": content,
                "stage_card": response_data.get("stage_card"),
                "thinking": response_data.get("thinking", ""),
                "signal": response_data.get("signal", "none"),
                "urgency": response_data.get("urgency", 1),
                "wants_floor": response_data.get("wants_floor", False),
            }

        except Exception as e:
            import traceback
            logger.error(f"{self.name}: Streaming error: {e}")
            logger.error(traceback.format_exc())
            
            yield {
                "type": "error",
                "agent_name": self.name,
                "agent_role": self.role,
                "data": f"[{self.name} error: {str(e)[:100]}]",
            }
    
    def _parse_response(self, raw: str) -> dict:
        """Parse the JSON response from the model."""
        if not raw or not raw.strip():
            logger.warning(f"{self.name}: Empty raw response!")
            return {
                "content": "[No response]",
                "thinking": "",
                "signal": "none",
                "move": "react",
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
            
            # Normalize: support both 'signal' and 'move' fields
            signal = parsed.get("move") or parsed.get("signal", "none")
            
            if "content" not in parsed or not parsed["content"]:
                logger.warning(f"{self.name}: Parsed JSON has no content, using raw")
                return {
                    "content": raw.strip(),
                    "thinking": parsed.get("thinking", ""),
                    "signal": signal,
                    "wants_floor": parsed.get("wants_floor", False),
                    "urgency": parsed.get("urgency", 1),
                }
            
            # Ensure thinking is always present
            thinking = parsed.get("thinking", "")
            content = parsed.get("content", "")
            
            # Fix: GPT sometimes embeds thinking in content - extract it
            content, extracted_thinking = self._extract_thinking_from_content(content)
            if extracted_thinking and not thinking:
                thinking = extracted_thinking
            
            parsed["thinking"] = thinking
            parsed["content"] = content
            # Normalize signal/move
            parsed["signal"] = signal
            
            return parsed
        except json.JSONDecodeError as e:
            logger.debug(f"{self.name}: JSON parse failed ({e}), using raw content")
            # Try to extract thinking from raw content too
            content, thinking = self._extract_thinking_from_content(raw.strip())
            return {
                "content": content,
                "thinking": thinking,
                "signal": "none",
                "wants_floor": False,
                "urgency": 1,
            }
    
    def _extract_thinking_from_content(self, content: str) -> tuple[str, str]:
        """
        Extract thinking from content if GPT embedded it there.
        Returns (cleaned_content, extracted_thinking).
        """
        import re
        
        # Pattern 1: Content starts with [thinking: ...] or (thinking: ...)
        bracket_match = re.match(r'^\s*[\[\(](?:thinking|internal|thought)[:\s]*(.+?)[\]\)]\s*(.*)$', content, re.IGNORECASE | re.DOTALL)
        if bracket_match:
            return bracket_match.group(2).strip(), bracket_match.group(1).strip()
        
        # Pattern 2: Content starts with "Thinking: ..." followed by newlines then actual content
        think_prefix = re.match(r'^\s*(?:thinking|internal thought|my thought)[:\s]+(.+?)(?:\n\n+|\n-{2,}\n)(.+)$', content, re.IGNORECASE | re.DOTALL)
        if think_prefix:
            return think_prefix.group(2).strip(), think_prefix.group(1).strip()
        
        # Pattern 3: Content has *thinking* or _thinking_ at start (italic markers)
        italic_match = re.match(r'^\s*[*_](.+?)[*_]\s*\n+(.+)$', content, re.DOTALL)
        if italic_match and len(italic_match.group(1)) < 500:  # Thinking shouldn't be too long
            potential_thinking = italic_match.group(1).strip()
            # Check if it looks like internal thought
            if any(word in potential_thinking.lower() for word in ['should', 'need to', 'wonder', 'thinking', 'hmm', 'let me']):
                return italic_match.group(2).strip(), potential_thinking
        
        return content, ""
    
    def clear_memory(self):
        """Clear conversation memory for a new session."""
        self.conversation_memory = []

