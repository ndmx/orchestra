# Frozen upper-head boundary

User reported that half of Aya's head remains still. Inspection of the native generated crop showed that it cut off the upper forehead. The full portrait output pasted that moving cropped region over the original static head, leaving a conspicuous horizontal transition.

Fix under test: expose `--source-y` in the wrapper; move the source crop from -0.125 to -0.45 to include the upper head. Publish the complete generated crop instead of the pasted full-portrait output. This is a head-framing change and compositing fix, not a claim that the engine animates a complete body. The video-driving crop export contains driver on left and generated output on right; extract its right 512×512 panel for Aya's presentation.

Inputs remain Aya and the six-second cooking driver. Outputs: `output/aya-head`. Existing artifacts remain available for comparison. Check complete hairline and moving frames before publishing.

Verified sampled frames contain the full upper head and no horizontal forehead pasteback seam. Published `aya-head.mp4` (512×512) and `aya-head-comparison.mp4`; both active pages reference these new artifacts. Native rendering still has mouth compression and background/shoulder edge artifacts. The fix removes the frozen source-head compositing boundary, not all animation defects.
