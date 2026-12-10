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
    for (const statement of MIGRATIONS[2]) await query(statement);
    expect(await rootKeys()).toEqual(expected);
  });

  const LIST_KEYS = ['objetivos.diarios', 'objetivos.materiales', 'objetivos.sociales', 'objetivos.anuales'];

  it('seeds the objetivos lists in the requested order', async () => {
    const kids = (await repo.listFolders(none)).filter((f) => f.key?.startsWith('objetivos.')).sort((a, b) => a.position - b.position);
    expect(kids.map((f) => f.key)).toEqual([...LIST_KEYS, 'objetivos.semanales', 'objetivos.mensuales', 'objetivos.extras']);
    expect(kids.map((f) => f.name).slice(0, 4)).toEqual(['Diarios', 'Materiales', 'Sociales', 'De año']);
  });

  it('keeps every note of the objetivos lists tickable', async () => {
    const folders = await repo.listFolders(none);
    const tagged = await repo.createNote({ clientId: 'gt-1', body: 'Quiero entender mejor mis finanzas #obj', source: 'web', unlocked: none });
    expect(tagged.note?.isTask).toBe(true);
    expect(tagged.note?.folderId).toBe(folders.find((f) => f.key === 'objetivos.extras')?.id);
    const plain = await repo.createNote({ clientId: 'gt-2', body: 'Una idea para organizar la semana', source: 'web', unlocked: none });
    expect(plain.note?.isTask).toBe(false);
    const sociales = folders.find((f) => f.key === 'objetivos.sociales')!;
    const moved = await repo.updateNote(plain.note!.id, { folderId: sociales.id, unlocked: none });
    expect(moved.isTask).toBe(true);
    const manual = await repo.createNote({ clientId: 'gt-3', body: 'Cena con la familia', source: 'web', folderId: sociales.id, unlocked: none });
    expect(manual.note?.isTask).toBe(true);
  });

  it('builds the goal lists for the home screen', async () => {
    const mk = (id: string, body: string) => repo.createNote({ clientId: id, body, source: 'web', unlocked: none });
    const a = await mk('gl-1', 'Ahorrar para la notebook #material');
    const b = await mk('gl-2', 'Cambiar el monitor #material');
    await mk('gl-4', 'Terminar la carrera #año');
    await repo.updateNote(a.note!.id, { done: true, unlocked: none });

    const home = await repo.homeSummary(none);
    expect(home.lists.map((l) => l.key)).toEqual(LIST_KEYS);
    const materiales = home.lists.find((l) => l.key === 'objetivos.materiales')!;
    expect(materiales.name).toBe('Materiales');
    expect(materiales.total).toBe(2);
    expect(materiales.done).toBe(1);
    expect(materiales.items.map((n) => n.id)).toEqual([b.note!.id, a.note!.id]);
    expect(home.lists.find((l) => l.key === 'objetivos.anuales')?.name).toBe('De año');
    const daily = home.lists.find((l) => l.key === 'objetivos.diarios')!;
    expect(home.goals).toEqual({ done: daily.done, total: daily.total });
    expect(materiales.items.every((n) => n.isTask)).toBe(true);
  });

  it('shows only today for finished daily goals and lists every pending goal', async () => {
    const { query } = await import('@/lib/db');
    const folders = await repo.listFolders(none);
    const diarios = folders.find((f) => f.key === 'objetivos.diarios')!;
    const old = await repo.createNote({ clientId: 'dg-old', body: 'Estirar diez minutos', source: 'web', folderId: diarios.id, unlocked: none });
    await repo.updateNote(old.note!.id, { done: true, unlocked: none });
    await query(`UPDATE notes SET updated_at = now() - interval '3 days' WHERE id = $1`, [old.note!.id]);
    const home = await repo.homeSummary(none);
    const daily = home.lists.find((l) => l.key === 'objetivos.diarios')!;
    expect(daily.items.some((n) => n.id === old.note!.id)).toBe(false);

    for (let i = 0; i < 8; i += 1) await repo.createNote({ clientId: `cap-${i}`, body: `Meta social ${i}`, source: 'web', folderId: folders.find((f) => f.key === 'objetivos.sociales')!.id, unlocked: none });
    const capped = (await repo.homeSummary(none)).lists.find((l) => l.key === 'objetivos.sociales')!;
    expect(capped.items.filter((n) => !n.done)).toHaveLength(capped.total - capped.done);
    expect(capped.items.length).toBeGreaterThanOrEqual(8);
    expect(capped.total).toBeGreaterThanOrEqual(8);
  });

  it('hides protected lists from the home screen until unlocked', async () => {
    const { query } = await import('@/lib/db');
    const sociales = (await repo.listFolders(none)).find((f) => f.key === 'objetivos.sociales')!;
    await query(`UPDATE folders SET password_hash = 'x:y' WHERE id = $1`, [sociales.id]);
    expect((await repo.homeSummary(none)).lists.map((l) => l.key)).not.toContain('objetivos.sociales');
    expect((await repo.homeSummary(new Set([sociales.id]))).lists.map((l) => l.key)).toContain('objetivos.sociales');
    await query(`UPDATE folders SET password_hash = NULL WHERE id = $1`, [sociales.id]);
  });

  it('tracks imported chats by name and deletes them without touching protected folders', async () => {
    const at = (m: number) => new Date(Date.UTC(2026, 2, 4, 12, m));
    const before = await repo.listImports(none);
    const a = await repo.importNotes(
      [
        { clientId: 'ib-a1', body: 'Primer mensaje del chat A', createdAt: at(0) },
        { clientId: 'ib-a2', body: 'Segundo mensaje del chat A', createdAt: at(1) },
      ],
      none,
      'Chat A',
    );
    expect(a.created).toBe(2);
    await repo.importNotes([{ clientId: 'ib-b1', body: 'Mensaje del chat B', createdAt: at(2) }], none, 'Chat B');
    await repo.importNotes([{ clientId: 'ib-l1', body: 'Mensaje viejo sin nombre', createdAt: at(3) }], none);

    const listed = await repo.listImports(none);
    expect(listed.batches.find((b) => b.name === 'Chat A')?.count).toBe(2);
    expect(listed.batches.find((b) => b.name === 'Chat B')?.count).toBe(1);
    expect(listed.legacy).toBe(before.legacy + 1);

    const hiddenFolder = await repo.createFolder({ name: 'Oculta de importados', password: 'clave123', unlocked: none });
    const open = new Set([hiddenFolder.id]);
    const secret = await repo.createNote({ clientId: 'ib-s1', body: 'Importado y protegido', source: 'web', unlocked: open, folderId: hiddenFolder.id });
    const { query } = await import('@/lib/db');
    await query(`UPDATE notes SET source = 'whatsapp', import_batch = 'Chat A' WHERE id = $1`, [secret.note!.id]);
    expect((await repo.listImports(none)).batches.find((b) => b.name === 'Chat A')?.count).toBe(2);

    const removed = await repo.deleteImports({ batch: 'Chat A' }, none);
    expect(removed).toEqual({ deleted: 2, skipped: 1 });
    expect((await repo.listImports(open)).batches.find((b) => b.name === 'Chat A')?.count).toBe(1);
    expect((await repo.listImports(none)).batches.find((b) => b.name === 'Chat A')).toBeUndefined();
    expect((await repo.listImports(none)).batches.find((b) => b.name === 'Chat B')?.count).toBe(1);

    const legacy = await repo.deleteImports({ legacy: true }, none);
    expect(legacy.deleted).toBe(before.legacy + 1);
    expect((await repo.listImports(none)).legacy).toBe(0);
    expect((await repo.listImports(none)).batches.find((b) => b.name === 'Chat B')?.count).toBe(1);
  });

  it('adds the objetivos lists to databases created before them', async () => {
    const { query } = await import('@/lib/db');
    const { MIGRATIONS } = await import('@/lib/schema');
    const extras = (await repo.listFolders(none)).find((f) => f.key === 'objetivos.extras')!;
    await query(`DELETE FROM folders WHERE key IN ('objetivos.materiales', 'objetivos.sociales', 'objetivos.largo_plazo')`);
    await query(`UPDATE folders SET name = 'Anuales', position = 40 WHERE key = 'objetivos.anuales'`);
    const idea = await repo.createNote({ clientId: 'mg-1', body: 'Quiero ordenar mis ideas del taller', source: 'web', folderId: extras.id, unlocked: none });
    await query(`UPDATE notes SET is_task = false WHERE id = $1`, [idea.note!.id]);

    for (const statement of MIGRATIONS[4]) await query(statement);
    for (const statement of MIGRATIONS[4]) await query(statement);
    for (const statement of MIGRATIONS[8]) await query(statement);

    const kids = (await repo.listFolders(none)).filter((f) => f.key?.startsWith('objetivos.')).sort((a, b) => a.position - b.position);
    expect(kids.map((f) => f.key)).toEqual([...LIST_KEYS, 'objetivos.semanales', 'objetivos.mensuales', 'objetivos.extras']);
    expect(kids.find((f) => f.key === 'objetivos.anuales')?.name).toBe('De año');
    expect(kids.some((f) => f.key === 'objetivos.largo_plazo')).toBe(false);
    const after = await repo.listNotes({ q: 'ordenar mis ideas del taller', unlocked: none });
    expect(after.notes[0].isTask).toBe(true);
  });
  it('retires the Largo plazo list and keeps its notes in Extras', async () => {
    const { query } = await import('@/lib/db');
    const { MIGRATIONS } = await import('@/lib/schema');
    const parent = (await repo.listFolders(none)).find((f) => f.key === 'objetivos')!;
    await query(`INSERT INTO folders (parent_id, key, name, color, position) VALUES ($1, 'objetivos.largo_plazo', 'Largo plazo', '#2FA866', 5)`, [parent.id]);
    const old = (await repo.listFolders(none)).find((f) => f.key === 'objetivos.largo_plazo')!;
    await repo.createNote({ clientId: 'lp-1', body: 'Aprender japonés para viajar', source: 'web', folderId: old.id, unlocked: none });
    for (let i = 0; i < 2; i += 1) for (const statement of MIGRATIONS[8]) await query(statement);
    const folders = await repo.listFolders(none);
    expect(folders.some((f) => f.key === 'objetivos.largo_plazo')).toBe(false);
    const moved = await repo.listNotes({ q: 'Aprender japonés para viajar', unlocked: none });
    expect(moved.notes[0].folderId).toBe(folders.find((f) => f.key === 'objetivos.extras')!.id);
  });

  it('gathers every dated note in the Eventos folder, except those in locked folders', async () => {
    const folders = await repo.listFolders(none);
    const eventos = folders.find((f) => f.key === 'eventos')!;
    const medico = folders.find((f) => f.key === 'medico')!;
    const dated = await repo.createNote({ clientId: 'ev-1', body: 'Control con la nutricionista mañana 9:00', source: 'web', folderId: medico.id, unlocked: none });
    const plain = await repo.createNote({ clientId: 'ev-2', body: 'Receta de la nutricionista guardada', source: 'web', folderId: medico.id, unlocked: none });
    const vault = await repo.createFolder({ name: 'Reservada con fechas', password: 'clave123', unlocked: none });
    const open = new Set([vault.id]);
    const secret = await repo.createNote({ clientId: 'ev-3', body: 'Estudio privado mañana 8:00', source: 'web', folderId: vault.id, unlocked: open });

    const list = await repo.listNotes({ folderId: eventos.id, unlocked: none });
    const ids = list.notes.map((n) => n.id);
    expect(ids).toContain(dated.note!.id);
    expect(ids).not.toContain(plain.note!.id);
    expect(ids).not.toContain(secret.note!.id);
    expect((await repo.listNotes({ folderId: eventos.id, unlocked: open })).notes.map((n) => n.id)).toContain(secret.note!.id);
    expect((await repo.listNotes({ folderId: eventos.id, filter: 'tasks', unlocked: none })).notes.map((n) => n.id)).not.toContain(dated.note!.id);

    const countOf = async (unlocked: ReadonlySet<number>) => (await repo.listFolders(unlocked)).find((f) => f.key === 'eventos')!.count;
    const listed = (await repo.listNotes({ folderId: eventos.id, limit: 100, unlocked: none })).notes.length;
    expect(await countOf(none)).toBe(listed);
    expect(await countOf(open)).toBe(listed + 1);
  });

  it('loads folders, counters, home and the first page in a single call', async () => {
    const { loadState } = await import('@/lib/state');
    const full = await loadState({ unlocked: none, folderId: 'none', limit: 5, notes: true, folders: true });
    expect(full.folders?.length).toBeGreaterThan(15);
    expect(full.scope).not.toBeNull();
    expect(full.home.lists.length).toBe(4);
    expect(full.page?.notes.length).toBeLessThanOrEqual(5);

    const light = await loadState({ unlocked: none, notes: false, folders: false });
    expect(light.page).toBeNull();
    expect(light.folders).toBeNull();
    expect(light.scope).toBeNull();
    expect(light.stats.total).toBeGreaterThan(0);

    const locked = (await repo.listFolders(none)).find((f) => f.hasPassword && f.locked)!;
    await expect(loadState({ unlocked: none, folderId: locked.id, notes: true, folders: true })).rejects.toThrow();
  });

  it('keeps the notes the classifier is unsure about without a folder and lists them in their own scope', async () => {
    const unsure = await repo.createNote({ clientId: 'bj1', body: 'algo suelto sin pistas', source: 'web', unlocked: none });
    expect(unsure.note?.folderId).toBeNull();
    const unfiled = await repo.listNotes({ folderId: 'none', unlocked: none });
    expect(unfiled.notes.some((n) => n.id === unsure.note!.id)).toBe(true);
    expect(unfiled.notes.every((n) => n.folderId === null)).toBe(true);
    expect((await repo.stats(none)).unfiled).toBeGreaterThan(0);

    const target = (await repo.listFolders(none)).find((f) => f.key === 'medico')!;
    await repo.updateNote(unsure.note!.id, { folderId: target.id, unlocked: none });
    expect((await repo.listNotes({ folderId: 'none', unlocked: none })).notes.some((n) => n.id === unsure.note!.id)).toBe(false);
    await repo.updateNote(unsure.note!.id, { folderId: null, unlocked: none });
    expect((await repo.listNotes({ folderId: 'none', unlocked: none })).notes.some((n) => n.id === unsure.note!.id)).toBe(true);
  });

  it('summarizes goals with the weekly history and the streak', async () => {
    const a = await repo.createNote({ clientId: 'go1', body: 'tomar agua #diario', source: 'web', unlocked: none });
    const b = await repo.createNote({ clientId: 'go2', body: 'salir a caminar #diario', source: 'web', unlocked: none });
    await repo.createNote({ clientId: 'go3', body: 'ir al gimnasio esta semana', source: 'web', unlocked: none });
    await repo.updateNote(a.note!.id, { done: true, unlocked: none });
    const g = await repo.objetivos(none);
    const daily = g.lists.find((l) => l.key === 'objetivos.diarios')!;
    expect(daily.items.some((n) => n.id === b.note!.id && !n.done)).toBe(true);
    expect(daily.done).toBeGreaterThanOrEqual(1);
    expect(daily.total).toBeGreaterThan(daily.done);
    expect(g.lists.map((l) => l.key)).toContain('objetivos.semanales');
    expect(g.week).toHaveLength(7);
    expect(g.week[6].today).toBe(true);
    expect(g.week[6].done).toBeGreaterThanOrEqual(1);
    expect(g.streak).toBeGreaterThanOrEqual(1);
  });
  it('ignores message drafts when picking the next therapy session', async () => {
    const folders = await repo.listFolders(none);
    const drafts = folders.find((f) => f.key === 'psicologa.mensajes')!;
    const soon = new Date(Date.now() + 2 * 86400000);
    const draft = await repo.createNote({ clientId: 'dr-1', body: `¿Podemos mover la sesión ${soon.getUTCDate()}/${soon.getUTCMonth() + 1}?`, folderId: drafts.id, source: 'web', unlocked: none });
    expect(draft.note?.folderId).toBe(drafts.id);
    expect(draft.note?.eventAt).not.toBeNull();
    const home = await repo.homeSummary(none);
    expect(home.session?.id).not.toBe(draft.note?.id);
  });
});
