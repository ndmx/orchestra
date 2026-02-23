"""
Application settings, paths, and constants.
"""

from pathlib import Path

from dotenv import load_dotenv

# Project paths
PROJECT_ROOT = Path(__file__).parent.parent
ASSETS_DIR = PROJECT_ROOT / "assets"
CHATS_DIR = PROJECT_ROOT / "chats"
PROMPTS_DIR = PROJECT_ROOT / "agents" / "prompts"

# Ensure directories exist
CHATS_DIR.mkdir(exist_ok=True)

# Load environment variables
load_dotenv(PROJECT_ROOT / ".env")

# Timing configurations (in seconds) - these are guidelines, not mandates
TIMING = {
    "arrival_target": 45,      # 30-60s flexible
    "exploration_target": 180,  # 2-4 min flexible
    "heat_target": 300,        # 3-5 min flexible
    "landing_target": 90,      # 1-2 min flexible
    "topic_target": 600,       # 8-12 min target
    "topic_max": 900,          # 15 min hard limit
}

# The motto - what ties this crew together
MOTTO = "Be a person, not a participant. If the conversation is working, let it work."

