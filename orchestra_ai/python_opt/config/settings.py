"""
Desktop app settings - extends shared config with desktop-specific paths.
"""

import sys
from pathlib import Path

# Add shared to path
PYTHON_OPT_ROOT = Path(__file__).parent.parent
PROJECT_ROOT = PYTHON_OPT_ROOT.parent
sys.path.insert(0, str(PROJECT_ROOT))

from dotenv import load_dotenv

# Load environment variables from project root
load_dotenv(PROJECT_ROOT / ".env")

# Desktop-specific paths
ASSETS_DIR = PYTHON_OPT_ROOT / "assets"
CHATS_DIR = PYTHON_OPT_ROOT / "chats"

# Ensure directories exist
CHATS_DIR.mkdir(exist_ok=True)

# Re-export from shared
from shared.config.settings import TIMING, MOTTO, PROMPTS_DIR
