# Video Generation Guide

Complete guide for generating emotion-based videos for all 5 AI agents using Grok Imagine Video.

## 📋 Overview

- **Model**: `grok-imagine-video`
- **Agents**: Alex, Elena, Leo, Pat, Rico
- **Total Videos per Agent**: 30 videos
  - 11 existing emotion clips (Alex already has these)
  - 19 new clips (idle loops, gestures, refined emotions)

## 🚀 Quick Start

### Option 1: Automated Generation (Recommended when Grok API is available)

```bash
# 1. Set your Grok API key
export GROK_API_KEY="your-key-here"

# 2. Create agent directories
node generate-videos.js setup

# 3. Generate videos for a specific agent
node generate-videos.js generate alex new     # Generate 19 new videos for Alex
node generate-videos.js generate elena all    # Generate all 30 videos for Elena

# 4. Generate for all agents
node generate-videos.js generate-all new      # Generate new videos for all agents
```

### Option 2: Manual Generation (Use this for now)

```bash
# 1. Export all prompts to markdown
node generate-videos.js export

# 2. Open GENERATION_PROMPTS.md
# 3. Go to https://x.ai/grok or use Grok's API
# 4. For each agent:
#    - Upload their reference image (e.g., agent_alex.png)
#    - Copy the prompt for each video
#    - Generate the video
#    - Download and save to agent's folder with correct filename
```

## 📁 Folder Structure

```
model_vids/
├── alex/                          # ✅ Already has 11 videos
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
│
├── elena/                         # ⏳ To be created (30 videos)
├── leo/                           # ⏳ To be created (30 videos)
├── pat/                           # ⏳ To be created (30 videos)
├── rico/                          # ⏳ To be created (30 videos)
│
├── agent_alex.png                 # Reference images
├── agent elena.png
├── agent leo.png
├── agent pat.png
├── agent rico.png
│
├── video-prompts.json             # All prompts in JSON format
├── GENERATION_PROMPTS.md          # Human-readable prompts
├── generate-videos.js             # Automation script
└── multi-agent-call.html          # 5-agent video call simulator
```

## 🎬 Video Categories

### Existing Videos (11 clips) - Alex already has these

1. **neutral.mp4** (8s) - Default idle loop
2. **smiling.mp4** (6s) - Friendly, happy
3. **laughing.mp4** (6s) - Amused, humor
4. **sad.mp4** (6s) - Empathetic, sad
5. **surprised.mp4** (6s) - Unexpected reaction
6. **confused.mp4** (6s) - Thinking, pondering
7. **excited.mp4** (6s) - Enthusiastic
8. **frustrated.mp4** (6s) - Mildly annoyed
9. **nodding.mp4** (6s) - Affirmative
10. **shaking_head.mp4** (6s) - Negative
11. **unsure.mp4** (6s) - Uncertain

### New Videos (19 clips) - Need to add to all agents

**Idle & Listening (5 clips)**
- neutral_idle_a.mp4 (25s)
- neutral_idle_b.mp4 (25s)
- neutral_idle_c.mp4 (25s)
- active_listening.mp4 (20s)
- attentive_tilt.mp4 (20s)

**Thinking & Processing (4 clips)**
- pondering.mp4 (8s)
- realization.mp4 (6s)
- doubtful.mp4 (8s)
- deep_breath.mp4 (5s)

**Speech Punctuation & Gestures (5 clips)**
- enumerating.mp4 (5s)
- emphasizing.mp4 (5s)
- personal_touch.mp4 (4s)
- palm_up.mp4 (5s)
- small_shrug.mp4 (4s)

**Refined Emotions (5 clips)**
- smirk.mp4 (8s)
- chuckle.mp4 (8s)
- warm_smile.mp4 (8s)
- serious_concern.mp4 (8s)
- firm_nod.mp4 (5s)

## 📝 Generation Priority

### Phase 1: Add new videos to Alex (19 videos)
Since Alex already has the 11 basic emotions, add the 19 new videos to complete the set.

```bash
# Create alex folder if needed
mkdir -p alex

# Generate/download the 19 new videos for Alex
# See GENERATION_PROMPTS.md for exact prompts
```

### Phase 2: Create full sets for other agents (30 videos each)
Generate all 30 videos (11 existing + 19 new) for Elena, Leo, Pat, and Rico.

```bash
# Create folders
mkdir -p elena leo pat rico

# Generate all videos for each agent
# Use their respective reference images
```

## 🎯 Generation Tips

1. **Consistency is Key**
   - Use the same reference image for all videos of an agent
   - Maintain same lighting, clothing, background
   - Start and end in neutral "home position"

2. **Quality Settings**
   - Resolution: 1080p minimum
   - FPS: 30fps
   - Duration: Follow the specified times exactly
   - Format: MP4

3. **Seamless Transitions**
   - All clips start/end in neutral posture
   - Hands in "home position" (resting naturally)
   - Enables smooth switching between emotions

4. **Loop Optimization**
   - Idle loops (neutral_idle_a/b/c, active_listening, attentive_tilt) must be seamless
   - Generate multiple takes and pick the smoothest
   - These are shown during long conversations

## 🧪 Testing the Videos

### Single Agent Test
Open `index.html` in a browser to test Alex with all videos.

### Multi-Agent Video Call Test
Open `multi-agent-call.html` to simulate a 5-agent video conference.

Features:
- Select individual agents or control all simultaneously
- Test all emotions for each agent
- Run predefined scenarios (meeting, brainstorm, celebration, etc.)
- Real-time emotion switching
- Speaking indicators

## 📊 Progress Tracking

### Current Status
- ✅ Alex: 11/30 videos complete (existing emotions)
- ⏳ Alex: 0/19 new videos (idle, gestures, refined emotions)
- ⏳ Elena: 0/30 videos
- ⏳ Leo: 0/30 videos
- ⏳ Pat: 0/30 videos
- ⏳ Rico: 0/30 videos

### Total Videos Needed
- **Alex**: 19 videos (add new ones)
- **Elena**: 30 videos (full set)
- **Leo**: 30 videos (full set)
- **Pat**: 30 videos (full set)
- **Rico**: 30 videos (full set)
- **Grand Total**: 139 videos

## 🔧 Troubleshooting

### Videos won't play in multi-agent-call.html
- Ensure you're running a local server (not file://)
- Check that video files are in the correct agent folders
- Verify filenames match exactly (case-sensitive)

### Inconsistent video quality
- Use the exact same reference image for all clips
- Keep lighting and framing consistent
- Generate multiple takes and pick the best

### Choppy transitions
- Ensure all videos start and end in exact same pose
- Hands must be in identical "home position"
- Consider generating with higher FPS

## 🚀 Next Steps

1. **Immediate**: Generate the 19 new videos for Alex
2. **Phase 2**: Generate full sets for Elena, Leo, Pat, Rico
3. **Testing**: Test multi-agent video call with all 5 agents
4. **Integration**: Integrate video call into main app
5. **Production**: Replace Web Speech API with higher quality TTS
6. **Advanced**: Add lip sync using HeyGen or D-ID

## 📚 Resources

- **Grok AI**: https://x.ai/grok
- **Video Prompts**: See `GENERATION_PROMPTS.md`
- **Prompt JSON**: See `video-prompts.json`
- **Multi-Agent Demo**: Open `multi-agent-call.html`

---

**Questions?** Check the main README.md or run:
```bash
node generate-videos.js --help
```
