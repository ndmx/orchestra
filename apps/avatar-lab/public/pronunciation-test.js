const video = document.querySelector('#audition');
const buttons = [...document.querySelectorAll('[data-word]')];
const status = document.querySelector('#status');
let words = [];
try {
  const response = await fetch('/assets/pronunciation-timing.json');
  if (!response.ok) throw new Error('markers');
  words = (await response.json()).words;
  status.textContent = 'Ready · select a word or press play.';
} catch {
  status.textContent = 'Word navigation unavailable. Use the video controls.';
  buttons.forEach(button => { button.disabled = true; });
}
for (const button of buttons) button.addEventListener('click', async () => {
  const word = words.find(word => word.text.replace(/[^a-z]/gi, '').toLowerCase() === button.dataset.word.toLowerCase());
  if (!word) return;
  video.currentTime = Math.max(0, word.startMs / 1000 - 0.06);
  try { await video.play(); } catch { status.textContent = 'Press play to hear the selected word.'; }
});
video.addEventListener('timeupdate', () => {
  const index = words.findLastIndex(word => word.startMs <= video.currentTime * 1000);
  buttons.forEach((button, i) => button.setAttribute('aria-current', String(i === index && !video.ended)));
});
document.querySelector('#speed').addEventListener('change', event => { video.playbackRate = Number(event.target.value); });
video.addEventListener('error', () => { status.textContent = 'The audition could not load. Reload the page or check the local server.'; });
