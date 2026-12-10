import { lockedIds, subtreeIds } from './access';
import { CONSULTA_ITEMS_LIMIT, CONSULTAS_LIMIT, cleanAnswer, cleanConsultaTitle, EVENT_WINDOW_DAYS, type ConsultaDto, type ConsultaEventDto, type ConsultaItemDto } from './consultas';
import { query } from './db';
import { eventTitle } from './eventTitle';
import { anchorKey, parseAnchor } from './links';
import { assertNoteAccess, loadFolders, NOTE_COLUMNS, RepoError, toNote, type FolderRow } from './repo';
import { dayKey, fromLocal, isDayKey, shiftDay } from './time';

interface Scope {
  folders: FolderRow[];
  locked: Set<number>;
  ids: number[];
}

async function assertMedico(folderId: unknown, unlocked: ReadonlySet<number>): Promise<Scope> {
  if (typeof folderId !== 'number' || !Number.isInteger(folderId)) throw new RepoError('invalid', 'folder');
  const folders = await loadFolders();
  const folder = folders.find((f) => f.id === folderId);
  if (!folder) throw new RepoError('not_found', 'folder');
  const root = folders.find((f) => f.key === 'medico');
  if (!root || (folder.id !== root.id && folder.parentId !== root.id)) throw new RepoError('invalid', 'folder');
  const locked = lockedIds(folders, unlocked);
  if (locked.has(folder.id)) throw new RepoError('locked', 'folder is locked');
  return { folders, locked, ids: subtreeIds(folders, folder.id).filter((id) => !locked.has(id)) };
}

const iso = (v: unknown): string => (v instanceof Date ? v : new Date(String(v))).toISOString();

async function resolveEvents(refs: string[], locked: ReadonlySet<number>): Promise<Map<string, ConsultaEventDto>> {
  const found = new Map<string, ConsultaEventDto>();
  const noteIds: number[] = [];
  const googleIds: string[] = [];
  for (const ref of refs) {
    const anchor = parseAnchor(ref);
    if (anchor?.kind === 'note') noteIds.push(anchor.id);
    else if (anchor?.kind === 'gcal') googleIds.push(anchor.id);
  }
  if (noteIds.length > 0) {
    const rows = await query('SELECT id, body, folder_id, event_at, event_has_time FROM notes WHERE id = ANY($1::int[]) AND event_at IS NOT NULL', [noteIds]);
    for (const r of rows) {
      if (r.folder_id !== null && locked.has(Number(r.folder_id))) continue;
      found.set(`note:${r.id}`, { ref: `note:${r.id}`, title: eventTitle(String(r.body)), at: iso(r.event_at), hasTime: Boolean(r.event_has_time), source: 'note' });
    }
  }
  if (googleIds.length > 0) {
    const rows = await query('SELECT id, title, start_at, all_day FROM gcal_events WHERE id = ANY($1::text[])', [googleIds]);
    for (const r of rows) found.set(`gcal:${r.id}`, { ref: `gcal:${r.id}`, title: String(r.title), at: iso(r.start_at), hasTime: !r.all_day, source: 'google' });
  }
  return found;
}

async function readConsultas(scope: Scope): Promise<ConsultaDto[]> {
  const rows = await query(
    `SELECT id, folder_id, to_char(day, 'YYYY-MM-DD') AS day, title, event_ref FROM consultas
     WHERE folder_id = ANY($1::int[]) ORDER BY day DESC, id DESC LIMIT ${CONSULTAS_LIMIT}`,
    [scope.ids],
  );
  if (rows.length === 0) return [];
  const columns = NOTE_COLUMNS.split(', ')
    .map((c) => `n.${c}`)
    .join(', ');
  const items = await query(
    `SELECT ci.consulta_id, ci.answer, ${columns} FROM consulta_items ci JOIN notes n ON n.id = ci.note_id
     WHERE ci.consulta_id = ANY($1::int[]) ORDER BY ci.created_at ASC, n.id ASC`,
    [rows.map((r) => Number(r.id))],
  );
  const byCard = new Map<number, ConsultaItemDto[]>();
  for (const r of items) {
    if (r.folder_id !== null && scope.locked.has(Number(r.folder_id))) continue;
    const card = Number(r.consulta_id);
    byCard.set(card, [...(byCard.get(card) ?? []), { note: toNote(r), answer: String(r.answer) }]);
  }
  const events = await resolveEvents(
    rows.map((r) => String(r.event_ref)).filter((ref) => ref !== ''),
    scope.locked,
  );
  return rows.map((r) => ({
    id: Number(r.id),
    folderId: Number(r.folder_id),
    day: String(r.day),
    title: String(r.title),
    eventRef: String(r.event_ref),
    event: events.get(String(r.event_ref)) ?? null,
    items: byCard.get(Number(r.id)) ?? [],
  }));
}

export async function listConsultas(folderId: unknown, unlocked: ReadonlySet<number>): Promise<ConsultaDto[]> {
  return readConsultas(await assertMedico(folderId, unlocked));
}

async function cleanEventRef(value: unknown, folders: FolderRow[], unlocked: ReadonlySet<number>): Promise<string> {
  if (value === undefined || value === null || value === '') return '';
  const anchor = parseAnchor(value);
  if (!anchor || anchor.kind === 'day') throw new RepoError('invalid', 'eventRef');
  if (anchor.kind === 'note') {
    const note = await assertNoteAccess(anchor.id, unlocked, folders);
    if (!note.eventAt) throw new RepoError('invalid', 'eventRef');
    return anchorKey(anchor);
  }
  const rows = await query('SELECT 1 AS found FROM gcal_events WHERE id = $1', [anchor.id]);
  if (!rows[0]) throw new RepoError('not_found', 'event');
  return anchorKey(anchor);
}

async function sameDayAppointment(folderId: number, day: string): Promise<string> {
  const rows = await query(
    `SELECT id FROM notes
     WHERE folder_id = $1 AND event_at IS NOT NULL AND ((event_at AT TIME ZONE 'UTC') - interval '3 hours')::date = $2::date
     ORDER BY event_at ASC, id ASC LIMIT 1`,
    [folderId, day],
  );
  return rows[0] ? `note:${rows[0].id}` : '';
}

async function ensureCard(folderId: number, day: string, title: string, eventRef: string): Promise<number> {
  const known = await query('SELECT id FROM consultas WHERE folder_id = $1 AND day = $2::date', [folderId, day]);
  if (known[0]) {
    await query(
      `UPDATE consultas SET title = CASE WHEN title = '' THEN $2 ELSE title END, event_ref = CASE WHEN event_ref = '' THEN $3 ELSE event_ref END WHERE id = $1`,
      [Number(known[0].id), title, eventRef],
    );
    return Number(known[0].id);
  }
  const count = await query('SELECT count(*)::int AS n FROM consultas WHERE folder_id = $1', [folderId]);
  if (Number(count[0].n) >= CONSULTAS_LIMIT) throw new RepoError('too_large', 'too many consultations');
  const link = eventRef !== '' ? eventRef : await sameDayAppointment(folderId, day);
  const rows = await query('INSERT INTO consultas (folder_id, day, title, event_ref) VALUES ($1, $2::date, $3, $4) RETURNING id', [folderId, day, title, link]);
  return Number(rows[0].id);
}

export async function createConsulta(raw: Record<string, unknown>, unlocked: ReadonlySet<number>, now: Date = new Date()): Promise<ConsultaDto[]> {
  const scope = await assertMedico(raw.scope === undefined ? raw.folderId : raw.scope, unlocked);
  const folderId = raw.folderId;
  if (typeof folderId !== 'number' || !scope.ids.includes(folderId)) throw new RepoError('invalid', 'folderId');
  const today = dayKey(now);
  const day = raw.day === undefined ? today : raw.day;
  if (!isDayKey(day) || day > today) throw new RepoError('invalid', 'day');
  const title = cleanConsultaTitle(raw.title);
  if (title === null) throw new RepoError('invalid', 'title');
  const eventRef = await cleanEventRef(raw.eventRef, scope.folders, unlocked);
  const noteIds = raw.noteIds === undefined ? [] : raw.noteIds;
  if (!Array.isArray(noteIds) || noteIds.length > CONSULTA_ITEMS_LIMIT || noteIds.some((id) => typeof id !== 'number' || !Number.isInteger(id))) throw new RepoError('invalid', 'noteIds');
  const inside = new Set(scope.ids);
  const byFolder = new Map<number, number[]>();
  for (const id of noteIds as number[]) {
    const note = await assertNoteAccess(id, unlocked, scope.folders);
    if (note.folderId === null || !inside.has(note.folderId)) throw new RepoError('invalid', 'noteIds');
    byFolder.set(note.folderId, [...(byFolder.get(note.folderId) ?? []), id]);
  }
  if (byFolder.size === 0) byFolder.set(folderId, []);
  for (const [cardFolder, ids] of byFolder) {
    const card = await ensureCard(cardFolder, day, title, eventRef);
    for (const id of ids) await query('INSERT INTO consulta_items (note_id, consulta_id) VALUES ($1, $2) ON CONFLICT (note_id) DO NOTHING', [id, card]);
  }
  return readConsultas(scope);
}

async function cardRow(id: number): Promise<{ folderId: number; day: string; title: string; eventRef: string }> {
  const rows = await query(`SELECT folder_id, to_char(day, 'YYYY-MM-DD') AS day, title, event_ref FROM consultas WHERE id = $1`, [id]);
  if (!rows[0]) throw new RepoError('not_found', 'consultation');
  return { folderId: Number(rows[0].folder_id), day: String(rows[0].day), title: String(rows[0].title), eventRef: String(rows[0].event_ref) };
}

export async function updateConsulta(id: number, scopeFolder: unknown, raw: Record<string, unknown>, unlocked: ReadonlySet<number>, now: Date = new Date()): Promise<ConsultaDto[]> {
  const scope = await assertMedico(scopeFolder, unlocked);
  const card = await cardRow(id);
  if (!scope.ids.includes(card.folderId)) throw new RepoError('not_found', 'consultation');
  const title = raw.title === undefined ? card.title : cleanConsultaTitle(raw.title);
  if (title === null) throw new RepoError('invalid', 'title');
  const eventRef = raw.eventRef === undefined ? card.eventRef : await cleanEventRef(raw.eventRef, scope.folders, unlocked);
  const day = raw.day === undefined ? card.day : raw.day;
  if (!isDayKey(day) || day > dayKey(now)) throw new RepoError('invalid', 'day');
  const other = day === card.day ? null : await query('SELECT id, title, event_ref FROM consultas WHERE folder_id = $1 AND day = $2::date', [card.folderId, day]);
  if (other?.[0]) {
    const target = Number(other[0].id);
    await query('UPDATE consulta_items SET consulta_id = $1 WHERE consulta_id = $2', [target, id]);
    await query(
      `UPDATE consultas SET title = CASE WHEN title = '' THEN $2 ELSE title END, event_ref = CASE WHEN event_ref = '' THEN $3 ELSE event_ref END WHERE id = $1`,
      [target, title, eventRef],
    );
    await query('DELETE FROM consultas WHERE id = $1', [id]);
  } else {
    await query('UPDATE consultas SET day = $1::date, title = $2, event_ref = $3 WHERE id = $4', [day, title, eventRef, id]);
  }
  return readConsultas(scope);
}

export async function deleteConsulta(id: number, scopeFolder: unknown, unlocked: ReadonlySet<number>): Promise<ConsultaDto[]> {
  const scope = await assertMedico(scopeFolder, unlocked);
  const card = await cardRow(id);
  if (!scope.ids.includes(card.folderId)) throw new RepoError('not_found', 'consultation');
  await query('DELETE FROM consultas WHERE id = $1', [id]);
  return readConsultas(scope);
}

async function itemCard(noteId: number, scope: Scope): Promise<{ card: number; untitled: boolean }> {
  const rows = await query(
    `SELECT ci.consulta_id, c.folder_id, c.title = '' AS untitled FROM consulta_items ci JOIN consultas c ON c.id = ci.consulta_id WHERE ci.note_id = $1`,
    [noteId],
  );
  if (!rows[0] || !scope.ids.includes(Number(rows[0].folder_id))) throw new RepoError('not_found', 'item');
  return { card: Number(rows[0].consulta_id), untitled: Boolean(rows[0].untitled) };
}

export async function answerItem(noteId: number, scopeFolder: unknown, answer: unknown, unlocked: ReadonlySet<number>): Promise<ConsultaDto[]> {
  const scope = await assertMedico(scopeFolder, unlocked);
  await assertNoteAccess(noteId, unlocked, scope.folders);
  await itemCard(noteId, scope);
  const clean = cleanAnswer(answer);
  if (clean === null) throw new RepoError(typeof answer === 'string' ? 'too_large' : 'invalid', 'answer');
  await query('UPDATE consulta_items SET answer = $1 WHERE note_id = $2', [clean, noteId]);
  return readConsultas(scope);
}

export async function releaseItem(noteId: number, scopeFolder: unknown, unlocked: ReadonlySet<number>): Promise<ConsultaDto[]> {
  const scope = await assertMedico(scopeFolder, unlocked);
  const { card, untitled } = await itemCard(noteId, scope);
  await query('DELETE FROM consulta_items WHERE note_id = $1', [noteId]);
  if (untitled) await query('DELETE FROM consultas c WHERE c.id = $1 AND NOT EXISTS (SELECT 1 FROM consulta_items i WHERE i.consulta_id = c.id)', [card]);
  return readConsultas(scope);
}

export async function consultaEvents(day: unknown, unlocked: ReadonlySet<number>, now: Date = new Date()): Promise<ConsultaEventDto[]> {
  const center = day === undefined || day === null || day === '' ? dayKey(now) : day;
  if (!isDayKey(center)) throw new RepoError('invalid', 'day');
  const edge = (key: string): Date => {
    const [y, m, d] = key.split('-').map(Number);
    return fromLocal(y, m, d);
  };
  const from = edge(shiftDay(center, -EVENT_WINDOW_DAYS));
  const to = edge(shiftDay(center, EVENT_WINDOW_DAYS + 1));
  const locked = lockedIds(await loadFolders(), unlocked);
  const notes = await query(
    `SELECT id, body, folder_id, event_at, event_has_time FROM notes WHERE event_at >= $1 AND event_at < $2 ORDER BY event_at ASC, id ASC LIMIT 300`,
    [from, to],
  );
  const google = await query(
    `SELECT id, title, start_at, all_day FROM gcal_events
     WHERE start_at >= $1 AND start_at < $2 AND id NOT IN (SELECT event_id FROM gcal_links) ORDER BY start_at ASC, id ASC LIMIT 300`,
    [from, to],
  );
  const out: ConsultaEventDto[] = [];
  for (const r of notes) {
    if (r.folder_id !== null && locked.has(Number(r.folder_id))) continue;
    out.push({ ref: `note:${r.id}`, title: eventTitle(String(r.body)), at: iso(r.event_at), hasTime: Boolean(r.event_has_time), source: 'note' });
  }
  for (const r of google) out.push({ ref: `gcal:${r.id}`, title: String(r.title), at: iso(r.start_at), hasTime: !r.all_day, source: 'google' });
  return out.sort((a, b) => a.at.localeCompare(b.at));
}
