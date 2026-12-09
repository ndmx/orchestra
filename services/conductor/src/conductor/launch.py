"""Product launch: configure app data, serve UI, open the default browser."""

from __future__ import annotations

import os
import sys
import threading
import time
import webbrowser
from pathlib import Path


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


def open_browser(url: str, delay: float = 0.8) -> None:
    def _go() -> None:
        time.sleep(delay)
        webbrowser.open(url, new=2)

    threading.Thread(target=_go, daemon=True).start()


def run(host: str = "127.0.0.1", port: int = 8000, open_browser_tab: bool = True,
        ui_dir: Path | None = None) -> None:
    resolved_ui = resolve_ui_dir(ui_dir)
    data = configure_env(resolved_ui, host, port)
    if resolved_ui is None:
        print(
            "Warning: no packaged UI found (build with apps/orchestra-desktop/scripts/build_ui.sh).",
            file=sys.stderr,
        )
    else:
        print(f"UI: {resolved_ui}")
    browse_host = "127.0.0.1" if host in {"0.0.0.0", "::"} else host
    url = f"http://{browse_host}:{port}/"
    print(f"Orchestra data: {data}")
    print(f"Orchestra URL: {url}")
    if open_browser_tab:
        open_browser(url)
    import uvicorn
    from conductor.main import app

    config = uvicorn.Config(app, host=host, port=port, log_level="info",
                            timeout_graceful_shutdown=10)
    server = uvicorn.Server(config)
    app.state.quit_desktop = lambda: setattr(server, "should_exit", True)
    server.run()
