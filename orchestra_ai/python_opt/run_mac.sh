#!/bin/bash

# Orchestra - Mac Run Script

cd "$(dirname "$0")"

# Check for Python 3
if ! command -v python3 &> /dev/null; then
    echo "Python 3 is required but not installed."
    exit 1
fi

# Create venv if it doesn't exist
if [ ! -d "venv" ]; then
    echo "Creating virtual environment..."
    python3 -m venv venv
fi

# Activate venv
source venv/bin/activate

# Install/upgrade dependencies
echo "Checking dependencies..."
pip install -q -r requirements.txt

# Check for .env file
if [ ! -f ".env" ]; then
    echo "WARNING: .env file not found!"
    echo "Please create .env with your API keys:"
    echo "  XAI_API_KEY=your_key"
    echo "  OPENAI_API_KEY=your_key"
    echo "  ANTHROPIC_API_KEY=your_key"
    echo "  GOOGLE_API_KEY=your_key"
    exit 1
fi

# Run Orchestra
echo "Starting Orchestra..."
python3 app.py

