const BLOCK = 2048;

class StudioRecorder extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(BLOCK);
    this.filled = 0;
    this.first = 0;
    this.alive = true;
    this.port.onmessage = (event) => {
      if (event.data === 'flush') this.flush();
      if (event.data === 'close') {
        this.flush();
        this.alive = false;
      }
    };
  }

  flush() {
    if (this.filled === 0) return;
    const samples = this.buffer.slice(0, this.filled);
    this.port.postMessage({ frame: this.first, samples }, [samples.buffer]);
    this.filled = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (input && input.length > 0) {
      const frames = input[0].length;
      const channels = input.length;
      for (let i = 0; i < frames; i += 1) {
        if (this.filled === 0) this.first = currentFrame + i;
        let sum = 0;
        for (let c = 0; c < channels; c += 1) sum += input[c][i];
        this.buffer[this.filled] = channels > 1 ? sum / channels : sum;
        this.filled += 1;
        if (this.filled === BLOCK) this.flush();
      }
    }
    return this.alive;
  }
}

registerProcessor('studio-recorder', StudioRecorder);
