import test from 'node:test';
import assert from 'node:assert/strict';
import { UtteranceGate } from '../public/utterance-gate.js';
import { timedSpeech } from '../public/speech-timing.js';

test('an interrupted slow speech response cannot become current again', async () => {
  const gate = new UtteranceGate();
  const old = gate.begin();
  let resolve;
  const delayed = new Promise(r => { resolve = r; }).then(() => old.current());
  gate.cancel();
  const fresh = gate.begin();
  resolve();
  assert.equal(await delayed, false);
  assert.equal(old.signal.aborted, true);
  assert.equal(fresh.current(), true);
});

test('word timing uses speech markers and trims silent tails', () => {
  const pcm = new Float32Array(1000);
  pcm.fill(.2, 125, 400);
  pcm.fill(.2, 500, 850);
  const timing = timedSpeech([
    { text: 'Hello', startMs: 125 },
    { text: 'again', startMs: 500 },
  ], pcm, 1000);
  assert.deepEqual(timing.words, ['Hello', 'again']);
  assert.deepEqual(timing.wtimes, [125, 500]);
  assert.deepEqual(timing.wdurations, [275, 350]);
});
