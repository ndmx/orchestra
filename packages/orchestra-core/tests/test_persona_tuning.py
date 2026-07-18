"""Persona self-tuning: modes, overlay injection, proposals, and the store flow."""

import asyncio
import json

from orchestra_core.memory import MemoryStore, RoomMemory
from orchestra_core.memory.summarize import propose_persona_tuning


# --- model: modes + overlay injection ---

def test_default_mode_injects_nothing():
    m = RoomMemory("home")
    assert m.persona_mode("elena") == "default"
    assert m.persona_overlay_for("elena") == ""


def test_user_overlay_injects_and_persists_mode():
    m = RoomMemory("home")
    m.set_user_overlay("elena", "I now open with the data before the story.")
    assert m.persona_mode("elena") == "user"
    overlay = m.persona_overlay_for("elena")
    assert "Who You've Become" in overlay and "data before the story" in overlay


def test_overlay_is_bounded_and_scoped_to_cast():
    m = RoomMemory("home")
    m.set_user_overlay("rico", "z" * 5000)
    assert len(m.persona_tuning["rico"]["overlay"]) <= 600
    try:
        m.set_user_overlay("intruder", "x")
        assert False, "unknown persona should raise"
    except ValueError:
        pass


def test_self_tune_proposal_requires_mode_then_approve():
    m = RoomMemory("home")
    # No proposal while in default mode
    assert m.propose_self_tune("pat", "I lean more contrarian") is False
    m.set_persona_mode("pat", "self_tune")
    assert m.propose_self_tune("pat", "I lean more contrarian") is True
    assert m.pending_proposals() == {"pat": "I lean more contrarian"}
    # Proposal is NOT injected until approved
    assert m.persona_overlay_for("pat") == ""
    assert m.resolve_self_tune("pat", approve=True) is True
    assert "contrarian" in m.persona_overlay_for("pat")
    assert m.pending_proposals() == {}


def test_reject_discards_proposal_without_changing_overlay():
    m = RoomMemory("home")
    m.set_persona_mode("leo", "self_tune")
    m.propose_self_tune("leo", "I become a poet")
    assert m.resolve_self_tune("leo", approve=False) is True
    assert m.persona_overlay_for("leo") == ""
    assert m.resolve_self_tune("leo", approve=False) is False   # nothing pending


def test_switch_to_default_clears_pending_proposal():
    m = RoomMemory("home")
    m.set_persona_mode("elena", "self_tune")
    m.propose_self_tune("elena", "sharper")
    m.set_persona_mode("elena", "default")
    assert m.pending_proposals() == {}


def test_tuning_survives_roundtrip_and_hostile_json():
    m = RoomMemory("home")
    m.set_user_overlay("alex", "warmer host")
    m.set_persona_mode("rico", "self_tune")
    m.propose_self_tune("rico", "wilder")
    back = RoomMemory.from_dict(json.loads(json.dumps(m.to_dict())))
    assert back.persona_mode("alex") == "user"
    assert back.pending_proposals() == {"rico": "wilder"}
    # hostile/garbage shapes coerce safely
    bad = RoomMemory.from_dict({"persona_tuning": {"elena": "not a dict",
                                                   "ghost": {"mode": "user"},
                                                   "pat": {"mode": "bogus"}}})
    assert "elena" not in bad.persona_tuning       # non-dict dropped
    assert "ghost" not in bad.persona_tuning       # unknown persona dropped
    assert bad.persona_mode("pat") == "default"    # invalid mode falls back


# --- summarizer: proposal generation ---

def test_propose_persona_tuning_parses_adjustment():
    async def fake(system, messages):
        assert "reflecting on the episode" in system.lower()
        return json.dumps({"adjustment": "I now cite one number per point."})
    log = [{"speaker": "guest", "content": "convince me"},
           {"speaker": "elena", "content": "the data says otherwise"}]
    out = asyncio.run(propose_persona_tuning(fake, "Elena", "Skeptic", "", log, "t"))
    assert "cite one number" in out


def test_propose_persona_tuning_no_change_returns_empty():
    async def fake(system, messages):
        return "{}"
    log = [{"speaker": "guest", "content": "x"}, {"speaker": "pat", "content": "y"}]
    assert asyncio.run(propose_persona_tuning(fake, "Pat", "Strategist", "", log, "t")) == ""


def test_propose_persona_tuning_swallows_errors():
    async def boom(system, messages):
        raise RuntimeError("down")
    log = [{"speaker": "guest", "content": "x"}, {"speaker": "pat", "content": "y"}]
    assert asyncio.run(propose_persona_tuning(boom, "Pat", "Strategist", "", log, "t")) == ""


# --- store-level flow via SessionStore ---

def test_session_store_tuning_flow(stubbed_cast, tmp_path):
    from orchestra_core.session import SessionStore
    store = SessionStore(chats_dir=tmp_path / "chats",
                         memory_store=MemoryStore(memory_dir=tmp_path / "mem"))
    s = store.create()
    _ = s.orchestrator                      # build agents (default overlay = none)
    elena = s.orchestrator.agents["elena"]

    # Operator sets a user overlay; it lands in the live prompt immediately.
    ok = asyncio.run(store.set_persona_tuning("elena", overlay="I lead with data."))
    assert ok is True
    assert "lead with data" in elena.system_prompt
    assert store.persona_tuning_state()["elena"]["mode"] == "user"

    # Switch to self_tune, seed a proposal on disk, approve it, verify it injects.
    asyncio.run(store.set_persona_tuning("elena", mode="self_tune"))
    mem = store.memory_store.load("home")
    mem.propose_self_tune("elena", "I open with a provocation.")
    store.memory_store.save(mem)
    approved = asyncio.run(store.resolve_persona_proposal("elena", approve=True))
    assert approved is True
    assert "provocation" in s.orchestrator.agents["elena"].system_prompt
