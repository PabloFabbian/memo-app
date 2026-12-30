import { mergeOrder } from './folderOrder';
import { folderMode, isAside, lockedIds, scopeIds, subtreeIds, type FolderAccessRow } from './access';
import { AUDIO_MAX_COUNT, audioBlobKind, cleanAudioName, isMainAudio, parseAudios, publicAudio } from './audios';
import { classify, customClientId, customCollectionId, customDisciplineId, type Classified } from './classify';
import { editedEvent, parseEvent, type EventEdit } from './events';
import { loadHabit } from './habitRepo';
import { isOnboarded } from './onboardingState';
import { loadSemana } from './semanaRepo';
import { setWish } from './eventColors';
import { cleanColor, cleanPayUrl, EXPENSE_LIMIT, EXPENSE_NAME_MAX, INCOME_SETTING, isCurrency, parseAmount, parseDay, type ExpenseDto, type ExpenseInput, type GastosDto } from './gastos';
import { REFLECTION_MAX } from './phrase';
import { GOAL_ORDER_SQL } from './goalOrder';
import { BRIEF_MAX, DEFAULT_PROMPT, normalizeDocText, parseHeldOn, PROMPT_SETTING, TEMPLATE_MAX, TRANSCRIPT_MAX, type DocBrief, type DocDto, type DocSummary, type PromptTemplateDto } from './proyectos';
import { isPlatform, METRIC_LIMIT, parseMetricDay, parseMetricValue } from './redes';
import { query, type Row } from './db';
import { hashPassword, verifyPassword } from './session';
import { clampText, escapeLike, extractUrls, normalize } from './text';
import { AUDIO_DIRECT_MAX_BYTES, AUDIO_MAX_BYTES, AUDIO_MAX_PARTS, AUDIO_UPLOAD_ID, cleanSong, composeSong, isEmptySong, parseSong, type SongFields } from './song';
import { cleanImageUrl, IMAGE_MAX_BYTES, IMAGE_TYPE, LINK_MAX, parseStoredLink, searchable, toPreview, type StoredLink } from './linkmeta';
import { isColorId } from './gcal/colors';
import { fetchPreview } from './preview';
import { anchorKey, LINKS_LIMIT, LINKS_PER_ANCHOR, parseAnchor } from './links';
import { addDays, dayKey, dayLabel, DAYS_SHORT, fromLocal, startOfDay, toLocal } from './time';
import type { GoalHistoryDay, GoalListDto, ObjetivosDto, CreateResult, FolderDto, FolderSource, HomeDto, HomeList, ImportsDto, LinkDto, MetricDto, NoteDto, NoteFilter, NotesPage, PickDto, Source, TodayDto } from './types';

export class RepoError extends Error {
  constructor(
    public code: 'locked' | 'not_found' | 'invalid' | 'conflict' | 'too_large' | 'unreachable',
    message: string,
  ) {
    super(message);
  }
}

const MAX_BODY = 20000;
const DEFAULT_COLOR = '#6B6B6B';
const GOAL_LISTS = ['diarios', 'materiales', 'sociales', 'anuales'];
const GOAL_PENDING_LIMIT = 100;
const GOAL_DONE_LIMIT = 6;
const PICKS_MAX = 12;
const HISTORY_DAYS = 60;
const HISTORY_ROWS = 600;

export interface FolderRow extends FolderAccessRow {
  key: string | null;
  name: string;
  color: string | null;
  position: number;
  passwordHash: string | null;
}

function toFolderRow(r: Row): FolderRow {
  return {
    id: Number(r.id),
    parentId: r.parent_id === null ? null : Number(r.parent_id),
    key: (r.key as string | null) ?? null,
    name: String(r.name),
    color: (r.color as string | null) ?? null,
    position: Number(r.position),
    passwordHash: (r.password_hash as string | null) ?? null,
    hasPassword: r.password_hash !== null,
  };
}

let foldersInflight: Promise<FolderRow[]> | null = null;

export function loadFolders(): Promise<FolderRow[]> {
  foldersInflight ??= query('SELECT id, parent_id, key, name, color, position, password_hash FROM folders ORDER BY position, id')
    .then((rows) => rows.map(toFolderRow))
    .finally(() => {
      foldersInflight = null;
    });
  return foldersInflight.then((list) => [...list]);
}

function effectiveColor(folders: Map<number, FolderRow>, id: number): string {
  let cursor: FolderRow | undefined = folders.get(id);
  for (let i = 0; cursor && i < 32; i += 1) {
    if (cursor.color) return cursor.color;
    cursor = cursor.parentId === null ? undefined : folders.get(cursor.parentId);
  }
  return DEFAULT_COLOR;
}

function inGoals(folders: FolderRow[], id: number | null): boolean {
  if (id === null) return false;
  const root = folders.find((f) => f.key === 'objetivos');
  return root !== undefined && subtreeIds(folders, root.id).includes(id);
}

const iso = (v: unknown): string => (v instanceof Date ? v : new Date(String(v))).toISOString();

export function toNote(r: Row): NoteDto {
  const audios = parseAudios(r.audios).map(publicAudio);
  return {
    id: Number(r.id),
    clientId: String(r.client_id),
    body: String(r.body),
    folderId: r.folder_id === null ? null : Number(r.folder_id),
    folderSource: String(r.folder_source) as FolderSource,
    source: String(r.source) as Source,
    isTask: Boolean(r.is_task),
    done: Boolean(r.done),
    eventAt: r.event_at ? iso(r.event_at) : null,
    eventHasTime: Boolean(r.event_has_time),
    hasAudio: audios.length > 0,
    audioSeconds: audios[0]?.seconds ?? null,
    audios,
    song: parseSong(r.song),
    link: toPreview(parseStoredLink(r.link), Number(r.id), Date.parse(iso(r.updated_at))),
    reflection: typeof r.reflection === 'string' ? r.reflection : '',
    reviewed: Boolean(r.reviewed),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
}

export const NOTE_COLUMNS =
  'id, client_id, body, folder_id, folder_source, source, is_task, done, event_at, event_has_time, audios, song, link, reflection, reviewed, created_at, updated_at';

const TRASH_COLUMNS =
  'id, client_id, body, body_norm, folder_id, folder_source, source, is_task, done, event_at, event_has_time, audios, song, link, reflection, reviewed, created_at, updated_at, import_batch';
const TRASH_TTL_MS = 10 * 60 * 1000;
const PURGE_EVERY_MS = 60 * 1000;
let lastPurge = 0;

export async function purgeTrash(force = false, now = Date.now()): Promise<void> {
  if (!force && now - lastPurge < PURGE_EVERY_MS) return;
  lastPurge = now;
  const cutoff = new Date(now - TRASH_TTL_MS);
  await query('DELETE FROM notes_trash WHERE deleted_at < $1', [cutoff]);
  await query(
    `DELETE FROM note_blobs b
     WHERE NOT EXISTS (SELECT 1 FROM notes n WHERE n.id = b.note_id) AND NOT EXISTS (SELECT 1 FROM notes_trash t WHERE t.id = b.note_id)`,
  );
  await query(
    `DELETE FROM album_songs a
     WHERE NOT EXISTS (SELECT 1 FROM notes n WHERE n.id = a.note_id) AND NOT EXISTS (SELECT 1 FROM notes_trash t WHERE t.id = a.note_id)`,
  );
  await query(
    `DELETE FROM consulta_items c
     WHERE NOT EXISTS (SELECT 1 FROM notes n WHERE n.id = c.note_id) AND NOT EXISTS (SELECT 1 FROM notes_trash t WHERE t.id = c.note_id)`,
  );
  await query('DELETE FROM note_entries WHERE deleted_at IS NOT NULL AND deleted_at < $1', [cutoff]);
  await query(
    `DELETE FROM note_entries e
     WHERE NOT EXISTS (SELECT 1 FROM notes n WHERE n.id = e.note_id) AND NOT EXISTS (SELECT 1 FROM notes_trash t WHERE t.id = e.note_id)`,
  );
  await query('DELETE FROM entry_blobs b WHERE NOT EXISTS (SELECT 1 FROM note_entries e WHERE e.id = b.entry_id)');
  await query(
    `DELETE FROM note_docs d
     WHERE NOT EXISTS (SELECT 1 FROM notes n WHERE n.id = d.note_id) AND NOT EXISTS (SELECT 1 FROM notes_trash t WHERE t.id = d.note_id)`,
  );
  await query(
    `DELETE FROM event_colors c
     WHERE NOT EXISTS (SELECT 1 FROM notes n WHERE n.id = c.note_id) AND NOT EXISTS (SELECT 1 FROM notes_trash t WHERE t.id = c.note_id)`,
  );
  await query(
    `DELETE FROM note_reminders r
     WHERE NOT EXISTS (SELECT 1 FROM notes n WHERE n.id = r.note_id) AND NOT EXISTS (SELECT 1 FROM notes_trash t WHERE t.id = r.note_id)`,
  );
  await query(
    `DELETE FROM note_links l
     WHERE (NOT EXISTS (SELECT 1 FROM notes n WHERE n.id = l.note_id) AND NOT EXISTS (SELECT 1 FROM notes_trash t WHERE t.id = l.note_id))
        OR (l.anchor LIKE 'note:%'
            AND NOT EXISTS (SELECT 1 FROM notes n WHERE 'note:' || n.id::text = l.anchor)
            AND NOT EXISTS (SELECT 1 FROM notes_trash t WHERE 'note:' || t.id::text = l.anchor))`,
  );
}

export async function listFolders(unlocked: ReadonlySet<number>): Promise<FolderDto[]> {
  const folders = await loadFolders();
  const byId = new Map(folders.map((f) => [f.id, f]));
  const locked = lockedIds(folders, unlocked);
  const collections = folders.filter((f) => f.key === null && f.parentId !== null && byId.get(f.parentId)?.key === 'links' && !locked.has(f.id)).map((f) => f.id);
  const [counts, dated, covers] = await Promise.all([
    query('SELECT folder_id, count(*)::int AS n FROM notes WHERE folder_id IS NOT NULL GROUP BY folder_id'),
    query('SELECT folder_id, count(*)::int AS n FROM notes WHERE event_at IS NOT NULL GROUP BY folder_id'),
    collections.length === 0
      ? Promise.resolve([] as Row[])
      : query(
          `SELECT DISTINCT ON (folder_id) id, folder_id, link, updated_at FROM notes
           WHERE folder_id = ANY($1::int[]) AND link->>'image' <> ''
           ORDER BY folder_id, created_at DESC, id DESC`,
          [collections],
        ),
    purgeTrash().catch(() => {}),
  ]);
  const direct = new Map(counts.map((r) => [Number(r.folder_id), Number(r.n)]));
  const cover = new Map(covers.map((r) => [Number(r.folder_id), toPreview(parseStoredLink(r.link), Number(r.id), Date.parse(iso(r.updated_at)))?.image ?? null]));
  const datedElsewhere = (own: Set<number>): number =>
    dated.reduce((sum, r) => {
      const id = r.folder_id === null ? null : Number(r.folder_id);
      return id !== null && (own.has(id) || locked.has(id)) ? sum : sum + Number(r.n);
    }, 0);
  return folders.map((f) => {
    const isLocked = locked.has(f.id);
    const subtree = scopeIds(folders, f.id);
    const inside = isLocked ? 0 : subtree.reduce((sum, id) => sum + (locked.has(id) ? 0 : (direct.get(id) ?? 0)), 0);
    const total = !isLocked && f.key === 'eventos' ? inside + datedElsewhere(new Set(subtree)) : inside;
    return {
      id: f.id,
      parentId: f.parentId,
      key: f.key,
      name: f.name,
      color: effectiveColor(byId, f.id),
      position: f.position,
      count: total,
      cover: cover.get(f.id) ?? null,
      hasPassword: f.hasPassword,
      locked: isLocked,
    };
  });
}

export type FolderScope = number | 'none' | null | undefined;

export interface ListParams {
  folderId?: FolderScope;
  q?: string;
  filter?: NoteFilter;
  cursor?: string | null;
  limit?: number;
  unlocked: ReadonlySet<number>;
}

function parseCursor(cursor: string | null | undefined): { at: Date; id: number } | null {
  if (!cursor) return null;
  const [at, id] = cursor.split('_');
  const date = new Date(at);
  const num = Number(id);
  return Number.isNaN(date.getTime()) || !Number.isInteger(num) ? null : { at: date, id: num };
}

function scopeClause(folders: FolderRow[], locked: Set<number>, folderId: FolderScope, bind: (v: unknown) => string): string | null {
  if (folderId === 'none') return 'folder_id IS NULL';
  if (folderId !== undefined && folderId !== null) {
    if (!folders.some((f) => f.id === folderId)) throw new RepoError('not_found', 'folder');
    if (locked.has(folderId)) throw new RepoError('locked', 'folder is locked');
    return `folder_id = ANY(${bind(scopeIds(folders, folderId).filter((id) => !locked.has(id)))}::int[])`;
  }
  if (locked.size > 0) return `(folder_id IS NULL OR NOT (folder_id = ANY(${bind([...locked])}::int[])))`;
  return null;
}

export interface Stats {
  total: number;
  unfiled: number;
  pending: number;
}

export async function stats(unlocked: ReadonlySet<number>, folderId?: FolderScope): Promise<Stats> {
  const folders = await loadFolders();
  const locked = lockedIds(folders, unlocked);
  const args: unknown[] = [];
  const bind = (v: unknown) => {
    args.push(v);
    return `$${args.length}`;
  };
  const scope = scopeClause(folders, locked, folderId, bind);
  const rows = await query(
    `SELECT count(*)::int AS total, (count(*) FILTER (WHERE folder_id IS NULL))::int AS unfiled, (count(*) FILTER (WHERE is_task AND NOT done))::int AS pending FROM notes ${scope ? 'WHERE ' + scope : ''}`,
    args,
  );
  return { total: Number(rows[0].total), unfiled: Number(rows[0].unfiled), pending: Number(rows[0].pending) };
}

export async function homeSummary(unlocked: ReadonlySet<number>, now: Date = new Date()): Promise<HomeDto> {
  const [, folders] = await Promise.all([carryOver(dayKey(now)), loadFolders()]);
  const locked = lockedIds(folders, unlocked);
  const visible = (key: string): number[] | null => {
    const root = folders.find((f) => f.key === key);
    return root && !locked.has(root.id) ? subtreeIds(folders, root.id).filter((id) => !locked.has(id)) : null;
  };
  const sessionScope = (): number[] | null => {
    const ids = visible('psicologa');
    const drafts = folders.find((f) => f.key === 'psicologa.mensajes');
    if (!ids || !drafts) return ids;
    const skip = new Set(subtreeIds(folders, drafts.id));
    return ids.filter((id) => !skip.has(id));
  };

  const nextSession = async (ids: number[] | null): Promise<NoteDto | null> => {
    if (ids === null) return null;
    const rows = await query(`SELECT ${NOTE_COLUMNS} FROM notes WHERE event_at IS NOT NULL AND event_at >= $1 AND folder_id = ANY($2::int[]) ORDER BY event_at ASC, id ASC LIMIT 1`, [now, ids]);
    return rows[0] ? toNote(rows[0]) : null;
  };

  const byId = new Map(folders.map((f) => [f.id, f]));
  const listFor = async (name: string): Promise<HomeList | null> => {
    const folder = folders.find((f) => f.key === `objetivos.${name}`);
    if (!folder || locked.has(folder.id)) return null;
    const args: unknown[] = [subtreeIds(folders, folder.id).filter((id) => !locked.has(id)), dayKey(now)];
    let scope = 'is_task = true AND folder_id = ANY($1::int[]) AND NOT EXISTS (SELECT 1 FROM goal_picks gp WHERE gp.day = $2::date AND gp.note_id = notes.id)';
    if (name === 'diarios') {
      args.push(startOfDay(now));
      scope += ' AND (done = false OR updated_at >= $3)';
    }
    const rows = await query(
      `SELECT ${NOTE_COLUMNS}, total, done_count FROM (
         SELECT *, (count(*) OVER ())::int AS total, (count(*) FILTER (WHERE done) OVER ())::int AS done_count,
                row_number() OVER (PARTITION BY done ORDER BY ${GOAL_ORDER_SQL}) AS slot
         FROM notes WHERE ${scope}
       ) goals
       WHERE (NOT done AND slot <= ${GOAL_PENDING_LIMIT}) OR (done AND slot <= ${GOAL_DONE_LIMIT})
       ORDER BY done ASC, ${GOAL_ORDER_SQL}`,
      args,
    );
    return {
      key: String(folder.key),
      folderId: folder.id,
      name: folder.name,
      color: effectiveColor(byId, folder.id),
      done: rows[0] ? Number(rows[0].done_count) : 0,
      total: rows[0] ? Number(rows[0].total) : 0,
      items: rows.map(toNote),
    };
  };

  const [session, found, today, habit, semana, onboarded] = await Promise.all([
    nextSession(sessionScope()),
    Promise.all(GOAL_LISTS.map(listFor)),
    loadToday(locked, now, false),
    loadHabit(),
    loadSemana(),
    isOnboarded(),
  ]);
  const lists = found.filter((l): l is HomeList => l !== null);
  const daily = lists.find((l) => l.key === 'objetivos.diarios');
  return { session, goals: { done: daily?.done ?? 0, total: daily?.total ?? 0 }, lists, today, habit, semana, onboarded };
}

async function carryOver(day: string): Promise<void> {
  await query(
    `WITH moved AS (
       UPDATE goal_picks SET moved = true
       WHERE day = (SELECT max(day) FROM goal_picks WHERE day < $1::date) AND done_at IS NULL AND moved = false
       RETURNING note_id, position, list_key, list_name, color
     )
     INSERT INTO goal_picks (day, note_id, position, body, list_key, list_name, color)
     SELECT $1::date, m.note_id, m.position, n.body, m.list_key, m.list_name, m.color
     FROM moved m JOIN notes n ON n.id = m.note_id AND n.is_task = true AND n.done = false
     ON CONFLICT (day, note_id) DO NOTHING`,
    [day],
  );
}

async function loadToday(locked: ReadonlySet<number>, now: Date, carry = true): Promise<TodayDto> {
  const day = dayKey(now);
  if (carry) await carryOver(day);
  const picks = await query('SELECT note_id, list_key, list_name, color, done_at FROM goal_picks WHERE day = $1::date ORDER BY position ASC, id ASC', [day]);
  if (picks.length === 0) return { day, picks: [] };
  const rows = await query(`SELECT ${NOTE_COLUMNS} FROM notes WHERE id = ANY($1::int[])`, [picks.map((r) => Number(r.note_id))]);
  const notes = new Map(rows.map((r) => [Number(r.id), toNote(r)]));
  const out: PickDto[] = [];
  for (const r of picks) {
    const note = notes.get(Number(r.note_id));
    if (!note || (note.folderId !== null && locked.has(note.folderId))) continue;
    out.push({ note, listKey: String(r.list_key), listName: String(r.list_name), color: String(r.color), doneAt: r.done_at ? iso(r.done_at) : null });
  }
  return { day, picks: out };
}

export async function todayPicks(unlocked: ReadonlySet<number>, now: Date = new Date()): Promise<TodayDto> {
  return loadToday(lockedIds(await loadFolders(), unlocked), now);
}

export async function pickGoal(noteId: number, unlocked: ReadonlySet<number>, now: Date = new Date()): Promise<TodayDto> {
  const folders = await loadFolders();
  const note = await assertNoteAccess(noteId, unlocked, folders);
  if (!note.isTask || note.done || !inGoals(folders, note.folderId)) throw new RepoError('invalid', 'note is not a pending goal');
  const byId = new Map(folders.map((f) => [f.id, f]));
  let list = byId.get(note.folderId ?? -1);
  let cursor = list;
  for (let i = 0; cursor && i < 32; i += 1) {
    if (cursor.key?.startsWith('objetivos.')) {
      list = cursor;
      break;
    }
    cursor = cursor.parentId === null ? undefined : byId.get(cursor.parentId);
  }
  if (!list) throw new RepoError('invalid', 'note is not a pending goal');
  const day = dayKey(now);
  await carryOver(day);
  const count = await query('SELECT count(*)::int AS n, COALESCE(max(position), -1)::int AS last FROM goal_picks WHERE day = $1::date', [day]);
  if (Number(count[0].n) >= PICKS_MAX) throw new RepoError('too_large', 'too many picks');
  await query(
    `INSERT INTO goal_picks (day, note_id, position, body, list_key, list_name, color)
     VALUES ($1::date, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (day, note_id) DO NOTHING`,
    [day, noteId, Number(count[0].last) + 1, note.body, list.key ?? '', list.name, effectiveColor(byId, list.id)],
  );
  return loadToday(lockedIds(folders, unlocked), now);
}

export async function unpickGoal(noteId: number, unlocked: ReadonlySet<number>, now: Date = new Date()): Promise<TodayDto> {
  const day = dayKey(now);
  await carryOver(day);
  const found = await query('SELECT done_at FROM goal_picks WHERE day = $1::date AND note_id = $2', [day, noteId]);
  if (found[0]?.done_at) throw new RepoError('conflict', 'goal is already done');
  await query('DELETE FROM goal_picks WHERE day = $1::date AND note_id = $2', [day, noteId]);
  return loadToday(lockedIds(await loadFolders(), unlocked), now);
}

export async function listNotes(params: ListParams): Promise<NotesPage> {
  const folders = await loadFolders();
  const locked = lockedIds(folders, params.unlocked);
  const limit = Math.min(Math.max(params.limit ?? 40, 1), 100);
  const where: string[] = [];
  const args: unknown[] = [];
  const bind = (value: unknown) => {
    args.push(value);
    return `$${args.length}`;
  };

  const scope = scopeClause(folders, locked, params.folderId, bind);
  const dated = typeof params.folderId === 'number' && !params.filter && folders.find((f) => f.id === params.folderId)?.key === 'eventos';
  if (scope && dated) {
    const open = locked.size > 0 ? ` AND (folder_id IS NULL OR NOT (folder_id = ANY(${bind([...locked])}::int[])))` : '';
    where.push(`(${scope} OR (event_at IS NOT NULL${open}))`);
  } else if (scope) where.push(scope);

  if (params.filter === 'tasks') where.push('is_task = true AND done = false');
  if (params.filter === 'events') where.push(`event_at IS NOT NULL AND event_at >= ${bind(new Date(Date.now() - 6 * 3600 * 1000))}`);

  const q = params.q ? normalize(params.q).trim() : '';
  if (q) {
    for (const word of q.split(/\s+/).slice(0, 6)) where.push(`body_norm LIKE ${bind('%' + escapeLike(word) + '%')}`);
  }

  const cursor = parseCursor(params.cursor);
  if (cursor && params.filter !== 'events') where.push(`(created_at, id) < (${bind(cursor.at)}, ${bind(cursor.id)})`);

  const order = params.filter === 'events' ? 'event_at ASC, id ASC' : 'created_at DESC, id DESC';
  let offset = '';
  if (params.filter === 'events' && params.cursor) {
    const n = Number(params.cursor);
    if (Number.isInteger(n) && n > 0) offset = ` OFFSET ${n}`;
  }

  const sql = `SELECT ${NOTE_COLUMNS} FROM notes ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order} LIMIT ${limit + 1}${offset}`;
  const rows = await query(sql, args);
  const page = rows.slice(0, limit).map(toNote);
  let next: string | null = null;
  if (rows.length > limit) {
    const last = page[page.length - 1];
    next = params.filter === 'events' ? String((Number(params.cursor) || 0) + limit) : `${last.createdAt}_${last.id}`;
  }
  return { notes: page, next };
}

export interface CreateParams {
  clientId: string;
  body: string;
  source: Source;
  createdAt?: Date;
  folderId?: number | null;
  importBatch?: string | null;
  song?: SongFields | null;
  unlocked: ReadonlySet<number>;
}

async function findByClientId(clientId: string): Promise<NoteDto | null> {
  const rows = await query(`SELECT ${NOTE_COLUMNS} FROM notes WHERE client_id = $1`, [clientId]);
  return rows[0] ? toNote(rows[0]) : null;
}

export async function createNote(p: CreateParams, preloaded?: FolderRow[]): Promise<CreateResult> {
  const song = p.song ? cleanSong({ ...p.song, cover: undefined }) : null;
  if (song && isEmptySong(song)) throw new RepoError('invalid', 'empty song');
  const body = song ? composeSong(song) : clampText(p.body.replace(/\r\n?/g, '\n').trim(), MAX_BODY);
  if (!body) throw new RepoError('invalid', 'empty body');
  if (!p.clientId || p.clientId.length > 120) throw new RepoError('invalid', 'client id');

  const folders = preloaded ?? (await loadFolders());
  const locked = lockedIds(folders, p.unlocked);
  const when = p.createdAt ?? new Date();
  const c: Classified = song ? { body, folderKey: 'musica', folderSource: 'auto', isTask: false, eventAt: null, eventHasTime: false } : classify(body, when);

  let folderId: number | null = null;
  let source: FolderSource = c.folderSource;
  if (p.folderId !== undefined && p.folderId !== null) {
    const target = folders.find((f) => f.id === p.folderId);
    if (!target) throw new RepoError('not_found', 'folder');
    if (locked.has(target.id)) throw new RepoError('locked', 'folder is locked');
    folderId = target.id;
    source = 'manual';
  } else {
    const custom = song ? null : (customDisciplineId(c, folders) ?? customClientId(c, folders) ?? customCollectionId(c, folders));
    if (custom !== null) {
      folderId = custom;
      if (source === 'none') source = 'auto';
    } else if (c.folderKey) {
      folderId = folders.find((f) => f.key === c.folderKey)?.id ?? null;
      if (folderId === null) source = 'none';
    }
  }

  const aside = folderId !== null && isAside(folders.find((f) => f.id === folderId)?.key);
  const mode = folderMode(folders, folderId);
  const task = aside || mode === 'plain' ? false : mode === 'task' || c.isTask || inGoals(folders, folderId);
  const rows = await query(
    `INSERT INTO notes (client_id, body, body_norm, folder_id, folder_source, source, is_task, event_at, event_has_time, audios, created_at, updated_at, import_batch, song)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'[]'::jsonb,$10,$10,$11,$12::jsonb)
     ON CONFLICT (client_id) DO NOTHING RETURNING ${NOTE_COLUMNS}`,
    [
      p.clientId,
      c.body,
      normalize(c.body),
      folderId,
      source,
      p.source,
      task,
      aside ? null : c.eventAt,
      aside ? false : c.eventHasTime,
      when,
      p.importBatch ?? null,
      song ? JSON.stringify(song) : null,
    ],
  );
  if (rows.length === 0) {
    const existing = await findByClientId(p.clientId);
    const hidden = existing && existing.folderId !== null && locked.has(existing.folderId);
    return { note: existing && !hidden ? existing : null, duplicate: true, hiddenIn: null };
  }
  const note = toNote(rows[0]);
  if (note.folderId !== null && locked.has(note.folderId)) {
    return { note: null, duplicate: false, hiddenIn: folders.find((f) => f.id === note.folderId)?.name ?? null };
  }
  return { note, duplicate: false, hiddenIn: null };
}

export interface LinkEdit {
  title: string;
  description: string;
  image?: string | null;
}

export interface UpdateParams {
  body?: string;
  folderId?: number | null;
  done?: boolean;
  isTask?: boolean;
  eventAt?: string | null;
  eventHasTime?: boolean;
  song?: SongFields;
  link?: LinkEdit;
  reflection?: string;
  reviewed?: boolean;
  now?: Date;
  unlocked: ReadonlySet<number>;
}

const searchText = (body: string, link: StoredLink | null, reflection: string): string => normalize([searchable(body, link), reflection].filter(Boolean).join('\n'));

export async function assertNoteAccess(id: number, unlocked: ReadonlySet<number>, folders: FolderRow[]): Promise<NoteDto> {
  const rows = await query(`SELECT ${NOTE_COLUMNS} FROM notes WHERE id = $1`, [id]);
  if (!rows[0]) throw new RepoError('not_found', 'note');
  const note = toNote(rows[0]);
  if (note.folderId !== null && lockedIds(folders, unlocked).has(note.folderId)) throw new RepoError('locked', 'folder is locked');
  return note;
}

async function storedLinkOf(id: number): Promise<StoredLink | null> {
  const rows = await query('SELECT link FROM notes WHERE id = $1', [id]);
  return parseStoredLink(rows[0]?.link);
}

const blankLink = (body: string): StoredLink => ({ url: extractUrls(body)[0] ?? '', title: '', description: '', image: '', at: new Date().toISOString() });

export async function updateNote(id: number, p: UpdateParams): Promise<NoteDto> {
  const folders = await loadFolders();
  const current = await assertNoteAccess(id, p.unlocked, folders);
  const sets: string[] = [];
  const args: unknown[] = [];
  const set = (column: string, value: unknown, cast = '') => {
    args.push(value);
    sets.push(`${column} = $${args.length}${cast}`);
  };

  let body = current.body;
  let bodyChanged = false;
  let reflection = current.reflection;
  let reflectionChanged = false;
  let link: StoredLink | null | undefined;
  let linkChanged = false;
  const stored = async () => (link === undefined ? (link = await storedLinkOf(id)) : link);

  if (p.song !== undefined) {
    const song = cleanSong({ ...p.song, cover: current.song?.cover });
    if (isEmptySong(song)) throw new RepoError('invalid', 'empty song');
    const composed = composeSong(song);
    set('body', composed);
    set('body_norm', normalize(composed));
    set('song', JSON.stringify(song), '::jsonb');
    set('event_at', null);
    set('event_has_time', false);
    set('is_task', false);
    set('done', false);
  } else if (p.body !== undefined) {
    const next = clampText(p.body.replace(/\r\n?/g, '\n').trim(), MAX_BODY);
    if (!next) throw new RepoError('invalid', 'empty body');
    body = next;
    bodyChanged = true;
    set('body', body);
    set('song', null, '::jsonb');
    if (p.eventAt === undefined) {
      const landing = p.folderId !== undefined ? p.folderId : current.folderId;
      const ev = landing !== null && isAside(folders.find((f) => f.id === landing)?.key) ? null : parseEvent(body, new Date());
      set('event_at', ev?.at ?? null);
      set('event_has_time', ev?.hasTime ?? false);
    }
    const before = await stored();
    if (before && before.url !== (extractUrls(body)[0] ?? '')) {
      if (before.image === 'local') await dropBlob(id, 'image');
      link = null;
      linkChanged = true;
      set('link', null, '::jsonb');
    }
  }
  if (p.link !== undefined) {
    const base = (await stored()) ?? blankLink(body);
    const next: StoredLink = { ...base, title: p.link.title.trim().slice(0, LINK_MAX.title), description: p.link.description.trim().slice(0, LINK_MAX.description) };
    if (p.link.image !== undefined) {
      next.image = p.link.image === null ? '' : cleanImageUrl(p.link.image);
      if (base.image === 'local') await dropBlob(id, 'image');
    }
    link = next;
    linkChanged = true;
    set('link', JSON.stringify(next), '::jsonb');
  }
  if (p.reflection !== undefined) {
    reflection = clampText(p.reflection.replace(/\r\n?/g, '\n').trim(), REFLECTION_MAX);
    reflectionChanged = reflection !== current.reflection;
    if (reflectionChanged) set('reflection', reflection);
  }
  if (p.reviewed !== undefined) set('reviewed', p.reviewed);
  if (p.song === undefined && (bodyChanged || linkChanged || reflectionChanged)) set('body_norm', searchText(body, link === undefined ? await stored() : link, reflection));
  if (p.folderId !== undefined) {
    if (p.folderId !== null) {
      const target = folders.find((f) => f.id === p.folderId);
      if (!target) throw new RepoError('not_found', 'folder');
      if (lockedIds(folders, p.unlocked).has(target.id)) throw new RepoError('locked', 'folder is locked');
      if (p.isTask === undefined) {
        const mode = folderMode(folders, target.id);
        if (mode === 'task' || inGoals(folders, target.id)) set('is_task', true);
        else if (mode === 'plain') {
          set('is_task', false);
          if (p.done === undefined) set('done', false);
        }
      }
    }
    set('folder_id', p.folderId);
    set('folder_source', 'manual');
  }
  if (p.done !== undefined) {
    set('done', p.done);
    if (p.done !== current.done) set('done_at', p.done ? (p.now ?? new Date()) : null);
  }
  if (p.isTask !== undefined) {
    set('is_task', p.isTask);
    if (!p.isTask) {
      set('done', false);
      set('done_at', null);
    }
  }
  if (p.eventAt !== undefined) {
    if (p.eventAt === null) {
      set('event_at', null);
      set('event_has_time', false);
    } else {
      const d = new Date(p.eventAt);
      if (Number.isNaN(d.getTime())) throw new RepoError('invalid', 'eventAt');
      set('event_at', d);
      set('event_has_time', p.eventHasTime ?? true);
    }
  }
  if (sets.length === 0) return current;
  set('updated_at', new Date());
  args.push(id);
  if (p.done !== undefined && p.done !== current.done) await carryOver(dayKey(p.now ?? new Date()));
  const rows = await query(`UPDATE notes SET ${sets.join(', ')} WHERE id = $${args.length} RETURNING ${NOTE_COLUMNS}`, args);
  const saved = toNote(rows[0]);
  if (p.done !== undefined && saved.done !== current.done) {
    const at = p.now ?? new Date();
    await query('UPDATE goal_picks SET done_at = $1, body = $2 WHERE day = $3::date AND note_id = $4', [saved.done ? at : null, saved.body, dayKey(at), id]);
    if (!saved.done) {
      await query(
        `UPDATE goal_picks SET done_at = NULL WHERE note_id = $1 AND done_at IS NOT NULL AND day = (SELECT max(day) FROM goal_picks WHERE note_id = $1 AND done_at IS NOT NULL)`,
        [id],
      );
    }
    if (saved.done && saved.isTask) await query('DELETE FROM note_reminders WHERE note_id = $1', [id]);
  }
  return saved;
}

export interface EventEditParams extends EventEdit {
  unlocked: ReadonlySet<number>;
}

export async function editEvent(id: number, p: EventEditParams): Promise<NoteDto> {
  const current = await assertNoteAccess(id, p.unlocked, await loadFolders());
  if (!current.eventAt) throw new RepoError('invalid', 'event');
  if (p.color !== undefined && p.color !== null && !isColorId(p.color)) throw new RepoError('invalid', 'color');
  const next = editedEvent({ body: current.body, eventAt: current.eventAt, eventHasTime: current.eventHasTime }, p);
  if (!next) throw new RepoError('invalid', 'event');
  const saved = next.moved || next.renamed ? await updateNote(id, { body: next.body, eventAt: next.at.toISOString(), eventHasTime: next.hasTime, unlocked: p.unlocked }) : current;
  if (p.color !== undefined) await setWish(id, p.color);
  return saved;
}

export async function deleteNote(id: number, unlocked: ReadonlySet<number>): Promise<void> {
  await assertNoteAccess(id, unlocked, await loadFolders());
  await query(
    `WITH gone AS (DELETE FROM notes WHERE id = $1 RETURNING ${TRASH_COLUMNS})
     INSERT INTO notes_trash (${TRASH_COLUMNS}) SELECT ${TRASH_COLUMNS} FROM gone ON CONFLICT (id) DO NOTHING`,
    [id],
  );
  await purgeTrash().catch(() => {});
}

export async function restoreNote(id: number, unlocked: ReadonlySet<number>): Promise<NoteDto> {
  const folders = await loadFolders();
  const held = await query('SELECT folder_id FROM notes_trash WHERE id = $1', [id]);
  if (!held[0]) throw new RepoError('not_found', 'note');
  const folderId = held[0].folder_id === null ? null : Number(held[0].folder_id);
  if (folderId !== null && lockedIds(folders, unlocked).has(folderId)) throw new RepoError('locked', 'folder is locked');
  const pick = TRASH_COLUMNS.split(', ')
    .map((c) => (c === 'folder_id' ? '(SELECT f.id FROM folders f WHERE f.id = t.folder_id)' : `t.${c}`))
    .join(', ');
  const rows = await query(`INSERT INTO notes (${TRASH_COLUMNS}) SELECT ${pick} FROM notes_trash t WHERE t.id = $1 ON CONFLICT DO NOTHING RETURNING ${NOTE_COLUMNS}`, [id]);
  if (!rows[0]) throw new RepoError('conflict', 'note exists');
  await query('DELETE FROM notes_trash WHERE id = $1', [id]);
  return toNote(rows[0]);
}

type BlobKind = 'image' | `audio:${number}`;

async function putBlob(id: number, kind: BlobKind, mime: string, data: Buffer): Promise<void> {
  await query(
    `INSERT INTO note_blobs (note_id, kind, mime, size, data) VALUES ($1, $2, $3, $4, decode($5, 'base64'))
     ON CONFLICT (note_id, kind) DO UPDATE SET mime = EXCLUDED.mime, size = EXCLUDED.size, data = EXCLUDED.data, created_at = now()`,
    [id, kind, mime, data.length, data.toString('base64')],
  );
}

async function dropBlob(id: number, kind: BlobKind): Promise<void> {
  await query('DELETE FROM note_blobs WHERE note_id = $1 AND kind = $2', [id, kind]);
}

export async function readBlobRange(id: number, kind: BlobKind, start: number, end: number): Promise<Buffer | null> {
  const rows = await query(
    `SELECT encode(substring(data FROM $3::int FOR $4::int), 'base64') AS chunk FROM note_blobs WHERE note_id = $1 AND kind = $2`,
    [id, kind, start + 1, end - start + 1],
  );
  return rows[0] ? Buffer.from(String(rows[0].chunk), 'base64') : null;
}

export type AudioSource = { kind: 'telegram'; fileId: string } | { kind: 'local'; audioId: number; mime: string; size: number };

export async function getAudio(id: number, audioId: number | null, unlocked: ReadonlySet<number>): Promise<AudioSource | null> {
  const folders = await loadFolders();
  const rows = await query('SELECT folder_id, audios FROM notes WHERE id = $1', [id]);
  if (!rows[0]) return null;
  const folderId = rows[0].folder_id === null ? null : Number(rows[0].folder_id);
  if (folderId !== null && lockedIds(folders, unlocked).has(folderId)) throw new RepoError('locked', 'folder is locked');
  const audios = parseAudios(rows[0].audios);
  const audio = audioId === null ? audios[0] : audios.find((a) => a.id === audioId);
  if (!audio) return null;
  if (audio.fileId) return { kind: 'telegram', fileId: audio.fileId };
  const blob = await query('SELECT mime, size FROM note_blobs WHERE note_id = $1 AND kind = $2', [id, audioBlobKind(audio.id)]);
  return blob[0] ? { kind: 'local', audioId: audio.id, mime: String(blob[0].mime), size: Number(blob[0].size) } : null;
}

const AUDIO_TYPE = /^(audio\/[a-z0-9.+-]+|video\/(webm|mp4)|application\/ogg)$/;

const clampSeconds = (seconds: number | null): number | null => (seconds !== null && Number.isFinite(seconds) ? Math.min(Math.max(Math.round(seconds), 0), 86400) : null);

async function reserveAudio(id: number, audio: { name: string; seconds: number | null; size: number; mime: string }): Promise<{ note: NoteDto; audioId: number }> {
  const entry = `jsonb_build_array(jsonb_build_object(
       'id', (SELECT COALESCE(max((e->>'id')::int), 0) + 1 FROM jsonb_array_elements(audios) AS e),
       'name', $2::text, 'seconds', $3::int, 'size', $4::int, 'mime', $5::text, 'fileId', NULL::text))`;
  const rows = await query(
    `UPDATE notes SET audios = ${isMainAudio(audio.name) ? `${entry} || audios` : `audios || ${entry}`},
       updated_at = now()
     WHERE id = $1 AND jsonb_array_length(audios) < ${AUDIO_MAX_COUNT}
     RETURNING ${NOTE_COLUMNS}`,
    [id, audio.name, audio.seconds, audio.size, audio.mime],
  );
  if (!rows[0]) throw new RepoError('conflict', 'too many audios');
  const note = toNote(rows[0]);
  return { note, audioId: Math.max(...note.audios.map((a) => a.id)) };
}

async function dropEntry(id: number, audioId: number): Promise<NoteDto | null> {
  const rows = await query(
    `UPDATE notes SET audios = (
       SELECT COALESCE(jsonb_agg(e.value ORDER BY e.ordinality), '[]'::jsonb)
       FROM jsonb_array_elements(audios) WITH ORDINALITY AS e(value, ordinality)
       WHERE (e.value->>'id')::int <> $2),
       updated_at = now()
     WHERE id = $1 AND audios @> jsonb_build_array(jsonb_build_object('id', $2::int))
     RETURNING ${NOTE_COLUMNS}`,
    [id, audioId],
  );
  return rows[0] ? toNote(rows[0]) : null;
}

export async function saveAudio(id: number, mime: string, data: Buffer, seconds: number | null, name: string, unlocked: ReadonlySet<number>): Promise<NoteDto> {
  const type = mime.split(';')[0].trim().toLowerCase();
  if (!AUDIO_TYPE.test(type)) throw new RepoError('invalid', 'audio type');
  if (data.length === 0) throw new RepoError('invalid', 'empty audio');
  if (data.length > AUDIO_DIRECT_MAX_BYTES) throw new RepoError('too_large', 'audio too large');
  await assertNoteAccess(id, unlocked, await loadFolders());
  const { note, audioId } = await reserveAudio(id, { name: cleanAudioName(name), seconds: clampSeconds(seconds), size: data.length, mime: type });
  try {
    await putBlob(id, audioBlobKind(audioId), type, data);
  } catch (error) {
    await dropEntry(id, audioId);
    throw error;
  }
  return note;
}

const STALE_PARTS = '6 hours';

export async function saveAudioPart(id: number, upload: string, part: number, data: Buffer, unlocked: ReadonlySet<number>): Promise<void> {
  if (!AUDIO_UPLOAD_ID.test(upload)) throw new RepoError('invalid', 'upload id');
  if (!Number.isInteger(part) || part < 0 || part >= AUDIO_MAX_PARTS) throw new RepoError('invalid', 'part number');
  if (data.length === 0) throw new RepoError('invalid', 'empty part');
  if (data.length > AUDIO_DIRECT_MAX_BYTES) throw new RepoError('too_large', 'part too large');
  await assertNoteAccess(id, unlocked, await loadFolders());
  await query(`DELETE FROM audio_parts WHERE created_at < now() - interval '${STALE_PARTS}'`);
  await query(
    `INSERT INTO audio_parts (upload_id, part, note_id, data) VALUES ($1, $2, $3, decode($4, 'base64'))
     ON CONFLICT (upload_id, part) DO UPDATE SET note_id = EXCLUDED.note_id, data = EXCLUDED.data, created_at = now()`,
    [upload, part, id, data.toString('base64')],
  );
}

export interface FinishAudio {
  upload: string;
  parts: number;
  size: number;
  mime: string;
  seconds: number | null;
  name: string;
}

export async function finishAudio(id: number, f: FinishAudio, unlocked: ReadonlySet<number>): Promise<NoteDto> {
  const type = f.mime.split(';')[0].trim().toLowerCase();
  if (!AUDIO_UPLOAD_ID.test(f.upload)) throw new RepoError('invalid', 'upload id');
  if (!AUDIO_TYPE.test(type)) throw new RepoError('invalid', 'audio type');
  if (!Number.isInteger(f.parts) || f.parts < 1 || f.parts > AUDIO_MAX_PARTS) throw new RepoError('invalid', 'part count');
  if (!Number.isInteger(f.size) || f.size < 1) throw new RepoError('invalid', 'empty audio');
  if (f.size > AUDIO_MAX_BYTES) throw new RepoError('too_large', 'audio too large');
  await assertNoteAccess(id, unlocked, await loadFolders());
  const found = await query(
    `SELECT count(*)::int AS n, coalesce(sum(length(data)), 0)::bigint AS size, coalesce(min(part), -1)::int AS first, coalesce(max(part), -1)::int AS last
     FROM audio_parts WHERE upload_id = $1 AND note_id = $2`,
    [f.upload, id],
  );
  const have = found[0];
  if (!have || Number(have.n) !== f.parts || Number(have.first) !== 0 || Number(have.last) !== f.parts - 1 || Number(have.size) !== f.size) throw new RepoError('invalid', 'incomplete upload');
  const { note, audioId } = await reserveAudio(id, { name: cleanAudioName(f.name), seconds: clampSeconds(f.seconds), size: f.size, mime: type });
  try {
    const stored = await query(
      `INSERT INTO note_blobs (note_id, kind, mime, size, data)
       SELECT $2::int, $5::text, $3::text, $4::int, string_agg(data, ''::bytea ORDER BY part) FROM audio_parts WHERE upload_id = $1 AND note_id = $2::int
       ON CONFLICT (note_id, kind) DO UPDATE SET mime = EXCLUDED.mime, size = EXCLUDED.size, data = EXCLUDED.data, created_at = now()
       RETURNING size`,
      [f.upload, id, type, f.size, audioBlobKind(audioId)],
    );
    if (!stored[0]) throw new RepoError('invalid', 'incomplete upload');
  } catch (error) {
    await dropEntry(id, audioId);
    throw error;
  }
  await query('DELETE FROM audio_parts WHERE upload_id = $1', [f.upload]);
  return note;
}

export async function renameAudio(id: number, audioId: number, name: string, unlocked: ReadonlySet<number>): Promise<NoteDto> {
  await assertNoteAccess(id, unlocked, await loadFolders());
  const clean = cleanAudioName(name);
  const rows = await query(
    `UPDATE notes SET audios = (
       SELECT COALESCE(jsonb_agg(CASE WHEN (e.value->>'id')::int = $2 THEN jsonb_set(e.value, '{name}', to_jsonb($3::text)) ELSE e.value END
         ORDER BY CASE WHEN $4::boolean AND (e.value->>'id')::int = $2 THEN 0 ELSE 1 END, e.ordinality), '[]'::jsonb)
       FROM jsonb_array_elements(audios) WITH ORDINALITY AS e(value, ordinality)),
       updated_at = now()
     WHERE id = $1 AND audios @> jsonb_build_array(jsonb_build_object('id', $2::int))
     RETURNING ${NOTE_COLUMNS}`,
    [id, audioId, clean, isMainAudio(clean)],
  );
  if (!rows[0]) throw new RepoError('not_found', 'audio');
  return toNote(rows[0]);
}

export async function reorderAudios(id: number, order: number[], unlocked: ReadonlySet<number>): Promise<NoteDto> {
  await assertNoteAccess(id, unlocked, await loadFolders());
  if (order.length === 0 || order.length > AUDIO_MAX_COUNT || new Set(order).size !== order.length || order.some((n) => !Number.isInteger(n) || n <= 0)) throw new RepoError('invalid', 'order');
  const rows = await query(
    `UPDATE notes SET audios = (
       SELECT COALESCE(jsonb_agg(e.value ORDER BY COALESCE(array_position($2::int[], (e.value->>'id')::int), 2147483647), e.ordinality), '[]'::jsonb)
       FROM jsonb_array_elements(audios) WITH ORDINALITY AS e(value, ordinality))
     WHERE id = $1
     RETURNING ${NOTE_COLUMNS}`,
    [id, order],
  );
  if (!rows[0]) throw new RepoError('not_found', 'audio');
  return toNote(rows[0]);
}

export async function removeAudio(id: number, audioId: number, unlocked: ReadonlySet<number>): Promise<NoteDto> {
  await assertNoteAccess(id, unlocked, await loadFolders());
  const note = await dropEntry(id, audioId);
  if (!note) throw new RepoError('not_found', 'audio');
  await dropBlob(id, audioBlobKind(audioId));
  return note;
}

export async function saveImage(id: number, mime: string, data: Buffer, unlocked: ReadonlySet<number>): Promise<NoteDto> {
  const type = mime.split(';')[0].trim().toLowerCase();
  if (!IMAGE_TYPE.test(type)) throw new RepoError('invalid', 'image type');
  if (data.length === 0) throw new RepoError('invalid', 'empty image');
  if (data.length > IMAGE_MAX_BYTES) throw new RepoError('too_large', 'image too large');
  const note = await assertNoteAccess(id, unlocked, await loadFolders());
  if (note.song) {
    await putBlob(id, 'image', type, data);
    const rows = await query(`UPDATE notes SET song = $2::jsonb, updated_at = now() WHERE id = $1 RETURNING ${NOTE_COLUMNS}`, [id, JSON.stringify({ ...note.song, cover: new Date().toISOString() })]);
    return toNote(rows[0]);
  }
  const base = (await storedLinkOf(id)) ?? blankLink(note.body);
  await putBlob(id, 'image', type, data);
  const rows = await query(`UPDATE notes SET link = $2::jsonb, updated_at = now() WHERE id = $1 RETURNING ${NOTE_COLUMNS}`, [id, JSON.stringify({ ...base, image: 'local' })]);
  return toNote(rows[0]);
}

export async function removeSongCover(id: number, unlocked: ReadonlySet<number>): Promise<NoteDto> {
  const note = await assertNoteAccess(id, unlocked, await loadFolders());
  if (!note.song) throw new RepoError('invalid', 'not a song');
  await dropBlob(id, 'image');
  const { cover: _cover, ...rest } = note.song;
  const rows = await query(`UPDATE notes SET song = $2::jsonb, updated_at = now() WHERE id = $1 RETURNING ${NOTE_COLUMNS}`, [id, JSON.stringify(rest)]);
  return toNote(rows[0]);
}

export async function getImage(id: number, unlocked: ReadonlySet<number>): Promise<{ mime: string; size: number } | null> {
  const folders = await loadFolders();
  const rows = await query(
    `SELECT n.folder_id, b.mime, b.size FROM notes n JOIN note_blobs b ON b.note_id = n.id AND b.kind = 'image' WHERE n.id = $1`,
    [id],
  );
  if (!rows[0]) return null;
  const folderId = rows[0].folder_id === null ? null : Number(rows[0].folder_id);
  if (folderId !== null && lockedIds(folders, unlocked).has(folderId)) throw new RepoError('locked', 'folder is locked');
  return { mime: String(rows[0].mime), size: Number(rows[0].size) };
}

export async function previewNote(id: number, force: boolean, unlocked: ReadonlySet<number>): Promise<NoteDto> {
  const note = await assertNoteAccess(id, unlocked, await loadFolders());
  if (note.link && !force) return note;
  const url = extractUrls(note.body)[0];
  if (!url) throw new RepoError('invalid', 'no link');
  let found = { title: '', description: '', image: '' };
  try {
    found = await fetchPreview(url);
  } catch {
    if (force) throw new RepoError('unreachable', 'could not read the page');
  }
  if ((await storedLinkOf(id))?.image === 'local') await dropBlob(id, 'image');
  const next: StoredLink = { url, ...found, at: new Date().toISOString() };
  const rows = await query(`UPDATE notes SET link = $2::jsonb, body_norm = $3 WHERE id = $1 RETURNING ${NOTE_COLUMNS}`, [id, JSON.stringify(next), searchText(note.body, next, note.reflection)]);
  return toNote(rows[0]);
}

export interface CreateFolderParams {
  name: string;
  parentId?: number | null;
  color?: string | null;
  password?: string | null;
  unlocked: ReadonlySet<number>;
}

const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export async function createFolder(p: CreateFolderParams): Promise<{ id: number; protected: boolean }> {
  const name = p.name.trim().slice(0, 60);
  if (!name) throw new RepoError('invalid', 'name');
  if (p.color && !COLOR_RE.test(p.color)) throw new RepoError('invalid', 'color');
  if (p.password !== undefined && p.password !== null && p.password !== '' && p.password.length < 4) throw new RepoError('invalid', 'password too short');
  const folders = await loadFolders();
  if (p.parentId !== undefined && p.parentId !== null) {
    if (!folders.some((f) => f.id === p.parentId)) throw new RepoError('not_found', 'parent');
    if (lockedIds(folders, p.unlocked).has(p.parentId)) throw new RepoError('locked', 'parent is locked');
  }
  const position = folders.reduce((max, f) => Math.max(max, f.position), 0) + 1;
  const hash = p.password ? hashPassword(p.password) : null;
  const rows = await query('INSERT INTO folders (parent_id, name, color, position, password_hash) VALUES ($1,$2,$3,$4,$5) RETURNING id', [
    p.parentId ?? null,
    name,
    p.color ?? null,
    position,
    hash,
  ]);
  return { id: Number(rows[0].id), protected: hash !== null };
}

export async function reorderRoots(ids: unknown): Promise<void> {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 200 || !ids.every((x) => Number.isInteger(x))) throw new RepoError('invalid', 'ids');
  const folders = await loadFolders();
  const roots = folders.filter((f) => f.parentId === null).map((f) => f.id);
  const next = mergeOrder(roots, ids as number[]);
  if (!next) throw new RepoError('invalid', 'ids');
  await query('UPDATE folders SET position = v.pos FROM unnest($1::int[], $2::int[]) AS v(id, pos) WHERE folders.id = v.id', [next, next.map((_, i) => i + 1)]);
}

export interface UpdateFolderParams {
  name?: string;
  color?: string | null;
  parentId?: number | null;
  unlocked: ReadonlySet<number>;
}

export async function updateFolder(id: number, p: UpdateFolderParams): Promise<void> {
  const folders = await loadFolders();
  if (!folders.some((f) => f.id === id)) throw new RepoError('not_found', 'folder');
  const locked = lockedIds(folders, p.unlocked);
  if (locked.has(id)) throw new RepoError('locked', 'folder is locked');
  const sets: string[] = [];
  const args: unknown[] = [];
  const set = (column: string, value: unknown) => {
    args.push(value);
    sets.push(`${column} = $${args.length}`);
  };
  if (p.name !== undefined) {
    const name = p.name.trim().slice(0, 60);
    if (!name) throw new RepoError('invalid', 'name');
    set('name', name);
  }
  if (p.color !== undefined) {
    if (p.color !== null && !COLOR_RE.test(p.color)) throw new RepoError('invalid', 'color');
    set('color', p.color);
  }
  if (p.parentId !== undefined) {
    if (p.parentId !== null) {
      if (!folders.some((f) => f.id === p.parentId)) throw new RepoError('not_found', 'parent');
      if (subtreeIds(folders, id).includes(p.parentId)) throw new RepoError('invalid', 'cycle');
      if (locked.has(p.parentId)) throw new RepoError('locked', 'parent is locked');
    }
    set('parent_id', p.parentId);
  }
  if (sets.length === 0) return;
  args.push(id);
  await query(`UPDATE folders SET ${sets.join(', ')} WHERE id = $${args.length}`, args);
}

export async function deleteFolder(id: number, unlocked: ReadonlySet<number>): Promise<void> {
  const folders = await loadFolders();
  const target = folders.find((f) => f.id === id);
  if (!target) throw new RepoError('not_found', 'folder');
  if (lockedIds(folders, unlocked).has(id)) throw new RepoError('locked', 'folder is locked');
  const parent = target.key === null && target.parentId !== null ? folders.find((f) => f.id === target.parentId) : undefined;
  if (parent?.key === 'links') {
    const open = subtreeIds(folders, id).filter((fid) => !folders.find((f) => f.id === fid)?.hasPassword);
    await query('UPDATE notes SET folder_id = $1 WHERE folder_id = ANY($2::int[])', [parent.id, open]);
  }
  await query('DELETE FROM folders WHERE id = $1', [id]);
}

export async function checkFolderPassword(id: number, password: string): Promise<boolean> {
  const rows = await query('SELECT password_hash FROM folders WHERE id = $1', [id]);
  if (!rows[0]) throw new RepoError('not_found', 'folder');
  const hash = rows[0].password_hash as string | null;
  if (!hash) throw new RepoError('invalid', 'folder has no password');
  return verifyPassword(password, hash);
}

export async function upcomingEvents(now: Date, horizonHours: number, unlocked: ReadonlySet<number>): Promise<NoteDto[]> {
  const page = await listNotes({ filter: 'events', limit: 100, unlocked });
  const end = now.getTime() + horizonHours * 3600 * 1000;
  return page.notes.filter((n) => n.eventAt && new Date(n.eventAt).getTime() <= end && new Date(n.eventAt).getTime() >= now.getTime() - 3600 * 1000);
}

export async function pendingTasks(limit: number, unlocked: ReadonlySet<number>): Promise<NoteDto[]> {
  return (await listNotes({ filter: 'tasks', limit, unlocked })).notes;
}

export async function folderName(id: number | null): Promise<string | null> {
  if (id === null) return null;
  const folders = await loadFolders();
  const byId = new Map(folders.map((f) => [f.id, f]));
  const parts: string[] = [];
  let cursor = byId.get(id);
  for (let i = 0; cursor && i < 8; i += 1) {
    parts.unshift(cursor.name);
    cursor = cursor.parentId === null ? undefined : byId.get(cursor.parentId);
  }
  return parts.length ? parts.join(' › ') : null;
}

export async function getSetting(key: string): Promise<string | null> {
  const rows = await query('SELECT value FROM settings WHERE key = $1', [key]);
  return rows[0] ? String(rows[0].value) : null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await query('INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [key, value]);
}

export interface ImportItem {
  clientId: string;
  body: string;
  createdAt: Date;
}

export async function importNotes(
  items: ImportItem[],
  unlocked: ReadonlySet<number>,
  batch: string | null = null,
): Promise<{ created: number; duplicates: number; hidden: number }> {
  let created = 0;
  let duplicates = 0;
  let hidden = 0;
  const folders = await loadFolders();
  for (const item of items) {
    try {
      const r = await createNote({ clientId: item.clientId, body: item.body, source: 'whatsapp', createdAt: item.createdAt, importBatch: batch, unlocked }, folders);
      if (r.duplicate) duplicates += 1;
      else {
        created += 1;
        if (r.hiddenIn) hidden += 1;
      }
    } catch (e) {
      if (!(e instanceof RepoError && e.code === 'invalid')) throw e;
    }
  }
  return { created, duplicates, hidden };
}

export async function listImports(unlocked: ReadonlySet<number>): Promise<ImportsDto> {
  const locked = lockedIds(await loadFolders(), unlocked);
  const args: unknown[] = [];
  let visible = '';
  if (locked.size > 0) {
    args.push([...locked]);
    visible = 'AND (folder_id IS NULL OR NOT (folder_id = ANY($1::int[])))';
  }
  const rows = await query(
    `SELECT import_batch AS name, count(*)::int AS n, min(created_at) AS first_at, max(created_at) AS last_at
     FROM notes WHERE source = 'whatsapp' ${visible} GROUP BY import_batch ORDER BY max(created_at) DESC`,
    args,
  );
  const batches = rows
    .filter((r) => r.name !== null)
    .map((r) => ({ name: String(r.name), count: Number(r.n), first: iso(r.first_at), last: iso(r.last_at) }));
  const legacy = Number(rows.find((r) => r.name === null)?.n ?? 0);
  return { batches, legacy };
}

export async function deleteImports(
  target: { batch: string } | { legacy: true },
  unlocked: ReadonlySet<number>,
): Promise<{ deleted: number; skipped: number }> {
  const locked = lockedIds(await loadFolders(), unlocked);
  const args: unknown[] = [];
  let where = `source = 'whatsapp' AND import_batch IS NULL`;
  if ('batch' in target) {
    args.push(target.batch);
    where = `source = 'whatsapp' AND import_batch = $1`;
  }
  let skipped = 0;
  let removable = where;
  if (locked.size > 0) {
    args.push([...locked]);
    const idx = `$${args.length}::int[]`;
    skipped = Number((await query(`SELECT count(*)::int AS n FROM notes WHERE ${where} AND folder_id = ANY(${idx})`, args))[0].n);
    removable = `${where} AND (folder_id IS NULL OR NOT (folder_id = ANY(${idx})))`;
  }
  const rows = await query(`WITH gone AS (DELETE FROM notes WHERE ${removable} RETURNING 1) SELECT count(*)::int AS n FROM gone`, args);
  return { deleted: Number(rows[0].n), skipped };
}

const METRIC_COLUMNS = `id, platform, to_char(day, 'YYYY-MM-DD') AS day_key, value`;

function toMetric(r: Row): MetricDto {
  return { id: Number(r.id), platform: String(r.platform) as MetricDto['platform'], day: String(r.day_key), value: Number(r.value) };
}

async function assertSeguimiento(unlocked: ReadonlySet<number>): Promise<void> {
  const folders = await loadFolders();
  const folder = folders.find((f) => f.key === 'redes.seguimiento');
  if (!folder) throw new RepoError('not_found', 'folder');
  if (lockedIds(folders, unlocked).has(folder.id)) throw new RepoError('locked', 'folder is locked');
}

export async function listMetrics(unlocked: ReadonlySet<number>): Promise<MetricDto[]> {
  await assertSeguimiento(unlocked);
  const rows = await query(
    `SELECT ${METRIC_COLUMNS} FROM (SELECT * FROM redes_metrics ORDER BY day DESC, id DESC LIMIT ${METRIC_LIMIT}) m ORDER BY day ASC, id ASC`,
  );
  return rows.map(toMetric);
}

export interface AddMetricParams {
  platform: unknown;
  value: unknown;
  day?: unknown;
  unlocked: ReadonlySet<number>;
}

export async function addMetric(p: AddMetricParams, now: Date = new Date()): Promise<MetricDto[]> {
  await assertSeguimiento(p.unlocked);
  if (!isPlatform(p.platform)) throw new RepoError('invalid', 'platform');
  const value = parseMetricValue(p.value);
  if (value === null) throw new RepoError('invalid', 'value');
  const day = p.day === undefined || p.day === null || p.day === '' ? dayKey(now) : parseMetricDay(p.day);
  if (day === null) throw new RepoError('invalid', 'day');
  await query(
    `INSERT INTO redes_metrics (platform, day, value) VALUES ($1, $2::date, $3)
     ON CONFLICT (platform, day) DO UPDATE SET value = EXCLUDED.value, created_at = now()`,
    [p.platform, day, value],
  );
  return listMetrics(p.unlocked);
}

export async function deleteMetric(id: number, unlocked: ReadonlySet<number>): Promise<MetricDto[]> {
  await assertSeguimiento(unlocked);
  const rows = await query('DELETE FROM redes_metrics WHERE id = $1 RETURNING id', [id]);
  if (!rows[0]) throw new RepoError('not_found', 'metric');
  return listMetrics(unlocked);
}

function toDoc(r: Row): DocDto {
  return {
    noteId: Number(r.note_id),
    transcript: String(r.transcript),
    sideA: String(r.side_a),
    sideB: String(r.side_b),
    heldOn: r.held_key === null || r.held_key === undefined ? null : String(r.held_key),
    updatedAt: r.updated_at ? iso(r.updated_at) : null,
  };
}

const DOC_COLUMNS = `note_id, transcript, side_a, side_b, to_char(held_on, 'YYYY-MM-DD') AS held_key, updated_at`;

async function readDoc(id: number): Promise<DocDto> {
  const rows = await query(`SELECT ${DOC_COLUMNS} FROM note_docs WHERE note_id = $1`, [id]);
  return rows[0] ? toDoc(rows[0]) : { noteId: id, transcript: '', sideA: '', sideB: '', heldOn: null, updatedAt: null };
}

export async function getDoc(id: number, unlocked: ReadonlySet<number>): Promise<{ note: NoteDto; doc: DocDto }> {
  const note = await assertNoteAccess(id, unlocked, await loadFolders());
  return { note, doc: await readDoc(id) };
}

export interface SaveDocParams {
  transcript?: unknown;
  sideA?: unknown;
  sideB?: unknown;
  heldOn?: unknown;
  unlocked: ReadonlySet<number>;
}

function docText(value: unknown, max: number, field: string): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new RepoError('invalid', field);
  const text = normalizeDocText(value);
  if (text.length > max) throw new RepoError('too_large', field);
  return text;
}

export async function saveDoc(id: number, p: SaveDocParams): Promise<DocDto> {
  await assertNoteAccess(id, p.unlocked, await loadFolders());
  const fields: [string, unknown][] = [];
  const transcript = docText(p.transcript, TRANSCRIPT_MAX, 'transcript');
  if (transcript !== undefined) fields.push(['transcript', transcript]);
  const sideA = docText(p.sideA, BRIEF_MAX, 'sideA');
  if (sideA !== undefined) fields.push(['side_a', sideA]);
  const sideB = docText(p.sideB, BRIEF_MAX, 'sideB');
  if (sideB !== undefined) fields.push(['side_b', sideB]);
  if (p.heldOn !== undefined) {
    if (p.heldOn === null) fields.push(['held_on', null]);
    else {
      const day = parseHeldOn(p.heldOn);
      if (day === null) throw new RepoError('invalid', 'heldOn');
      fields.push(['held_on', day]);
    }
  }
  if (fields.length === 0) return readDoc(id);
  const args: unknown[] = [id];
  const sets = fields.map(([column, value]) => {
    args.push(value);
    return `${column} = $${args.length}${column === 'held_on' ? '::date' : ''}`;
  });
  await query('INSERT INTO note_docs (note_id) VALUES ($1) ON CONFLICT (note_id) DO NOTHING', [id]);
  const rows = await query(`UPDATE note_docs SET ${sets.join(', ')}, updated_at = now() WHERE note_id = $1 RETURNING ${DOC_COLUMNS}`, args);
  return toDoc(rows[0]);
}

const DOC_LIST_LIMIT = 1000;
const BRIEF_LIST_LIMIT = 100;

export async function listDocs(folderId: number, unlocked: ReadonlySet<number>, briefs: boolean): Promise<(DocSummary | DocBrief)[]> {
  const folders = await loadFolders();
  if (!folders.some((f) => f.id === folderId)) throw new RepoError('not_found', 'folder');
  const locked = lockedIds(folders, unlocked);
  if (locked.has(folderId)) throw new RepoError('locked', 'folder is locked');
  const ids = subtreeIds(folders, folderId).filter((id) => !locked.has(id));
  const brief = briefs ? ", COALESCE(d.side_a, '') AS side_a, COALESCE(d.side_b, '') AS side_b" : '';
  const rows = await query(
    `SELECT n.id, n.folder_id, split_part(n.body, E'\n', 1) AS title,
            to_char(COALESCE(d.held_on, ((n.created_at AT TIME ZONE 'UTC') - interval '3 hours')::date), 'YYYY-MM-DD') AS day_key,
            COALESCE(length(d.transcript), 0)::int AS chars,
            (COALESCE(d.side_a, '') <> '' OR COALESCE(d.side_b, '') <> '') AS has_brief${brief}
     FROM notes n LEFT JOIN note_docs d ON d.note_id = n.id
     WHERE n.folder_id = ANY($1::int[])
     ORDER BY day_key DESC, n.id DESC
     LIMIT ${briefs ? BRIEF_LIST_LIMIT : DOC_LIST_LIMIT}`,
    [ids],
  );
  return rows.map((r) => {
    const base: DocSummary = {
      noteId: Number(r.id),
      folderId: r.folder_id === null ? null : Number(r.folder_id),
      title: String(r.title),
      date: String(r.day_key),
      transcriptChars: Number(r.chars),
      hasBrief: Boolean(r.has_brief),
    };
    return briefs ? { ...base, sideA: String(r.side_a), sideB: String(r.side_b) } : base;
  });
}

export async function getPromptTemplate(): Promise<PromptTemplateDto> {
  const saved = await getSetting(PROMPT_SETTING);
  return saved && saved.trim() ? { template: saved, custom: true } : { template: DEFAULT_PROMPT, custom: false };
}

export async function savePromptTemplate(value: unknown): Promise<PromptTemplateDto> {
  if (typeof value !== 'string') throw new RepoError('invalid', 'template');
  const text = normalizeDocText(value).trim();
  if (text.length > TEMPLATE_MAX) throw new RepoError('too_large', 'template');
  await setSetting(PROMPT_SETTING, text === DEFAULT_PROMPT.trim() ? '' : text);
  return getPromptTemplate();
}

export async function reorderGoals(folderId: number, ids: unknown, unlocked: ReadonlySet<number>): Promise<void> {
  if (!Array.isArray(ids) || ids.length > 1000 || !ids.every((x) => Number.isInteger(x))) throw new RepoError('invalid', 'ids');
  const folders = await loadFolders();
  const folder = folders.find((f) => f.id === folderId);
  if (!folder || !String(folder.key ?? '').startsWith('objetivos.')) throw new RepoError('not_found', 'folder');
  if (lockedIds(folders, unlocked).has(folderId)) throw new RepoError('locked', 'folder is locked');
  const scope = subtreeIds(folders, folderId).filter((id) => !lockedIds(folders, unlocked).has(id));
  const rows = await query(`SELECT id FROM notes WHERE is_task = true AND done = false AND folder_id = ANY($1::int[]) ORDER BY ${GOAL_ORDER_SQL}`, [scope]);
  const current = rows.map((r) => Number(r.id));
  const valid = new Set(current);
  const head = [...new Set(ids as number[])].filter((id) => valid.has(id));
  const final = [...head, ...current.filter((id) => !head.includes(id))];
  if (final.length === 0) return;
  await query(
    `UPDATE notes SET goal_pos = u.pos::int FROM (SELECT t.id, (t.ord - 1) AS pos FROM unnest($1::int[]) WITH ORDINALITY AS t(id, ord)) u WHERE notes.id = u.id`,
    [final],
  );
}

export async function songOrder(unlocked: ReadonlySet<number>): Promise<number[]> {
  const folders = await loadFolders();
  const root = folders.find((f) => f.key === 'musica');
  if (!root || lockedIds(folders, unlocked).has(root.id)) return [];
  const scope = subtreeIds(folders, root.id).filter((id) => !lockedIds(folders, unlocked).has(id));
  const rows = await query(`SELECT id FROM notes WHERE song_pos IS NOT NULL AND folder_id = ANY($1::int[]) ORDER BY song_pos ASC, id ASC`, [scope]);
  return rows.map((r) => Number(r.id));
}

export async function reorderSongs(ids: unknown, unlocked: ReadonlySet<number>): Promise<void> {
  if (!Array.isArray(ids) || ids.length > 5000 || !ids.every((x) => Number.isInteger(x))) throw new RepoError('invalid', 'ids');
  const folders = await loadFolders();
  const root = folders.find((f) => f.key === 'musica');
  if (!root) throw new RepoError('not_found', 'folder');
  if (lockedIds(folders, unlocked).has(root.id)) throw new RepoError('locked', 'folder is locked');
  const scope = subtreeIds(folders, root.id).filter((id) => !lockedIds(folders, unlocked).has(id));
  const rows = await query(`SELECT id FROM notes WHERE folder_id = ANY($1::int[])`, [scope]);
  const valid = new Set(rows.map((r) => Number(r.id)));
  const final = [...new Set(ids as number[])].filter((id) => valid.has(id));
  if (final.length === 0) return;
  await query(
    `UPDATE notes SET song_pos = u.pos::int FROM (SELECT t.id, (t.ord - 1) AS pos FROM unnest($1::int[]) WITH ORDINALITY AS t(id, ord)) u WHERE notes.id = u.id`,
    [final],
  );
}

const GOAL_ORDER = ['diarios', 'semanales', 'mensuales', 'anuales', 'materiales', 'sociales', 'extras'];
const GOAL_ITEMS_LIMIT = 200;
const STREAK_WINDOW_DAYS = 90;

export async function objetivos(unlocked: ReadonlySet<number>, now: Date = new Date()): Promise<ObjetivosDto> {
  const folders = await loadFolders();
  const locked = lockedIds(folders, unlocked);
  const byId = new Map(folders.map((f) => [f.id, f]));
  const today = startOfDay(now);

  const lists: GoalListDto[] = [];
  let dailyIds: number[] = [];
  const goalIds: number[] = [];
  for (const name of GOAL_ORDER) {
    const folder = folders.find((f) => f.key === `objetivos.${name}`);
    if (!folder || locked.has(folder.id)) continue;
    const ids = subtreeIds(folders, folder.id).filter((id) => !locked.has(id));
    if (name === 'diarios') dailyIds = ids;
    goalIds.push(...ids);
    const args: unknown[] = [ids];
    let scope = 'is_task = true AND folder_id = ANY($1::int[])';
    if (name === 'diarios') {
      args.push(today);
      scope += ' AND (done = false OR updated_at >= $2)';
    }
    const rows = await query(
      `SELECT ${NOTE_COLUMNS}, (count(*) OVER ())::int AS total, (count(*) FILTER (WHERE done) OVER ())::int AS done_count
       FROM notes WHERE ${scope} ORDER BY done ASC, ${GOAL_ORDER_SQL} LIMIT ${GOAL_ITEMS_LIMIT}`,
      args,
    );
    lists.push({
      key: String(folder.key),
      folderId: folder.id,
      name: folder.name,
      color: effectiveColor(byId, folder.id),
      done: rows[0] ? Number(rows[0].done_count) : 0,
      total: rows[0] ? Number(rows[0].total) : 0,
      items: rows.map(toNote),
    });
  }

  const perDay = new Map<string, number>();
  if (dailyIds.length > 0) {
    const since = addDays(today, -STREAK_WINDOW_DAYS);
    const rows = await query('SELECT updated_at FROM notes WHERE is_task = true AND done = true AND folder_id = ANY($1::int[]) AND updated_at >= $2', [dailyIds, since]);
    for (const r of rows) {
      const key = dayKey(new Date(String(r.updated_at instanceof Date ? r.updated_at.toISOString() : r.updated_at)));
      perDay.set(key, (perDay.get(key) ?? 0) + 1);
    }
  }
  const week = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i - 6);
    return { day: dayKey(d), label: DAYS_SHORT[toLocal(d).dow].slice(0, 1).toUpperCase(), done: perDay.get(dayKey(d)) ?? 0, today: i === 6 };
  });
  let streak = 0;
  let cursor = (perDay.get(dayKey(today)) ?? 0) > 0 ? today : addDays(today, -1);
  while ((perDay.get(dayKey(cursor)) ?? 0) > 0 && streak < STREAK_WINDOW_DAYS) {
    streak += 1;
    cursor = addDays(cursor, -1);
  }
  const picks = await loadToday(locked, new Date(now));
  const since = dayKey(addDays(today, -HISTORY_DAYS));
  const past = await query(
    `SELECT day::text AS day, note_id, body, list_name, color, done_at FROM goal_picks WHERE day >= $1::date AND day <= $2::date ORDER BY day DESC, position ASC, id ASC LIMIT ${HISTORY_ROWS}`,
    [since, dayKey(today)],
  );
  const days = new Map<string, GoalHistoryDay>();
  const pickedDone = new Set<string>();
  for (const r of past) {
    const key = String(r.day).slice(0, 10);
    const entry = days.get(key) ?? { day: key, label: '', done: 0, total: 0, complete: false, items: [] };
    const done = r.done_at !== null && r.done_at !== undefined;
    entry.total += 1;
    if (done) entry.done += 1;
    entry.items.push({ noteId: Number(r.note_id), body: String(r.body), listName: String(r.list_name), color: String(r.color), done });
    days.set(key, entry);
    if (done) pickedDone.add(`${key}:${r.note_id}`);
  }
  if (goalIds.length > 0) {
    const finished = await query(
      `SELECT id, body, folder_id, done_at FROM notes WHERE is_task = true AND done = true AND done_at >= $1 AND folder_id = ANY($2::int[]) ORDER BY done_at DESC LIMIT ${HISTORY_ROWS}`,
      [addDays(today, -HISTORY_DAYS), goalIds],
    );
    for (const r of finished) {
      const key = dayKey(new Date(String(r.done_at instanceof Date ? r.done_at.toISOString() : r.done_at)));
      if (pickedDone.has(`${key}:${r.id}`)) continue;
      const folder = byId.get(Number(r.folder_id));
      const entry = days.get(key) ?? { day: key, label: '', done: 0, total: 0, complete: false, items: [] };
      entry.total += 1;
      entry.done += 1;
      entry.items.push({ noteId: Number(r.id), body: String(r.body), listName: folder?.name ?? '', color: effectiveColor(byId, Number(r.folder_id)), done: true });
      days.set(key, entry);
    }
  }
  const history = [...days.values()]
    .filter((d) => d.done > 0)
    .map((d) => {
      const [y, m, dd] = d.day.split('-').map(Number);
      return { ...d, label: dayLabel(fromLocal(y, m, dd), now), complete: d.done === d.total };
    });
  return { lists, week, streak, today: picks, history, completed: history.filter((d) => d.complete).length };
}

function toExpense(r: Row): ExpenseDto {
  return {
    id: Number(r.id),
    name: String(r.name),
    amount: Number(r.amount),
    currency: isCurrency(r.currency) ? r.currency : 'ARS',
    day: r.day === null ? null : Number(r.day),
    url: String(r.url),
    color: String(r.color),
    paused: Boolean(r.paused),
    paidMonth: String(r.paid_month ?? ''),
  };
}

async function assertGastos(unlocked: ReadonlySet<number>): Promise<void> {
  const folders = await loadFolders();
  const folder = folders.find((f) => f.key === 'gastos');
  if (!folder) throw new RepoError('not_found', 'folder');
  if (lockedIds(folders, unlocked).has(folder.id)) throw new RepoError('locked', 'folder is locked');
}

async function readGastos(): Promise<GastosDto> {
  const rows = await query('SELECT id, name, amount, currency, day, url, color, paused, paid_month FROM expenses ORDER BY id ASC');
  const stored = await getSetting(INCOME_SETTING);
  const income = stored === null ? null : parseAmount(stored);
  return { expenses: rows.map(toExpense), income: income !== null && income > 0 ? income : null };
}

export async function listGastos(unlocked: ReadonlySet<number>): Promise<GastosDto> {
  await assertGastos(unlocked);
  return readGastos();
}

function expenseInput(raw: Record<string, unknown>, base: ExpenseInput | null): ExpenseInput {
  const name = raw.name === undefined && base ? base.name : typeof raw.name === 'string' ? raw.name.trim().replace(/\s+/g, ' ') : '';
  if (name === '' || name.length > EXPENSE_NAME_MAX) throw new RepoError('invalid', 'name');
  const amount = raw.amount === undefined && base ? base.amount : parseAmount(raw.amount);
  if (amount === null) throw new RepoError('invalid', 'amount');
  const currency = raw.currency === undefined && base ? base.currency : raw.currency;
  if (!isCurrency(currency)) throw new RepoError('invalid', 'currency');
  const day = raw.day === undefined && base ? base.day : parseDay(raw.day);
  if (day === undefined) throw new RepoError('invalid', 'day');
  const url = raw.url === undefined && base ? base.url : cleanPayUrl(raw.url);
  if (url === null) throw new RepoError('invalid', 'url');
  const color = raw.color === undefined && base ? base.color : cleanColor(raw.color);
  if (color === null) throw new RepoError('invalid', 'color');
  const paused = raw.paused === undefined && base ? base.paused : raw.paused === true;
  return { name, amount, currency, day, url, color, paused };
}

export async function createExpense(raw: Record<string, unknown>, unlocked: ReadonlySet<number>): Promise<GastosDto> {
  await assertGastos(unlocked);
  const input = expenseInput(raw, null);
  const count = await query('SELECT count(*)::int AS n FROM expenses');
  if (Number(count[0].n) >= EXPENSE_LIMIT) throw new RepoError('too_large', 'too many expenses');
  await query('INSERT INTO expenses (name, amount, currency, day, url, color, paused) VALUES ($1, $2, $3, $4, $5, $6, $7)', [input.name, input.amount, input.currency, input.day, input.url, input.color, input.paused]);
  return readGastos();
}

export async function updateExpense(id: number, raw: Record<string, unknown>, unlocked: ReadonlySet<number>): Promise<GastosDto> {
  await assertGastos(unlocked);
  const found = await query('SELECT id, name, amount, currency, day, url, color, paused, paid_month FROM expenses WHERE id = $1', [id]);
  if (!found[0]) throw new RepoError('not_found', 'expense');
  const { id: _id, paidMonth, ...base } = toExpense(found[0]);
  const input = expenseInput(raw, base);
  const paid = typeof raw.paid === 'boolean' ? (raw.paid ? dayKey(new Date()).slice(0, 7) : '') : paidMonth;
  await query('UPDATE expenses SET name = $1, amount = $2, currency = $3, day = $4, url = $5, color = $6, paused = $7, paid_month = $8 WHERE id = $9', [input.name, input.amount, input.currency, input.day, input.url, input.color, input.paused, paid, id]);
  return readGastos();
}

export async function deleteExpense(id: number, unlocked: ReadonlySet<number>): Promise<GastosDto> {
  await assertGastos(unlocked);
  const rows = await query('DELETE FROM expenses WHERE id = $1 RETURNING id', [id]);
  if (!rows[0]) throw new RepoError('not_found', 'expense');
  return readGastos();
}

export async function setIncome(value: unknown, unlocked: ReadonlySet<number>): Promise<GastosDto> {
  await assertGastos(unlocked);
  if (value === null || value === '' || value === 0) {
    await query('DELETE FROM settings WHERE key = $1', [INCOME_SETTING]);
    return readGastos();
  }
  const amount = parseAmount(value);
  if (amount === null) throw new RepoError('invalid', 'income');
  await setSetting(INCOME_SETTING, String(amount));
  return readGastos();
}

export async function listLinks(unlocked: ReadonlySet<number>): Promise<LinkDto[]> {
  const locked = lockedIds(await loadFolders(), unlocked);
  const columns = NOTE_COLUMNS.split(', ')
    .map((c) => `n.${c}`)
    .join(', ');
  const rows = await query(
    `SELECT l.anchor, a.folder_id AS anchor_folder, ${columns}
     FROM note_links l
     JOIN notes n ON n.id = l.note_id
     LEFT JOIN notes a ON l.anchor = 'note:' || a.id::text
     ORDER BY l.created_at DESC, l.id DESC
     LIMIT ${LINKS_LIMIT}`,
  );
  return rows
    .filter((r) => (r.folder_id === null || !locked.has(Number(r.folder_id))) && (r.anchor_folder === null || r.anchor_folder === undefined || !locked.has(Number(r.anchor_folder))))
    .map((r) => ({ anchor: String(r.anchor), note: toNote(r) }));
}

export async function addLink(anchor: unknown, noteId: unknown, unlocked: ReadonlySet<number>): Promise<LinkDto[]> {
  const parsed = parseAnchor(anchor);
  if (!parsed) throw new RepoError('invalid', 'anchor');
  if (typeof noteId !== 'number' || !Number.isInteger(noteId) || noteId < 1) throw new RepoError('invalid', 'noteId');
  const folders = await loadFolders();
  await assertNoteAccess(noteId, unlocked, folders);
  if (parsed.kind === 'note') {
    if (parsed.id === noteId) throw new RepoError('invalid', 'anchor');
    await assertNoteAccess(parsed.id, unlocked, folders);
  }
  const key = anchorKey(parsed);
  const known = await query('SELECT 1 AS found FROM note_links WHERE anchor = $1 AND note_id = $2', [key, noteId]);
  if (!known[0]) {
    const count = await query('SELECT count(*)::int AS n FROM note_links WHERE anchor = $1', [key]);
    if (Number(count[0]?.n ?? 0) >= LINKS_PER_ANCHOR) throw new RepoError('conflict', 'too many links');
    await query('INSERT INTO note_links (anchor, note_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [key, noteId]);
  }
  return listLinks(unlocked);
}

export async function removeLink(anchor: unknown, noteId: unknown, unlocked: ReadonlySet<number>): Promise<LinkDto[]> {
  const parsed = parseAnchor(anchor);
  if (!parsed) throw new RepoError('invalid', 'anchor');
  if (typeof noteId !== 'number' || !Number.isInteger(noteId) || noteId < 1) throw new RepoError('invalid', 'noteId');
  await query('DELETE FROM note_links WHERE anchor = $1 AND note_id = $2', [anchorKey(parsed), noteId]);
  return listLinks(unlocked);
}
