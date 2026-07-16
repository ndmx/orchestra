"""
Shared settings and paths for Orchestra.
"""

from pathlib import Path

from dotenv import find_dotenv, load_dotenv

# Package paths (valid wherever orchestra_core is installed)
PACKAGE_ROOT = Path(__file__).parent.parent
PROMPTS_DIR = PACKAGE_ROOT / "agents" / "prompts"

# Load environment variables from the nearest .env up from the working directory
load_dotenv(find_dotenv(usecwd=True))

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

