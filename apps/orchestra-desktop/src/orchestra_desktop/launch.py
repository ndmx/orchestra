"""Thin entrypoint used by the Orchestra desktop package / installers."""

from __future__ import annotations

import argparse
import sys
from conductor.launch import add_launch_arguments, run


def main(argv: list[str] | None = None) -> None:
    argv = sys.argv[1:] if argv is None else argv
    command = argv[2:] if argv[:1] == ["--url"] else argv
    if command[:1] in (["workspace"], ["mcp"]):
        from conductor.cli import main as cli_main

        cli_main(argv)
        return
    parser = argparse.ArgumentParser(
        prog="orchestra-app",
        description="Run Orchestra on your computer in its own window",
    )
    add_launch_arguments(parser)
    run(**vars(parser.parse_args(argv)))


if __name__ == "__main__":
    main()
