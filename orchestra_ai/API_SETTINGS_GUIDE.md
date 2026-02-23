# API Settings Guide

Orchestra AI now supports dynamic API key management through the frontend settings panel.

## Features

### 1. Settings Modal
- Configure API keys for all 5 AI providers:
  - **OpenAI** (GPT models) - For Pat (Strategist)
  - **Anthropic** (Claude models) - For Elena (Skeptic)
  - **Google AI** (Gemini models) - For Leo (Analyst)
  - **xAI** (Grok models) - For Alex (Moderator) and Rico (Wildcard)
  - **HeyGen** (Video generation) - Optional, for video avatars

### 2. Security
- API keys are stored **locally in browser localStorage**
- Keys are **never** sent to our servers (only to respective AI providers)
- Keys are transmitted securely to the backend only when making requests
- No API keys are stored in code or configuration files

### 3. .env File Support

#### Upload .env File
1. Click **Settings** button (gear icon) in the header
2. Click **Upload .env file**
3. Select your .env file

Supported format:
```bash
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...
GOOGLE_API_KEY=AIza...
XAI_API_KEY=xai-...
HEYGEN_API_KEY=hg-...
```

#### Download .env File
1. Configure your API keys in settings
2. Click **Download .env**
3. Save the file to your project root or backend directory

### 4. Visual Indicators

- **Settings button pulses** when no API keys are configured
- **Warning banner** appears at bottom when keys are missing
- **Connection status** shows in header
- **Success notifications** when keys are saved or uploaded

## Getting Started

### Method 1: Manual Entry

1. Open the web app: `http://localhost:3000`
2. Click the **Settings** button (⚙️) in the header
3. Enter API keys for at least one provider
4. Click **Save Settings**

### Method 2: Upload .env File

1. Create a `.env` file with your API keys
2. Open Settings in the web app
3. Click **Upload .env file**
4. Select your file
5. Keys are automatically loaded and saved

### Method 3: Backend .env (Traditional)

The backend still supports loading from `.env` file at startup:

```bash
# Create .env in orchestra_ai/ directory
cd orchestra_ai
nano .env

# Add your keys:
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...
GOOGLE_API_KEY=AIza...
XAI_API_KEY=xai-...
```

## Obtaining API Keys

### OpenAI (GPT Models)
1. Visit: https://platform.openai.com/api-keys
2. Sign in or create account
3. Click "Create new secret key"
4. Copy key (starts with `sk-`)
5. Add credits at https://platform.openai.com/account/billing

**Cost**: ~$0.15 per 1M input tokens (GPT-4o-mini)

### Anthropic (Claude Models)
1. Visit: https://console.anthropic.com/settings/keys
2. Sign in or create account
3. Click "Create Key"
4. Copy key (starts with `sk-ant-`)
5. Add credits in console

**Cost**: ~$3 per 1M input tokens (Claude Sonnet)

### Google AI (Gemini Models)
1. Visit: https://makersuite.google.com/app/apikey
2. Sign in with Google account
3. Click "Create API Key"
4. Copy key (starts with `AIza`)
5. Free tier available

**Cost**: Free tier with generous limits

### xAI (Grok Models)
1. Visit: https://console.x.ai
2. Create account
3. Navigate to API Keys
4. Generate new key
5. Copy key (starts with `xai-`)

**Cost**: Pay-per-use pricing

### HeyGen (Optional - Video Generation)
1. Visit: https://heygen.com
2. Create account
3. Go to API settings
4. Generate API key
5. Copy key

**Cost**: Paid plans starting at $24/month

## Architecture

### Frontend (Next.js)

**Component Structure:**
```
src/
├── contexts/
│   ├── ApiKeysContext.tsx      # API key state management
│   └── ThemeContext.tsx         # Theme state
├── components/
│   ├── SettingsModal.tsx        # Settings UI
│   └── ...
└── app/
    ├── layout.tsx               # ApiKeysProvider wrapper
    └── page.tsx                 # Main app with settings button
```

**Key Features:**
- `ApiKeysContext` - Global state for API keys
- `SettingsModal` - Full settings interface
- localStorage persistence
- .env file parser
- Automatic backend sync

### Backend (FastAPI)

**New Endpoints:**

```python
POST /api-keys
Body: {
  "openai": "sk-...",
  "anthropic": "sk-ant-...",
  "google": "AIza...",
  "xai": "xai-...",
  "heygen": "hg-..."
}
Response: {
  "status": "ok",
  "message": "API keys updated successfully",
  "keys_provided": { ... }
}
```

**Key Changes:**
- Dynamic API key injection
- Environment variable updates
- Orchestrator reinitialization with new keys
- Maintains backward compatibility with .env files

## Security Best Practices

### ✅ DO
- Store keys in browser localStorage only
- Use HTTPS in production
- Rotate keys regularly
- Set up spending limits with providers
- Monitor API usage
- Use environment-specific keys (dev/prod)

### ❌ DON'T
- Commit .env files to git
- Share API keys publicly
- Use production keys in development
- Store keys in plain text files in shared locations
- Reuse keys across projects

## Troubleshooting

### Settings button keeps pulsing
**Issue**: No API keys configured
**Solution**: Click Settings and add at least one provider's API key

### "Orchestrator not ready" error
**Issue**: Backend couldn't initialize with provided keys
**Solution**:
1. Check keys are valid
2. Verify you have credits with the provider
3. Check backend logs: `cd web_opt/backend && python main.py`

### .env file upload doesn't work
**Issue**: File format incorrect or browser restriction
**Solution**:
1. Verify .env format (KEY=value, one per line)
2. Try manual entry instead
3. Check browser console for errors

### Keys not persisting
**Issue**: Browser localStorage disabled
**Solution**:
1. Enable localStorage in browser settings
2. Check for private/incognito mode (doesn't persist)
3. Try different browser

### API requests fail after setting keys
**Issue**: Keys haven't synced to backend
**Solution**:
1. Wait a moment after saving
2. Check Network tab for `/api-keys` POST request
3. Refresh the page
4. Check backend is running

## Migration Guide

### From Old Setup (Backend .env only)

**Before** (v1.0):
```bash
# Only worked with backend .env file
cd orchestra_ai
echo "OPENAI_API_KEY=sk-..." > .env
cd web_opt/backend
python main.py
```

**After** (v2.0):
```bash
# Option 1: Use frontend settings (recommended)
cd web_opt/frontend
npm run dev
# Open http://localhost:3000, click Settings, add keys

# Option 2: Upload .env file
# Click Upload in settings, select your .env

# Option 3: Backend .env still works!
# Same as before - no changes needed
```

### From Video Avatars (model_vids)

**Before**:
```javascript
// API key in app.js
const apiKey = 'sk-...'
```

**After**:
```bash
# Use settings panel in Orchestra AI
# API keys now work across both platforms
```

## Development

### Testing Settings Locally

```bash
# Terminal 1 - Backend
cd orchestra_ai/web_opt/backend
python main.py

# Terminal 2 - Frontend
cd orchestra_ai/web_opt/frontend
npm run dev

# Open http://localhost:3000
# Test settings modal
```

### Environment Variables

Frontend (.env.local):
```bash
NEXT_PUBLIC_API_URL=http://localhost:8000
NEXT_PUBLIC_WS_URL=ws://localhost:8000
```

Backend (uses parent .env):
```bash
# All API keys loaded from here on startup
# Can be overridden via frontend settings
```

## Future Enhancements

- [ ] Encrypted storage option
- [ ] API key validation on input
- [ ] Usage tracking per provider
- [ ] Cost estimation
- [ ] Key rotation reminders
- [ ] Team/shared key management
- [ ] Per-agent key assignment
- [ ] Fallback provider configuration

## Support

**Issues**: https://github.com/your-repo/orchestra-ai/issues
**Docs**: See main [README.md](README.md)
**Quick Start**: See [QUICKSTART.md](QUICKSTART.md)

---

**Version**: 2.0
**Last Updated**: February 2026
**Status**: ✅ Production Ready
