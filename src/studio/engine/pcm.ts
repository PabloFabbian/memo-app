export const PEAK_BUCKET = 512;

export function floatToInt16(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i += 1) {
    const v = input[i];
    out[i] = v >= 1 ? 32767 : v <= -1 ? -32768 : Math.round(v * 32767);
  }
  return out;
}

export function int16ToFloat(input: Int16Array): Float32Array<ArrayBuffer> {
  const out = new Float32Array(input.length);
  for (let i = 0; i < input.length; i += 1) out[i] = input[i] / 32768;
  return out;
}

export function concatFloat(chunks: Float32Array[]): Float32Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Float32Array(total);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

export function peaksOf(samples: Float32Array, bucket: number = PEAK_BUCKET): Uint8Array {
  const count = Math.ceil(samples.length / bucket);
  const out = new Uint8Array(count);
  for (let b = 0; b < count; b += 1) {
    const end = Math.min(samples.length, (b + 1) * bucket);
    let max = 0;
    for (let i = b * bucket; i < end; i += 1) {
      const v = Math.abs(samples[i]);
      if (v > max) max = v;
    }
    out[b] = Math.min(255, Math.round(max * 255));
  }
  return out;
}

export function peaksOfInt16(samples: Int16Array, bucket: number = PEAK_BUCKET): Uint8Array {
  const count = Math.ceil(samples.length / bucket);
  const out = new Uint8Array(count);
  for (let b = 0; b < count; b += 1) {
    const end = Math.min(samples.length, (b + 1) * bucket);
    let max = 0;
    for (let i = b * bucket; i < end; i += 1) {
      const v = Math.abs(samples[i]);
      if (v > max) max = v;
    }
    out[b] = Math.min(255, Math.round((max / 32768) * 255));
  }
  return out;
}

export function appendPeaks(peaks: number[], carry: { max: number; count: number }, samples: Float32Array, bucket: number = PEAK_BUCKET): void {
  for (let i = 0; i < samples.length; i += 1) {
    const v = Math.abs(samples[i]);
    if (v > carry.max) carry.max = v;
    carry.count += 1;
    if (carry.count === bucket) {
      peaks.push(Math.min(255, Math.round(carry.max * 255)));
      carry.max = 0;
      carry.count = 0;
    }
  }
}

export function peakLevel(samples: Float32Array): number {
  let max = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const v = Math.abs(samples[i]);
    if (v > max) max = v;
  }
  return max;
}
