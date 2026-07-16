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
        async def generate_stream(self, system_prompt, messages):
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


# --- cross-review regression tests (grok-4.5 + gpt-5.5 findings) ---

def test_routing_leaves_alex_memory_clean(stubbed_cast):
    """The director call must not write phantom turns into Alex's memory."""
    orchestrator = Orchestrator()
    asyncio.run(orchestrator.process_user_input("What about remote work?"))
    alex_memory = orchestrator.agents["alex"].conversation_memory
    assistant_turns = [m["content"] for m in alex_memory if m["role"] == "assistant"]
    assert all("take it" not in c for c in assistant_turns), assistant_turns
    assert "alex:routing" in StubProvider.calls  # routing DID run


def test_background_agent_sees_earlier_turns(stubbed_cast):
    """Leo's search must start after Alex frames (old orchestrator timing)."""
    orchestrator = Orchestrator()
    asyncio.run(orchestrator.process_user_input("Topic"))
    leo_messages = StubProvider.last_messages.get("leo", [])
    assert any("[ALEX]" in m["content"] for m in leo_messages), (
        "Leo's context lacks Alex's framing - background task started too early"
    )


def test_content_first_envelope_single_start(stubbed_cast):
    """content-before-thinking JSON must not produce two agent-start events."""
    from orchestra_core import get_agent_configs
    from orchestra_core.agents import Agent
    import orchestra_core.agents.base as agent_base

    envelope = '{"content": "Body first", "thinking": "late thought", "signal": "none"}'

    class ContentFirstStub(StubProvider):
        async def generate_stream(self, system_prompt, messages):
            for i in range(0, len(envelope), 9):
                yield envelope[i:i + 9]

    agent_base.get_provider = lambda config: ContentFirstStub(config)
    agent = Agent(get_agent_configs()["pat"])

    async def collect():
        return [e async for e in agent.generate_response_stream("go")]

    events = asyncio.run(collect())
    thinking_events = [e for e in events if e["type"] == "thinking"]
    assert len(thinking_events) == 1              # one start, no duplicate bubble
    deltas = "".join(e["data"] for e in events if e["type"] == "content_chunk")
    assert deltas == "Body first"
    assert events[-1]["thinking"] == "late thought"  # still delivered via done


def test_surrogate_pairs_decode_across_chunks():
    """\\uD83D\\uDE00 split across chunks must yield a real emoji, never a lone
    surrogate (lone surrogates crash WebSocket JSON encoding)."""
    envelope = '{"content": "hi \\ud83d\\ude00 there"}'
    parser = EnvelopeStreamParser()
    out = ""
    for i in range(0, len(envelope), 5):
        for kind, text in parser.feed(envelope[i:i + 5]):
            if kind == "content":
                out += text
    assert out == "hi \U0001F600 there"
    out.encode("utf-8")  # must not raise


def test_lone_high_surrogate_degrades_safely():
    envelope = '{"content": "bad \\ud83d end"}'
    parser = EnvelopeStreamParser()
    out = ""
    for kind, text in parser.feed(envelope):
        if kind == "content":
            out += text
    assert "�" in out and "\ud83d" not in out
    out.encode("utf-8")  # must not raise


# --- experiences: Blind Panel ---

def test_blind_panel_scenario_loads():
    scenario = load_scenario("blind_panel")
    assert scenario.blind is True
    assert scenario.cast == ["alex", "pat", "elena", "rico", "leo"]
    assert load_scenario("podcast_panel").blind is False


def test_cast_and_reveal_events():
    from orchestra_core.protocol import parse_event
    cast = parse_event({"type": "cast", "blind": True,
                        "agents": [{"agent_id": "elena", "name": "Elena"}]})
    assert cast.blind and cast.agents[0].provider is None
    assert "provider" not in cast.to_wire()["agents"][0]  # hidden means absent

    reveal = parse_event({"type": "reveal", "agents": [
        {"agent_id": "elena", "name": "Elena", "provider": "Anthropic",
         "model": "claude-opus-4-8"}]})
    assert reveal.agents[0].provider == "Anthropic"


# --- speaker selection, keyless exclusion, mid-show retirement ---

def test_cast_filter_limits_speakers(stubbed_cast):
    orchestrator = Orchestrator(cast_filter=["alex", "elena"])
    assert sorted(orchestrator.agents) == ["alex", "elena"]
    responses = asyncio.run(orchestrator.process_user_input("Topic"))
    speakers = {r.agent_name.lower() for r in responses}
    assert speakers == {"alex", "elena"}   # no pat/rico/leo turns, no errors


def test_keyless_agents_excluded_not_errored(stubbed_cast, monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY")   # Pat loses his key
    orchestrator = Orchestrator()
    assert "pat" not in orchestrator.agents
    assert orchestrator.excluded_cast == ["pat"]
    responses = asyncio.run(orchestrator.process_user_input("Topic"))
    assert all(r.agent_name.lower() != "pat" for r in responses)
    assert len(responses) > 0              # the show went on


def test_all_keyless_cast_raises(stubbed_cast, monkeypatch):
    for k in ["XAI_API_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY", "GOOGLE_API_KEY"]:
        monkeypatch.delenv(k)
    with pytest.raises(ValueError, match="No usable speakers"):
        Orchestrator()


def test_speaker_retired_after_consecutive_failures(stubbed_cast):
    import orchestra_core.agents.base as agent_base

    class FlakyStub(StubProvider):
        async def generate_stream(self, system_prompt, messages):
            if self._persona(system_prompt) == "pat":
                raise ConnectionError("provider unreachable")
            yield await self.generate(system_prompt, messages)

    agent_base.get_provider = lambda config: FlakyStub(config)
    orchestrator = Orchestrator()
    engine = orchestrator.engine

    async def run_and_collect(text):
        return [e async for e in engine.run_stream(text)]

    events1 = asyncio.run(run_and_collect("Topic one"))
    events2 = asyncio.run(run_and_collect("Topic two"))
    removed = [e for e in events1 + events2 if e.get("type") == "agent_removed"]
    assert len(removed) == 1 and removed[0]["agent_name"] == "Pat"
    assert "pat" in engine.inactive

    # After retirement Pat gets no more turns and the show still completes
    events3 = asyncio.run(run_and_collect("Topic three"))
    speakers3 = {e["agent_name"].lower() for e in events3 if e.get("type") == "done"}
    assert "pat" not in speakers3 and len(speakers3) >= 3
    assert any(e.get("type") == "all_done" for e in events3)


def test_provider_override_swaps_backend(stubbed_cast, tmp_path):
    from orchestra_core.session import SessionStore
    store = SessionStore(chats_dir=tmp_path)
    store.set_provider_override("pat", "http://localhost:11434/v1", "llama3.3", "")
    session = store.create()
    cfg = session.orchestrator.agents["pat"].config.model
    assert cfg.provider == "openai_compatible"
    assert cfg.base_url == "http://localhost:11434/v1"
    assert cfg.model_name == "llama3.3"
    # other personas untouched
    assert session.orchestrator.agents["elena"].config.model.provider == "anthropic"
    store.clear_provider_override("pat")
    fresh = store.create()
    assert fresh.orchestrator.agents["pat"].config.model.provider == "openai"


# --- persona customization ---

def test_persona_rename_flows_into_voice(stubbed_cast, tmp_path):
    from orchestra_core.session import SessionStore
    store = SessionStore(chats_dir=tmp_path)
    store.set_persona("elena", display_name="Nova")
    session = store.create()
    elena = session.orchestrator.agents["elena"]
    assert elena.name == "Nova"
    assert "# You Are Nova" in elena.system_prompt
    # persona card self-reference rewritten; agent_id stays stable
    assert "You Are Elena" not in elena.system_prompt
    responses = asyncio.run(session.orchestrator.process_user_input("Hi"))
    assert any(r.agent_name == "Nova" for r in responses)


def test_persona_reset_restores_default(stubbed_cast, tmp_path):
    from orchestra_core.session import SessionStore
    store = SessionStore(chats_dir=tmp_path)
    store.set_persona("elena", display_name="Nova")
    store.clear_persona("elena")
    session = store.create()
    assert session.orchestrator.agents["elena"].name == "Elena"
