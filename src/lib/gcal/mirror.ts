import { query, type Row } from '../db';
import { addDays, startOfDay } from '../time';
import type { GcalEventDto } from '../types';

export const PAST_DAYS = 45;
export const FUTURE_DAYS = 180;

const COLUMNS = 'id, title, start_at, end_at, all_day, place, link';

export function windowOf(now: Date): { from: Date; to: Date } {
  return { from: startOfDay(addDays(now, -PAST_DAYS)), to: startOfDay(addDays(now, FUTURE_DAYS + 1)) };
}

const asDate = (v: unknown): Date => (v instanceof Date ? v : new Date(String(v)));

function toDto(r: Row): GcalEventDto {
  return {
    id: String(r.id),
    title: String(r.title),
    start: asDate(r.start_at).toISOString(),
    end: r.end_at ? asDate(r.end_at).toISOString() : null,
    allDay: Boolean(r.all_day),
    place: r.place ? String(r.place) : null,
    link: r.link ? String(r.link) : null,
  };
}

export async function mirrorEvents(now: Date): Promise<GcalEventDto[]> {
  const { from, to } = windowOf(now);
  const rows = await query(`SELECT ${COLUMNS} FROM gcal_events WHERE start_at >= $1 AND start_at < $2 ORDER BY start_at ASC, id ASC LIMIT 1500`, [from, to]);
  return rows.map(toDto);
}
