"""Memory notes and per-seat model overrides."""

import asyncio

from orchestra_core.memory import MemoryStore, RoomMemory
from orchestra_core.session import SessionStore


def test_room_note_lists_facts_and_episodes(tmp_path):
    memory = RoomMemory(room_id="home", guest_facts=["Lives in Philadelphia"],
                        episodes=[{"topic": "phones", "summary": "They split.", "landing": "Still open."}])
    note = memory.to_markdown()
    assert "# Orchestra — home" in note
    assert "Philadelphia" in note
    assert "### phones" in note
    assert "Still open." in note

    store = MemoryStore(memory_dir=tmp_path / "mem")
    store.save(memory)
    assert (tmp_path / "mem" / "home.md").read_text() == note

    vault = tmp_path / "vault"
    store.relocate(vault)
    assert (vault / "home.md").exists()
    assert (vault / "home.json").exists()
    assert store.load("home").guest_facts == ["Lives in Philadelphia"]


def test_model_override_reaches_the_provider(stubbed_cast, tmp_path):
    store = SessionStore(chats_dir=tmp_path)
    store.set_model_override("elena", model_name="claude-sonnet-4-5", max_tokens=400)
    session = store.create()
    elena = session.orchestrator.agents["elena"]
    assert elena.config.model.model_name == "claude-sonnet-4-5"
    assert elena.config.model.max_tokens == 400
    asyncio.run(session.orchestrator.process_user_input("Hi"))
    assert stubbed_cast.calls  # show still runs on the overridden seat
