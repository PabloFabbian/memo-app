import { lockedIds } from './access';
import { query, type Row } from './db';
import { IMAGE_MAX_BYTES, IMAGE_TYPE, parseStoredLink, toPreview, type StoredLink } from './linkmeta';
import { fetchPreview } from './preview';
import { assertNoteAccess, loadFolders, purgeTrash, RepoError } from './repo';
import { clampText, extractUrls } from './text';
import type { EntriesDto, EntryDto } from './types';

export const ENTRY_MAX = 20000;
const LIST_LIMIT = 500;
const COUNT_IDS_LIMIT = 200;
const COLUMNS = 'id, note_id, body, link, has_image, image_at, created_at, updated_at';

const iso = (v: unknown): string => (v instanceof Date ? v : new Date(String(v))).toISOString();

function toEntry(r: Row): EntryDto {
  const id = Number(r.id);
  return {
    id,
    noteId: Number(r.note_id),
    body: String(r.body),
    image: r.has_image ? `/api/entries/${id}/image?v=${Date.parse(iso(r.image_at ?? r.updated_at))}` : null,
    link: toPreview(parseStoredLink(r.link), 0, 0),
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at),
  };
}

const cleanBody = (value: string): string => clampText(value.replace(/\r\n?/g, '\n').trim(), ENTRY_MAX);

function checkImage(mime: string, data: Buffer): { mime: string; data: Buffer } {
  const type = mime.split(';')[0].trim().toLowerCase();
  if (!IMAGE_TYPE.test(type)) throw new RepoError('invalid', 'image type');
  if (data.length === 0) throw new RepoError('invalid', 'empty image');
  if (data.length > IMAGE_MAX_BYTES) throw new RepoError('too_large', 'image too large');
  return { mime: type, data };
}

async function loadEntry(id: number, withDeleted = false): Promise<Row> {
  const rows = await query(`SELECT ${COLUMNS} FROM note_entries WHERE id = $1${withDeleted ? '' : ' AND deleted_at IS NULL'}`, [id]);
  if (!rows[0]) throw new RepoError('not_found', 'entry');
  return rows[0];
}

async function guard(row: Row, unlocked: ReadonlySet<number>): Promise<void> {
  await assertNoteAccess(Number(row.note_id), unlocked, await loadFolders());
}

export async function listEntries(noteId: number, unlocked: ReadonlySet<number>): Promise<EntriesDto> {
  const note = await assertNoteAccess(noteId, unlocked, await loadFolders());
  const rows = await query(`SELECT ${COLUMNS} FROM note_entries WHERE note_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC, id DESC LIMIT ${LIST_LIMIT}`, [noteId]);
  return { note, entries: rows.map(toEntry) };
}

export interface NewEntry {
  body: string;
  image?: { mime: string; data: Buffer } | null;
}

export async function createEntry(noteId: number, p: NewEntry, unlocked: ReadonlySet<number>): Promise<EntryDto> {
  await assertNoteAccess(noteId, unlocked, await loadFolders());
  const body = cleanBody(p.body);
  const image = p.image ? checkImage(p.image.mime, p.image.data) : null;
  if (!body && !image) throw new RepoError('invalid', 'empty entry');
  if (!image) {
    const rows = await query(`INSERT INTO note_entries (note_id, body) VALUES ($1, $2) RETURNING ${COLUMNS}`, [noteId, body]);
    return toEntry(rows[0]);
  }
  const rows = await query(
    `WITH e AS (
       INSERT INTO note_entries (note_id, body, has_image, image_at) VALUES ($1, $2, true, now()) RETURNING ${COLUMNS}
     ), b AS (
       INSERT INTO entry_blobs (entry_id, mime, size, data) SELECT id, $3::text, $4::int, decode($5::text, 'base64') FROM e
     )
     SELECT ${COLUMNS} FROM e`,
    [noteId, body, image.mime, image.data.length, image.data.toString('base64')],
  );
  return toEntry(rows[0]);
}

export async function updateEntry(id: number, p: { body: string }, unlocked: ReadonlySet<number>): Promise<EntryDto> {
  const row = await loadEntry(id);
  await guard(row, unlocked);
  const body = cleanBody(p.body);
  if (!body && !row.has_image) throw new RepoError('invalid', 'empty entry');
  const stored = parseStoredLink(row.link);
  const keep = stored !== null && stored.url === (extractUrls(body)[0] ?? '');
  const rows = await query(`UPDATE note_entries SET body = $2, link = $3::jsonb, updated_at = now() WHERE id = $1 RETURNING ${COLUMNS}`, [id, body, keep ? JSON.stringify(stored) : null]);
  return toEntry(rows[0]);
}

export async function deleteEntry(id: number, unlocked: ReadonlySet<number>): Promise<void> {
  await guard(await loadEntry(id), unlocked);
  await query('UPDATE note_entries SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL', [id]);
  await purgeTrash().catch(() => {});
}

export async function restoreEntry(id: number, unlocked: ReadonlySet<number>): Promise<EntryDto> {
  await guard(await loadEntry(id, true), unlocked);
  const rows = await query(`UPDATE note_entries SET deleted_at = NULL WHERE id = $1 RETURNING ${COLUMNS}`, [id]);
  return toEntry(rows[0]);
}

export async function saveEntryImage(id: number, mime: string, data: Buffer, unlocked: ReadonlySet<number>): Promise<EntryDto> {
  const image = checkImage(mime, data);
  await guard(await loadEntry(id), unlocked);
  await query(
    `INSERT INTO entry_blobs (entry_id, mime, size, data) VALUES ($1, $2, $3, decode($4, 'base64'))
     ON CONFLICT (entry_id) DO UPDATE SET mime = EXCLUDED.mime, size = EXCLUDED.size, data = EXCLUDED.data, created_at = now()`,
    [id, image.mime, image.data.length, image.data.toString('base64')],
  );
  const rows = await query(`UPDATE note_entries SET has_image = true, image_at = now(), updated_at = now() WHERE id = $1 RETURNING ${COLUMNS}`, [id]);
  return toEntry(rows[0]);
}

export async function removeEntryImage(id: number, unlocked: ReadonlySet<number>): Promise<EntryDto> {
  const row = await loadEntry(id);
  await guard(row, unlocked);
  if (!String(row.body).trim()) throw new RepoError('invalid', 'entry would be empty');
  await query('DELETE FROM entry_blobs WHERE entry_id = $1', [id]);
  const rows = await query(`UPDATE note_entries SET has_image = false, image_at = NULL, updated_at = now() WHERE id = $1 RETURNING ${COLUMNS}`, [id]);
  return toEntry(rows[0]);
}

export async function getEntryImage(id: number, unlocked: ReadonlySet<number>): Promise<{ mime: string; size: number; data: Buffer } | null> {
  const row = await loadEntry(id);
  await guard(row, unlocked);
  const rows = await query(`SELECT mime, size, encode(data, 'base64') AS data FROM entry_blobs WHERE entry_id = $1`, [id]);
  if (!rows[0]) return null;
  return { mime: String(rows[0].mime), size: Number(rows[0].size), data: Buffer.from(String(rows[0].data), 'base64') };
}

export async function previewEntry(id: number, force: boolean, unlocked: ReadonlySet<number>): Promise<EntryDto> {
  const row = await loadEntry(id);
  await guard(row, unlocked);
  const entry = toEntry(row);
  if (entry.link && !force) return entry;
  const url = extractUrls(entry.body)[0];
  if (!url) throw new RepoError('invalid', 'no link');
  let found = { title: '', description: '', image: '' };
  try {
    found = await fetchPreview(url);
  } catch {
    if (force) throw new RepoError('unreachable', 'could not read the page');
  }
  const next: StoredLink = { url, ...found, at: new Date().toISOString() };
  const rows = await query(`UPDATE note_entries SET link = $2::jsonb WHERE id = $1 RETURNING ${COLUMNS}`, [id, JSON.stringify(next)]);
  return toEntry(rows[0]);
}

export async function entryCounts(noteIds: number[], unlocked: ReadonlySet<number>): Promise<Record<number, number>> {
  const ids = [...new Set(noteIds.filter((n) => Number.isInteger(n) && n > 0))].slice(0, COUNT_IDS_LIMIT);
  if (ids.length === 0) return {};
  const locked = lockedIds(await loadFolders(), unlocked);
  const rows = await query(
    `SELECT e.note_id, count(*)::int AS n FROM note_entries e JOIN notes n ON n.id = e.note_id
     WHERE e.deleted_at IS NULL AND e.note_id = ANY($1::int[]) AND (n.folder_id IS NULL OR NOT (n.folder_id = ANY($2::int[])))
     GROUP BY e.note_id`,
    [ids, [...locked]],
  );
  return Object.fromEntries(rows.map((r) => [Number(r.note_id), Number(r.n)]));
}
