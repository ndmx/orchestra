# New source person: Aya

User rejected Elena as base material. Aya is a new fictional identity created with built-in image generation, saved to `apps/avatar-lab/public/assets/aya-source.png`. Existing sources preserved. The main 3D lab's photographic link now opens `/aya.html`.

Exact generation prompt:

> Create a photorealistic color source portrait for a talking-head animation test. A fictional woman around 35, warm medium brown skin, dark brown eyes, shoulder-length dark wavy hair tucked behind both ears, a simple muted blue crewneck top. Straight-on camera at eye level, head perfectly upright, looking directly into camera. Relaxed natural eyebrows, relaxed eyelids, calm attentive neutral expression, lips gently closed without pressing, no smile or visible teeth. Full head, neck, shoulders and upper chest visible, shoulders relaxed, hands out of frame. Soft even diffuse frontal studio lighting, minimal facial shadows, plain warm light gray background. Real skin pores and natural facial asymmetry, no beauty retouching, no glossy skin, no exaggerated eyes, no accessories, no text. Portrait aspect ratio 2:3. This is a completely new fictional person, not Elena and not based on any existing image.

Motion: exact trusted local saved JoyVASA sequence from `results/2026-09-06-203749/agent elena.png-driver.wav.pkl`. Audio: `output/driver.wav`, from the bundled four-second speaking example. Quality settings unchanged. Renderer outputs live in `output/aya`; the exported silent video is muxed with that audio to `apps/avatar-lab/public/assets/aya-speaking.mp4`.

This changes identity, framing, lighting, and resting expression simultaneously. It tests suitability of a different source; it cannot isolate which source property matters or establish correct lip synchronization.

Render completed in 42.96 seconds. Final H.264/AAC audition is four seconds. Sampled output still shows enlarged eyes and compressed mouth shapes despite the neutral source. Changing identity has not eliminated the motion artifacts.
