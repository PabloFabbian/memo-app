import { beforeAll, describe, expect, it, vi } from 'vitest';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

vi.mock('@/lib/preview', () => ({
  fetchPreview: vi.fn(async (url: string) => {
    if (url.includes('caido')) throw new Error('unreachable');
    return { title: 'Una canción nueva', description: 'Descripción del sitio', image: 'https://cdn.example.com/portada.jpg' };
  }),
}));

const none = new Set<number>();
const bytes = (n: number, fill = 7) => Buffer.alloc(n, fill);

describe('songs, audio, trash and link previews (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  let musica: number;
  let links: number;

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    const folders = await repo.listFolders(none);
    musica = folders.find((f) => f.key === 'musica')!.id;
    links = folders.find((f) => f.key === 'links')!.id;
  });

  it('stores a song with its four fields without classifying the lyrics', async () => {
    const r = await repo.createNote({
      clientId: 's1',
      body: '',
      source: 'web',
      folderId: musica,
      song: { title: ' Rayando el sol ', lyrics: 'Mañana a las 5 tengo que comprar pan\nSegunda línea', chords: 'Am  F\nC G' },
      unlocked: none,
    });
    const note = r.note!;
    expect(note.folderId).toBe(musica);
    expect(note.song).toEqual({ title: 'Rayando el sol', lyrics: 'Mañana a las 5 tengo que comprar pan\nSegunda línea', chords: 'Am  F\nC G' });
    expect(note.body).toBe('Rayando el sol\n\nAm  F\nC G\n\nMañana a las 5 tengo que comprar pan\nSegunda línea');
    expect(note.isTask).toBe(false);
    expect(note.eventAt).toBeNull();
    const found = await repo.listNotes({ q: 'segunda linea', unlocked: none });
    expect(found.notes.map((n) => n.id)).toContain(note.id);
  });

  it('creates songs in the music folder by default and rejects empty ones', async () => {
    const r = await repo.createNote({ clientId: 's2', body: '', source: 'web', song: { title: 'Sin carpeta', lyrics: '', chords: '' }, unlocked: none });
    expect(r.note?.folderId).toBe(musica);
    await expect(repo.createNote({ clientId: 's3', body: '', source: 'web', song: { title: ' ', lyrics: '', chords: '' }, unlocked: none })).rejects.toMatchObject({ code: 'invalid' });
  });

  it('edits the song fields and drops the structure when the body is edited as plain text', async () => {
    const r = await repo.createNote({ clientId: 's4', body: '', source: 'web', folderId: musica, song: { title: 'Vieja', lyrics: 'a', chords: 'C' }, unlocked: none });
    const edited = await repo.updateNote(r.note!.id, { song: { title: 'Nueva', lyrics: 'b', chords: 'G D' }, unlocked: none });
    expect(edited.song?.title).toBe('Nueva');
    expect(edited.body).toContain('G D');
    const plain = await repo.updateNote(r.note!.id, { body: 'texto plano', unlocked: none });
    expect(plain.song).toBeNull();
    expect(plain.body).toBe('texto plano');
    await expect(repo.updateNote(r.note!.id, { song: { title: '', lyrics: '', chords: '' }, unlocked: none })).rejects.toMatchObject({ code: 'invalid' });
  });

  it('keeps audio inside the database and serves byte ranges', async () => {
    const r = await repo.createNote({ clientId: 'a1', body: '', source: 'web', folderId: musica, song: { title: 'Con audio', lyrics: '', chords: '' }, unlocked: none });
    const id = r.note!.id;
    expect(r.note?.hasAudio).toBe(false);
    const data = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 251));
    const saved = await repo.saveAudio(id, 'audio/webm;codecs=opus', data, 75, '', none);
    expect(saved.hasAudio).toBe(true);
    expect(saved.audioSeconds).toBe(75);
    const source = await repo.getAudio(id, null, none);
    expect(source).toEqual({ kind: 'local', audioId: 1, mime: 'audio/webm', size: 1000 });
    expect((await repo.readBlobRange(id, 'audio:1', 0, 999))?.equals(data)).toBe(true);
    expect((await repo.readBlobRange(id, 'audio:1', 10, 19))?.equals(data.subarray(10, 20))).toBe(true);
    expect((await repo.readBlobRange(id, 'audio:1', 990, 999))?.equals(data.subarray(990, 1000))).toBe(true);
    const removed = await repo.removeAudio(id, 1, none);
    expect(removed.hasAudio).toBe(false);
    expect(await repo.getAudio(id, null, none)).toBeNull();
  });

  it('refuses audio that is too big, empty or not audio', async () => {
    const r = await repo.createNote({ clientId: 'a2', body: 'nota', source: 'web', unlocked: none });
    await expect(repo.saveAudio(r.note!.id, 'audio/mpeg', bytes(4 * 1024 * 1024 + 1), null, '', none)).rejects.toMatchObject({ code: 'too_large' });
    await expect(repo.saveAudio(r.note!.id, 'audio/mpeg', Buffer.alloc(0), null, '', none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.saveAudio(r.note!.id, 'text/html', bytes(10), null, '', none)).rejects.toMatchObject({ code: 'invalid' });
    const edge = await repo.saveAudio(r.note!.id, 'audio/mpeg', bytes(4 * 1024 * 1024), null, '', none);
    expect(edge.hasAudio).toBe(true);
  });

  it('deletes into a short-lived trash and restores with the same id, fields and audio', async () => {
    const r = await repo.createNote({ clientId: 'd1', body: '', source: 'web', folderId: musica, song: { title: 'Borrable', lyrics: 'letra', chords: 'Em' }, unlocked: none });
    const id = r.note!.id;
    await repo.saveAudio(id, 'audio/ogg', bytes(500), 12, '', none);
    await repo.deleteNote(id, none);
    expect((await repo.listNotes({ q: 'borrable', unlocked: none })).notes).toHaveLength(0);
    const back = await repo.restoreNote(id, none);
    expect(back.id).toBe(id);
    expect(back.song?.title).toBe('Borrable');
    expect(back.folderId).toBe(musica);
    expect(back.hasAudio).toBe(true);
    expect((await repo.readBlobRange(id, 'audio:1', 0, 499))?.length).toBe(500);
    await expect(repo.restoreNote(id, none)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('purges old trash together with its orphan blobs, and restores into the inbox when the folder is gone', async () => {
    const { query } = await import('@/lib/db');
    const own = await repo.createFolder({ name: 'Temporal', unlocked: none });
    const r = await repo.createNote({ clientId: 'd2', body: 'a borrar', source: 'web', folderId: own.id, unlocked: none });
    const id = r.note!.id;
    await repo.saveAudio(id, 'audio/ogg', bytes(100), null, '', none);
    await repo.deleteNote(id, none);
    await repo.deleteFolder(own.id, none);
    const restored = await repo.restoreNote(id, none);
    expect(restored.folderId).toBeNull();
    await repo.deleteNote(id, none);
    await query(`UPDATE notes_trash SET deleted_at = now() - interval '11 minutes' WHERE id = $1`, [id]);
    await repo.purgeTrash(true);
    expect((await query('SELECT 1 FROM notes_trash WHERE id = $1', [id])).length).toBe(0);
    expect((await query('SELECT 1 FROM note_blobs WHERE note_id = $1', [id])).length).toBe(0);
    await expect(repo.restoreNote(id, none)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('keeps recent trash when purging', async () => {
    const r = await repo.createNote({ clientId: 'd3', body: 'reciente', source: 'web', unlocked: none });
    await repo.deleteNote(r.note!.id, none);
    await repo.purgeTrash(true);
    const back = await repo.restoreNote(r.note!.id, none);
    expect(back.body).toBe('reciente');
  });

  it('will not restore into a protected folder that is locked', async () => {
    const secret = await repo.createFolder({ name: 'Secreta', password: 'abcd1234', unlocked: none });
    const open = new Set([secret.id]);
    const r = await repo.createNote({ clientId: 'd4', body: 'secreto', source: 'web', folderId: secret.id, unlocked: open });
    await repo.deleteNote(r.note!.id, open);
    await expect(repo.restoreNote(r.note!.id, none)).rejects.toMatchObject({ code: 'locked' });
    expect((await repo.restoreNote(r.note!.id, open)).body).toBe('secreto');
  });

  it('fills the link preview once and never refetches it by itself', async () => {
    const r = await repo.createNote({ clientId: 'l1', body: 'https://ejemplo.com/tema', source: 'web', unlocked: none });
    expect(r.note?.folderId).toBe(links);
    expect(r.note?.link).toBeNull();
    const first = await repo.previewNote(r.note!.id, false, none);
    expect(first.link).toEqual({ url: 'https://ejemplo.com/tema', title: 'Una canción nueva', description: 'Descripción del sitio', image: 'https://cdn.example.com/portada.jpg' });
    const edited = await repo.updateNote(r.note!.id, { link: { title: 'Mi título', description: 'Mi descripción' }, unlocked: none });
    expect(edited.link?.title).toBe('Mi título');
    expect(edited.link?.image).toBe('https://cdn.example.com/portada.jpg');
    const again = await repo.previewNote(r.note!.id, false, none);
    expect(again.link?.title).toBe('Mi título');
    const forced = await repo.previewNote(r.note!.id, true, none);
    expect(forced.link?.title).toBe('Una canción nueva');
  });

  it('remembers links whose page could not be read and reports it when forced', async () => {
    const r = await repo.createNote({ clientId: 'l2', body: 'https://caido.example.com/x', source: 'web', unlocked: none });
    const quiet = await repo.previewNote(r.note!.id, false, none);
    expect(quiet.link).toEqual({ url: 'https://caido.example.com/x', title: '', description: '', image: null });
    await expect(repo.previewNote(r.note!.id, true, none)).rejects.toMatchObject({ code: 'unreachable' });
    const plain = await repo.createNote({ clientId: 'l3', body: 'sin enlace', source: 'web', unlocked: none });
    await expect(repo.previewNote(plain.note!.id, false, none)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('searches links by their title and description and clears the preview when the address changes', async () => {
    const r = await repo.createNote({ clientId: 'l4', body: 'https://ejemplo.com/otro', source: 'web', unlocked: none });
    await repo.previewNote(r.note!.id, false, none);
    await repo.updateNote(r.note!.id, { link: { title: 'Receta de milanesas', description: 'con papas fritas' }, unlocked: none });
    expect((await repo.listNotes({ q: 'milanesas papas', unlocked: none })).notes.map((n) => n.id)).toContain(r.note!.id);
    const same = await repo.updateNote(r.note!.id, { body: 'https://ejemplo.com/otro y un comentario', unlocked: none });
    expect(same.link?.title).toBe('Receta de milanesas');
    const moved = await repo.updateNote(r.note!.id, { body: 'https://otro-sitio.com/pagina', unlocked: none });
    expect(moved.link).toBeNull();
  });

  it('stores an uploaded cover image and drops it when replaced by an address', async () => {
    const r = await repo.createNote({ clientId: 'l5', body: 'https://ejemplo.com/img', source: 'web', unlocked: none });
    await repo.previewNote(r.note!.id, false, none);
    const id = r.note!.id;
    const withImage = await repo.saveImage(id, 'image/jpeg', bytes(300, 9), none);
    expect(withImage.link?.image).toMatch(new RegExp(`^/api/notes/${id}/image\\?v=\\d+$`));
    expect(await repo.getImage(id, none)).toEqual({ mime: 'image/jpeg', size: 300 });
    expect((await repo.readBlobRange(id, 'image', 0, 299))?.length).toBe(300);
    await expect(repo.saveImage(id, 'image/svg+xml', bytes(10), none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.saveImage(id, 'image/png', bytes(2 * 1024 * 1024 + 1), none)).rejects.toMatchObject({ code: 'too_large' });
    const swapped = await repo.updateNote(id, { link: { title: 't', description: 'd', image: 'http://cdn.example.com/otra.png' }, unlocked: none });
    expect(swapped.link?.image).toBe('https://cdn.example.com/otra.png');
    expect(await repo.getImage(id, none)).toBeNull();
    const cleared = await repo.updateNote(id, { link: { title: 't', description: 'd', image: null }, unlocked: none });
    expect(cleared.link?.image).toBeNull();
  });

  it('refuses images and audio for notes in locked folders', async () => {
    const secret = await repo.createFolder({ name: 'Privada', password: 'clave1234', unlocked: none });
    const open = new Set([secret.id]);
    const r = await repo.createNote({ clientId: 'k1', body: 'https://ejemplo.com/priv', source: 'web', folderId: secret.id, unlocked: open });
    await repo.saveImage(r.note!.id, 'image/png', bytes(50), open);
    await repo.saveAudio(r.note!.id, 'audio/mpeg', bytes(50), null, '', open);
    await expect(repo.getImage(r.note!.id, none)).rejects.toMatchObject({ code: 'locked' });
    await expect(repo.getAudio(r.note!.id, null, none)).rejects.toMatchObject({ code: 'locked' });
    await expect(repo.saveImage(r.note!.id, 'image/png', bytes(50), none)).rejects.toMatchObject({ code: 'locked' });
    await expect(repo.deleteNote(r.note!.id, none)).rejects.toMatchObject({ code: 'locked' });
  });
});
