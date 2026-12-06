"""Platform app-data paths for Orchestra."""

from __future__ import annotations

import os
import sys
from pathlib import Path


def app_data_dir() -> Path:
    override = os.getenv("ORCHESTRA_DATA_DIR", "").strip()
    if override:
        path = Path(override).expanduser().resolve()
    elif sys.platform == "darwin":
        path = Path.home() / "Library" / "Application Support" / "Orchestra"
    elif sys.platform.startswith("win"):
        root = os.getenv("LOCALAPPDATA") or str(Path.home() / "AppData" / "Local")
        path = Path(root) / "Orchestra"
    else:
        path = Path(os.getenv("XDG_DATA_HOME", Path.home() / ".local" / "share")) / "orchestra"
    path.mkdir(parents=True, exist_ok=True)
    return path


def chats_dir() -> Path:
    path = app_data_dir() / "chats"
    path.mkdir(parents=True, exist_ok=True)
    return path


def memory_dir() -> Path:
    path = app_data_dir() / "memory"
    path.mkdir(parents=True, exist_ok=True)
    return path


def avatars_dir() -> Path:
    path = app_data_dir() / "avatars"
    path.mkdir(parents=True, exist_ok=True)
    return path


def keys_file() -> Path:
    return app_data_dir() / "keys.json"


def oauth_tokens_file() -> Path:
    return app_data_dir() / "oauth_tokens.json"


def control_file() -> Path:
    return app_data_dir() / "control.json"


def bundled_ui_dir() -> Path | None:
    """UI dist shipped next to the package or via ORCHESTRA_UI_DIR."""
    env = os.getenv("ORCHESTRA_UI_DIR", "").strip()
    if env:
        path = Path(env).expanduser().resolve()
        if (path / "index.html").exists():
            return path
    here = Path(__file__).resolve()
    candidates = [
        here.parents[1] / "ui",
        here.parents[2] / "ui",
        here.parents[3] / "orchestra_ai" / "web_opt" / "frontend" / "out",
        Path.cwd() / "ui",
    ]
    # Repo layout: apps/orchestra-desktop/src/orchestra_desktop → repo root is parents[4]
    try:
        repo_out = here.parents[4] / "orchestra_ai" / "web_opt" / "frontend" / "out"
        candidates.insert(0, repo_out)
    except IndexError:
        pass
    for path in candidates:
        if (path / "index.html").exists():
            return path
    return None
