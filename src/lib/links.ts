import { parseHeldOn } from './proyectos';
import type { LinkDto, NoteDto } from './types';

export const LINKS_LIMIT = 1000;
export const LINKS_PER_ANCHOR = 40;

export type Anchor = { kind: 'note'; id: number } | { kind: 'day'; day: string } | { kind: 'gcal'; id: string };

export const noteAnchor = (id: number): string => `note:${id}`;
export const dayAnchor = (day: string): string => `day:${day}`;
export const gcalAnchor = (id: string): string => `gcal:${id}`;

export function parseAnchor(value: unknown): Anchor | null {
  if (typeof value !== 'string' || value.length > 260) return null;
  const note = value.match(/^note:([1-9]\d{0,8})$/);
  if (note) return { kind: 'note', id: Number(note[1]) };
  if (value.startsWith('day:')) {
    const day = parseHeldOn(value.slice(4));
    return day ? { kind: 'day', day } : null;
  }
  const google = value.match(/^gcal:([A-Za-z0-9_@.-]{1,200})$/);
  return google ? { kind: 'gcal', id: google[1] } : null;
}

export const anchorKey = (anchor: Anchor): string => (anchor.kind === 'note' ? noteAnchor(anchor.id) : anchor.kind === 'day' ? dayAnchor(anchor.day) : gcalAnchor(anchor.id));

export function groupLinks(links: LinkDto[]): Map<string, NoteDto[]> {
  const map = new Map<string, NoteDto[]>();
  for (const { anchor, note } of links) {
    const list = map.get(anchor);
    if (list) list.push(note);
    else map.set(anchor, [note]);
  }
  return map;
}

export function withNoteLink(links: LinkDto[], anchor: string, note: NoteDto): LinkDto[] {
  return links.some((l) => l.anchor === anchor && l.note.id === note.id) ? links : [{ anchor, note }, ...links];
}

export const withoutNoteLink = (links: LinkDto[], anchor: string, noteId: number): LinkDto[] => links.filter((l) => !(l.anchor === anchor && l.note.id === noteId));

export function linkedIds(map: ReadonlyMap<string, NoteDto[]>, anchor: string): number[] {
  const own = (map.get(anchor) ?? []).map((n) => n.id);
  const parsed = parseAnchor(anchor);
  return parsed?.kind === 'note' ? [parsed.id, ...own] : own;
}
