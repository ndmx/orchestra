"""Action persistence manager (handles chat logs)."""

import json
import uuid
from datetime import datetime
from pathlib import Path
from typing import Optional

from .models import ChatMetadata


class ActionManager:
    """Manages Orchestra action/chat persistence."""

    def __init__(self, chats_dir: Path | str = "chats"):
        self.chats_dir = Path(chats_dir)
        self.chats_dir.mkdir(exist_ok=True)
        self.current_chat_id: Optional[str] = None
        self.current_chat_data: dict = {}
    
    def start_new_action(self, title: Optional[str] = None) -> str:
        """Start a new Orchestra action (chat run)."""
        if self.current_chat_id:
            self.save_current_chat()
        
        timestamp = datetime.now()
        # uuid suffix prevents same-second collisions between concurrent sessions
        self.current_chat_id = f"{timestamp.strftime('%Y%m%d_%H%M%S')}{uuid.uuid4().hex[:4]}"
        
        self.current_chat_data = {
            "id": self.current_chat_id,
            "title": title or f"Action {self.current_chat_id}",
            "created_at": timestamp.isoformat(),
            "ended_at": None,
            "topics_discussed": [],
            "conversation": [],
            "agent_summaries": {},
        }
        
        return self.current_chat_id
    
    def add_message(
        self,
        speaker: str,
        content: str,
        phase: str,
        metadata: Optional[dict] = None,
    ):
        """Add a message to the current chat/action."""
        if not self.current_chat_id:
            self.start_new_action()
        
        message = {
            "timestamp": datetime.now().isoformat(),
            "speaker": speaker,
            "content": content,
            "phase": phase,
        }
        
        if metadata:
            message.update(metadata)
        
        self.current_chat_data["conversation"].append(message)
    
    def add_topic(self, topic: str):
        """Add a discussed topic to the current chat/action."""
        if topic and topic not in self.current_chat_data.get("topics_discussed", []):
            self.current_chat_data.setdefault("topics_discussed", []).append(topic)
    
    def save_current_chat(self) -> Optional[Path]:
        """Save the current chat/action to disk."""
        if not self.current_chat_id or not self.current_chat_data.get("conversation"):
            return None
        
        self.current_chat_data["ended_at"] = datetime.now().isoformat()
        
        title_slug = self.current_chat_data.get("title", "action")
        title_slug = "".join(c if c.isalnum() or c == " " else "_" for c in title_slug)
        title_slug = title_slug.replace(" ", "_").lower()[:50]
        
        filename = f"{self.current_chat_id}_{title_slug}.json"
        filepath = self.chats_dir / filename
        
        with open(filepath, "w", encoding="utf-8") as f:
            json.dump(self.current_chat_data, f, indent=2, ensure_ascii=False)
        
        return filepath
    
    def load_chat(self, chat_id: str) -> Optional[dict]:
        """Load a chat/action by ID."""
        for filepath in self.chats_dir.glob(f"{chat_id}_*.json"):
            with open(filepath, "r", encoding="utf-8") as f:
                return json.load(f)
        return None
    
    def list_chats(self) -> list[ChatMetadata]:
        """List all saved chats."""
        chats = []
        
        for filepath in sorted(self.chats_dir.glob("*.json"), reverse=True):
            try:
                with open(filepath, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    chats.append(ChatMetadata(
                        id=data.get("id", filepath.stem),
                        title=data.get("title", "Untitled"),
                        created_at=data.get("created_at", ""),
                        ended_at=data.get("ended_at"),
                        topics_discussed=data.get("topics_discussed", []),
                        message_count=len(data.get("conversation", [])),
                    ))
            except (json.JSONDecodeError, KeyError):
                continue
        
        return chats
    
    def delete_chat(self, chat_id: str) -> bool:
        """Delete a chat/action by ID."""
        for filepath in self.chats_dir.glob(f"{chat_id}_*.json"):
            filepath.unlink()
            return True
        return False
    
    def export_transcript(self, chat_id: Optional[str] = None) -> str:
        """Export a chat/action as a readable transcript."""
        if chat_id:
            data = self.load_chat(chat_id)
        else:
            data = self.current_chat_data
        
        if not data:
            return ""
        
        lines = [
            f"# {data.get('title', 'Orchestra Action')}",
            f"Date: {data.get('created_at', 'Unknown')}",
            "",
            "---",
            "",
        ]
        
        for msg in data.get("conversation", []):
            speaker = msg.get("speaker", "Unknown").upper()
            content = msg.get("content", "")
            lines.append(f"**{speaker}**: {content}")
            lines.append("")
        
        return "\n".join(lines)

