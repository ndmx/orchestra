"""
Desktop app settings - extends shared config with desktop-specific paths.
"""

from pathlib import Path

from dotenv import find_dotenv, load_dotenv

load_dotenv(find_dotenv(usecwd=True))

# Desktop-specific paths
PYTHON_OPT_ROOT = Path(__file__).parent.parent
ASSETS_DIR = PYTHON_OPT_ROOT / "assets"
CHATS_DIR = PYTHON_OPT_ROOT / "chats"

# Ensure directories exist
CHATS_DIR.mkdir(exist_ok=True)

# Re-export from shared core
from orchestra_core.config.settings import TIMING, MOTTO, PROMPTS_DIR
