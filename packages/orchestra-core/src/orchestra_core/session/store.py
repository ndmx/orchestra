"""
Per-session state: each session owns its orchestrator, transcript, and key store.

Replaces the module-global `orchestrator` / `current_chat` pattern in the web backend,
where one process meant one shared conversation (and one shared set of API keys) for
every connected client.

The orchestrator is built lazily on first use, so keys supplied after connection time
(e.g. the web Settings modal POSTing to /api-keys right after page load) are picked up
by sessions that haven't started talking yet.
"""

import logging
import uuid
from collections import OrderedDict
from datetime import datetime
from pathlib import Path
from typing import Optional

from ..config import get_agent_configs
from ..keystore import KeyStore
from ..orchestration import Orchestrator
from .manager import ActionManager

logger = logging.getLogger("orchestra.session")


class Session:
    def __init__(self, session_id: str, action: ActionManager, keystore: KeyStore,
                 scenario: str = "podcast_panel"):
        self.id = session_id
        self.action = action
        self.keystore = keystore
        self.scenario = scenario
        self.created_at = datetime.now().isoformat()
        self.revealed = False   # Blind Panel: provenance reveal sent yet?
        self._orchestrator: Optional[Orchestrator] = None

    @property
    def started(self) -> bool:
        return self._orchestrator is not None

    @property
    def orchestrator(self) -> Orchestrator:
        if self._orchestrator is None:
            self._orchestrator = Orchestrator(
                agent_configs=get_agent_configs(self.keystore),
                scenario=self.scenario,
            )
        return self._orchestrator

    def rebuild(self) -> None:
        """Drop the orchestrator so the next use rebuilds with current keys.

        Loses agent memories — same semantics the old global backend had on key
        rotation. No-op for sessions that never started.
        """
        self._orchestrator = None

    def reset(self) -> None:
        if self._orchestrator is not None:
            self._orchestrator.clear_session()
        self.action.save_current_chat()
        self.action.start_new_action()


class SessionStore:
    """Creates and tracks sessions; one orchestrator per session, no globals."""

    def __init__(
        self,
        chats_dir: Path | str = "chats",
        default_keystore: Optional[KeyStore] = None,
        max_sessions: int = 50,
    ):
        self._chats_dir = Path(chats_dir)
        self._sessions: OrderedDict[str, Session] = OrderedDict()
        self._max_sessions = max_sessions
        # Keys set via the API land here and seed *new* sessions; set_key() also
        # propagates to existing sessions (rebuilding idle ones).
        self.default_keystore = default_keystore or KeyStore()

    def create(self, keystore: Optional[KeyStore] = None,
               scenario: str = "podcast_panel") -> Session:
        ks = keystore or self.default_keystore.copy()
        session_id = uuid.uuid4().hex[:12]
        action = ActionManager(chats_dir=self._chats_dir)
        action.start_new_action()
        session = Session(session_id, action=action, keystore=ks, scenario=scenario)
        self._sessions[session_id] = session
        self._evict_if_needed()
        logger.info(f"Session created: {session_id} scenario={scenario} "
                    f"({len(self._sessions)} active)")
        return session

    def get(self, session_id: str) -> Optional[Session]:
        session = self._sessions.get(session_id)
        if session is not None:
            self._sessions.move_to_end(session_id)
        return session

    def get_or_create(self, session_id: Optional[str] = None,
                      scenario: str = "podcast_panel") -> Session:
        if session_id:
            existing = self.get(session_id)
            if existing:
                return existing
        return self.create(scenario=scenario)

    def close(self, session_id: str) -> None:
        session = self._sessions.pop(session_id, None)
        if session:
            session.action.save_current_chat()
            logger.info(f"Session closed: {session_id} ({len(self._sessions)} active)")

    def set_key(self, name: str, value: str) -> None:
        """Store a key for new sessions and propagate it to existing ones.

        Sessions that already started talking are rebuilt (memories reset) so the
        new key actually takes effect — matching the old backend's rotate-and-
        reinitialize semantics.
        """
        self.default_keystore.set(name, value)
        for session in self._sessions.values():
            session.keystore.set(name, value)
            if session.started:
                session.rebuild()

    def reset_all(self) -> int:
        """Reset every active session (single-user 'new conversation' semantics)."""
        for session in self._sessions.values():
            session.reset()
        return len(self._sessions)

    def _evict_if_needed(self) -> None:
        while len(self._sessions) > self._max_sessions:
            evicted_id, evicted = self._sessions.popitem(last=False)
            evicted.action.save_current_chat()
            logger.info(f"Session evicted (LRU): {evicted_id}")

    def __len__(self) -> int:
        return len(self._sessions)
