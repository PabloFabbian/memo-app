import { floatToInt16 } from './pcm';

const BLOCK = 1152 * 8;
const KBPS = 192;

const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function encodeMp3(left: Float32Array, right: Float32Array, sampleRate: number, onProgress?: (fraction: number) => void, cancelled?: () => boolean): Promise<Uint8Array | null> {
  const { Mp3Encoder } = await import('@breezystack/lamejs');
  const encoder = new Mp3Encoder(2, sampleRate, KBPS);
  const l = floatToInt16(left);
  const r = floatToInt16(right);
  const parts: Uint8Array[] = [];
  let size = 0;
  const started = performance.now();
  let lastYield = started;
  for (let at = 0; at < l.length; at += BLOCK) {
    if (cancelled?.()) return null;
    const chunk = encoder.encodeBuffer(l.subarray(at, at + BLOCK), r.subarray(at, at + BLOCK));
    if (chunk.length > 0) {
      const copy = new Uint8Array(chunk);
      parts.push(copy);
      size += copy.length;
    }
    onProgress?.(Math.min(1, (at + BLOCK) / l.length));
    const now = performance.now();
    if (now - lastYield > 40) {
      await yieldToUi();
      lastYield = performance.now();
    }
  }
  const tail = encoder.flush();
  if (tail.length > 0) {
    parts.push(new Uint8Array(tail));
    size += tail.length;
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
