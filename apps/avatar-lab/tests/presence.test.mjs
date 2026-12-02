import test from 'node:test';
import assert from 'node:assert/strict';
import { PresenceController } from '../public/presence.js';
import { timedSpeech, phraseTimes } from '../public/speech-timing.js';

function fixture() {
  let now = 0, next = 0; const tasks = new Map(), calls = [];
  const clock = { now: () => now, set: (fn, ms) => { tasks.set(++next, { fn, at: now + ms }); return next; }, clear: id => tasks.delete(id) };
  const driver = Object.fromEntries(['clear','settle','contact','glance','nod','emphasis','gesture'].map(key => [key, () => calls.push(key)]));
  const advance = ms => { const end = now + ms; while (true) { const entry = [...tasks.entries()].sort((a,b) => a[1].at-b[1].at)[0]; if (!entry || entry[1].at > end) break; now = entry[1].at; tasks.delete(entry[0]); entry[1].fn(); } now = end; };
  return { controller: new PresenceController(driver, clock), advance, calls, tasks };
}
test('interrupting listening cancels a pending nod and all future rest actions', () => {
  const f = fixture(); f.controller.transition('listening'); f.controller.heardSpeech(); f.controller.stop();
  f.calls.length = 0; f.advance(30000);
  assert.deepEqual(f.calls, []); assert.equal(f.tasks.size, 0);
});
test('sound activity is rate limited and cannot acknowledge while speaking', () => {
  const f = fixture(); f.controller.transition('listening');
  for(let i=0;i<20;i++) f.controller.heardSpeech();
  f.advance(500); assert.equal(f.calls.filter(x=>x==='nod').length,1);
  f.controller.transition('speaking'); f.advance(5000); f.controller.heardSpeech(); f.advance(500);
  assert.equal(f.calls.filter(x=>x==='nod').length,1);
});
test('phrase callbacks cannot gesture after a state transition', () => {
  const f = fixture(); f.controller.transition('speaking'); f.controller.phrase(3);
  assert.equal(f.calls.filter(x=>x==='gesture').length,1);
  f.controller.transition('idle'); f.controller.phrase(3);
  assert.equal(f.calls.filter(x=>x==='gesture').length,1);
});
test('native onsets survive unequal word spacing; silence trims mouth activity', () => {
  const pcm = new Float32Array(2000); pcm.fill(.12,100,300); pcm.fill(.2,1400,1800);
  const r = timedSpeech([{text:'Hello.',startMs:0},{text:'Blue',startMs:1400}],pcm,1000);
  assert.deepEqual(r.wtimes,[100,1400]); assert.deepEqual(r.wdurations,[200,400]);
  assert.equal(r.anim.vs.jawOpen[30],0); assert.ok(r.anim.vs.jawOpen[5]>0);
  assert.deepEqual(phraseTimes(r.words,r.wtimes),[100,1400]);
});
test('missing, non-finite and out-of-order native markers fail rather than silently estimating', () => {
  for (const markers of [[],[{text:'x',startMs:NaN}],[{text:'x',startMs:900},{text:'y',startMs:100}]]) {
    assert.throws(()=>timedSpeech(markers,new Float32Array(1000),1000));
  }
});
