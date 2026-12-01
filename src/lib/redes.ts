import { MONTHS } from './time';

export const PLATFORMS = ['instagram', 'linkedin', 'portfolio'] as const;
export type Platform = (typeof PLATFORMS)[number];

export const PLATFORM_NAME: Record<Platform, string> = { instagram: 'Instagram', linkedin: 'LinkedIn', portfolio: 'Portfolio' };

export const METRIC_UNIT: Record<Platform, { one: string; many: string; field: string }> = {
  instagram: { one: 'seguidor', many: 'seguidores', field: 'Seguidores hoy' },
  linkedin: { one: 'seguidor', many: 'seguidores', field: 'Seguidores hoy' },
  portfolio: { one: 'visita', many: 'visitas', field: 'Visitas del período' },
};

export const METRIC_MAX = 1_000_000_000;
export const METRIC_LIMIT = 600;

export interface MetricPoint {
  id: number;
  platform: Platform;
  day: string;
  value: number;
}

export const isPlatform = (value: unknown): value is Platform => typeof value === 'string' && (PLATFORMS as readonly string[]).includes(value);

export function parseMetricDay(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const m = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 2000 || y > 2100) return null;
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

export function parseMetricValue(value: unknown): number | null {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value.trim()) : value;
  return typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= METRIC_MAX ? n : null;
}

export function seriesOf(points: readonly MetricPoint[], platform: Platform): MetricPoint[] {
  return points.filter((p) => p.platform === platform).sort((a, b) => a.day.localeCompare(b.day) || a.id - b.id);
}

const dayNumber = (day: string): number => {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
};

export const daysBetween = (from: string, to: string): number => Math.round(dayNumber(to) - dayNumber(from));

export interface Summary {
  latest: MetricPoint | null;
  previous: MetricPoint | null;
  delta: number | null;
  days: number | null;
  first: MetricPoint | null;
}

export function summarize(series: readonly MetricPoint[]): Summary {
  const latest = series[series.length - 1] ?? null;
  const previous = series.length > 1 ? series[series.length - 2] : null;
  return {
    latest,
    previous,
    first: series[0] ?? null,
    delta: latest && previous ? latest.value - previous.value : null,
    days: latest && previous ? daysBetween(previous.day, latest.day) : null,
  };
}

export function formatCount(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function formatDelta(n: number): string {
  if (n === 0) return '0';
  return `${n > 0 ? '+' : '−'}${formatCount(Math.abs(n))}`;
}

export function unitOf(platform: Platform, n: number): string {
  return n === 1 ? METRIC_UNIT[platform].one : METRIC_UNIT[platform].many;
}

export function dayLabel(day: string, nowDay: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const base = `${d} ${MONTHS[m - 1].slice(0, 3)}`;
  return y === Number(nowDay.slice(0, 4)) ? base : `${base} ${y}`;
}

export function niceTicks(min: number, max: number): number[] {
  let lo = min;
  let hi = max;
  if (lo === hi) {
    const pad = Math.max(1, Math.ceil(Math.abs(lo) * 0.05));
    lo -= pad;
    hi += pad;
  }
  const raw = (hi - lo) / 2;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((candidate) => candidate >= raw) ?? 10 * magnitude;
  let start = Math.floor(lo / step) * step;
  if (min >= 0 && start < 0) start = 0;
  const end = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let t = start; t <= end + step / 2; t += step) ticks.push(Math.round(t * 1e6) / 1e6);
  return ticks;
}
