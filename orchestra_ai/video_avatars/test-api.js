#!/usr/bin/env node

/**
 * Test XAI API Connection
 */

require('dotenv').config();
const fetch = require('node-fetch');

const API_KEY = process.env.XAI_API_KEY;
const API_ENDPOINT = process.env.XAI_API_ENDPOINT || 'https://api.x.ai/v1';

async function testAPI() {
  console.log('🧪 Testing XAI API Connection...\n');
  console.log(`API Endpoint: ${API_ENDPOINT}`);
  console.log(`API Key: ${API_KEY.substring(0, 10)}...\n`);

  try {
    // Test 1: Check models endpoint
    console.log('📋 Test 1: Fetching available models...');
    const modelsResponse = await fetch(`${API_ENDPOINT}/models`, {
      headers: {
        'Authorization': `Bearer ${API_KEY}`
      }
    });

    if (!modelsResponse.ok) {
      console.log(`❌ Models endpoint failed: ${modelsResponse.status} ${modelsResponse.statusText}`);
      const errorText = await modelsResponse.text();
      console.log(`   Response: ${errorText}\n`);
    } else {
      const models = await modelsResponse.json();
      console.log('✅ Models endpoint works!');
      console.log(`   Available models: ${JSON.stringify(models, null, 2)}\n`);
    }

    // Test 2: Try image generation endpoint
    console.log('🎨 Test 2: Testing image generation capabilities...');
    const imageTestResponse = await fetch(`${API_ENDPOINT}/images/generations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`
      },
      body: JSON.stringify({
        model: 'grok-2-vision-1212',
        prompt: 'A simple test image of a red circle',
        n: 1,
        size: '1024x1024'
      })
    });

    if (!imageTestResponse.ok) {
      console.log(`ℹ️  Image generation endpoint: ${imageTestResponse.status} ${imageTestResponse.statusText}`);
      const errorText = await imageTestResponse.text();
      console.log(`   Response: ${errorText}\n`);
    } else {
      const imageResult = await imageTestResponse.json();
      console.log('✅ Image generation works!');
      console.log(`   Result: ${JSON.stringify(imageResult, null, 2)}\n`);
    }

    // Test 3: Check for video generation endpoint
    console.log('🎬 Test 3: Testing video generation endpoint...');

    // Try different possible endpoints
    const videoEndpoints = [
      `${API_ENDPOINT}/videos/generations`,
      `${API_ENDPOINT}/video/generate`,
      `${API_ENDPOINT}/generate-video`,
      `${API_ENDPOINT}/images/generate-video`
    ];

    for (const endpoint of videoEndpoints) {
      console.log(`   Trying: ${endpoint}`);

      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${API_KEY}`
          },
          body: JSON.stringify({
            model: 'grok-imagine-video',
            prompt: 'A simple test video',
            duration: 5
          })
        });

        console.log(`      Status: ${response.status}`);

        if (response.ok || response.status === 400 || response.status === 422) {
          // 400/422 means endpoint exists but our request format is wrong
          const result = await response.json();
          console.log(`      ✅ Endpoint exists!`);
          console.log(`      Response: ${JSON.stringify(result, null, 2)}`);
          break;
        }
      } catch (error) {
        console.log(`      ❌ Error: ${error.message}`);
      }
    }

    console.log('\n📊 API Test Complete!');
    console.log('\nℹ️  Note: If video generation endpoints returned 404, the API might not');
    console.log('   support video generation yet, or it uses a different endpoint format.');
    console.log('   Check the XAI API documentation for the correct endpoint.\n');

  } catch (error) {
    console.error('❌ Test failed:', error.message);
    console.error(error);
  }
}

testAPI();
