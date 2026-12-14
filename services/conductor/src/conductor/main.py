"""
Orchestra Web API - FastAPI backend for the web interface.

Phase 2 architecture:
- No module-global conversation state: every client gets a Session (own orchestrator,
  own transcript, own KeyStore) from a SessionStore.
- API keys are never written to os.environ. `POST /api-keys` updates the process-local
  default KeyStore that seeds *new* sessions (local, single-user semantics).
- All WebSocket traffic uses the typed protocol in orchestra_core.protocol.
"""

import os
import secrets
from pathlib import Path

# services/conductor by default; ORCHESTRA_DATA_DIR relocates durable state for the app.
CONDUCTOR_ROOT = Path(__file__).resolve().parents[2]
DATA_ROOT = Path(os.getenv("ORCHESTRA_DATA_DIR", CONDUCTOR_ROOT)).expanduser().resolve()
DATA_ROOT.mkdir(parents=True, exist_ok=True)
CHATS_DIR = Path(os.getenv("ORCHESTRA_CHATS_DIR", DATA_ROOT / "chats"))
CHATS_DIR.mkdir(parents=True, exist_ok=True)
AVATARS_DIR = Path(os.getenv("ORCHESTRA_AVATARS_DIR", DATA_ROOT / "avatars"))
AVATARS_DIR.mkdir(parents=True, exist_ok=True)
STAGE_MEDIA_DIR = DATA_ROOT / "stage-media"
KEYS_FILE = Path(os.getenv("ORCHESTRA_KEYS_FILE", DATA_ROOT / "keys.json"))
UI_DIR = Path(os.getenv("ORCHESTRA_UI_DIR", "")).expanduser() if os.getenv("ORCHESTRA_UI_DIR") else None
if UI_DIR is not None:
    UI_DIR = UI_DIR.resolve()

from dotenv import find_dotenv, load_dotenv
load_dotenv(find_dotenv(usecwd=True))

import asyncio
import base64
import json
import logging
import time
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Optional

from fastapi import Depends, FastAPI, UploadFile, WebSocket, WebSocketDisconnect, HTTPException
from conductor.local_admin import require_local_admin
from conductor.workspace import Workspace, read_workspace, write_workspace
from conductor.live_mic import relay_microphone
from conductor.stage_media import ASSET_NAME, FOCUS_REGIONS, IMAGE_TYPES, MAX_IMAGE_BYTES, list_images, save_image
from conductor.local_model import LocalModel, browse_models, model_file
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from orchestra_core import get_agent_configs, MOTTO
from orchestra_core.protocol import (
    AckEvent,
    AgentDoneEvent,
    AgentErrorEvent,
    AgentMetadataEvent,
    AgentRemovedEvent,
    AgentStartEvent,
    CallHelloEvent,
    CallPeerInfo,
    IceServer,
    CastEvent,
    CastMember,
    ContentChunkEvent,
    DoneEvent,
    ErrorEvent,
    PeerJoinedEvent,
    PeerLeftEvent,
    PeerStateEvent,
    PhaseChangedEvent,
    RevealEvent,
    SessionCreatedEvent,
)
from orchestra_core.oauth import (
    AuthorizationDenied,
    OAuthCredential,
    OAuthError,
    TokenStore,
)
from orchestra_core.memory import MemoryStore
from orchestra_core.session import ActionManager, SessionStore

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger("orchestra.web")


# --- Request/response models (defined before use) ---

class ChatMessage(BaseModel):
    """Input message from user."""
    content: str
    session_id: Optional[str] = None


class ApiKeysUpdate(BaseModel):
    """API keys from frontend (stored process-locally, never in os.environ)."""
    openai: Optional[str] = None
    anthropic: Optional[str] = None
    google: Optional[str] = None
    xai: Optional[str] = None


class AgentInfo(BaseModel):
    id: str
    name: str
    role: str
    color: str
    available: bool = True
    custom_provider: bool = False
    oauth_provider: Optional[str] = None
    avatar_url: Optional[str] = None


class ProviderOverride(BaseModel):
    """Run a persona on a user-chosen OpenAI-compatible endpoint."""
    agent_id: str
    base_url: str
    model_name: str
    api_key: Optional[str] = None


class OAuthBacking(BaseModel):
    """Back a persona with a subscription OAuth login (or clear it)."""
    agent_id: str
    provider: Optional[str] = None   # "xai" | "openai" | None to clear


class ChatResponse(BaseModel):
    agent_id: str
    agent_name: str
    agent_role: str
    content: str
    thinking: str
    signal: str
    timestamp: str


class ChatSummary(BaseModel):
    id: str
    title: str
    created_at: str
    message_count: int


# --- App state ---

TOKENS_FILE = Path(
    os.getenv("ORCHESTRA_OAUTH_TOKENS_FILE", DATA_ROOT / ".oauth_tokens.json")
).expanduser()

_pending_logins: dict = {}                       # provider -> PendingLogin
_login_locks = {"xai": asyncio.Lock(), "openai": asyncio.Lock()}


def _persist_tokens() -> None:
    """Atomically write current credentials to a 0600 file (local single-user).

    Created 0600 from the first byte (never a world-readable window), written to
    a temp file, then os.replace()d in — so a crash can't leave a partial file.
    Fires on login, logout, AND every token refresh (rotation-safe).
    """
    import json as _json
    data = {}
    for prov in ("xai", "openai"):
        cred = tokens.credential(prov)
        if cred:
            data[prov] = {
                "provider": cred.provider, "access_token": cred.access_token,
                "refresh_token": cred.refresh_token, "expires_at": cred.expires_at,
                "token_endpoint": cred.token_endpoint, "client_id": cred.client_id,
                "scope": cred.scope, "extra": cred.extra,
            }
    tmp = TOKENS_FILE.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:                 # context manager owns fd close
        f.write(_json.dumps(data))
    os.replace(tmp, TOKENS_FILE)                  # atomic swap-in


def _load_tokens() -> None:
    import json as _json
    if not TOKENS_FILE.exists():
        return
    try:
        data = _json.loads(TOKENS_FILE.read_text())
    except Exception:
        logger.warning("OAuth token file unreadable/corrupt; ignoring")
        return
    if not isinstance(data, dict):
        return
    loaded = []
    for prov, d in data.items():
        try:
            tokens.load_credential(OAuthCredential(**d))   # schema-corrupt entry
            loaded.append(prov)                            # must not crash startup
        except (TypeError, KeyError) as e:
            logger.warning(f"Skipping corrupt OAuth credential for {prov}: {e}")
    if loaded:
        logger.info(f"Loaded persisted OAuth credentials: {loaded}")


tokens = TokenStore(on_change=_persist_tokens)
MEMORY_DIR = Path(os.getenv("ORCHESTRA_MEMORY_DIR", DATA_ROOT / "memory"))
memory = MemoryStore(memory_dir=MEMORY_DIR)
sessions = SessionStore(chats_dir=CHATS_DIR, token_store=tokens, memory_store=memory)
local_model = LocalModel(DATA_ROOT / "local-model", lambda: sessions.assign_local_provider([]))

KEY_ENV_NAMES = {
    "openai": "OPENAI_API_KEY",
    "anthropic": "ANTHROPIC_API_KEY",
    "google": "GOOGLE_API_KEY",
    "xai": "XAI_API_KEY",
}


def _load_persisted_keys() -> None:
    """Restore BYO keys saved by a previous Orchestra app session."""
    if not KEYS_FILE.exists():
        return
    try:
        data = json.loads(KEYS_FILE.read_text())
    except Exception:
        logger.warning("Keys file unreadable; ignoring")
        return
    if not isinstance(data, dict):
        return
    loaded = []
    for field_name, env_name in KEY_ENV_NAMES.items():
        value = data.get(field_name) or data.get(env_name)
        if isinstance(value, str) and value.strip():
            sessions.default_keystore.set(env_name, value.strip())
            loaded.append(field_name)
    if loaded:
        logger.info(f"Loaded persisted API key slots: {loaded}")


def _persist_keys(keys: dict[str, str]) -> None:
    payload = {field: keys[name] for field, name in KEY_ENV_NAMES.items() if name in keys}
    KEYS_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = KEYS_FILE.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as handle:
        handle.write(json.dumps(payload, indent=2))
    os.replace(tmp, KEYS_FILE)


_load_persisted_keys()


PROVIDER_LABELS = {
    "xai": "xAI", "openai": "OpenAI", "anthropic": "Anthropic", "google": "Google",
    "openai_compatible": "Custom",
}


async def _safe_update_memory(session, log_snapshot) -> None:
    """Best-effort season-memory update after a show; never raises into the loop."""
    try:
        await session.update_memory(log_snapshot=log_snapshot)
    except Exception:
        logger.exception("Season-memory update failed (ignored)")


def _cast_members(session, include_provenance: bool) -> list[CastMember]:
    members = []
    for agent_id, agent in session.orchestrator.agents.items():
        member = CastMember(
            agent_id=agent_id,
            name=agent.name,
            role=agent.role,
            color=agent.color,
            avatar_url=sessions.persona_overrides.get(agent_id, {}).get("avatar_url"),
        )
        if include_provenance:
            member.provider = PROVIDER_LABELS.get(
                agent.config.model.provider, agent.config.model.provider
            )
            member.model = agent.config.model.model_name
        members.append(member)
    return members


try:
    from . import control
except ImportError:
    import control

control.bind(sessions, memory)


@asynccontextmanager
async def lifespan(app: FastAPI):
    _load_tokens()
    control.restore_subscription_backing()
    control.ensure_room()
    logger.info("Orchestra backend ready (sessions are created per client)")
    try:
        yield
    finally:
        await local_model.stop()


app = FastAPI(
    title="Orchestra API",
    description="Multi-Agent AI Discussion Platform",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    # The page may run on another computer and point at this conductor.
    # There is no cookie session; the room token is the credential.
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/avatars", StaticFiles(directory=AVATARS_DIR), name="avatars")
app.include_router(control.router)


# --- Routes ---

@app.get("/health")
async def health():
    return {"status": "ok", "service": "orchestra-api", "motto": MOTTO,
            "active_sessions": len(sessions),
            "ui": bool(UI_DIR and UI_DIR.exists())}


@app.get("/")
async def root():
    """API status when no UI is packaged; otherwise the show UI owns `/`."""
    if UI_DIR and (UI_DIR / "index.html").exists():
        from fastapi.responses import FileResponse
        return FileResponse(UI_DIR / "index.html")
    return {"status": "ok", "service": "orchestra-api", "motto": MOTTO,
            "active_sessions": len(sessions)}


@app.get("/agents", response_model=list[AgentInfo])
async def get_agents():
    """All personas with availability: a speaker is usable if their default
    provider has a key OR a custom provider override is set for them."""
    configs = get_agent_configs(sessions.default_keystore)
    return [
        AgentInfo(
            id=agent_id,
            name=sessions.persona_overrides.get(agent_id, {}).get("display_name") or c.name,
            role=c.role, color=c.color,
            available=(bool(c.model.api_key) or agent_id in sessions.provider_overrides
                       or agent_id in sessions.oauth_overrides or agent_id in sessions.local_provider_overrides),
            custom_provider=(agent_id in sessions.provider_overrides or agent_id in sessions.local_provider_overrides),
            oauth_provider=sessions.oauth_overrides.get(agent_id),
            avatar_url=sessions.persona_overrides.get(agent_id, {}).get("avatar_url"),
        )
        for agent_id, c in configs.items()
    ]


@app.get("/chats", response_model=list[ChatSummary])
async def list_chats():
    manager = ActionManager(chats_dir=CHATS_DIR)
    return [
        ChatSummary(id=m.id, title=m.title, created_at=m.created_at,
                    message_count=m.message_count)
        for m in manager.list_chats()
    ]


@app.get("/chats/{chat_id}")
async def get_chat(chat_id: str):
    data = ActionManager(chats_dir=CHATS_DIR).load_chat(chat_id)
    if data is None:
        raise HTTPException(status_code=404, detail="Chat not found")
    # Translate ActionManager's conversation[] into the frontend's messages[] shape
    messages = []
    for msg in data.get("conversation", []):
        speaker = msg.get("speaker", "unknown")
        if speaker == "guest":
            messages.append({"type": "user", "content": msg.get("content", "")})
        else:
            messages.append({
                "type": "agent",
                "agent_id": speaker,
                "agent_name": speaker.capitalize(),
                "content": msg.get("content", ""),
                "thinking": msg.get("thinking", ""),
                "signal": msg.get("signal", "none"),
            })
    return {
        "id": data.get("id", chat_id),
        "title": data.get("title", "Untitled"),
        "created_at": data.get("created_at", ""),
        "messages": messages,
    }


@app.post("/chat", response_model=list[ChatResponse])
async def chat(message: ChatMessage):
    """Non-streaming request/response flow."""
    session = sessions.get_or_create(message.session_id)
    session.action.add_message("guest", message.content, session.orchestrator.state.phase.value)

    responses = await session.orchestrator.process_user_input(message.content)

    result = []
    for r in responses:
        resp = ChatResponse(
            agent_id=r.agent_name.lower(),
            agent_name=r.agent_name,
            agent_role=r.agent_role,
            content=r.content,
            thinking=r.thinking or "",
            signal=r.signal or "none",
            timestamp=datetime.now().isoformat(),
        )
        result.append(resp)
        session.action.add_message(
            r.agent_name.lower(), r.content, session.orchestrator.state.phase.value,
            metadata={"thinking": r.thinking or "", "signal": r.signal or "none"},
        )

    session.action.save_current_chat()
    return result




@app.websocket("/ws/chat")
async def websocket_chat(websocket: WebSocket):
    """Streaming endpoint. Optional ?room= joins that room's shared session."""
    await websocket.accept()
    room_code = (websocket.query_params.get("room") or "").strip().lower()
    room = control._hub().get(room_code) if room_code else None
    if room_code and room is None:
        await websocket.send_json(ErrorEvent(message="Unknown room code").to_wire())
        await websocket.close(code=4404)
        return
    peer_id = None
    call_name = "Guest"
    if room is not None:
        session = sessions.get(room.session_id)
        if session is None:
            session = sessions.create(
                scenario=room.scenario, cast_filter=room.cast or None,
                room_id=sessions.room_id if room.home else room.code,
            )
            room.session_id = session.id
        control._hub().attach(room, websocket)
        call_peer = control._hub().open_call_peer(
            room, websocket, websocket.query_params.get("name"),
        )
        peer_id = call_peer.id
        call_name = call_peer.name

        async def emit(payload, exclude_self: bool = False):
            await control._hub().broadcast(
                room.code, payload, exclude=websocket if exclude_self else None,
            )
    else:
        cast_param = websocket.query_params.get("cast")  # e.g. "alex,elena,rico"
        session = sessions.get_or_create(
            websocket.query_params.get("session_id"),
            scenario=websocket.query_params.get("scenario", "podcast_panel"),
            cast_filter=[c.strip() for c in cast_param.split(",")] if cast_param else None,
        )

        async def emit(payload, exclude_self: bool = False):
            if not exclude_self:
                await websocket.send_json(payload)
    sid = session.id
    await emit(SessionCreatedEvent(
        session_id=sid, scenario=session.scenario,
        recap=session.memory.recap(),
    ).to_wire())
    try:
        blind = session.orchestrator.scenario.blind
        cast_members = _cast_members(session, include_provenance=not blind)
    except ValueError as exc:
        # No keyed speaker yet. Keep the socket up so Settings, a guest, and an
        # outside agent can still use the room.
        logger.warning(f"Session {sid} has no usable speakers: {exc}")
        blind = False
        cast_members = []
    await emit(CastEvent(
        blind=blind,
        agents=cast_members,
    ).to_wire())
    if room is not None and peer_id:
        await websocket.send_json(CallHelloEvent(
            peer_id=peer_id,
            peers=[CallPeerInfo(**row) for row in control._hub().call_roster(room, exclude=peer_id)],
            ice_servers=[IceServer(**row) for row in control.effective_ice_servers()],
        ).to_wire())
        await control._hub().broadcast_call(room, PeerJoinedEvent(
            peer_id=peer_id, name=call_name,
        ).to_wire(), exclude=peer_id)
    if room is not None and room.stage_card is not None:
        await websocket.send_json(room.stage_card)
    logger.info(f"WebSocket connected to session {sid} (blind={blind})")

    owned_turn = None

    async def run_turn(message: dict, user_input: str) -> None:
        agent_content: dict[str, str] = {}
        agent_meta: dict[str, dict] = {}
        try:
            speaker = str(message.get("speaker") or "guest").strip() or "guest"
            panel = session.orchestrator
            if not session.action.current_chat_data.get("conversation"):
                session.action.current_chat_data["title"] = " ".join(user_input.split())[:80]
            session.action.add_message(speaker, user_input, panel.state.phase.value)
            await emit(AckEvent(content=user_input).to_wire())
            await emit(
                {"type": "guest_message", "speaker": speaker, "content": user_input},
                exclude_self=True,
            )
            images = list_images(STAGE_MEDIA_DIR / room.code, room.code) if room else []
            panel_input = user_input
            if images:
                index = ", ".join(f'{image["name"]} ({image["id"]})' for image in images)
                panel_input += f"\n[Stage image library: {index}]"
            draft = room.stage_draft if room else None
            if room is not None:
                room.stage_draft = None
            prepared = None
            if draft and draft[0] is panel and draft[1] == len(panel.engine.conversation_log):
                if draft[2] == _draft_text(user_input) and time.monotonic() < draft[3]:
                    prepared = draft[4]
            stream = (
                panel.engine.run_single_stream(panel_input, speaker, prepared=prepared)
                if message.get("reply_mode") == "single"
                else panel.process_user_input_stream(panel_input, speaker=speaker)
            )
            async for event in stream:
                etype = event.get("type")
                agent_id = (event.get("agent_name") or "").lower()

                if etype == "thinking":
                    agent_meta[agent_id] = {
                        "thinking": event["data"],
                        "agent_role": event.get("agent_role", ""),
                    }
                    await emit(AgentStartEvent(
                        agent_id=agent_id,
                        agent_name=event["agent_name"],
                        agent_role=event.get("agent_role", ""),
                        thinking=event["data"],
                        timestamp=datetime.now().isoformat(),
                    ).to_wire())

                elif etype == "metadata":
                    if agent_id not in agent_meta:
                        agent_meta[agent_id] = {"thinking": "",
                                                "agent_role": event.get("agent_role", "")}
                        await emit(AgentStartEvent(
                            agent_id=agent_id,
                            agent_name=event["agent_name"],
                            agent_role=event.get("agent_role", ""),
                            timestamp=datetime.now().isoformat(),
                        ).to_wire())
                    await emit(AgentMetadataEvent(
                        agent_id=agent_id,
                        signal=event.get("signal", "none"),
                        urgency=event.get("urgency", 1),
                        wants_floor=event.get("wants_floor", False),
                    ).to_wire())

                elif etype == "content_chunk":
                    agent_content[agent_id] = agent_content.get(agent_id, "") + event["data"]
                    await emit(ContentChunkEvent(
                        agent_id=agent_id, chunk=event["data"],
                    ).to_wire())

                elif etype == "done":
                    full = event.get("full_content", "") or agent_content.get(agent_id, "")
                    await emit(AgentDoneEvent(
                        agent_id=agent_id, full_content=full,
                    ).to_wire())
                    card = _stage_card(event.get("stage_card"), event.get("agent_name") or agent_id, images)
                    if card:
                        if room is not None:
                            room.stage_card = card
                        await emit(card)
                    meta = agent_meta.get(agent_id, {})
                    session.action.add_message(
                        agent_id, full, session.orchestrator.state.phase.value,
                        metadata={"thinking": meta.get("thinking", "")},
                    )
                    agent_content.pop(agent_id, None)

                elif etype == "error":
                    await emit(AgentErrorEvent(
                        agent_id=agent_id or "unknown",
                        message=event.get("data", "Unknown error"),
                    ).to_wire())

                elif etype == "agent_removed":
                    await emit(AgentRemovedEvent(
                        agent_id=agent_id,
                        agent_name=event.get("agent_name", ""),
                        reason=event.get("reason", ""),
                    ).to_wire())

                elif etype == "phase":
                    await emit(PhaseChangedEvent(
                        phase=event.get("phase", ""),
                    ).to_wire())

                elif etype == "all_done":
                    session.action.save_current_chat()
                    # Snapshot the transcript now so the background summarizer
                    # captures exactly this show, even if a next one starts.
                    _log_snap = list(panel.get_conversation_log())
                    asyncio.create_task(_safe_update_memory(session, _log_snap))
                    # Blind Panel: reveal provenance after the first landing
                    if panel.scenario.blind and not session.revealed:
                        session.revealed = True
                        await emit(RevealEvent(
                            agents=_cast_members(session, include_provenance=True),
                        ).to_wire())
                    await emit(DoneEvent().to_wire())

        except asyncio.CancelledError:
            session.action.save_current_chat()
            raise
        except Exception as error:
            logger.exception("Error processing user input")
            await emit(ErrorEvent(message=str(error)).to_wire())

    async def interrupt() -> None:
        active = control.active_turns.get(sid)
        if active is None or active.done():
            return
        active.cancel()
        await asyncio.gather(active, return_exceptions=True)
        await emit({"type": "turn_interrupted"})

    try:
        while True:
            message = json.loads(await websocket.receive_text())
            if not isinstance(message, dict):
                continue
            if await _handle_call(room, peer_id, message):
                continue
            if message.get("type") == "interrupt":
                try:
                    require_local_admin(websocket)
                except HTTPException:
                    continue
                await interrupt()
                continue
            user_input = message.get("content")
            if not isinstance(user_input, str) or not user_input.strip():
                continue
            active = control.active_turns.get(sid)
            if active and not active.done():
                await websocket.send_json(ErrorEvent(message="The panel is already replying.").to_wire())
                continue
            owned_turn = asyncio.create_task(run_turn(message, user_input))
            control.active_turns[sid] = owned_turn
            owned_turn.add_done_callback(
                lambda completed: control.active_turns.pop(sid, None) if control.active_turns.get(sid) is completed else None
            )

    except WebSocketDisconnect:
        logger.info(f"WebSocket disconnected from session {sid}")
        if room is not None:
            await _drop_call_peer(room, websocket, peer_id)
        else:
            sessions.close(sid)
    except Exception:
        logger.exception("WebSocket error")
        if room is not None:
            await _drop_call_peer(room, websocket, peer_id)
        else:
            sessions.close(sid)

    finally:
        if owned_turn and not owned_turn.done():
            owned_turn.cancel()
            await asyncio.gather(owned_turn, return_exceptions=True)
            if room is not None:
                await emit({"type": "turn_interrupted"})


async def _handle_call(room, peer_id: Optional[str], message: dict) -> bool:
    """Relay a call signal or presence update. Returns True when the message was a call message."""
    if room is None or not peer_id:
        return message.get("type") in ("webrtc_signal", "call_state")
    kind = message.get("type")
    if kind == "webrtc_signal":
        relay = control.sanitize_signal(peer_id, message)
        if relay is not None:
            target, payload = relay
            await control._hub().send_call_peer(room, target, payload)
        return True
    if kind == "call_state":
        peer = room.call_peers.get(peer_id)
        if peer is None:
            return True
        if isinstance(message.get("name"), str):
            peer.name = control.clean_call_name(message.get("name"))
        peer.mic = bool(message.get("mic"))
        peer.camera = bool(message.get("camera"))
        peer.in_call = bool(message.get("in_call"))
        await control._hub().broadcast_call(room, PeerStateEvent(
            peer_id=peer.id,
            name=peer.name,
            mic=peer.mic,
            camera=peer.camera,
            in_call=peer.in_call,
        ).to_wire(), exclude=peer.id)
        return True
    return False


async def _drop_call_peer(room, websocket, peer_id: Optional[str]) -> None:
    control._hub().detach(room, websocket)
    if not peer_id or peer_id not in room.call_peers:
        return
    control._hub().drop_call_peer(room, peer_id)
    await control._hub().broadcast_call(room, PeerLeftEvent(peer_id=peer_id).to_wire())


@app.post("/reset", dependencies=[Depends(require_local_admin)])
async def reset_session(session_id: Optional[str] = None):
    session_id = session_id or control.ensure_room().session_id
    session = sessions.get(session_id)
    if session is None:
        raise HTTPException(status_code=404, detail="Session not found")
    control.require_idle(session_id)
    session.reset()
    return {"status": "ok", "message": f"Session {session_id} reset"}


@app.post("/api-keys", dependencies=[Depends(require_local_admin)])
async def update_api_keys(keys: ApiKeysUpdate):
    """Persist provider keys before applying them to sessions."""
    updates = {
        name: value.strip()
        for field, name in KEY_ENV_NAMES.items()
        if (value := getattr(keys, field)) and value.strip()
    }
    if updates:
        stored = sessions.default_keystore
        persisted = {name: stored.get(name) for name in stored.known_names()}
        _persist_keys({**persisted, **updates})
        sessions.set_keys(updates)
    return {
        "status": "ok",
        "message": "API keys applied to new and existing sessions",
        "keys_provided": {field: name in updates for field, name in KEY_ENV_NAMES.items()},
    }


@app.delete("/api-keys", dependencies=[Depends(require_local_admin)])
async def clear_api_keys():
    """Forget UI-supplied keys in new and active sessions."""
    _persist_keys({})
    sessions.clear_keys()
    return {"status": "ok", "message": "Saved API keys cleared"}


VALID_AGENT_IDS = {"alex", "pat", "elena", "rico", "leo"}


class PersonaUpdate(BaseModel):
    """Rename a persona (display name flows into its voice and prompts)."""
    agent_id: str
    display_name: Optional[str] = None


class AvatarPrompt(BaseModel):
    prompt: str


def _require_agent_id(agent_id: str) -> str:
    agent_id = agent_id.lower()
    if agent_id not in VALID_AGENT_IDS:
        raise HTTPException(status_code=404, detail=f"Unknown agent '{agent_id}'")
    return agent_id


@app.post("/personas")
async def update_persona(update: PersonaUpdate):
    agent_id = _require_agent_id(update.agent_id)
    name = (update.display_name or "").strip()
    if name and (len(name) > 24 or not name.replace(" ", "").isalnum()):
        raise HTTPException(status_code=422,
                            detail="Names: 1-24 alphanumeric characters")
    sessions.set_persona(agent_id, display_name=name.title() if name else "")
    return {"status": "ok", "agent_id": agent_id, "display_name": name.title() or None}


@app.post("/personas/{agent_id}/avatar")
async def upload_avatar(agent_id: str, file: UploadFile):
    """Attach a user-supplied image as the persona's avatar."""
    agent_id = _require_agent_id(agent_id)
    if file.content_type not in ("image/png", "image/jpeg", "image/webp"):
        raise HTTPException(status_code=422, detail="PNG, JPEG, or WebP only")
    data = await file.read()
    if len(data) > 5 * 1024 * 1024:
        raise HTTPException(status_code=422, detail="Max 5MB")
    ext = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}[file.content_type]
    path = AVATARS_DIR / f"{agent_id}.{ext}"
    for old in AVATARS_DIR.glob(f"{agent_id}.*"):
        old.unlink()
    path.write_bytes(data)
    url = f"/avatars/{path.name}?v={int(datetime.now().timestamp())}"
    sessions.set_persona(agent_id, avatar_url=url)
    return {"status": "ok", "agent_id": agent_id, "avatar_url": url}


@app.post("/personas/{agent_id}/avatar/generate")
async def generate_avatar(agent_id: str, body: AvatarPrompt):
    """Generate an avatar from a text prompt (xAI image API, needs XAI key)."""
    agent_id = _require_agent_id(agent_id)
    xai_key = sessions.default_keystore.get("XAI_API_KEY")
    if not xai_key:
        raise HTTPException(status_code=400,
                            detail="Avatar generation needs an xAI API key")
    from openai import AsyncOpenAI
    client = AsyncOpenAI(api_key=xai_key, base_url="https://api.x.ai/v1")
    try:
        result = await client.images.generate(
            model=os.getenv("XAI_IMAGE_MODEL", "grok-2-image"),
            prompt=f"Portrait avatar for an AI talk-show panelist: {body.prompt}. "
                   f"Head-and-shoulders, clean background, expressive.",
            response_format="b64_json",
        )
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Image generation failed: {e}")
    import base64
    path = AVATARS_DIR / f"{agent_id}.png"
    for old in AVATARS_DIR.glob(f"{agent_id}.*"):
        old.unlink()
    path.write_bytes(base64.b64decode(result.data[0].b64_json))
    url = f"/avatars/{agent_id}.png?v={int(datetime.now().timestamp())}"
    sessions.set_persona(agent_id, avatar_url=url)
    return {"status": "ok", "agent_id": agent_id, "avatar_url": url}


@app.delete("/personas/{agent_id}")
async def reset_persona(agent_id: str):
    """Restore the default name and avatar."""
    agent_id = _require_agent_id(agent_id)
    for old in AVATARS_DIR.glob(f"{agent_id}.*"):
        old.unlink()
    existed = sessions.clear_persona(agent_id)
    return {"status": "ok", "removed": existed}


class PersonaTuning(BaseModel):
    """Set how a persona's traits are governed.

    mode: default | user | self_tune. In user mode, `overlay` is the operator-
    authored trait/stance text. In self_tune mode the persona proposes its own
    adjustments after each show, which the operator approves.
    """
    mode: Optional[str] = None
    overlay: Optional[str] = None


class ProposalDecision(BaseModel):
    approve: bool


@app.get("/personas/tuning")
async def get_persona_tuning():
    """Per-persona tuning state (mode, active overlay, pending proposal)."""
    return {"tuning": sessions.persona_tuning_state()}


@app.post("/personas/{agent_id}/tuning")
async def set_persona_tuning(agent_id: str, body: PersonaTuning):
    agent_id = _require_agent_id(agent_id)
    if sessions.memory_store is None:
        raise HTTPException(status_code=400, detail="Season memory is disabled")
    if body.mode is not None and body.mode not in ("default", "user", "self_tune"):
        raise HTTPException(status_code=422, detail="mode: default|user|self_tune")
    overlay = None if body.overlay is None else body.overlay.strip()[:600]
    try:
        ok = await sessions.set_persona_tuning(agent_id, mode=body.mode, overlay=overlay)
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    if not ok:
        raise HTTPException(status_code=409, detail="Memory changed underneath; retry")
    return {"status": "ok", "agent_id": agent_id,
            "tuning": sessions.persona_tuning_state().get(agent_id)}


@app.post("/personas/{agent_id}/tuning/resolve")
async def resolve_persona_tuning(agent_id: str, body: ProposalDecision):
    """Approve (proposal becomes the active overlay) or reject a self-tune proposal."""
    agent_id = _require_agent_id(agent_id)
    if sessions.memory_store is None:
        raise HTTPException(status_code=400, detail="Season memory is disabled")
    resolved = await sessions.resolve_persona_proposal(agent_id, body.approve)
    if not resolved:
        raise HTTPException(status_code=404, detail="No pending proposal for this persona")
    return {"status": "ok", "agent_id": agent_id, "approved": body.approve,
            "tuning": sessions.persona_tuning_state().get(agent_id)}


@app.post("/auth/{provider}/start", dependencies=[Depends(require_local_admin)])
async def oauth_start(provider: str):
    """Begin subscription sign-in. Returns the user code + verification URL to
    display; the browser polls /auth/{provider}/poll until approved.

    OpenAI's Codex path is best-effort and may violate OpenAI ToS (see docs);
    the UI surfaces this. xAI is soft-endorsed for the shared-client pattern.
    """
    if provider not in ("xai", "openai"):
        raise HTTPException(status_code=404, detail="Unknown provider")
    async with _login_locks[provider]:
        # Reuse an in-flight, unexpired login instead of racing two device codes
        # (two tabs would otherwise get different codes and neither completes).
        existing = _pending_logins.get(provider)
        if existing and not existing.done and time.time() < existing.expires_at:
            pending = existing
        else:
            try:
                pending = await tokens.begin_login(provider)
            except OAuthError as e:
                raise HTTPException(status_code=502, detail=str(e))
            _pending_logins[provider] = pending
    return {
        "provider": provider,
        "user_code": pending.extra.get("user_code"),
        "verification_uri": pending.extra.get("verification_uri"),
        "interval": pending.interval,
        "expires_in": int(pending.expires_at - datetime.now().timestamp()),
    }


@app.post("/auth/{provider}/poll", dependencies=[Depends(require_local_admin)])
async def oauth_poll(provider: str):
    """One poll step. Returns {status: pending|complete|denied|expired}."""
    pending = _pending_logins.get(provider)
    if pending is None:
        raise HTTPException(status_code=409, detail="No login in progress")
    try:
        done = await tokens.poll_login(pending)
    except AuthorizationDenied as e:
        _pending_logins.pop(provider, None)
        return {"status": "expired" if "expired" in str(e) else "denied"}
    except OAuthError as e:
        _pending_logins.pop(provider, None)
        raise HTTPException(status_code=502, detail=str(e))
    if done:
        _pending_logins.pop(provider, None)
        _persist_tokens()
        return {"status": "complete", "account": tokens.status(provider)}
    return {"status": "pending", "interval": pending.interval}


@app.get("/auth/status")
async def oauth_status():
    """Which subscription logins are active (no token material returned)."""
    return {p: tokens.status(p) for p in ("xai", "openai")}


@app.post("/auth/{provider}/logout", dependencies=[Depends(require_local_admin)])
async def oauth_logout(provider: str):
    existed = tokens.logout(provider)
    # drop any personas backed by this provider
    for agent_id, prov in list(sessions.oauth_overrides.items()):
        if prov == provider:
            sessions.set_oauth_backing(agent_id, None)
    _persist_tokens()
    control.save_subscription_backing()
    return {"status": "ok", "was_signed_in": existed}


@app.post("/personas/backing", dependencies=[Depends(require_local_admin)])
async def set_persona_backing(backing: OAuthBacking):
    """Point a persona at a subscription login, or clear it (provider=null)."""
    agent_id = _require_agent_id(backing.agent_id)
    if backing.provider and backing.provider not in ("xai", "openai"):
        raise HTTPException(status_code=422, detail="provider must be xai/openai/null")
    if backing.provider and not tokens.is_signed_in(backing.provider):
        raise HTTPException(status_code=400,
                            detail=f"Not signed in to {backing.provider}")
    sessions.set_oauth_backing(agent_id, backing.provider)
    control.save_subscription_backing()
    return {"status": "ok", "agent_id": agent_id, "provider": backing.provider}


@app.post("/providers", dependencies=[Depends(require_local_admin)])
async def set_provider_override(override: ProviderOverride):
    """Point a persona at a custom OpenAI-compatible endpoint (OpenRouter,
    Ollama, LM Studio, a personal gateway...). Key values are never echoed."""
    sessions.set_provider_override(
        override.agent_id.lower(), override.base_url,
        override.model_name, override.api_key or "",
    )
    logger.info(f"Provider override set for {override.agent_id}: "
                f"{override.base_url} / {override.model_name}")
    return {"status": "ok", "agent_id": override.agent_id.lower()}


@app.delete("/providers/{agent_id}", dependencies=[Depends(require_local_admin)])
async def clear_provider_override(agent_id: str):
    existed = sessions.clear_provider_override(agent_id.lower())
    return {"status": "ok", "removed": existed}


class LocalModelLoad(BaseModel):
    path: str


class LocalModelAssignment(BaseModel):
    agents: list[str]


def _local_model_status() -> dict:
    return {**local_model.status(), "agents": list(sessions.local_provider_overrides)}


@app.get("/local-model", dependencies=[Depends(require_local_admin)])
async def get_local_model():
    return _local_model_status()


@app.get("/local-model/files", dependencies=[Depends(require_local_admin)])
async def local_model_files(directory: str | None = None):
    try:
        return browse_models(directory)
    except (ValueError, OSError, RuntimeError) as error:
        raise HTTPException(status_code=400, detail=str(error)) from error


@app.post("/local-model", status_code=202, dependencies=[Depends(require_local_admin)])
async def load_local_model(body: LocalModelLoad):
    try:
        local_model.load(model_file(body.path))
    except (ValueError, OSError, RuntimeError) as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
    return _local_model_status()


@app.put("/local-model/agents", dependencies=[Depends(require_local_admin)])
async def assign_local_model(body: LocalModelAssignment):
    ids = list(dict.fromkeys(_require_agent_id(agent_id) for agent_id in body.agents))
    try:
        sessions.assign_local_provider(ids, local_model.provider() if ids else None)
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    return _local_model_status()


@app.delete("/local-model", dependencies=[Depends(require_local_admin)])
async def stop_local_model():
    await local_model.stop()
    return _local_model_status()


def _stage_card(raw, speaker: str, images: list[dict] | None = None) -> dict | None:
    if not isinstance(raw, dict) or not isinstance(raw.get("title"), str):
        return None
    title = raw["title"].strip()[:80]
    if not title:
        return None
    rows = raw.get("items")
    items = [row.strip()[:160] for row in rows[:3] if isinstance(row, str) and row.strip()] if isinstance(rows, list) else []
    image = next((item for item in (images or []) if item["id"] == raw.get("image_id")), None)
    prompt = raw.get("image_prompt")
    prompt = prompt.strip()[:500] if isinstance(prompt, str) else ""
    if not (items or image or prompt):
        return None
    card = {"type": "stage_card", "speaker": speaker[:80], "title": title, "items": items}
    if prompt and not image:
        card["image_prompt"] = prompt
    if image:
        card["image"] = image
        focus = raw.get("focus")
        if isinstance(focus, str) and focus in FOCUS_REGIONS:
            card["focus"] = focus
    return card


@app.get("/stage/assets", dependencies=[Depends(require_local_admin)])
async def stage_assets():
    room = control.ensure_room()
    return list_images(STAGE_MEDIA_DIR / room.code, room.code)


@app.post("/stage/assets", dependencies=[Depends(require_local_admin)])
async def add_stage_asset(file: UploadFile):
    room = control.ensure_room()
    data = await file.read(MAX_IMAGE_BYTES + 1)
    asset = save_image(STAGE_MEDIA_DIR / room.code, file.filename or "image", data)
    return next(item for item in list_images(STAGE_MEDIA_DIR / room.code, room.code) if item["id"] == asset)


class StageImagePrompt(BaseModel):
    prompt: str = Field(min_length=1, max_length=500)


@app.post("/stage/assets/generate", dependencies=[Depends(require_local_admin)])
async def generate_stage_image(body: StageImagePrompt):
    key = sessions.default_keystore.get("OPENAI_API_KEY")
    if not key:
        raise HTTPException(status_code=409, detail="Add an OpenAI API key to generate a stage image.")
    room = control.ensure_room()
    directory = STAGE_MEDIA_DIR / room.code
    if len(list_images(directory, room.code)) >= 12:
        raise HTTPException(status_code=409, detail="The stage library is full.")
    from openai import AsyncOpenAI, OpenAIError

    try:
        async with AsyncOpenAI(api_key=key, timeout=90, max_retries=0) as client:
            result = await client.images.generate(
                model="gpt-image-2.5-flare", prompt=body.prompt, size="1024x1024",
                output_format="jpeg", output_compression=80, n=1,
            )
        encoded = result.data[0].b64_json if result.data else None
        if not encoded:
            raise HTTPException(status_code=502, detail="The image provider returned no image.")
        asset = save_image(directory, f"{body.prompt[:48]}.jpg", base64.b64decode(encoded, validate=True))
    except (OpenAIError, ValueError) as error:
        logger.warning("Stage image generation failed: %s", type(error).__name__)
        raise HTTPException(status_code=502, detail="Could not generate a stage image. Check your OpenAI API access.") from error
    return next(item for item in list_images(directory, room.code) if item["id"] == asset)


@app.get("/stage/assets/{code}/{asset}")
async def stage_asset(code: str, asset: str):
    room = control._hub().get(code)
    if room is None or not ASSET_NAME.fullmatch(asset):
        raise HTTPException(status_code=404)
    path = STAGE_MEDIA_DIR / room.code / asset
    if not path.is_file():
        raise HTTPException(status_code=404)
    return FileResponse(path, media_type=IMAGE_TYPES[path.suffix[1:]],
                        headers={"X-Content-Type-Options": "nosniff"})


class StageImage(BaseModel):
    image_id: str = Field(max_length=80)
    focus: str | None = Field(default=None, max_length=20)


@app.put("/stage/card", dependencies=[Depends(require_local_admin)])
async def show_stage_image(body: StageImage):
    room = control.ensure_room()
    images = list_images(STAGE_MEDIA_DIR / room.code, room.code)
    image = next((item for item in images if item["id"] == body.image_id), None)
    if image is None:
        raise HTTPException(status_code=404, detail="That image is not in this room’s library.")
    card = _stage_card({"title": image["name"], "image_id": body.image_id, "focus": body.focus}, "Host", images)
    room.stage_card = card
    await control._hub().broadcast(room.code, card)
    return card


@app.delete("/stage/card", dependencies=[Depends(require_local_admin)])
async def clear_stage_card():
    room = control.ensure_room()
    room.stage_card = None
    await control._hub().broadcast(room.code, {"type": "stage_card_cleared"})
    return {"status": "ok"}


class AgentSpeech(BaseModel):
    agent: str = Field(max_length=80)
    text: str = Field(min_length=1, max_length=4000)
    share: bool = False


WORKSPACE_FILE = DATA_ROOT / "workspace.json"


@app.get("/workspace", dependencies=[Depends(require_local_admin)])
def get_workspace():
    return read_workspace(WORKSPACE_FILE)


@app.put("/workspace", dependencies=[Depends(require_local_admin)])
def set_workspace(workspace: Workspace):
    write_workspace(WORKSPACE_FILE, workspace)
    return workspace


class WorkspaceRequest(BaseModel):
    instruction: str = Field(min_length=1, max_length=1000)
    workspace: Workspace


@app.post("/workspace/propose", dependencies=[Depends(require_local_admin)])
async def propose_workspace(body: WorkspaceRequest) -> Workspace:
    session = sessions.get(control.ensure_room().session_id)
    try:
        engine = session.orchestrator.engine
        agent = engine.agents[engine.single_speaker()]
    except (AttributeError, KeyError, StopIteration, ValueError) as error:
        raise HTTPException(status_code=409, detail="Connect a model to describe workspace changes, or use the manual controls.") from error
    schema = json.dumps(Workspace.model_json_schema())
    prompt = (
        "Translate the user's toolbar request to a workspace layout. Return only a JSON object "
        "matching the schema. Preserve settings the user did not ask to change. Order is the visual "
        "left-to-right order. Hidden controls can be shown again. Never remove controls from order. "
        "Recording must stay visible. Only toolbar order and visibility are supported. If the request has no supported changes, "
        "return the current layout. Schema: " + schema
    )
    try:
        raw = await asyncio.wait_for(agent.provider.generate(prompt, [{
            "role": "user",
            "content": json.dumps({"current": body.workspace.model_dump(), "request": body.instruction}),
        }]), timeout=20)
        candidate = raw.strip()
        if candidate.startswith("```") and candidate.endswith("```"):
            candidate = candidate.partition("\n")[2][:-3].strip()
        return Workspace.model_validate_json(candidate)
    except Exception as error:
        logger.info("Workspace proposal failed: %s", type(error).__name__)
        raise HTTPException(status_code=502, detail="The model did not return a valid workspace. Try a shorter instruction or use the manual controls.") from error


def _draft_text(text: str) -> str:
    return " ".join(text.strip().rstrip(".?!").split())


class VoiceDraft(BaseModel):
    partial: str = Field(min_length=35, max_length=1500)


@app.post("/voice-draft", dependencies=[Depends(require_local_admin)])
async def prepare_voice_draft(body: VoiceDraft):
    room = control.ensure_room()
    session = sessions.get(room.session_id)
    active = control.active_turns.get(room.session_id)
    if session is None or room.drafting or (active and not active.done()):
        return {"prepared": False}
    room.drafting = True
    room.stage_draft = None
    try:
        panel = session.orchestrator
        engine = panel.engine
        length = len(engine.conversation_log)
        agent = engine.agents[engine.single_speaker()]
        partial = _draft_text(body.partial)
        messages = [*agent.get_context_messages(), {"role": "user", "content": f"[Host]: {partial}"}]
        raw = await asyncio.wait_for(agent.provider.generate(agent.system_prompt, messages), timeout=15)
        answer = agent._parse_response(raw).get("content")
        if isinstance(answer, str) and answer.strip() and len(engine.conversation_log) == length:
            room.stage_draft = (panel, length, partial, time.monotonic() + 20, answer)
            return {"prepared": True}
    except Exception as error:
        logger.info("Could not prepare an early voice draft: %s", type(error).__name__)
    finally:
        room.drafting = False
    return {"prepared": False}


@app.websocket("/ws/live-mic")
async def live_mic(websocket: WebSocket):
    await relay_microphone(websocket, sessions.default_keystore.get("OPENAI_API_KEY"))


@app.get("/stage/audio/{code}/{audio_id}")
async def shared_agent_audio(code: str, audio_id: str):
    room = control._hub().get(code)
    audio = room.stage_audio.get(audio_id) if room else None
    if audio is None:
        raise HTTPException(status_code=404)
    return Response(audio, media_type="audio/mpeg", headers={"Cache-Control": "no-store"})


@app.post("/agent-speech", dependencies=[Depends(require_local_admin)])
async def agent_speech(body: AgentSpeech):
    key = sessions.default_keystore.get("OPENAI_API_KEY")
    if not key:
        raise HTTPException(status_code=409, detail="Add an OpenAI API key in Settings to use agent voices.")
    from openai import AsyncOpenAI, OpenAIError

    voices = {"alex": "alloy", "pat": "nova", "elena": "sage", "rico": "onyx", "leo": "echo"}
    try:
        async with AsyncOpenAI(api_key=key, timeout=30, max_retries=0) as client:
            speech = await client.audio.speech.create(
                model="gpt-4o-mini-tts",
                voice=voices.get(body.agent.lower(), "alloy"),
                input=body.text,
                response_format="mp3",
            )
    except OpenAIError as error:
        logger.warning("Agent speech request failed: %s", type(error).__name__)
        raise HTTPException(status_code=502, detail="Could not generate agent audio. Check your OpenAI API access.") from error
    audio = speech.content
    if body.share:
        room = control.ensure_room()
        audio_id = secrets.token_urlsafe(12)
        room.stage_audio[audio_id] = audio
        while len(room.stage_audio) > 8:
            del room.stage_audio[next(iter(room.stage_audio))]
        await control._hub().broadcast(room.code, {"type": "agent_audio", "url": f"/stage/audio/{room.code}/{audio_id}"})
    return Response(audio, media_type="audio/mpeg", headers={"Cache-Control": "no-store"})


@app.get("/memory")
async def get_memory():
    """What the room remembers (guest facts, past shows, per-persona notes)."""
    mem = memory.load(sessions.room_id)
    return mem.to_dict()


@app.delete("/memory")
async def clear_memory():
    """Wipe the room's season memory — the cast forgets you (Amnesia Night)."""
    existed = memory.clear(sessions.room_id)
    # refresh any live sessions so they rebuild without the old brief
    for s in list(sessions._sessions.values()):
        if s.room_id != sessions.room_id:
            continue
        s.memory = memory.load(sessions.room_id)
        if s.started:
            s.rebuild()
    return {"status": "ok", "cleared": existed}


@app.get("/api-keys/status")
async def api_keys_status():
    """Which providers have a usable key server-side (UI-supplied or env).

    Booleans only — key values are never returned. Lets the frontend show
    correct state after a reload now that keys aren't persisted in the browser.
    """
    return {
        field_name: bool(sessions.default_keystore.get(env_name))
        for field_name, env_name in KEY_ENV_NAMES.items()
    }


# Packaged show UI (static Next export) — registered last so API routes win.
if UI_DIR and UI_DIR.exists() and (UI_DIR / "index.html").exists():
    next_assets = UI_DIR / "_next"
    if next_assets.exists():
        app.mount("/_next", StaticFiles(directory=next_assets), name="next_assets")

    @app.get("/{full_path:path}")
    async def packaged_ui(full_path: str):
        from fastapi.responses import FileResponse
        if full_path:
            candidate = (UI_DIR / full_path).resolve()
            try:
                candidate.relative_to(UI_DIR.resolve())
            except ValueError:
                raise HTTPException(status_code=404, detail="Not found")
            if candidate.is_file():
                return FileResponse(candidate)
        return FileResponse(UI_DIR / "index.html")


if __name__ == "__main__":
    import uvicorn
    # Localhost only: this server holds API keys and has no auth.
    uvicorn.run(app, host="127.0.0.1", port=8000, log_level="info")
