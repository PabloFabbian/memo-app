import { beforeAll, describe, expect, it, vi } from 'vitest';
import { CHECKLIST_KEYS, folderMode, PLAIN_ROOTS, type FolderAccessRow } from '@/lib/access';
import { classify } from '@/lib/classify';
import { daysBetween, dayLabel, formatCount, formatDelta, isPlatform, METRIC_LIMIT, METRIC_MAX, niceTicks, parseMetricDay, parseMetricValue, PLATFORMS, seriesOf, summarize, unitOf, type MetricPoint } from '@/lib/redes';
import { MIGRATIONS } from '@/lib/schema';
import { SEED_FOLDERS } from '@/lib/seed';
import { suggest } from '@/lib/suggest';
import type { FolderDto } from '@/lib/types';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';
process.env.TELEGRAM_ALLOWED_USER_ID = '42';

const sent: string[] = [];
vi.mock('@/lib/telegram', () => ({
  sendMessage: async (_chat: number, text: string) => {
    sent.push(text);
  },
  editMessage: async () => {},
  editKeyboard: async () => {},
  answerCallback: async () => {},
  call: async () => ({}),
  openFile: async () => null,
}));

const none = new Set<number>();
const now = new Date('2026-12-01T12:00:00-03:00');
const rows = (list: [number, number | null, string | null][]): FolderAccessRow[] => list.map(([id, parentId, key]) => ({ id, parentId, key, hasPassword: false }));
const point = (id: number, platform: MetricPoint['platform'], day: string, value: number): MetricPoint => ({ id, platform, day, value });

describe('metric parsing', () => {
  it('accepts real calendar days only', () => {
    expect(parseMetricDay('2026-11-30')).toBe('2026-11-30');
    expect(parseMetricDay('  2024-02-29 ')).toBe('2024-02-29');
    for (const bad of ['2026-02-30', '2025-02-29', '2026-13-01', '2026-00-10', '2026-11-00', '1999-12-31', '2101-01-01', '30/11/2026', '2026-1-5', '', 20261130, null, undefined]) {
      expect(parseMetricDay(bad)).toBeNull();
    }
  });

  it('accepts whole non-negative numbers up to the cap', () => {
    expect(parseMetricValue(0)).toBe(0);
    expect(parseMetricValue(1234)).toBe(1234);
    expect(parseMetricValue('1234')).toBe(1234);
    expect(parseMetricValue(' 12 ')).toBe(12);
    expect(parseMetricValue(METRIC_MAX)).toBe(METRIC_MAX);
    for (const bad of ['', '  ', '1.5', '1,5', '12abc', '-1', -1, 1.5, METRIC_MAX + 1, Number.NaN, Number.POSITIVE_INFINITY, null, undefined, true, {}]) {
      expect(parseMetricValue(bad)).toBeNull();
    }
  });

  it('knows the three platforms', () => {
    expect([...PLATFORMS]).toEqual(['instagram', 'linkedin', 'portfolio']);
    expect(isPlatform('instagram')).toBe(true);
    for (const bad of ['tiktok', 'Instagram', '', null, 3]) expect(isPlatform(bad)).toBe(false);
  });
});

describe('metric series', () => {
  it('keeps one platform, ordered by day and then by id', () => {
    const list = [point(4, 'instagram', '2026-11-20', 1100), point(1, 'linkedin', '2026-11-10', 300), point(3, 'instagram', '2026-11-05', 1000), point(2, 'instagram', '2026-11-20', 1105)];
    expect(seriesOf(list, 'instagram').map((p) => p.id)).toEqual([3, 2, 4]);
    expect(seriesOf(list, 'linkedin').map((p) => p.id)).toEqual([1]);
    expect(seriesOf(list, 'portfolio')).toEqual([]);
  });

  it('counts days across months, years and leap days', () => {
    expect(daysBetween('2026-11-30', '2026-12-01')).toBe(1);
    expect(daysBetween('2026-12-31', '2027-01-01')).toBe(1);
    expect(daysBetween('2024-02-28', '2024-03-01')).toBe(2);
    expect(daysBetween('2026-11-01', '2026-11-01')).toBe(0);
    expect(daysBetween('2026-01-01', '2026-12-31')).toBe(364);
  });

  it('summarizes an empty, a single and a growing series', () => {
    expect(summarize([])).toEqual({ latest: null, previous: null, first: null, delta: null, days: null });
    const one = [point(1, 'instagram', '2026-11-01', 100)];
    expect(summarize(one)).toMatchObject({ latest: one[0], previous: null, delta: null, days: null });
    const many = [point(1, 'instagram', '2026-11-01', 100), point(2, 'instagram', '2026-11-08', 130), point(3, 'instagram', '2026-11-15', 125)];
    const s = summarize(many);
    expect(s.latest?.value).toBe(125);
    expect(s.previous?.value).toBe(130);
    expect(s.first?.value).toBe(100);
    expect(s.delta).toBe(-5);
    expect(s.days).toBe(7);
  });

  it('formats counts with dots and signed changes with a real minus', () => {
    expect(formatCount(0)).toBe('0');
    expect(formatCount(999)).toBe('999');
    expect(formatCount(1000)).toBe('1.000');
    expect(formatCount(1234567)).toBe('1.234.567');
    expect(formatDelta(0)).toBe('0');
    expect(formatDelta(12)).toBe('+12');
    expect(formatDelta(-3)).toBe('−3');
    expect(formatDelta(1500)).toBe('+1.500');
    expect(formatDelta(-12000)).toBe('−12.000');
  });

  it('names the unit in singular and plural', () => {
    expect(unitOf('instagram', 1)).toBe('seguidor');
    expect(unitOf('linkedin', 2)).toBe('seguidores');
    expect(unitOf('portfolio', 1)).toBe('visita');
    expect(unitOf('portfolio', 0)).toBe('visitas');
  });

  it('labels days short and adds the year only for other years', () => {
    expect(dayLabel('2026-11-15', '2026-12-01')).toBe('15 nov');
    expect(dayLabel('2026-01-02', '2026-12-01')).toBe('2 ene');
    expect(dayLabel('2025-11-15', '2026-12-01')).toBe('15 nov 2025');
  });
});

describe('chart ticks', () => {
  it('covers the data with round steps', () => {
    expect(niceTicks(0, 100)).toEqual([0, 50, 100]);
    expect(niceTicks(120, 135)).toEqual([120, 130, 140]);
    expect(niceTicks(1000, 1000)).toEqual([950, 1000, 1050]);
  });

  it('never goes below zero for counts', () => {
    expect(niceTicks(0, 0)[0]).toBe(0);
    expect(niceTicks(2, 3)[0]).toBeGreaterThanOrEqual(0);
  });

  it('always brackets the range with a handful of increasing ticks', () => {
    let seed = 7;
    const next = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let i = 0; i < 400; i += 1) {
      const a = Math.floor(next() * 5000);
      const b = a + Math.floor(next() * (next() < 0.5 ? 40 : 4000));
      const ticks = niceTicks(a, b);
      expect(ticks.length).toBeGreaterThanOrEqual(2);
      expect(ticks.length).toBeLessThanOrEqual(6);
      expect(ticks[0]).toBeLessThanOrEqual(a);
      expect(ticks[ticks.length - 1]).toBeGreaterThanOrEqual(b);
      expect(ticks[0]).toBeGreaterThanOrEqual(0);
      for (let j = 1; j < ticks.length; j += 1) expect(ticks[j]).toBeGreaterThan(ticks[j - 1]);
    }
  });
});

describe('folder modes', () => {
  const folders = rows([
    [1, null, 'redes'],
    [2, 1, 'redes.instagram'],
    [3, 1, 'redes.mejorar'],
    [4, 3, null],
    [5, 1, null],
    [6, null, 'links'],
    [7, 6, null],
    [8, 99, null],
  ]);

  it('declares what is plain and what is a checklist', () => {
    expect([...PLAIN_ROOTS]).toEqual(['redes', 'proyectos']);
    expect([...CHECKLIST_KEYS]).toEqual(['redes.mejorar']);
  });

  it('treats the whole Redes tree as plain notes, except the checklist', () => {
    expect(folderMode(folders, 1)).toBe('plain');
    expect(folderMode(folders, 2)).toBe('plain');
    expect(folderMode(folders, 5)).toBe('plain');
    expect(folderMode(folders, 3)).toBe('task');
  });

  it('keeps folders inside the checklist plain unless they are the checklist itself', () => {
    expect(folderMode(folders, 4)).toBe('plain');
  });

  it('leaves everything else alone', () => {
    expect(folderMode(folders, 6)).toBeNull();
    expect(folderMode(folders, 7)).toBeNull();
    expect(folderMode(folders, null)).toBeNull();
    expect(folderMode(folders, 404)).toBeNull();
    expect(folderMode(folders, 8)).toBeNull();
  });

  it('survives a broken tree', () => {
    const loop = rows([
      [1, 2, null],
      [2, 1, null],
    ]);
    expect(folderMode(loop, 1)).toBeNull();
  });
});

describe('hashtags and suggestions', () => {
  const routes: [string, string][] = [
    ['#instagram carrusel de tips', 'redes.instagram'],
    ['#insta reel nuevo', 'redes.instagram'],
    ['#ig historia con encuesta', 'redes.instagram'],
    ['#linkedin post sobre el proceso', 'redes.linkedin'],
    ['#portfolio sumar caso nuevo', 'redes.portfolio'],
    ['#identidad tono cercano y directo', 'redes.identidad'],
    ['#referente https://www.instagram.com/alguien/', 'redes.referentes'],
    ['#referentes @alguien', 'redes.referentes'],
    ['#seguimiento subió por el reel', 'redes.seguimiento'],
    ['#mejorar cambiar la foto de perfil', 'redes.mejorar'],
    ['#mejora ordenar los destacados', 'redes.mejorar'],
  ];

  it.each(routes)('routes %s', (text, key) => {
    const c = classify(text, now);
    expect(c.folderKey).toBe(key);
    expect(c.folderSource).toBe('tag');
    expect(c.body.startsWith('#')).toBe(false);
  });

  it('strips the tag and keeps the text', () => {
    expect(classify('#instagram carrusel de tips', now).body).toBe('carrusel de tips');
  });

  it('suggests a platform from the words in an untagged note', () => {
    expect(suggest('armar un carrusel para instagram sobre diseño')?.folderKey).toBe('redes.instagram');
    expect(suggest('actualizar el linkedin con los proyectos nuevos')?.folderKey).toBe('redes.linkedin');
    expect(suggest('sumar un caso de estudio al portfolio')?.folderKey).toBe('redes.portfolio');
  });
});

describe('schema and seed', () => {
  const all = MIGRATIONS.flat().join('\n');
  const group = MIGRATIONS.find((m) => m.join('\n').includes('redes_metrics'))!;

  it('creates the metrics table with one value per platform and day', () => {
    expect(all).toContain('CREATE TABLE IF NOT EXISTS redes_metrics');
    expect(all).toMatch(/UNIQUE \(platform, day\)/);
  });

  it('adds Redes to existing databases only after the first seed, and never twice', () => {
    const text = group.join('\n');
    expect(text).toContain("WHERE EXISTS (SELECT 1 FROM settings WHERE key = 'seeded')");
    expect(text.match(/ON CONFLICT \(key\) DO NOTHING/g)?.length).toBeGreaterThanOrEqual(2);
    for (const key of ['redes.instagram', 'redes.linkedin', 'redes.portfolio', 'redes.identidad', 'redes.referentes', 'redes.seguimiento', 'redes.mejorar']) expect(text).toContain(`'${key}'`);
  });

  it('seeds the root and its seven folders on new databases', () => {
    const root = SEED_FOLDERS.find((f) => f.key === 'redes');
    expect(root?.name).toBe('Redes');
    expect(root?.parent).toBeUndefined();
    const kids = SEED_FOLDERS.filter((f) => f.parent === 'redes');
    expect(kids.map((f) => f.key).sort()).toEqual(['redes.identidad', 'redes.instagram', 'redes.linkedin', 'redes.mejorar', 'redes.portfolio', 'redes.referentes', 'redes.seguimiento']);
    expect(kids.map((f) => f.name)).toContain('Por mejorar');
    expect(new Set(SEED_FOLDERS.map((f) => f.key)).size).toBe(SEED_FOLDERS.length);
  });
});

describe('Redes folders and notes (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  let folders: FolderDto[];
  let redes: FolderDto;
  let instagram: FolderDto;
  let linkedin: FolderDto;
  let mejorar: FolderDto;
  let counter = 0;

  const make = async (body: string, folderId?: number | null) => {
    counter += 1;
    const r = await repo.createNote({ clientId: `v15-${counter}`, body, source: 'web', folderId, createdAt: now, unlocked: none });
    return r.note!;
  };
  const key = (k: string) => folders.find((f) => f.key === k)!;

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    folders = await repo.listFolders(none);
    redes = key('redes');
    instagram = key('redes.instagram');
    linkedin = key('redes.linkedin');
    mejorar = key('redes.mejorar');
  });

  it('has one root and seven folders on a fresh database', () => {
    expect(folders.filter((f) => f.key === 'redes')).toHaveLength(1);
    const kids = folders.filter((f) => f.parentId === redes.id);
    expect(kids).toHaveLength(7);
    expect(kids.every((f) => f.color === redes.color)).toBe(true);
    expect(redes.name).toBe('Redes');
    expect(redes.parentId).toBeNull();
  });

  it('puts the root right before Proyectos at the end of the built-in sections', () => {
    const roots = folders.filter((f) => f.parentId === null).sort((a, b) => a.position - b.position);
    expect(roots.slice(-2).map((f) => f.key)).toEqual(['redes', 'proyectos']);
  });

  it('files a tagged idea in its platform without turning it into a task', async () => {
    const idea = await make('#instagram carrusel con tres errores de portfolio');
    expect(idea.folderId).toBe(instagram.id);
    expect(idea.body).toBe('carrusel con tres errores de portfolio');
    expect(idea.isTask).toBe(false);
    expect(idea.reviewed).toBe(false);
  });

  it('keeps ideas as plain notes even when written as tasks', async () => {
    const idea = await make('#tarea armar la historia de lanzamiento', instagram.id);
    expect(idea.folderId).toBe(instagram.id);
    expect(idea.isTask).toBe(false);
    const other = await make('lista de temas para el mes', linkedin.id);
    expect(other.isTask).toBe(false);
  });

  it('marks an idea as published and back without touching the text', async () => {
    const idea = await make('post sobre cómo documento un proyecto', linkedin.id);
    const on = await repo.updateNote(idea.id, { reviewed: true, unlocked: none });
    expect(on.reviewed).toBe(true);
    expect(on.body).toBe(idea.body);
    expect(on.isTask).toBe(false);
    const off = await repo.updateNote(idea.id, { reviewed: false, unlocked: none });
    expect(off.reviewed).toBe(false);
  });

  it('turns everything in Por mejorar into a checklist item', async () => {
    const item = await make('cambiar la foto de perfil', mejorar.id);
    expect(item.isTask).toBe(true);
    expect(item.done).toBe(false);
    const done = await repo.updateNote(item.id, { done: true, unlocked: none });
    expect(done.done).toBe(true);
    const undone = await repo.updateNote(item.id, { done: false, unlocked: none });
    expect(undone.done).toBe(false);
    const tagged = await make('#mejorar ordenar los destacados', undefined);
    expect(tagged.folderId).toBe(mejorar.id);
    expect(tagged.isTask).toBe(true);
  });

  it('adjusts the mode when a note moves in or out', async () => {
    const goal = await make('#diario tomar agua');
    expect(goal.isTask).toBe(true);
    await repo.updateNote(goal.id, { done: true, unlocked: none });
    const moved = await repo.updateNote(goal.id, { folderId: instagram.id, unlocked: none });
    expect(moved.folderId).toBe(instagram.id);
    expect(moved.isTask).toBe(false);
    expect(moved.done).toBe(false);

    const loose = await make('una nota suelta para ordenar');
    expect(loose.isTask).toBe(false);
    const asItem = await repo.updateNote(loose.id, { folderId: mejorar.id, unlocked: none });
    expect(asItem.isTask).toBe(true);
    const back = await repo.updateNote(loose.id, { folderId: linkedin.id, unlocked: none });
    expect(back.isTask).toBe(false);
    expect(back.done).toBe(false);
  });

  it('shows every platform inside the Redes root and only its own notes inside a platform', async () => {
    const all = await repo.listNotes({ folderId: redes.id, limit: 100, unlocked: none });
    const own = await repo.listNotes({ folderId: instagram.id, limit: 100, unlocked: none });
    expect(own.notes.length).toBeGreaterThanOrEqual(3);
    expect(own.notes.every((n) => n.folderId === instagram.id)).toBe(true);
    const places = new Set(all.notes.map((n) => n.folderId));
    expect(places.has(instagram.id)).toBe(true);
    expect(places.has(linkedin.id)).toBe(true);
    expect(places.has(mejorar.id)).toBe(true);
    const after = await repo.listFolders(none);
    const total = after.filter((f) => f.parentId === redes.id).reduce((sum, f) => sum + f.count, 0);
    expect(after.find((f) => f.key === 'redes')!.count).toBe(total);
    expect(after.find((f) => f.key === 'redes')!.count).toBe(all.notes.length);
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

  it('saves #instagram into its folder', async () => {
    sent.length = 0;
    await bot.handleUpdate({ update_id: 1, message: { ...base, message_id: 201, text: '#instagram idea de reel con bastidores' } });
    expect(sent[0]).toContain('Guardado · Redes › Instagram');
    const page = await repo.listNotes({ q: 'bastidores', unlocked: none });
    expect(page.notes[0].body).toBe('idea de reel con bastidores');
    expect(page.notes[0].isTask).toBe(false);
  });

  it('saves #mejorar as a pending item', async () => {
    sent.length = 0;
    await bot.handleUpdate({ update_id: 2, message: { ...base, message_id: 202, text: '#mejorar escribir una bio más corta' } });
    expect(sent[0]).toContain('Redes › Por mejorar');
    const page = await repo.listNotes({ q: 'bio mas corta', unlocked: none });
    expect(page.notes[0].isTask).toBe(true);
    expect(page.notes[0].done).toBe(false);
  });

  it('lists the tags in the help', async () => {
    sent.length = 0;
    await bot.handleUpdate({ update_id: 3, message: { ...base, message_id: 203, text: '/ayuda' } });
    for (const tag of ['#instagram', '#linkedin', '#portfolio', '#identidad', '#referente', '#seguimiento', '#mejorar']) expect(sent[0]).toContain(tag);
  });
});

describe('metrics (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  let seguimiento: FolderDto;

  const code = (promise: Promise<unknown>) => promise.then(() => 'ok', (e: { code?: string }) => e.code ?? 'error');

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    seguimiento = (await repo.listFolders(none)).find((f) => f.key === 'redes.seguimiento')!;
  });

  it('starts empty', async () => {
    expect(await repo.listMetrics(none)).toEqual([]);
  });

  it('records a value for today when no day is given', async () => {
    const list = await repo.addMetric({ platform: 'instagram', value: 1200, unlocked: none }, now);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ platform: 'instagram', day: '2026-12-01', value: 1200 });
    expect(typeof list[0].id).toBe('number');
  });

  it('replaces the value of the same platform and day instead of adding another', async () => {
    const first = await repo.listMetrics(none);
    const list = await repo.addMetric({ platform: 'instagram', value: 1210, unlocked: none }, now);
    expect(list.filter((m) => m.platform === 'instagram' && m.day === '2026-12-01')).toHaveLength(1);
    expect(list.find((m) => m.day === '2026-12-01')!.value).toBe(1210);
    expect(list).toHaveLength(first.length);
  });

  it('keeps platforms apart and sorts the history by day', async () => {
    await repo.addMetric({ platform: 'instagram', value: 1100, day: '2026-11-20', unlocked: none }, now);
    await repo.addMetric({ platform: 'instagram', value: 1150, day: '2026-11-25', unlocked: none }, now);
    await repo.addMetric({ platform: 'linkedin', value: 480, day: '2026-12-01', unlocked: none }, now);
    const list = await repo.addMetric({ platform: 'portfolio', value: 95, day: '2026-11-30', unlocked: none }, now);
    expect(list.map((m) => m.day)).toEqual([...list.map((m) => m.day)].sort());
    const insta = seriesOf(list, 'instagram');
    expect(insta.map((m) => m.value)).toEqual([1100, 1150, 1210]);
    expect(seriesOf(list, 'linkedin').map((m) => m.value)).toEqual([480]);
    expect(seriesOf(list, 'portfolio').map((m) => m.value)).toEqual([95]);
    expect(summarize(insta).delta).toBe(60);
  });

  it('accepts a zero and numeric text', async () => {
    const list = await repo.addMetric({ platform: 'portfolio', value: '0', day: '2026-11-29', unlocked: none }, now);
    expect(seriesOf(list, 'portfolio').map((m) => m.value)).toEqual([0, 95]);
  });

  it('rejects anything that is not a platform, a whole number or a real day', async () => {
    expect(await code(repo.addMetric({ platform: 'tiktok', value: 10, unlocked: none }, now))).toBe('invalid');
    expect(await code(repo.addMetric({ platform: 'instagram', value: -1, unlocked: none }, now))).toBe('invalid');
    expect(await code(repo.addMetric({ platform: 'instagram', value: 1.5, unlocked: none }, now))).toBe('invalid');
    expect(await code(repo.addMetric({ platform: 'instagram', value: 'mil', unlocked: none }, now))).toBe('invalid');
    expect(await code(repo.addMetric({ platform: 'instagram', value: METRIC_MAX + 1, unlocked: none }, now))).toBe('invalid');
    expect(await code(repo.addMetric({ platform: 'instagram', value: 10, day: '2026-02-30', unlocked: none }, now))).toBe('invalid');
    expect(await code(repo.addMetric({ platform: 'instagram', value: 10, day: 'ayer', unlocked: none }, now))).toBe('invalid');
    expect((await repo.listMetrics(none)).some((m) => m.value === 10)).toBe(false);
  });

  it('deletes by id and reports a missing one', async () => {
    const list = await repo.listMetrics(none);
    const target = list.find((m) => m.platform === 'portfolio' && m.day === '2026-11-29')!;
    const after = await repo.deleteMetric(target.id, none);
    expect(after.some((m) => m.id === target.id)).toBe(false);
    expect(after).toHaveLength(list.length - 1);
    expect(await code(repo.deleteMetric(target.id, none))).toBe('not_found');
  });

  it('brings a deleted value back when it is recorded again', async () => {
    const list = await repo.addMetric({ platform: 'portfolio', value: 0, day: '2026-11-29', unlocked: none }, now);
    expect(seriesOf(list, 'portfolio').map((m) => m.day)).toEqual(['2026-11-29', '2026-11-30']);
  });

  it('lists only the most recent entries when there are very many', async () => {
    const { query } = await import('@/lib/db');
    await query(`INSERT INTO redes_metrics (platform, day, value) SELECT 'linkedin', ('2020-01-01'::date + g), g FROM generate_series(0, ${METRIC_LIMIT + 49}) AS g ON CONFLICT (platform, day) DO NOTHING`);
    const list = await repo.listMetrics(none);
    expect(list).toHaveLength(METRIC_LIMIT);
    expect(list[list.length - 1].day).toBe('2026-12-01');
    expect(list.map((m) => m.day)).toEqual([...list.map((m) => m.day)].sort());
    await query(`DELETE FROM redes_metrics WHERE day < '2026-01-01'`);
  });

  it('stays closed while Seguimiento is protected and opens with its password', async () => {
    const { query } = await import('@/lib/db');
    const { hashPassword } = await import('@/lib/session');
    await query('UPDATE folders SET password_hash = $1 WHERE id = $2', [hashPassword('clave-de-prueba'), seguimiento.id]);
    try {
      expect(await code(repo.listMetrics(none))).toBe('locked');
      expect(await code(repo.addMetric({ platform: 'instagram', value: 5, unlocked: none }, now))).toBe('locked');
      const target = (await repo.listMetrics(new Set([seguimiento.id])))[0];
      expect(await code(repo.deleteMetric(target.id, none))).toBe('locked');
      const open = new Set([seguimiento.id]);
      expect((await repo.addMetric({ platform: 'instagram', value: 1215, unlocked: open }, now)).length).toBeGreaterThan(0);
    } finally {
      await query('UPDATE folders SET password_hash = NULL WHERE id = $1', [seguimiento.id]);
    }
    expect(await code(repo.listMetrics(none))).toBe('ok');
  });
});

describe('upgrade of an existing database (pglite)', () => {
  it('adds Redes with its folders and the metrics table, and is safe to repeat', async () => {
    const { query } = await import('@/lib/db');
    const repo = await import('@/lib/repo');
    const group = MIGRATIONS.find((m) => m.join('\n').includes('redes_metrics'))!;
    const ordering = MIGRATIONS.find((m) => m.join('\n').includes("WHEN 'psicologa' THEN -7"))!;
    for (const statement of ordering) await query(statement);
    await query(`DELETE FROM folders WHERE key = 'redes' OR key LIKE 'redes.%'`);
    await query('DROP TABLE redes_metrics');
    expect((await repo.listFolders(none)).some((f) => f.key !== null && f.key.startsWith('redes'))).toBe(false);

    for (let i = 0; i < 2; i += 1) for (const statement of group) await query(statement);

    const folders = await repo.listFolders(none);
    const roots = folders.filter((f) => f.key === 'redes');
    expect(roots).toHaveLength(1);
    expect(roots[0].parentId).toBeNull();
    expect(roots[0].color).toBe('#B24FD9');
    const kids = folders.filter((f) => f.parentId === roots[0].id);
    expect(kids.map((f) => f.key).sort()).toEqual(['redes.identidad', 'redes.instagram', 'redes.linkedin', 'redes.mejorar', 'redes.portfolio', 'redes.referentes', 'redes.seguimiento']);
    expect(kids.every((f) => f.color === '#B24FD9')).toBe(true);
    const topLevel = folders.filter((f) => f.parentId === null).sort((a, b) => a.position - b.position || a.id - b.id);
    expect(topLevel.slice(-2).map((f) => f.key)).toEqual(['redes', 'proyectos']);

    expect(await repo.listMetrics(none)).toEqual([]);
    const list = await repo.addMetric({ platform: 'portfolio', value: 7, unlocked: none }, new Date('2026-12-02T10:00:00-03:00'));
    expect(list).toHaveLength(1);
  });
});
