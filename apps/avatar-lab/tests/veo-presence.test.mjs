import test from 'node:test';
import assert from 'node:assert/strict';
import { VideoPresence } from '../public/veo-presence.js';
class Video extends EventTarget {
 constructor(){super();this.classes=new Set();this.classList={add:x=>this.classes.add(x),remove:x=>this.classes.delete(x)};this.paused=true;}
 load(){} play(){this.paused=false;return Promise.resolve();} pause(){this.paused=true;} ready(){this.dispatchEvent(new Event('loadeddata'));}
}
const fixture=()=>{const videos=[new Video(),new Video()];return {videos,p:new VideoPresence(videos,{idle:'idle.mp4'})};};
test('muted listening returns after audible reaction ends',async()=>{
 const {videos,p}=fixture();let done=p.listen();videos[0].ready();await done;
 assert.equal(videos[0].muted,true);assert.equal(videos[0].loop,true);
 done=p.show('reply.mp4');assert.equal(videos[0].classes.has('visible'),true);videos[1].ready();await done;
 assert.equal(videos[1].muted,false);assert.equal(videos[1].loop,false);assert.equal(videos[0].classes.has('visible'),false);
 videos[1].onended();videos[0].ready();await new Promise(setImmediate);
 assert.equal(p.active,0);assert.equal(videos[0].src,'idle.mp4');assert.equal(videos[1].paused,true);
});
test('interrupt while loading discards old reaction',async()=>{
 const {videos,p}=fixture();const old=p.show('reply.mp4');const current=p.listen();videos[0].ready();
 assert.equal(await old,false);assert.equal(await current,true);assert.equal(videos[0].src,'idle.mp4');assert.equal(videos[0].muted,true);
});
test('stale ended event cannot interrupt new reaction',async()=>{
 const {videos,p}=fixture();let done=p.show('first.mp4');videos[0].ready();await done;const ended=videos[0].onended;
 done=p.show('second.mp4');videos[1].ready();await done;ended();assert.equal(p.active,1);assert.equal(videos[1].src,'second.mp4');assert.equal(videos[1].paused,false);
});
test('failed next clip preserves previous frame',async()=>{
 const {videos,p}=fixture();let done=p.listen();videos[0].ready();await done;
 done=p.show('missing.mp4');videos[1].dispatchEvent(new Event('error'));assert.equal(await done,false);
 assert.equal(videos[0].classes.has('visible'),true);assert.equal(videos[1].classes.has('visible'),false);
});
test('reduced motion leaves still portrait',async()=>{
 const {videos,p}=fixture();p.reducedMotion=true;await p.listen();assert.equal(p.active,-1);assert.equal(videos[0].src,undefined);
});
test('stop cancels loading and silences surfaces',async()=>{
 const {videos,p}=fixture();const pending=p.show('reply.mp4');p.stop();assert.equal(await pending,false);assert.ok(videos.every(v=>v.paused&&v.muted));
});
