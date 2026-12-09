import { DirectionalLight, HemisphereLight } from 'three';
import { TalkingHead } from './vendor/talkinghead/talkinghead.mjs';
import { UtteranceGate } from './utterance-gate.js';
import { timedSpeech, phraseTimes, articulateSpeech } from './speech-timing.js';
import { PresenceController } from './presence.js';
import { parseDictionary, dictionaryPronunciation } from './pronunciation.js';

export class BrowserHuman extends EventTarget {
  characterId = 'nora-01';
  appearance = 'studio';
  name = 'Nora';
  capabilities = Object.freeze({ speech: true, expressions: true, handGestures: true, gaze: true, microphoneActivity: true, conversationalAI: false, preciseLipAlignment: false, wordAlignedSpeech: true, automaticPresence: true });
  gate = new UtteranceGate();
  constructor(element) { super(); this.element = element; }
  emit(state, caption) { this.dispatchEvent(new CustomEvent('state', { detail: { state, caption } })); }
  async prepare(progress) {
    const dictionary = await fetch('/assets/cmudict.dict');
    if (!dictionary.ok) throw new Error('Missing pronunciation dictionary. Run npm run prepare-assets.');
    this.dictionary = parseDictionary(await dictionary.text());
    this.head = new TalkingHead(this.element, {
      lipsyncModules: ['en'], lipsyncLang: 'en', cameraView: 'upper',
      modelPixelRatio: Math.min(devicePixelRatio, 2) / devicePixelRatio, modelFPS: 30, modelMovementFactor: .35,
      lightAmbientIntensity: 1.1, lightDirectIntensity: 1.4,
      lightDirectColor: 0xffeddb, lightDirectPhi: .6, lightDirectTheta: .3,
      avatarIdleEyeContact: .85, avatarIdleHeadMove: .12,
      avatarSpeakingEyeContact: .9, avatarSpeakingHeadMove: .18,
      ttsEndpoint: null,
    });
    await this.setAppearance('studio', progress);
  }
  async setAppearance(appearance, progress) {
    if (!['studio', 'original'].includes(appearance)) throw new Error('Unknown appearance');
    this.interrupt();
    this.presence?.stop();
    this.emit('Loading character', 'Preparing the character and lighting…');
    const studio = appearance === 'studio';
    await this.head.showAvatar({
      url: studio ? '/assets/avaturn.glb' : '/assets/person.glb',
      body: 'F', lipsyncLang: 'en', avatarMood: 'neutral',
      baseline: studio ? { headRotateX: -.05, eyeBlinkLeft: .15, eyeBlinkRight: .15 } : {},
    }, progress);
    this.appearance = appearance;
    this.name = studio ? 'Nora' : 'Mara';
    this.characterId = studio ? 'nora-01' : 'mara-01';
    this.head.renderer.toneMappingExposure = studio ? .95 : 1;
    this.head.setLighting({
      lightAmbientIntensity: studio ? .25 : 1.1,
      lightDirectIntensity: studio ? 2.6 : 1.4,
      lightDirectColor: 0xffeddb,
      lightDirectPhi: studio ? 1.15 : .6,
      lightDirectTheta: studio ? -.65 : .3,
      lightSpotIntensity: 0,
    });
    // showAvatar clears the previous scene, including this auxiliary light rig.
    if (studio) {
      const fill = new HemisphereLight(0xd9e5ff, 0x352d28, .65);
      const rim = new DirectionalLight(0xffe1bc, 2);
      rim.position.set(1.5, 2, -1.5);
      this.head.scene.add(fill, rim);
      const anisotropy = Math.min(8, this.head.renderer.capabilities.getMaxAnisotropy());
      this.head.armature.traverse(node => {
        const materials = Array.isArray(node.material) ? node.material : [node.material];
        for (const material of materials) {
          if (!material) continue;
          material.envMapIntensity = .35;
          for (const key of ['map', 'normalMap', 'roughnessMap']) {
            if (material[key]) material[key].anisotropy = anisotropy;
          }
        }
      });
    }
    this.view(this.head.viewName || 'upper');
    this.setupPresence();
    this.emit('Ready', studio ? 'Nora · detailed 3D study. Try a smile, then compare with the original.' : 'Mara · original character and lighting.');
  }
  setupPresence() {
    const animate = (suffix, dt, vs) => this.head.animQueue.push(this.head.animFactory({ name: `presence-${suffix}`, dt, vs }));
    this.presence = new PresenceController({
      clear: () => {
        this.head.animQueue = this.head.animQueue.filter(a => !a.template.name?.startsWith('presence-'));
        this.head.stopGesture(350);
      },
      settle: state => {
        this.head.setMood('neutral');
        // Idle mouth fidgets compete with lip-sync; keep breathing, blinking and eyes.
        this.head.animQueue = this.head.animQueue.filter(a => a.template.name !== 'mouth');
        this.head.setPoseFromTemplate(this.head.poseTemplates.straight, 1000);
        if (state === 'listening') animate('attention', [450, 1400, 600], { headRotateZ: [.035, .035, 0], browInnerUp: [.12, .12, 0], mouthSmileLeft: [.12, .12, 0], mouthSmileRight: [.12, .12, 0] });
      },
      contact: ms => this.head.makeEyeContact(ms),
      glance: () => animate('glance', [350, 650, 450], { eyeContact: [0, 0, 1], eyesRotateY: [.16, .16, 0], headRotateY: [.025, .025, 0] }),
      nod: () => animate('nod', [300, 280, 450], { headRotateX: [.055, -.018, 0], browInnerUp: [.1, .06, 0] }),
      emphasis: () => animate('emphasis', [200, 350, 450], { browInnerUp: [.14, .08, 0], headRotateX: [-.025, .018, 0] }),
      gesture: () => this.head.playGesture('handup', 1.1, false, 700),
    });
    this.presence.transition('idle');
  }
  interrupt() {
    this.gate.cancel();
    this.head.stopSpeaking(); this.head.stopGesture(350);
    this.presence?.transition('idle');
    this.emit('Ready', 'Stopped. Ready for your next turn.');
  }
  listen() { this.presence.transition('listening'); }
  heardSpeech() { this.presence.heardSpeech(); }
  mood(name) { this.head.setMood(name); this.head.makeEyeContact(2500); }
  gesture(name) { this.head.playGesture(name, 2.5, false, 500); }
  view(name) { this.head.setView(name, name === 'head' ? { cameraDistance: .8 } : null); }
  async speak(text, audition = false) {
    this.interrupt();
    const turn = this.gate.begin();
    await this.head.audioCtx.resume();
    try {
      if (audition) {
        this.presence.transition('listening');
        this.emit('Listening demo', 'Imagine you are speaking. This opening listening moment is scripted; the microphone is off.');
        this.presence.heardSpeech();
        await new Promise(resolve => setTimeout(resolve, 3500));
        if (!turn.current()) return;
      }
      this.presence.transition('thinking');
      this.emit('Preparing voice', 'Preparing local speech and synchronized word timing…');
      const response = await fetch('/api/speech', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }), signal: turn.signal });
      if (!response.ok) throw new Error(await response.text());
      const packet = await response.json();
      const bytes = Uint8Array.from(atob(packet.audio), c => c.charCodeAt(0));
      const audio = await this.head.audioCtx.decodeAudioData(bytes.buffer);
      if (!turn.current()) return;
      const timing = timedSpeech(packet.words, audio.getChannelData(0), audio.sampleRate);
      const mouth = articulateSpeech(timing, audio.getChannelData(0), audio.sampleRate,
        word => dictionaryPronunciation(word, this.dictionary) ?? this.head.lipsyncWordsToVisemes(this.head.lipsyncPreProcessText(word, 'en'), 'en'));
      const phrases = phraseTimes(timing.words, timing.wtimes);
      this.presence.transition('speaking');
      this.emit('Speaking', text);
      this.dispatchEvent(new CustomEvent('timing', { detail: { source: packet.timingSource, words: timing.words.length } }));
      this.head.speakAudio({ audio, ...timing, visemes: [], anim: mouth,
        markers: phrases.map((_, i) => () => { if (turn.current()) this.presence.phrase(i); }), mtimes: phrases,
      }, { lipsyncLang: 'en', isRaw: true });
      this.head.speakMarker(() => {
        if (turn.current()) {
          this.presence.transition('listening');
          this.emit('Ready', 'Your turn. She is attentive; enable Try listening to react to your microphone.');
        }
      });
    } catch (error) {
      if (turn.current() && error.name !== 'AbortError') {
        this.presence.transition('idle');
        this.emit('Voice unavailable', error.message);
        throw error;
      }
    }
  }
}
