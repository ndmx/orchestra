import { BrowserHuman } from './renderer.js';
const $ = selector => document.querySelector(selector);
const human = new BrowserHuman($('#avatar'));
let ready = false, micStream = null, micSource = null, micRequest = 0;
let recorder = null, recordTimer = null, frame = null, downloadUrl = null, recordingAudio = null;
const demoText = 'Hello, I’m {name}. This is our first little experiment. One face, one voice, and a little body language. I can smile, raise a hand, or pause when you interrupt me. What would you like to try next?';
human.addEventListener('timing', ({ detail }) => { $('#notice').textContent = `Voice-synchronized timing · ${detail.words} words · audio-driven jaw`; });
const notice = text => { $('#notice').textContent = text; };
human.addEventListener('state', ({ detail }) => {
  $('#state').textContent = detail.state;
  if (detail.caption) $('#caption').textContent = detail.caption;
  const speaking = ['Listening demo', 'Preparing voice', 'Speaking'].includes(detail.state);
  $('#stop').disabled = !speaking;
  $('#demo').disabled = !ready || speaking;
  $('#speak').disabled = !ready || speaking;
});
function stopMic() {
  micRequest++;
  human.head?.stopListening();
  if (human.presence?.state === 'listening') human.presence.transition('idle');
  micSource?.disconnect(); micSource = null;
  micStream?.getTracks().forEach(track => track.stop()); micStream = null;
  $('#mic').textContent = '○  Try listening';
  $('#mic').setAttribute('aria-pressed', 'false');
}
async function speak(text, audition = false) {
  stopMic();
  try { await human.speak(text, audition); }
  catch (error) { notice(error.message); }
}
$('#demo').onclick = () => speak(demoText.replace('{name}', human.name), true);
$('#stop').onclick = () => human.interrupt();
$('#speech-form').onsubmit = event => { event.preventDefault(); if ($('#line').value.trim()) speak($('#line').value.trim()); };
document.querySelectorAll('[data-mood]').forEach(button => { button.onclick = () => {
  human.mood(button.dataset.mood);
  document.querySelectorAll('[data-mood]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
}; });
document.querySelectorAll('[data-gesture]').forEach(button => { button.onclick = () => human.gesture(button.dataset.gesture); });
document.querySelectorAll('[data-view]').forEach(button => { button.onclick = () => {
  if (!ready) return;
  human.view(button.dataset.view);
  document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
}; });
document.querySelectorAll('[data-appearance]').forEach(button => {
  button.onclick = async () => {
    if (!ready || button.dataset.appearance === human.appearance) return;
    if (recorder && recorder.state !== 'inactive') {
      notice('Finish this recording before changing characters.');
      return;
    }
    ready = false;
    stopMic();
    document.querySelectorAll('button').forEach(b => b.disabled = true);
    try {
      await human.setAppearance(button.dataset.appearance);
      $('#character-name').textContent = `${human.name}.`;
      $('#demo').innerHTML = `▶ &nbsp; Meet ${human.name} <span>~25 sec</span>`;
      document.querySelectorAll('[data-appearance]').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
      document.querySelectorAll('[data-mood]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mood === 'neutral')));
      $('#asset-note').innerHTML = human.appearance === 'studio'
        ? 'Avaturn sample · noncommercial visual study. <a href="/credits.html">Details ↗</a>'
        : 'Original MPFB character · CC0. <a href="/credits.html">Details ↗</a>';
      notice('Local word timing · audio-driven jaw · automatic presence');
    } catch (error) {
      notice(`Could not change character: ${error.message}. Reload to recover.`);
    } finally {
      ready = true;
      document.querySelectorAll('button:not(#stop)').forEach(b => b.disabled = false);
      $('#stop').disabled = true;
    }
  };
});
$('#mic').onclick = async () => {
  if (micStream) { stopMic(); human.emit('Ready', 'Microphone off.'); return; }
  human.interrupt();
  const request = ++micRequest;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (request !== micRequest) { stream.getTracks().forEach(t => t.stop()); return; }
    micStream = stream;
    await human.head.audioCtx.resume();
    if (request !== micRequest) return;
    micSource = human.head.audioCtx.createMediaStreamSource(stream);
    const analyser = human.head.audioCtx.createAnalyser();
    micSource.connect(analyser);
    human.head.startListening(analyser, {}, state => {
      if (state === 'start' || state === 'active') human.heardSpeech();
    });
    human.listen();
    human.emit('Listening', 'She reacts to sound activity. This experiment does not transcribe or understand your microphone.');
    $('#mic').textContent = '●  Stop listening';
    $('#mic').setAttribute('aria-pressed', 'true');
    notice('Microphone stays in your browser. Recording includes the avatar voice only.');
  } catch { stopMic(); notice('Microphone unavailable or permission declined. Expressions and speech still work.'); }
};

function finishRecording() {
  if (recorder?.state === 'recording') recorder.stop();
}
$('#record').onclick = () => {
  if (recorder?.state === 'recording') { finishRecording(); return; }
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) { notice('Recording is unavailable in this browser. Try Chrome.'); return; }
  try {
    const source = $('#avatar canvas');
    const canvas = document.createElement('canvas');
    canvas.width = 960; canvas.height = Math.round(960 * source.height / source.width / 2) * 2;
    const ctx = canvas.getContext('2d');
    const draw = () => {
      // WebGL's drawing buffer is transient: render immediately before copying it.
      human.head.render();
      ctx.fillStyle = '#374535'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      const scale = Math.min(canvas.width / source.width, canvas.height / source.height);
      ctx.drawImage(source, (canvas.width - source.width * scale) / 2, (canvas.height - source.height * scale) / 2, source.width * scale, source.height * scale);
      ctx.fillStyle = '#e0e9d0'; ctx.font = '18px Georgia'; ctx.fillText('orchestra / one presence', 28, 42);
      frame = requestAnimationFrame(draw);
    };
    draw();
    recordingAudio = human.head.audioCtx.createMediaStreamDestination();
    human.head.audioSpeechGainNode.connect(recordingAudio);
    const video = canvas.captureStream(25);
    const stream = new MediaStream([...video.getVideoTracks(), ...recordingAudio.stream.getAudioTracks()]);
    const type = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t));
    recorder = new MediaRecorder(stream, type ? { mimeType: type } : {});
    const chunks = [];
    recorder.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    recorder.onstop = () => {
      cancelAnimationFrame(frame); clearTimeout(recordTimer);
      human.head.audioSpeechGainNode.disconnect(recordingAudio);
      stream.getTracks().forEach(t => t.stop());
      if (downloadUrl) URL.revokeObjectURL(downloadUrl);
      const blob = new Blob(chunks, { type: recorder.mimeType });
      downloadUrl = URL.createObjectURL(blob);
      $('#download').href = downloadUrl;
      $('#download').download = `orchestra-${human.name.toLowerCase()}-${Date.now()}.${recorder.mimeType.includes('mp4') ? 'mp4' : 'webm'}`;
      $('#download').hidden = false;
      $('#preview').src = downloadUrl;
      $('#preview').hidden = false;
      $('#record').textContent = '●  Record'; $('#record').setAttribute('aria-pressed', 'false');
      notice('Recording ready. Contains the 3D character and her voice; excludes microphone audio.');
    };
    recorder.start(250);
    recordTimer = setTimeout(finishRecording, 120000);
    $('#record').textContent = '■  Finish recording'; $('#record').setAttribute('aria-pressed', 'true');
    $('#download').hidden = true;
    $('#preview').pause(); $('#preview').hidden = true;
    notice('Recording locally · avatar + voice · stops automatically after 2 minutes.');
  } catch (error) {
    cancelAnimationFrame(frame);
    if (recordingAudio) try { human.head.audioSpeechGainNode.disconnect(recordingAudio); } catch {}
    notice(`Recording unavailable: ${error.message}`);
  }
};
window.addEventListener('pagehide', () => { stopMic(); finishRecording(); human.interrupt(); human.presence?.stop(); human.head.stop(); });
try {
  await human.prepare(event => { if (event.total) $('#loading-text').textContent = `Bringing Nora into the room… ${Math.round(event.loaded / event.total * 100)}%`; });
  ready = true;
  $('#loading').hidden = true;
  $('#loading').style.display = 'none';
  document.querySelectorAll('button:not(#stop)').forEach(button => button.disabled = false);
} catch (error) {
  $('#loading').innerHTML = '<p>We couldn’t load the character.</p><small>Run npm run prepare-assets, then reload. A browser with WebGL is required.</small>';
  notice(error.message);
  console.error(error);
}
