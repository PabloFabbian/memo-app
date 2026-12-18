import { PEAK_BUCKET, appendPeaks, floatToInt16, peaksOfInt16 } from './pcm';

export class Capture {
  private chunks: Int16Array[] = [];
  private count = 0;
  private carry = { max: 0, count: 0 };
  private bars: number[] = [];

  constructor(
    readonly startFrame: number,
    readonly sampleRate: number,
  ) {}

  get frames(): number {
    return this.count;
  }

  get endFrame(): number {
    return this.startFrame + this.count;
  }

  get peaks(): readonly number[] {
    return this.bars;
  }

  push(frame: number, samples: Float32Array): void {
    const expected = this.startFrame + this.count;
    const skip = frame < expected ? expected - frame : 0;
    if (skip >= samples.length) return;
    if (frame > expected) this.append(new Float32Array(frame - expected));
    this.append(skip > 0 ? samples.subarray(skip) : samples);
  }

  private append(samples: Float32Array): void {
    this.chunks.push(floatToInt16(samples));
    this.count += samples.length;
    appendPeaks(this.bars, this.carry, samples, PEAK_BUCKET);
  }

  finish(frames: number): { pcm: Int16Array; peaks: Uint8Array } {
    const pcm = new Int16Array(Math.max(0, frames));
    let at = 0;
    for (const chunk of this.chunks) {
      if (at >= pcm.length) break;
      const room = pcm.length - at;
      pcm.set(room >= chunk.length ? chunk : chunk.subarray(0, room), at);
      at += chunk.length;
    }
    return { pcm, peaks: peaksOfInt16(pcm, PEAK_BUCKET) };
  }
}
