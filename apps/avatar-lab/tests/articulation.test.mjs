import test from 'node:test';
import assert from 'node:assert/strict';
import { articulateSpeech } from '../public/speech-timing.js';
import { dictionaryPronunciation, parseDictionary } from '../public/pronunciation.js';

test('dictionary pronunciation preserves rounded vowels, diphthongs and consonants', () => {
  const dict = parseDictionary('blue B L UW1\nfive F AY1 V\nblue(2) B L UW0\n');
  assert.deepEqual(dictionaryPronunciation('Blue.', dict).visemes, ['PP','nn','U']);
  assert.deepEqual(dictionaryPronunciation('five', dict).visemes, ['FF','aa','I','FF']);
  assert.equal(dictionaryPronunciation('unknown', dict), null);
});

const pcm = new Float32Array(1200).fill(.2);
test('closed-lip consonants suppress competing vowels and jaw opening', () => {
  const track = articulateSpeech({ words: ['test'], wtimes: [0], wdurations: [600] }, pcm, 1000,
    () => ({ visemes: ['aa', 'PP', 'aa'], times: [0, 1, 2], durations: [1, 1, 1] }));
  const frame = 280 / 20;
  assert.equal(track.name, 'blendshapes');
  assert.equal(track.vs.viseme_PP[frame], 1);
  assert.equal(track.vs.viseme_aa[frame], 0);
  assert.equal(track.vs.jawOpen[frame], 0);
  for (let i = 0; i < track.dt.length; i++) {
    const sum = Object.entries(track.vs).filter(([key]) => key.startsWith('viseme_')).reduce((n, [, values]) => n + values[i], 0);
    assert.ok(sum <= 1.000001);
  }
});
test('a sustained vowel uses its full word duration and releases to rest', () => {
  const track = articulateSpeech({ words: ['oh'], wtimes: [100], wdurations: [800] }, pcm, 1000,
    () => ({ visemes: ['O'], times: [0], durations: [1] }));
  assert.ok(track.vs.viseme_O[700 / 20] > .5);
  assert.equal(track.vs.viseme_O[1000 / 20], 0);
  assert.equal(track.vs.jawOpen[1000 / 20], 0);
  for (const values of Object.values(track.vs)) {
    assert.equal(values.length, track.dt.length);
    assert.equal(values.at(-1), 0);
    assert.ok(values.every(Number.isFinite));
  }
});
