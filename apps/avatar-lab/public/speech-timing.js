/** Word onsets come from the synthesizer. Intra-word phonemes remain text-derived. */
export function timedSpeech(markers, pcm, sampleRate) {
  const durationMs = pcm.length / sampleRate * 1000;
  if (!markers.length || markers.some((m, i) => typeof m.text !== 'string' || !Number.isFinite(m.startMs) || m.startMs < 0 || m.startMs > durationMs || (i && m.startMs < markers[i-1].startMs))) {
    throw new Error('Speech engine did not provide a valid word timeline.');
  }
  const words = [], wtimes = [], wdurations = [];
  markers.forEach((word, index) => {
    let start = Math.floor(word.startMs / 1000 * sampleRate);
    let end = Math.min(pcm.length, Math.floor((markers[index + 1]?.startMs ?? durationMs) / 1000 * sampleRate));
    // Remove silent tails between phrases instead of stretching the mouth through them.
    while (end > start && Math.abs(pcm[end - 1]) < .008) end--;
    while (start < end && Math.abs(pcm[start]) < .008) start++;
    words.push(word.text); wtimes.push(start / sampleRate * 1000);
    wdurations.push(Math.max(0, (end - start) / sampleRate * 1000));
  });
  const dt = [], jaw = [];
  const step = Math.max(1, Math.round(sampleRate * .025));
  for (let start = 0; start < pcm.length; start += step) {
    let sum = 0; const end = Math.min(pcm.length, start + step);
    for (let i = start; i < end; i++) sum += pcm[i] * pcm[i];
    const rms = Math.sqrt(sum / (end - start));
    dt.push(start === 0 ? 0 : step / sampleRate * 1000);
    jaw.push(Math.min(.16, Math.max(0, rms - .012) * 1.5));
  }
  dt.push(step / sampleRate * 1000); jaw.push(0);
  return { words, wtimes, wdurations, anim: { name: 'speech-energy', dt, vs: { jawOpen: jaw } } };
}

export function phraseTimes(words, starts) {
  return starts.filter((_, i) => i === 0 || /[.!?;:]$/.test(words[i - 1]));
}

/** One coordinated mouth track avoids overlapping open vowels fighting closed consonants. */
export function articulateSpeech(timing, pcm, sampleRate, pronounce) {
  const ids = ['PP', 'FF', 'TH', 'DD', 'kk', 'CH', 'SS', 'nn', 'RR', 'aa', 'E', 'I', 'O', 'U'];
  const vowels = new Set(['aa', 'E', 'I', 'O', 'U']);
  const cues = [];
  timing.words.forEach((word, i) => {
    const phonetics = pronounce(word);
    const total = phonetics.times.at(-1) + phonetics.durations.at(-1);
    if (!(total > 0) || !timing.wdurations[i]) return;
    phonetics.visemes.forEach((id, j) => {
      if (!ids.includes(id)) return;
      cues.push({ id, start: timing.wtimes[i] + phonetics.times[j] / total * timing.wdurations[i],
        end: timing.wtimes[i] + (phonetics.times[j] + phonetics.durations[j]) / total * timing.wdurations[i] });
    });
  });
  const duration = pcm.length / sampleRate * 1000;
  const dt = [], vs = Object.fromEntries([...ids.map(id => `viseme_${id}`), 'jawOpen'].map(id => [id, []]));
  let energy = 0;
  for (let ms = 0; ms <= duration + 60; ms += 20) {
    const from = Math.max(0, Math.floor((ms - 15) * sampleRate / 1000));
    const to = Math.min(pcm.length, Math.ceil((ms + 15) * sampleRate / 1000));
    let sum = 0;
    for (let j = from; j < to; j++) sum += pcm[j] * pcm[j];
    const rms = Math.sqrt(sum / Math.max(1, to - from));
    energy += (rms - energy) * (rms > energy ? .65 : .4);
    const weights = Object.fromEntries(ids.map(id => [id, 0]));
    for (const cue of cues) {
      // Short lead-in anticipates the sound; bounded crossfades preserve consonant closure.
      const fade = Math.min(35, (cue.end - cue.start) * .3);
      const lead = cue.start - 25;
      const end = cue.end - 15;
      const weight = Math.max(0, Math.min(1, (ms - lead + fade) / Math.max(1, fade), (end + fade - ms) / Math.max(1, fade)));
      weights[cue.id] = Math.max(weights[cue.id], weight);
    }
    const closure = weights.PP;
    for (const id of ids) if (id !== 'PP') weights[id] *= 1 - closure;
    const total = Math.max(1, Object.values(weights).reduce((a, b) => a + b, 0));
    const loudness = Math.min(1, energy / .09);
    for (const id of ids) {
      const strength = id === 'PP' ? 1 : id === 'FF' ? .9 : vowels.has(id) ? .5 + .25 * loudness : .72;
      vs[`viseme_${id}`].push(weights[id] / total * strength);
    }
    // Lip shapes already deform the jaw; only add a restrained, vowel-specific accent.
    const openness = [...vowels].reduce((n, id) => n + weights[id], 0) / total;
    vs.jawOpen.push(Math.min(.045, energy * .4) * openness * (1 - closure));
    dt.push(ms === 0 ? 0 : 20);
  }
  // A terminal neutral keyframe makes stopping at the end deterministic.
  dt.push(20);
  for (const values of Object.values(vs)) values.push(0);
  // TalkingHead explicitly removes 'blendshapes' tracks in stopSpeaking/resetLips.
  return { name: 'blendshapes', dt, vs };
}
