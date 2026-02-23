"""
Shared settings and paths for Orchestra.
"""

from pathlib import Path

from dotenv import load_dotenv

# Shared paths
SHARED_ROOT = Path(__file__).parent.parent
PROMPTS_DIR = SHARED_ROOT / "agents" / "prompts"

# Load environment variables from project root
PROJECT_ROOT = SHARED_ROOT.parent
load_dotenv(PROJECT_ROOT / ".env")

# Timing configurations (in seconds)
TIMING = {
    "arrival_target": 45,
    "exploration_target": 180,
    "heat_target": 300,
    "landing_target": 90,
    "topic_target": 600,
    "topic_max": 900,
}

# The motto
MOTTO = "Be a person, not a participant. If the conversation is working, let it work."

