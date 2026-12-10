import { randomBytes } from 'node:crypto';
import { lockedIds } from '../access';
import { query, type Row } from '../db';
import { loadWishes, settleWishes } from '../eventColors';
import { editedTime } from '../events';
import { RepoError, loadFolders, setSetting } from '../repo';
import { addDays, dayKey, startOfDay } from '../time';
import type { GcalAccess, GcalDto, GcalErrorCode, GcalEventDto, GcalStatusDto, GcalSyncReportDto, GcalTestDto } from '../types';
import { createClient, errorCode, GcalError, type GcalClient, type GEvent, type GEventInput, type GList } from './client';
import { isHex } from '../color';
import { colorOf, DEFAULT_CALENDAR_COLOR, isColorId } from './colors';
import { readConfig } from './config';
import { colorIdOf, DEFAULT_MS, durationOf, eventKey, keyToTime, mirrorOf, noteKey, signature, slots, tagOf, toInsert, toTextPatch, toTimePatch, type NoteEvent } from './map';
import { mirrorEvents, mirrorOne, windowOf } from './mirror';

const PULL_TTL_MS = 50 * 1000;
const ERROR_BACKOFF_MS = 2 * 60 * 1000;
const LEASE_MS = 30 * 1000;
const BUDGET_MS = 6000;
const MAX_PAGES = 12;
const MAX_CHECKS = 20;
const NOTE_LIMIT = 5000;
const REJECTED = [400, 409, 413, 422];
const ACCESS: GcalAccess[] = ['owner', 'writer', 'reader', 'freeBusyReader'];

const KEY = {
  push: 'gcal.push',
  pull: 'gcal.pull',
  more: 'gcal.more',
  pulled: 'gcal.pulled_at',
  name: 'gcal.name',
  access: 'gcal.access',
  error: 'gcal.error',
  errorAt: 'gcal.error_at',
  lease: 'gcal.lease',
  rev: 'gcal.rev',
  calendar: 'gcal.calendar',
  instance: 'gcal.instance',
  color: 'gcal.color',
};

export { windowOf };

export interface PushNote extends NoteEvent {
  updatedAt: Date;
  folderId: number | null;
  wish?: string | null;
}

export interface Link {
  noteId: number;
  eventId: string;
  sig: string;
  startKey: string;
  colorId?: string | null;
}

export type Op = { kind: 'create'; note: PushNote } | { kind: 'update'; note: PushNote; link: Link; text: boolean; time: boolean; color?: boolean } | { kind: 'remove'; link: Link };

export type TimeMerge = { action: 'none' } | { action: 'adopt'; key: string } | { action: 'apply'; key: string } | { action: 'push' };

export function planPush(notes: PushNote[], links: Link[], today: Date): Op[] {
  const byNote = new Map(links.map((l) => [l.noteId, l]));
  const alive = new Set(notes.map((n) => n.id));
  const ops: Op[] = [];
  for (const note of notes) {
    const link = byNote.get(note.id);
    if (!link) {
      if (note.at.getTime() >= today.getTime()) ops.push({ kind: 'create', note });
      continue;
    }
    const text = signature(note.body) !== link.sig;
    const time = noteKey(note.at, note.hasTime) !== link.startKey;
    const color = note.wish !== undefined && note.wish !== (link.colorId ?? null);
    if (text || time || color) ops.push({ kind: 'update', note, link, text, time, ...(color ? { color } : {}) });
  }
  for (const link of links) if (!alive.has(link.noteId)) ops.push({ kind: 'remove', link });
  return ops;
}

export function mergeTime(p: { linkKey: string; googleKey: string | null; noteKey: string; googleUpdated: Date | null; noteUpdated: Date }): TimeMerge {
  if (!p.googleKey || p.googleKey === p.linkKey) return { action: 'none' };
  if (p.noteKey === p.linkKey) return { action: 'apply', key: p.googleKey };
  if (p.noteKey === p.googleKey) return { action: 'adopt', key: p.googleKey };
  return p.googleUpdated && p.googleUpdated.getTime() > p.noteUpdated.getTime() ? { action: 'apply', key: p.googleKey } : { action: 'push' };
}

const asDate = (v: unknown): Date => (v instanceof Date ? v : new Date(String(v)));

interface State {
  push: boolean;
  pull: boolean;
  more: boolean;
  pulledAt: number | null;
  errorAt: number | null;
  name: string | null;
  access: GcalAccess | null;
  error: GcalErrorCode | null;
  calendar: string | null;
  instance: string | null;
  rev: number;
}

async function readState(): Promise<State> {
  const rows = await query(`SELECT key, value FROM settings WHERE key LIKE 'gcal.%'`);
  const map = new Map(rows.map((r) => [String(r.key), String(r.value)]));
  const number = (key: string) => {
    const n = Number(map.get(key));
    return map.has(key) && Number.isFinite(n) && n > 0 ? n : null;
  };
  const access = map.get(KEY.access) as GcalAccess | undefined;
  return {
    push: map.get(KEY.push) === '1',
    pull: map.get(KEY.pull) === '1',
    more: map.get(KEY.more) === '1',
    pulledAt: number(KEY.pulled),
    errorAt: number(KEY.errorAt),
    name: map.get(KEY.name) || null,
    access: access && ACCESS.includes(access) ? access : null,
    error: (map.get(KEY.error) || null) as GcalErrorCode | null,
    calendar: map.get(KEY.calendar) || null,
    instance: map.get(KEY.instance) || null,
    rev: number(KEY.rev) ?? 0,
  };
}

const forget = (key: string) => query('DELETE FROM settings WHERE key = $1', [key]);

async function ensureInstance(state: State): Promise<string> {
  if (state.instance) return state.instance;
  await query('INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING', [KEY.instance, randomBytes(6).toString('hex')]);
  const rows = await query('SELECT value FROM settings WHERE key = $1', [KEY.instance]);
  return String(rows[0].value);
}

async function bindCalendar(state: State, calendarId: string): Promise<State> {
  if (state.calendar === calendarId) return state;
  if (state.calendar !== null) {
    await query('DELETE FROM gcal_links');
    await query('DELETE FROM gcal_events');
    for (const key of [KEY.pulled, KEY.name, KEY.access, KEY.error, KEY.errorAt, KEY.more]) await forget(key);
  }
  await setSetting(KEY.calendar, calendarId);
  return readState();
}

async function acquire(now: number): Promise<boolean> {
  const rows = await query(
    `INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value WHERE settings.value::bigint < $3::bigint RETURNING key`,
    [KEY.lease, String(now + LEASE_MS), String(now)],
  );
  return rows.length > 0;
}

const release = () => setSetting(KEY.lease, '0');

const bumpRev = () => query(`INSERT INTO settings (key, value) VALUES ($1, '1') ON CONFLICT (key) DO UPDATE SET value = (settings.value::bigint + 1)::text`, [KEY.rev]);

async function loadLinks(): Promise<Link[]> {
  const rows = await query('SELECT note_id, event_id, sig, start_key, color_id FROM gcal_links ORDER BY note_id');
  return rows.map((r) => ({ noteId: Number(r.note_id), eventId: String(r.event_id), sig: String(r.sig), startKey: String(r.start_key), colorId: r.color_id ? String(r.color_id) : null }));
}

async function saveLink(noteId: number, eventId: string, sig: string, startKey: string, colorId?: string | null): Promise<void> {
  await query(
    `INSERT INTO gcal_links (note_id, event_id, sig, start_key, color_id, synced_at) VALUES ($1, $2, $3, $4, $5, now())
     ON CONFLICT (note_id) DO UPDATE SET event_id = EXCLUDED.event_id, sig = EXCLUDED.sig, start_key = EXCLUDED.start_key,
       color_id = CASE WHEN $6::boolean THEN EXCLUDED.color_id ELSE gcal_links.color_id END, synced_at = now()`,
    [noteId, eventId, sig, startKey, colorId ?? null, colorId !== undefined],
  );
}

const dropLink = (noteId: number) => query('DELETE FROM gcal_links WHERE note_id = $1', [noteId]);

function toPushNote(r: Row): PushNote {
  return {
    id: Number(r.id),
    body: String(r.body),
    at: asDate(r.event_at),
    hasTime: Boolean(r.event_has_time),
    updatedAt: asDate(r.updated_at),
    folderId: r.folder_id === null ? null : Number(r.folder_id),
    ...(r.has_wish ? { wish: r.wish ? String(r.wish) : null } : {}),
  };
}

async function openFilter(): Promise<(n: PushNote) => boolean> {
  const hidden = lockedIds(await loadFolders(), new Set());
  return (n) => n.folderId === null || !hidden.has(n.folderId);
}

async function loadNotes(since: Date): Promise<PushNote[]> {
  const open = await openFilter();
  const rows = await query(
    `SELECT n.id, n.body, n.event_at, n.event_has_time, n.updated_at, n.folder_id, w.color_id AS wish, (w.note_id IS NOT NULL) AS has_wish
     FROM notes n LEFT JOIN event_colors w ON w.note_id = n.id
     WHERE n.event_at IS NOT NULL AND (n.event_at >= $1 OR n.id IN (SELECT note_id FROM gcal_links))
     ORDER BY n.event_at ASC, n.id ASC LIMIT ${NOTE_LIMIT}`,
    [since],
  );
  return rows.map(toPushNote).filter(open);
}

async function notesById(ids: number[]): Promise<Map<number, PushNote>> {
  if (ids.length === 0) return new Map();
  const open = await openFilter();
  const rows = await query(
    `SELECT n.id, n.body, n.event_at, n.event_has_time, n.updated_at, n.folder_id, w.color_id AS wish, (w.note_id IS NOT NULL) AS has_wish
     FROM notes n LEFT JOIN event_colors w ON w.note_id = n.id
     WHERE n.id = ANY($1::int[]) AND n.event_at IS NOT NULL`,
    [ids],
  );
  return new Map(rows.map(toPushNote).filter(open).map((n) => [n.id, n]));
}

async function applyKey(noteId: number, key: string): Promise<void> {
  const time = keyToTime(key);
  if (!time) return;
  await query('UPDATE notes SET event_at = $2, event_has_time = $3 WHERE id = $1', [noteId, time.at, time.hasTime]);
}

async function dropDate(noteId: number): Promise<void> {
  await query(
    `UPDATE notes SET
       event_at = NULL,
       event_has_time = false,
       folder_source = CASE WHEN folder_id = (SELECT id FROM folders WHERE key = 'eventos') THEN 'none' ELSE folder_source END,
       folder_id = CASE WHEN folder_id = (SELECT id FROM folders WHERE key = 'eventos') THEN NULL ELSE folder_id END
     WHERE id = $1`,
    [noteId],
  );
  await dropLink(noteId);
}

export type SyncReport = GcalSyncReportDto;

export interface SyncOptions {
  force?: boolean;
  due?: boolean;
  now?: Date;
  client?: GcalClient;
  budgetMs?: number;
  ttlMs?: number;
}

async function plan(now: Date): Promise<Op[]> {
  const today = startOfDay(now);
  const [notes, links] = await Promise.all([loadNotes(today), loadLinks()]);
  return planPush(notes, links, today);
}

async function fetchWindow(client: GcalClient, now: Date): Promise<{ items: GEvent[]; meta: GList; complete: boolean }> {
  const { from, to } = windowOf(now);
  const items: GEvent[] = [];
  let meta: GList | null = null;
  let token: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await client.list({ timeMin: from.toISOString(), timeMax: to.toISOString(), pageToken: token });
    meta ??= result;
    items.push(...result.items);
    token = result.nextPageToken;
    if (!token) break;
  }
  return { items, meta: meta ?? { items: [] }, complete: !token };
}

async function storeMirror(items: GEvent[], instance: string, complete: boolean): Promise<void> {
  const rows = items
    .filter((e) => tagOf(e, instance) === null)
    .map(mirrorOf)
    .filter((e): e is NonNullable<ReturnType<typeof mirrorOf>> => e !== null)
    .map((e) => ({
      id: e.id,
      title: e.title,
      start_at: e.start.toISOString(),
      end_at: e.end ? e.end.toISOString() : null,
      all_day: e.allDay,
      place: e.place,
      link: e.link,
      updated_at: e.updated ? e.updated.toISOString() : null,
      color_id: e.colorId,
    }));
  if (rows.length > 0) {
    await query(
      `INSERT INTO gcal_events (id, title, start_at, end_at, all_day, place, link, updated_at, color_id)
       SELECT x.id, x.title, x.start_at, x.end_at, x.all_day, x.place, x.link, x.updated_at, x.color_id
       FROM jsonb_to_recordset($1::jsonb) AS x(id text, title text, start_at timestamptz, end_at timestamptz, all_day boolean, place text, link text, updated_at timestamptz, color_id text)
       ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, start_at = EXCLUDED.start_at, end_at = EXCLUDED.end_at, all_day = EXCLUDED.all_day, place = EXCLUDED.place, link = EXCLUDED.link, updated_at = EXCLUDED.updated_at, color_id = EXCLUDED.color_id`,
      [JSON.stringify(rows)],
    );
  }
  if (complete) await query('DELETE FROM gcal_events WHERE id NOT IN (SELECT jsonb_array_elements_text($1::jsonb))', [JSON.stringify(rows.map((r) => r.id))]);
}

async function storeLinkColors(items: GEvent[], instance: string): Promise<void> {
  const rows = items.filter((e) => e.status !== 'cancelled' && tagOf(e, instance) !== null).map((e) => ({ event_id: e.id, color_id: colorIdOf(e) }));
  if (rows.length === 0) return;
  await query(
    `UPDATE gcal_links SET color_id = x.color_id
     FROM jsonb_to_recordset($1::jsonb) AS x(event_id text, color_id text)
     WHERE gcal_links.event_id = x.event_id AND gcal_links.color_id IS DISTINCT FROM x.color_id`,
    [JSON.stringify(rows)],
  );
}

async function reconcileLinked(client: GcalClient, now: Date, instance: string, items: GEvent[], complete: boolean, report: SyncReport): Promise<void> {
  const byNote = new Map((await loadLinks()).map((l) => [l.noteId, l]));
  const groups = new Map<number, GEvent[]>();
  for (const event of items) {
    const id = event.status === 'cancelled' ? null : tagOf(event, instance);
    if (id !== null) groups.set(id, [...(groups.get(id) ?? []), event]);
  }
  const notes = await notesById([...new Set([...byNote.keys(), ...groups.keys()])]);
  const present = new Set<string>();

  const settle = async (link: Link, note: PushNote, event: GEvent): Promise<void> => {
    const decision = mergeTime({
      linkKey: link.startKey,
      googleKey: eventKey(event),
      noteKey: noteKey(note.at, note.hasTime),
      googleUpdated: event.updated ? new Date(event.updated) : null,
      noteUpdated: note.updatedAt,
    });
    if (decision.action === 'apply') {
      await applyKey(note.id, decision.key);
      report.applied += 1;
    }
    if (decision.action === 'apply' || decision.action === 'adopt') {
      const next = { ...link, startKey: decision.key };
      await saveLink(next.noteId, next.eventId, next.sig, next.startKey);
      byNote.set(next.noteId, next);
    }
  };

  for (const [noteId, events] of groups) {
    const note = notes.get(noteId);
    const link = byNote.get(noteId);
    if (!note) {
      for (const event of events) {
        await client.remove(event.id);
        report.removed += 1;
      }
      if (link) {
        await dropLink(noteId);
        byNote.delete(noteId);
      }
      continue;
    }
    let keep: GEvent | null = link ? (events.find((e) => e.id === link.eventId) ?? (await client.get(link.eventId))) : null;
    let current = link;
    if (!keep) {
      keep = events[0];
      current = { noteId, eventId: keep.id, sig: signature(note.body), startKey: eventKey(keep) ?? noteKey(note.at, note.hasTime) };
      await saveLink(noteId, current.eventId, current.sig, current.startKey);
      byNote.set(noteId, current);
    }
    for (const extra of events.filter((e) => e.id !== keep.id)) {
      await client.remove(extra.id);
      report.removed += 1;
    }
    present.add(keep.id);
    await settle(current as Link, note, keep);
  }

  if (!complete) return;
  const { from, to } = windowOf(now);
  const missing = [...byNote.values()].filter((l) => {
    if (present.has(l.eventId) || !notes.has(l.noteId)) return false;
    const time = keyToTime(l.startKey);
    return time !== null && time.at.getTime() >= from.getTime() && time.at.getTime() < to.getTime();
  });
  for (const link of missing.slice(0, MAX_CHECKS)) {
    const event = await client.get(link.eventId);
    if (event) await settle(link, notes.get(link.noteId) as PushNote, event);
    else {
      await dropDate(link.noteId);
      report.applied += 1;
    }
  }
}

async function runPull(client: GcalClient, now: Date, instance: string, mode: { mirror: boolean; reconcile: boolean }, report: SyncReport): Promise<void> {
  const { items, meta, complete } = await fetchWindow(client, now);
  if (mode.mirror) await storeMirror(items, instance, complete);
  if (mode.reconcile) {
    await reconcileLinked(client, now, instance, items, complete, report);
    await storeLinkColors(items, instance);
  }
  await setSetting(KEY.pulled, String(now.getTime()));
  if (meta.summary) await setSetting(KEY.name, meta.summary);
  if (meta.accessRole) await setSetting(KEY.access, meta.accessRole);
  report.pulled = true;
}

async function recreate(client: GcalClient, note: PushNote, instance: string): Promise<void> {
  const event = await client.insert(toInsert(note, instance, note.wish));
  await saveLink(note.id, event.id, signature(note.body), noteKey(note.at, note.hasTime), note.wish);
}

async function apply(client: GcalClient, op: Op, instance: string, report: SyncReport): Promise<void> {
  if (op.kind === 'create') {
    await recreate(client, op.note, instance);
    report.created += 1;
    return;
  }
  if (op.kind === 'remove') {
    await client.remove(op.link.eventId);
    await dropLink(op.link.noteId);
    report.removed += 1;
    return;
  }
  const { note, link } = op;
  let key = link.startKey;
  const patch: GEventInput = {};
  if (op.time) {
    const current = await client.get(link.eventId);
    if (!current) {
      await recreate(client, note, instance);
      report.created += 1;
      return;
    }
    const decision = mergeTime({
      linkKey: link.startKey,
      googleKey: eventKey(current),
      noteKey: noteKey(note.at, note.hasTime),
      googleUpdated: current.updated ? new Date(current.updated) : null,
      noteUpdated: note.updatedAt,
    });
    if (decision.action === 'apply') {
      await applyKey(note.id, decision.key);
      key = decision.key;
      report.applied += 1;
    } else if (decision.action === 'adopt') key = decision.key;
    else {
      Object.assign(patch, toTimePatch(note, durationOf(current) ?? DEFAULT_MS));
      key = noteKey(note.at, note.hasTime);
    }
  }
  if (op.text) Object.assign(patch, toTextPatch(note));
  if (op.color) patch.colorId = note.wish ?? null;
  if (Object.keys(patch).length > 0 && !(await client.patch(link.eventId, patch))) {
    await recreate(client, note, instance);
    report.created += 1;
    return;
  }
  await saveLink(note.id, link.eventId, signature(note.body), key, op.color ? (note.wish ?? null) : undefined);
  report.updated += 1;
}

async function runPush(client: GcalClient, now: Date, instance: string, deadline: number, report: SyncReport): Promise<boolean> {
  for (const op of await plan(now)) {
    if (Date.now() > deadline) return false;
    try {
      await apply(client, op, instance, report);
    } catch (e) {
      if (!(e instanceof GcalError) || !REJECTED.includes(e.status)) throw e;
      report.skipped += 1;
      console.error(e.message);
    }
  }
  return true;
}

export async function sync(options: SyncOptions = {}): Promise<SyncReport> {
  const report: SyncReport = { ran: false, pulled: false, created: 0, updated: 0, removed: 0, applied: 0, skipped: 0, error: null };
  const config = readConfig();
  if (!config.ok) return report;
  let state = await readState();
  if (!state.push && !state.pull) return report;
  const now = options.now ?? new Date();
  state = await bindCalendar(state, config.config.calendarId);
  if (!options.force && state.error && state.errorAt && now.getTime() - state.errorAt < ERROR_BACKOFF_MS) return report;
  const stale = options.force === true || state.pulledAt === null || now.getTime() - state.pulledAt > (options.ttlMs ?? PULL_TTL_MS);
  if (options.due && !stale && !state.more) return report;
  if (!(await acquire(now.getTime()))) return report;
  report.ran = true;
  const instance = await ensureInstance(state);
  const client = options.client ?? createClient(config.config);
  const deadline = Date.now() + (options.budgetMs ?? BUDGET_MS);
  try {
    if (stale) await runPull(client, now, instance, { mirror: state.pull, reconcile: state.push }, report);
    if (state.push) {
      const finished = await runPush(client, now, instance, deadline, report);
      await settleWishes();
      if (!finished && !state.more) await setSetting(KEY.more, '1');
      if (finished && state.more) await forget(KEY.more);
    }
    if (state.error) {
      await forget(KEY.error);
      await forget(KEY.errorAt);
    }
  } catch (e) {
    report.error = errorCode(e);
    if (report.error === 'unknown') console.error(e);
    await setSetting(KEY.error, report.error);
    await setSetting(KEY.errorAt, String(now.getTime()));
  } finally {
    if (report.applied > 0) await bumpRev().catch(() => undefined);
    await release();
  }
  return report;
}

export async function configure(p: { push?: boolean; pull?: boolean; color?: string }): Promise<void> {
  if (p.pull === false) await query('DELETE FROM gcal_events');
  if (p.pull !== undefined) await setSetting(KEY.pull, p.pull ? '1' : '0');
  if (p.push !== undefined) await setSetting(KEY.push, p.push ? '1' : '0');
  if (p.color !== undefined && isHex(p.color)) await setSetting(KEY.color, p.color.toUpperCase());
  if (p.pull || p.push) await forget(KEY.pulled);
  await forget(KEY.error);
  await forget(KEY.errorAt);
}

export async function testConnection(client?: GcalClient): Promise<GcalTestDto> {
  const config = readConfig();
  if (!config.ok) return { ok: false, error: 'auth', calendarName: null, access: null };
  try {
    const result = await (client ?? createClient(config.config)).probe();
    const access = ACCESS.find((a) => a === result.accessRole) ?? null;
    return { ok: true, error: null, calendarName: result.summary ?? null, access };
  } catch (e) {
    return { ok: false, error: errorCode(e), calendarName: null, access: null };
  }
}

export async function status(now: Date = new Date()): Promise<GcalStatusDto> {
  const config = readConfig();
  const state = await readState();
  const base: GcalStatusDto = {
    configured: config.ok,
    issue: config.ok ? null : config.issue,
    email: config.ok ? config.config.email : config.email,
    calendarName: state.name,
    access: state.access,
    push: config.ok && state.push,
    pull: config.ok && state.pull,
    syncedAt: state.pulledAt ? new Date(state.pulledAt).toISOString() : null,
    error: config.ok ? state.error : null,
    toSend: 0,
    pending: 0,
    linked: [],
    rev: state.rev,
  };
  if (!config.ok) return base;
  const [ops, links] = await Promise.all([plan(now), loadLinks()]);
  return {
    ...base,
    toSend: ops.filter((o) => o.kind === 'create').length,
    pending: state.push ? ops.length : 0,
    linked: state.push ? links.map((l) => l.noteId) : [],
    rev: state.rev,
  };
}

export async function calendarColor(): Promise<string> {
  const rows = await query('SELECT value FROM settings WHERE key = $1', [KEY.color]);
  const value = rows.length > 0 ? String(rows[0].value) : '';
  return isHex(value) ? value.toUpperCase() : DEFAULT_CALENDAR_COLOR;
}

async function noteColors(push: boolean, fallback: string): Promise<Record<string, string>> {
  const colors: Record<string, string> = {};
  if (push) {
    const rows = await query('SELECT note_id, color_id FROM gcal_links');
    for (const r of rows) colors[String(r.note_id)] = colorOf(r.color_id ? String(r.color_id) : null, fallback);
  }
  for (const [id, wish] of await loadWishes()) {
    if (wish === null) delete colors[String(id)];
    else colors[String(id)] = colorOf(wish, fallback);
  }
  return colors;
}

export async function overview(now: Date = new Date()): Promise<GcalDto> {
  const [current, color] = await Promise.all([status(now), calendarColor()]);
  const [events, colors] = await Promise.all([current.pull ? mirrorEvents(now, color) : Promise.resolve([]), noteColors(current.push, color)]);
  return { status: current, events, calendarColor: color, noteColors: colors };
}

export interface MirrorEdit {
  title?: string;
  date?: string;
  time?: string | null;
  color?: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MIRROR_TITLE_MAX = 200;

export async function editMirror(id: string, edit: MirrorEdit, options: { client?: GcalClient } = {}): Promise<GcalEventDto> {
  const config = readConfig();
  const state = await readState();
  if (!config.ok || !state.push || (state.access !== 'owner' && state.access !== 'writer')) throw new RepoError('invalid', 'read only');
  const rows = await query('SELECT start_at, end_at, all_day FROM gcal_events WHERE id = $1', [id]);
  if (!rows[0]) throw new RepoError('not_found', 'event');
  const title = edit.title === undefined ? undefined : edit.title.replace(/\s+/g, ' ').trim().slice(0, MIRROR_TITLE_MAX);
  if (title === '') throw new RepoError('invalid', 'title');
  if (edit.color !== undefined && edit.color !== null && !isColorId(edit.color)) throw new RepoError('invalid', 'color');
  const start = asDate(rows[0].start_at);
  const end = rows[0].end_at ? asDate(rows[0].end_at) : null;
  const allDay = Boolean(rows[0].all_day);
  const patch: GEventInput = {};
  if (title !== undefined) patch.summary = title;
  if (edit.color !== undefined) patch.colorId = edit.color;
  if (edit.date !== undefined || edit.time !== undefined) {
    const when = editedTime(start.toISOString(), !allDay, edit);
    if (!when) throw new RepoError('invalid', 'when');
    if (when.hasTime) {
      const span = !allDay && end ? end.getTime() - start.getTime() : DEFAULT_MS;
      Object.assign(patch, slots(when.at, true, span > 0 ? span : DEFAULT_MS, true));
    } else {
      const days = allDay && end ? Math.max(1, Math.round((end.getTime() - start.getTime()) / DAY_MS)) : 1;
      const base = slots(when.at, false, DEFAULT_MS, true);
      patch.start = base.start;
      patch.end = { ...base.end, date: dayKey(addDays(when.at, days)) };
    }
  }
  try {
    const event = await (options.client ?? createClient(config.config)).patch(id, patch);
    if (!event) {
      await query('DELETE FROM gcal_events WHERE id = $1', [id]);
      throw new RepoError('not_found', 'event');
    }
    await storeMirror([event], await ensureInstance(state), false);
  } catch (e) {
    if (e instanceof GcalError) throw new RepoError('unreachable', errorCode(e));
    throw e;
  }
  const saved = await mirrorOne(id, await calendarColor());
  if (!saved) throw new RepoError('not_found', 'event');
  return saved;
}
