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

from dataclasses import replace as dc_replace

from ..config import get_agent_configs
from ..config.models import ModelConfig
from ..oauth import openai as _openai_flow
from ..oauth import xai as _xai_flow

from ..keystore import KeyStore
from ..memory import (MemoryStore, RoomMemory, propose_persona_tuning,
                      summarize_episode)
from ..orchestration import Orchestrator
from .manager import ActionManager

def _oauth_model_config(provider: str, token_store) -> ModelConfig:
    flow = {"xai": _xai_flow, "openai": _openai_flow}[provider]
    extra = None
    if provider == "openai":
        cred = token_store.credential("openai")
        acct = (cred.extra.get("chatgpt_account_id") if cred else None)
        if acct:
            extra = {"Chatgpt-Account-Id": acct}
    return ModelConfig(
        provider="oauth_responses",
        model_name=flow.DEFAULT_MODEL,
        api_key="",
        base_url=flow.INFERENCE_BASE,
        token_getter=token_store.token_getter(provider),
        extra_headers=extra,
    )

logger = logging.getLogger("orchestra.session")


def resolve_model(base, custom, subscription, token_store, override=None):
    """Resolve a persona's provider and model the same way for the UI and show."""
    if subscription and token_store is not None:
        base = _oauth_model_config(subscription, token_store)
    elif custom:
        base = ModelConfig(
            provider="openai_compatible",
            model_name=custom["model_name"],
            api_key=custom.get("api_key", ""),
            base_url=custom["base_url"],
        )
    override = override or {}
    return dc_replace(
        base,
        model_name=override.get("model_name") or base.model_name,
        max_tokens=int(override.get("max_tokens") or base.max_tokens),
    )


class Session:
    def __init__(self, session_id: str, action: ActionManager, keystore: KeyStore,
                 scenario: str = "podcast_panel", cast_filter=None,
                 provider_overrides: Optional[dict] = None,
                 persona_overrides: Optional[dict] = None,
                 oauth_overrides: Optional[dict] = None,
                 token_store=None, memory_store: Optional[MemoryStore] = None,
                 room_id: str = "home", model_overrides: Optional[dict] = None,
                 local_provider_overrides: Optional[dict] = None):
        self.id = session_id
        self.action = action
        self.keystore = keystore
        self.scenario = scenario
        self.cast_filter = cast_filter
        self.memory_store = memory_store
        self.room_id = room_id
        # Loaded once per session; injected at orchestrator build, updated on show end.
        self.memory: RoomMemory = (
            memory_store.load(room_id) if memory_store else RoomMemory(room_id)
        )
        # agent_id -> {"base_url", "model_name", "api_key"}: run this persona on
        # a user-chosen OpenAI-compatible endpoint instead of the default provider
        self.provider_overrides = dict(provider_overrides or {})
        self.local_provider_overrides = dict(local_provider_overrides or {})
        # agent_id -> {"display_name": ...}: user-chosen persona names
        self.persona_overrides = dict(persona_overrides or {})
        # agent_id -> "xai"|"openai": run this persona on a subscription OAuth login
        self.oauth_overrides = dict(oauth_overrides or {})
        # agent_id -> {"model_name": str, "max_tokens": int}
        self.model_overrides = {
            aid: dict(vals) for aid, vals in (model_overrides or {}).items()
        }
        self.token_store = token_store
        self.created_at = datetime.now().isoformat()
        self.revealed = False   # Blind Panel: provenance reveal sent yet?
        self._orchestrator: Optional[Orchestrator] = None
        # How many transcript turns have already been folded into memory, so each
        # show summarizes only its own new turns (the conversation log is cumulative).
        self._summarized_turns = 0

    @property
    def started(self) -> bool:
        return self._orchestrator is not None

    @property
    def orchestrator(self) -> Orchestrator:
        if self._orchestrator is None:
            configs = get_agent_configs(self.keystore)
            for agent_id, p in self.persona_overrides.items():
                if agent_id in configs and p.get("display_name"):
                    configs[agent_id] = dc_replace(configs[agent_id],
                                                   name=p["display_name"])
            for agent_id, config in configs.items():
                local = self.local_provider_overrides.get(agent_id)
                model = resolve_model(
                    config.model,
                    local or self.provider_overrides.get(agent_id),
                    None if local else self.oauth_overrides.get(agent_id),
                    self.token_store,
                    None if local else self.model_overrides.get(agent_id),
                )
                configs[agent_id] = dc_replace(config, model=model)
            briefs = {aid: self.memory.brief_for(aid) for aid in configs}
            overlays = {aid: self.memory.persona_overlay_for(aid) for aid in configs}
            self._orchestrator = Orchestrator(
                agent_configs=configs,
                scenario=self.scenario,
                cast_filter=self.cast_filter,
                memory_briefs={k: v for k, v in briefs.items() if v},
                persona_overlays={k: v for k, v in overlays.items() if v},
            )
        return self._orchestrator

    def _summarizer_provider(self):
        """Pick the provider used for the (hidden) summary call.

        Prefer a plain API-key provider over an OAuth-subscription or custom
        endpoint, so the background summarization doesn't quietly burn a user's
        ChatGPT/xAI quota or hit a paid gateway. Falls back to any agent.
        """
        agents = list(self._orchestrator.agents.values()) if self._orchestrator else []
        if not agents:
            return None

        def is_metered(agent) -> bool:
            name = type(agent.provider).__name__.lower()
            return "oauth" in name or "compatible" in name

        keyed = [a for a in agents if not is_metered(a)]
        return (keyed[0] if keyed else agents[0]).provider

    def _refresh_live_prompt(self) -> None:
        """Re-inject current memory + persona overlay into live agents' prompts.

        Both are normally injected only at orchestrator build. Without this, a
        second show in the *same* session would carry the pre-show state. We
        rebuild each prompt from its pristine base, so it stays idempotent across
        repeated updates (approvals, new memory, mode changes).
        """
        if self._orchestrator is None:
            return
        for aid, agent in self._orchestrator.agents.items():
            base = getattr(agent, "_base_system_prompt", agent.system_prompt)
            agent.system_prompt = (
                base + self.memory.brief_for(aid) + self.memory.persona_overlay_for(aid)
            )

    def refresh_persona_overlays(self) -> None:
        """Public hook: re-inject persona overlays after a mode change / approval."""
        self._refresh_live_prompt()

    async def update_memory(self, log_snapshot: Optional[list] = None) -> bool:
        """After a show, summarize the transcript into room memory and persist.

        Summarizes only the turns new since the last update, reloads-and-merges
        under a per-room lock (so concurrent sessions can't lose each other's
        writes), and drops the update if the room was cleared mid-summary.
        Returns True if memory was updated. Failures never block a show.
        """
        if self.memory_store is None or self._orchestrator is None:
            return False
        # Snapshot at entry so a fast next show appending turns can't shift the slice.
        log = list(log_snapshot if log_snapshot is not None
                   else self._orchestrator.get_conversation_log())
        new_turns = log[self._summarized_turns:]
        if len(new_turns) < 2:
            return False
        provider = self._summarizer_provider()
        if provider is None:
            return False

        # Record the generation *before* the (slow) summarize call; if the room is
        # cleared while we summarize, apply_and_save will see the bump and bail.
        expected_gen = self.memory_store.generation(self.room_id)
        update = await summarize_episode(
            provider.generate, new_turns, self.memory, datetime.now().isoformat()
        )
        if not update:
            return False
        result = await self.memory_store.apply_and_save(
            self.room_id, update, datetime.now().isoformat(), expected_gen
        )
        if result is None:
            return False   # cleared mid-update; wipe stays honest
        self.memory = result
        self._summarized_turns = len(log)
        await self._propose_self_tuning(new_turns, provider)
        self._refresh_live_prompt()
        logger.info(f"Room '{self.room_id}' memory updated ({len(self.memory.episodes)} episodes)")
        return True

    async def _propose_self_tuning(self, new_turns: list, provider) -> None:
        """For personas in self_tune mode, ask each for one self-adjustment proposal.

        Proposals are stored (awaiting the user's approval) and persisted; they do
        NOT take effect until approved. Bounded to self-tuning personas only, so a
        default cast adds zero extra calls. Best-effort — failures are ignored.
        """
        if self._orchestrator is None:
            return
        tuning_ids = [aid for aid in self._orchestrator.agents
                      if self.memory.persona_mode(aid) == "self_tune"]
        if not tuning_ids:
            return
        expected_gen = self.memory_store.generation(self.room_id)
        dirty = False
        for aid in tuning_ids:
            agent = self._orchestrator.agents[aid]
            current = (self.memory.persona_tuning.get(aid) or {}).get("overlay", "")
            proposal = await propose_persona_tuning(
                provider.generate, agent.name, agent.role, current,
                new_turns, datetime.now().isoformat(),
            )
            if proposal and self.memory.propose_self_tune(aid, proposal):
                dirty = True
        if dirty:
            await self.memory_store.save_if_current(self.memory, expected_gen)

    def rebuild(self) -> None:
        """Drop the orchestrator so the next use rebuilds with current keys.

        Loses agent memories — same semantics the old global backend had on key
        rotation. No-op for sessions that never started.
        """
        self._orchestrator = None
        self._summarized_turns = 0   # fresh orchestrator ⇒ fresh conversation log

    def reset(self) -> None:
        if self._orchestrator is not None:
            self._orchestrator.clear_session()
        self._summarized_turns = 0   # conversation log was just cleared
        self.action.save_current_chat()
        self.action.start_new_action()


class SessionStore:
    """Creates and tracks sessions; one orchestrator per session, no globals."""

    def __init__(
        self,
        chats_dir: Path | str = "chats",
        default_keystore: Optional[KeyStore] = None,
        max_sessions: int = 50,
        token_store=None,
        memory_store: Optional[MemoryStore] = None,
        room_id: str = "home",
    ):
        self._chats_dir = Path(chats_dir)
        self.token_store = token_store   # OAuth TokenStore (subscription sign-in)
        self.memory_store = memory_store  # season memory (None disables it)
        self.room_id = room_id            # single-user default room
        self._sessions: OrderedDict[str, Session] = OrderedDict()
        self._max_sessions = max_sessions
        # Keys set via the API land here and seed *new* sessions; set_key() also
        # propagates to existing sessions (rebuilding idle ones).
        self.default_keystore = default_keystore or KeyStore()
        self.provider_overrides: dict = {}
        self.local_provider_overrides: dict = {}
        # agent_id -> {"display_name": str | None, "avatar_url": str | None}
        self.persona_overrides: dict = {}
        # agent_id -> "xai" | "openai": persona runs on a subscription OAuth login
        self.oauth_overrides: dict = {}
        self.model_overrides: dict = {}

    def create(self, keystore: Optional[KeyStore] = None,
               scenario: str = "podcast_panel", cast_filter=None,
               room_id: Optional[str] = None) -> Session:
        ks = keystore or self.default_keystore.copy()
        session_id = uuid.uuid4().hex[:12]
        action = ActionManager(chats_dir=self._chats_dir)
        action.start_new_action()
        session = Session(session_id, action=action, keystore=ks, scenario=scenario,
                          cast_filter=cast_filter,
                          provider_overrides=self.provider_overrides,
                          persona_overrides=self.persona_overrides,
                          oauth_overrides=self.oauth_overrides,
                          token_store=self.token_store,
                          memory_store=self.memory_store, room_id=room_id or self.room_id,
                          model_overrides=self.model_overrides,
                          local_provider_overrides=self.local_provider_overrides)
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
                      scenario: str = "podcast_panel", cast_filter=None) -> Session:
        if session_id:
            existing = self.get(session_id)
            if existing:
                return existing
        return self.create(scenario=scenario, cast_filter=cast_filter)

    def close(self, session_id: str) -> None:
        session = self._sessions.pop(session_id, None)
        if session:
            session.action.save_current_chat()
            logger.info(f"Session closed: {session_id} ({len(self._sessions)} active)")

    def set_key(self, name: str, value: str) -> None:
        """Store a provider key for new and existing sessions."""
        self.set_keys({name: value})

    def set_keys(self, keys: dict[str, str]) -> None:
        for name, value in keys.items():
            self.default_keystore.set(name, value)
        for session in self._sessions.values():
            changed = False
            for name, value in keys.items():
                if value:
                    changed |= session.keystore.get(name) != value
                    session.keystore.set(name, value)
            if changed and session.started:
                session.rebuild()

    def clear_keys(self) -> None:
        names = self.default_keystore.known_names()
        self.default_keystore.clear()
        for session in self._sessions.values():
            before = {name: session.keystore.get(name) for name in names}
            session.keystore.discard(names)
            if session.started and any(session.keystore.get(name) != value for name, value in before.items()):
                session.rebuild()

    def set_model_override(self, agent_id: str, model_name: Optional[str] = None,
                            max_tokens: Optional[int] = None,
                            reset_model: bool = False) -> dict:
        """Change a built-in seat's model id and reply cap. Applies on the next build."""
        slot = dict(self.model_overrides.get(agent_id) or {})
        if reset_model:
            slot.pop("model_name", None)
        elif model_name:
            slot["model_name"] = model_name.strip()
        if max_tokens is not None:
            slot["max_tokens"] = max(64, min(int(max_tokens), 8192))
        self.model_overrides[agent_id] = slot
        for session in self._sessions.values():
            session.model_overrides[agent_id] = dict(slot)
            if session.started:
                session.rebuild()
        return slot

    def assign_local_provider(self, agent_ids: list[str], provider: dict | None = None) -> None:
        previous = self.local_provider_overrides
        assignments = {agent_id: provider for agent_id in agent_ids}
        if previous == assignments:
            return
        self.local_provider_overrides = assignments
        for session in self._sessions.values():
            session.local_provider_overrides = dict(assignments)
            if session.started:
                session.rebuild()

    def set_provider_override(self, agent_id: str, base_url: str,
                              model_name: str, api_key: str = "") -> None:
        """Run a persona on a custom OpenAI-compatible endpoint (all sessions)."""
        override = {"base_url": base_url, "model_name": model_name, "api_key": api_key}
        self.provider_overrides[agent_id] = override
        for session in self._sessions.values():
            session.provider_overrides[agent_id] = dict(override)
            if session.started:
                session.rebuild()

    def clear_provider_override(self, agent_id: str) -> bool:
        existed = self.provider_overrides.pop(agent_id, None) is not None
        for session in self._sessions.values():
            session.provider_overrides.pop(agent_id, None)
            if session.started:
                session.rebuild()
        return existed

    def set_oauth_backing(self, agent_id: str, provider: Optional[str]) -> None:
        """Back a persona with a subscription OAuth login (provider) or clear it."""
        if provider:
            self.oauth_overrides[agent_id] = provider
        else:
            self.oauth_overrides.pop(agent_id, None)
        for session in self._sessions.values():
            if provider:
                session.oauth_overrides[agent_id] = provider
            else:
                session.oauth_overrides.pop(agent_id, None)
            if session.started:
                session.rebuild()

    def set_persona(self, agent_id: str, display_name: Optional[str] = None,
                    avatar_url: Optional[str] = None) -> None:
        """Customize a persona's display name and/or avatar (all sessions).

        avatar_url is presentation-only; display_name changes the agent's voice
        (rebuilds started sessions, like key rotation).
        """
        entry = self.persona_overrides.setdefault(agent_id, {})
        rebuild_needed = False
        if display_name is not None:
            entry["display_name"] = display_name or None
            rebuild_needed = True
        if avatar_url is not None:
            entry["avatar_url"] = avatar_url or None
        for session in self._sessions.values():
            session.persona_overrides[agent_id] = dict(entry)
            if rebuild_needed and session.started:
                session.rebuild()

    def clear_persona(self, agent_id: str) -> bool:
        existed = self.persona_overrides.pop(agent_id, None) is not None
        for session in self._sessions.values():
            session.persona_overrides.pop(agent_id, None)
            if session.started:
                session.rebuild()
        return existed

    def reset_all(self) -> int:
        """Reset every active session (single-user 'new conversation' semantics)."""
        for session in self._sessions.values():
            session.reset()
        return len(self._sessions)

    # --- persona self-tuning (room-level, persisted) ---

    async def _mutate_room_memory(self, apply) -> bool:
        """Load room memory, apply a mutation, persist under the generation guard,
        then re-sync every live session's memory and refresh its prompts in place
        (so a persona voice change lands mid-sitting without dropping the show).
        """
        if self.memory_store is None:
            return False
        gen = self.memory_store.generation(self.room_id)
        mem = self.memory_store.load(self.room_id)
        apply(mem)
        if not await self.memory_store.save_if_current(mem, gen):
            return False
        for session in self._sessions.values():
            if session.room_id != self.room_id:
                continue
            session.memory = self.memory_store.load(self.room_id)
            if session.started:
                session.refresh_persona_overlays()
        return True

    async def set_persona_tuning(self, agent_id: str, mode: Optional[str] = None,
                                 overlay: Optional[str] = None) -> bool:
        """Set a persona's tuning mode and/or operator overlay (an overlay implies
        user mode). Raises ValueError for an unknown persona or bad mode."""
        def apply(mem: RoomMemory) -> None:
            if overlay is not None:
                mem.set_user_overlay(agent_id, overlay)
            if mode is not None:
                mem.set_persona_mode(agent_id, mode)
        return await self._mutate_room_memory(apply)

    async def resolve_persona_proposal(self, agent_id: str, approve: bool) -> bool:
        """Approve or reject a persona's pending self-tune proposal."""
        outcome = {"resolved": False}

        def apply(mem: RoomMemory) -> None:
            outcome["resolved"] = mem.resolve_self_tune(agent_id, approve)
        await self._mutate_room_memory(apply)
        return outcome["resolved"]

    def persona_tuning_state(self) -> dict:
        """Current per-persona tuning (mode, overlay, pending proposal) for the UI."""
        if self.memory_store is None:
            return {}
        return self.memory_store.load(self.room_id).persona_tuning

    def _evict_if_needed(self) -> None:
        while len(self._sessions) > self._max_sessions:
            evicted_id, evicted = self._sessions.popitem(last=False)
            evicted.action.save_current_chat()
            logger.info(f"Session evicted (LRU): {evicted_id}")

    def __len__(self) -> int:
        return len(self._sessions)
