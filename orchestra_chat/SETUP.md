# Orchestra - Multi-Agent Conversation Orchestrator

Desktop app (PyQt6) that runs a panel of agents (Alex, Pat, Elena, Rico, Leo + Guest) with a unified prompt stack. Conversations are saved as chat logs. Uses multiple providers (xAI, OpenAI, Anthropic, Google) via `.env`.

## Requirements
- Python 3.10+
- Internet access
- API keys in a `.env` file at repo root:
  - `XAI_API_KEY`
  - `OPENAI_API_KEY`
  - `ANTHROPIC_API_KEY`
  - `GOOGLE_API_KEY`

## Install (macOS / Linux / Windows)
```bash
git clone <repo>
cd orchestra
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

Create `.env` in the repo root:
```bash
XAI_API_KEY=sk-...
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-...
GOOGLE_API_KEY=sk-...
```

## Run
```bash
python app.py
```

What you’ll see:
- Left: agent cards (view prompts, start a new action/chat)
- Center: chat with live agent responses
- Right: chat history (logs live under `chats/`)

## Naming (current codebase)
- Runtime manager: `action/` (was `session/`)
- Saved logs: `chats/` (was `sessions/`)

## Common issues
- **Missing API key error**: add the key to `.env` and restart.
- **Qt plugin errors on Windows**: ensure `pip install -r requirements.txt` was run inside the venv.
- **Old logs not showing**: move existing JSONs from `sessions/` (old name) into `chats/`.

