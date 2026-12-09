"""Thin entrypoint used by the Orchestra desktop package / installers."""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

from conductor.launch import run as conductor_run


def run(host: str = "127.0.0.1", port: int = 8000, open_browser: bool = True,
        ui_dir: Path | None = None) -> None:
    conductor_run(
        host=host,
        port=port,
        open_browser_tab=open_browser,
        ui_dir=ui_dir,
    )


def main(argv: list[str] | None = None) -> None:
    argv = sys.argv[1:] if argv is None else argv
    command = argv[2:] if argv[:1] == ["--url"] else argv
    if command[:1] in (["workspace"], ["mcp"]):
        from conductor.cli import main as cli_main

        cli_main(argv)
        return
    parser = argparse.ArgumentParser(
        prog="orchestra-app",
        description="Run Orchestra on your computer and open it in your browser",
    )
    parser.add_argument("--host", default=os.getenv("ORCHESTRA_BIND", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.getenv("ORCHESTRA_PORT", "8000")))
    parser.add_argument("--ui", type=Path, help="Path to static UI (index.html)")
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args(argv)
    run(
        host=args.host,
        port=args.port,
        open_browser=not args.no_browser,
        ui_dir=args.ui,
    )


if __name__ == "__main__":
    main()
