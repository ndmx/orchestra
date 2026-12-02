# Everyday conversation reference

User rejected the exaggerated bundled male performance and requested people talking while doing something else. Replaced the visible `/comparison.html` experiment with Aya driven by a woman chatting with her partner while opening cooking oil.

Source: https://mixkit.co/free-stock-video/couple-cooking-together-12153/
Media: https://assets.mixkit.co/videos/12153/12153-720.mp4
The source page describes a wife explaining vegetable preparation and pouring oil, offered under Mixkit Stock Video Free License. Downloaded for this local motion experiment. No audio stream is present; do not add unrelated speech or claim lip-sync validation.

Driver preparation: source seconds 2–8, crop right half (640×720 at x=640, y=0) to isolate the woman and avoid tracking her partner, resample to 25 fps. The full six-second scene remains viewable for context. Input `output/cooking-driver.mp4`; output `output/aya-cooking`. Same Aya portrait and default quality profile.

Current pipeline transfers face/head motion only. It does not transfer the cooking gestures or animate Aya's hands/body. Browser comparison left is cropped reference, right is generated Aya; single silent video provides synchronized playback. Older generated artifacts remain on disk for history.

Render completed in 61.94 seconds for 150 frames. Output shows severe forehead/pasteback seams and compressed mouth shapes. This reference is more appropriate behavioral material, but the transfer is visually unsuccessful. The active Aya page also uses this silent cooking test, replacing the old bundled male audio/performance.
