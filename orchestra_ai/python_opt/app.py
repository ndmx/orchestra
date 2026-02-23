#!/usr/bin/env python3
"""
Orchestra Desktop - Multi-Agent AI Discussion Platform

Entry point for the PyQt6 desktop application.
"""

import sys
from pathlib import Path

# Setup paths
PYTHON_OPT_ROOT = Path(__file__).parent
PROJECT_ROOT = PYTHON_OPT_ROOT.parent

# Add both python_opt and project root (for shared) to path
sys.path.insert(0, str(PYTHON_OPT_ROOT))
sys.path.insert(0, str(PROJECT_ROOT))

from PyQt6.QtWidgets import QApplication
from PyQt6.QtGui import QFont

from shared.utils import setup_logging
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
