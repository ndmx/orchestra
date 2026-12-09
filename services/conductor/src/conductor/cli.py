"""Orchestra command line. Every command calls the conductor; it keeps no show logic.

    uv run python services/conductor/src/conductor/cli.py room
    uv run python services/conductor/src/conductor/cli.py say "take the other side" --seat Nova
    uv run python services/conductor/src/conductor/cli.py mcp
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

import httpx

DEFAULT_URL = os.getenv("ORCHESTRA_URL", "http://127.0.0.1:8000")
JOIN_PATH = Path(os.getenv("ORCHESTRA_JOIN_FILE", Path.home() / ".orchestra-join.json"))


def _client(url: str) -> httpx.Client:
    return httpx.Client(base_url=url.rstrip("/"), timeout=30)


def _die(response: httpx.Response) -> None:
    if response.is_success:
        return
    detail = response.text
    try:
        body = response.json()
        detail = body.get("detail", detail)
    except Exception:
        pass
    print(detail, file=sys.stderr)
    raise SystemExit(1)


def _print(payload) -> None:
    print(json.dumps(payload, indent=2, ensure_ascii=False))


def _load_join() -> dict:
    if not JOIN_PATH.exists():
        return {}
    try:
        data = json.loads(JOIN_PATH.read_text())
    except Exception:
        return {}
    return data if isinstance(data, dict) else {}


def _save_join(data: dict) -> None:
    JOIN_PATH.parent.mkdir(parents=True, exist_ok=True)
    JOIN_PATH.write_text(json.dumps(data, indent=2))


def _host_token(http: httpx.Client, saved: dict) -> tuple[str, str]:
    """Returns (room code, token) for the conductor this command is aimed at."""
    if saved.get("token") and saved.get("code") and saved.get("url") == str(http.base_url).rstrip("/"):
        return saved["code"], saved["token"]
    response = http.get("/rooms/current")
    _die(response)
    body = response.json()
    return body["code"], body["host_token"]


def _resolve_seat(room: dict, name_or_id: str) -> dict:
    key = name_or_id.strip().lower()
    for seat in room.get("seats") or []:
        if seat["id"].lower() == key or seat["name"].lower() == key:
            return seat
    print(f"No seat named {name_or_id}", file=sys.stderr)
    raise SystemExit(1)


def cmd_workspace(http: httpx.Client, args: argparse.Namespace) -> None:
    if args.action == "apply":
        try:
            payload = json.loads(args.layout)
        except json.JSONDecodeError as error:
            raise SystemExit(f"Invalid workspace JSON: {error.msg}") from error
        response = http.put("/workspace", json=payload)
    elif args.action == "reset":
        response = http.put("/workspace", json={})
    else:
        response = http.get("/workspace")
    _die(response)
    _print(response.json())


def cmd_settings(http: httpx.Client, args: argparse.Namespace) -> None:
    if args.memory:
        response = http.put("/settings", json={"memory_dir": args.memory})
        _die(response)
        _print(response.json())
        return
    if args.scenario or args.cast is not None or args.public_url:
        payload = {}
        if args.scenario:
            payload["scenario"] = args.scenario
        if args.cast is not None:
            payload["cast"] = [part.strip() for part in args.cast.split(",") if part.strip()]
        if args.public_url:
            payload["public_url"] = args.public_url
        response = http.put("/settings", json=payload)
        _die(response)
        _print(response.json())
        return
    if args.model or args.reply is not None:
        if not args.seat:
            print("settings --model and --reply need --seat", file=sys.stderr)
            raise SystemExit(2)
        payload = {}
        if args.model:
            payload["model_name"] = args.model
        if args.reply is not None:
            payload["max_tokens"] = args.reply
        response = http.put(f"/seats/{args.seat}", json=payload)
        _die(response)
        _print(response.json())
        return
    response = http.get("/settings")
    _die(response)
    _print(response.json())


def cmd_memory(http: httpx.Client, args: argparse.Namespace) -> None:
    if args.wipe:
        response = http.delete("/memory")
        _die(response)
        _print(response.json())
        return
    response = http.get("/memory")
    _die(response)
    _print(response.json())


def cmd_episodes(http: httpx.Client, _args: argparse.Namespace) -> None:
    response = http.get("/episodes")
    _die(response)
    _print(response.json())


def cmd_transcript(http: httpx.Client, _args: argparse.Namespace) -> None:
    response = http.get("/transcript")
    _die(response)
    text = response.json().get("text") or ""
    print(text)


def cmd_room(http: httpx.Client, args: argparse.Namespace) -> None:
    if args.join:
        agents = [{"name": name} for name in args.agent]
        response = http.post("/rooms/join", json={
            "code": args.join,
            "display_name": args.name or "Guest",
            "agents": agents,
        })
        _die(response)
        body = response.json()
        _save_join({
            "url": str(http.base_url).rstrip("/"),
            "code": args.join.strip().lower(),
            "token": body["token"],
            "human_seat": body["human_seat"],
            "agents": body["agents"],
        })
        _print(body)
        return
    if args.rotate:
        response = http.post("/rooms/current/rotate")
        _die(response)
        _print(response.json())
        return
    if args.new:
        response = http.post("/rooms")
        _die(response)
        _print(response.json())
        return
    response = http.get("/rooms/current")
    _die(response)
    _print(response.json())


def cmd_floor(http: httpx.Client, args: argparse.Namespace) -> None:
    saved = _load_join()
    code, token = _host_token(http, saved)
    room = http.get(f"/rooms/{code}")
    _die(room)
    seat = _resolve_seat(room.json(), args.seat)
    response = http.post(f"/rooms/{code}/floor", json={"seat_id": seat["id"], "token": token})
    _die(response)
    _print(response.json())


def cmd_say(http: httpx.Client, args: argparse.Namespace) -> None:
    saved = _load_join()
    code, token = _host_token(http, saved)
    room = http.get(f"/rooms/{code}")
    _die(room)
    body = room.json()
    if args.seat:
        seat = _resolve_seat(body, args.seat)
        seat_id = seat["id"]
    elif saved.get("human_seat") and saved.get("url") == str(http.base_url).rstrip("/"):
        seat_id = saved["human_seat"]
        token = saved.get("token") or token
        code = saved.get("code") or code
    else:
        print("say needs --seat, or a previous `room join`", file=sys.stderr)
        raise SystemExit(2)
    response = http.post(f"/rooms/{code}/turns", json={
        "seat_id": seat_id, "content": args.text, "token": token,
    })
    _die(response)
    _print(response.json())


def cmd_serve(_http: httpx.Client, args: argparse.Namespace) -> None:
    import uvicorn
    host = args.host or os.getenv("ORCHESTRA_BIND", "127.0.0.1")
    port = int(args.port or os.getenv("ORCHESTRA_PORT", "8000"))
    uvicorn.run("conductor.main:app", host=host, port=port, log_level="info")


def cmd_launch(_http: httpx.Client, args: argparse.Namespace) -> None:
    """Product entry: local conductor + UI + default browser."""
    from conductor.launch import run
    run(
        host=args.host or os.getenv("ORCHESTRA_BIND", "127.0.0.1"),
        port=int(args.port or os.getenv("ORCHESTRA_PORT", "8000")),
        open_browser_tab=not args.no_browser,
        ui_dir=Path(args.ui).expanduser() if args.ui else None,
    )


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="orchestra", description="Drive an Orchestra conductor")
    parser.add_argument("--url", default=DEFAULT_URL, help="Conductor address (default %(default)s)")
    sub = parser.add_subparsers(dest="command", required=True)

    workspace = sub.add_parser("workspace", help="Inspect or change the local toolbar layout")
    workspace_commands = workspace.add_subparsers(dest="action", required=True)
    workspace_commands.add_parser("show", help="Print the saved layout as JSON")
    apply_workspace = workspace_commands.add_parser("apply", help="Save a layout from JSON")
    apply_workspace.add_argument("layout", help="JSON object containing order and hidden controls")
    workspace_commands.add_parser("reset", help="Restore the default layout")
    workspace.set_defaults(func=cmd_workspace)

    settings = sub.add_parser("settings", help="Show or change the room, models, and memory folder")
    settings.add_argument("--scenario", choices=["podcast_panel", "blind_panel", "chat_1on1"])
    settings.add_argument("--cast", help="Comma-separated built-in seats, e.g. alex,elena")
    settings.add_argument("--memory", help="Folder for room memory and the markdown note")
    settings.add_argument("--public-url", help="Address another person uses to reach this conductor")
    settings.add_argument("--seat", help="Built-in seat id when setting a model or reply length")
    settings.add_argument("--model", help="Model id for --seat")
    settings.add_argument("--reply", type=int, help="Reply cap in tokens for --seat")
    settings.set_defaults(func=cmd_settings)

    memory = sub.add_parser("memory", help="Read room memory, or wipe it")
    memory.add_argument("--wipe", action="store_true")
    memory.set_defaults(func=cmd_memory)

    episodes = sub.add_parser("episodes", help="List remembered episodes")
    episodes.set_defaults(func=cmd_episodes)

    transcript = sub.add_parser("transcript", help="Print the live transcript")
    transcript.set_defaults(func=cmd_transcript)

    room = sub.add_parser("room", help="Show, join, or rotate a room")
    room.add_argument("--join", help="Room code to join")
    room.add_argument("--name", help="Your name when joining")
    room.add_argument("--agent", action="append", default=[], help="Outside agent to bring (repeatable)")
    room.add_argument("--rotate", action="store_true", help="Issue a new invite code")
    room.add_argument("--new", action="store_true", help="Open an extra room on this conductor")
    room.set_defaults(func=cmd_room)

    floor = sub.add_parser("floor", help="Hand the floor to a seat")
    floor.add_argument("seat")
    floor.set_defaults(func=cmd_floor)

    say = sub.add_parser("say", help="Speak for a seat")
    say.add_argument("text")
    say.add_argument("--seat", help="Seat name or id. Defaults to the human seat from room join")
    say.set_defaults(func=cmd_say)

    serve = sub.add_parser("serve", help="Run the conductor")
    serve.add_argument("--host", help="Bind address. Use a LAN address so another computer can join")
    serve.add_argument("--port", type=int)
    serve.set_defaults(func=cmd_serve)

    launch = sub.add_parser(
        "launch",
        help="Run Orchestra locally and open it in your default browser",
    )
    launch.add_argument("--host", help="Bind address")
    launch.add_argument("--port", type=int)
    launch.add_argument("--ui", help="Path to static UI folder containing index.html")
    launch.add_argument("--no-browser", action="store_true")
    launch.set_defaults(func=cmd_launch)

    mcp = sub.add_parser("mcp", help="Speak MCP on stdin/stdout so another agent can drive this app")
    mcp.set_defaults(func=None)
    return parser


def main(argv: list[str] | None = None) -> None:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.command == "mcp":
        from conductor.mcp_stdio import serve
        serve(args.url)
        return
    if args.command in {"serve", "launch"}:
        args.func(None, args)
        return
    with _client(args.url) as http:
        args.func(http, args)


if __name__ == "__main__":
    main()
