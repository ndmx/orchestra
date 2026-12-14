"""Check the packaged assets, local API boundary, and cast without inference."""
import asyncio
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile

import httpx
import websockets


async def smoke(exe, profile):
    env = dict(os.environ, ORCHESTRA_DATA_DIR=profile, OPENAI_API_KEY="test-only",
               ANTHROPIC_API_KEY="", GOOGLE_API_KEY="", XAI_API_KEY="")
    child = await asyncio.create_subprocess_exec(
        str(Path(exe).resolve()), stdin=subprocess.PIPE, stdout=subprocess.PIPE, env=env)
    try:
        line = await asyncio.wait_for(child.stdout.readline(), 45)
        status, port, token = line.decode().strip().split()
        assert status == "READY"
        origin = f"http://127.0.0.1:{port}"
        async with httpx.AsyncClient(base_url=origin, trust_env=False) as client:
            assert "orchdesk" in (await client.get("/")).raise_for_status().text
            assert (await client.get("/settings")).status_code == 404
            settings = await client.get(f"/{token}/settings")
            assert settings.status_code == 200
            tag = os.environ.get("GITHUB_REF_NAME", "")
            if tag.startswith("orchestra-v"):
                assert tag == "orchestra-v" + settings.json()["app_version"]
            room = settings.json()["room_code"]
        async with websockets.connect(f"ws://127.0.0.1:{port}/{token}/ws/chat?room={room}",
                                      origin=origin) as ws:
            assert json.loads(await ws.recv())["type"] == "session_created"
            cast = json.loads(await ws.recv())
            assert cast["type"] == "cast" and cast.get("agents"), cast
            assert cast["agents"][0]["agent_id"] == "pat", cast
    finally:
        child.stdin.close()
        try:
            await asyncio.wait_for(child.wait(), 10)
        except asyncio.TimeoutError:
            child.kill()
            await child.wait()
            raise
    assert child.returncode == 0
    print("Packaged conductor smoke test passed")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        asyncio.run(smoke(sys.argv[1], folder))
