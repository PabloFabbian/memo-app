import { lockedIds, subtreeIds } from './access';
import { query, type Row } from './db';
import { eventTitle } from './eventTitle';
import { GOAL_ORDER_SQL } from './goalOrder';
import { loadFolders, RepoError } from './repo';
import { isMonthKey, monthKeyOf, monthLabel, monthRange, recapStats, shiftMonth } from './resumen';
import { parseSong, songTitle } from './song';
import { parseAudios } from './audios';
import { dayKey, formatTime } from './time';
import type { RecapDay, RecapDto, RecapEvent, RecapItem, RecapList, RecapPrevious, RecapSong } from './types';

const GOAL_ORDER = ['diarios', 'semanales', 'mensuales', 'anuales', 'materiales', 'sociales', 'extras'];
const ITEMS_LIMIT = 120;
const TEXT_MAX = 140;

const asDate = (v: unknown): Date => (v instanceof Date ? v : new Date(String(v)));

const firstLine = (body: string): string => {
  const line = body.split('\n').find((l) => l.trim() !== '') ?? '';
  const text = line.replace(/^\s*[-•·*]\s*/, '').trim();
  return text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX - 1)}…` : text;
};

export function defaultMonth(now: Date): string {
  return shiftMonth(monthKeyOf(now), -1);
}

export async function resumen(rawMonth: unknown, unlocked: ReadonlySet<number>, now: Date = new Date()): Promise<RecapDto> {
  const month = rawMonth === undefined || rawMonth === null || rawMonth === '' ? defaultMonth(now) : rawMonth;
  if (!isMonthKey(month) || month > monthKeyOf(now)) throw new RepoError('invalid', 'month');
  const current = await build(month, unlocked, now);
  let previous: RecapPrevious | null = null;
  if (current.first < month) {
    const before = await build(shiftMonth(month, -1), unlocked, now);
    previous = { month: before.month, label: before.label, totals: before.totals, stats: before.stats };
  }
  return { ...current, previous };
}

async function build(month: string, unlocked: ReadonlySet<number>, now: Date): Promise<Omit<RecapDto, 'previous'>> {
  const { start, end, days } = monthRange(month);

  const folders = await loadFolders();
  const locked = lockedIds(folders, unlocked);
  const hidden = [...locked];
  const byId = new Map(folders.map((f) => [f.id, f]));
  const colorOf = (id: number): string => {
    let cursor = byId.get(id);
    for (let i = 0; cursor && i < 32; i += 1) {
      if (cursor.color) return cursor.color;
      cursor = cursor.parentId === null ? undefined : byId.get(cursor.parentId);
    }
    return '#2FA866';
  };

  const perDay = new Map<string, RecapDay>(days.map((d) => [d, { day: d, done: 0, events: 0, songs: 0 }]));
  const lists: RecapList[] = [];
  let pendingTotal = 0;
  let doneTotal = 0;

  for (const name of GOAL_ORDER) {
    const folder = folders.find((f) => f.key === `objetivos.${name}`);
    if (!folder || locked.has(folder.id)) continue;
    const ids = subtreeIds(folders, folder.id).filter((id) => !locked.has(id));
    const summary = name === 'diarios';
    const doneRows: Row[] = await query(
      `SELECT id, body, COALESCE(done_at, updated_at) AS at FROM notes
       WHERE is_task = true AND done = true AND folder_id = ANY($1::int[]) AND COALESCE(done_at, updated_at) >= $2 AND COALESCE(done_at, updated_at) < $3
       ORDER BY COALESCE(done_at, updated_at) ASC, id ASC`,
      [ids, start, end],
    );
    const done: RecapItem[] = [];
    for (const r of doneRows) {
      const day = dayKey(asDate(r.at));
      const entry = perDay.get(day);
      if (entry) entry.done += 1;
      if (!summary && done.length < ITEMS_LIMIT) done.push({ id: Number(r.id), body: firstLine(String(r.body)), day, later: false });
    }
    let pending: RecapItem[] = [];
    if (!summary) {
      const rows: Row[] = await query(
        `SELECT id, body, done, COALESCE(done_at, updated_at) AS at FROM notes
         WHERE is_task = true AND folder_id = ANY($1::int[]) AND created_at < $2 AND (done = false OR COALESCE(done_at, updated_at) >= $2)
         ORDER BY ${GOAL_ORDER_SQL} LIMIT ${ITEMS_LIMIT}`,
        [ids, end],
      );
      pending = rows.map((r) => ({ id: Number(r.id), body: firstLine(String(r.body)), day: r.done ? dayKey(asDate(r.at)) : null, later: Boolean(r.done) }));
      pendingTotal += pending.length;
    }
    doneTotal += doneRows.length;
    if (doneRows.length === 0 && pending.length === 0) continue;
    lists.push({ key: String(folder.key), name: folder.name, color: colorOf(folder.id), done, pending, doneTotal: doneRows.length, summary });
  }

  const open = '(n.folder_id IS NULL OR n.folder_id <> ALL($1::int[]))';
  const eventRows: Row[] = await query(
    `SELECT n.id, n.body, n.event_at, n.event_has_time FROM notes n
     WHERE n.event_at >= $2 AND n.event_at < $3 AND n.song IS NULL AND ${open} ORDER BY n.event_at ASC, n.id ASC LIMIT 200`,
    [hidden, start, end],
  );
  const events: RecapEvent[] = eventRows.map((r) => {
    const at = asDate(r.event_at);
    const day = dayKey(at);
    const entry = perDay.get(day);
    if (entry) entry.events += 1;
    return { id: Number(r.id), day, time: r.event_has_time ? formatTime(at) : null, title: eventTitle(String(r.body)) || firstLine(String(r.body)) };
  });

  const songRows: Row[] = await query(
    `SELECT n.id, n.song, n.audios, n.created_at FROM notes n
     WHERE n.song IS NOT NULL AND n.created_at >= $2 AND n.created_at < $3 AND ${open} ORDER BY n.created_at ASC, n.id ASC LIMIT 200`,
    [hidden, start, end],
  );
  const songs: RecapSong[] = [];
  for (const r of songRows) {
    const fields = parseSong(r.song);
    if (!fields) continue;
    const day = dayKey(asDate(r.created_at));
    const entry = perDay.get(day);
    if (entry) entry.songs += 1;
    songs.push({ id: Number(r.id), day, title: songTitle(fields, songs.length), hasAudio: parseAudios(r.audios).length > 0 });
  }

  const entryRows: Row[] = await query(
    `SELECT count(*)::int AS n FROM note_entries e JOIN notes n ON n.id = e.note_id
     WHERE e.deleted_at IS NULL AND e.created_at >= $2 AND e.created_at < $3 AND ${open}`,
    [hidden, start, end],
  );
  const firstRows: Row[] = await query('SELECT min(created_at) AS at FROM notes');
  const first = firstRows[0]?.at ? monthKeyOf(asDate(firstRows[0].at)) : monthKeyOf(now);

  const dayList = days.map((d) => perDay.get(d) as RecapDay);

  return {
    month,
    label: monthLabel(month),
    first: first > month ? month : first,
    last: monthKeyOf(now),
    totals: { done: doneTotal, pending: pendingTotal, events: events.length, songs: songs.length, entries: Number(entryRows[0]?.n ?? 0) },
    days: dayList,
    stats: recapStats(dayList),
    lists,
    events,
    songs,
  };
}
