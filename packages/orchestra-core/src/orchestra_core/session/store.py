"""
Per-session state: each session owns its orchestrator, transcript, and key store.

Replaces the module-global `orchestrator` / `current_chat` pattern in the web backend,
where one process meant one shared conversation (and one shared set of API keys) for
every connected client.
"""

import logging
import uuid
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Optional

from ..config import get_agent_configs
from ..keystore import KeyStore
from ..orchestration import Orchestrator
from .manager import ActionManager

logger = logging.getLogger("orchestra.session")


@dataclass
class Session:
    id: str
    orchestrator: Orchestrator
    action: ActionManager
    keystore: KeyStore
    created_at: str = field(default_factory=lambda: datetime.now().isoformat())

    def reset(self) -> None:
        self.orchestrator.clear_session()
        self.action.save_current_chat()
        self.action.start_new_action()


class SessionStore:
    """Creates and tracks sessions; one orchestrator per session, no globals."""

    def __init__(self, chats_dir: Path | str = "chats", default_keystore: Optional[KeyStore] = None):
        self._chats_dir = Path(chats_dir)
        self._sessions: dict[str, Session] = {}
        # Keys set via the API land here and seed *new* sessions (local single-user
        # semantics). Existing sessions keep the keystore they were created with.
        self.default_keystore = default_keystore or KeyStore()

    def create(self, keystore: Optional[KeyStore] = None) -> Session:
        ks = keystore or self.default_keystore.copy()
        session_id = uuid.uuid4().hex[:12]
        orchestrator = Orchestrator(agent_configs=get_agent_configs(ks))
        action = ActionManager(chats_dir=self._chats_dir)
        action.start_new_action()
        session = Session(id=session_id, orchestrator=orchestrator, action=action, keystore=ks)
        self._sessions[session_id] = session
        logger.info(f"Session created: {session_id}")
        return session

    def get(self, session_id: str) -> Optional[Session]:
        return self._sessions.get(session_id)

    def get_or_create(self, session_id: Optional[str] = None) -> Session:
        if session_id:
            existing = self.get(session_id)
            if existing:
                return existing
        return self.create()

    def close(self, session_id: str) -> None:
        session = self._sessions.pop(session_id, None)
        if session:
            session.action.save_current_chat()
            logger.info(f"Session closed: {session_id}")

    def __len__(self) -> int:
        return len(self._sessions)
