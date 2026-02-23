#!/bin/bash

# AI Avatar Chat - Quick Start Script

echo "🤖 Starting AI Avatar Chat..."
echo ""
echo "📁 Working directory: $(pwd)"
echo ""

# Check if python3 is available
if command -v python3 &> /dev/null; then
    echo "✅ Python3 found"
    echo "🌐 Starting server on http://localhost:8000"
    echo ""
    echo "Press Ctrl+C to stop the server"
    echo ""

    # Open browser after a short delay
    (sleep 2 && open http://localhost:8000) &

    # Start server
    python3 -m http.server 8000
else
    echo "❌ Python3 not found. Please install Python3 or use another method:"
    echo ""
    echo "Option 2 - Node.js:"
    echo "  npx http-server -p 8000"
    echo ""
    echo "Option 3 - PHP:"
    echo "  php -S localhost:8000"
    echo ""
fi
