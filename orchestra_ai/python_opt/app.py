#!/usr/bin/env python3
"""
Orchestra Desktop - Multi-Agent AI Discussion Platform

Entry point for the PyQt6 desktop application.
"""

import sys
from pathlib import Path

# python_opt modules (ui, config) are imported flat from this directory
PYTHON_OPT_ROOT = Path(__file__).parent
sys.path.insert(0, str(PYTHON_OPT_ROOT))

from PyQt6.QtWidgets import QApplication
from PyQt6.QtGui import QFont

from orchestra_core.utils import setup_logging
from ui import OrchestraWindow


def main():
    """Main entry point."""
    setup_logging()
    
    print("Starting Orchestra Desktop...")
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
