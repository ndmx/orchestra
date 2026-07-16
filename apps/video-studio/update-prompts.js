#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// Read the prompts file
const promptsFile = path.join(__dirname, 'video-prompts.json');
const prompts = JSON.parse(fs.readFileSync(promptsFile, 'utf8'));

// Define the improved prefix template
const improvedPrefix = (duration) =>
  `A realistic ${duration} black and white video maintaining EXACT appearance from reference image. Male professional in 30s with dark hair styled upward, light stubble beard, sharp facial features. Wearing gray/tan blazer over gray crew-neck t-shirt. Seated at desk, straight-on medium shot from mid-torso up showing upper body and hands clearly, eye-level camera, soft studio lighting, blurred office background.`;

// Pattern to match and extract the action-specific part
const oldPattern = /^A realistic \d+-second(?: looping)? video of the exact same person from the reference image, seated at a table or desk, straight-on medium shot from mid-torso up showing upper body and hands clearly, eye-level camera, soft even lighting, plain neutral background, same clothing and hairstyle as reference\. (.+)$/;

// Update all new_videos clips
prompts.new_videos.clips.forEach(clip => {
  const match = clip.prompt_template.match(oldPattern);

  if (match) {
    const actionPart = match[1]; // The action-specific part of the prompt
    clip.prompt_template = `${improvedPrefix(clip.duration)} ${actionPart}`;
    console.log(`✅ Updated: ${clip.filename}`);
  } else {
    console.log(`⚠️  Skipped (no match): ${clip.filename}`);
  }
});

// Write back to file
fs.writeFileSync(promptsFile, JSON.stringify(prompts, null, 2));
console.log('\n✅ All prompts updated successfully!');
console.log('📄 Updated file: video-prompts.json');
