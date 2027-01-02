const OFFSET_MS = 3 * 60 * 60 * 1000;

export const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export const DAYS_SHORT = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export interface LocalParts {
  y: number;
  m: number;
  d: number;
  hh: number;
  mm: number;
  dow: number;
}

export function toLocal(date: Date): LocalParts {
  const s = new Date(date.getTime() - OFFSET_MS);
  return { y: s.getUTCFullYear(), m: s.getUTCMonth() + 1, d: s.getUTCDate(), hh: s.getUTCHours(), mm: s.getUTCMinutes(), dow: s.getUTCDay() };
}

export function fromLocal(y: number, m: number, d: number, hh = 0, mm = 0): Date {
  return new Date(Date.UTC(y, m - 1, d, hh, mm) + OFFSET_MS);
}

export function addDays(date: Date, days: number): Date {
  const p = toLocal(date);
  return fromLocal(p.y, p.m, p.d + days, p.hh, p.mm);
}

export function startOfDay(date: Date): Date {
  const p = toLocal(date);
  return fromLocal(p.y, p.m, p.d);
}

export function isDayKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

export function shiftDay(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

const two = (n: number) => String(n).padStart(2, '0');

export function formatTime(date: Date): string {
  const p = toLocal(date);
  return `${p.hh}:${two(p.mm)}`;
}

export function dayKey(date: Date): string {
  const p = toLocal(date);
  return `${p.y}-${two(p.m)}-${two(p.d)}`;
}

export function dayLabel(date: Date, now: Date): string {
  const k = dayKey(date);
  if (k === dayKey(now)) return 'Hoy';
  if (k === dayKey(addDays(now, -1))) return 'Ayer';
  const p = toLocal(date);
  const base = `${DAYS[p.dow][0].toUpperCase()}${DAYS[p.dow].slice(1)} ${p.d} de ${MONTHS[p.m - 1]}`;
  return p.y === toLocal(now).y ? base : `${base} de ${p.y}`;
}

export function formatEvent(date: Date, hasTime: boolean): string {
  const p = toLocal(date);
  const day = `${DAYS_SHORT[p.dow]} ${p.d}/${p.m}`;
  return hasTime ? `${day} ${p.hh}:${two(p.mm)}` : day;
}

export function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  return `${m}:${two(seconds % 60)}`;
}

const cap = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`;

export function longDate(date: Date): string {
  const p = toLocal(date);
  return `${cap(DAYS[p.dow])} ${p.d} de ${MONTHS[p.m - 1]}`;
}

export function daysUntil(date: Date, now: Date): number {
  return Math.round((startOfDay(date).getTime() - startOfDay(now).getTime()) / 86400000);
}

export function eventWhen(date: Date, hasTime: boolean, now: Date): string {
  const p = toLocal(date);
  const days = daysUntil(date, now);
  const time = hasTime ? `${p.hh}:${two(p.mm)}` : null;
  const day = days === 0 || days === 1 ? `${DAYS_SHORT[p.dow]} ${p.d}` : `${DAYS_SHORT[p.dow]} ${p.d}/${p.m}`;
  return [days === 0 ? 'Hoy' : days === 1 ? 'Mañana' : null, day, time].filter(Boolean).join(' · ');
}

export function sessionLabel(date: Date, hasTime: boolean): string {
  const p = toLocal(date);
  const day = `${cap(DAYS_SHORT[p.dow])} ${p.d}`;
  return hasTime ? `${day} · ${p.hh}:${two(p.mm)}` : day;
}

export function untilLabel(date: Date, now: Date): string {
  const n = daysUntil(date, now);
  if (n <= 0) return 'Es hoy';
  if (n === 1) return 'Es mañana';
  return `Faltan ${n} días`;
}

export function shortDay(date: Date): string {
  const p = toLocal(date);
  return `${DAYS[p.dow]} ${p.d}`;
}

export function shortWhen(date: Date, now: Date): string {
  const k = dayKey(date);
  if (k === dayKey(now)) return 'hoy';
  if (k === dayKey(addDays(now, -1))) return 'ayer';
  const p = toLocal(date);
  return `${p.d} ${MONTHS[p.m - 1].slice(0, 3)}`;
}

export function madeOn(date: Date, now: Date): string {
  const p = toLocal(date);
  const base = `${p.d} ${MONTHS[p.m - 1].slice(0, 3)}`;
  return p.y === toLocal(now).y ? base : `${base} ${p.y}`;
}

export function toInputValue(date: Date): string {
  const p = toLocal(date);
  return `${p.y}-${two(p.m)}-${two(p.d)}T${two(p.hh)}:${two(p.mm)}`;
}

export function fromInputValue(value: string): Date | null {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  return m ? fromLocal(Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4]), Number(m[5])) : null;
}

export interface MonthProgress {
  day: number;
  days: number;
  left: number;
  fraction: number;
  month: string;
  year: number;
}

export function monthProgress(now: Date): MonthProgress {
  const p = toLocal(now);
  const days = new Date(Date.UTC(p.y, p.m, 0)).getUTCDate();
  const elapsed = p.d - 1 + (p.hh * 60 + p.mm) / 1440;
  return { day: p.d, days, left: days - p.d, fraction: Math.min(1, Math.max(0, elapsed / days)), month: MONTHS[p.m - 1], year: p.y };
}
