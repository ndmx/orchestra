"""Verify that a packaged Orchestra executable serves its bundled UI."""

import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
from urllib.request import Request, urlopen

from websockets.sync.client import connect


def smoke_linux_browser(binary: Path, data: Path, port: int, env: dict[str, str]) -> None:
    launcher = data / "xdg-open"
    probe = data / "opened-url"
    launcher.write_text('#!/bin/sh\nprintf "%s\\n" "$1" > "$ORCHESTRA_BROWSER_PROBE"\n')
    launcher.chmod(0o755)
    subprocess.run(
        [str(binary.resolve()), "--browser", "--port", str(port)],
        cwd=data,
        env={**env, "PATH": f"{data}{os.pathsep}{os.environ['PATH']}",
             "ORCHESTRA_BROWSER_PROBE": str(probe)},
        check=True,
        timeout=15,
    )
    assert probe.read_text().strip() == f"http://127.0.0.1:{port}/"


def smoke(binary: Path) -> None:
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    url = f"http://127.0.0.1:{port}"
    with tempfile.TemporaryDirectory() as data:
        env = {**os.environ, "ORCHESTRA_DATA_DIR": data}
        process = subprocess.Popen(
            [str(binary.resolve()), "--no-browser", "--port", str(port)],
            cwd=data,
            env=env,
        )
        try:
            deadline = time.monotonic() + 45
            while True:
                if process.poll() is not None:
                    raise RuntimeError(f"Orchestra exited with status {process.returncode}")
                try:
                    with urlopen(f"{url}/health", timeout=1) as response:
                        health = json.load(response)
                    break
                except OSError:
                    if time.monotonic() > deadline:
                        raise
                    time.sleep(0.5)
            assert health["ui"], health
            tag = os.getenv("GITHUB_REF_NAME", "")
            if tag.startswith("orchestra-v"):
                with urlopen(f"{url}/settings", timeout=5) as response:
                    version = json.load(response)["app_version"]
                assert f"orchestra-v{version}" == tag, (version, tag)
            with urlopen(url, timeout=5) as response:
                assert b"<title>Orchestra" in response.read()
            with connect(f"ws://127.0.0.1:{port}/ws/chat") as websocket:
                for _ in range(10):
                    if json.loads(websocket.recv(timeout=5))["type"] == "cast":
                        break
                else:
                    raise AssertionError("Orchestra did not send its cast")
            if sys.platform.startswith("linux"):
                smoke_linux_browser(binary, Path(data), port, env)
            with urlopen(Request(f"{url}/updates/quit", method="POST"), timeout=5) as response:
                assert response.status == 200
            assert process.wait(timeout=10) == 0
        finally:
            if process.poll() is None:
                process.kill()
                process.wait()


if __name__ == "__main__":
    smoke(Path(sys.argv[1]))
