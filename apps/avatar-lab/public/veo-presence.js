// Two surfaces keep the current frame visible until the next clip can play.
export class VideoPresence {
  constructor(videos, { idle, onStatus = () => {}, reducedMotion = false }) {
    this.videos = videos;
    this.idle = idle;
    this.onStatus = onStatus;
    this.reducedMotion = reducedMotion;
    this.active = -1;
    this.revision = 0;
    this.pending = null;
  }

  stop() {
    this.revision++;
    this.pending?.abort();
    this.pending = null;
    for (const video of this.videos) {
      video.pause();
      video.onended = null;
      video.muted = true;
    }
  }

  async listen() {
    if (this.reducedMotion) {
      this.stop();
      for (const video of this.videos) video.classList.remove('visible');
      this.active = -1;
      return true;
    }
    return this.show(this.idle, true);
  }

  async show(src, listening = false) {
    this.stop();
    const revision = this.revision;
    const controller = new AbortController();
    this.pending = controller;
    const next = this.active === 0 ? 1 : 0;
    const video = this.videos[next];
    video.classList.remove('visible');
    video.setAttribute?.('aria-hidden', 'true');
    video.muted = listening;
    video.loop = listening;
    video.src = src;
    try {
      await new Promise((resolve, reject) => {
        const cleanup = () => {
          video.removeEventListener('loadeddata', ready);
          video.removeEventListener('error', failed);
          controller.signal.removeEventListener('abort', aborted);
          clearTimeout(timeout);
        };
        const ready = () => { cleanup(); resolve(); };
        const failed = () => { cleanup(); reject(new Error('Video could not load.')); };
        const aborted = () => { cleanup(); reject(new Error('Cancelled')); };
        const timeout = setTimeout(failed, 15000);
        video.addEventListener('loadeddata', ready);
        video.addEventListener('error', failed);
        controller.signal.addEventListener('abort', aborted);
        video.load();
      });
      if (revision !== this.revision) return false;
      await video.play();
      // A newer operation may own this same element; never pause it here.
      if (revision !== this.revision) return false;
      video.classList.add('visible');
      video.setAttribute?.('aria-hidden', 'false');
      if (this.active !== -1) {
        this.videos[this.active].classList.remove('visible');
        this.videos[this.active].setAttribute?.('aria-hidden', 'true');
      }
      this.active = next;
      video.onended = listening ? null : () => {
        if (revision === this.revision) {
          this.onStatus('Listening · ready for your next message.');
          void this.listen();
        }
      };
      return true;
    } catch (error) {
      if (revision === this.revision) {
        video.pause();
        this.onStatus(listening ? 'Listening video unavailable. You can still send a message.' : 'Playback could not start. Try the reaction button again.');
      }
      return false;
    }
  }
}
