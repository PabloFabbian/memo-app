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
