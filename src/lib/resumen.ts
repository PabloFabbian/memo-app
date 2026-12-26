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
