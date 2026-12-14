"""Shared control plane: settings, memory folder, rooms, and outside seats.

Settings, the `orchestra` command, and the MCP server all call these routes.
A room is one show. Built-in hosts sit in the cast. A human or an outside
agent is an extra seat that speaks by posting a turn when the floor is theirs.
"""

from __future__ import annotations

import asyncio
import json
import os
import secrets
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field

from conductor import updates as update_check

BUILTIN_SEATS = ("alex", "pat", "elena", "rico", "leo")
SCENARIOS = ("podcast_panel", "blind_panel", "chat_1on1")

from conductor.local_admin import require_local_admin

router = APIRouter()
active_turns: dict[str, asyncio.Task] = {}
_state: dict = {"sessions": None, "memory": None, "hub": None, "saved": {}}


def _root() -> Path:
    return Path(__file__).resolve().parents[2]


def _control_path() -> Path:
    return Path(os.getenv("ORCHESTRA_CONTROL_FILE", _root() / "control.json"))


@dataclass
class Seat:
    id: str
    name: str
    kind: str  # builtin | human | external
    owner: str
    model_name: str = ""


@dataclass
class Participant:
    id: str
    name: str
    token: str


@dataclass
class CallPeer:
    """A browser attached to the room. Media goes peer to peer; this only introduces them."""

    id: str
    name: str
    websocket: object
    mic: bool = False
    camera: bool = False
    in_call: bool = False

    def info(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "mic": self.mic,
            "camera": self.camera,
            "in_call": self.in_call,
        }


@dataclass
class Room:
    code: str
    session_id: str
    host_token: str
    scenario: str = "podcast_panel"
    cast: list[str] = field(default_factory=list)
    participants: dict[str, Participant] = field(default_factory=dict)
    seats: dict[str, Seat] = field(default_factory=dict)
    floor_seat: Optional[str] = None
    sockets: list = field(default_factory=list)
    call_peers: dict[str, CallPeer] = field(default_factory=dict)
    home: bool = False
    stage_card: dict | None = None
    stage_draft: tuple | None = None
    drafting: bool = False
    stage_audio: dict[str, bytes] = field(default_factory=dict)

    def public(self, include_host_token: bool = False) -> dict:
        body = {
            "code": self.code,
            "session_id": self.session_id,
            "scenario": self.scenario,
            "cast": list(self.cast),
            "floor_seat": self.floor_seat,
            "participants": [
                {"id": p.id, "name": p.name} for p in self.participants.values()
            ],
            "seats": [
                {
                    "id": s.id,
                    "name": s.name,
                    "kind": s.kind,
                    "owner": s.owner,
                    "model_name": s.model_name,
                }
                for s in self.seats.values()
            ],
        }
        if include_host_token:
            body["host_token"] = self.host_token
        return body


class RoomHub:
    def __init__(self):
        self.rooms: dict[str, Room] = {}
        self.home_code: Optional[str] = None

    def get(self, code: str) -> Optional[Room]:
        return self.rooms.get((code or "").strip().lower())

    def attach(self, room: Room, websocket) -> None:
        if websocket not in room.sockets:
            room.sockets.append(websocket)

    def detach(self, room: Room, websocket) -> None:
        if websocket in room.sockets:
            room.sockets.remove(websocket)

    async def broadcast(self, code: str, payload: dict, exclude=None) -> None:
        room = self.get(code)
        if room is None:
            return
        dead = []
        for socket in list(room.sockets):
            if socket is exclude:
                continue
            try:
                await socket.send_json(payload)
            except Exception:
                dead.append(socket)
        for socket in dead:
            self.detach(room, socket)

    def open_call_peer(self, room: Room, websocket, name: str) -> CallPeer:
        peer = CallPeer(id=secrets.token_hex(8), name=clean_call_name(name), websocket=websocket)
        room.call_peers[peer.id] = peer
        return peer

    def drop_call_peer(self, room: Room, peer_id: str) -> None:
        room.call_peers.pop(peer_id, None)

    def call_roster(self, room: Room, exclude: Optional[str] = None) -> list[dict]:
        return [peer.info() for peer in room.call_peers.values() if peer.id != exclude]

    async def send_call_peer(self, room: Room, peer_id: str, payload: dict) -> bool:
        peer = room.call_peers.get(peer_id)
        if peer is None:
            return False
        try:
            await peer.websocket.send_json(payload)
        except Exception:
            self.drop_call_peer(room, peer_id)
            return False
        return True

    async def broadcast_call(self, room: Room, payload: dict, exclude: Optional[str] = None) -> None:
        dead = []
        for peer in list(room.call_peers.values()):
            if peer.id == exclude:
                continue
            try:
                await peer.websocket.send_json(payload)
            except Exception:
                dead.append(peer.id)
        for peer_id in dead:
            self.drop_call_peer(room, peer_id)


DEFAULT_ICE_URLS = (
    "stun:stun.l.google.com:19302",
    "stun:stun.cloudflare.com:3478",
)
_ICE_URL_CHARS = set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.-[]:%?=&")


def _ice_url_ok(url: str) -> bool:
    scheme, _, rest = url.partition(":")
    if scheme not in {"stun", "stuns", "turn", "turns"} or not rest or len(url) > 200:
        return False
    return all(char in _ICE_URL_CHARS for char in rest)


def parse_ice_lines(raw: str) -> list[dict]:
    """Lines of `stun:host:port` or `turn:host:port username password`."""
    servers = []
    for line in (raw or "").replace(",", "\n").splitlines():
        parts = line.split()
        if not parts or not _ice_url_ok(parts[0]):
            continue
        entry = {"urls": parts[0]}
        if parts[0].startswith("turn") and len(parts) >= 3:
            username, credential = parts[1], parts[2]
            if len(username) <= 80 and len(credential) <= 120:
                entry["username"] = username
                entry["credential"] = credential
        servers.append(entry)
        if len(servers) >= 8:
            break
    return servers


def effective_ice_servers() -> list[dict]:
    """The host's relay list, or the public introductions when none is set."""
    saved = (_state.get("saved") or {}).get("ice_servers")
    raw = saved if isinstance(saved, str) and saved.strip() else os.getenv("ORCHESTRA_ICE_SERVERS", "")
    parsed = parse_ice_lines(raw)
    if parsed:
        return parsed
    return [{"urls": url} for url in DEFAULT_ICE_URLS]


def clean_call_name(name: Optional[str]) -> str:
    cleaned = " ".join(str(name or "").split())[:24]
    if not cleaned or not cleaned.replace(" ", "").isalnum():
        return "Guest"
    return cleaned


def sanitize_signal(sender: str, message: dict) -> Optional[tuple[str, dict]]:
    """Return (target peer id, wire payload) or None when the signal is unusable."""
    kind = message.get("kind")
    target = message.get("to")
    if kind not in ("offer", "answer", "ice"):
        return None
    if not isinstance(target, str) or not target or target == sender or len(target) > 64:
        return None
    if kind in ("offer", "answer"):
        sdp = message.get("sdp")
        if not isinstance(sdp, dict):
            return None
        sdp_type = sdp.get("type")
        sdp_text = sdp.get("sdp")
        if sdp_type not in ("offer", "answer") or not isinstance(sdp_text, str):
            return None
        if len(sdp_text) > 32000 or "\x00" in sdp_text:
            return None
        return target, {
            "type": "webrtc_signal",
            "from_peer": sender,
            "kind": kind,
            "sdp": {"type": sdp_type, "sdp": sdp_text},
        }
    candidate = message.get("candidate")
    if not isinstance(candidate, dict):
        return None
    cand = candidate.get("candidate")
    if not isinstance(cand, str) or not cand or len(cand) > 2000 or "\x00" in cand:
        return None
    ice: dict = {"candidate": cand}
    mid = candidate.get("sdpMid")
    if isinstance(mid, str) and len(mid) <= 32:
        ice["sdpMid"] = mid
    index = candidate.get("sdpMLineIndex")
    if isinstance(index, int) and not isinstance(index, bool) and 0 <= index <= 64:
        ice["sdpMLineIndex"] = index
    return target, {
        "type": "webrtc_signal",
        "from_peer": sender,
        "kind": "ice",
        "candidate": ice,
    }


def bind(sessions, memory) -> None:
    _state["sessions"] = sessions
    _state["memory"] = memory
    _state["hub"] = RoomHub()
    _load()


def _sessions():
    return _state["sessions"]


def _memory():
    return _state["memory"]


def _hub() -> RoomHub:
    return _state["hub"]


def _load() -> None:
    path = _control_path()
    if not path.exists():
        _state["saved"] = {}
        return
    try:
        data = json.loads(path.read_text())
    except Exception:
        data = {}
    if not isinstance(data, dict):
        data = {}
    _state["saved"] = data
    overrides = data.get("model_overrides") or {}
    if isinstance(overrides, dict):
        for agent_id, slot in overrides.items():
            if agent_id in BUILTIN_SEATS and isinstance(slot, dict):
                _sessions().model_overrides[agent_id] = {
                    "model_name": str(slot.get("model_name") or ""),
                    "max_tokens": slot.get("max_tokens"),
                }
    memory_dir = data.get("memory_dir")
    if isinstance(memory_dir, str) and memory_dir.strip():
        _memory().relocate(memory_dir)


def restore_subscription_backing() -> None:
    store = _sessions()
    saved = _state["saved"].get("oauth_overrides") or {}
    if store.token_store is not None and isinstance(saved, dict):
        for agent_id, provider in saved.items():
            if agent_id in BUILTIN_SEATS and provider in ("openai", "xai") and store.token_store.is_signed_in(provider):
                store.set_oauth_backing(agent_id, provider)


def save_subscription_backing() -> None:
    _save()


def _save() -> None:
    hub = _hub()
    home = hub.rooms.get(hub.home_code or "")
    saved = dict(_state.get("saved") or {})
    saved["model_overrides"] = _sessions().model_overrides
    saved["oauth_overrides"] = _sessions().oauth_overrides
    saved["memory_dir"] = str(_memory()._dir)
    if home is not None:
        saved.update({
            "room_code": home.code,
            "host_token": home.host_token,
            "scenario": home.scenario,
            "cast": home.cast,
            "public_url": saved.get("public_url") or "http://127.0.0.1:8000",
            "participants": [
                {"id": p.id, "name": p.name, "token": p.token}
                for p in home.participants.values()
            ],
            "seats": [
                {
                    "id": s.id, "name": s.name, "kind": s.kind,
                    "owner": s.owner, "model_name": s.model_name,
                }
                for s in home.seats.values()
            ],
        })
    path = _control_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as handle:
        handle.write(json.dumps(saved, indent=2))
    os.replace(tmp, path)
    _state["saved"] = saved


def _fresh_id(prefix: str) -> str:
    return f"{prefix}_{secrets.token_hex(3)}"


def _clean_name(name: str) -> str:
    cleaned = " ".join((name or "").split())
    if not cleaned or len(cleaned) > 24 or not cleaned.replace(" ", "").isalnum():
        raise HTTPException(status_code=422, detail="Names: 1-24 letters, numbers, and spaces")
    return cleaned


def ensure_room() -> Room:
    """The room this process hosts. A new session each start; the code stays."""
    hub = _hub()
    if hub.home_code and hub.get(hub.home_code):
        return hub.get(hub.home_code)
    saved = _state.get("saved") or {}
    code = str(saved.get("room_code") or secrets.token_hex(3)).lower()
    scenario = saved.get("scenario") if saved.get("scenario") in SCENARIOS else "podcast_panel"
    cast = [c for c in (saved.get("cast") or []) if c in BUILTIN_SEATS]
    session = _sessions().create(scenario=scenario, cast_filter=cast or None)
    room = Room(
        code=code,
        session_id=session.id,
        host_token=str(saved.get("host_token") or secrets.token_urlsafe(16)),
        scenario=scenario,
        cast=cast,
        home=True,
    )
    for raw in saved.get("participants") or []:
        if isinstance(raw, dict) and raw.get("id") and raw.get("token"):
            room.participants[raw["id"]] = Participant(
                id=str(raw["id"]), name=str(raw.get("name") or "Guest"), token=str(raw["token"]),
            )
    for raw in saved.get("seats") or []:
        if isinstance(raw, dict) and raw.get("id") and raw.get("kind") in ("human", "external"):
            room.seats[raw["id"]] = Seat(
                id=str(raw["id"]),
                name=str(raw.get("name") or "Guest"),
                kind=str(raw["kind"]),
                owner=str(raw.get("owner") or ""),
                model_name=str(raw.get("model_name") or ""),
            )
    hub.rooms[code] = room
    hub.home_code = code
    _save()
    return room


def _room_or_404(code: str) -> Room:
    room = _hub().get(code)
    if room is None:
        raise HTTPException(status_code=404, detail="Unknown room code")
    return room


def _same_token(given: str, expected: str) -> bool:
    if not given or not expected or len(given) != len(expected):
        return False
    return secrets.compare_digest(given, expected)


def _auth_room(room: Room, token: str) -> Participant | None:
    """Host token returns None (acts for every seat). A guest token returns that person."""
    if _same_token(token, room.host_token):
        return None
    for person in room.participants.values():
        if _same_token(token, person.token):
            return person
    raise HTTPException(status_code=403, detail="Unknown room token")


def _seat_for(room: Room, seat_id: str) -> Seat:
    seat = room.seats.get(seat_id)
    if seat is None:
        raise HTTPException(status_code=404, detail="Unknown seat")
    return seat


def _may_speak(room: Room, token: str, seat: Seat) -> None:
    person = _auth_room(room, token)
    if person is None:
        return
    if seat.owner != person.id:
        raise HTTPException(status_code=403, detail="That seat belongs to someone else")


def seat_catalog() -> list[dict]:
    from orchestra_core import get_agent_configs
    from orchestra_core.session.store import resolve_model

    store = _sessions()
    configs = get_agent_configs(store.default_keystore)
    rows = []
    for agent_id in BUILTIN_SEATS:
        cfg = configs[agent_id]
        local = store.local_provider_overrides.get(agent_id)
        subscription = None if local else store.oauth_overrides.get(agent_id)
        default = resolve_model(cfg.model, local or store.provider_overrides.get(agent_id),
                                subscription, store.token_store)
        chosen = {} if local else store.model_overrides.get(agent_id) or {}
        rows.append({
            "id": agent_id,
            "name": (store.persona_overrides.get(agent_id) or {}).get("display_name") or cfg.name,
            "role": cfg.role,
            "provider": "Local GGUF" if local else subscription or default.provider,
            "managed_local": bool(local),
            "subscription": subscription,
            "model_name": chosen.get("model_name") or default.model_name,
            "default_model": default.model_name,
            "max_tokens": int(chosen.get("max_tokens") or default.max_tokens),
        })
    return rows


def transcript_rows(session) -> list[dict]:
    rows = list(session.action.current_chat_data.get("conversation") or [])
    return [
        {
            "speaker": row.get("speaker") or "guest",
            "content": row.get("content") or "",
            "phase": row.get("phase") or "",
            "timestamp": row.get("timestamp") or "",
        }
        for row in rows
        if isinstance(row, dict)
    ]


def transcript_text(session) -> str:
    lines = []
    for row in transcript_rows(session):
        if row["content"]:
            lines.append(f"{row['speaker']}: {row['content']}")
    return "\n\n".join(lines)


class SettingsUpdate(BaseModel):
    scenario: Optional[str] = None
    cast: Optional[list[str]] = None
    memory_dir: Optional[str] = None
    public_url: Optional[str] = None
    ice_servers: Optional[str] = None
    updates_automatic: Optional[bool] = None


class UpdatesCheckBody(BaseModel):
    automatic: Optional[bool] = None
    dismiss: bool = False


class ModelUpdate(BaseModel):
    reset_model: bool = False
    model_name: Optional[str] = None
    max_tokens: Optional[int] = None


class JoinBody(BaseModel):
    code: str
    display_name: str
    agents: list[dict] = Field(default_factory=list)


class SeatBody(BaseModel):
    name: str
    model_name: Optional[str] = None
    token: str


class TurnBody(BaseModel):
    seat_id: str
    content: str
    token: str


class FloorBody(BaseModel):
    seat_id: str
    token: str


def require_idle(session_id: str | None = None) -> None:
    tasks = active_turns.values() if session_id is None else (active_turns.get(session_id),)
    if any(task is not None and not task.done() for task in tasks):
        raise HTTPException(status_code=409, detail="Wait for the current panel reply to finish or interrupt it first.")


def _show_preferences(room: Room, scenario: str | None, cast: list[str] | None) -> tuple[str, list[str]]:
    if scenario is not None and scenario not in SCENARIOS:
        raise HTTPException(status_code=422, detail=f"scenario must be one of {', '.join(SCENARIOS)}")
    if cast is not None:
        unknown = [member for member in cast if member not in BUILTIN_SEATS]
        if unknown:
            raise HTTPException(status_code=422, detail=f"Unknown cast member: {unknown[0]}")
    return scenario or room.scenario, room.cast if cast is None else list(dict.fromkeys(cast))


def _updates_prefs() -> dict:
    saved = _state.setdefault("saved", {})
    prefs = saved.get("updates")
    if not isinstance(prefs, dict):
        prefs = {"automatic": False, "last_checked": "", "dismissed_tag": ""}
        saved["updates"] = prefs
    return prefs


@router.get("/settings")
async def get_settings():
    room = ensure_room()
    saved = _state.get("saved") or {}
    prefs = _updates_prefs()
    return {
        "scenario": room.scenario,
        "cast": room.cast,
        "memory_dir": str(_memory()._dir),
        "public_url": saved.get("public_url") or "http://127.0.0.1:8000",
        "room_code": room.code,
        "ice_servers": saved.get("ice_servers") or "",
        "seats": seat_catalog(),
        "app_version": update_check.APP_VERSION,
        "updates": {
            "automatic": bool(prefs.get("automatic")),
            "last_checked": prefs.get("last_checked") or "",
            "dismissed_tag": prefs.get("dismissed_tag") or "",
        },
    }


@router.put("/settings")
async def put_settings(body: SettingsUpdate):
    room = ensure_room()
    scenario, cast = _show_preferences(room, body.scenario, body.cast)
    show_changed = (scenario, cast) != (room.scenario, room.cast)
    memory_dir = Path(body.memory_dir.strip()).expanduser() if body.memory_dir and body.memory_dir.strip() else None
    memory_changed = memory_dir is not None and memory_dir.resolve() != _memory()._dir.resolve()
    if memory_changed:
        require_idle()
    elif show_changed:
        require_idle(room.session_id)
    if body.ice_servers is not None:
        text = body.ice_servers.strip()
        if len(text) > 1000:
            raise HTTPException(status_code=422, detail="Relay list is too long")
        if text and not parse_ice_lines(text):
            raise HTTPException(
                status_code=422,
                detail="Use lines like stun:host:3478 or turn:host:3478 user password",
            )
    if memory_changed:
        folder = _memory().relocate(memory_dir)
        _memory().write_note(_memory().load(_sessions().room_id))
        for live in _sessions()._sessions.values():
            live.memory = _memory().load(live.room_id)
            if live.started:
                live.rebuild()
        _state["saved"]["memory_dir"] = str(folder)
    if body.public_url is not None and body.public_url.strip():
        _state.setdefault("saved", {})["public_url"] = body.public_url.strip().rstrip("/")
    if body.ice_servers is not None:
        _state.setdefault("saved", {})["ice_servers"] = text
    if body.updates_automatic is not None:
        prefs = _updates_prefs()
        prefs["automatic"] = bool(body.updates_automatic)
    if show_changed:
        room.scenario, room.cast = scenario, cast
        session = _sessions().get(room.session_id)
        if session is not None:
            session.scenario = scenario
            session.cast_filter = cast or None
            if session.started and not memory_changed:
                session.rebuild()
    _save()
    return await get_settings()


@router.get("/updates/status")
async def updates_status():
    prefs = _updates_prefs()
    out = {
        "ok": True,
        "app_version": update_check.APP_VERSION,
        "automatic": bool(prefs.get("automatic")),
        "last_checked": prefs.get("last_checked") or "",
        "dismissed_tag": prefs.get("dismissed_tag") or "",
    }
    if prefs.get("automatic"):
        check = await asyncio.to_thread(update_check.check_for_update)
        out.update(check)
        out["dismissed"] = prefs.get("dismissed_tag") == check.get("latest_tag")
    return out


@router.post("/updates/check")
async def updates_check(body: UpdatesCheckBody | None = None):
    body = body or UpdatesCheckBody()
    prefs = _updates_prefs()
    if body.automatic is not None:
        prefs["automatic"] = bool(body.automatic)
    result = await asyncio.to_thread(update_check.check_for_update)
    prefs["last_checked"] = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    if body.dismiss and result.get("latest_tag"):
        prefs["dismissed_tag"] = str(result.get("latest_tag"))
    _save()
    result["automatic"] = bool(prefs.get("automatic"))
    result["last_checked"] = prefs.get("last_checked") or ""
    result["dismissed"] = prefs.get("dismissed_tag") == result.get("latest_tag")
    return result


@router.post("/updates/quit", dependencies=[Depends(require_local_admin)])
async def updates_quit(request: Request):
    """User-initiated quit so they can reopen the newly installed build."""

    quit_desktop = getattr(request.app.state, "quit_desktop", None)
    if quit_desktop is None:
        raise HTTPException(status_code=409, detail="Quit is only available in the desktop app.")
    quit_desktop()
    return {"ok": True, "message": "Quitting Orchestra — open it again to use the new build."}


@router.put("/seats/{agent_id}")
async def put_seat(agent_id: str, body: ModelUpdate):
    agent_id = agent_id.lower()
    if agent_id not in BUILTIN_SEATS:
        raise HTTPException(status_code=404, detail="Unknown built-in seat")
    if body.model_name is not None and (not body.model_name.strip() or len(body.model_name) > 80):
        raise HTTPException(status_code=422, detail="Model name must be 1-80 characters")
    slot = _sessions().set_model_override(
        agent_id,
        model_name=body.model_name.strip() if body.model_name else None,
        max_tokens=body.max_tokens,
        reset_model=body.reset_model,
    )
    _save()
    return {"status": "ok", "agent_id": agent_id, **slot}


@router.get("/episodes")
async def list_episodes():
    room = ensure_room()
    memory = _memory().load(_sessions().room_id)
    return {"room_id": room.code, "episodes": memory.episodes, "guest_facts": memory.guest_facts}


@router.get("/transcript")
async def get_transcript(code: Optional[str] = None):
    room = _room_or_404(code) if code else ensure_room()
    session = _sessions().get(room.session_id)
    if session is None:
        return {"lines": [], "text": ""}
    rows = transcript_rows(session)
    return {"lines": rows, "text": transcript_text(session)}


def _local_request(request: Request) -> bool:
    host = request.client.host if request.client else ""
    return host in {"127.0.0.1", "::1", "localhost"}


@router.get("/rooms/current")
async def current_room(request: Request):
    room = ensure_room()
    body = room.public(include_host_token=_local_request(request))
    saved = _state.get("saved") or {}
    body["public_url"] = saved.get("public_url") or "http://127.0.0.1:8000"
    body["memory_dir"] = str(_memory()._dir)
    return body


@router.post("/rooms")
async def create_room():
    """A second room in this process. The home room from /rooms/current stays."""
    code = secrets.token_hex(3)
    session = _sessions().create(room_id=code)
    room = Room(
        code=code,
        session_id=session.id,
        host_token=secrets.token_urlsafe(16),
    )
    _hub().rooms[code] = room
    return room.public(include_host_token=True)


@router.post("/rooms/current/rotate")
async def rotate_home_code():
    """New invite code. People holding the old code can no longer join."""
    home = ensure_room()
    _hub().rooms.pop(home.code, None)
    home.code = secrets.token_hex(3)
    home.host_token = secrets.token_urlsafe(16)
    _hub().rooms[home.code] = home
    _hub().home_code = home.code
    _save()
    return home.public(include_host_token=True)


@router.get("/rooms/{code}")
async def read_room(code: str):
    return _room_or_404(code).public(include_host_token=False)


@router.post("/rooms/join")
async def join_room(body: JoinBody):
    room = _room_or_404(body.code)
    name = _clean_name(body.display_name)
    person = Participant(id=_fresh_id("human"), name=name, token=secrets.token_urlsafe(16))
    room.participants[person.id] = person
    human_seat = Seat(id=_fresh_id("seat"), name=name, kind="human", owner=person.id)
    room.seats[human_seat.id] = human_seat
    brought = []
    for raw in body.agents:
        if not isinstance(raw, dict):
            continue
        agent_name = _clean_name(str(raw.get("name") or ""))
        seat = Seat(
            id=_fresh_id("seat"),
            name=agent_name,
            kind="external",
            owner=person.id,
            model_name=str(raw.get("model_name") or "")[:80],
        )
        room.seats[seat.id] = seat
        brought.append({"id": seat.id, "name": seat.name, "kind": seat.kind})
    if room.home:
        _save()
    await _hub().broadcast(room.code, {
        "type": "room_joined",
        "name": name,
        "seats": [{"id": human_seat.id, "name": name, "kind": "human"}, *brought],
    })
    return {
        "participant_id": person.id,
        "token": person.token,
        "human_seat": human_seat.id,
        "agents": brought,
        "room": room.public(include_host_token=False),
    }


@router.post("/rooms/{code}/seats")
async def add_seat(code: str, body: SeatBody):
    room = _room_or_404(code)
    person = _auth_room(room, body.token)
    owner = "host" if person is None else person.id
    seat = Seat(
        id=_fresh_id("seat"),
        name=_clean_name(body.name),
        kind="external",
        owner=owner,
        model_name=(body.model_name or "")[:80],
    )
    room.seats[seat.id] = seat
    if room.home:
        _save()
    await _hub().broadcast(room.code, {
        "type": "seat_added",
        "seat_id": seat.id,
        "name": seat.name,
        "kind": seat.kind,
    })
    return {"id": seat.id, "name": seat.name, "kind": seat.kind, "owner": seat.owner}


@router.post("/rooms/{code}/floor")
async def offer_floor(code: str, body: FloorBody):
    room = _room_or_404(code)
    seat = _seat_for(room, body.seat_id)
    _may_speak(room, body.token, seat)
    room.floor_seat = seat.id
    await _hub().broadcast(room.code, {
        "type": "floor_offered",
        "seat_id": seat.id,
        "name": seat.name,
        "kind": seat.kind,
    })
    return {"status": "ok", "seat_id": seat.id, "name": seat.name}


@router.post("/rooms/{code}/turns")
async def post_turn(code: str, body: TurnBody):
    room = _room_or_404(code)
    seat = _seat_for(room, body.seat_id)
    _may_speak(room, body.token, seat)
    content = (body.content or "").strip()
    if not content:
        raise HTTPException(status_code=422, detail="A turn needs words")
    if len(content) > 8000:
        raise HTTPException(status_code=422, detail="Turn is too long")
    require_idle(room.session_id)
    session = _sessions().get(room.session_id)
    if session is None:
        raise HTTPException(status_code=409, detail="Room has no live session")
    session.action.add_message(seat.name, content, "floor")
    if session.started:
        for agent in session.orchestrator.agents.values():
            agent.add_to_memory("user", f"[{seat.name.upper()}]: {content}", seat.name)
        session.orchestrator.engine._log_message(seat.name, content)
    if room.floor_seat == seat.id:
        room.floor_seat = None
    await _hub().broadcast(room.code, {
        "type": "seat_turn",
        "seat_id": seat.id,
        "name": seat.name,
        "kind": seat.kind,
        "content": content,
    })
    return {"status": "ok", "seat_id": seat.id}
