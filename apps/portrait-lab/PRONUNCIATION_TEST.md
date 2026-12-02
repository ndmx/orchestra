# Eleven-word pronunciation audition

Words: Mom. Baby. Five. Thin. See. Shoe. Cheese. Key. Red. Blue. Wow.

Chosen to expose lip closure/release, labiodental contact, tongue-at-teeth articulation, spread vowels, and rounded vowels. These are visual test targets, not a pronunciation dictionary or claimed model capabilities.

Native macOS speech produces `output/pronunciation/words.wav` and `timing.json`. Render uses `--audio`, `--source-face-top`, and `--no-lip-normalize`, with default source framing and relative JoyVASA audio motion. No cooking reference, no lip-retarget mode (that mode requires measured video lip ratios). The corrected source face selection remains active.

Published the native 512×512 generated crop with H.264 and AAC: `apps/avatar-lab/public/assets/aya-pronunciation.mp4`, 7.52 seconds. Native audio is 7.549 seconds; engine truncates to whole 25 fps frames. Browser `/pronunciation.html` shows the list, seeks via native word markers, highlights words, and offers half speed. Markers control playback navigation only; motion is still predicted from the waveform.

Original output files and render metadata remain in `output/pronunciation`. Visual samples confirm changing lip shapes, but exact speech synchronization is not established by the render succeeding. This is the user-requested audition for judging that behavior.
