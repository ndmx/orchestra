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


def test_lazy_orchestrator_picks_up_late_keys(stubbed_cast, tmp_path):
    """Keys POSTed after connect but before the first message must apply."""
    store = SessionStore(chats_dir=tmp_path)
    session = store.create()          # WS connect: no orchestrator built yet
    assert not session.started
    store.set_key("OPENAI_API_KEY", "late-ui-key")
    _ = session.orchestrator          # first message builds with current keys
    assert session.keystore.get("OPENAI_API_KEY") == "late-ui-key"
    assert session.started


def test_set_key_rebuilds_started_sessions(stubbed_cast, tmp_path):
    store = SessionStore(chats_dir=tmp_path)
    session = store.create()
    first = session.orchestrator      # start the session
    store.set_key("XAI_API_KEY", "rotated")
    assert not session.started        # dropped, rebuilds lazily
    second = session.orchestrator
    assert second is not first
    assert session.keystore.get("XAI_API_KEY") == "rotated"


def test_reset_all_resets_every_session(stubbed_cast, tmp_path):
    store = SessionStore(chats_dir=tmp_path)
    a, b = store.create(), store.create()
    a.orchestrator.agents["alex"].add_to_memory("user", "old topic", "Guest")
    count = store.reset_all()
    assert count == 2
    assert a.orchestrator.agents["alex"].conversation_memory == []


def test_lru_eviction_caps_sessions(stubbed_cast, tmp_path):
    store = SessionStore(chats_dir=tmp_path, max_sessions=3)
    ids = [store.create().id for _ in range(5)]
    assert len(store) == 3
    assert store.get(ids[0]) is None      # oldest evicted
    assert store.get(ids[-1]) is not None


def test_keystore_clear(monkeypatch):
    monkeypatch.setenv("GOOGLE_API_KEY", "env-key")
    ks = KeyStore()
    ks.set("GOOGLE_API_KEY", "ui-key")
    ks.clear()
    assert ks.get("GOOGLE_API_KEY") == "env-key"   # env fallback survives
