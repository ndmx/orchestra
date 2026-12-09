/** Keep interrupted speech from updating the renderer after a newer utterance starts. */
export class UtteranceGate {
  #active;

  begin() {
    this.cancel();
    const controller = new AbortController();
    this.#active = controller;
    return {
      signal: controller.signal,
      current: () => this.#active === controller && !controller.signal.aborted,
    };
  }

  cancel() {
    this.#active?.abort();
    this.#active = undefined;
  }
}
