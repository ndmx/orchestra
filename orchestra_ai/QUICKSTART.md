# Orchestra AI - Quick Start Guide

## What You Have

Two powerful systems in one project:
1. **Multi-Agent Platform** - AI panel discussions (Desktop + Web apps)
2. **Video Avatars** - Emotion-driven video chat interface

## Getting Started (Choose One)

### 1. Video Avatar Chat (Easiest)

```bash
cd /Users/ndmx0/dev/orchestra_ai/video_avatars
python3 -m http.server 8000
```

Open: `http://localhost:8000`

**What you get:**
- Single agent chat (index.html) - Talk with Alex
- Multi-agent panel (multi-agent-call.html) - All 5 agents on screen

### 2. Desktop App (Full Features)

```bash
cd /Users/ndmx0/dev/orchestra_ai/python_opt
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python app.py
```

**What you get:**
- Multi-agent orchestrated discussions
- Session management
- Full conversation history

### 3. Web App (Modern Interface)

Terminal 1:
```bash
cd /Users/ndmx0/dev/orchestra_ai/web_opt/backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python main.py
```

Terminal 2:
```bash
cd /Users/ndmx0/dev/orchestra_ai/web_opt/frontend
npm install
npm run dev
```

Open: `http://localhost:3000`

## API Keys Required

Create `/Users/ndmx0/dev/orchestra_ai/.env`:

```bash
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...
GOOGLE_API_KEY=...
XAI_API_KEY=...
```

**For video chat only:** Just need `OPENAI_API_KEY`

## Next Steps

1. **Test Video Avatars**: Start with video chat to see agents in action
2. **Try Desktop App**: Experience full multi-agent orchestration
3. **Customize Agents**: Edit prompts in `shared/agents/prompts/`
4. **Generate Videos**: Use scripts in `video_avatars/` to create new emotion clips

## Project Highlights

### The 5 Agents
- **Alex** (Moderator) - Keeps conversation flowing
- **Pat** (Strategist) - Synthesizes and concludes
- **Elena** (Skeptic) - Questions and fact-checks
- **Rico** (Wildcard) - Bold and provocative
- **Leo** (Tech) - Data and connections

### Video Emotions
Each agent has 11 emotion states:
- neutral, smiling, laughing, sad, surprised
- confused, excited, frustrated, nodding
- shaking_head, unsure

### Smart Features
- **Automatic emotion detection** from AI responses
- **Smooth video transitions** between emotions
- **Text-to-speech** with multiple voices
- **Context-aware** multi-agent conversations

## Troubleshooting

**Videos won't play?**
- Use http://localhost:8000 (not file://)
- Check videos exist in agent folders

**API errors?**
- Verify API keys in .env
- Check you have credits with providers

**Dependencies?**
```bash
# Python apps
pip install -r requirements.txt

# Video avatars
npm install
```

## File Locations

```
orchestra_ai/
├── video_avatars/     → Start here for quick demo
├── python_opt/        → Desktop app
├── web_opt/           → Web app
└── shared/            → Core agent logic
```

## Want to Dive Deeper?

Read the full [README.md](README.md) for:
- Architecture details
- Customization guide
- Video generation pipeline
- Integration roadmap
