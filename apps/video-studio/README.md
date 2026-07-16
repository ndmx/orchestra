# AI Avatar Chat with Alex

A web-based AI avatar chat application with emotion-driven video responses and text-to-speech.

## Features

- **Emotional Video Responses**: Alex responds with appropriate emotions based on conversation context
- **OpenAI Integration**: Powered by GPT models (GPT-4o, GPT-4o-mini, etc.)
- **Text-to-Speech**: Natural voice responses using Web Speech API
- **Smooth Video Transitions**: Seamless crossfade between emotion clips
- **Clean UI**: Modern, responsive chat interface

## Setup Instructions

### 1. File Structure

Make sure your files are organized like this:
```
model_vids/
├── index.html
├── style.css
├── app.js
├── README.md
├── alex/
│   ├── neutral.mp4
│   ├── smiling.mp4
│   ├── laughing.mp4
│   ├── sad.mp4
│   ├── surprised.mp4
│   ├── confused.mp4
│   ├── excited.mp4
│   ├── frustrated.mp4
│   ├── nodding.mp4
│   ├── shaking_head.mp4
│   └── unsure.mp4
└── agent_alex.png (optional)
```

### 2. Start a Local Server

You need to run a local web server because browsers block video files loaded directly from the filesystem.

**Option 1 - Python (Recommended):**
```bash
cd /Users/ndmx0/Downloads/model_vids
python3 -m http.server 8000
```

**Option 2 - Node.js:**
```bash
cd /Users/ndmx0/Downloads/model_vids
npx http-server -p 8000
```

**Option 3 - PHP:**
```bash
cd /Users/ndmx0/Downloads/model_vids
php -S localhost:8000
```

### 3. Open in Browser

Navigate to: `http://localhost:8000`

### 4. Configure API Key

1. Click the **⚙️ Settings** button
2. Enter your OpenAI API key (starts with `sk-...`)
3. Select your preferred model (GPT-4o-mini is recommended for speed/cost)
4. Choose a voice for text-to-speech
5. Click **Save Settings**

Your API key is stored locally in your browser and never sent anywhere except OpenAI.

## Getting an OpenAI API Key

1. Go to https://platform.openai.com/api-keys
2. Sign in or create an account
3. Click "Create new secret key"
4. Copy the key and paste it in the settings

**Note**: You'll need to add credits to your OpenAI account. GPT-4o-mini is very affordable (~$0.15 per 1M input tokens).

## How It Works

### Emotion Detection

The AI is prompted to include emotion tags in responses. The system detects emotions in two ways:

1. **Explicit tags**: `[EMOTION: laughing]` in the AI response
2. **Keyword detection**: Analyzing the response text for emotional keywords

### Supported Emotions

- `neutral` - Default idle state
- `smiling` - Friendly, helpful responses
- `laughing` - Jokes, humor
- `sad` - Apologies, disappointing news
- `surprised` - Unexpected information
- `confused` - Unclear topics
- `excited` - Great news, enthusiasm
- `frustrated` - Problems, difficulties
- `nodding` - Agreement, confirmation
- `shaking_head` - Disagreement, negation
- `unsure` - Uncertainty, maybe

### Video Flow

1. **Idle**: Loops `neutral.mp4` when not speaking
2. **Response**: Switches to emotion clip when AI responds
3. **Speaking**: Holds final frame if video ends before speech
4. **Return**: Crossfades back to looping neutral

## Customization

### Change the System Prompt

Edit `app.js` line 87 to customize Alex's personality:

```javascript
this.systemPrompt = `You are Alex, a friendly and helpful AI assistant...`;
```

### Add More Emotions

1. Generate new video clips with consistent start/end poses
2. Add them to the `alex/` folder
3. Update the `videoFiles` object in `app.js` (line 2)
4. Add keyword mappings in `emotionKeywords` (line 15)

### Change Voice

Go to Settings → Voice → Select from available system voices

### Switch AI Model

Settings → AI Model → Choose from:
- **GPT-4o** - Best quality, slower, more expensive
- **GPT-4o-mini** - Great balance (recommended)
- **GPT-4-turbo** - Good quality
- **GPT-3.5-turbo** - Fastest, cheapest

## Troubleshooting

### Videos won't play
- Make sure you're running a local web server (not opening `file://`)
- Check browser console for errors (F12)
- Verify video files are in the `alex/` folder

### No API response
- Check your API key is correct
- Verify you have credits in your OpenAI account
- Check browser console for error messages

### Text-to-speech not working
- Some browsers require user interaction first
- Try clicking on the page before sending a message
- Check browser permissions for audio

### Avatar looks stretched
- Adjust the `object-fit` property in `style.css` line 32
- Try `contain` instead of `cover` for letterboxing

## Next Steps

### Production Improvements

1. **Better TTS**: Replace Web Speech API with:
   - ElevenLabs (best quality)
   - PlayHT
   - Azure TTS

2. **Dynamic Lip Sync**: Use services like:
   - HeyGen
   - D-ID
   - Synthesia
   - Tavus

3. **More Agents**: Create video sets for Elena, Leo, Pat, and Rico

4. **Backend API**: Move API key handling to a secure backend server

5. **Advanced Emotions**: Add gestures, longer clips, context-aware transitions

## License

MIT

## Credits

Built for AI avatar chat experiences with emotional intelligence.
