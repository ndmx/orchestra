"""
Typed WebSocket/client event protocol.

This formalizes the wire format the web frontend already speaks (`useWebSocket.ts`):
`ack`, `agent_start`, `agent_metadata`, `content_chunk`, `agent_done`, `agent_error`,
`done`, `error` — plus session and phase events introduced with multi-session support.

Every event serializes with `.to_wire()` and parses with `parse_event(dict)`. The
`type` literal is the discriminator. All surfaces (web, desktop, video) should speak
only these events; orchestrator-internal dicts get translated at the boundary until
the engine emits protocol events natively.
"""

from typing import Annotated, Literal, Optional, Union

from pydantic import BaseModel, Field, TypeAdapter


class _Event(BaseModel):
    """Base event; session_id is optional for single-session clients."""

    session_id: Optional[str] = None

    def to_wire(self) -> dict:
        return self.model_dump(exclude_none=True)


class SessionCreatedEvent(_Event):
    type: Literal["session_created"] = "session_created"
    session_id: str
    scenario: str = "podcast_panel"
    recap: Optional[str] = None      # "Previously on…" when the room remembers you


class CastMember(BaseModel):
    agent_id: str
    name: str
    role: str = ""
    color: str = ""
    provider: Optional[str] = None      # omitted in blind scenarios
    model: Optional[str] = None         # omitted in blind scenarios
    avatar_url: Optional[str] = None    # custom avatar; clients fall back to built-ins

    def to_wire(self) -> dict:
        return self.model_dump(exclude_none=True)


class CastEvent(_Event):
    """The session's cast, sent right after session_created."""
    type: Literal["cast"] = "cast"
    blind: bool = False
    agents: list[CastMember] = []

    def to_wire(self) -> dict:
        wire = self.model_dump(exclude_none=True, exclude={"agents"})
        wire["agents"] = [a.to_wire() for a in self.agents]
        return wire


class RevealEvent(_Event):
    """Blind Panel's landing reveal: which company powered which persona."""
    type: Literal["reveal"] = "reveal"
    agents: list[CastMember] = []

    def to_wire(self) -> dict:
        wire = self.model_dump(exclude_none=True, exclude={"agents"})
        wire["agents"] = [a.to_wire() for a in self.agents]
        return wire


class AckEvent(_Event):
    type: Literal["ack"] = "ack"
    content: str


class AgentStartEvent(_Event):
    type: Literal["agent_start"] = "agent_start"
    agent_id: str
    agent_name: str
    agent_role: str = ""
    thinking: str = ""
    timestamp: str = ""


class AgentMetadataEvent(_Event):
    type: Literal["agent_metadata"] = "agent_metadata"
    agent_id: str
    signal: str = "none"
    urgency: int = 1
    wants_floor: bool = False


class ContentChunkEvent(_Event):
    type: Literal["content_chunk"] = "content_chunk"
    agent_id: str
    chunk: str


class AgentDoneEvent(_Event):
    type: Literal["agent_done"] = "agent_done"
    agent_id: str
    full_content: str = ""


class AgentErrorEvent(_Event):
    type: Literal["agent_error"] = "agent_error"
    agent_id: str
    message: str


class AgentRemovedEvent(_Event):
    """A speaker was retired mid-show (provider unreachable after retries)."""
    type: Literal["agent_removed"] = "agent_removed"
    agent_id: str
    agent_name: str = ""
    reason: str = ""


class PhaseChangedEvent(_Event):
    type: Literal["phase_changed"] = "phase_changed"
    phase: str


class DoneEvent(_Event):
    type: Literal["done"] = "done"


class ErrorEvent(_Event):
    type: Literal["error"] = "error"
    message: str


class CallPeerInfo(BaseModel):
    """Someone else attached to this room's call."""

    id: str
    name: str
    mic: bool = False
    camera: bool = False
    in_call: bool = False


class SdpDescription(BaseModel):
    type: Literal["offer", "answer"]
    sdp: str


class IceCandidateMessage(BaseModel):
    candidate: str
    sdpMid: Optional[str] = None
    sdpMLineIndex: Optional[int] = None


class IceServer(BaseModel):
    """A STUN or TURN server the browsers use to find each other."""

    urls: str
    username: Optional[str] = None
    credential: Optional[str] = None


class CallHelloEvent(_Event):
    """Tells this browser its own id, who is already here, and how to reach them."""

    type: Literal["call_hello"] = "call_hello"
    peer_id: str
    peers: list[CallPeerInfo] = []
    ice_servers: list[IceServer] = []


class PeerJoinedEvent(_Event):
    type: Literal["peer_joined"] = "peer_joined"
    peer_id: str
    name: str


class PeerLeftEvent(_Event):
    type: Literal["peer_left"] = "peer_left"
    peer_id: str


class PeerStateEvent(_Event):
    """Mic, camera, and whether this person is on the call."""

    type: Literal["peer_state"] = "peer_state"
    peer_id: str
    name: str
    mic: bool = False
    camera: bool = False
    in_call: bool = False


class WebRtcSignalEvent(_Event):
    """One offer, answer, or ICE candidate, relayed to a single peer."""

    type: Literal["webrtc_signal"] = "webrtc_signal"
    from_peer: str
    kind: Literal["offer", "answer", "ice"]
    sdp: Optional[SdpDescription] = None
    candidate: Optional[IceCandidateMessage] = None


Event = Annotated[
    Union[
        SessionCreatedEvent,
        CastEvent,
        RevealEvent,
        AckEvent,
        AgentStartEvent,
        AgentMetadataEvent,
        ContentChunkEvent,
        AgentDoneEvent,
        AgentErrorEvent,
        AgentRemovedEvent,
        PhaseChangedEvent,
        DoneEvent,
        ErrorEvent,
        CallHelloEvent,
        PeerJoinedEvent,
        PeerLeftEvent,
        PeerStateEvent,
        WebRtcSignalEvent,
    ],
    Field(discriminator="type"),
]

_adapter: TypeAdapter = TypeAdapter(Event)


def parse_event(data: dict) -> Event:
    """Parse a wire dict into a typed event (raises on unknown/invalid)."""
    return _adapter.validate_python(data)
