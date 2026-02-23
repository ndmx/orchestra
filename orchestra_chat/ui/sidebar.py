"""Sidebar components."""

from pathlib import Path
from typing import Callable, Optional

from PyQt6.QtWidgets import (
    QFrame, QVBoxLayout, QHBoxLayout, QPushButton, 
    QLabel, QScrollArea, QWidget
)
from PyQt6.QtCore import Qt
from PyQt6.QtGui import QFont

from config import get_agent_configs, ASSETS_DIR, PROMPTS_DIR
from .components import AgentCard, ChatItem


def create_agent_sidebar(on_agent_click: Callable[[str], None], on_new_action: Callable) -> tuple:
    """Create the left sidebar with agent cards.
    
    Returns:
        Tuple of (sidebar_frame, agent_cards_dict, agent_colors, agent_avatars)
    """
    configs = get_agent_configs()
    agent_cards = {}
    agent_colors = {}
    agent_avatars = {}
    
    sidebar = QFrame()
    sidebar.setFixedWidth(120)
    sidebar.setStyleSheet("""
        QFrame {
            background-color: #14141f;
            border-radius: 12px;
        }
    """)
    
    layout = QVBoxLayout(sidebar)
    layout.setContentsMargins(8, 12, 8, 12)
    layout.setSpacing(8)
    
    agents_info = [
        ("alex", "Alex", "Moderator", configs["alex"].color),
        ("pat", "Pat", "Strategist", configs["pat"].color),
        ("elena", "Elena", "Skeptic", configs["elena"].color),
        ("rico", "Rico", "Wildcard", configs["rico"].color),
        ("leo", "Leo", "Tech", configs["leo"].color),
    ]
    
    for agent_id, name, role, color in agents_info:
        avatar_path = str(ASSETS_DIR / f"agent_{agent_id}.png")
        card = AgentCard(agent_id, name, role, color, avatar_path)
        card.clicked.connect(on_agent_click)
        layout.addWidget(card)
        agent_cards[agent_id] = card
        agent_colors[agent_id] = color
        agent_avatars[agent_id] = avatar_path
    
    # User
    agent_colors["user"] = "#00d4aa"
    agent_avatars["user"] = ""
    
    layout.addStretch()
    
    new_btn = QPushButton("New")
    new_btn.setFont(QFont("Helvetica Neue", 10))
    new_btn.setStyleSheet("""
        QPushButton {
            background-color: #2ecc71;
            color: white;
            border: none;
            border-radius: 6px;
            padding: 8px;
        }
        QPushButton:hover {
            background-color: #27ae60;
        }
    """)
    new_btn.clicked.connect(on_new_action)
    layout.addWidget(new_btn)
    
    return sidebar, agent_cards, agent_colors, agent_avatars


def create_chats_sidebar(
    sessions: list,
    on_session_click: Callable[[str], None],
    on_clear_history: Optional[Callable] = None
) -> QFrame:
    """Create the right sidebar with chat history.
    
    Args:
        sessions: List of ChatMetadata objects
        on_session_click: Callback when a chat is clicked
        on_clear_history: Optional callback to clear history
    
    Returns:
        The chats sidebar frame
    """
    sidebar = QFrame()
    sidebar.setFixedWidth(200)
    sidebar.setStyleSheet("""
        QFrame {
            background-color: #14141f;
            border-radius: 12px;
        }
    """)
    
    layout = QVBoxLayout(sidebar)
    layout.setContentsMargins(10, 12, 10, 12)
    layout.setSpacing(10)
    
    # Header
    header = QHBoxLayout()
    title = QLabel("Chats")
    title.setFont(QFont("Helvetica Neue", 12, QFont.Weight.Bold))
    title.setStyleSheet("color: #888899;")
    header.addWidget(title)
    header.addStretch()
    layout.addLayout(header)
    
    # Chats scroll area
    scroll = QScrollArea()
    scroll.setWidgetResizable(True)
    scroll.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
    scroll.setStyleSheet("""
        QScrollArea {
            background-color: transparent;
            border: none;
        }
        QScrollBar:vertical {
            background-color: #1a1a2e;
            width: 6px;
            border-radius: 3px;
        }
        QScrollBar::handle:vertical {
            background-color: #333355;
            border-radius: 3px;
            min-height: 20px;
        }
    """)
    
    container = QWidget()
    container.setStyleSheet("background-color: transparent;")
    container_layout = QVBoxLayout(container)
    container_layout.setContentsMargins(0, 0, 0, 0)
    container_layout.setSpacing(6)
    
    if sessions:
        for session in sessions[:20]:  # Limit to 20 most recent
            # Parse date for display
            date_str = session.created_at[:10] if session.created_at else "Unknown"
            
            item = ChatItem(
                session.id,
                session.title,
                date_str,
                session.message_count
            )
            item.clicked.connect(on_session_click)
            container_layout.addWidget(item)
    else:
        empty_label = QLabel("No chats yet")
        empty_label.setFont(QFont("Helvetica Neue", 10))
        empty_label.setStyleSheet("color: #555566;")
        empty_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        container_layout.addWidget(empty_label)
    
    container_layout.addStretch()
    scroll.setWidget(container)
    layout.addWidget(scroll, stretch=1)
    
    # Clear button (optional)
    if on_clear_history:
        clear_btn = QPushButton("Clear History")
        clear_btn.setFont(QFont("Helvetica Neue", 9))
        clear_btn.setStyleSheet("""
            QPushButton {
                background-color: #333344;
                color: #888899;
                border: none;
                border-radius: 6px;
                padding: 6px;
            }
            QPushButton:hover {
                background-color: #444455;
                color: #aaaaaa;
            }
        """)
        clear_btn.clicked.connect(on_clear_history)
        layout.addWidget(clear_btn)
    
    return sidebar


def get_agent_prompt(agent_id: str) -> str:
    """Load an agent's prompt from their markdown file."""
    prompt_file = PROMPTS_DIR / f"{agent_id}.md"
    if prompt_file.exists():
        return prompt_file.read_text()
    return f"No prompt found for {agent_id}"


# Keep old function for backwards compatibility
def create_sidebar(on_new_action) -> tuple:
    """Legacy function - creates agent sidebar only."""
    def dummy_click(agent_id): pass
    return create_agent_sidebar(dummy_click, on_new_action)
