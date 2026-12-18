export const TEST_CLICKS = 4;
export const TEST_GAP = 0.5;
export const TEST_LEAD = 0.35;
export const TEST_TAIL = 1.2;
export const MAX_LATENCY = 0.6;

export function clickSignal(sampleRate: number): Float32Array<ArrayBuffer> {
  const length = Math.round(sampleRate * 0.012);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    out[i] = 0.95 * Math.sin(2 * Math.PI * 2200 * t) * Math.exp(-t / 0.003);
  }
  return out;
}

export function testTimes(): number[] {
  return Array.from({ length: TEST_CLICKS }, (_, i) => TEST_LEAD + i * TEST_GAP);
}

export function testDuration(): number {
  return TEST_LEAD + (TEST_CLICKS - 1) * TEST_GAP + TEST_TAIL;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export interface LatencyResult {
  seconds: number;
  hits: number;
  onsets: number[];
}

export function measureLatency(recorded: Float32Array, sampleRate: number, expected: number[]): LatencyResult | null {
  const hop = Math.max(1, Math.round(sampleRate * 0.001));
  const rms: number[] = [];
  for (let at = 0; at + hop <= recorded.length; at += hop) {
    let sum = 0;
    for (let i = at; i < at + hop; i += 1) sum += recorded[i] * recorded[i];
    rms.push(Math.sqrt(sum / hop));
  }
  if (rms.length === 0) return null;
  const floor = median(rms);
  const threshold = Math.max(0.012, floor * 8);
  const found: number[] = [];
  const onsets: number[] = [];
  for (const time of expected) {
    const from = Math.max(0, Math.floor(time * 1000));
    const to = Math.min(rms.length, Math.ceil((time + MAX_LATENCY) * 1000));
    let hit = -1;
    for (let w = from; w < to; w += 1) {
      if (rms[w] > threshold) {
        hit = w;
        break;
      }
    }
    if (hit < 0) continue;
    const winStart = hit * hop;
    const winEnd = Math.min(recorded.length, winStart + hop * 4);
    let peak = 0;
    for (let i = winStart; i < winEnd; i += 1) peak = Math.max(peak, Math.abs(recorded[i]));
    const cut = Math.max(threshold * 0.6, peak * 0.3);
    let at = winStart;
    for (let i = Math.max(0, winStart - hop); i < winEnd; i += 1) {
      if (Math.abs(recorded[i]) >= cut) {
        at = i;
        break;
      }
    }
    const onset = at / sampleRate;
    onsets.push(onset);
    found.push(onset - time);
  }
  if (found.length < 2) return null;
  const mid = median(found);
  const steady = found.filter((v) => Math.abs(v - mid) <= 0.008);
  if (steady.length < 2) return null;
  return { seconds: median(steady), hits: steady.length, onsets };
}
