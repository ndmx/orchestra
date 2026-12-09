"""Private bridge from host microphone PCM to realtime transcription."""

import asyncio
import base64
import json
import logging

from fastapi import HTTPException, WebSocket
from websockets.asyncio.client import connect
from websockets.exceptions import WebSocketException

from conductor.local_admin import require_local_admin

logger = logging.getLogger(__name__)
SESSION = {
    "type": "session.update",
    "session": {
        "type": "transcription",
        "audio": {"input": {
            "format": {"type": "audio/pcm", "rate": 24000},
            "transcription": {"model": "gpt-live-transcribe"},
            "turn_detection": None,
        }},
    },
}
TRANSCRIPTION_EVENTS = {
    "input_audio_buffer.committed": ("committed", None),
    "conversation.item.input_audio_transcription.delta": ("delta", "delta"),
    "conversation.item.input_audio_transcription.completed": ("final", "transcript"),
    "conversation.item.input_audio_transcription.failed": ("failed", None),
}


async def relay_microphone(socket: WebSocket, key: str | None) -> None:
    try:
        require_local_admin(socket)
    except HTTPException:
        await socket.close(code=1008)
        return
    await socket.accept()
    if not key:
        await socket.send_json({"type": "error", "message": "Add an OpenAI API key in Settings to use Live Mic."})
        await socket.close()
        return

    try:
        async with connect(
            "wss://api.openai.com/v1/realtime?intent=transcription",
            additional_headers={"Authorization": f"Bearer {key}"},
            open_timeout=10,
        ) as upstream:
            await upstream.send(json.dumps(SESSION))

            async def send_audio():
                samples = 0
                while True:
                    message = await socket.receive()
                    if message["type"] == "websocket.disconnect":
                        return
                    audio = message.get("bytes")
                    if audio and len(audio) <= 9600 and len(audio) % 2 == 0:
                        samples += len(audio) // 2
                        await upstream.send(json.dumps({
                            "type": "input_audio_buffer.append",
                            "audio": base64.b64encode(audio).decode("ascii"),
                        }))
                    elif message.get("text") == "commit" and samples >= 2400:
                        samples = 0
                        await upstream.send('{"type":"input_audio_buffer.commit"}')

            async def receive_transcript():
                async for raw in upstream:
                    event = json.loads(raw)
                    kind = event.get("type")
                    if kind == "session.updated":
                        await socket.send_json({"type": "ready"})
                    elif kind == "error":
                        logger.warning("Realtime transcription rejected an event: %s", event.get("error", {}).get("code"))
                        await socket.send_json({"type": "error", "message": "OpenAI rejected the transcription session. Check your API access."})
                        return
                    elif kind in TRANSCRIPTION_EVENTS:
                        name, field = TRANSCRIPTION_EVENTS[kind]
                        await socket.send_json({"type": name, "id": event.get("item_id"),
                                                "text": event.get(field, "") if field else ""})

            tasks = {asyncio.create_task(send_audio()), asyncio.create_task(receive_transcript())}
            try:
                complete, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
                for task in complete:
                    task.result()
            finally:
                for task in tasks:
                    task.cancel()
                await asyncio.gather(*tasks, return_exceptions=True)
    except (OSError, TimeoutError, WebSocketException):
        logger.warning("Realtime transcription connection failed")
        try:
            await socket.send_json({"type": "error", "message": "Could not connect to OpenAI transcription."})
        except (OSError, RuntimeError):
            pass
    finally:
        try:
            await socket.close()
        except (OSError, RuntimeError):
            pass
