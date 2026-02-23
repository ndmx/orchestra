#!/usr/bin/env node

/**
 * Video Generator for AI Agents
 * Generates emotion-based video clips for all agents using Grok's image-to-video API
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const https = require('https');
const fetch = require('node-fetch');

// Configuration
const CONFIG = {
  XAI_API_KEY: process.env.XAI_API_KEY || '',
  XAI_API_ENDPOINT: process.env.XAI_API_ENDPOINT || 'https://api.x.ai/v1',
  XAI_MODEL: process.env.XAI_MODEL || 'grok-imagine-video',
  AGENTS: ['alex', 'elena', 'leo', 'pat', 'rico'],
  PROMPTS_FILE: path.join(__dirname, 'video-prompts.json'),
  OUTPUT_DIR: __dirname,
  BATCH_SIZE: 1, // Generate 1 video at a time to avoid rate limits
  DELAY_BETWEEN_BATCHES: 10000 // 10 seconds
};

// Load prompts
let PROMPTS;
try {
  PROMPTS = JSON.parse(fs.readFileSync(CONFIG.PROMPTS_FILE, 'utf8'));
} catch (err) {
  console.error('❌ Error loading prompts file:', err.message);
  process.exit(1);
}

// Color output helpers
const colors = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  red: '\x1b[31m',
  cyan: '\x1b[36m'
};

function log(message, color = colors.reset) {
  console.log(`${color}${message}${colors.reset}`);
}

// Ensure agent directories exist
function createAgentDirectories() {
  log('\n📁 Creating agent directories...', colors.cyan);
  CONFIG.AGENTS.forEach(agent => {
    const dir = path.join(CONFIG.OUTPUT_DIR, agent);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
      log(`  ✓ Created ${agent}/`, colors.green);
    } else {
      log(`  • ${agent}/ already exists`, colors.yellow);
    }
  });
}

// Get reference image for agent
function getReferenceImage(agent) {
  const imageName = PROMPTS.metadata.reference_images[agent];
  const imagePath = path.join(CONFIG.OUTPUT_DIR, imageName);

  if (!fs.existsSync(imagePath)) {
    log(`  ❌ Reference image not found: ${imageName}`, colors.red);
    return null;
  }

  return imagePath;
}

// Read image as base64
function imageToBase64(imagePath) {
  try {
    const imageBuffer = fs.readFileSync(imagePath);
    return imageBuffer.toString('base64');
  } catch (err) {
    log(`  ❌ Error reading image: ${err.message}`, colors.red);
    return null;
  }
}

// Generate video via XAI Grok API
async function generateVideo(agent, clip, referenceImageBase64) {
  const prompt = clip.prompt_template;

  log(`\n  🎬 Generating ${clip.filename} for ${agent}...`, colors.blue);
  log(`     Duration: ${clip.duration} | Type: ${clip.type}`, colors.reset);

  try {
    // Prepare API request
    // XAI API has a max duration of 10 seconds (current limit)
    const duration = Math.min(parseInt(clip.duration) || 5, 10);

    const requestBody = {
      model: CONFIG.XAI_MODEL,
      prompt: prompt,
      images: [referenceImageBase64], // API expects array
      duration: duration
    };

    if (duration < parseInt(clip.duration)) {
      log(`     Note: Capping duration from ${clip.duration} to ${duration}s (API limit)`, colors.yellow);
    }

    log(`     Calling XAI API...`, colors.cyan);

    const response = await fetch(`${CONFIG.XAI_API_ENDPOINT}/videos/generations`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${CONFIG.XAI_API_KEY}`
      },
      body: JSON.stringify(requestBody)
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`API Error ${response.status}: ${errorText}`);
    }

    const result = await response.json();

    // Check if we have a request_id (async processing)
    if (result.request_id) {
      log(`     Video processing (Request ID: ${result.request_id})...`, colors.yellow);
      const videoUrl = await pollForCompletion(result.request_id);

      // Download the video
      const outputPath = path.join(CONFIG.OUTPUT_DIR, agent, clip.filename);
      await downloadVideo(videoUrl, outputPath);

      log(`  ✓ Generated and saved ${clip.filename}`, colors.green);

      return {
        success: true,
        filename: clip.filename,
        videoUrl: videoUrl,
        localPath: outputPath,
        requestId: result.request_id
      };
    } else if (result.video && result.video.url) {
      // Direct completion (video ready immediately)
      const videoUrl = result.video.url;
      const outputPath = path.join(CONFIG.OUTPUT_DIR, agent, clip.filename);
      await downloadVideo(videoUrl, outputPath);

      log(`  ✓ Generated and saved ${clip.filename}`, colors.green);

      return {
        success: true,
        filename: clip.filename,
        videoUrl: videoUrl,
        localPath: outputPath
      };
    } else {
      throw new Error(`Unexpected API response format: ${JSON.stringify(result)}`);
    }

  } catch (error) {
    log(`  ❌ Error generating ${clip.filename}: ${error.message}`, colors.red);
    return {
      success: false,
      filename: clip.filename,
      error: error.message
    };
  }
}

// Poll for video completion
async function pollForCompletion(requestId, maxAttempts = 40) {
  for (let i = 0; i < maxAttempts; i++) {
    try {
      const response = await fetch(`${CONFIG.XAI_API_ENDPOINT}/videos/${requestId}`, {
        headers: {
          'Authorization': `Bearer ${CONFIG.XAI_API_KEY}`
        }
      });

      const result = await response.json();

      // Check if video is ready (status 200 with video.url)
      if (result.video && result.video.url) {
        return result.video.url;
      } else if (result.status === 'failed' || result.error) {
        throw new Error(result.error || 'Video generation failed');
      } else if (result.status !== 'pending') {
        // Unexpected response
        console.log('Unexpected response:', JSON.stringify(result));
      }

      // Wait 5 seconds before next poll
      await new Promise(resolve => setTimeout(resolve, 5000));
      log(`     Still processing... (${i + 1}/${maxAttempts})`, colors.yellow);

    } catch (error) {
      if (i === maxAttempts - 1) throw error;
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }

  throw new Error('Video generation timed out');
}

// Download video from URL
async function downloadVideo(url, outputPath) {
  log(`  💾 Downloading to ${outputPath}...`, colors.cyan);

  try {
    const response = await fetch(url);

    if (!response.ok) {
      throw new Error(`Download failed: ${response.status} ${response.statusText}`);
    }

    const buffer = await response.buffer();

    // Ensure directory exists
    const dir = path.dirname(outputPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    // Write video file
    fs.writeFileSync(outputPath, buffer);

    const sizeInMB = (buffer.length / (1024 * 1024)).toFixed(2);
    log(`  ✓ Downloaded (${sizeInMB} MB)`, colors.green);

    return true;
  } catch (error) {
    log(`  ❌ Download error: ${error.message}`, colors.red);
    throw error;
  }
}

// Generate videos for a specific agent
async function generateAgentVideos(agent, videoSet = 'all') {
  log(`\n${'='.repeat(60)}`, colors.bright);
  log(`🤖 Generating videos for ${agent.toUpperCase()}`, colors.bright);
  log('='.repeat(60), colors.bright);

  const referenceImagePath = getReferenceImage(agent);
  if (!referenceImagePath) {
    log(`  ❌ Skipping ${agent} - no reference image`, colors.red);
    return { success: false, agent, reason: 'No reference image' };
  }

  const referenceImageBase64 = imageToBase64(referenceImagePath);
  if (!referenceImageBase64) {
    log(`  ❌ Skipping ${agent} - could not read image`, colors.red);
    return { success: false, agent, reason: 'Could not read image' };
  }

  // Determine which videos to generate
  let clipsToGenerate = [];

  if (videoSet === 'existing' || videoSet === 'all') {
    clipsToGenerate.push(...PROMPTS.existing_videos.clips);
  }

  if (videoSet === 'new' || videoSet === 'all') {
    clipsToGenerate.push(...PROMPTS.new_videos.clips);
  }

  log(`\n📋 Total clips to generate: ${clipsToGenerate.length}`, colors.cyan);

  const results = [];

  // Process in batches
  for (let i = 0; i < clipsToGenerate.length; i += CONFIG.BATCH_SIZE) {
    const batch = clipsToGenerate.slice(i, i + CONFIG.BATCH_SIZE);
    const batchNum = Math.floor(i / CONFIG.BATCH_SIZE) + 1;
    const totalBatches = Math.ceil(clipsToGenerate.length / CONFIG.BATCH_SIZE);

    log(`\n📦 Batch ${batchNum}/${totalBatches}`, colors.yellow);

    // Generate videos in parallel within batch
    const batchPromises = batch.map(clip =>
      generateVideo(agent, clip, referenceImageBase64)
    );

    const batchResults = await Promise.all(batchPromises);
    results.push(...batchResults);

    // Delay between batches
    if (i + CONFIG.BATCH_SIZE < clipsToGenerate.length) {
      log(`  ⏳ Waiting ${CONFIG.DELAY_BETWEEN_BATCHES / 1000}s before next batch...`, colors.yellow);
      await new Promise(resolve => setTimeout(resolve, CONFIG.DELAY_BETWEEN_BATCHES));
    }
  }

  const successful = results.filter(r => r.success).length;
  const failed = results.filter(r => !r.success).length;

  log(`\n✅ ${agent} complete: ${successful} successful, ${failed} failed`, colors.green);

  return { success: true, agent, results, successful, failed };
}

// Generate summary report
function generateReport(allResults) {
  log('\n\n' + '='.repeat(60), colors.bright);
  log('📊 GENERATION SUMMARY', colors.bright);
  log('='.repeat(60), colors.bright);

  allResults.forEach(result => {
    if (result.success) {
      log(`\n${result.agent.toUpperCase()}: ✅`, colors.green);
      log(`  Successful: ${result.successful}`, colors.green);
      log(`  Failed: ${result.failed}`, result.failed > 0 ? colors.red : colors.reset);
    } else {
      log(`\n${result.agent.toUpperCase()}: ❌ ${result.reason}`, colors.red);
    }
  });

  const totalSuccessful = allResults.reduce((sum, r) => sum + (r.successful || 0), 0);
  const totalFailed = allResults.reduce((sum, r) => sum + (r.failed || 0), 0);

  log('\n' + '='.repeat(60), colors.bright);
  log(`TOTAL: ${totalSuccessful} successful, ${totalFailed} failed`, colors.bright);
  log('='.repeat(60) + '\n', colors.bright);
}

// Export prompts to markdown for manual generation
function exportPromptsToMarkdown() {
  const outputFile = path.join(CONFIG.OUTPUT_DIR, 'GENERATION_PROMPTS.md');

  let markdown = '# Video Generation Prompts\n\n';
  markdown += 'Use these prompts with Grok Imagine Video (https://x.ai/grok)\n\n';
  markdown += '## Instructions\n\n';
  markdown += '1. Upload the reference image for the agent\n';
  markdown += '2. Copy the prompt below\n';
  markdown += '3. Generate the video\n';
  markdown += '4. Download and save to the agent\'s folder with the specified filename\n\n';
  markdown += '---\n\n';

  CONFIG.AGENTS.forEach(agent => {
    markdown += `## ${agent.toUpperCase()}\n\n`;
    markdown += `**Reference Image:** ${PROMPTS.metadata.reference_images[agent]}\n\n`;

    markdown += '### Existing Videos (11 clips)\n\n';
    PROMPTS.existing_videos.clips.forEach((clip, index) => {
      markdown += `#### ${index + 1}. ${clip.filename}\n`;
      markdown += `- **Duration:** ${clip.duration}\n`;
      markdown += `- **Type:** ${clip.type}\n\n`;
      markdown += '**Prompt:**\n```\n';
      markdown += clip.prompt_template;
      markdown += '\n```\n\n';
    });

    markdown += '### New Videos (19 clips)\n\n';
    PROMPTS.new_videos.clips.forEach((clip, index) => {
      markdown += `#### ${index + 1}. ${clip.filename}\n`;
      markdown += `- **Duration:** ${clip.duration}\n`;
      markdown += `- **Type:** ${clip.type}\n`;
      markdown += `- **Category:** ${clip.category}\n\n`;
      markdown += '**Prompt:**\n```\n';
      markdown += clip.prompt_template;
      markdown += '\n```\n\n';
    });

    markdown += '---\n\n';
  });

  fs.writeFileSync(outputFile, markdown);
  log(`\n📄 Exported prompts to ${outputFile}`, colors.green);
}

// Main function
async function main() {
  const args = process.argv.slice(2);

  log('\n' + '='.repeat(60), colors.bright);
  log('🎬 AI AGENT VIDEO GENERATOR', colors.bright);
  log('='.repeat(60) + '\n', colors.bright);

  // Check for API key
  if (!CONFIG.XAI_API_KEY) {
    log('⚠️  No XAI_API_KEY found in .env file', colors.yellow);
    log('   Add it to .env: XAI_API_KEY="your-key-here"', colors.cyan);
    log('   For now, generating prompts file for manual generation...\n', colors.yellow);
  } else {
    log(`✅ API Key loaded: ${CONFIG.XAI_API_KEY.substring(0, 10)}...`, colors.green);
    log(`📡 API Endpoint: ${CONFIG.XAI_API_ENDPOINT}`, colors.cyan);
    log(`🤖 Model: ${CONFIG.XAI_MODEL}\n`, colors.cyan);
  }

  // Parse command line arguments
  const command = args[0] || 'help';
  const agent = args[1];
  const videoSet = args[2] || 'all'; // 'existing', 'new', or 'all'

  if (command === 'help' || command === '--help' || command === '-h') {
    log('Usage:', colors.cyan);
    log('  node generate-videos.js setup                    - Create agent directories', colors.reset);
    log('  node generate-videos.js export                   - Export prompts to markdown', colors.reset);
    log('  node generate-videos.js generate <agent> [set]   - Generate videos for agent', colors.reset);
    log('  node generate-videos.js generate-all [set]       - Generate for all agents', colors.reset);
    log('\nVideo sets:', colors.cyan);
    log('  existing  - Generate only the 11 existing videos', colors.reset);
    log('  new       - Generate only the 19 new videos', colors.reset);
    log('  all       - Generate all 30 videos (default)\n', colors.reset);
    log('Examples:', colors.cyan);
    log('  node generate-videos.js generate alex new', colors.reset);
    log('  node generate-videos.js generate-all existing', colors.reset);
    return;
  }

  if (command === 'setup') {
    createAgentDirectories();
    log('\n✅ Setup complete!\n', colors.green);
    return;
  }

  if (command === 'export') {
    exportPromptsToMarkdown();
    log('\n✅ Export complete!\n', colors.green);
    return;
  }

  if (command === 'generate') {
    if (!agent || !CONFIG.AGENTS.includes(agent)) {
      log(`❌ Invalid agent. Choose from: ${CONFIG.AGENTS.join(', ')}`, colors.red);
      return;
    }

    createAgentDirectories();
    const result = await generateAgentVideos(agent, videoSet);
    generateReport([result]);
    return;
  }

  if (command === 'generate-all') {
    createAgentDirectories();

    const allResults = [];
    for (const agent of CONFIG.AGENTS) {
      const result = await generateAgentVideos(agent, videoSet);
      allResults.push(result);

      // Delay between agents
      if (agent !== CONFIG.AGENTS[CONFIG.AGENTS.length - 1]) {
        log(`\n⏳ Waiting before starting next agent...\n`, colors.yellow);
        await new Promise(resolve => setTimeout(resolve, 3000));
      }
    }

    generateReport(allResults);
    return;
  }

  log(`❌ Unknown command: ${command}`, colors.red);
  log('   Run with --help to see available commands\n', colors.cyan);
}

// Run if called directly
if (require.main === module) {
  main().catch(err => {
    log(`\n❌ Fatal error: ${err.message}`, colors.red);
    console.error(err);
    process.exit(1);
  });
}

module.exports = { generateVideo, generateAgentVideos };
