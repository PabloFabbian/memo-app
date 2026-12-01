import { beforeAll, describe, expect, it, vi } from 'vitest';
import { isAside, scopeIds, subtreeIds, type FolderAccessRow } from '@/lib/access';
import { classify } from '@/lib/classify';
import { REFLECTION_MAX } from '@/lib/phrase';
import { MIGRATIONS } from '@/lib/schema';
import { SEED_FOLDERS } from '@/lib/seed';
import type { FolderDto } from '@/lib/types';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';
process.env.TELEGRAM_ALLOWED_USER_ID = '42';

const sent: string[] = [];
const keyboards: unknown[][] = [];
vi.mock('@/lib/telegram', () => ({
  sendMessage: async (_chat: number, text: string) => {
    sent.push(text);
  },
  editMessage: async () => {},
  editKeyboard: async (_chat: number, _id: number, keyboard: unknown[]) => {
    keyboards.push(keyboard);
  },
  answerCallback: async () => {},
  call: async () => ({}),
  openFile: async () => null,
}));

const none = new Set<number>();
const now = new Date('2026-12-01T12:00:00-03:00');
const rows = (list: [number, number | null, string | null][]): FolderAccessRow[] => list.map(([id, parentId, key]) => ({ id, parentId, key, hasPassword: false }));
const byNumber = (a: number, b: number) => a - b;

describe('aside folders', () => {
  const folders = rows([
    [1, null, 'musica'],
    [2, 1, 'musica.canciones'],
    [3, 1, 'musica.barras'],
    [4, 3, null],
    [5, null, 'frases'],
    [6, 5, null],
  ]);

  it('only the declared keys are aside', () => {
    expect(isAside('musica.barras')).toBe(true);
    for (const key of ['musica', 'frases', '', null, undefined]) expect(isAside(key)).toBe(false);
  });

  it('leaves the aside subtree out of its parent', () => {
    expect(subtreeIds(folders, 1).sort(byNumber)).toEqual([1, 2, 3, 4]);
    expect(scopeIds(folders, 1).sort(byNumber)).toEqual([1, 2]);
  });

  it('keeps the aside folder reachable on its own', () => {
    expect(scopeIds(folders, 3).sort(byNumber)).toEqual([3, 4]);
    expect(scopeIds(folders, 4)).toEqual([4]);
  });

  it('is the plain subtree where nothing is aside', () => {
    expect(scopeIds(folders, 5).sort(byNumber)).toEqual(subtreeIds(folders, 5).sort(byNumber));
    expect(scopeIds(folders, 2)).toEqual([2]);
  });
});

describe('schema and seed', () => {
  const all = MIGRATIONS.flat().join('\n');

  it('creates the loose-bars folder under Música on existing databases', () => {
    expect(all).toContain("'musica.barras'");
    expect(all).toContain("WHERE p.key = 'musica'");
    expect(all).toContain('ON CONFLICT (key) DO NOTHING');
  });

  it('adds reflection and reviewed to notes and to the trash', () => {
    for (const table of ['notes', 'notes_trash']) {
      expect(all).toContain(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS reflection text NOT NULL DEFAULT ''`);
      expect(all).toContain(`ALTER TABLE ${table} ADD COLUMN IF NOT EXISTS reviewed boolean NOT NULL DEFAULT false`);
    }
  });

  it('seeds the folder on new databases', () => {
    const seeded = SEED_FOLDERS.find((f) => f.key === 'musica.barras');
    expect(seeded?.parent).toBe('musica');
    expect(seeded?.name).toBe('Barras sueltas');
  });
});

describe('#barra tag', () => {
  it('routes #barra and #barras to the loose bars and strips the tag', () => {
    const one = classify('#barra el mar no tiene dueño', now);
    expect(one.folderKey).toBe('musica.barras');
    expect(one.folderSource).toBe('tag');
    expect(one.body).toBe('el mar no tiene dueño');
    expect(classify('te escribo #barras', now).folderKey).toBe('musica.barras');
  });
});

describe('loose bars (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  let musica: FolderDto;
  let barras: FolderDto;
  let counter = 0;

  const make = async (body: string, folderId?: number | null) => {
    counter += 1;
    const r = await repo.createNote({ clientId: `v13-${counter}`, body, source: 'web', folderId, createdAt: now, unlocked: none });
    return r.note!;
  };

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    const folders = await repo.listFolders(none);
    musica = folders.find((f) => f.key === 'musica')!;
    barras = folders.find((f) => f.key === 'musica.barras')!;
  });

  it('exists under Música', () => {
    expect(barras).toBeDefined();
    expect(barras.parentId).toBe(musica.id);
    expect(barras.name).toBe('Barras sueltas');
  });

  it('files a tagged note there without making it an event or a task', async () => {
    const dated = await make('#barra mañana a las 10 te espero en la esquina');
    expect(dated.folderId).toBe(barras.id);
    expect(dated.eventAt).toBeNull();
    expect(dated.eventHasTime).toBe(false);
    const task = await make('#barra #tarea comprar cuerdas nuevas');
    expect(task.folderId).toBe(barras.id);
    expect(task.isTask).toBe(false);
    const direct = await make('el viernes a las 21 toca la banda', barras.id);
    expect(direct.eventAt).toBeNull();
  });

  it('does not read dates in a bar when it is edited, and still does elsewhere', async () => {
    const bar = await make('una barra sin fecha', barras.id);
    const edited = await repo.updateNote(bar.id, { body: 'el lunes a las 9 pasa algo', unlocked: none });
    expect(edited.eventAt).toBeNull();
    const loose = await make('una nota suelta cualquiera');
    const dated = await repo.updateNote(loose.id, { body: 'el lunes a las 9 pasa algo', unlocked: none });
    expect(dated.eventAt).not.toBeNull();
  });

  it('keeps bars out of the Música list and count, but reachable on their own', async () => {
    const song = await make('Letra de prueba para la lista', musica.id);
    const inMusica = await repo.listNotes({ folderId: musica.id, limit: 100, unlocked: none });
    expect(inMusica.notes.map((n) => n.id)).toContain(song.id);
    expect(inMusica.notes.some((n) => n.folderId === barras.id)).toBe(false);

    const inBarras = await repo.listNotes({ folderId: barras.id, limit: 100, unlocked: none });
    expect(inBarras.notes.length).toBeGreaterThanOrEqual(4);
    expect(inBarras.notes.every((n) => n.folderId === barras.id)).toBe(true);

    const folders = await repo.listFolders(none);
    expect(folders.find((f) => f.key === 'musica')!.count).toBe(inMusica.notes.length);
    expect(folders.find((f) => f.key === 'musica.barras')!.count).toBe(inBarras.notes.length);
  });

  it('still finds bars in a global search and in the general feed', async () => {
    const found = await repo.listNotes({ q: 'esquina', unlocked: none });
    expect(found.notes.some((n) => n.folderId === barras.id)).toBe(true);
    const feed = await repo.listNotes({ limit: 100, unlocked: none });
    expect(feed.notes.some((n) => n.folderId === barras.id)).toBe(true);
  });

  it('moves a note into the bars and back out', async () => {
    const note = await make('Pasa de una carpeta a otra');
    const inside = await repo.updateNote(note.id, { folderId: barras.id, unlocked: none });
    expect(inside.folderId).toBe(barras.id);
    const out = await repo.updateNote(note.id, { folderId: musica.id, unlocked: none });
    expect(out.folderId).toBe(musica.id);
    const inMusica = await repo.listNotes({ folderId: musica.id, limit: 100, unlocked: none });
    expect(inMusica.notes.map((n) => n.id)).toContain(note.id);
  });
});

describe('reflection and review (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  let frases: FolderDto;
  let counter = 0;

  const phrase = async (body = '“Lo importante no se ve”') => {
    counter += 1;
    const r = await repo.createNote({ clientId: `v13-frase-${counter}`, body, source: 'web', folderId: frases.id, createdAt: now, unlocked: none });
    return r.note!;
  };
  const ids = async (q: string) => (await repo.listNotes({ q, limit: 100, unlocked: none })).notes.map((n) => n.id);

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    frases = (await repo.listFolders(none)).find((f) => f.key === 'frases')!;
  });

  it('starts empty and unreviewed', async () => {
    const note = await phrase();
    expect(note.reflection).toBe('');
    expect(note.reviewed).toBe(false);
  });

  it('saves a trimmed reflection and finds the phrase by it', async () => {
    const note = await phrase();
    const saved = await repo.updateNote(note.id, { reflection: '  Me hace pensar en la paciencia\r\ny en el tiempo  ', unlocked: none });
    expect(saved.reflection).toBe('Me hace pensar en la paciencia\ny en el tiempo');
    expect(saved.body).toBe(note.body);
    expect(await ids('paciencia')).toContain(note.id);
    expect(await ids('PACIENCIA')).toContain(note.id);
    expect(await ids('tiempo')).toContain(note.id);
  });

  it('keeps the reflection searchable after the phrase itself is edited', async () => {
    const note = await phrase('“Frase para editar”');
    await repo.updateNote(note.id, { reflection: 'melancolía serena', unlocked: none });
    const edited = await repo.updateNote(note.id, { body: '“Frase ya editada”', unlocked: none });
    expect(edited.reflection).toBe('melancolía serena');
    expect(await ids('melancolia')).toContain(note.id);
    expect(await ids('editada')).toContain(note.id);
  });

  it('drops the reflection from the search once it is cleared', async () => {
    const note = await phrase('“Otra para limpiar”');
    await repo.updateNote(note.id, { reflection: 'palabra-unica-zafiro', unlocked: none });
    expect(await ids('palabra-unica-zafiro')).toContain(note.id);
    const cleared = await repo.updateNote(note.id, { reflection: '   ', unlocked: none });
    expect(cleared.reflection).toBe('');
    expect(await ids('palabra-unica-zafiro')).not.toContain(note.id);
    expect(await ids('limpiar')).toContain(note.id);
  });

  it('caps the reflection length', async () => {
    const note = await phrase('“Una larga”');
    const saved = await repo.updateNote(note.id, { reflection: 'a'.repeat(REFLECTION_MAX + 500), unlocked: none });
    expect(saved.reflection.length).toBeLessThanOrEqual(REFLECTION_MAX);
    expect(saved.reflection.length).toBeGreaterThan(REFLECTION_MAX - 5);
  });

  it('toggles reviewed without touching the text', async () => {
    const note = await phrase('“Para revisar”');
    await repo.updateNote(note.id, { reflection: 'algo que pensar', unlocked: none });
    const on = await repo.updateNote(note.id, { reviewed: true, unlocked: none });
    expect(on.reviewed).toBe(true);
    expect(on.body).toBe(note.body);
    expect(on.reflection).toBe('algo que pensar');
    expect(await ids('revisar')).toContain(note.id);
    const off = await repo.updateNote(note.id, { reviewed: false, unlocked: none });
    expect(off.reviewed).toBe(false);
  });

  it('can save the reflection and mark it reviewed in one go', async () => {
    const note = await phrase('“Las dos cosas juntas”');
    const both = await repo.updateNote(note.id, { reflection: 'ya la pensé', reviewed: true, unlocked: none });
    expect(both.reflection).toBe('ya la pensé');
    expect(both.reviewed).toBe(true);
  });

  it('keeps both through the trash and back', async () => {
    const note = await phrase('“Se va y vuelve”');
    await repo.updateNote(note.id, { reflection: 'vuelve igual', reviewed: true, unlocked: none });
    await repo.deleteNote(note.id, none);
    expect(await ids('vuelve')).not.toContain(note.id);
    const back = await repo.restoreNote(note.id, none);
    expect(back.reflection).toBe('vuelve igual');
    expect(back.reviewed).toBe(true);
    expect(await ids('vuelve')).toContain(note.id);
  });
});

describe('telegram', () => {
  let bot: typeof import('@/lib/bot');
  let repo: typeof import('@/lib/repo');
  const base = { date: Math.floor(now.getTime() / 1000), chat: { id: 1 }, from: { id: 42 } };

  beforeAll(async () => {
    bot = await import('@/lib/bot');
    repo = await import('@/lib/repo');
  });

  it('saves #barra into the loose bars', async () => {
    sent.length = 0;
    await bot.handleUpdate({ update_id: 1, message: { ...base, message_id: 101, text: '#barra tengo el mundo en un frasco' } });
    expect(sent[0]).toContain('Guardado · Música › Barras sueltas');
    const page = await repo.listNotes({ q: 'un frasco', unlocked: none });
    expect(page.notes[0].body).toBe('tengo el mundo en un frasco');
  });

  it('keeps Música and Barras sueltas as destinations in the chooser', async () => {
    sent.length = 0;
    const saved = (await repo.listNotes({ q: 'un frasco', unlocked: none })).notes[0];
    keyboards.length = 0;
    await bot.handleUpdate({ update_id: 2, callback_query: { id: 'cb', from: { id: 42 }, data: `c:${saved.id}`, message: { message_id: 5, chat: { id: 1 } } } });
    const labels = (keyboards[0] as { text: string }[][]).flat().map((b) => b.text);
    expect(labels).toContain('Música');
    expect(labels).toContain('Música › Barras sueltas');
  });

  it('lists the tag in the help', async () => {
    sent.length = 0;
    await bot.handleUpdate({ update_id: 3, message: { ...base, message_id: 102, text: '/ayuda' } });
    expect(sent[0]).toContain('#barra');
  });
});

describe('upgrade of an existing database (pglite)', () => {
  it('adds the loose-bars folder under Música and is safe to repeat', async () => {
    const { query } = await import('@/lib/db');
    const repo = await import('@/lib/repo');
    const group = MIGRATIONS.find((m) => m.join('\n').includes("'musica.barras'"))!;
    await query(`UPDATE folders SET color = '#123456' WHERE key = 'musica'`);
    await query(`DELETE FROM folders WHERE key = 'musica.barras'`);
    expect((await repo.listFolders(none)).some((f) => f.key === 'musica.barras')).toBe(false);

    for (let i = 0; i < 2; i += 1) for (const statement of group) await query(statement);

    const folders = await repo.listFolders(none);
    const parent = folders.find((f) => f.key === 'musica')!;
    const created = folders.filter((f) => f.key === 'musica.barras');
    expect(created).toHaveLength(1);
    expect(created[0].parentId).toBe(parent.id);
    expect(created[0].name).toBe('Barras sueltas');
    expect(created[0].color).toBe('#123456');
  });
});
