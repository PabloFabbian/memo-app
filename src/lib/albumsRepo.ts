import { lockedIds, subtreeIds } from './access';
import { ALBUM_LIMIT, ALBUM_SONGS_MAX, cleanAlbumDescription, cleanAlbumName, type AlbumDto } from './albums';
import { query } from './db';
import { IMAGE_MAX_BYTES, IMAGE_TYPE } from './linkmeta';
import { assertNoteAccess, loadFolders, RepoError, type FolderRow } from './repo';

interface Scope {
  folders: FolderRow[];
  ids: number[];
}

async function assertMusica(unlocked: ReadonlySet<number>): Promise<Scope> {
  const folders = await loadFolders();
  const root = folders.find((f) => f.key === 'musica');
  if (!root) throw new RepoError('not_found', 'folder');
  const locked = lockedIds(folders, unlocked);
  if (locked.has(root.id)) throw new RepoError('locked', 'folder is locked');
  return { folders, ids: subtreeIds(folders, root.id).filter((id) => !locked.has(id)) };
}

const iso = (v: unknown): string => (v instanceof Date ? v : new Date(String(v))).toISOString();

async function readAlbums(scope: Scope): Promise<AlbumDto[]> {
  const rows = await query('SELECT id, name, description, image_at FROM albums ORDER BY position ASC, id ASC');
  const songs = await query(
    'SELECT a.album_id, n.id FROM album_songs a JOIN notes n ON n.id = a.note_id WHERE n.folder_id = ANY($1::int[]) ORDER BY a.created_at ASC, n.id ASC',
    [scope.ids],
  );
  const byAlbum = new Map<number, number[]>();
  for (const r of songs) {
    const album = Number(r.album_id);
    byAlbum.set(album, [...(byAlbum.get(album) ?? []), Number(r.id)]);
  }
  return rows.map((r) => ({
    id: Number(r.id),
    name: String(r.name),
    description: String(r.description),
    imageAt: r.image_at ? iso(r.image_at) : null,
    songIds: byAlbum.get(Number(r.id)) ?? [],
  }));
}

export async function listAlbums(unlocked: ReadonlySet<number>): Promise<AlbumDto[]> {
  return readAlbums(await assertMusica(unlocked));
}

async function assertAlbum(id: number): Promise<void> {
  const rows = await query('SELECT 1 AS found FROM albums WHERE id = $1', [id]);
  if (!rows[0]) throw new RepoError('not_found', 'album');
}

export async function createAlbum(raw: Record<string, unknown>, unlocked: ReadonlySet<number>): Promise<AlbumDto[]> {
  const scope = await assertMusica(unlocked);
  const name = cleanAlbumName(raw.name);
  if (name === null) throw new RepoError('invalid', 'name');
  const description = cleanAlbumDescription(raw.description);
  if (description === null) throw new RepoError('invalid', 'description');
  const count = await query('SELECT count(*)::int AS n, COALESCE(max(position), -1)::int AS last FROM albums');
  if (Number(count[0].n) >= ALBUM_LIMIT) throw new RepoError('too_large', 'too many albums');
  await query('INSERT INTO albums (name, description, position) VALUES ($1, $2, $3)', [name, description, Number(count[0].last) + 1]);
  return readAlbums(scope);
}

export async function updateAlbum(id: number, raw: Record<string, unknown>, unlocked: ReadonlySet<number>): Promise<AlbumDto[]> {
  const scope = await assertMusica(unlocked);
  const rows = await query('SELECT name, description FROM albums WHERE id = $1', [id]);
  if (!rows[0]) throw new RepoError('not_found', 'album');
  const name = raw.name === undefined ? String(rows[0].name) : cleanAlbumName(raw.name);
  if (name === null) throw new RepoError('invalid', 'name');
  const description = raw.description === undefined ? String(rows[0].description) : cleanAlbumDescription(raw.description);
  if (description === null) throw new RepoError('invalid', 'description');
  await query('UPDATE albums SET name = $1, description = $2 WHERE id = $3', [name, description, id]);
  return readAlbums(scope);
}

export async function deleteAlbum(id: number, unlocked: ReadonlySet<number>): Promise<AlbumDto[]> {
  const scope = await assertMusica(unlocked);
  const rows = await query('DELETE FROM albums WHERE id = $1 RETURNING id', [id]);
  if (!rows[0]) throw new RepoError('not_found', 'album');
  return readAlbums(scope);
}

export async function setAlbumSongs(id: number, noteIds: unknown, unlocked: ReadonlySet<number>): Promise<AlbumDto[]> {
  const scope = await assertMusica(unlocked);
  await assertAlbum(id);
  if (!Array.isArray(noteIds) || noteIds.length > ALBUM_SONGS_MAX || noteIds.some((n) => typeof n !== 'number' || !Number.isInteger(n))) throw new RepoError('invalid', 'noteIds');
  const wanted = [...new Set(noteIds as number[])];
  const inside = new Set(scope.ids);
  for (const noteId of wanted) {
    const note = await assertNoteAccess(noteId, unlocked, scope.folders);
    if (note.folderId === null || !inside.has(note.folderId)) throw new RepoError('invalid', 'noteIds');
  }
  await query(
    'DELETE FROM album_songs WHERE album_id = $1 AND note_id <> ALL($2::int[]) AND note_id IN (SELECT id FROM notes WHERE folder_id = ANY($3::int[]))',
    [id, wanted, scope.ids],
  );
  for (const noteId of wanted) {
    await query('INSERT INTO album_songs (note_id, album_id) VALUES ($1, $2) ON CONFLICT (note_id) DO UPDATE SET album_id = EXCLUDED.album_id', [noteId, id]);
  }
  return readAlbums(scope);
}

export async function setSongAlbum(noteId: number, albumId: unknown, unlocked: ReadonlySet<number>): Promise<AlbumDto[]> {
  const scope = await assertMusica(unlocked);
  const note = await assertNoteAccess(noteId, unlocked, scope.folders);
  if (note.folderId === null || !scope.ids.includes(note.folderId)) throw new RepoError('invalid', 'noteId');
  if (albumId === null) {
    await query('DELETE FROM album_songs WHERE note_id = $1', [noteId]);
    return readAlbums(scope);
  }
  if (typeof albumId !== 'number' || !Number.isInteger(albumId)) throw new RepoError('invalid', 'albumId');
  await assertAlbum(albumId);
  const count = await query('SELECT count(*)::int AS n FROM album_songs WHERE album_id = $1 AND note_id <> $2', [albumId, noteId]);
  if (Number(count[0].n) >= ALBUM_SONGS_MAX) throw new RepoError('too_large', 'too many songs');
  await query('INSERT INTO album_songs (note_id, album_id) VALUES ($1, $2) ON CONFLICT (note_id) DO UPDATE SET album_id = EXCLUDED.album_id', [noteId, albumId]);
  return readAlbums(scope);
}

export async function saveAlbumImage(id: number, mime: string, data: Buffer, unlocked: ReadonlySet<number>): Promise<AlbumDto[]> {
  const scope = await assertMusica(unlocked);
  const type = mime.split(';')[0].trim().toLowerCase();
  if (!IMAGE_TYPE.test(type)) throw new RepoError('invalid', 'image type');
  if (data.length === 0) throw new RepoError('invalid', 'empty image');
  if (data.length > IMAGE_MAX_BYTES) throw new RepoError('too_large', 'image too large');
  const rows = await query(`UPDATE albums SET image_mime = $2, image_data = decode($3, 'base64'), image_at = now() WHERE id = $1 RETURNING id`, [id, type, data.toString('base64')]);
  if (!rows[0]) throw new RepoError('not_found', 'album');
  return readAlbums(scope);
}

export async function removeAlbumImage(id: number, unlocked: ReadonlySet<number>): Promise<AlbumDto[]> {
  const scope = await assertMusica(unlocked);
  const rows = await query(`UPDATE albums SET image_mime = '', image_data = NULL, image_at = NULL WHERE id = $1 RETURNING id`, [id]);
  if (!rows[0]) throw new RepoError('not_found', 'album');
  return readAlbums(scope);
}

export async function getAlbumImage(id: number, unlocked: ReadonlySet<number>): Promise<{ mime: string; data: Buffer } | null> {
  await assertMusica(unlocked);
  const rows = await query(`SELECT image_mime, encode(image_data, 'base64') AS data FROM albums WHERE id = $1 AND image_data IS NOT NULL`, [id]);
  if (!rows[0]) return null;
  return { mime: String(rows[0].image_mime), data: Buffer.from(String(rows[0].data), 'base64') };
}
