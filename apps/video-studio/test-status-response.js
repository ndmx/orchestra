#!/usr/bin/env node

require('dotenv').config();
const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');

const API_KEY = process.env.XAI_API_KEY;
const API_ENDPOINT = process.env.XAI_API_ENDPOINT || 'https://api.x.ai/v1';

async function testStatusResponse() {
  console.log('🧪 Testing Video Status Response Format\n');

  // First, submit a simple video request
  const imagePath = path.join(__dirname, 'agent_alex.png');
  const imageBuffer = fs.readFileSync(imagePath);
  const imageBase64 = imageBuffer.toString('base64');

  console.log('1️⃣  Submitting video generation request...');

  const generateResponse = await fetch(`${API_ENDPOINT}/videos/generations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${API_KEY}`
    },
    body: JSON.stringify({
      model: 'grok-imagine-video',
      prompt: 'A 5-second video of a person smiling',
      images: [imageBase64],
      duration: 5
    })
  });

  const generateResult = await generateResponse.json();
  console.log('✅ Generation request submitted');
  console.log(`   Request ID: ${generateResult.request_id}\n`);

  if (!generateResult.request_id) {
    console.error('❌ No request_id received!');
    console.log(JSON.stringify(generateResult, null, 2));
    return;
  }

  const requestId = generateResult.request_id;

  // Now poll and show the response format
  console.log('2️⃣  Polling for status (will check 10 times)...\n');

  for (let i = 1; i <= 10; i++) {
    console.log(`--- Poll ${i}/10 (${i * 5} seconds elapsed) ---`);

    const statusResponse = await fetch(`${API_ENDPOINT}/videos/${requestId}`, {
      headers: {
        'Authorization': `Bearer ${API_KEY}`
      }
    });

    console.log(`Status Code: ${statusResponse.status} ${statusResponse.statusText}`);

    const statusResult = await statusResponse.json();
    console.log('Response JSON:');
    console.log(JSON.stringify(statusResult, null, 2));
    console.log('');

    // Check various possible status indicators
    console.log('Checking fields:');
    console.log(`  - status: ${statusResult.status || 'not present'}`);
    console.log(`  - state: ${statusResult.state || 'not present'}`);
    console.log(`  - url: ${statusResult.url ? 'present!' : 'not present'}`);
    console.log(`  - video_url: ${statusResult.video_url ? 'present!' : 'not present'}`);
    console.log(`  - data: ${statusResult.data ? 'present' : 'not present'}`);
    console.log('');

    // If we found the video URL, we're done!
    if (statusResult.url || statusResult.video_url || (statusResult.data && statusResult.data.url)) {
      console.log('🎉 VIDEO READY!');
      const videoUrl = statusResult.url || statusResult.video_url || statusResult.data.url;
      console.log(`   Video URL: ${videoUrl}`);
      break;
    }

    // Wait 5 seconds before next poll
    if (i < 10) {
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }

  console.log('\n✅ Test complete!');
  console.log('   Review the response formats above to update generate-videos.js');
}

testStatusResponse().catch(console.error);
