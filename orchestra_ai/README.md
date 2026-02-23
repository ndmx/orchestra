# Orchestra AI

A unified multi-agent AI platform combining orchestrated AI discussions with emotion-driven video avatars.

## Overview

Orchestra AI merges two powerful capabilities:
1. **Multi-Agent Discussion Platform** - A panel of distinct AI personalities discuss topics with dynamic orchestration
2. **Video Avatar System** - Emotion-driven video responses with seamless transitions and text-to-speech

## The Agents

| Agent | Role | Provider | Personality |
|-------|------|----------|-------------|
| **Alex** | Moderator | xAI Grok | Reads the room, keeps conversation flowing |
| **Pat** | Strategist | OpenAI GPT | Synthesizes ideas, lands threads |
| **Elena** | Skeptic | Anthropic Claude | Fact-checks, asks hard questions |
| **Rico** | Wildcard | xAI Grok | Says what everyone's thinking |
| **Leo** | Tech | Google Gemini | Finds connections, surfaces data |

Each agent has:
- Unique personality and conversational style
- Dedicated AI provider for authentic voice
- Full set of emotion-driven video clips
- Custom prompt engineering for their role

## Project Structure

```
orchestra_ai/
├── shared/              # Core logic (agents, orchestration, providers)
│   ├── agents/          # Agent classes & personality prompts
│   ├── orchestration/   # Conversation flow management
│   ├── providers/       # AI API integrations (OpenAI, Anthropic, Google, xAI)
│   ├── config/          # Models and agents configuration
│   └── utils/           # Logging and helpers
│
├── python_opt/          # Desktop App (PyQt6)
│   ├── ui/              # Qt interface components
│   ├── action/          # Session management
│   ├── app.py           # Desktop entry point
│   └── requirements.txt
│
├── web_opt/             # Web App
│   ├── backend/         # FastAPI server
│   └── frontend/        # Next.js React app
│
├── video_avatars/       # Video Avatar System
│   ├── index.html       # Single-agent chat interface
│   ├── multi-agent-call.html  # Multi-agent video chat
│   ├── app.js           # Chat logic and emotion detection
│   ├── style.css        # UI styling
│   ├── generate-videos.js     # Video generation scripts
│   ├── video-prompts.json     # AI video generation prompts
│   ├── alex/            # Alex's emotion video clips
│   ├── elena/           # Elena's emotion video clips
│   ├── leo/             # Leo's emotion video clips
│   ├── pat/             # Pat's emotion video clips
│   └── rico/            # Rico's emotion video clips
│
└── .env                 # API keys (create this)
```

## Setup

### 1. API Keys

**NEW: Frontend Settings Panel** 🎉

The web app now includes a settings interface for managing API keys:
- Configure keys directly in the browser
- Upload/download .env files
- Keys stored securely in browser localStorage
- Automatic sync with backend

**Three ways to configure API keys:**

**Option A: Frontend Settings (Recommended)**
1. Start the web app
2. Click the Settings (⚙️) button
3. Enter your API keys
4. Click Save

**Option B: Upload .env File**
1. Create a `.env` file with your keys
2. Click Settings → Upload .env file
3. Select your file

**Option C: Backend .env (Traditional)**

Create `.env` in project root:

```bash
# AI Providers
XAI_API_KEY=your-xai-key
OPENAI_API_KEY=your-openai-key
ANTHROPIC_API_KEY=your-anthropic-key
GOOGLE_API_KEY=your-google-key

# Video Generation (optional)
HEYGEN_API_KEY=your-heygen-key
```

📚 **See [API_SETTINGS_GUIDE.md](API_SETTINGS_GUIDE.md) for detailed documentation**

### 2. Choose Your Interface

#### Option A: Desktop App (PyQt6)

```bash
cd python_opt

# Setup virtual environment
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
pip install -r requirements.txt

# Run
python app.py
```

#### Option B: Web App (FastAPI + Next.js)

Terminal 1 - Backend:
```bash
cd web_opt/backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
python main.py
```

Terminal 2 - Frontend:
```bash
cd web_opt/frontend
npm install
npm run dev
```

Open `http://localhost:3000`

#### Option C: Video Avatar Chat

```bash
cd video_avatars
npm install

# Start local server
python3 -m http.server 8000
# OR
npx http-server -p 8000
```

Open `http://localhost:8000`

- **index.html** - Single agent (Alex) chat with video
- **multi-agent-call.html** - All 5 agents with video panels

## Features

### Multi-Agent Orchestration
- **Dynamic Turn-Taking** - AI-driven conversation flow
- **Context Awareness** - Agents build on each other's points
- **Role Specialization** - Each agent contributes unique perspective
- **Unified Prompt Stack** - Three-layer prompting (Orchestra → System → Identity)

### Video Avatar System
- **11 Emotions** - neutral, smiling, laughing, sad, surprised, confused, excited, frustrated, nodding, shaking_head, unsure
- **Smooth Transitions** - Crossfade between emotion states
- **Emotion Detection** - Automatic emotion selection from AI responses
- **Text-to-Speech** - Natural voice synthesis
- **Lip Sync Ready** - Structured for integration with HeyGen, D-ID, Synthesia

### Video Generation
- **Automated Generation** - Scripts to generate emotion clips for all agents
- **Consistent Styling** - Unified visual identity across agents
- **AI-Powered Prompts** - Detailed prompts for video generation services

## Usage

### Desktop/Web Apps

1. Launch the application
2. Start a new conversation session
3. Enter a discussion topic or question
4. Watch the agents discuss and debate
5. Interact with the conversation

### Video Avatar Chat

1. Open in browser (must use local server, not file://)
2. Click Settings (⚙️)
3. Enter your OpenAI API key
4. Select AI model (GPT-4o-mini recommended)
5. Choose voice for text-to-speech
6. Start chatting

## Customization

### Add New Emotions
1. Generate video clips with consistent start/end poses
2. Add to agent folders (alex/, elena/, etc.)
3. Update `videoFiles` in app.js
4. Add keyword mappings in `emotionKeywords`

### Modify Agent Personalities
- **Text responses**: Edit files in `shared/agents/prompts/`
- **Video behavior**: Edit emotion mappings in `video_avatars/app.js`

### Change AI Models
- Desktop/Web: Edit `shared/config/models.py`
- Video Chat: Use Settings panel in browser

## Video Generation Pipeline

### Current: Manual Generation
1. Use `video-prompts.json` for detailed AI generation prompts
2. Generate via HeyGen, RunwayML, or similar services
3. Place clips in agent folders with emotion names

### Future: Automated Generation
```bash
cd video_avatars
node generate-videos.js
```

Requires HeyGen API key or similar video generation service.

## Integration Roadmap

- [ ] Integrate video avatars into web app frontend
- [ ] Add real-time lip sync via HeyGen/D-ID
- [ ] Implement avatar selection in desktop app
- [ ] Add video recording of full discussions
- [ ] Multi-camera view for panel discussions
- [ ] Export conversations with video timeline

## Architecture

### Agent System
All agents share a three-layer prompt architecture:
1. **Orchestra Layer** - Conversation physics and turn-taking rules
2. **System Layer** - Cognitive guidelines and response formatting
3. **Identity Layer** - Individual personality and speaking style

This ensures coherent multi-agent discussions while maintaining distinct personalities.

### Video System
- **Idle State** - Loops neutral emotion
- **Response State** - Plays appropriate emotion clip
- **Speaking State** - Holds final frame if needed
- **Transition** - Crossfades back to neutral

## Troubleshooting

### API Issues
- Verify API keys in `.env`
- Check API credits/quotas
- Review console for error messages

### Video Playback
- Must use local server (http://, not file://)
- Check video files exist in agent folders
- Verify browser supports MP4/H.264

### Desktop App
- Ensure PyQt6 installed correctly
- Check Python version (3.8+)
- Verify all dependencies in requirements.txt

## Tech Stack

- **AI Providers**: OpenAI GPT, Anthropic Claude, Google Gemini, xAI Grok
- **Backend**: Python, FastAPI
- **Frontend**: Next.js, React
- **Desktop**: PyQt6
- **Video**: HTML5 Video, Web Speech API
- **Video Generation**: HeyGen, RunwayML, D-ID (external)

## Credits

Collaborative prompt design by GPT, Claude, and Gemini.
Built for multi-agent AI discussions with emotional intelligence.

## License

MIT
