import test from 'node:test';
import assert from 'node:assert/strict';
import { UtteranceGate, estimateWordTiming } from '../public/performance.js';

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

test('estimated lip timing stays inside the audible portion and is ordered', () => {
  const timing = estimateWordTiming('Hello. What should we build together?', 4200, 125);
  assert.equal(timing.words.length, 6);
  assert.equal(timing.wtimes[0], 125);
  timing.wtimes.forEach((start, i) => {
    assert.ok(start + timing.wdurations[i] <= 4325);
    if (i) assert.ok(start >= timing.wtimes[i - 1] + timing.wdurations[i - 1]);
  });
  assert.deepEqual(estimateWordTiming('', 100), { words: [], wtimes: [], wdurations: [] });
});
