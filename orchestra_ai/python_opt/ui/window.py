"""Main Orchestra window."""

import asyncio
import threading
from datetime import datetime
from typing import Optional

from PyQt6.QtWidgets import (
    QMainWindow, QWidget, QVBoxLayout, QHBoxLayout,
    QLabel, QTextEdit, QPushButton, QFrame, QLineEdit
)
from PyQt6.QtCore import Qt, QTimer
from PyQt6.QtGui import QFont

from config import ASSETS_DIR
from orchestra_core.orchestration import Orchestrator
from orchestra_core.session import ActionManager
from config import CHATS_DIR
from .signals import SignalBridge
from .chat import ChatWindow
from .sidebar import create_agent_sidebar, create_chats_sidebar, get_agent_prompt
from .components import AgentPromptDialog


class OrchestraWindow(QMainWindow):
    """Main window for Orchestra with unified chat and agent sidebar."""
    
    def __init__(self):
        super().__init__()
        self.orchestrator: Optional[Orchestrator] = None
        self.session_manager = ActionManager(chats_dir=CHATS_DIR)
        self.signals = SignalBridge()
        self.agent_cards = {}
        self.agent_colors = {}
        self.agent_avatars = {}
        self.sessions_sidebar = None
        self.is_processing = False
        
        self._setup_ui()
        self._connect_signals()
        self._initialize_orchestrator()
    
    def _setup_ui(self):
        self.setWindowTitle("Orchestra")
        self.setMinimumSize(1300, 700)
        self.setStyleSheet("""
            QMainWindow {
                background-color: #0f0f1a;
            }
            QLabel {
                color: #8888aa;
            }
        """)
        
        central = QWidget()
        self.setCentralWidget(central)
        main_layout = QHBoxLayout(central)
        main_layout.setContentsMargins(15, 15, 15, 15)
        main_layout.setSpacing(15)
        
        # Left Sidebar - Agents
        left_sidebar, self.agent_cards, self.agent_colors, self.agent_avatars = create_agent_sidebar(
            self._on_agent_click,
            self._start_new_action
        )
        main_layout.addWidget(left_sidebar)
        
        # Chat area (center)
        chat_area = QVBoxLayout()
        chat_area.setSpacing(12)
        
        # Header
        header = QHBoxLayout()
        title = QLabel("ORCHESTRA")
        title.setFont(QFont("Helvetica Neue", 20, QFont.Weight.Bold))
        title.setStyleSheet("color: #e94560;")
        header.addWidget(title)
        header.addStretch()
        
        self.status_label = QLabel("Initializing...")
        self.status_label.setFont(QFont("Helvetica Neue", 11))
        self.status_label.setStyleSheet("color: #666688;")
        header.addWidget(self.status_label)
        
        chat_area.addLayout(header)
        
        # Chat window
        self.chat_window = ChatWindow()
        chat_area.addWidget(self.chat_window, stretch=1)
        
        # Input area
        input_frame = QFrame()
        input_frame.setStyleSheet("""
            QFrame {
                background-color: #1a1a2e;
                border-radius: 12px;
            }
        """)
        input_layout = QHBoxLayout(input_frame)
        input_layout.setContentsMargins(12, 12, 12, 12)
        input_layout.setSpacing(10)
        
        self.input_field = QLineEdit()
        self.input_field.setFont(QFont("Helvetica Neue", 13))
        self.input_field.setPlaceholderText("Type a message...")
        self.input_field.setStyleSheet("""
            QLineEdit {
                background-color: #12121f;
                color: #e0e0e0;
                border: 1px solid #333355;
                border-radius: 8px;
                padding: 12px;
            }
            QLineEdit:focus {
                border: 1px solid #00d4aa;
            }
        """)
        self.input_field.returnPressed.connect(self._on_send)
        input_layout.addWidget(self.input_field, stretch=1)
        
        self.send_btn = QPushButton("Send")
        self.send_btn.setFont(QFont("Helvetica Neue", 11, QFont.Weight.Bold))
        self.send_btn.setFixedSize(70, 44)
        self.send_btn.setStyleSheet("""
            QPushButton {
                background-color: #00d4aa;
                color: #0f0f1a;
                border: none;
                border-radius: 8px;
            }
            QPushButton:hover {
                background-color: #00e6b8;
            }
            QPushButton:disabled {
                background-color: #333355;
                color: #666688;
            }
        """)
        self.send_btn.clicked.connect(self._on_send)
        input_layout.addWidget(self.send_btn)
        
        chat_area.addWidget(input_frame)
        
        # Debug log
        self.log_text = QTextEdit()
        self.log_text.setReadOnly(True)
        self.log_text.setMaximumHeight(50)
        self.log_text.setFont(QFont("Menlo", 9))
        self.log_text.setStyleSheet("""
            QTextEdit {
                background-color: #0a0a12;
                color: #444466;
                border: none;
                border-radius: 6px;
                padding: 6px;
            }
        """)
        chat_area.addWidget(self.log_text)
        
        main_layout.addLayout(chat_area, stretch=1)
        
        # Right Sidebar - Chats/History
        self._refresh_sessions_sidebar()
        main_layout.addWidget(self.sessions_sidebar)
    
    def _refresh_sessions_sidebar(self):
        """Refresh the chats sidebar with current logs."""
        sessions = self.session_manager.list_chats()
        
        # Remove old sidebar if exists
        if self.sessions_sidebar:
            self.sessions_sidebar.setParent(None)
            self.sessions_sidebar.deleteLater()
        
        self.sessions_sidebar = create_chats_sidebar(
            sessions,
            self._on_session_click,
            self._on_clear_history
        )
    
    def _connect_signals(self):
        """Connect thread-safe signals."""
        self.signals.add_message.connect(self._on_add_message)
        self.signals.set_status.connect(self._on_set_status)
        self.signals.set_agent_active.connect(self._on_set_agent_active)
        self.signals.enable_input.connect(self._on_enable_input)
        self.signals.log_message.connect(self._on_log_message)
        self.signals.refresh_sessions.connect(self._on_refresh_sessions)
    
    def _initialize_orchestrator(self):
        """Initialize the orchestrator in a background thread."""
        self._log("Initializing Orchestra...")
        
        def init():
            try:
                self.signals.log_message.emit("Loading agents...")
                self.orchestrator = Orchestrator()
                self.signals.log_message.emit("All agents ready")
                self.signals.set_status.emit("Ready - Type a message to start")
            except Exception as e:
                self.signals.log_message.emit(f"ERROR: {str(e)}")
                self.signals.set_status.emit(f"Error: {str(e)[:50]}")
        
        threading.Thread(target=init, daemon=True).start()
    
    def _on_agent_click(self, agent_id: str):
        """Handle click on an agent card - show their prompt."""
        prompt_text = get_agent_prompt(agent_id)
        name = agent_id.capitalize()
        color = self.agent_colors.get(agent_id, "#888888")
        avatar_path = self.agent_avatars.get(agent_id, "")
        
        dialog = AgentPromptDialog(agent_id, name, color, avatar_path, prompt_text, self)
        dialog.exec()
    
    def _on_session_click(self, session_id: str):
        """Handle click on a chat log - load it."""
        session_data = self.session_manager.load_chat(session_id)
        if not session_data:
            return
        
        # Clear current chat
        self.chat_window.clear()
        
        # Load messages from session
        for msg in session_data.get("conversation", []):
            speaker = msg.get("speaker", "Unknown")
            content = msg.get("content", "")
            
            if speaker.lower() == "guest":
                color = self.agent_colors.get("user", "#00d4aa")
                avatar = self.agent_avatars.get("user", "")
                speaker = "You"
            else:
                agent_id = speaker.lower()
                color = self.agent_colors.get(agent_id, "#888888")
                avatar = self.agent_avatars.get(agent_id, "")
            
            self.chat_window.add_message(speaker, content, color, avatar)
        
        self.status_label.setText(f"Loaded: {session_data.get('title', 'Chat')}")
    
    def _on_clear_history(self):
        """Clear all chat history."""
        sessions = self.session_manager.list_chats()
        for session in sessions:
            self.session_manager.delete_chat(session.id)
        self._refresh_sessions_sidebar()
        
        # Re-add to layout
        layout = self.centralWidget().layout()
        layout.addWidget(self.sessions_sidebar)
    
    def _on_refresh_sessions(self):
        """Refresh chats sidebar."""
        layout = self.centralWidget().layout()
        self._refresh_sessions_sidebar()
        layout.addWidget(self.sessions_sidebar)
    
    def _start_new_action(self):
        """Start a new action/chat."""
        if self.orchestrator:
            self.session_manager.save_current_chat()
            self.chat_window.clear()
            self.orchestrator.clear_session()
            self.session_manager.start_new_action()
            self.status_label.setText("New action started")
            self.signals.refresh_sessions.emit()
    
    def _on_send(self):
        """Handle send button or enter key."""
        text = self.input_field.text().strip()
        if not text or self.is_processing:
            return
        
        if not self.orchestrator:
            self.status_label.setText("Not ready yet...")
            return
        
        self.input_field.clear()
        self.is_processing = True
        self.send_btn.setEnabled(False)
        
        self._add_user_message(text)
        
        def process():
            try:
                loop = asyncio.new_event_loop()
                asyncio.set_event_loop(loop)
                
                self.signals.log_message.emit("Processing...")
                
                responses = loop.run_until_complete(
                    self.orchestrator.process_user_input(text)
                )
                
                for response in responses:
                    agent_id = response.agent_name.lower()
                    self.signals.set_agent_active.emit(agent_id, True)
                    
                    if response.content:
                        self.signals.add_message.emit(
                            response.agent_name,
                            response.content,
                            self.agent_colors.get(agent_id, "#888888"),
                            self.agent_avatars.get(agent_id, "")
                        )
                    
                    import time
                    time.sleep(0.3)
                    self.signals.set_agent_active.emit(agent_id, False)
                
                self.signals.set_status.emit("Ready")
                self.signals.enable_input.emit(True)
                
            except Exception as e:
                import traceback
                self.signals.log_message.emit(f"Error: {str(e)}")
                self.signals.log_message.emit(traceback.format_exc()[:150])
                self.signals.set_status.emit(f"Error: {str(e)[:50]}")
                self.signals.enable_input.emit(True)
        
        threading.Thread(target=process, daemon=True).start()
    
    def _add_user_message(self, text: str):
        """Add user's message to chat."""
        self.chat_window.add_message(
            "You",
            text,
            self.agent_colors["user"],
            self.agent_avatars["user"]
        )
    
    def _on_add_message(self, speaker: str, content: str, color: str, avatar_path: str):
        """Handle add message signal."""
        self.chat_window.add_message(speaker, content, color, avatar_path)
    
    def _on_set_status(self, status: str):
        """Handle status update."""
        self.status_label.setText(status)
    
    def _on_set_agent_active(self, agent_id: str, active: bool):
        """Handle agent active state change."""
        if agent_id in self.agent_cards:
            self.agent_cards[agent_id].set_active(active)
    
    def _on_enable_input(self, enabled: bool):
        """Handle input enable/disable."""
        self.is_processing = not enabled
        self.send_btn.setEnabled(enabled)
    
    def _on_log_message(self, message: str):
        """Handle log message."""
        timestamp = datetime.now().strftime("%H:%M:%S")
        self.log_text.append(f"[{timestamp}] {message}")
        scrollbar = self.log_text.verticalScrollBar()
        scrollbar.setValue(scrollbar.maximum())
    
    def _log(self, message: str):
        """Log a message."""
        self.signals.log_message.emit(message)
    
    def closeEvent(self, event):
        """Handle window close."""
        self.session_manager.save_current_session()
        event.accept()
