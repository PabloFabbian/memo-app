import { Capture } from './capture';
import { clickSignal, measureLatency, testDuration, testTimes, type LatencyResult } from './latency';
import type { Mic } from './mic';
import { int16ToFloat } from './pcm';

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, ms)));

export interface ProbeResult {
  result: LatencyResult | null;
  wave: Float32Array;
  sampleRate: number;
}

export function estimateLatency(ctx: AudioContext, inputLatency: number): number {
  const total = (ctx.baseLatency || 0) + (ctx.outputLatency || 0) + inputLatency;
  return Math.min(0.6, Math.max(0.01, total));
}

export async function probeLatency(ctx: AudioContext, mic: Mic): Promise<ProbeResult> {
  const rate = ctx.sampleRate;
  const origin = ctx.currentTime + 0.25;
  const capture = new Capture(Math.round(origin * rate), rate);
  mic.begin(capture);
  const signal = clickSignal(rate);
  const buffer = ctx.createBuffer(1, signal.length, rate);
  buffer.copyToChannel(signal, 0);
  const out = ctx.createGain();
  out.gain.value = 0.9;
  out.connect(ctx.destination);
  const times = testTimes();
  const sources = times.map((time) => {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(out);
    source.start(origin + time);
    return source;
  });
  try {
    await wait((origin - ctx.currentTime + testDuration() + 0.3) * 1000);
    mic.flush();
    await wait(160);
  } finally {
    mic.end();
    sources.forEach((s) => s.disconnect());
    out.disconnect();
  }
  const frames = Math.round(testDuration() * rate);
  const wave = int16ToFloat(capture.finish(frames).pcm);
  return { result: measureLatency(wave, rate, times), wave, sampleRate: rate };
}
