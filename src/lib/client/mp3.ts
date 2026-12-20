const BLOCK = 1152 * 8;
const KBPS = 160;

function toInt16(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  return out;
}

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function transcodeToMp3(source: Blob): Promise<Blob> {
  const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const context = new Context();
  let decoded: AudioBuffer;
  try {
    decoded = await context.decodeAudioData(await source.arrayBuffer());
  } finally {
    void context.close();
  }
  const channels = decoded.numberOfChannels > 1 ? 2 : 1;
  const left = toInt16(decoded.getChannelData(0));
  const right = channels === 2 ? toInt16(decoded.getChannelData(1)) : null;
  const { Mp3Encoder } = await import('@breezystack/lamejs');
  const encoder = new Mp3Encoder(channels, decoded.sampleRate, KBPS);
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let last = performance.now();
  for (let at = 0; at < left.length; at += BLOCK) {
    const chunk = right ? encoder.encodeBuffer(left.subarray(at, at + BLOCK), right.subarray(at, at + BLOCK)) : encoder.encodeBuffer(left.subarray(at, at + BLOCK));
    if (chunk.length > 0) parts.push(new Uint8Array(chunk));
    if (performance.now() - last > 40) {
      await pause();
      last = performance.now();
    }
  }
  const tail = encoder.flush();
  if (tail.length > 0) parts.push(new Uint8Array(tail));
  return new Blob(parts, { type: 'audio/mpeg' });
}
