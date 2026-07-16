"""Phase 3 tests: scenario engine, LLM routing, honest streaming."""

import asyncio
import json

import pytest

from orchestra_core.agents.streaming import EnvelopeStreamParser
from orchestra_core.orchestration import Orchestrator, load_scenario
from conftest import StubProvider


# --- scenarios ---

def test_chat_1on1_is_a_scenario_not_a_codebase(stubbed_cast):
    orchestrator = Orchestrator(scenario="chat_1on1")
    responses = asyncio.run(orchestrator.process_user_input("Hi Elena"))
    assert [r.agent_name.lower() for r in responses] == ["elena"]
    assert orchestrator.get_session_data()["scenario"] == "chat_1on1"


def test_unknown_scenario_lists_available():
    with pytest.raises(ValueError, match="podcast_panel"):
        load_scenario("not_a_show")


def test_unknown_cast_member_rejected(stubbed_cast):
    scenario = load_scenario("chat_1on1")
    scenario.cast = ["nobody"]
    with pytest.raises(ValueError, match="unknown agent"):
        Orchestrator(scenario=scenario)


# --- routing ---

def test_llm_routing_decision_is_respected(stubbed_cast, monkeypatch):
    """When Alex's director says route_to=rico, Rico opens — no keyword override."""
    monkeypatch.setitem(StubProvider.ROUTING, "route_to", "rico")
    orchestrator = Orchestrator()
    responses = asyncio.run(orchestrator.process_user_input("What about remote work?"))
    assert responses[1].agent_name.lower() == "rico"
    assert "alex:routing" in StubProvider.calls


def test_llm_routing_falls_back_on_invalid_target(stubbed_cast, monkeypatch):
    """route_to=guest is not a panel candidate -> keyword fallback (elena, via 'data')."""
    monkeypatch.setitem(StubProvider.ROUTING, "route_to", "guest")
    orchestrator = Orchestrator()
    responses = asyncio.run(orchestrator.process_user_input("Any topic"))
    assert responses[1].agent_name.lower() == "elena"


# --- honest streaming ---

def test_parser_streams_content_incrementally():
    envelope = json.dumps({"thinking": "let me think", "content": "Hello there, world",
                           "signal": "none"})
    parser = EnvelopeStreamParser()
    events = []
    for i in range(0, len(envelope), 7):   # feed in 7-char chunks
        events.extend(parser.feed(envelope[i:i + 7]))

    kinds = [k for k, _ in events]
    assert kinds[0] == "thinking"
    assert kinds.count("thinking") == 1
    deltas = [t for k, t in events if k == "content"]
    assert len(deltas) > 1                 # streamed, not one blob
    assert "".join(deltas) == "Hello there, world"


def test_parser_handles_escapes_split_across_chunks():
    envelope = '{"content": "line1\\nquote: \\"hi\\" done"}'
    parser = EnvelopeStreamParser()
    out = ""
    for i in range(0, len(envelope), 3):
        for kind, text in parser.feed(envelope[i:i + 3]):
            if kind == "content":
                out += text
    assert out == 'line1\nquote: "hi" done'


def test_agent_stream_has_no_replay_delay(stubbed_cast):
    """Content deltas must arrive while the provider is still streaming."""
    from orchestra_core import get_agent_configs
    from orchestra_core.agents import Agent

    class ChunkedStub(StubProvider):
        async def generate_stream(self, system_prompt, messages, temperature=None):
            envelope = await self.generate(system_prompt, messages)
            third = max(1, len(envelope) // 3)
            for i in range(0, len(envelope), third):
                yield envelope[i:i + third]

    import orchestra_core.agents.base as agent_base
    agent_base.get_provider = lambda config: ChunkedStub(config)

    agent = Agent(get_agent_configs()["rico"])

    async def collect():
        return [e async for e in agent.generate_response_stream("go")]

    events = asyncio.run(collect())
    types = [e["type"] for e in events]
    assert types[0] == "thinking"
    assert "content_chunk" in types
    # metadata now trails content (parsed from the full buffer at stream end)
    assert types.index("metadata") > types.index("content_chunk")
    assert types[-1] == "done"
    done = events[-1]
    assert done["full_content"] == "You're all missing the human angle entirely."
    assert done["signal"] == "spike"
