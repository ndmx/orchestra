#!/bin/bash

# Orchestra Desktop - Mac Run Script (uv workspace)

cd "$(dirname "$0")"

if ! command -v uv &> /dev/null; then
    echo "uv is required (https://docs.astral.sh/uv). Install with:"
    echo "  curl -LsSf https://astral.sh/uv/install.sh | sh"
    exit 1
fi

# Check for .env file (searched upward from cwd by the app)
if [ ! -f ".env" ] && [ ! -f "../.env" ] && [ ! -f "../../.env" ]; then
    echo "WARNING: no .env file found!"
    echo "Create one with your API keys:"
    echo "  XAI_API_KEY=your_key"
    echo "  OPENAI_API_KEY=your_key"
    echo "  ANTHROPIC_API_KEY=your_key"
    echo "  GOOGLE_API_KEY=your_key"
    exit 1
fi

# Sync the workspace (orchestra-core + desktop extras) and run
echo "Syncing dependencies..."
uv sync --all-extras --quiet

echo "Starting Orchestra..."
uv run python app.py
