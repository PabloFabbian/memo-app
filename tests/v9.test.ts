import { beforeAll, describe, expect, it, vi } from 'vitest';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

const fetchPreview = vi.fn(async (url: string) => {
  if (url.includes('caido')) throw new Error('unreachable');
  return { title: 'Cómo escribir un diario', description: 'Guía corta', image: 'https://cdn.example.com/diario.jpg' };
});

vi.mock('@/lib/preview', () => ({ fetchPreview: (url: string) => fetchPreview(url) }));

const none = new Set<number>();
const png = (n: number, fill = 9) => Buffer.alloc(n, fill);

describe('internal notes of an exercise (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  let entries: typeof import('@/lib/entries');
  let db: typeof import('@/lib/db');
  let ejercicios: number;
  let counter = 0;

  const exercise = async (body = '¿Qué quiero conseguir con la terapia?') => {
    counter += 1;
    const r = await repo.createNote({ clientId: `ex-${counter}`, body, source: 'web', folderId: ejercicios, unlocked: none });
    return r.note!;
  };

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    entries = await import('@/lib/entries');
    db = await import('@/lib/db');
    ejercicios = (await repo.listFolders(none)).find((f) => f.key === 'psicologa.ejercicios')!.id;
  });

  it('keeps internal notes out of every other list, search and count', async () => {
    const note = await exercise();
    const before = await repo.stats(none);
    await entries.createEntry(note.id, { body: 'palabra-interna-zeta que no debe aparecer afuera' }, none);
    await entries.createEntry(note.id, { body: 'otra-interna-omega' }, none);

    expect(await repo.stats(none)).toEqual(before);
    for (const q of ['palabra-interna-zeta', 'otra-interna-omega']) {
      expect((await repo.listNotes({ q, unlocked: none })).notes).toHaveLength(0);
    }
    const everything = await repo.listNotes({ limit: 100, unlocked: none });
    expect(everything.notes.some((n) => n.body.includes('interna'))).toBe(false);
    const inFolder = await repo.listNotes({ folderId: ejercicios, unlocked: none });
    expect(inFolder.notes.map((n) => n.id)).toContain(note.id);
    expect(inFolder.notes.every((n) => !n.body.includes('interna'))).toBe(true);
    const unfiled = await repo.listNotes({ folderId: 'none', limit: 100, unlocked: none });
    expect(unfiled.notes.some((n) => n.body.includes('interna'))).toBe(false);
  });

  it('lists the newest first, trims the text and rejects empty ones', async () => {
    const note = await exercise('Registro de emociones');
    const a = await entries.createEntry(note.id, { body: '  primera  \r\n con salto ' }, none);
    await new Promise((r) => setTimeout(r, 15));
    const b = await entries.createEntry(note.id, { body: 'segunda' }, none);
    expect(a.body).toBe('primera  \n con salto');
    expect(a.noteId).toBe(note.id);
    expect(a.image).toBeNull();
    expect(a.link).toBeNull();
    const listed = await entries.listEntries(note.id, none);
    expect(listed.note.id).toBe(note.id);
    expect(listed.entries.map((e) => e.id)).toEqual([b.id, a.id]);
    await expect(entries.createEntry(note.id, { body: '   ' }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(entries.createEntry(999999, { body: 'x' }, none)).rejects.toMatchObject({ code: 'not_found' });
    expect(await entries.entryCounts([note.id, 999999], none)).toEqual({ [note.id]: 2 });
  });

  it('stores a reference photo with the entry in one step', async () => {
    const note = await exercise();
    const data = png(5000, 3);
    const made = await entries.createEntry(note.id, { body: 'foto de referencia', image: { mime: 'image/jpeg', data } }, none);
    expect(made.image).toMatch(new RegExp(`^/api/entries/${made.id}/image\\?v=\\d+$`));
    const stored = await entries.getEntryImage(made.id, none);
    expect(stored?.mime).toBe('image/jpeg');
    expect(stored?.size).toBe(5000);
    expect(stored?.data.equals(data)).toBe(true);

    const only = await entries.createEntry(note.id, { body: '', image: { mime: 'image/png;charset=x', data: png(100) } }, none);
    expect(only.body).toBe('');
    expect(only.image).not.toBeNull();

    await expect(entries.createEntry(note.id, { body: 'x', image: { mime: 'application/pdf', data: png(10) } }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(entries.createEntry(note.id, { body: 'x', image: { mime: 'image/png', data: Buffer.alloc(0) } }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(entries.createEntry(note.id, { body: 'x', image: { mime: 'image/png', data: png(2 * 1024 * 1024 + 1) } }, none)).rejects.toMatchObject({ code: 'too_large' });
    expect((await entries.listEntries(note.id, none)).entries).toHaveLength(2);
  });

  it('replaces and removes photos but never leaves an entry without content', async () => {
    const note = await exercise();
    const made = await entries.createEntry(note.id, { body: 'con foto', image: { mime: 'image/png', data: png(300, 1) } }, none);
    const swapped = await entries.saveEntryImage(made.id, 'image/webp', png(400, 2), none);
    expect(swapped.image).not.toBeNull();
    expect((await entries.getEntryImage(made.id, none))?.mime).toBe('image/webp');
    expect((await entries.getEntryImage(made.id, none))?.size).toBe(400);

    const bare = await entries.removeEntryImage(made.id, none);
    expect(bare.image).toBeNull();
    expect(await entries.getEntryImage(made.id, none)).toBeNull();

    const photoOnly = await entries.createEntry(note.id, { body: '', image: { mime: 'image/png', data: png(50) } }, none);
    await expect(entries.removeEntryImage(photoOnly.id, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(entries.updateEntry(made.id, { body: ' ' }, none)).rejects.toMatchObject({ code: 'invalid' });
    const cleared = await entries.updateEntry(photoOnly.id, { body: '' }, none);
    expect(cleared.body).toBe('');
    await expect(entries.saveEntryImage(made.id, 'text/html', png(5), none)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('edits the text and keeps or drops the link preview depending on the address', async () => {
    const note = await exercise();
    fetchPreview.mockClear();
    const made = await entries.createEntry(note.id, { body: 'leer esto https://ejemplo.com/diario y pensar' }, none);
    expect(made.link).toBeNull();
    const previewed = await entries.previewEntry(made.id, false, none);
    expect(previewed.link).toEqual({ url: 'https://ejemplo.com/diario', title: 'Cómo escribir un diario', description: 'Guía corta', image: 'https://cdn.example.com/diario.jpg' });
    await entries.previewEntry(made.id, false, none);
    expect(fetchPreview).toHaveBeenCalledTimes(1);

    const same = await entries.updateEntry(made.id, { body: 'leer esto https://ejemplo.com/diario y escribir mucho más' }, none);
    expect(same.link?.title).toBe('Cómo escribir un diario');
    const moved = await entries.updateEntry(made.id, { body: 'ahora https://otro.com/pagina' }, none);
    expect(moved.link).toBeNull();

    const plain = await entries.createEntry(note.id, { body: 'sin links' }, none);
    await expect(entries.previewEntry(plain.id, false, none)).rejects.toMatchObject({ code: 'invalid' });
    const broken = await entries.createEntry(note.id, { body: 'https://caido.example/x' }, none);
    const marked = await entries.previewEntry(broken.id, false, none);
    expect(marked.link).toEqual({ url: 'https://caido.example/x', title: '', description: '', image: null });
    await expect(entries.previewEntry(broken.id, true, none)).rejects.toMatchObject({ code: 'unreachable' });
  });

  it('deletes softly, restores, and purges after the grace period with its photo', async () => {
    const note = await exercise();
    const keep = await entries.createEntry(note.id, { body: 'queda' }, none);
    const gone = await entries.createEntry(note.id, { body: 'se va', image: { mime: 'image/png', data: png(64) } }, none);
    await entries.deleteEntry(gone.id, none);
    expect((await entries.listEntries(note.id, none)).entries.map((e) => e.id)).toEqual([keep.id]);
    expect(await entries.entryCounts([note.id], none)).toEqual({ [note.id]: 1 });
    await expect(entries.updateEntry(gone.id, { body: 'x' }, none)).rejects.toMatchObject({ code: 'not_found' });

    const back = await entries.restoreEntry(gone.id, none);
    expect(back.id).toBe(gone.id);
    expect(back.image).not.toBeNull();
    expect((await entries.getEntryImage(gone.id, none))?.size).toBe(64);

    await entries.deleteEntry(gone.id, none);
    await repo.purgeTrash(true, Date.now() + 30 * 60 * 1000);
    await expect(entries.restoreEntry(gone.id, none)).rejects.toMatchObject({ code: 'not_found' });
    const blobs = await db.query('SELECT count(*)::int AS n FROM entry_blobs WHERE entry_id = $1', [gone.id]);
    expect(Number(blobs[0].n)).toBe(0);
    expect((await entries.listEntries(note.id, none)).entries.map((e) => e.id)).toEqual([keep.id]);
  });

  it('travels with the exercise through the trash and disappears with it', async () => {
    const note = await exercise();
    const made = await entries.createEntry(note.id, { body: 'adentro', image: { mime: 'image/png', data: png(32) } }, none);
    await repo.deleteNote(note.id, none);
    await expect(entries.listEntries(note.id, none)).rejects.toMatchObject({ code: 'not_found' });
    await expect(entries.createEntry(note.id, { body: 'x' }, none)).rejects.toMatchObject({ code: 'not_found' });
    expect(await entries.entryCounts([note.id], none)).toEqual({});
    await repo.purgeTrash(true);
    expect((await db.query('SELECT count(*)::int AS n FROM note_entries WHERE id = $1', [made.id]))[0].n).toBe(1);

    await repo.restoreNote(note.id, none);
    const again = await entries.listEntries(note.id, none);
    expect(again.entries.map((e) => e.id)).toEqual([made.id]);
    expect(again.entries[0].image).not.toBeNull();

    await repo.deleteNote(note.id, none);
    await repo.purgeTrash(true, Date.now() + 30 * 60 * 1000);
    expect((await db.query('SELECT count(*)::int AS n FROM note_entries WHERE id = $1', [made.id]))[0].n).toBe(0);
    expect((await db.query('SELECT count(*)::int AS n FROM entry_blobs WHERE entry_id = $1', [made.id]))[0].n).toBe(0);
  });

  it('removes the entries of notes that were deleted without going through the trash', async () => {
    const note = await exercise();
    const made = await entries.createEntry(note.id, { body: 'huérfana', image: { mime: 'image/png', data: png(16) } }, none);
    await db.query('DELETE FROM notes WHERE id = $1', [note.id]);
    await repo.purgeTrash(true);
    expect((await db.query('SELECT count(*)::int AS n FROM note_entries WHERE id = $1', [made.id]))[0].n).toBe(0);
    expect((await db.query('SELECT count(*)::int AS n FROM entry_blobs WHERE entry_id = $1', [made.id]))[0].n).toBe(0);
  });

  it('refuses to restore an entry whose exercise is in the trash', async () => {
    const note = await exercise();
    const made = await entries.createEntry(note.id, { body: 'x' }, none);
    await entries.deleteEntry(made.id, none);
    await repo.deleteNote(note.id, none);
    await expect(entries.restoreEntry(made.id, none)).rejects.toMatchObject({ code: 'not_found' });
    await repo.restoreNote(note.id, none);
    expect((await entries.restoreEntry(made.id, none)).id).toBe(made.id);
  });

  it('follows the lock of the folder that holds the exercise', async () => {
    const created = await repo.createFolder({ name: 'Privada', password: 'clave123', unlocked: none });
    const open = new Set([created.id]);
    const r = await repo.createNote({ clientId: 'lk-1', body: 'Ejercicio privado', source: 'web', folderId: created.id, unlocked: open });
    const note = r.note!;
    const made = await entries.createEntry(note.id, { body: 'secreto', image: { mime: 'image/png', data: png(20) } }, open);

    await expect(entries.listEntries(note.id, none)).rejects.toMatchObject({ code: 'locked' });
    await expect(entries.createEntry(note.id, { body: 'x' }, none)).rejects.toMatchObject({ code: 'locked' });
    await expect(entries.updateEntry(made.id, { body: 'x' }, none)).rejects.toMatchObject({ code: 'locked' });
    await expect(entries.deleteEntry(made.id, none)).rejects.toMatchObject({ code: 'locked' });
    await expect(entries.getEntryImage(made.id, none)).rejects.toMatchObject({ code: 'locked' });
    await expect(entries.previewEntry(made.id, false, none)).rejects.toMatchObject({ code: 'locked' });
    await expect(entries.saveEntryImage(made.id, 'image/png', png(5), none)).rejects.toMatchObject({ code: 'locked' });
    expect(await entries.entryCounts([note.id], none)).toEqual({});

    expect((await entries.listEntries(note.id, open)).entries).toHaveLength(1);
    expect(await entries.entryCounts([note.id], open)).toEqual({ [note.id]: 1 });
  });

  it('counts only visible entries and ignores bad ids', async () => {
    expect(await entries.entryCounts([], none)).toEqual({});
    expect(await entries.entryCounts([Number.NaN, -4, 0], none)).toEqual({});
    const a = await exercise();
    const b = await exercise();
    await entries.createEntry(a.id, { body: '1' }, none);
    await entries.createEntry(a.id, { body: '2' }, none);
    await entries.createEntry(b.id, { body: '3' }, none);
    expect(await entries.entryCounts([a.id, b.id, a.id], none)).toEqual({ [a.id]: 2, [b.id]: 1 });
  });
});
