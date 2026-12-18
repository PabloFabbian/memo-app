export const MIN_PPS = 4;
export const MAX_PPS = 240;
export const DEFAULT_PPS = 28;
export const TAIL_SECONDS = 20;
export const MIN_SECONDS = 90;

export function clockParts(seconds: number): { main: string; tenth: string } {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const tenths = Math.floor(safe * 10);
  const whole = Math.floor(tenths / 10);
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return { main: `${m}:${String(s).padStart(2, '0')}`, tenth: String(tenths % 10) };
}

export function clockText(seconds: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

export function rulerTicks(pps: number, length: number, minGap: number = 76): { time: number; label: string }[] {
  const step = STEPS.find((s) => s * pps >= minGap) ?? STEPS[STEPS.length - 1];
  const ticks: { time: number; label: string }[] = [];
  for (let t = step; t <= length; t += step) ticks.push({ time: t, label: clockText(t) });
  return ticks;
}

export function viewLength(contentEnd: number, position: number): number {
  return Math.max(MIN_SECONDS, Math.ceil(Math.max(contentEnd, position) + TAIL_SECONDS));
}

export function clampPps(pps: number): number {
  return Math.min(MAX_PPS, Math.max(MIN_PPS, pps));
}

export const beatSeconds = (bpm: number): number => 60 / bpm;

export function secondsToText(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
