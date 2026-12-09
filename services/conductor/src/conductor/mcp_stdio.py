"""MCP stdio server. Tools are thin calls to the conductor routes.

An agent such as Claude, Grokbot, or Muse starts this process and joins a
room as a seat. The app stays the place the conversation happens.
"""

from __future__ import annotations

import json
import sys

import httpx

from conductor.workspace import CONTROLS

PROTOCOL = "2024-11-05"

TOOLS = [
    {
        "name": "orchestra_workspace_get",
        "description": "Read the local toolbar order and hidden controls.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "orchestra_workspace_apply",
        "description": "Apply the toolbar layout requested by the user. Read the current layout first. "
                       "Preserve unrelated controls and keep recording visible.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "order": {"type": "array", "items": {"type": "string", "enum": list(CONTROLS)}},
                "hidden": {"type": "array", "items": {"type": "string", "enum": list(CONTROLS)}},
            },
            "required": ["order", "hidden"],
            "additionalProperties": False,
        },
    },
    {
        "name": "orchestra_settings_get",
        "description": "Read show format, cast, memory folder, room code, and each seat's model.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "orchestra_settings_set",
        "description": "Change scenario, cast, memory folder, or the address other people use.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "scenario": {"type": "string"},
                "cast": {"type": "array", "items": {"type": "string"}},
                "memory_dir": {"type": "string"},
                "public_url": {"type": "string"},
            },
        },
    },
    {
        "name": "orchestra_seat_model",
        "description": "Set a built-in seat's model id and reply cap in tokens.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "seat": {"type": "string"},
                "model_name": {"type": "string"},
                "max_tokens": {"type": "integer"},
            },
            "required": ["seat"],
        },
    },
    {
        "name": "orchestra_memory_get",
        "description": "Read what the room remembers.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "orchestra_episodes",
        "description": "List past episodes and guest facts.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "orchestra_transcript",
        "description": "Read the live transcript.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "orchestra_room",
        "description": "Read the home room, including the invite code and host token.",
        "inputSchema": {"type": "object", "properties": {}},
    },
    {
        "name": "orchestra_join",
        "description": "Join a room as a person and optionally bring outside agents.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "code": {"type": "string"},
                "display_name": {"type": "string"},
                "agents": {"type": "array", "items": {"type": "string"}},
            },
            "required": ["code", "display_name"],
        },
    },
    {
        "name": "orchestra_floor",
        "description": "Hand the floor to a seat so that agent knows it is their turn.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "code": {"type": "string"},
                "seat_id": {"type": "string"},
                "token": {"type": "string"},
            },
            "required": ["code", "seat_id", "token"],
        },
    },
    {
        "name": "orchestra_speak",
        "description": "Speak one turn for a seat you hold the token for.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "code": {"type": "string"},
                "seat_id": {"type": "string"},
                "token": {"type": "string"},
                "content": {"type": "string"},
            },
            "required": ["code", "seat_id", "token", "content"],
        },
    },
]


def _result(payload) -> dict:
    text = payload if isinstance(payload, str) else json.dumps(payload, ensure_ascii=False)
    return {"content": [{"type": "text", "text": text}]}


def _call(http: httpx.Client, name: str, arguments: dict) -> dict:
    args = arguments or {}
    if name == "orchestra_workspace_get":
        response = http.get("/workspace")
    elif name == "orchestra_workspace_apply":
        response = http.put("/workspace", json=args)
    elif name == "orchestra_settings_get":
        response = http.get("/settings")
    elif name == "orchestra_settings_set":
        response = http.put("/settings", json={k: v for k, v in args.items() if v is not None})
    elif name == "orchestra_seat_model":
        response = http.put(f"/seats/{args['seat']}", json={
            "model_name": args.get("model_name"),
            "max_tokens": args.get("max_tokens"),
        })
    elif name == "orchestra_memory_get":
        response = http.get("/memory")
    elif name == "orchestra_episodes":
        response = http.get("/episodes")
    elif name == "orchestra_transcript":
        response = http.get("/transcript")
    elif name == "orchestra_room":
        response = http.get("/rooms/current")
    elif name == "orchestra_join":
        response = http.post("/rooms/join", json={
            "code": args["code"],
            "display_name": args["display_name"],
            "agents": [{"name": n} for n in args.get("agents") or []],
        })
    elif name == "orchestra_floor":
        response = http.post(f"/rooms/{args['code']}/floor", json={
            "seat_id": args["seat_id"], "token": args["token"],
        })
    elif name == "orchestra_speak":
        response = http.post(f"/rooms/{args['code']}/turns", json={
            "seat_id": args["seat_id"], "token": args["token"], "content": args["content"],
        })
    else:
        raise ValueError(f"Unknown tool {name}")
    if response.status_code >= 400:
        detail = response.text
        try:
            detail = response.json().get("detail", detail)
        except Exception:
            pass
        return {"content": [{"type": "text", "text": str(detail)}], "isError": True}
    body = response.json()
    if name == "orchestra_transcript":
        return _result(body.get("text") or "")
    return _result(body)


def _handle(http: httpx.Client, message: dict) -> dict | None:
    method = message.get("method")
    msg_id = message.get("id")
    if method == "notifications/initialized" or msg_id is None and method and method.startswith("notifications/"):
        return None
    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": msg_id,
            "result": {
                "protocolVersion": PROTOCOL,
                "capabilities": {"tools": {}},
                "serverInfo": {"name": "orchestra", "version": "0.1.0"},
            },
        }
    if method == "tools/list":
        return {"jsonrpc": "2.0", "id": msg_id, "result": {"tools": TOOLS}}
    if method == "tools/call":
        params = message.get("params") or {}
        try:
            result = _call(http, params.get("name") or "", params.get("arguments") or {})
        except Exception as exc:
            result = {"content": [{"type": "text", "text": str(exc)}], "isError": True}
        return {"jsonrpc": "2.0", "id": msg_id, "result": result}
    if method == "ping":
        return {"jsonrpc": "2.0", "id": msg_id, "result": {}}
    return {
        "jsonrpc": "2.0",
        "id": msg_id,
        "error": {"code": -32601, "message": f"Method not found: {method}"},
    }


def _read_message() -> dict | None:
    """Accept either a raw JSON line or an LSP-style Content-Length frame."""
    line = sys.stdin.buffer.readline()
    if not line:
        return None
    if line.lower().startswith(b"content-length:"):
        length = int(line.split(b":", 1)[1].strip())
        while True:
            extra = sys.stdin.buffer.readline()
            if extra in (b"\r\n", b"\n", b""):
                break
        body = sys.stdin.buffer.read(length)
        return json.loads(body)
    text = line.decode("utf-8").strip()
    if not text:
        return _read_message()
    return json.loads(text)


def _write(payload: dict) -> None:
    raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    sys.stdout.buffer.write(f"Content-Length: {len(raw)}\r\n\r\n".encode("ascii"))
    sys.stdout.buffer.write(raw)
    sys.stdout.buffer.flush()


def serve(url: str) -> None:
    with httpx.Client(base_url=url.rstrip("/"), timeout=60) as http:
        while True:
            message = _read_message()
            if message is None:
                return
            reply = _handle(http, message)
            if reply is not None:
                _write(reply)
