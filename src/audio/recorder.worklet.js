// The audio clock travels with each block. The overdub can then be trimmed
// against the same clock that scheduled the count-in and backing instruments.
class TakeProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(2048);
    this.used = 0;
    this.frame = 0;
    this.done = false;
    this.port.onmessage = () => {
      this.flush();
      this.done = true;
      this.port.postMessage({ done: true });
    };
  }
  flush() {
    if (!this.used) return;
    const block = this.samples.slice(0, this.used);
    this.port.postMessage({ frame: this.frame, block }, [block.buffer]);
    this.used = 0;
  }
  process(inputs) {
    if (this.done) return false;
    const channel = inputs[0][0];
    if (!channel) return true;
    for (let i = 0; i < channel.length; i++) {
      if (!this.used) this.frame = currentFrame + i;
      this.samples[this.used++] = channel[i];
      if (this.used === this.samples.length) this.flush();
    }
    return true;
  }
}
registerProcessor('pocket-take', TakeProcessor);
