import { stripMarks } from './format';
import { addDays, dayKey, formatEvent, formatTime, fromLocal, toLocal } from './time';

export interface ReminderDto {
  noteId: number;
  at: string;
  preview: string | null;
}

export interface ReminderPreset {
  id: string;
  label: string;
  at: Date;
}

export const REMINDER_PREVIEW_MAX = 140;
export const REMINDER_LIMIT = 200;
export const REMINDER_SKEW_MS = 60 * 1000;
export const REMINDER_RETRY_MS = 30 * 60 * 1000;
export const REMINDER_HORIZON_DAYS = 365 * 5;

const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

export function reminderPreview(body: string): string {
  const flat = stripMarks(body).replace(/\s+/g, ' ').trim();
  return flat.length > REMINDER_PREVIEW_MAX ? `${flat.slice(0, REMINDER_PREVIEW_MAX - 1).trimEnd()}…` : flat;
}

export function parseReminderAt(value: unknown, now: Date): Date | null {
  if (typeof value !== 'string' || !ISO_INSTANT.test(value)) return null;
  const at = new Date(value);
  const time = at.getTime();
  if (Number.isNaN(time)) return null;
  if (time < now.getTime() - REMINDER_SKEW_MS || time > now.getTime() + REMINDER_HORIZON_DAYS * 86_400_000) return null;
  return at;
}

export function reminderWhen(at: Date, now: Date): string {
  const day = dayKey(at);
  if (day === dayKey(now)) return `hoy ${formatTime(at)}`;
  if (day === dayKey(addDays(now, 1))) return `mañana ${formatTime(at)}`;
  return formatEvent(at, true);
}

export function reminderPresets(now: Date): ReminderPreset[] {
  const p = toLocal(now);
  const morning = (days: number) => fromLocal(p.y, p.m, p.d + days, 9, 0);
  return [
    { id: '15m', label: 'En 15 minutos', at: new Date(now.getTime() + 15 * 60 * 1000) },
    { id: '1h', label: 'En 1 hora', at: new Date(now.getTime() + 60 * 60 * 1000) },
    { id: 'tomorrow', label: 'Mañana 9:00', at: morning(1) },
    { id: 'week', label: 'En una semana', at: morning(7) },
  ];
}

export const isDue = (reminder: ReminderDto, now: number): boolean => Date.parse(reminder.at) <= now;
