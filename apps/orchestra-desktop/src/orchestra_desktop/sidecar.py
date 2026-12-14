"""Private conductor for a single native window. The parent owns stdin."""
import os
import secrets
import socket
import sys
import threading
from pathlib import Path

import uvicorn
from starlette.responses import PlainTextResponse
from starlette.staticfiles import StaticFiles

from conductor.launch import configure_env


def desktop_app(api, ui, origin, token):
    static = StaticFiles(directory=ui, html=True)
    prefix = "/" + token

    async def dispatch(scope, receive, send):
        if scope["type"] == "lifespan":
            return await api(scope, receive, send)
        headers = dict(scope["headers"])
        host = headers.get(b"host", b"").decode("latin1")
        valid = ("http://" + host == origin and
                 headers.get(b"origin", origin.encode()) == origin.encode())
        path = scope["path"]
        if valid and path.startswith(prefix + "/"):
            path = path[len(prefix):]
            return await api(dict(scope, path=path, raw_path=path.encode()), receive, send)
        if scope["type"] == "websocket":
            return await send({"type": "websocket.close", "code": 1008})
        if valid and (path == "/" or path.startswith(("/_next/", "/agents/"))):
            return await static(scope, receive, send)
        await PlainTextResponse("Not found", status_code=404)(scope, receive, send)

    return dispatch


def main():
    ui = Path(sys._MEIPASS) / "ui" if getattr(sys, "frozen", False) else Path(__file__).resolve().parents[2] / "src-tauri" / "ui"
    if not (ui / "index.html").is_file():
        raise RuntimeError("Missing bundled Orchestra UI")
    os.environ["PYTHON_DOTENV_DISABLED"] = "1"
    host = "127.0.0.1"
    with socket.socket() as sock:
        sock.bind((host, 0))
        port = sock.getsockname()[1]
        configure_env(None, host, port)
        os.environ.pop("ORCHESTRA_UI_DIR", None)
        from conductor.main import app
        from orchestra_core.orchestration.scenario import Scenario
        Scenario.builtin("podcast_panel")
        token = secrets.token_hex(32)
        private = desktop_app(app, ui, f"http://{host}:{port}", token)

        class Server(uvicorn.Server):
            async def startup(self, sockets=None):
                await super().startup(sockets=sockets)
                if self.started:
                    print(f"READY {port} {token}", flush=True)

        server = Server(uvicorn.Config(private, access_log=False, log_level="warning",
                                       proxy_headers=False, timeout_graceful_shutdown=3))

        def monitor():
            sys.stdin.buffer.read(1)
            server.should_exit = True

        threading.Thread(target=monitor, daemon=True).start()
        server.run(sockets=[sock])


if __name__ == "__main__":
    main()
