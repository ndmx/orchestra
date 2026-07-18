"""Season memory: model, persistence, summarizer, injection, session round-trip."""

import asyncio
import json

from orchestra_core.memory import MemoryStore, RoomMemory, summarize_episode
from orchestra_core.memory.summarize import _extract_json


# --- model ---

def test_apply_update_and_brief():
    m = RoomMemory("home")
    m.apply_update({
        "guest_facts_add": ["Lives in Philly", "Building Orchestra", "Lives in Philly"],
        "episode": {"topic": "remote work", "summary": "debated", "landing": "hybrid wins"},
        "persona_notes": {"elena": {"notes": "guest likes data",
                                    "stances_add": ["skeptical of RTO"]}},
    }, "2026-07-18")
    assert m.guest_facts == ["Lives in Philly", "Building Orchestra"]  # deduped
    assert len(m.episodes) == 1
    brief = m.brief_for("elena")
    assert "Philly" in brief and "remote work" in brief and "skeptical of RTO" in brief
    assert m.brief_for("rico") != ""       # gets guest facts + episodes even w/o notes
    # a persona with no shared history at all on an empty room gets nothing
    assert RoomMemory("x").brief_for("elena") == ""


def test_growth_is_bounded():
    m = RoomMemory("home")
    for i in range(60):
        m.apply_update({"guest_facts_add": [f"fact {i}"],
                        "episode": {"topic": f"t{i}", "summary": "s"}}, "t")
    assert len(m.guest_facts) <= 40
    assert len(m.episodes) <= 30


def test_recap():
    m = RoomMemory("home")
    assert m.recap() is None
    m.apply_update({"episode": {"topic": "AI regulation", "summary": "s"}}, "t")
    assert "AI regulation" in m.recap()


# --- store ---

def test_store_roundtrip_and_clear(tmp_path):
    store = MemoryStore(memory_dir=tmp_path)
    m = store.load("home")
    m.apply_update({"guest_facts_add": ["remembers me"]}, "t")
    store.save(m)
    assert store.load("home").guest_facts == ["remembers me"]
    assert store.clear("home") is True
    assert store.load("home").is_empty()


def test_store_survives_corrupt_file(tmp_path):
    store = MemoryStore(memory_dir=tmp_path)
    (tmp_path / "home.json").write_text("{ not json")
    assert store.load("home").is_empty()   # no crash


# --- summarizer ---

def test_extract_json_variants():
    assert _extract_json('{"a": 1}') == {"a": 1}
    assert _extract_json('```json\n{"a": 2}\n```') == {"a": 2}
    assert _extract_json('noise {"a": 3} trailing') == {"a": 3}
    assert _extract_json("not json at all") == {}


def test_summarize_episode_calls_provider():
    async def fake_generate(system, messages):
        assert "memory keeper" in system.lower()
        return json.dumps({"guest_facts_add": ["likes hybrid work"],
                           "episode": {"topic": "remote work", "landing": "hybrid"}})
    log = [{"speaker": "guest", "content": "should we go remote?"},
           {"speaker": "elena", "content": "the data is thin"}]
    update = asyncio.run(summarize_episode(fake_generate, log, RoomMemory("home"), "t"))
    assert update["guest_facts_add"] == ["likes hybrid work"]


def test_summarize_swallows_provider_error():
    async def boom(system, messages):
        raise ConnectionError("provider down")
    log = [{"speaker": "guest", "content": "x"}, {"speaker": "pat", "content": "y"}]
    assert asyncio.run(summarize_episode(boom, log, RoomMemory("home"), "t")) == {}


def test_summarize_empty_transcript_noops():
    async def g(s, m): return "{}"
    assert asyncio.run(summarize_episode(g, [], RoomMemory("home"), "t")) == {}


# --- session round-trip: remember across sessions ---

def test_memory_injected_and_updated_across_sessions(stubbed_cast, tmp_path):
    from orchestra_core.session import SessionStore
    store = SessionStore(chats_dir=tmp_path / "chats",
                         memory_store=MemoryStore(memory_dir=tmp_path / "mem"))

    # Seed memory as if a prior show happened
    store.memory_store.save(RoomMemory("home", guest_facts=["Guest is building Orchestra"]))

    s1 = store.create()
    # the injected brief reaches the persona's system prompt
    assert "building Orchestra" in s1.orchestrator.agents["elena"].system_prompt
    assert "What You Remember" in s1.orchestrator.agents["alex"].system_prompt

    # run a show, then update memory (StubProvider returns a scripted envelope,
    # which summarize parses as JSON -> a memory update)
    asyncio.run(s1.orchestrator.process_user_input("remote work?"))
    updated = asyncio.run(s1.update_memory())
    assert updated is True

    # a fresh session sees the new memory
    s2 = store.create()
    assert not s2.memory.is_empty()


def test_memory_disabled_when_no_store(stubbed_cast, tmp_path):
    from orchestra_core.session import SessionStore
    store = SessionStore(chats_dir=tmp_path)   # no memory_store
    s = store.create()
    _ = s.orchestrator
    assert asyncio.run(s.update_memory()) is False
    assert "What You Remember" not in s.orchestrator.agents["elena"].system_prompt
