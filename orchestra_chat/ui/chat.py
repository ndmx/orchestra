"""Chat components."""

from datetime import datetime

from PyQt6.QtWidgets import QFrame, QScrollArea, QWidget, QVBoxLayout, QHBoxLayout, QLabel
from PyQt6.QtCore import Qt, QTimer
from PyQt6.QtGui import QFont

from .components import CircularAvatar


class ChatMessage(QFrame):
    """Single chat message widget (Discord/Slack style)."""
    
    def __init__(self, speaker: str, content: str, color: str, avatar_path: str, timestamp: str, parent=None):
        super().__init__(parent)
        self._setup_ui(speaker, content, color, avatar_path, timestamp)
    
    def _setup_ui(self, speaker: str, content: str, color: str, avatar_path: str, timestamp: str):
        self.setStyleSheet("""
            ChatMessage {
                background-color: transparent;
                border: none;
                padding: 4px;
            }
            ChatMessage:hover {
                background-color: #1a1a2e;
                border-radius: 8px;
            }
        """)
        
        layout = QHBoxLayout(self)
        layout.setContentsMargins(8, 6, 8, 6)
        layout.setSpacing(12)
        layout.setAlignment(Qt.AlignmentFlag.AlignTop)
        
        avatar = CircularAvatar(avatar_path, size=40)
        layout.addWidget(avatar, alignment=Qt.AlignmentFlag.AlignTop)
        
        content_layout = QVBoxLayout()
        content_layout.setSpacing(2)
        
        header_layout = QHBoxLayout()
        header_layout.setSpacing(8)
        
        name_label = QLabel(speaker)
        name_label.setFont(QFont("Helvetica Neue", 12, QFont.Weight.Bold))
        name_label.setStyleSheet(f"color: {color};")
        header_layout.addWidget(name_label)
        
        time_label = QLabel(timestamp)
        time_label.setFont(QFont("Helvetica Neue", 10))
        time_label.setStyleSheet("color: #666688;")
        header_layout.addWidget(time_label)
        
        header_layout.addStretch()
        content_layout.addLayout(header_layout)
        
        message_label = QLabel(content)
        message_label.setFont(QFont("Helvetica Neue", 12))
        message_label.setStyleSheet("color: #e0e0e0;")
        message_label.setWordWrap(True)
        message_label.setTextInteractionFlags(Qt.TextInteractionFlag.TextSelectableByMouse)
        content_layout.addWidget(message_label)
        
        layout.addLayout(content_layout, stretch=1)


class ChatWindow(QScrollArea):
    """Scrollable chat window containing all messages."""
    
    def __init__(self, parent=None):
        super().__init__(parent)
        self._setup_ui()
    
    def _setup_ui(self):
        self.setWidgetResizable(True)
        self.setHorizontalScrollBarPolicy(Qt.ScrollBarPolicy.ScrollBarAlwaysOff)
        self.setStyleSheet("""
            QScrollArea {
                background-color: #12121f;
                border: none;
                border-radius: 12px;
            }
            QScrollBar:vertical {
                background-color: #1a1a2e;
                width: 8px;
                border-radius: 4px;
            }
            QScrollBar::handle:vertical {
                background-color: #333355;
                border-radius: 4px;
                min-height: 20px;
            }
            QScrollBar::handle:vertical:hover {
                background-color: #444466;
            }
        """)
        
        self.container = QWidget()
        self.container.setStyleSheet("background-color: transparent;")
        self.layout = QVBoxLayout(self.container)
        self.layout.setContentsMargins(8, 8, 8, 8)
        self.layout.setSpacing(4)
        self.layout.addStretch()
        
        self.setWidget(self.container)
    
    def add_message(self, speaker: str, content: str, color: str, avatar_path: str):
        """Add a new message to the chat."""
        timestamp = datetime.now().strftime("%I:%M %p")
        
        message = ChatMessage(speaker, content, color, avatar_path, timestamp)
        self.layout.insertWidget(self.layout.count() - 1, message)
        
        QTimer.singleShot(100, self._scroll_to_bottom)
    
    def _scroll_to_bottom(self):
        """Scroll to the bottom of the chat."""
        scrollbar = self.verticalScrollBar()
        scrollbar.setValue(scrollbar.maximum())
    
    def clear(self):
        """Clear all messages."""
        while self.layout.count() > 1:
            item = self.layout.takeAt(0)
            if item.widget():
                item.widget().deleteLater()

