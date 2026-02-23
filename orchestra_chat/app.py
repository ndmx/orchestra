#!/usr/bin/env python3
"""
Orchestra - Multi-Agent AI Discussion Platform

Entry point for the Orchestra application.
"""

import sys
from pathlib import Path

# Add project root to Python path
PROJECT_ROOT = Path(__file__).parent
sys.path.insert(0, str(PROJECT_ROOT))

from PyQt6.QtWidgets import QApplication
from PyQt6.QtGui import QFont

from utils import setup_logging
from ui import OrchestraWindow


def main():
    """Main entry point."""
    setup_logging()
    
    print("Starting Orchestra...")
    print("=" * 50)
    
    app = QApplication(sys.argv)
    app.setApplicationName("Orchestra")
    app.setFont(QFont("Helvetica Neue", 12))
    
    window = OrchestraWindow()
    window.show()
    
    print("Orchestra window opened")
    print("=" * 50)
    
    sys.exit(app.exec())


if __name__ == "__main__":
    main()
