#!/bin/bash

# Orchestra Web - Run both backend and frontend
# Usage: ./run_web.sh

set -e

PROJECT_ROOT="$(cd "$(dirname "$0")" && pwd)"
BACKEND_DIR="$PROJECT_ROOT/web_opt/backend"
FRONTEND_DIR="$PROJECT_ROOT/web_opt/frontend"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

echo -e "${CYAN}"
echo "╔═══════════════════════════════════════╗"
echo "║         ORCHESTRA WEB                 ║"
echo "║   Multi-Agent AI Discussion Platform  ║"
echo "╚═══════════════════════════════════════╝"
echo -e "${NC}"

# Cleanup function
cleanup() {
    echo -e "\n${YELLOW}Shutting down...${NC}"
    if [ ! -z "$BACKEND_PID" ]; then
        kill $BACKEND_PID 2>/dev/null || true
    fi
    if [ ! -z "$FRONTEND_PID" ]; then
        kill $FRONTEND_PID 2>/dev/null || true
    fi
    exit 0
}

trap cleanup SIGINT SIGTERM

# Check for .env
if [ ! -f "$PROJECT_ROOT/.env" ]; then
    echo -e "${RED}Error: .env file not found in project root${NC}"
    echo "Create .env with your API keys:"
    echo "  XAI_API_KEY=..."
    echo "  OPENAI_API_KEY=..."
    echo "  ANTHROPIC_API_KEY=..."
    echo "  GOOGLE_API_KEY=..."
    exit 1
fi

# Setup and run backend
echo -e "${GREEN}[1/2] Starting Backend (FastAPI)...${NC}"
cd "$BACKEND_DIR"

if [ ! -d "venv" ]; then
    echo -e "${YELLOW}Creating backend virtual environment...${NC}"
    python3 -m venv venv
fi

source venv/bin/activate
pip install -q -r requirements.txt

echo -e "${GREEN}Backend starting on http://localhost:8000${NC}"
python main.py &
BACKEND_PID=$!

# Wait for backend to be ready
sleep 2

# Setup and run frontend
echo -e "${GREEN}[2/2] Starting Frontend (Next.js)...${NC}"
cd "$FRONTEND_DIR"

if [ ! -d "node_modules" ]; then
    echo -e "${YELLOW}Installing frontend dependencies...${NC}"
    npm install
fi

echo -e "${GREEN}Frontend starting on http://localhost:3000${NC}"
npm run dev &
FRONTEND_PID=$!

echo ""
echo -e "${CYAN}════════════════════════════════════════${NC}"
echo -e "${GREEN}Orchestra Web is running!${NC}"
echo ""
echo -e "  Frontend: ${CYAN}http://localhost:3000${NC}"
echo -e "  Backend:  ${CYAN}http://localhost:8000${NC}"
echo -e "  API Docs: ${CYAN}http://localhost:8000/docs${NC}"
echo ""
echo -e "${YELLOW}Press Ctrl+C to stop${NC}"
echo -e "${CYAN}════════════════════════════════════════${NC}"

# Wait for processes
wait

