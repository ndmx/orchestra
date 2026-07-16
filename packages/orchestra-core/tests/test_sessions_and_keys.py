"""Session isolation and key handling: the Phase 2 security contract."""

import os

from orchestra_core.keystore import KeyStore
from orchestra_core.session import SessionStore


def test_keystore_never_touches_environ():
    before = dict(os.environ)
    ks = KeyStore()
    ks.set("OPENAI_API_KEY", "sk-session-secret")
    assert ks.get("OPENAI_API_KEY") == "sk-session-secret"
    assert dict(os.environ) == before


def test_keystore_env_fallback(monkeypatch):
    monkeypatch.setenv("XAI_API_KEY", "from-env")
    ks = KeyStore()
    assert ks.get("XAI_API_KEY") == "from-env"
    ks.set("XAI_API_KEY", "override")
    assert ks.get("XAI_API_KEY") == "override"
    assert os.environ["XAI_API_KEY"] == "from-env"


def test_keystore_known_names_hides_values():
    ks = KeyStore()
    ks.set("ANTHROPIC_API_KEY", "sk-secret")
    assert ks.known_names() == ["ANTHROPIC_API_KEY"]


def test_sessions_are_isolated(stubbed_cast, tmp_path):
    store = SessionStore(chats_dir=tmp_path)
    a = store.create()
    b = store.create()

    assert a.id != b.id
    assert a.orchestrator is not b.orchestrator
    # Keys set on one session's store must not leak to the other
    a.keystore.set("OPENAI_API_KEY", "session-a-key")
    assert b.keystore.get("OPENAI_API_KEY") != "session-a-key"
    # Agent memories are per-session
    a.orchestrator.agents["alex"].add_to_memory("user", "secret topic", "Guest")
    assert all("secret topic" not in str(m.conversation_memory)
               for m in [b.orchestrator.agents["alex"]])
    assert len(store) == 2


def test_default_keystore_seeds_new_sessions_only(stubbed_cast, tmp_path):
    store = SessionStore(chats_dir=tmp_path)
    first = store.create()
    store.default_keystore.set("OPENAI_API_KEY", "rotated-key")
    second = store.create()
    assert second.keystore.get("OPENAI_API_KEY") == "rotated-key"
    assert first.keystore.get("OPENAI_API_KEY") != "rotated-key"
