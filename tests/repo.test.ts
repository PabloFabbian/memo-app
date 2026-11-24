import { beforeAll, describe, expect, it } from 'vitest';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

const none = new Set<number>();

describe('repo (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  beforeAll(async () => {
    repo = await import('@/lib/repo');
  });

  it('seeds folders', async () => {
    const f = await repo.listFolders(none);
    expect(f.length).toBeGreaterThan(15);
    expect(f.find((x) => x.key === 'musica')).toBeTruthy();
    expect(f.find((x) => x.key === 'medico.traumatologia')?.color).toBe('#12A38F');
  });

  it('creates idempotently and classifies', async () => {
    const a = await repo.createNote({ clientId: 'c1', body: 'Turno traumatólogo mañana 15:30', source: 'web', unlocked: none });
    expect(a.duplicate).toBe(false);
    expect(a.note?.eventAt).not.toBeNull();
    expect(a.note?.folderSource).toBe('auto');
    const b = await repo.createNote({ clientId: 'c1', body: 'otra cosa', source: 'web', unlocked: none });
    expect(b.duplicate).toBe(true);
    expect(b.note?.id).toBe(a.note?.id);
  });

  it('paginates and searches without accents', async () => {
    for (let i = 0; i < 5; i += 1) {
      await repo.createNote({ clientId: `p${i}`, body: `nota número ${i} canción`, source: 'web', createdAt: new Date(Date.UTC(2026, 10, 1, 12, i)), unlocked: none });
    }
    const first = await repo.listNotes({ q: 'cancion', limit: 2, unlocked: none });
    expect(first.notes.length).toBe(2);
    expect(first.next).not.toBeNull();
    const second = await repo.listNotes({ q: 'cancion', limit: 2, cursor: first.next, unlocked: none });
    expect(second.notes[0].id).not.toBe(first.notes[0].id);
    const all = await repo.listNotes({ q: 'cancion', limit: 50, unlocked: none });
    expect(all.notes.length).toBe(5);
    expect(new Set(all.notes.map((n) => n.id)).size).toBe(5);
  });

  it('filters tasks and events', async () => {
    await repo.createNote({ clientId: 't1', body: 'Comprar yerba', source: 'web', unlocked: none });
    const tasks = await repo.listNotes({ filter: 'tasks', unlocked: none });
    expect(tasks.notes.some((n) => n.body === 'Comprar yerba')).toBe(true);
    const events = await repo.listNotes({ filter: 'events', unlocked: none });
    expect(events.notes.length).toBeGreaterThan(0);
  });

  it('updates, moves and deletes', async () => {
    const r = await repo.createNote({ clientId: 'u1', body: 'algo suelto', source: 'web', unlocked: none });
    const folders = await repo.listFolders(none);
    const links = folders.find((f) => f.key === 'links')!;
    const moved = await repo.updateNote(r.note!.id, { folderId: links.id, unlocked: none });
    expect(moved.folderId).toBe(links.id);
    expect(moved.folderSource).toBe('manual');
    const done = await repo.updateNote(r.note!.id, { isTask: true, done: true, unlocked: none });
    expect(done.done).toBe(true);
    await repo.deleteNote(r.note!.id, none);
    await expect(repo.updateNote(r.note!.id, { done: false, unlocked: none })).rejects.toThrow();
  });

  it('protected folders hide notes until unlocked', async () => {
    await repo.createFolder({ name: 'Secreta', password: 'clave123', unlocked: none });
    let folders = await repo.listFolders(none);
    const secret = folders.find((f) => f.name === 'Secreta')!;
    expect(secret.hasPassword).toBe(true);
    expect(secret.locked).toBe(true);
    await expect(repo.createNote({ clientId: 's0', body: 'x', source: 'web', folderId: secret.id, unlocked: none })).rejects.toThrow();
    const open = new Set([secret.id]);
    const made = await repo.createNote({ clientId: 's1', body: 'dato privado único', source: 'web', folderId: secret.id, unlocked: open });
    expect(made.note).not.toBeNull();
    expect((await repo.listNotes({ q: 'privado unico', unlocked: none })).notes.length).toBe(0);
    expect((await repo.listNotes({ q: 'privado unico', unlocked: open })).notes.length).toBe(1);
    await expect(repo.listNotes({ folderId: secret.id, unlocked: none })).rejects.toThrow();
    expect(await repo.checkFolderPassword(secret.id, 'clave123')).toBe(true);
    expect(await repo.checkFolderPassword(secret.id, 'mala')).toBe(false);
    folders = await repo.listFolders(none);
    expect(folders.find((f) => f.id === secret.id)?.count).toBe(0);
  });

  it('auto-classified note into protected folder is hidden on create', async () => {
    const folders = await repo.listFolders(none);
    const musica = folders.find((f) => f.key === 'musica')!;
    await repo.createFolder({ name: 'Privada musical', parentId: musica.id, password: 'abcd', unlocked: none });
    const r = await repo.createNote({ clientId: 'm1', body: 'Am G C F', source: 'web', unlocked: none });
    expect(r.note?.folderId).toBe(musica.id);
  });

  it('imports whatsapp batch with duplicates', async () => {
    const items = [
      { clientId: 'wa:x:1', body: 'Comprar pilas', createdAt: new Date(Date.UTC(2026, 10, 18, 17, 0)) },
      { clientId: 'wa:y:1', body: 'Una frase suelta', createdAt: new Date(Date.UTC(2026, 10, 18, 17, 5)) },
    ];
    const a = await repo.importNotes(items, none);
    expect(a.created).toBe(2);
    const b = await repo.importNotes(items, none);
    expect(b.created).toBe(0);
    expect(b.duplicates).toBe(2);
  });

  it('prevents folder cycles and keeps settings', async () => {
    const folders = await repo.listFolders(none);
    const parent = folders.find((f) => f.key === 'objetivos')!;
    const child = folders.find((f) => f.key === 'objetivos.diarios')!;
    await expect(repo.updateFolder(parent.id, { parentId: child.id, unlocked: none })).rejects.toThrow();
    await repo.setSetting('k', 'v');
    expect(await repo.getSetting('k')).toBe('v');
  });

  it('scopes stats and lists to unfiled notes', async () => {
    const plain = await repo.createNote({ clientId: 'un1', body: 'algo sin clasificar para stats', source: 'web', unlocked: none });
    expect(plain.note?.folderId).toBeNull();
    const task = await repo.createNote({ clientId: 'un2', body: 'Comprar pan para stats', source: 'web', unlocked: none });
    expect(task.note?.isTask).toBe(true);

    const all = await repo.stats(none);
    const unfiled = await repo.stats(none, 'none');
    expect(all.total).toBeGreaterThan(unfiled.total);
    expect(unfiled.unfiled).toBe(unfiled.total);
    expect(all.pending).toBeGreaterThan(0);

    const list = await repo.listNotes({ folderId: 'none', limit: 200, unlocked: none });
    expect(list.notes.length).toBe(unfiled.total);
    expect(list.notes.every((n) => n.folderId === null)).toBe(true);
    expect(list.notes.some((n) => n.id === plain.note!.id)).toBe(true);

    const folders = await repo.listFolders(none);
    const objetivos = folders.find((f) => f.key === 'objetivos')!;
    const scoped = await repo.stats(none, objetivos.id);
    const inFolder = await repo.listNotes({ folderId: objetivos.id, limit: 200, unlocked: none });
    expect(scoped.total).toBe(inFolder.notes.length);
  });

  it('seeds the new names and colors', async () => {
    const folders = await repo.listFolders(none);
    expect(folders.find((f) => f.key === 'frases')?.name).toBe('Frases sueltas');
    expect(folders.find((f) => f.key === 'medico')?.name).toBe('Médico Clínico');
    expect(folders.find((f) => f.key === 'psicologa.temas')?.color).toBe('#7E5BEF');
  });

  it('summarizes the home screen', async () => {
    const soon = new Date(Date.now() + 3 * 86400000);
    const p = { y: soon.getUTCFullYear(), m: soon.getUTCMonth() + 1, d: soon.getUTCDate() };
    const ev = await repo.createNote({ clientId: 'h-ev', body: `Reunión con cliente ${p.d}/${p.m} 10:00`, source: 'web', unlocked: none });
    expect(ev.note?.eventAt).not.toBeNull();
    const ses = await repo.createNote({ clientId: 'h-ses', body: `Psicóloga sesión ${p.d}/${p.m} 9:00`, source: 'web', unlocked: none });
    const g1 = await repo.createNote({ clientId: 'h-g1', body: 'Hacer ejercicio todos los días', source: 'web', unlocked: none });
    const g2 = await repo.createNote({ clientId: 'h-g2', body: 'Leer diez páginas todos los días', source: 'web', unlocked: none });
    expect(g1.note?.isTask).toBe(true);
    await repo.updateNote(g2.note!.id, { done: true, unlocked: none });

    const home = await repo.homeSummary(none);
    expect(home.nextEvent?.eventAt).not.toBeNull();
    expect(home.session?.id).toBe(ses.note?.id);
    expect(home.goals.total).toBeGreaterThanOrEqual(2);
    expect(home.goals.done).toBeGreaterThanOrEqual(1);
    expect(home.goals.done).toBeLessThanOrEqual(home.goals.total);
  });

  it('keeps the design order of root folders, also after the order migration', async () => {
    const { query } = await import('@/lib/db');
    const { MIGRATIONS } = await import('@/lib/schema');
    const expected = ['psicologa', 'objetivos', 'frases', 'musica', 'eventos', 'links', 'medico'];
    const rootKeys = async () => (await repo.listFolders(none)).filter((f) => f.parentId === null && expected.includes(f.key ?? '')).map((f) => f.key);
    expect(await rootKeys()).toEqual(expected);
    await query(`UPDATE folders SET position = 500 - id WHERE parent_id IS NULL`);
    expect(await rootKeys()).not.toEqual(expected);
    for (const statement of MIGRATIONS[MIGRATIONS.length - 1]) await query(statement);
    expect(await rootKeys()).toEqual(expected);
  });
});
