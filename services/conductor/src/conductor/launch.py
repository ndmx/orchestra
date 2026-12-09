"""Serve the local Orchestra UI and open a desktop window or browser tab."""

from __future__ import annotations

import argparse
from contextlib import closing
from http.client import HTTPConnection, HTTPException
import json
import os
from pathlib import Path
import sys
import threading
from typing import Literal

from conductor.desktop_window import open_default_browser, open_window


def add_launch_arguments(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--host", default=os.getenv("ORCHESTRA_BIND", "127.0.0.1"), help="Bind address")
    parser.add_argument("--port", type=int, default=os.getenv("ORCHESTRA_PORT", "8000"), help="Bind port")
    parser.add_argument("--ui", dest="ui_dir", type=Path,
                        help="Path to the static UI folder containing index.html")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--browser", dest="interface", action="store_const", const="browser",
                      help="Open in your default browser instead of a dedicated window")
    mode.add_argument("--no-browser", dest="interface", action="store_const", const="headless",
                      help="Start the server without opening a window")
    parser.set_defaults(interface="window")


def default_data_dir() -> Path:
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "Orchestra"
    if sys.platform.startswith("win"):
        root = os.getenv("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
        return Path(root) / "Orchestra"
    return Path(os.getenv("XDG_DATA_HOME", Path.home() / ".local" / "share")) / "orchestra"


def resolve_ui_dir(explicit: Path | None = None) -> Path | None:
    if explicit is not None:
        path = explicit.expanduser().resolve()
        return path if (path / "index.html").exists() else None
    env = os.getenv("ORCHESTRA_UI_DIR", "").strip()
    if env:
        path = Path(env).expanduser().resolve()
        if (path / "index.html").exists():
            return path
    candidates: list[Path] = []
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        bundled = Path(sys._MEIPASS) / "ui"
        return bundled if (bundled / "index.html").is_file() else None
    here = Path(__file__).resolve()
    candidates.extend([
        here.parents[4] / "apps" / "orchestra-desktop" / "ui",
        here.parents[3] / "ui",
        Path.cwd() / "ui",
        Path.cwd() / "apps" / "orchestra-desktop" / "ui",
    ])
    for path in candidates:
        try:
            if (path / "index.html").exists():
                return path
        except (OSError, IndexError):
            continue
    return None


def configure_env(ui_dir: Path | None, host: str, port: int) -> Path:
    data = Path(os.getenv("ORCHESTRA_DATA_DIR", default_data_dir())).expanduser().resolve()
    data.mkdir(parents=True, exist_ok=True)
    os.environ["ORCHESTRA_DATA_DIR"] = str(data)
    os.environ["ORCHESTRA_CHATS_DIR"] = str(data / "chats")
    os.environ["ORCHESTRA_MEMORY_DIR"] = str(data / "memory")
    os.environ["ORCHESTRA_AVATARS_DIR"] = str(data / "avatars")
    os.environ["ORCHESTRA_KEYS_FILE"] = str(data / "keys.json")
    os.environ["ORCHESTRA_OAUTH_TOKENS_FILE"] = str(data / ".oauth_tokens.json")
    os.environ["ORCHESTRA_CONTROL_FILE"] = str(data / "control.json")
    os.environ["ORCHESTRA_BIND"] = host
    os.environ["ORCHESTRA_PORT"] = str(port)
    (data / "chats").mkdir(parents=True, exist_ok=True)
    (data / "memory").mkdir(parents=True, exist_ok=True)
    (data / "avatars").mkdir(parents=True, exist_ok=True)
    if ui_dir is not None:
        os.environ["ORCHESTRA_UI_DIR"] = str(ui_dir)
    return data


def _running_local_ui(host: str, port: int) -> bool:
    if host not in ("127.0.0.1", "localhost", "::1") or not port:
        return False
    try:
        with closing(HTTPConnection(host, port, timeout=0.4)) as connection:
            connection.request("GET", "/health")
            response = connection.getresponse()
            if response.status != 200:
                return False
            result = json.loads(response.read(4096))
            return (
                isinstance(result, dict)
                and result.get("service") == "orchestra-api"
                and result.get("ui") is True
            )
    except (OSError, ValueError, HTTPException):
        return False


def run(host: str = "127.0.0.1", port: int = 8000, ui_dir: Path | None = None, *,
        interface: Literal["window", "browser", "headless"] = "window") -> None:
    resolved_ui = resolve_ui_dir(ui_dir)
    data = configure_env(resolved_ui, host, port)
    browse_host = {"0.0.0.0": "127.0.0.1", "::": "::1"}.get(host, host)
    url_host = f"[{browse_host}]" if ":" in browse_host else browse_host

    def show(url: str) -> None:
        if interface == "window":
            if open_window(url, data / "window-profile"):
                return
            print("Could not open an Orchestra window with Chrome, Chromium, or Edge. Opening your browser.",
                  file=sys.stderr)
        if not open_default_browser(url):
            print(f"Open Orchestra in your browser at {url}", file=sys.stderr)

    if interface != "headless" and _running_local_ui(browse_host, port):
        url = f"http://{url_host}:{port}/"
        print(f"Using running Orchestra at {url}")
        show(url)
        return

    if resolved_ui is None:
        print(
            "Warning: no packaged UI found (build with apps/orchestra-desktop/scripts/build_ui.sh).",
            file=sys.stderr,
        )
    else:
        print(f"UI: {resolved_ui}")
    print(f"Orchestra data: {data}")

    import uvicorn
    from conductor.main import app

    class AppServer(uvicorn.Server):
        async def startup(self, sockets=None) -> None:
            await super().startup(sockets=sockets)
            if not self.started:
                return
            bound_port = port or self.servers[0].sockets[0].getsockname()[1]
            url = f"http://{url_host}:{bound_port}/"
            print(f"Orchestra URL: {url}", flush=True)
            if interface != "headless" and resolved_ui is not None:
                threading.Thread(target=show, args=(url,), daemon=True).start()

    config = uvicorn.Config(app, host=host, port=port, log_level="info",
                            timeout_graceful_shutdown=10)
    server = AppServer(config)
    app.state.quit_desktop = lambda: setattr(server, "should_exit", True)
    server.run()
