"""
ScenarioEngine: runs any Scenario against a cast of agents.

Replaces the hardcoded arrival/exploration/heat/landing methods of the old
Orchestrator. Emits the same internal event dicts agents produce (thinking /
content_chunk / metadata / done / error), plus {"type": "phase"} transitions and a
terminal {"type": "all_done"}.
"""

import asyncio
import logging
from datetime import datetime
from typing import AsyncIterator, Callable, Optional

from ..agents import Agent, AgentResponse
from .routing import get_routing_policy
from .scenario import Scenario, Step
from .state import ConversationState, Phase

logger = logging.getLogger("orchestra.engine")

_PHASES = {p.value: p for p in Phase}


class ScenarioEngine:
    # Consecutive provider failures before a speaker is retired from the show
    FAILURE_THRESHOLD = 2

    def __init__(
        self,
        scenario: Scenario,
        agents: dict[str, Agent],
        log_callback: Optional[Callable[[str], None]] = None,
    ):
        self.scenario = scenario
        self.agents = agents
        self.state = ConversationState()
        self.conversation_log: list[dict] = []
        self.log_callback = log_callback
        self.routing = get_routing_policy(scenario.routing)
        self.inactive: set[str] = set()          # retired speakers (dead providers)
        self._failures: dict[str, int] = {}

    def _available(self, name: str) -> bool:
        return name in self.agents and name not in self.inactive

    def _record_result(self, name: str, ok: bool) -> bool:
        """Track consecutive failures; returns True when the speaker is retired."""
        if ok:
            self._failures[name] = 0
            return False
        self._failures[name] = self._failures.get(name, 0) + 1
        if self._failures[name] >= self.FAILURE_THRESHOLD and name not in self.inactive:
            self.inactive.add(name)
            logger.warning(
                f"[{self.scenario.name}] retiring '{name}' after "
                f"{self._failures[name]} consecutive provider failures"
            )
            return True
        return False

    def _removal_event(self, name: str) -> dict:
        agent = self.agents[name]
        return {
            "type": "agent_removed",
            "agent_name": agent.name,
            "agent_role": agent.role,
            "reason": "provider connection lost",
        }

    # ------------------------------------------------------------------ public

    async def run(self, user_input: str, speaker: str = "guest") -> list[AgentResponse]:
        """Non-streaming: consume the stream, return completed responses."""
        responses: list[AgentResponse] = []
        async for event in self.run_stream(user_input, speaker=speaker):
            if event.get("type") == "done":
                responses.append(AgentResponse(
                    agent_name=event["agent_name"],
                    agent_role=event.get("agent_role", ""),
                    content=event.get("full_content", ""),
                    signal=event.get("signal", "none"),
                    wants_floor=event.get("wants_floor", False),
                    urgency=event.get("urgency", 1),
                    thinking=event.get("thinking", ""),
                ))
        return responses

    def single_speaker(self) -> str:
        target = self.scenario.moderator
        return target if target in self.agents else next(iter(self.agents))

    async def run_single_stream(self, user_input: str, speaker: str = "guest",
                                prepared: str | None = None) -> AsyncIterator[dict]:
        who = (speaker or "guest").strip() or "guest"
        self._log_message(who, user_input)
        self.state.voices_heard = [who]
        self.state.current_topic = user_input[:100]
        target = self.single_speaker()
        for name, agent in self.agents.items():
            if name != target or prepared:
                agent.add_to_memory("user", user_input, who)
        if prepared:
            agent = self.agents[target]
            agent.add_to_memory("assistant", prepared)
            origin = {"agent_name": agent.name, "agent_role": agent.role}
            yield {"type": "thinking", "data": "", **origin}
            yield {"type": "content_chunk", "data": prepared, **origin}
            yield {"type": "done", "full_content": prepared, **origin}
            self._finish_turn(target, prepared)
        else:
            async for event in self._speak_stream(target, user_input, who):
                yield event
        yield {"type": "all_done"}

    async def run_stream(self, user_input: str, speaker: str = "guest") -> AsyncIterator[dict]:
        logger.info(f"[{self.scenario.name}] processing: {user_input[:50]}...")
        who = (speaker or "guest").strip() or "guest"
        self._log_message(who, user_input)
        self.state.voices_heard = [who]
        self.state.current_topic = user_input[:100]

        for agent in self.agents.values():
            agent.add_to_memory("user", user_input, who)

        background_tasks: dict[int, asyncio.Task] = {}
        bg_steps = {i: s for i, s in enumerate(self.scenario.steps) if s.background}

        def start_pending_background(current_idx: int):
            """Start a background step's task when the step before it begins.

            This keeps the old orchestrator's timing: the background agent's
            memory includes every turn broadcast before its task starts (e.g.
            Leo sees Alex's framing and the opener before searching).
            """
            for j, s in bg_steps.items():
                if j in background_tasks or not self._available(s.speaker):
                    continue
                if j == 0 or j - 1 == current_idx or j == current_idx:
                    prompt = s.prompt.format(
                        user_input=user_input, previous_content="",
                        previous_speaker="Guest",
                    )
                    background_tasks[j] = asyncio.create_task(
                        self._background_response(s.speaker, prompt, s.context_override)
                    )

        self._last_responses: dict[str, AgentResponse] = {}

        try:
            prev_content = user_input
            prev_speaker = "Guest"

            for idx, step in enumerate(self.scenario.steps):
                start_pending_background(idx)
                self._set_phase(step.phase)
                yield {"type": "phase", "phase": step.phase}

                if step.background:
                    async for event in self._join_background(background_tasks.get(idx), step):
                        yield event
                    continue

                prompt = step.prompt.format(
                    user_input=user_input,
                    previous_content=prev_content,
                    previous_speaker=prev_speaker,
                )
                said_by = self._resolve_said_by(step, prev_speaker)
                speakers = await self._resolve_speakers(step, user_input, prev_content)

                if step.parallel and len(speakers) > 1:
                    last_done = None
                    async for event in self._speak_parallel(speakers, prompt, said_by):
                        yield event
                        if event.get("type") == "done":
                            last_done = event
                    if last_done:
                        prev_content = last_done.get("full_content", prev_content)
                        prev_speaker = last_done.get("agent_name", prev_speaker).capitalize()
                else:
                    for name in speakers:
                        content = ""
                        async for event in self._speak_stream(
                            name, prompt, said_by, step.context_override
                        ):
                            yield event
                            if event.get("type") == "done":
                                content = event.get("full_content", "")
                        if content:   # a failed turn shouldn't blank the context
                            prev_content, prev_speaker = content, name.capitalize()

            self.state.phase = Phase.IDLE
            self.state.exchanges_in_heat = 0
            yield {"type": "all_done"}
            logger.info(f"[{self.scenario.name}] run complete")
        finally:
            # Client disconnected mid-run (or error): stop paying for orphaned
            # background work.
            for task in background_tasks.values():
                if not task.done():
                    task.cancel()

    def clear(self):
        for agent in self.agents.values():
            agent.clear_memory()
        self.state = ConversationState()
        self.conversation_log = []

    # ----------------------------------------------------------------- speakers

    async def _resolve_speakers(self, step: Step, user_input: str, prev_content: str) -> list[str]:
        directive = step.speaker
        cast = self.scenario.cast
        moderator = self.scenario.moderator

        if directive == "@routed":
            candidates = [
                n for n in (step.candidates or cast)
                if n != moderator and self._available(n)
            ]
            if not candidates:
                logger.warning(
                    f"[{self.scenario.name}] @routed step has no available candidates; skipping"
                )
                return []
            mod_agent = self.agents.get(moderator) if moderator else None
            chosen = await self.routing.choose(
                user_input, prev_content, candidates,
                moderator=mod_agent, responses=self._last_responses,
            )
            self.state.opener = chosen
            logger.debug(f"Opener: {chosen}")
            return [chosen]

        if directive == "@others":
            excluded = set(step.exclude) | {moderator, self.state.opener}
            others = [n for n in cast if n not in excluded and self._available(n)]
            return others[: step.max_speakers]

        if directive == "@closer":
            priority = step.closer_priority or cast
            for name in priority:
                if name != self.state.opener and self._available(name):
                    return [name]
            fallback = [n for n in priority if self._available(n)]
            return fallback[:1]

        if not self._available(directive):
            logger.warning(
                f"[{self.scenario.name}] step speaker '{directive}' is not in the "
                f"cast ({sorted(self.agents)}); skipping step"
            )
            return []
        return [directive]

    def _resolve_said_by(self, step: Step, prev_speaker: str) -> str:
        if step.said_by == "guest":
            return "Guest"
        if step.said_by == "moderator":
            return (self.scenario.moderator or "guest").capitalize()
        if step.said_by == "previous":
            return prev_speaker
        return step.said_by.capitalize()

    # ----------------------------------------------------------------- speaking

    async def _speak_stream(self, name, prompt, said_by, context_override=None):
        agent = self.agents[name]
        content = ""
        got_done = False
        async for event in agent.generate_response_stream(
            prompt, speaker=said_by, context_override=context_override
        ):
            yield event
            if event.get("type") == "done":
                got_done = True
                content = event.get("full_content", "")
        if got_done:
            self._record_result(name, ok=True)
            self._finish_turn(name, content)
        elif self._record_result(name, ok=False):
            yield self._removal_event(name)

    async def _speak_parallel(self, speakers: list[str], prompt: str, said_by: str):
        """Interleaved parallel streaming (the 'live room' heat phase)."""
        queue: asyncio.Queue = asyncio.Queue()
        active = set(speakers)

        async def pump(agent_name: str):
            try:
                async for event in self.agents[agent_name].generate_response_stream(
                    prompt, speaker=said_by
                ):
                    await queue.put((agent_name, event))
            except Exception as e:
                logger.error(f"{agent_name} streaming error: {e}")
                await queue.put((agent_name, {
                    "type": "error", "agent_name": agent_name, "data": str(e),
                }))

        tasks = [asyncio.create_task(pump(n)) for n in speakers]

        try:
            while active:
                try:
                    agent_name, event = await asyncio.wait_for(queue.get(), timeout=30.0)
                except asyncio.TimeoutError:
                    logger.warning("Parallel phase timeout - some agents may not have responded")
                    break
                yield event
                if event.get("type") == "done":
                    self._record_result(agent_name, ok=True)
                    self._finish_turn(agent_name, event.get("full_content", ""))
                    self.state.exchanges_in_heat += 1
                    active.discard(agent_name)
                elif event.get("type") == "error":
                    active.discard(agent_name)
                    if self._record_result(agent_name, ok=False):
                        yield self._removal_event(agent_name)
        finally:
            # Covers timeout break AND early generator close: never gather on a
            # stalled pump without cancelling it first (that hangs forever), and
            # never leave pumps streaming after the client is gone.
            for task in tasks:
                if not task.done():
                    task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)

    # --------------------------------------------------------------- background

    async def _background_response(self, name, prompt, context_override):
        try:
            return await self.agents[name].generate_response(
                prompt, speaker="SYSTEM", context_override=context_override
            )
        except Exception:
            return None

    async def _join_background(self, task: Optional[asyncio.Task], step: Step):
        if task is None:
            return
        try:
            response = await asyncio.wait_for(task, timeout=step.timeout)
        except asyncio.TimeoutError:
            logger.debug(f"Background {step.speaker} timed out.")
            return
        except Exception as e:
            logger.error(f"Background {step.speaker}: {e}")
            return
        if not response or not response.content:
            return

        name = step.speaker
        # Always lead with a thinking event (possibly empty): clients create the
        # agent's message row on it — content before it would be dropped.
        yield {"type": "thinking", "data": response.thinking or "",
               "agent_name": response.agent_name, "agent_role": response.agent_role}
        yield {"type": "content_chunk", "data": response.content,
               "agent_name": response.agent_name}
        yield {"type": "metadata", "agent_name": response.agent_name,
               "agent_role": response.agent_role,
               "signal": response.signal or "none",
               "urgency": response.urgency, "wants_floor": response.wants_floor}
        yield {"type": "done", "agent_name": response.agent_name,
               "agent_role": response.agent_role, "full_content": response.content,
               "thinking": response.thinking or "", "signal": response.signal or "none",
               "urgency": response.urgency, "wants_floor": response.wants_floor}
        self._finish_turn(name, response.content)

    # ------------------------------------------------------------------ helpers

    def _finish_turn(self, name: str, content: str):
        self._log_message(name, content)
        self._broadcast(name, content)
        self.state.voices_heard.append(name)

    def _broadcast(self, speaker: str, content: str):
        for name, agent in self.agents.items():
            if name != speaker:
                agent.add_to_memory("user", f"[{speaker.upper()}]: {content}",
                                    speaker.capitalize())

    def _set_phase(self, phase_name: str):
        phase = _PHASES.get(phase_name)
        if phase and self.state.phase != phase:
            self.state.phase = phase
            self.state.phase_start_time = datetime.now()

    def _log_message(self, speaker: str, content: str):
        self.conversation_log.append({
            "timestamp": datetime.now().isoformat(),
            "speaker": speaker,
            "content": content,
            "phase": self.state.phase.value,
        })
        if self.log_callback:
            self.log_callback(f"{speaker}: {content[:60]}")
