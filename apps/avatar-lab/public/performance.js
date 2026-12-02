const video = document.querySelector('#performance');
const state = document.querySelector('#state');
const notice = document.querySelector('#notice');
const buttons = [...document.querySelectorAll('[data-stage]')];
let stages = [];
try {
  const response = await fetch('/assets/performance-timeline.json');
  if (!response.ok) throw new Error('Timeline unavailable');
  stages = (await response.json()).stages;
  notice.textContent = 'Play with sound. Select a stage to inspect the transition.';
} catch {
  notice.textContent = 'Stage navigation unavailable. Use the video controls.';
  buttons.forEach(button => { button.disabled = true; });
}
function update() {
  const index = stages.findLastIndex(stage => stage.start <= video.currentTime);
  state.textContent = video.ended ? 'Your turn' : stages[index]?.name || 'Ready';
  buttons.forEach((button, i) => button.setAttribute('aria-current', String(i === index)));
}
video.addEventListener('timeupdate', update);
video.addEventListener('ended', update);
for (const button of buttons) button.addEventListener('click', async () => {
  const stage = stages[Number(button.dataset.stage)];
  if (!stage) return;
  video.currentTime = stage.start;
  try { await video.play(); } catch { notice.textContent = 'Press play to continue.'; }
});
video.addEventListener('error', () => { notice.textContent = 'Video could not load. Check the local server and reload.'; });
