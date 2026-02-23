#!/usr/bin/env node

require('dotenv').config();
const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');

const API_KEY = process.env.XAI_API_KEY;
const API_ENDPOINT = process.env.XAI_API_ENDPOINT || 'https://api.x.ai/v1';

// Read reference image
const imagePath = path.join(__dirname, 'agent_alex.png');
const imageBuffer = fs.readFileSync(imagePath);
const imageBase64 = imageBuffer.toString('base64');

// Test two prompts: original vs improved
const prompts = {
  original: "A realistic 10-second looping video of the exact same person from the reference image, straight-on medium shot from mid-torso up, eye-level camera, soft even lighting, plain neutral background, same clothing and hairstyle. The person maintains a calm neutral expression with subtle natural idle movements: gentle breathing, occasional slow blinks, slight head micro-adjustments. Relaxed posture, no strong emotion. Photorealistic, seamless loop.",

  improved: "A realistic 10-second black and white video maintaining EXACT appearance from reference image. Male professional in 30s with dark hair styled upward, light stubble beard, sharp facial features. Wearing gray/tan blazer over gray crew-neck t-shirt. Seated position, straight-on medium shot from mid-torso up, eye-level camera, soft studio lighting, blurred office background. Calm neutral expression with subtle natural movements: gentle breathing, occasional blinks, minimal head micro-adjustments. CRITICAL: Maintain identical hairstyle, facial hair, clothing, and monochrome style throughout. Photorealistic, professional quality."
};

async function testPrompt(promptName, promptText) {
  console.log(`\n${'='.repeat(60)}`);
  console.log(`Testing: ${promptName.toUpperCase()}`);
  console.log('='.repeat(60));
  console.log(`Prompt: ${promptText.substring(0, 100)}...`);
  console.log('');

  // Submit generation request
  const response = await fetch(`${API_ENDPOINT}/videos/generations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${API_KEY}`
    },
    body: JSON.stringify({
      model: 'grok-imagine-video',
      prompt: promptText,
      images: [imageBase64],
      duration: 10
    })
  });

  const result = await response.json();
  console.log(`✅ Submitted (Request ID: ${result.request_id})`);

  // Poll for completion
  let attempts = 0;
  while (attempts < 20) {
    await new Promise(resolve => setTimeout(resolve, 5000));

    const statusResponse = await fetch(`${API_ENDPOINT}/videos/${result.request_id}`, {
      headers: { 'Authorization': `Bearer ${API_KEY}` }
    });

    const status = await statusResponse.json();

    if (status.video && status.video.url) {
      console.log(`✅ Complete! URL: ${status.video.url}`);

      // Download
      const videoResponse = await fetch(status.video.url);
      const videoBuffer = await videoResponse.buffer();
      const filename = `test_${promptName}.mp4`;
      fs.writeFileSync(filename, videoBuffer);
      console.log(`✅ Downloaded to: ${filename}`);

      return;
    }

    attempts++;
    console.log(`⏳ Still processing... (${attempts * 5}s)`);
  }

  console.log('❌ Timeout');
}

async function main() {
  console.log('\n🧪 TESTING PROMPT CONSISTENCY\n');

  // Test original prompt
  await testPrompt('original', prompts.original);

  // Wait between tests
  console.log('\n⏳ Waiting 15 seconds before next test...\n');
  await new Promise(resolve => setTimeout(resolve, 15000));

  // Test improved prompt
  await testPrompt('improved', prompts.improved);

  console.log('\n' + '='.repeat(60));
  console.log('✅ TESTS COMPLETE');
  console.log('='.repeat(60));
  console.log('Compare the two videos:');
  console.log('  - test_original.mp4 (generic prompt)');
  console.log('  - test_improved.mp4 (explicit prompt)');
  console.log('\nWhich one better matches agent_alex.png?');
}

main().catch(console.error);
