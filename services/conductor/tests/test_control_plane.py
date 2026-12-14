"""Conductor routes for settings, rooms, and outside seats."""

import os
import sys
import tempfile
from pathlib import Path

_TMP = Path(tempfile.mkdtemp())
os.environ["ORCHESTRA_DATA_DIR"] = str(_TMP)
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


def _until(ws, type_name, forbid=()):
    seen = []
    for _ in range(40):
        message = ws.receive_json()
        seen.append(message.get("type"))
        assert message.get("type") not in forbid, message
        if message.get("type") == type_name:
            return message
    raise AssertionError(f"no {type_name} in {seen}")


def test_room_call_relays_webrtc_to_the_other_person():
    with TestClient(main.app) as client:
        code = client.post("/rooms").json()["code"]
        with client.websocket_connect(f"/ws/chat?room={code}&name=Ada") as ada:
            ada_hello = _until(ada, "call_hello")
            ada_id = ada_hello["peer_id"]
            with client.websocket_connect(f"/ws/chat?room={code}&name=Grace") as grace:
                joined = _until(ada, "peer_joined")
                assert joined["name"] == "Grace"
                grace_hello = _until(grace, "call_hello")
                grace_id = grace_hello["peer_id"]
                assert any(peer["id"] == ada_id and peer["name"] == "Ada" for peer in grace_hello["peers"])

                ada.send_json({
                    "type": "webrtc_signal",
                    "to": grace_id,
                    "kind": "offer",
                    "sdp": {"type": "offer", "sdp": "v=0"},
                })
                ada.send_json({
                    "type": "webrtc_signal",
                    "to": grace_id,
                    "kind": "offer",
                    "sdp": {"type": "offer", "sdp": "x" * 40000},
                })
                ada.send_json({
                    "type": "call_state",
                    "name": "Ada Lovelace",
                    "mic": True,
                    "camera": False,
                    "in_call": True,
                })
                signal = _until(grace, "webrtc_signal", forbid=())
                assert signal["from_peer"] == ada_id
                assert signal["kind"] == "offer"
                assert signal["sdp"]["sdp"] == "v=0"
                state = _until(grace, "peer_state", forbid=("webrtc_signal",))
                assert state["peer_id"] == ada_id
                assert state["name"] == "Ada Lovelace"
                assert state["mic"] is True
                assert state["in_call"] is True

            left = _until(ada, "peer_left")
            assert left["peer_id"] == grace_id


def test_call_hello_carries_the_host_relay():
    with TestClient(main.app) as client:
        code = client.post("/rooms").json()["code"]
        with client.websocket_connect(f"/ws/chat?room={code}&name=Ada") as ada:
            hello = _until(ada, "call_hello")
        urls = [row["urls"] for row in hello["ice_servers"]]
        assert "stun:stun.l.google.com:19302" in urls
        assert "stun:stun.cloudflare.com:3478" in urls

        saved = client.put("/settings", json={
            "ice_servers": "stun:stun.example.com:3478\nturn:turn.example.com:3478 ada secret\njavascript:alert(1)",
        })
        assert saved.status_code == 200
        with client.websocket_connect(f"/ws/chat?room={code}&name=Ada") as ada:
            hello = _until(ada, "call_hello")
        servers = hello["ice_servers"]
        assert servers[0] == {"urls": "stun:stun.example.com:3478"}
        assert servers[1]["urls"] == "turn:turn.example.com:3478"
        assert servers[1]["username"] == "ada"
        assert servers[1]["credential"] == "secret"
        assert len(servers) == 2

        rejected = client.put("/settings", json={"ice_servers": "not a server"})
        assert rejected.status_code == 422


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

        reset = client.put("/seats/pat", json={"reset_model": True})
        assert reset.status_code == 200
        seats = client.get("/settings").json()["seats"]
        pat = next(seat for seat in seats if seat["id"] == "pat")
        assert pat["model_name"] == pat["default_model"]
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


def test_desktop_key_management_requires_local_origin_and_updates_sessions(monkeypatch, tmp_path):
    from orchestra_core.session.store import SessionStore

    monkeypatch.setattr(main, "KEYS_FILE", tmp_path / "keys.json")
    monkeypatch.setattr(main, "sessions", SessionStore(chats_dir=tmp_path / "chats"))
    session = main.sessions.get_or_create()
    payload = {"openai": "test-key"}

    with TestClient(main.app, base_url="http://127.0.0.1", client=("127.0.0.1", 50000)) as client:
        foreign = {"Origin": "https://example.test"}
        assert client.post("/api-keys", json=payload, headers=foreign).status_code == 403
        assert client.delete("/api-keys", headers=foreign).status_code == 403
        assert client.post("/updates/quit", headers=foreign).status_code == 403
        assert client.post("/api-keys", json=payload, headers={"Origin": "http://127.0.0.1"}).status_code == 200
        assert session.keystore.get("OPENAI_API_KEY") == "test-key"
        assert client.get("/api-keys/status").json()["openai"] is True
        assert client.delete("/api-keys").status_code == 200
        assert "OPENAI_API_KEY" not in session.keystore.known_names()
        assert main.KEYS_FILE.read_text() == "{}"

def test_local_model_browser_and_validation_are_host_only(tmp_path):
    (tmp_path / "checkpoints").mkdir()
    invalid = tmp_path / "invalid.gguf"
    invalid.write_bytes(b"not a model")
    (tmp_path / "other.txt").touch()
    with TestClient(main.app, base_url="http://127.0.0.1", client=("127.0.0.1", 50000)) as client:
        url = "/local-model/files"
        params = {"directory": str(tmp_path)}
        assert client.get(url, params=params, headers={"Origin": "https://example.test"}).status_code == 403
        response = client.get(url, params=params)
        assert [row["name"] for row in response.json()["models"]] == ["invalid.gguf"]
        assert [row["name"] for row in response.json()["folders"]] == ["checkpoints"]
        assert client.post("/local-model", json={"path": str(invalid)}).status_code == 400
        assert client.put("/local-model/agents", json={"agents": ["alex"]}).status_code == 409
        assert client.get("/local-model").json()["phase"] == "idle"


def test_stage_card_payload_is_bounded_plain_text():
    assert main._stage_card({"title": "", "items": ["hello"]}, "Alex") is None
    assert main._stage_card({"title": "Comparison", "items": "not a list"}, "Alex") is None
    card = main._stage_card({"title": " A " * 100, "items": [" B " * 100, "", 7, "Discarded"]}, "Alex")
    assert card["type"] == "stage_card"
    assert len(card["title"]) == 80
    assert len(card["items"]) == 1
    assert len(card["items"][0]) == 160
    assert card["speaker"] == "Alex"


def test_agent_speech_uses_saved_openai_key_and_seat_voice(monkeypatch):
    import openai

    class SpeechClient:
        def __init__(self, **options):
            assert options["api_key"] == "test-key"
            self.audio = self
            self.speech = self

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        async def create(self, **options):
            assert options["voice"] == "sage"
            assert options["input"] == "A short reply."
            return type("Speech", (), {"content": b"test audio"})()

    monkeypatch.setattr(openai, "AsyncOpenAI", SpeechClient)
    with TestClient(main.app, base_url="http://127.0.0.1", client=("127.0.0.1", 50000)) as client:
        payload = {"agent": "elena", "text": "A short reply."}
        monkeypatch.setattr(main.sessions.default_keystore, "get", lambda name: None)
        assert client.post("/agent-speech", json=payload).status_code == 409
        monkeypatch.setattr(main.sessions.default_keystore, "get", lambda name: "test-key")
        audio = client.post("/agent-speech", json=payload)
        assert audio.headers["content-type"] == "audio/mpeg"
        assert audio.content == b"test audio"


def test_live_mic_websocket_is_host_only_and_requires_key(monkeypatch):
    from starlette.websockets import WebSocketDisconnect
    import pytest

    monkeypatch.setattr(main.sessions.default_keystore, "get", lambda name: None)
    with TestClient(main.app, base_url="http://127.0.0.1", client=("127.0.0.1", 50000)) as client:
        with pytest.raises(WebSocketDisconnect) as denied:
            with client.websocket_connect("ws://127.0.0.1/ws/live-mic", headers={"Origin": "https://example.test"}):
                pass
        assert denied.value.code == 1008
        with client.websocket_connect("ws://127.0.0.1/ws/live-mic", headers={"Origin": "http://127.0.0.1"}) as socket:
            assert "OpenAI API key" in socket.receive_json()["message"]


def test_live_mic_relay_streams_pcm_and_returns_final_transcript(monkeypatch):
    import asyncio
    import base64
    import json
    from conductor import live_mic

    class Transcriber:
        events = None

        async def __aenter__(self):
            self.events = asyncio.Queue()
            return self

        async def __aexit__(self, *args):
            return None

        async def send(self, raw):
            event = json.loads(raw)
            if event["type"] == "session.update":
                assert event["session"]["audio"]["input"]["format"]["rate"] == 24000
                await self.events.put({"type": "session.updated"})
            elif event["type"] == "input_audio_buffer.append":
                assert len(base64.b64decode(event["audio"])) == 5760
            elif event["type"] == "input_audio_buffer.commit":
                await self.events.put({"type": "input_audio_buffer.committed", "item_id": "one"})
                await self.events.put({"type": "conversation.item.input_audio_transcription.completed",
                                       "item_id": "one", "transcript": "A complete thought."})

        def __aiter__(self):
            return self

        async def __anext__(self):
            return json.dumps(await self.events.get())

    monkeypatch.setattr(live_mic, "connect", lambda *args, **kwargs: Transcriber())
    monkeypatch.setattr(main.sessions.default_keystore, "get", lambda name: "test-key")
    with TestClient(main.app, base_url="http://127.0.0.1", client=("127.0.0.1", 50000)) as client:
        with client.websocket_connect("ws://127.0.0.1/ws/live-mic", headers={"Origin": "http://127.0.0.1"}) as socket:
            assert socket.receive_json()["type"] == "ready"
            socket.send_bytes(b"\0" * 5760)
            socket.send_text("commit")
            assert socket.receive_json()["type"] == "committed"
            assert socket.receive_json() == {"type": "final", "id": "one", "text": "A complete thought."}


def test_host_interrupt_cancels_stream_and_allows_next_turn(monkeypatch):
    import asyncio
    from types import SimpleNamespace
    from orchestra_core.session.store import Session

    cancelled = []

    async def stream(text, speaker):
        if text == "First turn":
            try:
                yield {"type": "thinking", "agent_name": "Alex", "data": ""}
                await asyncio.sleep(30)
            finally:
                cancelled.append(True)
        else:
            yield {"type": "done", "agent_name": "Alex", "full_content": "New answer."}

    panel = SimpleNamespace(scenario=SimpleNamespace(blind=False, cast=[]), agents={},
                            state=SimpleNamespace(phase=SimpleNamespace(value="discussion")),
                            process_user_input_stream=stream)
    monkeypatch.setattr(Session, "orchestrator", property(lambda session: panel))
    with TestClient(main.app, base_url="http://127.0.0.1", client=("127.0.0.1", 50000)) as client:
        current = client.get("/rooms/current").json()
        room = current["code"]
        other_mode = next(mode for mode in main.control.SCENARIOS if mode != current["scenario"])
        with client.websocket_connect(f"ws://127.0.0.1/ws/chat?room={room}",
                                      headers={"Origin": "http://127.0.0.1"}) as socket:
            _until(socket, "call_hello")
            socket.send_json({"content": "First turn"})
            _until(socket, "agent_start")
            assert client.put("/settings", json={"scenario": other_mode}).status_code == 409
            assert client.post("/reset").status_code == 409
            assert client.put("/settings", json={"updates_automatic": False}).status_code == 200
            socket.send_json({"type": "interrupt"})
            _until(socket, "turn_interrupted")
            assert cancelled == [True]
            socket.send_json({"content": "Second turn"})
            assert _until(socket, "agent_done")["full_content"] == "New answer."


def test_stage_image_upload_and_broadcast(monkeypatch, tmp_path):
    monkeypatch.setattr(main, "STAGE_MEDIA_DIR", tmp_path)
    with TestClient(main.app, base_url="http://127.0.0.1", client=("127.0.0.1", 50000)) as client:
        room = client.get("/rooms/current").json()["code"]
        assert client.post("/stage/assets", files={"file": ("bad.svg", b"<svg/>", "image/svg+xml")}).status_code == 415
        png = b"\x89PNG\r\n\x1a\n" + b"test"
        asset = client.post("/stage/assets", files={"file": ("Storyboard.png", png, "image/png")}).json()
        assert client.get(asset["url"]).content == png
        assert client.get("/stage/assets").json() == [asset]
        with client.websocket_connect(f"ws://127.0.0.1/ws/chat?room={room}") as socket:
            _until(socket, "call_hello")
            assert client.put("/stage/card", json={"image_id": asset["id"], "focus": "center"}).status_code == 200
            card = _until(socket, "stage_card")
            assert card["image"] == asset
            assert card["focus"] == "center"
            assert client.delete("/stage/card").status_code == 200


def test_workspace_local_validation_persistence_and_mcp(monkeypatch, tmp_path):
    from conductor.workspace import CONTROLS

    path = tmp_path / "workspace.json"
    monkeypatch.setattr(main, "WORKSPACE_FILE", path)
    layout = {"order": list(reversed(CONTROLS)), "hidden": ["cast"]}
    with TestClient(main.app, base_url="http://127.0.0.1", client=("127.0.0.1", 50000)) as client:
        assert client.get("/workspace").json()["order"] == list(CONTROLS)
        assert client.put("/workspace", json=layout, headers={"Origin": "https://example.com"}).status_code == 403
        assert client.put("/workspace", json={**layout, "hidden": ["record"]}).status_code == 422
        assert client.put("/workspace", json={**layout, "order": ["cast"]}).status_code == 422
        result = _handle(client, {
            "jsonrpc": "2.0", "id": 1, "method": "tools/call",
            "params": {"name": "orchestra_workspace_apply", "arguments": layout},
        })
        assert not result["result"].get("isError")
        assert client.get("/workspace").json() == layout
        assert main.read_workspace(path).model_dump() == layout


def test_workspace_model_preview_requires_explicit_apply(monkeypatch, tmp_path):
    from types import SimpleNamespace
    from conductor.workspace import Workspace

    path = tmp_path / "workspace.json"
    monkeypatch.setattr(main, "WORKSPACE_FILE", path)
    initial = Workspace()
    proposal = Workspace(hidden=["cast"])

    async def generate(prompt, messages):
        assert "move the controls" in messages[0]["content"]
        assert "Only toolbar order and visibility" in prompt
        return proposal.model_dump_json()

    agent = SimpleNamespace(provider=SimpleNamespace(generate=generate))
    engine = SimpleNamespace(agents={"host": agent}, single_speaker=lambda: "host")
    with TestClient(main.app, base_url="http://127.0.0.1", client=("127.0.0.1", 50000)) as client:
        monkeypatch.setattr(main.sessions, "get", lambda _: SimpleNamespace(
            orchestrator=SimpleNamespace(engine=engine),
        ))
        result = client.post("/workspace/propose", json={
            "instruction": "move the controls", "workspace": initial.model_dump(),
        })
        assert result.status_code == 200
        assert result.json() == proposal.model_dump()
        assert not path.exists()



def test_non_show_settings_preserve_live_engine(monkeypatch):
    from types import SimpleNamespace

    with TestClient(main.app) as client:
        room = main.control.ensure_room()
        engine = object()
        live = SimpleNamespace(started=True, orchestrator=engine)
        calls = []
        live.rebuild = lambda: calls.append(True)
        monkeypatch.setattr(main.sessions, "get", lambda _: live)

        response = client.put("/settings", json={
            "scenario": room.scenario,
            "cast": room.cast,
            "memory_dir": str(main.control._memory()._dir),
            "updates_automatic": False,
        })
        assert response.status_code == 200
        assert calls == []

        rejected = client.put("/settings", json={"scenario": "blind_panel", "cast": ["unknown"]})
        assert rejected.status_code == 422
        assert room.scenario == response.json()["scenario"]
        assert calls == []

        scenario = next(item for item in main.control.SCENARIOS if item != room.scenario)
        assert client.put("/settings", json={"scenario": scenario}).status_code == 200
        assert calls == [True]



def test_reset_defaults_to_home_room_without_resetting_other_sessions(monkeypatch):
    from orchestra_core.session.store import Session

    reset = []
    monkeypatch.setattr(Session, "reset", lambda session: reset.append(session.id))
    with TestClient(main.app, base_url="http://127.0.0.1", client=("127.0.0.1", 50000)) as client:
        home = main.control.ensure_room().session_id
        other = main.sessions.create().id
        assert client.post("/reset").status_code == 200
        assert reset == [home]
        assert client.post("/reset", params={"session_id": other}).status_code == 200
        assert reset == [home, other]


def test_new_room_has_its_own_season_memory():
    with TestClient(main.app, base_url="http://127.0.0.1", client=("127.0.0.1", 50000)) as client:
        home = main.sessions.get(main.control.ensure_room().session_id)
        home.memory.episodes.append({"topic": "Only for the home cast"})
        main.memory.save(home.memory)
        second = client.post("/rooms").json()
        session = main.sessions.get(second["session_id"])
        assert session.room_id != home.room_id
        assert session.memory.recap() is None
        session.memory.episodes.append({"topic": "Second room"})
        main.memory.save(session.memory)
        client.delete("/memory")
        assert session.memory.recap() == "Previously: Second room"


def test_clear_keys_and_update_preferences_on_a_live_room(monkeypatch, tmp_path):
    monkeypatch.setattr(main, "KEYS_FILE", tmp_path / "keys.json")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "")
    with TestClient(main.app, base_url="http://127.0.0.1", client=("127.0.0.1", 50000)) as client:
        client.put("/settings", json={"scenario": "podcast_panel", "cast": ["elena"]})
        assert client.post("/api-keys", json={"anthropic": "dummy-provider-key"}).is_success
        session = main.sessions.get(main.control.ensure_room().session_id)
        before = session.orchestrator
        client.put("/settings", json={"updates_automatic": False})
        assert session.orchestrator is before
        assert client.delete("/api-keys").is_success
        assert not session.started
        assert not session.keystore.get("ANTHROPIC_API_KEY")
        assert main.KEYS_FILE.read_text() == "{}"
