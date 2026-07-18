"""Disk-backed room memory store (one JSON file per room)."""

import json
import logging
from pathlib import Path

from .models import RoomMemory

logger = logging.getLogger("orchestra.memory")


class MemoryStore:
    def __init__(self, memory_dir: Path | str = "memory"):
        self._dir = Path(memory_dir)
        self._dir.mkdir(parents=True, exist_ok=True)

    def _path(self, room_id: str) -> Path:
        safe = "".join(c if c.isalnum() or c in "-_" else "_" for c in room_id)[:64] or "home"
        return self._dir / f"{safe}.json"

    def load(self, room_id: str) -> RoomMemory:
        path = self._path(room_id)
        if not path.exists():
            return RoomMemory(room_id=room_id)
        try:
            return RoomMemory.from_dict(json.loads(path.read_text()))
        except Exception:
            logger.warning(f"Room memory for '{room_id}' unreadable; starting fresh")
            return RoomMemory(room_id=room_id)

    def save(self, memory: RoomMemory) -> None:
        path = self._path(memory.room_id)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(memory.to_dict(), indent=2, ensure_ascii=False))
        tmp.replace(path)

    def clear(self, room_id: str) -> bool:
        path = self._path(room_id)
        if path.exists():
            path.unlink()
            return True
        return False
