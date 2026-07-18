"""Room memory: what the personas remember about you and each other across shows."""

from dataclasses import dataclass, field
from typing import Optional


@dataclass
class RoomMemory:
    """Persistent memory for one 'room' (a user's ongoing relationship with the cast).

    - guest_facts: durable things learned about the guest (name, interests, decisions)
    - episodes:    a log of past shows [{topic, summary, landing, ts}] for "previously on"
    - persona_notes: per-persona running notes + stances, so Elena can remember she
                     was skeptical of remote work last time, Rico can hold a grudge, etc.
    """
    room_id: str
    guest_facts: list[str] = field(default_factory=list)
    episodes: list[dict] = field(default_factory=list)
    persona_notes: dict[str, dict] = field(default_factory=dict)

    def to_dict(self) -> dict:
        return {
            "room_id": self.room_id,
            "guest_facts": self.guest_facts,
            "episodes": self.episodes,
            "persona_notes": self.persona_notes,
        }

    @classmethod
    def from_dict(cls, d: dict) -> "RoomMemory":
        return cls(
            room_id=d.get("room_id", "home"),
            guest_facts=list(d.get("guest_facts", [])),
            episodes=list(d.get("episodes", [])),
            persona_notes=dict(d.get("persona_notes", {})),
        )

    def is_empty(self) -> bool:
        return not (self.guest_facts or self.episodes or self.persona_notes)

    # --- injection: what each persona is told they remember ---

    def brief_for(self, agent_id: str, recent_episodes: int = 3) -> str:
        """A compact memory brief appended to a persona's system prompt.

        Empty string when there's nothing to remember (first-ever show).
        """
        parts: list[str] = []
        if self.guest_facts:
            facts = "\n".join(f"- {f}" for f in self.guest_facts[-8:])
            parts.append(f"What you know about the guest:\n{facts}")

        if self.episodes:
            recent = self.episodes[-recent_episodes:]
            lines = [f"- {e.get('topic', 'a topic')}: {e.get('landing') or e.get('summary', '')}"
                     for e in recent]
            parts.append("Previously on the show:\n" + "\n".join(lines))

        note = self.persona_notes.get(agent_id) or {}
        if note.get("notes"):
            parts.append(f"Your running notes to self:\n{note['notes']}")
        if note.get("stances"):
            stances = "\n".join(f"- {s}" for s in note["stances"][-6:])
            parts.append(
                "Positions you've taken before (stay consistent, or change your mind "
                f"deliberately and say so):\n{stances}"
            )

        if not parts:
            return ""
        body = "\n\n".join(parts)
        return (
            "\n\n---\n\n## What You Remember\n\n"
            "You've been in this room before. This is real continuity, not a script — "
            "reference it naturally when it's relevant, don't recite it.\n\n"
            f"{body}\n"
        )

    # --- mutation from a summarizer pass ---

    def apply_update(self, update: dict, timestamp: str) -> None:
        """Fold a summarizer's structured update into memory (all fields optional)."""
        for fact in update.get("guest_facts_add", []) or []:
            fact = str(fact).strip()
            if fact and fact not in self.guest_facts:
                self.guest_facts.append(fact)
        self.guest_facts = self.guest_facts[-40:]           # bound growth

        ep = update.get("episode")
        if isinstance(ep, dict) and (ep.get("topic") or ep.get("summary")):
            self.episodes.append({
                "topic": str(ep.get("topic", ""))[:120],
                "summary": str(ep.get("summary", ""))[:600],
                "landing": str(ep.get("landing", ""))[:300],
                "ts": timestamp,
            })
            self.episodes = self.episodes[-30:]

        for agent_id, note in (update.get("persona_notes") or {}).items():
            if not isinstance(note, dict):
                continue
            slot = self.persona_notes.setdefault(agent_id, {"notes": "", "stances": []})
            if note.get("notes"):
                slot["notes"] = str(note["notes"])[:600]
            for stance in note.get("stances_add", []) or []:
                stance = str(stance).strip()
                if stance and stance not in slot["stances"]:
                    slot["stances"].append(stance)
            slot["stances"] = slot["stances"][-12:]

    def recap(self, max_items: int = 3) -> Optional[str]:
        """A one-liner 'previously on Orchestra' for the UI, or None if new."""
        if not self.episodes:
            return None
        recent = self.episodes[-max_items:]
        topics = ", ".join(e.get("topic", "a topic") for e in recent if e.get("topic"))
        return f"Previously: {topics}" if topics else None
