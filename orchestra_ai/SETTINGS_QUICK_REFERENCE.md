# Settings Quick Reference Card

## 🎯 What's New

Orchestra AI now has **built-in API key management** in the web frontend!

## ⚡ Quick Start

### Option 1: Use Settings Panel (Easiest)
```bash
cd orchestra_ai/web_opt/frontend
npm run dev
```
1. Open http://localhost:3000
2. Click ⚙️ Settings button
3. Enter your API keys
4. Click Save

### Option 2: Upload .env File
1. Open Settings
2. Click "Upload .env file"
3. Select your `.env` file
4. Done!

### Option 3: Backend .env (Still Works)
```bash
cd orchestra_ai
nano .env
# Add keys, then start backend
```

## 🔑 Supported Providers

| Provider | Agent(s) | Key Format | Link |
|----------|----------|------------|------|
| **OpenAI** | Pat (Strategist) | `sk-...` | [Get Key](https://platform.openai.com/api-keys) |
| **Anthropic** | Elena (Skeptic) | `sk-ant-...` | [Get Key](https://console.anthropic.com/settings/keys) |
| **Google AI** | Leo (Analyst) | `AIza...` | [Get Key](https://makersuite.google.com/app/apikey) |
| **xAI** | Alex, Rico | `xai-...` | [Get Key](https://console.x.ai) |
| **HeyGen** | Video Gen | `hg-...` | [Get Key](https://heygen.com) |

## 📍 Key Features

### Settings Panel
- ⚙️ Click gear icon in header
- 👁️ Show/hide keys with eye icon
- 📤 Upload .env files
- 📥 Download configured keys as .env
- 🗑️ Clear all keys with confirmation
- ✅ Success notifications

### Visual Indicators
- 🟡 Settings button **pulses** when no keys configured
- ⚠️ Warning banner appears at bottom
- 🟢 Connection status in header
- 💾 Auto-save to browser storage

### Security
- 🔒 Keys stored in browser localStorage only
- 🚫 Never exposed in frontend code
- 🔐 Transmitted securely to backend
- 🔄 Automatic sync on save

## 📁 Files Added

```
orchestra_ai/
├── web_opt/frontend/src/
│   ├── contexts/
│   │   └── ApiKeysContext.tsx          ✨ NEW
│   └── components/
│       └── SettingsModal.tsx           ✨ NEW
├── API_SETTINGS_GUIDE.md               ✨ NEW (detailed docs)
├── SETTINGS_IMPLEMENTATION.md          ✨ NEW (technical)
└── SETTINGS_QUICK_REFERENCE.md         ✨ NEW (this file)
```

## 🔧 Testing

### Start Both Servers
```bash
# Terminal 1 - Backend
cd orchestra_ai/web_opt/backend
python main.py

# Terminal 2 - Frontend
cd orchestra_ai/web_opt/frontend
npm run dev
```

### Test Checklist
- [ ] Settings button appears
- [ ] Modal opens/closes
- [ ] Can enter keys
- [ ] Keys persist after refresh
- [ ] Upload .env works
- [ ] Download .env works
- [ ] Chat works with keys

## 🐛 Troubleshooting

| Problem | Solution |
|---------|----------|
| Settings button missing | Check frontend running on port 3000 |
| Keys don't persist | Enable localStorage in browser |
| .env upload fails | Check file format: `KEY=value` |
| Chat not working | Verify keys valid + have credits |
| Backend errors | Check backend logs for details |

## 📚 Documentation

- **Quick Start**: [QUICKSTART.md](QUICKSTART.md)
- **Full Guide**: [API_SETTINGS_GUIDE.md](API_SETTINGS_GUIDE.md)
- **Technical**: [SETTINGS_IMPLEMENTATION.md](SETTINGS_IMPLEMENTATION.md)
- **Main README**: [README.md](README.md)

## 🎨 Themes Support

Settings modal adapts to all 4 themes:
- ✅ Mission Control
- ✅ Podcast Studio
- ✅ Cyberpunk
- ✅ Glass Morphism

## 💡 Pro Tips

1. **Start with one key**: Just OpenAI is enough to test
2. **Use .env upload**: Faster than manual entry
3. **Download backup**: Export your keys before clearing
4. **Check credits**: Make sure you have credits with providers
5. **Rotate keys**: Change keys periodically for security

## 🚀 Next Steps

1. Get at least one API key (OpenAI recommended)
2. Start the frontend dev server
3. Open settings and configure
4. Start chatting with agents!

---

**Need Help?**
- Check [API_SETTINGS_GUIDE.md](API_SETTINGS_GUIDE.md) for details
- See browser console for errors
- Check backend logs if issues persist

**Version**: 2.0 | **Status**: ✅ Ready
