// The audio context runs at 24 kHz, matching the transcription service.
class LiveMicProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.samples = new Int16Array(960)
    this.offset = 0
    this.energy = 0
  }

  process(inputs) {
    for (const value of inputs[0]?.[0] ?? []) {
      const sample = Math.max(-1, Math.min(1, value))
      this.samples[this.offset++] = sample < 0 ? sample * 32768 : sample * 32767
      this.energy += sample * sample
      if (this.offset === this.samples.length) {
        const audio = this.samples.buffer
        const level = Math.sqrt(this.energy / this.samples.length)
        this.port.postMessage({ audio, level }, [audio])
        this.samples = new Int16Array(960)
        this.offset = 0
        this.energy = 0
      }
    }
    return true
  }
}

registerProcessor('orchestra-live-mic', LiveMicProcessor)
