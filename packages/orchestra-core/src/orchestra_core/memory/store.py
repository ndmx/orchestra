"""Disk-backed room memory store (one JSON file per room)."""

import asyncio
import json
import logging
import os
from pathlib import Path

from .models import RoomMemory

logger = logging.getLogger("orchestra.memory")


class MemoryStore:
    def __init__(self, memory_dir: Path | str = "memory"):
        self._dir = Path(memory_dir)
        self._dir.mkdir(parents=True, exist_ok=True)
        # Per-room async lock + generation counter. The lock serializes the
        # read-modify-write of a room so two concurrent summarizers can't lose
        # each other's update; the generation is bumped on clear() so an
        # in-flight update that started before an Amnesia Night can detect it and
        # refuse to resurrect wiped memory.
        self._locks: dict[str, asyncio.Lock] = {}
        self._generation: dict[str, int] = {}

    def _path(self, room_id: str) -> Path:
        safe = "".join(c if c.isalnum() or c in "-_" else "_" for c in room_id)[:64] or "home"
        return self._dir / f"{safe}.json"

    def _lock(self, room_id: str) -> asyncio.Lock:
        lock = self._locks.get(room_id)
        if lock is None:
            lock = asyncio.Lock()
            self._locks[room_id] = lock
        return lock

    def generation(self, room_id: str) -> int:
        """Current generation for a room; changes whenever it is cleared."""
        return self._generation.get(room_id, 0)

    def load(self, room_id: str) -> RoomMemory:
        path = self._path(room_id)
        if not path.exists():
            return RoomMemory(room_id=room_id)
        try:
            try:
                raw = path.read_text(encoding="utf-8")
            except UnicodeDecodeError:
                # Older releases used the system encoding on Windows.
                raw = path.read_text()
            return RoomMemory.from_dict(json.loads(raw))
        except Exception:
            logger.warning(f"Room memory for '{room_id}' unreadable; starting fresh")
            return RoomMemory(room_id=room_id)

    def save(self, memory: RoomMemory) -> None:
        path = self._path(memory.room_id)
        # Unique tmp name (pid-tagged) so a stray second writer can't clobber the
        # tmp mid-write; replace() is atomic on the same filesystem.
        tmp = path.with_suffix(f".{os.getpid()}.tmp")
        tmp.write_text(json.dumps(memory.to_dict(), indent=2, ensure_ascii=False), encoding="utf-8")
        tmp.replace(path)
        self.write_note(memory)

    def write_note(self, memory: RoomMemory) -> Path:
        """Write the readable copy next to the JSON. Point the folder at a vault
        and Obsidian (or any notes app that reads a folder) sees the room."""
        path = self._path(memory.room_id).with_suffix(".md")
        path.write_text(memory.to_markdown(), encoding="utf-8")
        return path

    def relocate(self, new_dir: Path | str) -> Path:
        """Switch the memory folder, copying existing rooms that are not already there."""
        dest = Path(new_dir).expanduser()
        dest.mkdir(parents=True, exist_ok=True)
        if dest.resolve() != self._dir.resolve():
            for src in self._dir.iterdir():
                if src.suffix not in {".json", ".md"} or not src.is_file():
                    continue
                target = dest / src.name
                if not target.exists():
                    target.write_bytes(src.read_bytes())
            self._dir = dest
        return self._dir

    def clear(self, room_id: str) -> bool:
        # Bump the generation so any summarizer update already in flight for this
        # room will decline to save (see apply_and_save), keeping the wipe honest.
        self._generation[room_id] = self.generation(room_id) + 1
        path = self._path(room_id)
        if path.exists():
            path.unlink()
            return True
        return False

    async def save_if_current(self, memory: RoomMemory, expected_generation: int) -> bool:
        """Persist a whole RoomMemory, but only if the room wasn't cleared meanwhile.

        Used for out-of-band writes (e.g. self-tune proposals) that already hold the
        object; skips the write if a clear() bumped the generation.
        """
        async with self._lock(memory.room_id):
            if self.generation(memory.room_id) != expected_generation:
                return False
            self.save(memory)
            return True

    async def apply_and_save(self, room_id: str, update: dict, timestamp: str,
                             expected_generation: int) -> RoomMemory | None:
        """Reload the room, fold in `update`, and persist — atomically per room.

        Returns the fresh RoomMemory on success, or None if the room was cleared
        (generation advanced) since the caller began summarizing, in which case
        the update is dropped rather than resurrecting wiped memory.
        """
        async with self._lock(room_id):
            if self.generation(room_id) != expected_generation:
                logger.info(f"Room '{room_id}' cleared mid-update; dropping stale memory update")
                return None
            latest = self.load(room_id)          # reload: don't clobber a peer's write
            latest.apply_update(update, timestamp)
            self.save(latest)
            return latest
