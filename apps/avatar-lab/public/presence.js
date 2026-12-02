/** A small state controller. Scheduled actions belong to a state and never survive a transition. */
export class PresenceController {
  state = 'idle';
  timers = new Set();
  lastAcknowledgement = -Infinity;
  constructor(driver, clock = { set: (fn, ms) => setTimeout(fn, ms), clear: id => clearTimeout(id), now: () => performance.now() }) {
    this.driver = driver; this.clock = clock;
  }
  later(fn, ms) {
    const id = this.clock.set(() => { this.timers.delete(id); fn(); }, ms);
    this.timers.add(id);
  }
  transition(state) {
    for (const id of this.timers) this.clock.clear(id);
    this.timers.clear();
    this.driver.clear();
    this.state = state;
    if (state === 'stopped') return;
    this.driver.settle(state);
    if (state === 'listening') this.driver.contact(2200);
    if (state === 'thinking') this.driver.glance();
    if (state === 'speaking') this.driver.contact(1800);
    if (state === 'idle' || state === 'listening') this.scheduleRest();
  }
  scheduleRest() {
    this.later(() => {
      this.driver.glance();
      this.later(() => this.driver.contact(2000), 850);
      this.scheduleRest();
    }, this.state === 'listening' ? 9500 : 6500);
  }
  heardSpeech() {
    if (this.state !== 'listening' || this.clock.now() - this.lastAcknowledgement < 4500) return;
    this.lastAcknowledgement = this.clock.now();
    this.driver.contact(2500);
    this.later(() => this.driver.nod(), 350);
  }
  // Called by markers on the audio timeline, not a wall-clock guess.
  phrase(index) {
    if (this.state !== 'speaking') return;
    if (index % 2 === 0) this.driver.emphasis();
    if (index > 0 && index % 3 === 0) this.driver.gesture();
  }
  stop() { this.transition('stopped'); }
}
