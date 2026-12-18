export interface MixSource {
  samples: Float32Array;
  sampleRate: number;
}

export interface MixClip {
  source: MixSource;
  start: number;
  offset: number;
  duration: number;
}

export interface MixTrack {
  gain: number;
  audible: boolean;
  clips: MixClip[];
}

export const FADE_SECONDS = 0.004;
export const HEADROOM = 0.97;

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function mixdown(tracks: MixTrack[], rate: number, length: number, onProgress?: (fraction: number) => void, cancelled?: () => boolean): Promise<Float32Array | null> {
  const frames = Math.max(1, Math.ceil(length * rate));
  const out = new Float32Array(frames);
  const jobs = tracks.flatMap((t) => (t.audible ? t.clips.map((clip) => ({ gain: t.gain, clip })) : []));
  const fade = Math.max(1, Math.round(FADE_SECONDS * rate));
  for (let k = 0; k < jobs.length; k += 1) {
    if (cancelled?.()) return null;
    const { gain, clip } = jobs[k];
    const first = Math.round(clip.start * rate);
    const count = Math.min(Math.round(clip.duration * rate), frames - first);
    const src = clip.source;
    const ratio = src.sampleRate / rate;
    const base = clip.offset * src.sampleRate;
    for (let i = 0; i < count; i += 1) {
      const at = base + i * ratio;
      const lo = Math.floor(at);
      if (lo >= src.samples.length) break;
      const a = src.samples[lo];
      let v = a;
      if (ratio !== 1) {
        const b = lo + 1 < src.samples.length ? src.samples[lo + 1] : a;
        v = a + (b - a) * (at - lo);
      }
      const edge = Math.min(1, (i + 1) / fade, (count - i) / fade);
      out[first + i] += v * gain * edge;
    }
    onProgress?.((k + 1) / jobs.length);
    if (k % 2 === 1) await tick();
  }
  let peak = 0;
  for (let i = 0; i < out.length; i += 1) {
    const v = Math.abs(out[i]);
    if (v > peak) peak = v;
  }
  if (peak > HEADROOM) {
    const scale = HEADROOM / peak;
    for (let i = 0; i < out.length; i += 1) out[i] *= scale;
  }
  return out;
}
