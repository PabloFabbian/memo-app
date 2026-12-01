import { beforeAll, describe, expect, it, vi } from 'vitest';
import { folderKind } from '@/components/FolderViews';
import { classify, customClientId, customCollectionId, customDisciplineId } from '@/lib/classify';
import { sidebarKids } from '@/lib/sidebar';
import type { FolderDto } from '@/lib/types';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';
process.env.TELEGRAM_ALLOWED_USER_ID = '42';

vi.mock('@/lib/telegram', () => ({
  sendMessage: async () => {},
  editMessage: async () => {},
  editKeyboard: async () => {},
  answerCallback: async () => {},
  call: async () => ({}),
  openFile: async () => null,
}));

const none = new Set<number>();
const now = new Date('2026-12-01T12:00:00-03:00');

const folder = (over: Partial<FolderDto> & { id: number }): FolderDto => ({
  parentId: null,
  key: null,
  name: `Carpeta ${over.id}`,
  color: '#6B6B6B',
  position: over.id,
  count: 0,
  cover: null,
  hasPassword: false,
  locked: false,
  ...over,
});

const tree: FolderDto[] = [
  folder({ id: 1, key: 'psicologa', name: 'Psicóloga' }),
  folder({ id: 2, key: 'psicologa.temas', parentId: 1 }),
  folder({ id: 3, key: 'psicologa.ejercicios', parentId: 1 }),
  folder({ id: 4, key: 'objetivos', name: 'Objetivos' }),
  folder({ id: 5, key: 'objetivos.diarios', parentId: 4 }),
  folder({ id: 6, key: null, parentId: 4, name: 'Mis metas', position: 20 }),
  folder({ id: 7, key: 'medico', name: 'Médico Clínico' }),
  folder({ id: 8, key: 'medico.traumatologia', parentId: 7 }),
  folder({ id: 9, key: null, parentId: 7, name: 'Cardiología' }),
  folder({ id: 10, key: 'links', name: 'Links' }),
  folder({ id: 11, key: null, parentId: 10, name: 'Recetas', position: 30 }),
  folder({ id: 12, key: null, parentId: 10, name: 'Para ver', position: 25 }),
  folder({ id: 13, key: 'musica', name: 'Música' }),
  folder({ id: 14, key: 'musica.barras', parentId: 13 }),
  folder({ id: 15, key: 'frases', name: 'Frases sueltas' }),
  folder({ id: 16, key: null, parentId: 15, name: 'Otra' }),
  folder({ id: 17, key: null, parentId: 11, name: 'Dentro de una colección' }),
];

describe('sidebar sub-entries', () => {
  const names = (rootId: number | null) => sidebarKids(tree, rootId).map((f) => f.id);

  it('does not unfold Médico Clínico, neither its built-in nor its own disciplines', () => {
    expect(names(7)).toEqual([]);
  });

  it('still hides only the built-in kinds of Objetivos', () => {
    expect(names(4)).toEqual([6]);
  });

  it('keeps unfolding the other sections in their own order', () => {
    expect(names(1)).toEqual([2, 3]);
    expect(names(10)).toEqual([12, 11]);
    expect(names(15)).toEqual([16]);
  });

  it('leaves out the side panel of Música', () => {
    expect(names(13)).toEqual([]);
  });

  it('returns nothing without an active section', () => {
    expect(names(null)).toEqual([]);
    expect(names(999)).toEqual([]);
  });
});

describe('which view a folder gets', () => {
  const kind = (id: number) => folderKind(tree.find((f) => f.id === id), tree);

  it('opens the link collections with the links view', () => {
    expect(kind(10)).toBe('links');
    expect(kind(11)).toBe('links');
    expect(kind(12)).toBe('links');
  });

  it('keeps the other sections and their own folders as they were', () => {
    expect(kind(7)).toBe('medico');
    expect(kind(9)).toBe('medico');
    expect(kind(1)).toBe('psicologa');
    expect(kind(16)).toBeNull();
  });

  it('does not stretch the links view to folders nested inside a collection', () => {
    expect(kind(17)).toBeNull();
  });
});

describe('filing a link into a collection from the bot', () => {
  const folders = [
    { id: 1, parentId: null, key: 'links', name: 'Links' },
    { id: 2, parentId: 1, key: null, name: 'Recetas' },
    { id: 3, parentId: 1, key: null, name: 'Para ver' },
    { id: 4, parentId: 1, key: null, name: 'Para ver después' },
    { id: 5, parentId: 1, key: null, name: 'X' },
    { id: 6, parentId: null, key: 'proyectos', name: 'Proyectos' },
    { id: 7, parentId: 6, key: null, name: 'Café Tortoni' },
  ];
  const tagged = (text: string) => classify(text, now);

  it('picks the collection named after the tag', () => {
    expect(customCollectionId(tagged('#link recetas https://example.com/pasta'), folders)).toBe(2);
    expect(customCollectionId(tagged('https://example.com/pasta #links Recetas'), folders)).toBe(2);
    expect(customCollectionId(tagged('#link RECETAS: https://example.com/pasta'), folders)).toBe(2);
  });

  it('prefers the longest name that fits', () => {
    expect(customCollectionId(tagged('#link para ver https://example.com/a'), folders)).toBe(3);
    expect(customCollectionId(tagged('#link para ver después https://example.com/a'), folders)).toBe(4);
  });

  it('ignores a name that only shows up inside the address', () => {
    expect(customCollectionId(tagged('#link https://recetas.example.com/pasta'), folders)).toBeNull();
    expect(customCollectionId(tagged('#link https://example.com/recetas/pasta'), folders)).toBeNull();
  });

  it('only routes tagged notes, whole words and names of two letters or more', () => {
    expect(customCollectionId(tagged('https://example.com/pasta recetas'), folders)).toBeNull();
    expect(customCollectionId(tagged('#link recetario https://example.com/a'), folders)).toBeNull();
    expect(customCollectionId(tagged('#link x https://example.com/a'), folders)).toBeNull();
    expect(customCollectionId(tagged('#link https://example.com/a'), folders)).toBeNull();
  });

  it('does not touch the other custom folders', () => {
    const c = tagged('#link recetas https://example.com/pasta');
    expect(customClientId(c, folders)).toBeNull();
    expect(customDisciplineId(c, folders)).toBeNull();
    expect(customCollectionId(tagged('#proyecto café tortoni'), folders)).toBeNull();
  });
});

describe('link collections (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  let root: FolderDto;
  let recetas: FolderDto;
  let viajes: FolderDto;
  let counter = 0;

  const make = async (body: string, folderId?: number | null, unlocked: ReadonlySet<number> = none) => {
    counter += 1;
    const r = await repo.createNote({ clientId: `v18-${counter}`, body, source: 'web', folderId, createdAt: now, unlocked });
    return r.note!;
  };
  const collection = async (name: string, parentId: number, password: string | null = null) => {
    const created = await repo.createFolder({ name, parentId, color: null, password, unlocked: none });
    return (await repo.listFolders(none)).find((f) => f.id === created.id)!;
  };
  const withImage = async (body: string, folderId: number, image: string, unlocked: ReadonlySet<number> = none) => {
    const note = await make(body, folderId, unlocked);
    await repo.updateNote(note.id, { link: { title: 'Título', description: '', image }, unlocked });
    return note;
  };
  const fresh = async (id: number) => (await repo.listFolders(none)).find((f) => f.id === id)!;

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    root = (await repo.listFolders(none)).find((f) => f.key === 'links')!;
    recetas = await collection('Recetas', root.id);
    viajes = await collection('Viajes', root.id);
  });

  it('starts every folder without a cover', async () => {
    const folders = await repo.listFolders(none);
    expect(folders.length).toBeGreaterThan(5);
    for (const f of folders) expect(f.cover).toBeNull();
  });

  it('creates collections that take the accent of Links', () => {
    expect(recetas.parentId).toBe(root.id);
    expect(recetas.color).toBe(root.color);
    expect(recetas.key).toBeNull();
  });

  it('files a tagged link into the collection it names, and the rest into Links', async () => {
    const inside = await make('#link recetas https://example.com/pasta');
    expect(inside.folderId).toBe(recetas.id);
    const trip = await make('https://example.com/lisboa #link viajes');
    expect(trip.folderId).toBe(viajes.id);
    const loose = await make('https://example.com/suelto');
    expect(loose.folderId).toBe(root.id);
    const unknown = await make('#link museos https://example.com/arte');
    expect(unknown.folderId).toBe(root.id);
  });

  it('counts the links of a collection and of the whole section', async () => {
    expect((await fresh(recetas.id)).count).toBe(1);
    expect((await fresh(viajes.id)).count).toBe(1);
    expect((await fresh(root.id)).count).toBe(4);
  });

  it('uses the newest image of the collection as its cover', async () => {
    expect((await fresh(recetas.id)).cover).toBeNull();
    await withImage('https://example.com/a', recetas.id, 'https://img.example.com/a.jpg');
    expect((await fresh(recetas.id)).cover).toBe('https://img.example.com/a.jpg');
    await withImage('https://example.com/b', recetas.id, 'https://img.example.com/b.jpg');
    expect((await fresh(recetas.id)).cover).toBe('https://img.example.com/b.jpg');
    expect((await fresh(viajes.id)).cover).toBeNull();
  });

  it('skips links without a picture when choosing the cover', async () => {
    await make('https://example.com/sin-imagen', recetas.id);
    expect((await fresh(recetas.id)).cover).toBe('https://img.example.com/b.jpg');
  });

  it('points the cover at the stored picture when it was uploaded', async () => {
    const note = await withImage('https://example.com/c', viajes.id, 'https://img.example.com/c.jpg');
    const rows = await import('@/lib/db').then((db) => db.query("UPDATE notes SET link = jsonb_set(link, '{image}', '\"local\"') WHERE id = $1 RETURNING updated_at", [note.id]));
    expect(rows).toHaveLength(1);
    expect((await fresh(viajes.id)).cover).toMatch(new RegExp(`^/api/notes/${note.id}/image\\?v=\\d+$`));
  });

  it('gives covers only to the collections of Links', async () => {
    const frases = (await repo.listFolders(none)).find((f) => f.key === 'frases')!;
    const other = await collection('Mis frases', frases.id);
    await withImage('https://example.com/d', other.id, 'https://img.example.com/d.jpg');
    expect((await fresh(other.id)).cover).toBeNull();
    expect((await fresh(root.id)).cover).toBeNull();
  });

  it('hides the cover and the count of a protected collection until it is unlocked', async () => {
    const secret = await collection('Secretos', root.id, 'clave-1234');
    await withImage('https://example.com/e', secret.id, 'https://img.example.com/e.jpg', new Set([secret.id]));
    const closed = await fresh(secret.id);
    expect(closed.locked).toBe(true);
    expect(closed.cover).toBeNull();
    expect(closed.count).toBe(0);
    const open = (await repo.listFolders(new Set([secret.id]))).find((f) => f.id === secret.id)!;
    expect(open.locked).toBe(false);
    expect(open.cover).toBe('https://img.example.com/e.jpg');
    expect(open.count).toBe(1);
  });

  it('returns the links of a deleted collection to the section, leaving protected folders apart', async () => {
    const db = await import('@/lib/db');
    const placeOf = async (id: number) => {
      const rows = await db.query('SELECT folder_id FROM notes WHERE id = $1', [id]);
      return rows[0].folder_id === null ? null : Number(rows[0].folder_id);
    };
    const temp = await collection('Temporal', root.id);
    const inner = await collection('Anidada', temp.id);
    const guarded = await collection('Con clave', temp.id, 'clave-1234');
    const a = await make('https://example.com/a-borrar', temp.id);
    const b = await make('https://example.com/anidado', inner.id);
    const c = await make('https://example.com/protegido', guarded.id, new Set([guarded.id]));
    await repo.deleteFolder(temp.id, none);
    expect(await placeOf(a.id)).toBe(root.id);
    expect(await placeOf(b.id)).toBe(root.id);
    expect(await placeOf(c.id)).toBeNull();
    expect((await repo.listFolders(none)).some((f) => f.id === temp.id)).toBe(false);
  });

  it('leaves unfiled the notes of any other deleted folder', async () => {
    const db = await import('@/lib/db');
    const frases = (await repo.listFolders(none)).find((f) => f.key === 'frases')!;
    const other = await collection('Para borrar', frases.id);
    const note = await make('Una frase', other.id);
    await repo.deleteFolder(other.id, none);
    const rows = await db.query('SELECT folder_id FROM notes WHERE id = $1', [note.id]);
    expect(rows[0].folder_id).toBeNull();
  });

  it('moves a link between collections and back to the section', async () => {
    const note = await make('https://example.com/mover', recetas.id);
    const moved = await repo.updateNote(note.id, { folderId: viajes.id, unlocked: none });
    expect(moved.folderId).toBe(viajes.id);
    const back = await repo.updateNote(note.id, { folderId: root.id, unlocked: none });
    expect(back.folderId).toBe(root.id);
    expect(back.isTask).toBe(false);
  });
});

describe('Temas a charlar as a checklist (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  let entries: typeof import('@/lib/entries');
  let temas: FolderDto;
  let counter = 0;

  const make = async (body: string, folderId: number) => {
    counter += 1;
    const r = await repo.createNote({ clientId: `v18-t${counter}`, body, source: 'web', folderId, createdAt: now, unlocked: none });
    return r.note!;
  };

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    entries = await import('@/lib/entries');
    temas = (await repo.listFolders(none)).find((f) => f.key === 'psicologa.temas')!;
  });

  it('marks a topic as talked about and brings it back', async () => {
    const tema = await make('Revisar cómo viene la semana', temas.id);
    expect(tema.done).toBe(false);
    expect((await repo.updateNote(tema.id, { done: true, unlocked: none })).done).toBe(true);
    expect((await repo.updateNote(tema.id, { done: false, unlocked: none })).done).toBe(false);
  });

  it('keeps notes inside a topic, with their count, like an exercise', async () => {
    const tema = await make('Cómo me siento en el trabajo', temas.id);
    expect(await entries.entryCounts([tema.id], none)).toEqual({});
    await entries.createEntry(tema.id, { body: 'Me cuesta cortar a la hora de salida.' }, none);
    await entries.createEntry(tema.id, { body: 'Probar avisar con anticipación.' }, none);
    expect(await entries.entryCounts([tema.id], none)).toEqual({ [tema.id]: 2 });
    const listed = await entries.listEntries(tema.id, none);
    expect(listed.note.id).toBe(tema.id);
    expect(listed.entries.map((e) => e.body)).toEqual(['Probar avisar con anticipación.', 'Me cuesta cortar a la hora de salida.']);
  });

  it('does not lose its notes when it is marked as done', async () => {
    const tema = await make('Tema con notas', temas.id);
    await entries.createEntry(tema.id, { body: 'Una nota interna.' }, none);
    await repo.updateNote(tema.id, { done: true, unlocked: none });
    expect((await entries.listEntries(tema.id, none)).entries).toHaveLength(1);
  });
});
