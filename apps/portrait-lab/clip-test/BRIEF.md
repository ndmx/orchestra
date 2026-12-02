# Aya: three-clip model test

Status: inputs prepared; no external video generation submitted. Choose a connected provider before generating. Keep the existing local engine output as baseline.

Recommended first trial: Veo 3.1 image/reference-to-video with generated dialogue. Alternative: Grok Imagine Video 1.5. Runway Act-Two is suitable when a real spoken performance is available; it requires a driving video and is not a substitute for text-to-performance generation. Do not feed the visibly faulty MLX output as the driving performance.

Reference: `aya-source.png`, a fictional AI-generated identity. Use it for every generation. Keep the same framing, blue shirt, plain gray background, lighting, and camera. Use the same voice settings when the selected service supports them. Text-only voice descriptions do not guarantee identical voices.

Generate one candidate per clip first. No bulk library, automatic retries, or additional paid generations. Review actual cost and provider availability before submitting.

## Shared instructions

Animate the exact fictional woman in the reference image. Preserve her face, age, skin tone, dark wavy hair, blue shirt, and plain gray background. Static eye-level camera, continuous shoulders-up shot. Realistic subtle facial movement and skin texture. No cuts, zoom, camera movement, extra people, captions, music, or exaggerated expressions. Start with relaxed eyes and gently closed lips. End in that same neutral attentive posture, looking toward the camera. Keep her head position and size stable. Preserve the complete head in frame.

## 01 — Listening (8 seconds)

She silently listens to someone just beside the camera, then returns her gaze to the lens. Gentle breathing, one natural blink, and a very slight attentive head adjustment. Relaxed brows, no frown, no nodding loop, no mouth movements resembling speech. Keep the first and last half-second close to the reference resting pose. Quiet room tone only, no dialogue or offscreen voice.

## 02 — Small smile (8 seconds)

Begin in neutral attentive posture. After one second, she gives a small warm natural smile in response to something pleasant. Hold it briefly, then smoothly relax back to neutral by the final two seconds. Subtle cheek and eye involvement, no laugh, no broad grin, no head swing. Quiet room tone only; she does not speak.

## 03 — Reply and question (8 seconds)

Begin with half a second of neutral eye contact. In a calm, conversational adult female voice with a natural American English accent, say exactly: "That sounds interesting. What would you like to explore together?" Match visible mouth movements to the audible words. A subtle friendly expression accompanies the reply; a gentle inquisitive brow movement accompanies the question. Finish speaking before the final second, gently close the mouth, and settle into attentive listening. No additional words or narrator. Quiet room tone, no music.

## Review before assembly

- Same identity, hair, clothes, background, framing, and lighting in all three clips.
- Smile returns to neutral naturally; listening clip does not invent speech.
- Reply matches the requested words and mouth timing; assess at normal and half speed.
- First/last poses are compatible. If not, select better transition frames or regenerate a transition; do not call a visible face dissolve seamless.
- Do not count a service's reference-image support as proof of consistency. Inspect generated outputs.

After outputs exist: save `01-listening.mp4`, `02-smile.mp4`, and `03-reply-question.mp4` here. Normalize encoding, locate compatible handoff frames, and assemble the exchange. Speaking clip is only valid for this exact sentence; arbitrary replies still require fresh generation or audio-conditioned lip-sync adaptation.

Sources checked September 7, 2026:
- https://ai.google.dev/gemini-api/docs/veo
- https://docs.x.ai/developers/model-capabilities/video/generation
- https://help.runwayml.com/hc/en-us/articles/42311337895827-Performance-Capture-with-Act-Two
- https://github.com/MeiGen-AI/InfiniteTalk

InfiniteTalk's documented installation uses CUDA. It is an open-weight alternative for a suitable NVIDIA GPU environment, not an established drop-in renderer for this 16 GB Mac.
