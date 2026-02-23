"""Thread-safe signal bridge for async operations."""

from PyQt6.QtCore import pyqtSignal, QObject


class SignalBridge(QObject):
    """Thread-safe signal bridge for async operations."""
    add_message = pyqtSignal(str, str, str, str)  # speaker, content, color, avatar_path
    set_status = pyqtSignal(str)
    set_agent_active = pyqtSignal(str, bool)  # agent_name, is_active
    enable_input = pyqtSignal(bool)
    log_message = pyqtSignal(str)
    refresh_sessions = pyqtSignal()  # Signal to refresh sessions sidebar
