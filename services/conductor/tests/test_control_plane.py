"""Conductor routes for settings, rooms, and outside seats."""

import os
import sys
import tempfile
from pathlib import Path

_TMP = Path(tempfile.mkdtemp())
os.environ["ORCHESTRA_CHATS_DIR"] = str(_TMP / "chats")
os.environ["ORCHESTRA_MEMORY_DIR"] = str(_TMP / "memory")
os.environ["ORCHESTRA_CONTROL_FILE"] = str(_TMP / "control.json")
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src" / "conductor"))

import main  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from mcp_stdio import _handle  # noqa: E402


def test_room_join_floor_and_turn():
    with TestClient(main.app) as client:
        created = client.post("/rooms")
        assert created.status_code == 200
        code = created.json()["code"]
        host = created.json()["host_token"]

        joined = client.post("/rooms/join", json={
            "code": code,
            "display_name": "Ada",
            "agents": [{"name": "Grokbot"}],
        })
        assert joined.status_code == 200
        body = joined.json()
        grokbot = body["agents"][0]["id"]
        guest = body["token"]

        denied = client.post(f"/rooms/{code}/turns", json={
            "seat_id": grokbot, "content": "no", "token": "wrong",
        })
        assert denied.status_code == 403

        floor = client.post(f"/rooms/{code}/floor", json={"seat_id": grokbot, "token": guest})
        assert floor.status_code == 200
        assert client.get(f"/rooms/{code}").json()["floor_seat"] == grokbot

        said = client.post(f"/rooms/{code}/turns", json={
            "seat_id": grokbot, "content": "I disagree with the landing.", "token": guest,
        })
        assert said.status_code == 200
        text = client.get("/transcript", params={"code": code}).json()["text"]
        assert "Grokbot: I disagree with the landing." in text
        assert client.get(f"/rooms/{code}").json()["floor_seat"] is None

        # The host can add a seat too.
        added = client.post(f"/rooms/{code}/seats", json={"name": "Muse", "token": host})
        assert added.status_code == 200
        assert added.json()["kind"] == "external"


def test_settings_memory_folder_and_model():
    with TestClient(main.app) as client:
        vault = _TMP / "vault"
        saved = client.put("/settings", json={
            "memory_dir": str(vault),
            "scenario": "blind_panel",
            "cast": ["alex", "elena"],
            "public_url": "http://192.168.1.20:8000",
        })
        assert saved.status_code == 200
        body = saved.json()
        assert body["scenario"] == "blind_panel"
        assert body["cast"] == ["alex", "elena"]
        assert (vault / "home.md").exists()

        model = client.put("/seats/pat", json={"model_name": "gpt-5.4", "max_tokens": 300})
        assert model.status_code == 200
        assert model.json()["model_name"] == "gpt-5.4"
        assert model.json()["max_tokens"] == 300
        listed = client.get("/settings").json()["seats"]
        pat = next(seat for seat in listed if seat["id"] == "pat")
        assert pat["model_name"] == "gpt-5.4"
        assert pat["max_tokens"] == 300


def test_mcp_tool_reads_settings():
    with TestClient(main.app) as client:
        reply = _handle(client, {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/list",
        })
        names = [tool["name"] for tool in reply["result"]["tools"]]
        assert "orchestra_speak" in names
        assert "orchestra_join" in names

        reply = _handle(client, {
            "jsonrpc": "2.0",
            "id": 2,
            "method": "tools/call",
            "params": {"name": "orchestra_settings_get", "arguments": {}},
        })
        assert "room_code" in reply["result"]["content"][0]["text"]
