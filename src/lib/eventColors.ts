import { query } from './db';

export type Wish = string | null;

export async function loadWishes(): Promise<Map<number, Wish>> {
  const rows = await query('SELECT note_id, color_id FROM event_colors');
  return new Map(rows.map((r) => [Number(r.note_id), r.color_id ? String(r.color_id) : null]));
}

export async function setWish(noteId: number, color: Wish): Promise<void> {
  await query(
    `INSERT INTO event_colors (note_id, color_id) VALUES ($1, $2)
     ON CONFLICT (note_id) DO UPDATE SET color_id = EXCLUDED.color_id`,
    [noteId, color],
  );
}

export async function settleWishes(): Promise<void> {
  await query(
    `DELETE FROM event_colors c USING gcal_links l
     WHERE l.note_id = c.note_id AND l.color_id IS NOT DISTINCT FROM c.color_id`,
  );
  await query(
    `DELETE FROM event_colors c
     WHERE c.color_id IS NULL AND NOT EXISTS (SELECT 1 FROM gcal_links l WHERE l.note_id = c.note_id AND l.color_id IS NOT NULL)`,
  );
}
