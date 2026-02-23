# Orchestra

Multi-Agent AI Discussion Platform - a panel of distinct AI personalities (Alex, Pat, Elena, Rico, Leo) discuss topics with a human guest.

## Project Structure

```
orchestra/
├── shared/              # Core logic (used by both apps)
│   ├── agents/          # Agent classes & prompts
│   ├── orchestration/   # Conversation flow
│   ├── providers/       # AI API integrations
│   ├── config/          # Models, agents config
│   └── utils/           # Logging, helpers
│
├── python_opt/          # Desktop app (PyQt6)
│   ├── ui/              # Qt interface
│   ├── action/          # Session management
│   ├── app.py           # Entry point
│   └── requirements.txt
│
├── web_opt/             # Web app
│   ├── backend/         # FastAPI server
│   └── frontend/        # Next.js React app
│
└── .env                 # API keys (create this)
```

## API Keys

Create `.env` in project root:

```bash
XAI_API_KEY=your-xai-key
OPENAI_API_KEY=your-openai-key
ANTHROPIC_API_KEY=your-anthropic-key
GOOGLE_API_KEY=your-google-key
```

## Option 1: Desktop App (PyQt6)

```bash
cd python_opt

# Setup
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt

# Run
python app.py
```

## Option 2: Web App

### Backend (FastAPI)
```bash
cd web_opt/backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python main.py
```

### Frontend (Next.js)
```bash
cd web_opt/frontend
npm install
npm run dev
```

Open `http://localhost:3000`

## The Agents

| Agent | Role | Provider | Personality |
|-------|------|----------|-------------|
| **Alex** | Moderator | xAI Grok | Reads the room, keeps flow |
| **Pat** | Strategist | OpenAI GPT | Synthesizes, lands threads |
| **Elena** | Skeptic | Anthropic Claude | Fact-checks, asks hard questions |
| **Rico** | Wildcard | xAI Grok | Says what everyone's thinking |
| **Leo** | Tech | Google Gemini | Finds connections, surfaces data |

## Unified Prompt Stack

All agents share a three-layer prompt:
1. **Orchestra** (`unified_orchestra.md`) - Conversation physics
2. **System** (`unified_system_prompt.md`) - Cognitive guidelines
3. **Identity** (`{agent}.md`) - Individual personality

This was collaboratively designed by GPT, Claude, and Gemini.
