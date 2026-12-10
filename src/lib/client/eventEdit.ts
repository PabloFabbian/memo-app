import { editedTime, type EventEdit } from '../events';
import { colorOf } from '../gcal/colors';
import type { GcalEventDto } from '../types';

export function paintedNotes(colors: Record<string, string>, id: number, color: string | null, fallback: string): Record<string, string> {
  const next = { ...colors };
  if (color === null) delete next[String(id)];
  else next[String(id)] = colorOf(color, fallback);
  return next;
}

export function editedMirror(event: GcalEventDto, edit: EventEdit, fallback: string): GcalEventDto {
  const when = editedTime(event.start, !event.allDay, edit);
  return {
    ...event,
    ...(edit.title !== undefined ? { title: edit.title } : {}),
    ...(edit.color !== undefined ? { color: colorOf(edit.color, fallback) } : {}),
    ...(when && (edit.date !== undefined || edit.time !== undefined) ? { start: when.at.toISOString(), end: null, allDay: !when.hasTime } : {}),
  };
}
