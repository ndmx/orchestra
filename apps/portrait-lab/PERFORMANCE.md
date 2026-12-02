# Continuous performance audition

One 9.36-second H.264/AAC shot: listen → smile → reply → question → listen. Text: “That sounds interesting. What would you like to explore together?” No concatenated character-video segments.

`build_performance.py` creates padded audio and an explicit stage timeline from native speech markers. Speech begins at 3.0 s; question at 4.662 s; return to listening at 6.897 s. The final ~2.46 s is silent. `performance_motion.py` wraps JoyVASA motion generation for this process, blends speech expression toward a neutral baseline outside the speech interval, adds a smile delta derived from two existing cooking-reference frames, and blends low-amplitude continuous head motion with speech pose. Cubic easing controls state transitions. This prototype does not infer semantic reactions.

Same corrected Aya source selection. Smile delta weight 0.45, ramp starting 1.5 s and fading as speech begins. Native generated crop avoids pasteback seams. Speech and motion share one audio clock; HTML stage labels follow that same exported timeline. The runtime pose/expression composition is in motion space before all frames are rendered.

Reproduce from repository root:

```sh
mkdir -p apps/portrait-lab/output/performance
apps/avatar-lab/.cache/speech apps/portrait-lab/performance.txt apps/portrait-lab/output/performance/voice.wav apps/portrait-lab/output/performance/voice-timing.json
apps/portrait-lab/.cache/engine/.venv/bin/python apps/portrait-lab/build_performance.py
PATH=/opt/homebrew/bin:$PATH apps/portrait-lab/.cache/engine/.venv/bin/python apps/portrait-lab/render.py --portrait apps/avatar-lab/public/assets/aya-source.png --audio apps/portrait-lab/output/performance/performance.wav --source-face-top --no-lip-normalize --performance apps/portrait-lab/output/performance/timeline.json --output apps/portrait-lab/output/performance
```

Copy output `elena-face.mp4` (legacy wrapper filename) to `apps/avatar-lab/public/assets/aya-performance.mp4`, and timeline to `public/assets/performance-timeline.json`. Page: `/performance.html`.

Verified render completed in 86.02 s. Both audio and video are 9.36 s; source padded audio is 9.397 s, with only final silence truncated to 25 fps. Sampled frames show a distinct smile and return to neutral. Mouth shapes remain imperfect. This is an authored offline performance: no microphone, LLM connection, interrupt handling, full-body animation, or real-time generation is implemented here.
