# Orchestra Web

Web version of Orchestra - Multi-Agent AI Discussion Platform.

## Architecture

```
web_opt/
├── backend/          # FastAPI (Python)
│   ├── main.py       # API & WebSocket endpoints
│   └── requirements.txt
│
└── frontend/         # Next.js (Node/React)
    ├── src/
    │   ├── app/          # Pages
    │   ├── components/   # React components
    │   └── hooks/        # Custom hooks (WebSocket)
    ├── package.json
    └── tailwind.config.js
```

## Setup

### 1. Environment Variables

Create `.env` in project root with your API keys:

```bash
XAI_API_KEY=your-xai-key
OPENAI_API_KEY=your-openai-key
ANTHROPIC_API_KEY=your-anthropic-key
GOOGLE_API_KEY=your-google-key
```

### 2. Backend

```bash
cd web_opt/backend

# Create virtual environment
python -m venv venv
source venv/bin/activate  # or `venv\Scripts\activate` on Windows

# Install dependencies
pip install -r requirements.txt

# Run server
python main.py
# or
uvicorn main:app --reload --port 8000
```

Backend runs at: `http://localhost:8000`

### 3. Frontend

```bash
cd web_opt/frontend

# Install dependencies
npm install

# Run dev server
npm run dev
```

Frontend runs at: `http://localhost:3000`

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/` | GET | Health check |
| `/agents` | GET | List all agents |
| `/chat` | POST | Send message, get all responses |
| `/ws/chat` | WS | Stream responses in real-time |
| `/reset` | POST | Reset conversation |

## Features

- **Real-time streaming**: Agent responses stream via WebSocket as they're generated
- **Agent indicators**: Visual feedback showing which agent is "speaking"
- **Signal badges**: Shows agreement/disagreement/reaction tags
- **Dark theme**: Matches desktop app aesthetic
- **Responsive**: Works on desktop and mobile

## Stack

**Backend:**
- FastAPI
- WebSockets
- Shared orchestration from `../shared/`

**Frontend:**
- Next.js 14
- React 18
- Tailwind CSS
- Framer Motion (animations)
- Lucide (icons)

