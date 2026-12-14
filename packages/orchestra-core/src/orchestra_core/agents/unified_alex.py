"""Unified Alex Agent - The Best of All Worlds (Patched)."""

import json
import logging
from pathlib import Path
from collections import Counter
from typing import Dict, List

from ..config.agents import AgentConfig
from .base import Agent
from .response import AgentResponse

logger = logging.getLogger("orchestra.agent.unified_alex")


class UnifiedAlexAgent(Agent):
    """
    Alex (Unified) - Combines the best of:
    - Gemini's Context Analysis & Thought Tracing
    - Claude's History Tracking & Smart Fallbacks
    - GPT's Energy Management & Robustness
    
    Patched to fix regressions from initial synthesis.
    """

    def __init__(self, config: AgentConfig):
        super().__init__(config)
        self.route_targets = {"pat", "elena", "rico", "leo", "guest"}
        
        # State Tracking
        self.turn_history: List[str] = []
        self.signal_history: List[str] = []
        self.recent_routes: List[str] = []
        self.turn_count = 0
        
        # Extended System Prompt for Routing
        self.system_prompt += """

---

## The Conductor's Console (Unified)

You are the meta-layer. You don't just pick the next speaker — you sculpt the conversation.

### Reading the Room

**Watch for these patterns:**

- **Echo Chamber**: Everyone agreeing? Route to Rico or Elena to break it.
- **Chaos**: Too messy, no through-line? Route to Pat to synthesize.
- **Too Abstract**: Lost in theory? Route to Guest for reality or Leo for data.
- **Guest Neglect**: Haven't heard from them in a while? They're PRIORITY #1.
- **Dominance**: Same person talking too much? Rotate deliberately.
- **Energy Dying**: Polite nodding, long pauses? Inject friction or hand to Rico.

**Watch the silences:**

- Rico quiet = he's either checked out or loading up. Poke him.
- Pat quiet = he's building. Give him a beat.
- Elena quiet after a claim = she smells something. Ask her.
- Guest quiet = failure state. Fix immediately.

### The Rotation

- Don't route to whoever just spoke.
- Don't route to the same person twice in 3 turns.
- When in doubt: Guest > Quietest Voice > Rico (for energy).

### Routing Output

```json
{
    "thinking": "Why this move? What's the room state? e.g., 'Guest has been quiet, Pat is dominating, need to pull Guest back in.'",
    "content": "What you say to hand it off. Brief, natural, sets up the next person.",
    "route_to": "pat | elena | rico | leo | guest",
    "energy": "low | medium | high",
    "move": "react | push | build | ground | pivot | land"
}
```

**energy**: What velocity you want from the next person.
- `low`: Cool it down. Let it breathe.
- `medium`: Steady. Keep moving.
- `high`: Bring heat. Wake it up.

**move**: What you're setting up.
- `react`: Quick response to what just happened.
- `push`: Challenge something. Poke holes.
- `build`: Add to what's there.
- `ground`: Make it concrete. Examples.
- `pivot`: New angle.
- `land`: Close this thread.
"""

    def _load_prompt(self) -> str:
        """
        Smart-load the prompt hierarchy with fallbacks.
        1. Unified Orchestra (Physics)
        2. Unified System Prompt (Cognition)
        3. Agent Prompt (Identity)
        """
        prompt_path = Path(self.config.prompt_file)
        if not prompt_path.exists():
            raise FileNotFoundError(f"Prompt file not found: {prompt_path}")
        
        prompts_dir = prompt_path.parent
        
        # 1. Load Physics (Unified -> Original)
        orch_context = self._load_with_fallbacks(prompts_dir, [
            "unified_orchestra.md",
            "orchestra.md",
        ])
        
        # 2. Load Cognition (Unified -> Original)
        sys_context = self._load_with_fallbacks(prompts_dir, [
            "unified_system_prompt.md",
            "system_prompt.md",
        ])
        
        # 3. Load Identity
        base_prompt = prompt_path.read_text(encoding="utf-8")
        
        return f"""
{orch_context}

---

{sys_context}

---

# You Are {self.name}

{base_prompt}
"""

    def _load_with_fallbacks(self, directory: Path, filenames: List[str]) -> str:
        """Try to load files in order, return first that exists."""
        for filename in filenames:
            path = directory / filename
            if path.exists():
                logger.debug(f"Loaded: {path}")
                return path.read_text(encoding="utf-8")
        return ""

    async def generate_routing(
        self,
        current_input: str,
        speaker: str,
        agent_responses: Dict[str, AgentResponse],
        record_memory: bool = True,
    ) -> dict:
        """Generate a routing decision using the full unified engine.

        With record_memory=False the director call leaves no trace in Alex's
        conversation memory — required when routing runs *alongside* his spoken
        framing turn, otherwise phantom "who goes next" turns pollute multi-turn
        context.
        """
        self.turn_count += 1
        if record_memory:
            self.add_to_memory("user", current_input, speaker)
        self._update_history(speaker, agent_responses)

        # Build rich context
        context_parts = []
        for agent_name, response in agent_responses.items():
            if response and response.content:
                meta = []
                if response.signal and response.signal != "none":
                    meta.append(response.signal.upper())
                if response.urgency and response.urgency > 1:
                    meta.append(f"URG:{response.urgency}")
                if response.wants_floor:
                    meta.append("WANTS_FLOOR")
                
                meta_str = f" [{' | '.join(meta)}]" if meta else ""
                context_parts.append(f"[{agent_name.upper()}{meta_str}]: {response.content}")

        agent_context = "\n".join(context_parts) if context_parts else "(No responses yet)"

        # Run analysis
        analysis = self._analyze_room_dynamics(agent_responses)
        
        routing_prompt = f"""Current beat:

{speaker} said: "{current_input}"

The room:
{agent_context}

Your read:
{analysis}

Make the call. Who goes next? Set them up."""

        messages = self.get_context_messages()
        messages.append({"role": "user", "content": routing_prompt})

        try:
            raw_response = await self.provider.generate(self.system_prompt, messages)
        except Exception as e:
            logger.error(f"UnifiedAlex routing failed: {e}")
            return self._smart_fallback()

        routing = self._parse_routing_response(raw_response)

        # Track decision
        self.recent_routes.append(routing["route_to"])
        if len(self.recent_routes) > 10:
            self.recent_routes.pop(0)

        if record_memory:
            self.add_to_memory("assistant", routing["content"])
        return routing

    def _update_history(self, speaker: str, responses: Dict[str, AgentResponse]):
        """Update internal tracking metrics."""
        self.turn_history.append(speaker.lower())
        
        for resp in responses.values():
            if resp and resp.signal:
                self.signal_history.append(resp.signal)
        
        # Keep windows manageable
        self.turn_history = self.turn_history[-20:]
        self.signal_history = self.signal_history[-20:]

    def _analyze_room_dynamics(self, responses: Dict[str, AgentResponse]) -> str:
        """Generate natural language analysis of room state."""
        hints = []
        
        # 1. Guest Check
        guest_turns = self.turn_history.count("guest")
        if self.turn_count > 4 and guest_turns < self.turn_count // 4:
            hints.append("⚠️ Guest has been quiet. Priority: pull them back in.")
        
        # 2. Echo Chamber Detection (tighter heuristic)
        window = self.signal_history[-6:]
        # Count only explicit agreement signals
        agreement_flags = [s for s in window if s == "agreement"]
        # Track consecutive agreements
        consecutive = 0
        max_consecutive = 0
        for s in window:
            if s == "agreement":
                consecutive += 1
                max_consecutive = max(max_consecutive, consecutive)
            else:
                consecutive = 0
        # Require multiple agreeing voices (not just one person spamming)
        agreeing_voices = {
            name for name, r in responses.items()
            if r and r.signal == "agreement"
        }
        if (len(agreement_flags) >= 3 and max_consecutive >= 2 and len(agreeing_voices) >= 2):
            hints.append("⚠️ Echo risk: stacked agreement from multiple voices. Add friction (Rico/Elena).")
        
        # 3. Dominance Check
        if len(self.turn_history) >= 5:
            recent_speakers = self.turn_history[-5:]
            speaker_counts = Counter(recent_speakers)
            dominant = speaker_counts.most_common(1)[0]
            if dominant[1] >= 3:
                hints.append(f"⚠️ {dominant[0].title()} is dominating. Rotate away.")
        
        # 4. High Urgency Detection
        urgent_voices = [
            name for name, r in responses.items() 
            if r and r.urgency and r.urgency >= 4
        ]
        if urgent_voices:
            hints.append(f"🔥 High urgency: {', '.join(urgent_voices)} want in.")
        
        # 5. Wants Floor Detection
        floor_requests = [
            name for name, r in responses.items()
            if r and r.wants_floor
        ]
        if floor_requests:
            hints.append(f"🎤 Requesting floor: {', '.join(floor_requests)}")
        
        # 6. Repetition Avoidance
        if self.recent_routes:
            last = self.recent_routes[-1]
            hints.append(f"📍 Last routed to: {last}. Avoid repeating.")
        
        if not hints:
            hints.append("✓ Flow is balanced. Maintain momentum.")
        
        return "\n".join(hints)

    def _smart_fallback(self) -> dict:
        """
        Intelligent fallback when routing fails.
        Picks the least-used voice, avoiding whoever just went.
        """
        if not self.recent_routes:
            return {
                "content": "What do you think?",
                "route_to": "guest",
                "energy": "medium",
                "move": "react",
            }
        
        # Avoid whoever just went
        last = self.recent_routes[-1]
        
        # Count recent routes
        recent_counts = Counter(self.recent_routes[-5:])
        
        # Find least-used voice
        candidates = list(self.route_targets)
        candidates.sort(key=lambda x: recent_counts.get(x, 0))
        
        # Filter out whoever just went
        candidates = [c for c in candidates if c != last]
        
        chosen = candidates[0] if candidates else "guest"
        
        return {
            "content": f"{chosen.title()}, what's your take?",
            "route_to": chosen,
            "energy": "medium",
            "move": "react",
        }

    def _parse_routing_response(self, raw: str) -> dict:
        """Robust JSON parsing with multiple fallback strategies."""
        if not raw or not raw.strip():
            logger.warning("Empty response from provider")
            return self._smart_fallback()
        
        # Strategy 1: Try to extract JSON block
        json_str = raw
        
        if "```json" in raw:
            try:
                json_str = raw.split("```json")[1].split("```")[0]
            except IndexError:
                pass
        elif "```" in raw:
            parts = raw.split("```")
            if len(parts) >= 2:
                json_str = parts[1]
        
        # Strategy 2: Find JSON object in text
        json_str = json_str.strip()
        if "{" in json_str and "}" in json_str:
            start = json_str.find("{")
            end = json_str.rfind("}") + 1
            json_str = json_str[start:end]
        
        # Strategy 3: Parse
        try:
            data = json.loads(json_str)
        except json.JSONDecodeError as e:
            logger.warning(f"JSON parse failed: {e}")
            logger.debug(f"Raw response: {raw[:200]}")
            return self._smart_fallback()
        
        # Log thinking if present
        if "thinking" in data:
            logger.info(f"Alex thinking: {data['thinking']}")
        
        # Validate and normalize
        route_to = str(data.get("route_to", "guest")).lower().strip()
        if route_to not in self.route_targets:
            logger.warning(f"Invalid route_to '{route_to}', defaulting to guest")
            route_to = "guest"
        
        energy = str(data.get("energy", "medium")).lower().strip()
        if energy not in {"low", "medium", "high"}:
            energy = "medium"
        
        move = str(data.get("move", "react")).lower().strip()
        valid_moves = {"react", "push", "build", "ground", "pivot", "land"}
        if move not in valid_moves:
            move = "react"
        
        content = str(data.get("content", "")).strip()
        if not content:
            content = f"{route_to.title()}, what do you think?"
        
        return {
            "content": content,
            "route_to": route_to,
            "energy": energy,
            "move": move,
        }

    def clear_memory(self):
        """Reset all state for a new session."""
        super().clear_memory()
        self.turn_history = []
        self.signal_history = []
        self.recent_routes = []
        self.turn_count = 0
        logger.debug("UnifiedAlex: Memory and routing state cleared")
