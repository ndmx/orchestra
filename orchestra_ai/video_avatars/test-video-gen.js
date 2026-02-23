#!/usr/bin/env node

require('dotenv').config();
const fetch = require('node-fetch');
const fs = require('fs');
const path = require('path');

const API_KEY = process.env.XAI_API_KEY;
const API_ENDPOINT = process.env.XAI_API_ENDPOINT || 'https://api.x.ai/v1';

async function testVideoGeneration() {
  console.log('🧪 Testing Video Generation API Format...\n');

  // Read the reference image
  const imagePath = path.join(__dirname, 'agent_alex.png');
  const imageBuffer = fs.readFileSync(imagePath);
  const imageBase64 = imageBuffer.toString('base64');

  console.log(`Image size: ${(imageBuffer.length / 1024).toFixed(2)} KB`);
  console.log(`Base64 length: ${imageBase64.length} chars\n`);

  // Test different formats
  const testFormats = [
    {
      name: 'Format 1: Plain base64 string',
      body: {
        model: 'grok-imagine-video',
        prompt: 'A realistic 5-second video of a person smiling',
        image: imageBase64,
        duration: 5
      }
    },
    {
      name: 'Format 2: Data URL',
      body: {
        model: 'grok-imagine-video',
        prompt: 'A realistic 5-second video of a person smiling',
        image: `data:image/png;base64,${imageBase64}`,
        duration: 5
      }
    },
    {
      name: 'Format 3: Image in array',
      body: {
        model: 'grok-imagine-video',
        prompt: 'A realistic 5-second video of a person smiling',
        images: [imageBase64],
        duration: 5
      }
    },
    {
      name: 'Format 4: Reference image field',
      body: {
        model: 'grok-imagine-video',
        prompt: 'A realistic 5-second video of a person smiling',
        reference_image: imageBase64,
        duration: 5
      }
    },
    {
      name: 'Format 5: Just prompt (no image)',
      body: {
        model: 'grok-imagine-video',
        prompt: 'A realistic 5-second video of a person sitting at a desk, smiling',
        duration: 5
      }
    }
  ];

  for (const format of testFormats) {
    console.log(`\n📋 Testing: ${format.name}`);
    console.log(`   Body keys: ${Object.keys(format.body).join(', ')}`);

    try {
      const response = await fetch(`${API_ENDPOINT}/videos/generations`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${API_KEY}`
        },
        body: JSON.stringify(format.body)
      });

      console.log(`   Status: ${response.status} ${response.statusText}`);

      const result = await response.json();
      console.log(`   Response: ${JSON.stringify(result, null, 2)}`);

      if (response.ok || result.request_id) {
        console.log(`   ✅ This format works!`);
        return result;
      }

    } catch (error) {
      console.log(`   ❌ Error: ${error.message}`);
    }
  }

  console.log('\n❌ None of the formats worked');
  console.log('\nℹ️  The API might:');
  console.log('   1. Not support image-to-video generation');
  console.log('   2. Require a different endpoint');
  console.log('   3. Use a different image upload method (URL, multipart, etc.)');
}

testVideoGeneration();
