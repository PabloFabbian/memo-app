import type { RecapDay, RecapDto, RecapPrevious, RecapStats } from './types';
import { DAYS_SHORT, MONTHS, addDays, dayKey, fromLocal, toLocal } from './time';

const MONTH_KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isMonthKey(value: unknown): value is string {
  return typeof value === 'string' && MONTH_KEY.test(value);
}

export function monthKeyOf(date: Date): string {
  const p = toLocal(date);
  return `${p.y}-${String(p.m).padStart(2, '0')}`;
}

export function shiftMonth(key: string, delta: number): string {
  const m = MONTH_KEY.exec(key);
  if (!m) return key;
  const index = Number(m[1]) * 12 + (Number(m[2]) - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

export function monthRange(key: string): { start: Date; end: Date; days: string[] } {
  const m = MONTH_KEY.exec(key);
  if (!m) throw new RangeError('month');
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const start = fromLocal(y, mo, 1);
  const end = fromLocal(y, mo + 1, 1);
  const days: string[] = [];
  for (let d = start; d.getTime() < end.getTime(); d = addDays(d, 1)) days.push(dayKey(d));
  return { start, end, days };
}

export function monthLabel(key: string, withYear = true): string {
  const m = MONTH_KEY.exec(key);
  if (!m) return key;
  const name = MONTHS[Number(m[2]) - 1];
  return withYear ? `${name} ${m[1]}` : name;
}

export function weekdayIndex(day: string): number {
  return (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
}

export const WEEK_HEAD = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sa', 'Do'];

export function shortDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAYS_SHORT[dow]} ${d}`;
}

export function dayNumber(day: string): number {
  return Number(day.slice(8, 10));
}

export function recapStats(days: RecapDay[]): RecapStats {
  let activeDays = 0;
  let run = 0;
  let bestStreak = 0;
  let bestDay: RecapStats['bestDay'] = null;
  for (const d of days) {
    const score = d.done + d.events + d.songs;
    if (score > 0) {
      activeDays += 1;
      run += 1;
      bestStreak = Math.max(bestStreak, run);
      if (!bestDay || score > bestDay.score) bestDay = { day: d.day, score };
    } else {
      run = 0;
    }
  }
  return { activeDays, bestStreak, bestDay };
}

export interface RecapRow {
  key: 'done' | 'events' | 'songs' | 'activeDays' | 'bestStreak';
  label: string;
  now: number;
  before: number;
}

export function recapRows(cur: RecapDto, prev: RecapPrevious | null): RecapRow[] {
  const rows: RecapRow[] = [
    { key: 'done', label: 'Cosas hechas', now: cur.totals.done, before: prev?.totals.done ?? 0 },
    { key: 'events', label: 'Eventos', now: cur.totals.events, before: prev?.totals.events ?? 0 },
    { key: 'songs', label: 'Canciones nuevas', now: cur.totals.songs, before: prev?.totals.songs ?? 0 },
    { key: 'activeDays', label: 'Días con actividad', now: cur.stats.activeDays, before: prev?.stats.activeDays ?? 0 },
    { key: 'bestStreak', label: 'Mejor racha', now: cur.stats.bestStreak, before: prev?.stats.bestStreak ?? 0 },
  ];
  return rows.filter((r) => r.now > 0 || r.before > 0);
}

export interface RecapHeadline {
  title: string;
  note: string | null;
  wins: number;
  rows: number;
}

const times = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function recapHeadline(cur: RecapDto, prev: RecapPrevious | null): RecapHeadline {
  const month = monthLabel(cur.month, false);
  const done = cur.totals.done;
  const title = done > 0 ? `Hiciste ${times(done, 'cosa', 'cosas')} en ${month}` : cur.stats.activeDays > 0 ? `Tuviste ${times(cur.stats.activeDays, 'día activo', 'días activos')} en ${month}` : `${month[0].toUpperCase()}${month.slice(1)}`;
  if (!prev) return { title, note: null, wins: 0, rows: 0 };
  const rows = recapRows(cur, prev).filter((r) => r.now !== r.before || r.now > 0);
  const wins = rows.filter((r) => r.now > r.before).length;
  const before = monthLabel(prev.month, false);
  const gap = prev.totals.done - done;
  let note: string | null;
  if (prev.totals.done === 0 && done > 0) note = `${before} no tuvo nada hecho: este mes ya empezó mejor.`;
  else if (gap < 0) note = `Superaste a ${before} por ${times(-gap, 'cosa', 'cosas')}.`;
  else if (gap === 0 && done > 0) note = `Empataste con ${before}.`;
  else if (gap > 0 && done > 0) note = `${before[0].toUpperCase()}${before.slice(1)} es tu marca: ${prev.totals.done}. Estuviste a ${gap} de alcanzarla.`;
  else note = null;
  return { title, note, wins, rows: rows.length };
}
