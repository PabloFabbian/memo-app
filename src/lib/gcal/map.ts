import { createHash } from 'node:crypto';
import { stripMarks } from '../format';
import { stripUrls } from '../text';
import { addDays, dayKey, fromLocal, toLocal } from '../time';
import type { GDate, GEvent, GEventInput } from './client';

export const TAG = 'mn';
export const INSTANCE_TAG = 'mi';
export const ZONE = 'America/Argentina/Buenos_Aires';
export const DEFAULT_MS = 60 * 60 * 1000;
const OFFSET = '-03:00';
const TITLE_MAX = 120;
const DETAIL_MAX = 8000;

const two = (n: number) => String(n).padStart(2, '0');

const MONTHS = 'enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre';
const DAYS = 'lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo';
const LEAD = '(?:\\b(?:para|desde|hasta|del|el)\\s+)?';

const WHEN: RegExp[] = [
  new RegExp(`${LEAD}\\b\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?\\b`, 'giu'),
  new RegExp(`${LEAD}\\b\\d{1,2}\\s+de\\s+(?:${MONTHS})(?:\\s+de\\s+\\d{4})?\\b`, 'giu'),
  /(?:\ba\s+las\s+)?\b\d{1,2}:\d{2}\b(?:\s*(?:hs|hrs|h|horas)\b)?/giu,
  /(?:\ba\s+las\s+)?\b\d{1,2}\s?(?:hs|hrs|h|horas|am|pm)\b/giu,
  /\ba\s+las\s+\d{1,2}\b/giu,
  new RegExp(`(?:\\b(?:para|desde|hasta|este|pr[oó]ximo|el)\\s+)?\\b(?:${DAYS})\\b`, 'giu'),
  /\bpasado\s+ma[ñn]ana\b/giu,
  /(?<!\b(?:la|esta|una|cada)\s)\bma[ñn]ana\b/giu,
  /\bhoy\b/giu,
  /\ben\s+\d{1,3}\s+d[ií]as?\b/giu,
];

const DANGLING = /(?:\s+(?:el|la|los|las|de|del|para|a|al|en|con|por|y|e|o|desde|hasta|este|esta))+$/iu;
const EDGES = /^[\s,.;:·\-–—|]+|[\s,.;:·\-–—|]+$/gu;

export function eventTitle(body: string): string {
  const line = stripUrls(stripMarks(body.split('\n').find((l) => l.trim() !== '') ?? '')).trim();
  let text = line;
  for (const pattern of WHEN) text = text.replace(pattern, ' ');
  text = text.replace(/\s+/g, ' ').replace(EDGES, '').replace(DANGLING, '').replace(EDGES, '').trim();
  const clean = /\p{L}/u.test(text) && text.length >= 2 ? text : line;
  const out = (clean || body.trim()).slice(0, TITLE_MAX).trim();
  return out || 'Evento';
}

export interface NoteEvent {
  id: number;
  body: string;
  at: Date;
  hasTime: boolean;
}

function detail(body: string, summary: string): string {
  const text = body.trim();
  return stripMarks(text) === summary ? '' : text.slice(0, DETAIL_MAX);
}

export function signature(body: string): string {
  const summary = eventTitle(body);
  return createHash('sha1').update(`${summary}\u0000${detail(body, summary)}`).digest('hex').slice(0, 16);
}

export function noteKey(at: Date, hasTime: boolean): string {
  return hasTime ? `T${at.toISOString()}` : `D${dayKey(at)}`;
}

export function eventKey(e: GEvent): string | null {
  const start = e.start;
  if (start?.dateTime) {
    const t = Date.parse(start.dateTime);
    return Number.isNaN(t) ? null : `T${new Date(t).toISOString()}`;
  }
  if (start?.date && /^\d{4}-\d{2}-\d{2}$/.test(start.date)) return `D${start.date}`;
  return null;
}

export function keyToTime(key: string): { at: Date; hasTime: boolean } | null {
  if (key.startsWith('D')) {
    const m = key.slice(1).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? { at: fromLocal(Number(m[1]), Number(m[2]), Number(m[3])), hasTime: false } : null;
  }
  if (key.startsWith('T')) {
    const at = new Date(key.slice(1));
    return Number.isNaN(at.getTime()) ? null : { at, hasTime: true };
  }
  return null;
}

export function offsetIso(date: Date): string {
  const p = toLocal(date);
  return `${p.y}-${two(p.m)}-${two(p.d)}T${two(p.hh)}:${two(p.mm)}:00${OFFSET}`;
}

export function slots(at: Date, hasTime: boolean, durationMs: number, clear: boolean): { start: GDate; end: GDate } {
  if (hasTime) {
    const extra = clear ? { date: null } : {};
    return {
      start: { dateTime: offsetIso(at), timeZone: ZONE, ...extra },
      end: { dateTime: offsetIso(new Date(at.getTime() + durationMs)), timeZone: ZONE, ...extra },
    };
  }
  const extra = clear ? { dateTime: null, timeZone: null } : {};
  return { start: { date: dayKey(at), ...extra }, end: { date: dayKey(addDays(at, 1)), ...extra } };
}

export function durationOf(e: GEvent): number | null {
  if (!e.start?.dateTime || !e.end?.dateTime) return null;
  const ms = Date.parse(e.end.dateTime) - Date.parse(e.start.dateTime);
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}

export function toInsert(n: NoteEvent, instance: string): GEventInput {
  const summary = eventTitle(n.body);
  const description = detail(n.body, summary);
  const { start, end } = slots(n.at, n.hasTime, DEFAULT_MS, false);
  return { summary, ...(description ? { description } : {}), start, end, extendedProperties: { private: { [TAG]: String(n.id), [INSTANCE_TAG]: instance } } };
}

export function toTextPatch(n: NoteEvent): GEventInput {
  const summary = eventTitle(n.body);
  return { summary, description: detail(n.body, summary) };
}

export function toTimePatch(n: NoteEvent, durationMs: number): GEventInput {
  return slots(n.at, n.hasTime, durationMs, true);
}

export function tagOf(e: GEvent, instance: string): number | null {
  const own = e.extendedProperties?.private;
  if (!own || own[INSTANCE_TAG] !== instance || e.recurringEventId) return null;
  const raw = own[TAG];
  const id = typeof raw === 'string' && /^\d{1,9}$/.test(raw) ? Number(raw) : null;
  return id !== null && id > 0 ? id : null;
}

export interface MirrorEvent {
  id: string;
  title: string;
  start: Date;
  end: Date | null;
  allDay: boolean;
  place: string | null;
  link: string | null;
  updated: Date | null;
}

function instant(d: GDate | undefined): { at: Date; allDay: boolean } | null {
  if (!d) return null;
  if (d.dateTime) {
    const at = new Date(d.dateTime);
    return Number.isNaN(at.getTime()) ? null : { at, allDay: false };
  }
  const m = d.date?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? { at: fromLocal(Number(m[1]), Number(m[2]), Number(m[3])), allDay: true } : null;
}

export function mirrorOf(e: GEvent): MirrorEvent | null {
  if (!e.id || e.status === 'cancelled' || e.eventType === 'workingLocation') return null;
  if (e.attendees?.some((a) => a.self && a.responseStatus === 'declined')) return null;
  const start = instant(e.start);
  if (!start) return null;
  const end = instant(e.end);
  const updated = e.updated ? new Date(e.updated) : null;
  const place = e.location?.split('\n')[0].trim().slice(0, 120) || null;
  return {
    id: e.id,
    title: (e.summary ?? '').replace(/\s+/g, ' ').trim().slice(0, 200) || '(Sin título)',
    start: start.at,
    end: end && end.at.getTime() > start.at.getTime() ? end.at : null,
    allDay: start.allDay,
    place,
    link: e.htmlLink && /^https:\/\//.test(e.htmlLink) ? e.htmlLink : null,
    updated: updated && !Number.isNaN(updated.getTime()) ? updated : null,
  };
}
