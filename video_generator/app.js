// Video files mapping
const videoFiles = {
  neutral: 'alex/neutral.mp4',
  smiling: 'alex/smiling.mp4',
  laughing: 'alex/laughing.mp4',
  sad: 'alex/sad.mp4',
  surprised: 'alex/surprised.mp4',
  confused: 'alex/confused.mp4',
  excited: 'alex/excited.mp4',
  frustrated: 'alex/frustrated.mp4',
  nodding: 'alex/nodding.mp4',
  shaking_head: 'alex/shaking_head.mp4',
  unsure: 'alex/unsure.mp4'
};

// Emotion keywords mapping for AI response analysis
const emotionKeywords = {
  laughing: ['haha', 'lol', 'funny', 'hilarious', 'joke', 'laugh'],
  excited: ['amazing', 'awesome', 'great', 'fantastic', 'wonderful', 'excited', 'love it'],
  sad: ['sorry', 'unfortunately', 'sad', 'disappointing', 'regret'],
  surprised: ['wow', 'really', 'surprising', 'incredible', 'unbelievable'],
  confused: ['hmm', 'unclear', 'confusing', 'not sure', "don't understand"],
  frustrated: ['difficult', 'challenging', 'problem', 'issue', 'complicated'],
  nodding: ['yes', 'correct', 'exactly', 'right', 'agree', 'absolutely'],
  shaking_head: ['no', 'incorrect', 'wrong', "don't", "can't", 'unable'],
  unsure: ['maybe', 'perhaps', 'might', 'possibly', 'uncertain'],
  smiling: ['help', 'happy to', 'pleasure', 'glad', 'welcome']
};

// Video controller
class VideoController {
  constructor() {
    this.video1 = document.getElementById('video1');
    this.video2 = document.getElementById('video2');
    this.currentVideo = this.video1;
    this.backgroundVideo = this.video2;
    this.isInitialized = false;
  }

  async init() {
    if (this.isInitialized) return;

    try {
      this.currentVideo.src = videoFiles.neutral;
      this.currentVideo.loop = true;
      await this.currentVideo.play();
      this.currentVideo.style.opacity = 1;
      this.isInitialized = true;
      console.log('Video controller initialized');
    } catch (error) {
      console.error('Failed to initialize video:', error);
    }
  }

  switchVideo(emotion = 'neutral', shouldLoop = false) {
    const src = videoFiles[emotion] || videoFiles.neutral;

    this.backgroundVideo.src = src;
    this.backgroundVideo.loop = shouldLoop;
    this.backgroundVideo.currentTime = 0;
    this.backgroundVideo.play().catch(err => console.error('Play error:', err));

    this.backgroundVideo.style.opacity = 1;
    this.currentVideo.style.opacity = 0;

    [this.currentVideo, this.backgroundVideo] = [this.backgroundVideo, this.currentVideo];
  }

  async playEmotion(emotion, duration = 0) {
    this.switchVideo(emotion, false);

    return new Promise((resolve) => {
      const onEnded = () => {
        this.currentVideo.pause();
        resolve();
      };

      this.currentVideo.onended = onEnded;

      if (duration > 0) {
        setTimeout(() => {
          this.currentVideo.onended = null;
          resolve();
        }, duration);
      }
    });
  }

  returnToNeutral() {
    this.switchVideo('neutral', true);
    this.currentVideo.onended = null;
  }
}

// AI Chat Manager
class ChatManager {
  constructor() {
    this.apiKey = localStorage.getItem('ai_api_key') || '';
    this.model = localStorage.getItem('ai_model') || 'grok-4-fast';
    this.apiEndpoint = 'https://api.x.ai/v1/chat/completions'; // Grok API endpoint
    this.messages = [];
    this.systemPrompt = `You are Alex, a friendly and helpful AI assistant. You should respond naturally and conversationally.

IMPORTANT: Your responses should include emotion cues. You can use MULTIPLE emotions in a single response to match different parts of your message.

Format:
[Text expressing first emotion] [EMOTION: emotion_name]
[Text expressing second emotion] [EMOTION: emotion_name]

Available emotions: neutral, smiling, laughing, sad, surprised, confused, excited, frustrated, nodding, shaking_head, unsure

Examples:
- "Oh no, that's terrible! [EMOTION: sad] But don't worry, we can fix this! [EMOTION: excited]"
- "Hmm, I'm not sure about that. [EMOTION: confused] Let me think... [EMOTION: unsure] Yes, I've got it! [EMOTION: excited]"
- "That's absolutely hilarious! [EMOTION: laughing] You're so funny! [EMOTION: smiling]"

Use multiple emotions when your response has different emotional beats or shifts in tone.`;
  }

  detectEmotions(text) {
    // Extract all emotion tags with their positions
    const emotionPattern = /\[EMOTION:\s*(\w+)\]/gi;
    const emotions = [];
    let match;

    while ((match = emotionPattern.exec(text)) !== null) {
      const emotion = match[1].toLowerCase();
      if (videoFiles[emotion]) {
        emotions.push({
          emotion: emotion,
          position: match.index,
          tag: match[0]
        });
      }
    }

    // If no explicit tags, try keyword detection for a single emotion
    if (emotions.length === 0) {
      const lowerText = text.toLowerCase();
      for (const [emotion, keywords] of Object.entries(emotionKeywords)) {
        for (const keyword of keywords) {
          if (lowerText.includes(keyword)) {
            emotions.push({ emotion: emotion, position: 0, tag: '' });
            return emotions;
          }
        }
      }
      // Default friendly emotion
      emotions.push({ emotion: 'smiling', position: 0, tag: '' });
    }

    return emotions;
  }

  detectEmotion(text) {
    // Legacy support - returns first emotion
    const emotions = this.detectEmotions(text);
    return emotions.length > 0 ? emotions[0].emotion : 'smiling';
  }

  splitByEmotions(text) {
    // Split response into segments with their emotions
    const emotionPattern = /\[EMOTION:\s*(\w+)\]/gi;
    const segments = [];
    let lastIndex = 0;
    let match;
    let defaultEmotion = 'smiling';

    while ((match = emotionPattern.exec(text)) !== null) {
      const textSegment = text.substring(lastIndex, match.index).trim();
      if (textSegment) {
        segments.push({
          text: textSegment,
          emotion: defaultEmotion
        });
      }
      defaultEmotion = match[1].toLowerCase();
      lastIndex = match.index + match[0].length;
    }

    // Add remaining text
    const remainingText = text.substring(lastIndex).trim();
    if (remainingText) {
      segments.push({
        text: remainingText,
        emotion: defaultEmotion
      });
    }

    return segments;
  }

  cleanResponse(text) {
    return text.replace(/\[EMOTION:\s*\w+\]/gi, '').trim();
  }

  async sendMessage(userMessage) {
    console.log('=== API Request Debug ===');
    console.log('API Key exists:', !!this.apiKey);
    console.log('API Key length:', this.apiKey?.length);
    console.log('Model:', this.model);
    console.log('Endpoint:', this.apiEndpoint);

    if (!this.apiKey) {
      throw new Error('API key not set. Please add your Grok API key in settings.');
    }

    this.messages.push({
      role: 'user',
      content: userMessage
    });

    try {
      const requestBody = {
        model: this.model,
        messages: [
          { role: 'system', content: this.systemPrompt },
          ...this.messages
        ],
        temperature: 0.7,
        stream: false
      };

      console.log('Request body:', JSON.stringify(requestBody, null, 2));

      const response = await fetch(this.apiEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`
        },
        body: JSON.stringify(requestBody)
      });

      console.log('API Response status:', response.status);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('API Error Response:', errorText);
        try {
          const errorJson = JSON.parse(errorText);
          throw new Error(errorJson.error?.message || errorJson.error || 'API request failed');
        } catch (parseError) {
          throw new Error(`API request failed: ${response.status} - ${errorText}`);
        }
      }

      const data = await response.json();
      console.log('API Success:', data);
      const assistantMessage = data.choices[0].message.content;

      this.messages.push({
        role: 'assistant',
        content: assistantMessage
      });

      const emotions = this.detectEmotions(assistantMessage);
      const segments = this.splitByEmotions(assistantMessage);
      const cleanText = this.cleanResponse(assistantMessage);

      return {
        text: cleanText,
        emotion: emotions[0].emotion, // Primary emotion for backwards compatibility
        emotions: emotions,
        segments: segments,
        raw: assistantMessage
      };
    } catch (error) {
      console.error('API Error Details:', error);
      console.error('Error type:', error.constructor.name);
      console.error('Error message:', error.message);
      throw error;
    }
  }

  updateSettings(apiKey, model) {
    this.apiKey = apiKey;
    this.model = model;
    localStorage.setItem('ai_api_key', apiKey);
    localStorage.setItem('ai_model', model);
  }
}

// TTS Manager
class TTSManager {
  constructor() {
    this.synth = window.speechSynthesis;
    this.selectedVoice = null;
    this.autoSpeak = localStorage.getItem('auto_speak') !== 'false';
    this.loadVoices();
  }

  loadVoices() {
    const loadVoicesWhenReady = () => {
      const voices = this.synth.getVoices();
      if (voices.length > 0) {
        this.populateVoiceList(voices);

        // Try to select a good default voice
        const savedVoice = localStorage.getItem('selected_voice');
        if (savedVoice) {
          this.selectedVoice = voices.find(v => v.name === savedVoice);
        } else {
          // Prefer English voices
          this.selectedVoice = voices.find(v => v.lang.startsWith('en')) || voices[0];
        }
      }
    };

    loadVoicesWhenReady();
    this.synth.onvoiceschanged = loadVoicesWhenReady;
  }

  populateVoiceList(voices) {
    const voiceSelect = document.getElementById('voiceSelect');
    voiceSelect.innerHTML = '<option value="">Browser Default</option>';

    voices.forEach(voice => {
      const option = document.createElement('option');
      option.value = voice.name;
      option.textContent = `${voice.name} (${voice.lang})`;
      voiceSelect.appendChild(option);
    });

    const savedVoice = localStorage.getItem('selected_voice');
    if (savedVoice) {
      voiceSelect.value = savedVoice;
    }
  }

  speak(text) {
    return new Promise((resolve) => {
      if (!this.autoSpeak) {
        resolve();
        return;
      }

      this.synth.cancel(); // Stop any current speech

      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-US';

      if (this.selectedVoice) {
        utterance.voice = this.selectedVoice;
      }

      utterance.onend = resolve;
      utterance.onerror = (err) => {
        console.error('TTS error:', err);
        resolve();
      };

      this.synth.speak(utterance);
    });
  }

  async speakSegments(segments, onSegmentStart) {
    if (!this.autoSpeak) {
      return;
    }

    for (let i = 0; i < segments.length; i++) {
      const segment = segments[i];

      // Notify about emotion change
      if (onSegmentStart) {
        onSegmentStart(segment.emotion, i);
      }

      // Speak this segment
      await this.speak(segment.text);
    }
  }

  stop() {
    this.synth.cancel();
  }

  setVoice(voiceName) {
    const voices = this.synth.getVoices();
    this.selectedVoice = voices.find(v => v.name === voiceName);
    localStorage.setItem('selected_voice', voiceName);
  }

  setAutoSpeak(enabled) {
    this.autoSpeak = enabled;
    localStorage.setItem('auto_speak', enabled.toString());
  }
}

// UI Manager
class UIManager {
  constructor(videoController, chatManager, ttsManager) {
    this.videoController = videoController;
    this.chatManager = chatManager;
    this.ttsManager = ttsManager;
    this.isProcessing = false;

    this.elements = {
      chatMessages: document.getElementById('chatMessages'),
      userInput: document.getElementById('userInput'),
      sendBtn: document.getElementById('sendBtn'),
      status: document.getElementById('status'),
      statusText: document.getElementById('statusText'),
      settingsBtn: document.getElementById('settingsBtn'),
      settingsModal: document.getElementById('settingsModal'),
      closeSettings: document.getElementById('closeSettings'),
      saveSettings: document.getElementById('saveSettings'),
      apiKey: document.getElementById('apiKey'),
      modelSelect: document.getElementById('modelSelect'),
      voiceSelect: document.getElementById('voiceSelect'),
      autoSpeak: document.getElementById('autoSpeak')
    };

    this.initEventListeners();
    this.loadSettings();
  }

  initEventListeners() {
    this.elements.sendBtn.addEventListener('click', () => this.handleSend());

    this.elements.userInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this.handleSend();
      }
    });

    this.elements.settingsBtn.addEventListener('click', () => this.openSettings());
    this.elements.closeSettings.addEventListener('click', () => this.closeSettings());
    this.elements.saveSettings.addEventListener('click', () => this.saveSettings());

    this.elements.settingsModal.addEventListener('click', (e) => {
      if (e.target === this.elements.settingsModal) {
        this.closeSettings();
      }
    });

    this.elements.voiceSelect.addEventListener('change', (e) => {
      this.ttsManager.setVoice(e.target.value);
    });

    this.elements.autoSpeak.addEventListener('change', (e) => {
      this.ttsManager.setAutoSpeak(e.target.checked);
    });
  }

  loadSettings() {
    // Auto-load Grok API key if not set
    const defaultGrokKey = 'xai-9P7nmmIDmIuJuV2y1UHovNffFxW0r2J9DPxVSArh4bFXse5PQA3yBa6ZimFdEvGJrWKrOdSOO4BXgUw3';

    // Force clear old grok-beta model
    if (localStorage.getItem('ai_model') === 'grok-beta' || localStorage.getItem('ai_model') === 'grok-4-1-fast-non-reasoning') {
      localStorage.setItem('ai_model', 'grok-4-fast');
    }

    const apiKey = localStorage.getItem('ai_api_key') || defaultGrokKey;
    const model = localStorage.getItem('ai_model') || 'grok-4-fast';
    const autoSpeak = localStorage.getItem('auto_speak') !== 'false';

    // Auto-save the default key if not set
    if (!localStorage.getItem('ai_api_key')) {
      localStorage.setItem('ai_api_key', defaultGrokKey);
      localStorage.setItem('ai_model', 'grok-4-fast');
      this.chatManager.updateSettings(defaultGrokKey, 'grok-4-fast');
    }

    this.elements.apiKey.value = apiKey;
    this.elements.modelSelect.value = model;
    this.elements.autoSpeak.checked = autoSpeak;
  }

  openSettings() {
    this.elements.settingsModal.classList.add('active');
  }

  closeSettings() {
    this.elements.settingsModal.classList.remove('active');
  }

  saveSettings() {
    const apiKey = this.elements.apiKey.value.trim();
    const model = this.elements.modelSelect.value;

    if (!apiKey) {
      alert('Please enter an API key');
      return;
    }

    this.chatManager.updateSettings(apiKey, model);
    this.closeSettings();
    this.addMessage('Settings saved successfully!', 'assistant');
  }

  setStatus(text, type = 'idle') {
    this.elements.statusText.textContent = text;
    this.elements.status.className = `status ${type}`;
  }

  addMessage(text, role, emotion = null) {
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${role}`;

    const contentDiv = document.createElement('div');
    contentDiv.className = 'message-content';

    const textP = document.createElement('p');
    textP.textContent = text;
    contentDiv.appendChild(textP);

    if (emotion && role === 'assistant') {
      const emotionTag = document.createElement('span');
      emotionTag.className = 'emotion-tag';
      emotionTag.textContent = `😊 ${emotion}`;
      contentDiv.appendChild(emotionTag);
    }

    messageDiv.appendChild(contentDiv);
    this.elements.chatMessages.appendChild(messageDiv);
    this.elements.chatMessages.scrollTop = this.elements.chatMessages.scrollHeight;
  }

  async handleSend() {
    if (this.isProcessing) return;

    const message = this.elements.userInput.value.trim();
    if (!message) return;

    this.isProcessing = true;
    this.elements.sendBtn.disabled = true;
    this.elements.userInput.value = '';

    // Add user message
    this.addMessage(message, 'user');

    try {
      // Set thinking status
      this.setStatus('Thinking...', 'thinking');

      // Get AI response
      const response = await this.chatManager.sendMessage(message);

      console.log('Response emotions:', response.emotions);
      console.log('Response segments:', response.segments);

      // Set speaking status
      this.setStatus('Speaking...', 'speaking');

      // Add assistant message with all emotions
      const emotionsList = response.emotions.map(e => e.emotion).join(', ');
      this.addMessage(response.text, 'assistant', emotionsList);

      // Play segments with corresponding emotions
      if (response.segments && response.segments.length > 1) {
        // Multi-emotion response - play each segment with its emotion
        await this.ttsManager.speakSegments(response.segments, (emotion, index) => {
          console.log(`Playing emotion ${index + 1}/${response.segments.length}: ${emotion}`);
          this.videoController.switchVideo(emotion, false);
        });
      } else {
        // Single emotion - play once and speak all
        this.videoController.playEmotion(response.emotion);
        await this.ttsManager.speak(response.text);
      }

      // Return to neutral
      this.videoController.returnToNeutral();
      this.setStatus('Idle', 'idle');

    } catch (error) {
      console.error('Error:', error);
      this.addMessage(`Error: ${error.message}`, 'assistant');
      this.videoController.returnToNeutral();
      this.setStatus('Error', 'idle');
    } finally {
      this.isProcessing = false;
      this.elements.sendBtn.disabled = false;
      this.elements.userInput.focus();
    }
  }
}

// Initialize app
document.addEventListener('DOMContentLoaded', async () => {
  console.log('Initializing AI Avatar Chat...');

  const videoController = new VideoController();
  const chatManager = new ChatManager();
  const ttsManager = new TTSManager();
  const uiManager = new UIManager(videoController, chatManager, ttsManager);

  // Initialize video
  await videoController.init();

  console.log('App ready!');
});
