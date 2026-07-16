# Multi-Emotion Response System

## Overview

Alex can now express **multiple emotions** in a single response! Videos will switch between emotions as the conversation flows naturally.

## How It Works

### AI Response Format

The AI can now include multiple emotion tags in one response:

```
Oh no, that's terrible! [EMOTION: sad]
But don't worry, we can fix this! [EMOTION: excited]
```

### Video Playback

1. **Text segments** are split by emotion tags
2. **Each segment** is spoken with its corresponding emotion video
3. **Videos switch** seamlessly between emotions
4. **Returns to neutral** when done

### Example Flow

**User:** "Tell me about something that went from bad to good"

**Alex Response:**
```
Well, yesterday was rough at first. [EMOTION: sad]
My computer crashed and I lost my work! [EMOTION: frustrated]
But then I realized I had a backup! [EMOTION: surprised]
I recovered everything and even improved it! [EMOTION: excited]
Now it's better than before! [EMOTION: laughing]
```

**What Happens:**
1. Plays `sad.mp4` → speaks "Well, yesterday was rough at first."
2. Plays `frustrated.mp4` → speaks "My computer crashed and I lost my work!"
3. Plays `surprised.mp4` → speaks "But then I realized I had a backup!"
4. Plays `excited.mp4` → speaks "I recovered everything and even improved it!"
5. Plays `laughing.mp4` → speaks "Now it's better than before!"
6. Returns to looping `neutral.mp4`

## Available Emotions

- **neutral** - Default idle state
- **smiling** - Friendly, helpful
- **laughing** - Humor, jokes, funny moments
- **excited** - Great news, enthusiasm
- **sad** - Apologies, disappointing news
- **surprised** - Unexpected information
- **confused** - Unclear topics, uncertainty
- **frustrated** - Problems, difficulties
- **nodding** - Agreement, confirmation
- **shaking_head** - Disagreement, negation
- **unsure** - Maybe, possibly, uncertain

## Prompt Examples to Try

### Multi-Emotion Responses

1. **"Tell me about a rollercoaster experience"**
   - Should use: excited → surprised → laughing

2. **"Explain something complicated then simplify it"**
   - Should use: confused → unsure → excited (when they figure it out)

3. **"Give me bad news then good news"**
   - Should use: sad/frustrated → neutral → excited/smiling

4. **"Tell me a story with twists"**
   - Multiple emotions throughout

### Single-Emotion Responses

Simple questions will still use one emotion:
- "What time is it?" → smiling
- "Can you help me?" → smiling
- "Tell me a joke" → laughing

## Technical Details

### Response Structure

```javascript
{
  text: "Clean text without tags",
  emotion: "primary", // First emotion (backwards compatible)
  emotions: [
    { emotion: "sad", position: 25, tag: "[EMOTION: sad]" },
    { emotion: "excited", position: 65, tag: "[EMOTION: excited]" }
  ],
  segments: [
    { text: "Text part 1", emotion: "sad" },
    { text: "Text part 2", emotion: "excited" }
  ],
  raw: "Full response with tags"
}
```

### Video Switching

- Uses the existing `switchVideo()` function
- Smooth crossfade between emotions
- Each video plays once per segment
- No loops during multi-emotion responses

## Benefits

1. **More Natural Conversations** - Emotions match the flow of the response
2. **Better Storytelling** - Can show emotional arcs
3. **Enhanced Realism** - Like a real person changing expressions
4. **Richer Interactions** - More engaging than static emotions

## Tips for Best Results

1. **Ask for stories** - Great for multi-emotion responses
2. **Request explanations** - Confusion → understanding arc
3. **Problem-solving** - Frustration → excitement when solved
4. **Jokes with setup** - Neutral/confused → laughing at punchline

## Fallback Behavior

- If AI doesn't use emotion tags → keyword detection
- If no keywords match → defaults to "smiling"
- Single emotion responses work exactly as before
- Backwards compatible with old prompts
