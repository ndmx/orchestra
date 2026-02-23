"""Reusable UI components."""

from pathlib import Path

from PyQt6.QtWidgets import (
    QLabel, QFrame, QVBoxLayout, QHBoxLayout, QDialog, 
    QScrollArea, QWidget, QPushButton, QTextEdit
)
from PyQt6.QtCore import Qt, QTimer, pyqtSignal
from PyQt6.QtGui import QFont, QPixmap, QPainter, QPainterPath, QBrush, QColor, QPen


class CircularAvatar(QLabel):
    """Circular avatar widget with optional pulsing animation."""
    
    def __init__(self, image_path: str, size: int = 80, parent=None):
        super().__init__(parent)
        self.size = size
        self.setFixedSize(size, size)
        self.is_pulsing = False
        self.pulse_opacity = 0.0
        
        self._load_image(image_path)
        
        self.pulse_timer = QTimer()
        self.pulse_timer.timeout.connect(self._update_pulse)
        self.pulse_direction = 1
    
    def _load_image(self, image_path: str):
        """Load image and make it circular."""
        path = Path(image_path) if image_path else None
        if path and path.exists():
            pixmap = QPixmap(str(path))
        else:
            pixmap = QPixmap(self.size, self.size)
            pixmap.fill(Qt.GlobalColor.transparent)
            
            painter = QPainter(pixmap)
            painter.setRenderHint(QPainter.RenderHint.Antialiasing)
            
            painter.setBrush(QBrush(QColor("#00d4aa")))
            painter.setPen(Qt.PenStyle.NoPen)
            painter.drawEllipse(0, 0, self.size, self.size)
            
            painter.setBrush(QBrush(QColor("#0f0f1a")))
            head_size = self.size * 0.35
            head_x = (self.size - head_size) / 2
            head_y = self.size * 0.2
            painter.drawEllipse(int(head_x), int(head_y), int(head_size), int(head_size))
            body_width = self.size * 0.6
            body_x = (self.size - body_width) / 2
            body_y = self.size * 0.55
            painter.drawEllipse(int(body_x), int(body_y), int(body_width), int(self.size * 0.5))
            
            painter.end()
            
            self.base_pixmap = pixmap
            self.setPixmap(pixmap)
            return
        
        pixmap = pixmap.scaled(
            self.size, self.size,
            Qt.AspectRatioMode.KeepAspectRatioByExpanding,
            Qt.TransformationMode.SmoothTransformation
        )
        
        if pixmap.width() > self.size or pixmap.height() > self.size:
            x = (pixmap.width() - self.size) // 2
            y = (pixmap.height() - self.size) // 2
            pixmap = pixmap.copy(x, y, self.size, self.size)
        
        circular = QPixmap(self.size, self.size)
        circular.fill(Qt.GlobalColor.transparent)
        
        painter = QPainter(circular)
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        
        path = QPainterPath()
        path.addEllipse(0, 0, self.size, self.size)
        painter.setClipPath(path)
        painter.drawPixmap(0, 0, pixmap)
        painter.end()
        
        self.base_pixmap = circular
        self.setPixmap(circular)
    
    def set_pulsing(self, pulsing: bool):
        """Enable or disable pulsing animation."""
        self.is_pulsing = pulsing
        if pulsing:
            self.pulse_timer.start(50)
        else:
            self.pulse_timer.stop()
            self.pulse_opacity = 0.0
            self.update()
    
    def _update_pulse(self):
        """Update pulse animation."""
        self.pulse_opacity += self.pulse_direction * 0.1
        if self.pulse_opacity >= 1.0:
            self.pulse_direction = -1
        elif self.pulse_opacity <= 0.0:
            self.pulse_direction = 1
        self.update()
    
    def paintEvent(self, event):
        """Custom paint for pulse effect."""
        super().paintEvent(event)
        
        if self.is_pulsing and self.pulse_opacity > 0:
            painter = QPainter(self)
            painter.setRenderHint(QPainter.RenderHint.Antialiasing)
            
            pen = QPen(QColor(0, 212, 170, int(255 * self.pulse_opacity)))
            pen.setWidth(3)
            painter.setPen(pen)
            painter.setBrush(Qt.BrushStyle.NoBrush)
            painter.drawEllipse(2, 2, self.size - 4, self.size - 4)
            painter.end()


class AgentCard(QFrame):
    """Agent card with avatar and name for the sidebar."""
    
    clicked = pyqtSignal(str)  # Emits agent_id when clicked
    
    def __init__(self, agent_id: str, name: str, role: str, color: str, avatar_path: str, parent=None):
        super().__init__(parent)
        self.agent_id = agent_id
        self.name = name
        self.color = color
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        self._setup_ui(name, role, avatar_path)
    
    def _setup_ui(self, name: str, role: str, avatar_path: str):
        self.setFixedHeight(100)
        self.setStyleSheet(f"""
            AgentCard {{
                background-color: #1a1a2e;
                border: 1px solid #333355;
                border-radius: 10px;
                margin: 2px;
            }}
            AgentCard:hover {{
                background-color: #252542;
                border: 1px solid {self.color};
            }}
        """)
        
        layout = QVBoxLayout(self)
        layout.setContentsMargins(8, 8, 8, 8)
        layout.setSpacing(4)
        layout.setAlignment(Qt.AlignmentFlag.AlignCenter)
        
        self.avatar = CircularAvatar(avatar_path, size=50)
        layout.addWidget(self.avatar, alignment=Qt.AlignmentFlag.AlignCenter)
        
        name_label = QLabel(name)
        name_label.setFont(QFont("Helvetica Neue", 10, QFont.Weight.Bold))
        name_label.setStyleSheet(f"color: {self.color};")
        name_label.setAlignment(Qt.AlignmentFlag.AlignCenter)
        layout.addWidget(name_label)
    
    def mousePressEvent(self, event):
        """Handle click to show agent prompt."""
        self.clicked.emit(self.agent_id)
        super().mousePressEvent(event)
    
    def set_active(self, active: bool):
        """Set whether this agent is currently speaking."""
        self.avatar.set_pulsing(active)
        if active:
            self.setStyleSheet(f"""
                AgentCard {{
                    background-color: #1e1e3e;
                    border: 2px solid {self.color};
                    border-radius: 10px;
                    margin: 2px;
                }}
            """)
        else:
            self.setStyleSheet(f"""
                AgentCard {{
                    background-color: #1a1a2e;
                    border: 1px solid #333355;
                    border-radius: 10px;
                    margin: 2px;
                }}
                AgentCard:hover {{
                    background-color: #252542;
                    border: 1px solid {self.color};
                }}
            """)


class AgentPromptDialog(QDialog):
    """Dialog showing an agent's prompt/personality."""
    
    def __init__(self, agent_id: str, name: str, color: str, avatar_path: str, prompt_text: str, parent=None):
        super().__init__(parent)
        self.setWindowTitle(f"{name}")
        self.setMinimumSize(500, 600)
        self.setStyleSheet(f"""
            QDialog {{
                background-color: #0f0f1a;
            }}
        """)
        
        layout = QVBoxLayout(self)
        layout.setContentsMargins(20, 20, 20, 20)
        layout.setSpacing(15)
        
        # Header with avatar and name
        header = QHBoxLayout()
        avatar = CircularAvatar(avatar_path, size=60)
        header.addWidget(avatar)
        
        name_label = QLabel(name)
        name_label.setFont(QFont("Helvetica Neue", 18, QFont.Weight.Bold))
        name_label.setStyleSheet(f"color: {color};")
        header.addWidget(name_label)
        header.addStretch()
        
        layout.addLayout(header)
        
        # Prompt content
        prompt_area = QTextEdit()
        prompt_area.setReadOnly(True)
        prompt_area.setPlainText(prompt_text)
        prompt_area.setFont(QFont("Menlo", 11))
        prompt_area.setStyleSheet("""
            QTextEdit {
                background-color: #12121f;
                color: #c0c0d0;
                border: 1px solid #333355;
                border-radius: 8px;
                padding: 12px;
            }
        """)
        layout.addWidget(prompt_area, stretch=1)
        
        # Close button
        close_btn = QPushButton("Close")
        close_btn.setFont(QFont("Helvetica Neue", 11))
        close_btn.setStyleSheet(f"""
            QPushButton {{
                background-color: {color};
                color: white;
                border: none;
                border-radius: 6px;
                padding: 10px 20px;
            }}
            QPushButton:hover {{
                opacity: 0.8;
            }}
        """)
        close_btn.clicked.connect(self.accept)
        layout.addWidget(close_btn, alignment=Qt.AlignmentFlag.AlignRight)


class ChatItem(QFrame):
    """Single chat item in the chats sidebar."""
    
    clicked = pyqtSignal(str)  # Emits chat_id
    
    def __init__(self, session_id: str, title: str, date: str, message_count: int, parent=None):
        super().__init__(parent)
        self.session_id = session_id
        self.setCursor(Qt.CursorShape.PointingHandCursor)
        self._setup_ui(title, date, message_count)
    
    def _setup_ui(self, title: str, date: str, message_count: int):
        self.setStyleSheet("""
            ChatItem {
                background-color: #1a1a2e;
                border: 1px solid #333355;
                border-radius: 8px;
                margin: 2px;
            }
            ChatItem:hover {
                background-color: #252542;
                border: 1px solid #00d4aa;
            }
        """)
        
        layout = QVBoxLayout(self)
        layout.setContentsMargins(10, 8, 10, 8)
        layout.setSpacing(4)
        
        # Title
        title_label = QLabel(title[:25] + "..." if len(title) > 25 else title)
        title_label.setFont(QFont("Helvetica Neue", 10, QFont.Weight.Bold))
        title_label.setStyleSheet("color: #e0e0e0;")
        layout.addWidget(title_label)
        
        # Meta info
        meta_layout = QHBoxLayout()
        meta_layout.setSpacing(8)
        
        date_label = QLabel(date)
        date_label.setFont(QFont("Helvetica Neue", 9))
        date_label.setStyleSheet("color: #666688;")
        meta_layout.addWidget(date_label)
        
        count_label = QLabel(f"{message_count} msgs")
        count_label.setFont(QFont("Helvetica Neue", 9))
        count_label.setStyleSheet("color: #888899;")
        meta_layout.addWidget(count_label)
        
        meta_layout.addStretch()
        layout.addLayout(meta_layout)
    
    def mousePressEvent(self, event):
        self.clicked.emit(self.session_id)
        super().mousePressEvent(event)
