import { beforeAll, describe, expect, it } from 'vitest';
import { albumOfSong, albumTag, cleanAlbumDescription, cleanAlbumName } from '@/lib/albums';
import { boardTotals, cleanBoardName, hostOf } from '@/lib/boards';
import { cleanAnswer, cleanConsultaTitle, consultedIds } from '@/lib/consultas';
import { cleanHabitName, habitDays, habitSummary, habitView, parseStoredHabit, type HabitDto, type StoredHabit } from '@/lib/habit';
import { MIGRATIONS } from '@/lib/schema';
import { SEED_FOLDERS } from '@/lib/seed';
import { fromLocal, isDayKey, shiftDay } from '@/lib/time';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

const none = new Set<number>();
const noon = (m: number, d: number) => new Date(Date.UTC(2026, m - 1, d, 15));

describe('schema and seed', () => {
  it('adds the psychologist notes folder to new and existing databases', () => {
    expect(SEED_FOLDERS.find((f) => f.key === 'psicologa.notas')).toMatchObject({ name: 'Notas', parent: 'psicologa' });
    expect(MIGRATIONS.length).toBeGreaterThanOrEqual(21);
    const group = MIGRATIONS.find((m) => m.join('\n').includes(`'psicologa.notas'`))!;
    expect(MIGRATIONS.indexOf(group)).toBe(20);
    const sql = group.join('\n');
    expect(sql).toContain('ON CONFLICT (key) DO NOTHING');
    for (const table of ['board_sections', 'board_tiles', 'consultas', 'consulta_items', 'albums', 'album_songs']) expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
  });
});

describe('board helpers', () => {
  it('cleans names and rejects blanks and long names', () => {
    expect(cleanBoardName('  Cuentas   sueltas ')).toBe('Cuentas sueltas');
    expect(cleanBoardName('   ')).toBeNull();
    expect(cleanBoardName(5)).toBeNull();
    expect(cleanBoardName('x'.repeat(61))).toBeNull();
    expect(cleanBoardName('x'.repeat(60))).toHaveLength(60);
  });

  it('adds the optional amounts of a section by currency', () => {
    const tile = (amount: number | null, currency: 'ARS' | 'USD') => ({ id: 1, sectionId: 1, name: 'x', url: '', amount, currency, color: '' });
    expect(boardTotals([tile(10.1, 'ARS'), tile(20.2, 'ARS'), tile(null, 'ARS'), tile(5, 'USD')])).toEqual({ ARS: 30.3, USD: 5 });
    expect(boardTotals([])).toEqual({ ARS: 0, USD: 0 });
  });

  it('shows the host of a link without www', () => {
    expect(hostOf('https://www.drive.google.com/drive/folders/abc?usp=sharing')).toBe('drive.google.com');
    expect(hostOf('nope')).toBe('');
  });
});

describe('boards (pglite)', () => {
  let boards: typeof import('@/lib/boardsRepo');
  let repo: typeof import('@/lib/repo');
  let gastos: number;
  let proyectos: number;
  let medico: number;
  let client: number;

  beforeAll(async () => {
    boards = await import('@/lib/boardsRepo');
    repo = await import('@/lib/repo');
    const folders = await repo.listFolders(none);
    gastos = folders.find((f) => f.key === 'gastos')!.id;
    proyectos = folders.find((f) => f.key === 'proyectos')!.id;
    medico = folders.find((f) => f.key === 'medico')!.id;
    client = (await repo.createFolder({ name: 'Cliente de prueba QA', parentId: proyectos, color: null, password: null, unlocked: none })).id;
  });

  it('starts empty in every board', async () => {
    expect(await boards.getBoard(gastos, none)).toEqual({ folderId: gastos, sections: [] });
    expect(await boards.getBoard(proyectos, none)).toEqual({ folderId: proyectos, sections: [] });
    expect(await boards.getBoard(client, none)).toEqual({ folderId: client, sections: [] });
  });

  it('only exists in Gastos, Proyectos and each client', async () => {
    await expect(boards.getBoard(medico, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(boards.createSection(medico, 'Algo', none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(boards.getBoard(999999, none)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('creates sections in order and renames them', async () => {
    await boards.createSection(gastos, '  Suscripciones   viejas ', none);
    const two = await boards.createSection(gastos, 'Ahorros', none);
    expect(two.sections.map((s) => s.name)).toEqual(['Suscripciones viejas', 'Ahorros']);
    const renamed = await boards.renameSection(two.sections[1].id, 'Metas', none);
    expect(renamed.sections.map((s) => s.name)).toEqual(['Suscripciones viejas', 'Metas']);
    await expect(boards.renameSection(two.sections[1].id, '  ', none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(boards.createSection(gastos, '', none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(boards.createSection('x', 'Algo', none)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('keeps the boards of different folders apart', async () => {
    await boards.createSection(proyectos, 'A mano', none);
    await boards.createSection(client, 'Accesos', none);
    expect((await boards.getBoard(proyectos, none)).sections.map((s) => s.name)).toEqual(['A mano']);
    expect((await boards.getBoard(client, none)).sections.map((s) => s.name)).toEqual(['Accesos']);
    expect((await boards.getBoard(gastos, none)).sections.map((s) => s.name)).toEqual(['Suscripciones viejas', 'Metas']);
  });

  it('adds tiles with a name, a link, an optional amount and a color', async () => {
    const section = (await boards.getBoard(client, none)).sections[0];
    const board = await boards.createTile({ sectionId: section.id, name: 'Drive del cliente', url: 'drive.google.com/drive/folders/abc123?usp=sharing', color: '#2fa866' }, none);
    expect(board.sections[0].tiles).toEqual([
      { id: expect.any(Number), sectionId: section.id, name: 'Drive del cliente', url: 'https://drive.google.com/drive/folders/abc123?usp=sharing', amount: null, currency: 'ARS', color: '#2FA866' },
    ]);
    const second = await boards.createTile({ sectionId: section.id, name: 'Brief', amount: '1.234,50', currency: 'USD' }, none);
    expect(second.sections[0].tiles.map((t) => [t.name, t.amount, t.currency, t.url])).toEqual([
      ['Drive del cliente', null, 'ARS', 'https://drive.google.com/drive/folders/abc123?usp=sharing'],
      ['Brief', 1234.5, 'USD', ''],
    ]);
  });

  it('rejects bad tiles', async () => {
    const section = (await boards.getBoard(client, none)).sections[0];
    await expect(boards.createTile({ sectionId: section.id, name: '' }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(boards.createTile({ sectionId: section.id, name: 'Link roto', url: 'javascript:alert(1)' }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(boards.createTile({ sectionId: section.id, name: 'Con espacios', url: 'https://a b.com' }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(boards.createTile({ sectionId: section.id, name: 'Monto', amount: 'mucho' }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(boards.createTile({ sectionId: section.id, name: 'Moneda', currency: 'EUR' }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(boards.createTile({ sectionId: section.id, name: 'Color', color: 'rojo' }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(boards.createTile({ sectionId: 999999, name: 'Sin sección' }, none)).rejects.toMatchObject({ code: 'not_found' });
    await expect(boards.createTile({ name: 'Sin sección' }, none)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('edits a tile, clearing what is sent as empty and keeping the rest', async () => {
    const section = (await boards.getBoard(client, none)).sections[0];
    const tile = section.tiles[1];
    const edited = await boards.updateTile(tile.id, { name: 'Brief v2', amount: null, url: 'example.com/brief' }, none);
    const now = edited.sections[0].tiles[1];
    expect(now).toMatchObject({ name: 'Brief v2', amount: null, currency: 'USD', url: 'https://example.com/brief', color: '' });
    const cleared = await boards.updateTile(tile.id, { url: '' }, none);
    expect(cleared.sections[0].tiles[1]).toMatchObject({ name: 'Brief v2', url: '' });
  });

  it('moves a tile to another section of the same folder only', async () => {
    const extra = (await boards.createSection(client, 'Entregas', none)).sections[1];
    const first = (await boards.getBoard(client, none)).sections[0].tiles[0];
    const moved = await boards.updateTile(first.id, { sectionId: extra.id }, none);
    expect(moved.sections[0].tiles.map((t) => t.name)).toEqual(['Brief v2']);
    expect(moved.sections[1].tiles.map((t) => t.name)).toEqual(['Drive del cliente']);
    const foreign = (await boards.getBoard(proyectos, none)).sections[0];
    await expect(boards.updateTile(first.id, { sectionId: foreign.id }, none)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('deletes a tile and deletes a section with its tiles', async () => {
    const board = await boards.getBoard(client, none);
    const gone = await boards.deleteTile(board.sections[0].tiles[0].id, none);
    expect(gone.sections[0].tiles).toEqual([]);
    const without = await boards.deleteSection(board.sections[1].id, none);
    expect(without.sections.map((s) => s.name)).toEqual(['Accesos']);
    await expect(boards.deleteTile(board.sections[1].tiles[0].id, none)).rejects.toMatchObject({ code: 'not_found' });
    await expect(boards.deleteSection(board.sections[1].id, none)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('removes the whole board when the client folder is deleted', async () => {
    const other = (await repo.createFolder({ name: 'Cliente efímero QA', parentId: proyectos, color: null, password: null, unlocked: none })).id;
    const board = await boards.createSection(other, 'Temporal', none);
    await boards.createTile({ sectionId: board.sections[0].id, name: 'Algo' }, none);
    await repo.deleteFolder(other, none);
    const { query } = await import('@/lib/db');
    expect(Number((await query('SELECT count(*)::int AS n FROM board_sections WHERE folder_id = $1', [other]))[0].n)).toBe(0);
    expect(Number((await query('SELECT count(*)::int AS n FROM board_tiles WHERE section_id = $1', [board.sections[0].id]))[0].n)).toBe(0);
  });

  it('refuses a locked client and opens it once unlocked', async () => {
    const locked = (await repo.createFolder({ name: 'Cliente privado QA', parentId: proyectos, color: null, password: 'clave1234', unlocked: none })).id;
    await expect(boards.getBoard(locked, none)).rejects.toMatchObject({ code: 'locked' });
    await expect(boards.createSection(locked, 'Oculta', none)).rejects.toMatchObject({ code: 'locked' });
    const open = new Set([locked]);
    expect((await boards.createSection(locked, 'Visible', open)).sections.map((s) => s.name)).toEqual(['Visible']);
  });

  it('limits sections per folder and tiles per section', async () => {
    const crowded = (await repo.createFolder({ name: 'Cliente lleno QA', parentId: proyectos, color: null, password: null, unlocked: none })).id;
    let board = await boards.getBoard(crowded, none);
    for (let i = 0; i < 30; i += 1) board = await boards.createSection(crowded, `Sección ${i + 1}`, none);
    expect(board.sections).toHaveLength(30);
    await expect(boards.createSection(crowded, 'Una más', none)).rejects.toMatchObject({ code: 'too_large' });
    const { query } = await import('@/lib/db');
    const target = board.sections[0].id;
    await query(`INSERT INTO board_tiles (section_id, name, position) SELECT $1, 'Cuadro ' || g, g FROM generate_series(1, 120) g`, [target]);
    await expect(boards.createTile({ sectionId: target, name: 'Uno más' }, none)).rejects.toMatchObject({ code: 'too_large' });
  });
});

describe('habit view', () => {
  const stored = (over: Partial<StoredHabit> = {}): StoredHabit => ({ start: '2026-12-01', name: '', mode: 'goals', marks: [], ...over });
  const dto = (counts: Record<string, [number, number]>, over: Partial<StoredHabit> = {}): HabitDto => {
    const s = stored(over);
    const map = new Map(Object.entries(counts).map(([day, [total, done]]) => [day, { total, done }]));
    return { start: s.start, name: s.name, mode: s.mode, days: habitDays(s, map) };
  };

  it('validates day keys and shifts them across months and years', () => {
    expect(isDayKey('2026-12-31')).toBe(true);
    expect(isDayKey('2026-02-30')).toBe(false);
    expect(isDayKey('2026-1-3')).toBe(false);
    expect(isDayKey(20261231)).toBe(false);
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftDay('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('cleans the name of the habit', () => {
    expect(cleanHabitName('  Leer   30 min ')).toBe('Leer 30 min');
    expect(cleanHabitName(undefined)).toBe('');
    expect(cleanHabitName('x'.repeat(41))).toBeNull();
    expect(cleanHabitName(3)).toBeNull();
  });

  it('parses what is stored and drops anything strange', () => {
    expect(parseStoredHabit(null)).toBeNull();
    expect(parseStoredHabit('no json')).toBeNull();
    expect(parseStoredHabit('{"start":"mañana"}')).toBeNull();
    expect(parseStoredHabit('{"start":"2026-12-01","name":"Leer","mode":"manual","marks":["2026-12-02","2026-12-02","2027-05-01","x"]}')).toEqual({
      start: '2026-12-01',
      name: 'Leer',
      mode: 'manual',
      marks: ['2026-12-02'],
    });
    expect(parseStoredHabit('{"start":"2026-12-01","mode":"otra"}')?.mode).toBe('goals');
  });

  it('counts a day when every goal picked that day is done', () => {
    const habit = dto({ '2026-12-01': [3, 3], '2026-12-02': [2, 2], '2026-12-03': [3, 2] });
    const view = habitView(habit, '2026-12-04');
    expect(view.cells.slice(0, 5).map((c) => c.state)).toEqual(['done', 'done', 'missed', 'today', 'future']);
    expect(view.count).toBe(2);
    expect(view.broken).toBe(true);
    expect(view.complete).toBe(false);
    expect(view.todayIndex).toBe(3);
  });

  it('treats a day without picked goals as missed once it has passed, and as pending today', () => {
    const habit = dto({});
    expect(habitView(habit, '2026-12-01').cells[0].state).toBe('today');
    expect(habitView(habit, '2026-12-02').cells[0].state).toBe('missed');
  });

  it('uses the live count of today instead of the stored one', () => {
    const habit = dto({ '2026-12-01': [3, 3], '2026-12-02': [3, 1] });
    expect(habitView(habit, '2026-12-02').cells[1].state).toBe('today');
    expect(habitView(habit, '2026-12-02', { total: 3, done: 3 }).cells[1].state).toBe('done');
    expect(habitView(habit, '2026-12-02', { total: 0, done: 0 }).cells[1].state).toBe('today');
    expect(habitView(habit, '2026-12-03', { total: 3, done: 3 }).cells[1].state).toBe('missed');
  });

  it('follows the marks in manual mode and ignores the goals', () => {
    const habit = dto({ '2026-12-01': [3, 3] }, { mode: 'manual', marks: ['2026-12-02'] });
    const view = habitView(habit, '2026-12-03');
    expect(view.cells.slice(0, 3).map((c) => c.state)).toEqual(['missed', 'done', 'today']);
  });

  it('completes at 21 days and knows when the window is over', () => {
    const all = Object.fromEntries(Array.from({ length: 21 }, (_, i) => [shiftDay('2026-12-01', i), [1, 1] as [number, number]]));
    const habit = dto(all);
    const done = habitView(habit, '2026-12-21');
    expect(done.count).toBe(21);
    expect(done.complete).toBe(true);
    expect(done.broken).toBe(false);
    expect(done.over).toBe(false);
    const later = habitView(habit, '2027-01-05');
    expect(later.complete).toBe(true);
    expect(later.over).toBe(true);
    expect(later.todayIndex).toBeNull();
    expect(habitSummary(habit, later)).toContain('hábito creado');
  });

  it('describes progress in words', () => {
    const habit = dto({ '2026-12-01': [1, 1] }, { name: 'Leer' });
    expect(habitSummary(habit, habitView(habit, '2026-12-02'))).toBe('Hábito de 21 días: Leer · 1 de 21 días cumplidos');
    const broken = dto({ '2026-12-01': [1, 0] });
    expect(habitSummary(broken, habitView(broken, '2026-12-03'))).toContain('hay que reiniciar');
  });
});

describe('habit (pglite)', () => {
  let habit: typeof import('@/lib/habitRepo');
  let repo: typeof import('@/lib/repo');
  let diarios: number;
  let counter = 0;

  const goal = async (body: string) => {
    counter += 1;
    return (await repo.createNote({ clientId: `v28-h-${counter}`, body, source: 'web', folderId: diarios, createdAt: new Date(), unlocked: none })).note!;
  };

  beforeAll(async () => {
    habit = await import('@/lib/habitRepo');
    repo = await import('@/lib/repo');
    diarios = (await repo.listFolders(none)).find((f) => f.key === 'objetivos.diarios')!.id;
  });

  it('is empty until a start is chosen', async () => {
    expect(await habit.loadHabit()).toBeNull();
    expect((await repo.homeSummary(none, noon(12, 1))).habit).toBeNull();
  });

  it('starts today with 21 days and no progress', async () => {
    const saved = await habit.saveHabit({ start: '2026-12-01', name: '  Leer  ' }, noon(12, 1));
    expect(saved).toMatchObject({ start: '2026-12-01', name: 'Leer', mode: 'goals' });
    expect(saved!.days).toHaveLength(21);
    expect(saved!.days[0]).toEqual({ day: '2026-12-01', total: 0, done: 0, marked: false });
    expect(saved!.days[20].day).toBe('2026-12-21');
  });

  it('refuses starts in the future, impossible days and long names', async () => {
    await expect(habit.saveHabit({ start: '2026-12-02' }, noon(12, 1))).rejects.toMatchObject({ field: 'start' });
    await expect(habit.saveHabit({ start: '2026-13-01' }, noon(12, 1))).rejects.toMatchObject({ field: 'start' });
    await expect(habit.saveHabit({ start: '2024-01-01' }, noon(12, 1))).rejects.toMatchObject({ field: 'start' });
    await expect(habit.saveHabit({ start: '2026-12-01', name: 'x'.repeat(41) }, noon(12, 1))).rejects.toMatchObject({ field: 'name' });
    await expect(habit.saveHabit({ start: '2026-12-01', mode: 'otro' }, noon(12, 1))).rejects.toMatchObject({ field: 'mode' });
    expect((await habit.loadHabit())!.start).toBe('2026-12-01');
  });

  it('reads the goals picked each day and counts the ones done', async () => {
    const a = await goal('Hábito A');
    const b = await goal('Hábito B');
    await repo.pickGoal(a.id, none, noon(12, 1));
    await repo.pickGoal(b.id, none, noon(12, 1));
    await repo.updateNote(a.id, { done: true, now: noon(12, 1), unlocked: none });
    const partial = (await habit.loadHabit())!.days[0];
    expect(partial).toMatchObject({ total: 2, done: 1 });
    await repo.updateNote(b.id, { done: true, now: noon(12, 1), unlocked: none });
    const full = (await repo.homeSummary(none, noon(12, 1))).habit!;
    expect(full.days[0]).toMatchObject({ total: 2, done: 2 });
    expect(habitView(full, '2026-12-01').cells[0].state).toBe('done');
  });

  it('marks days by hand only inside the window and never in the future', async () => {
    const marked = await habit.markHabitDay('2026-12-01', true, noon(12, 3));
    expect(marked!.days[0].marked).toBe(true);
    await expect(habit.markHabitDay('2026-12-05', true, noon(12, 3))).rejects.toMatchObject({ field: 'day' });
    await expect(habit.markHabitDay('2026-11-30', true, noon(12, 3))).rejects.toMatchObject({ field: 'day' });
    await expect(habit.markHabitDay('2026-12-02', 'si', noon(12, 3))).rejects.toMatchObject({ field: 'day' });
    expect((await habit.markHabitDay('2026-12-01', false, noon(12, 3)))!.days[0].marked).toBe(false);
  });

  it('keeps the marks when the mode changes and drops those outside a new window', async () => {
    await habit.markHabitDay('2026-12-02', true, noon(12, 3));
    const manual = await habit.saveHabit({ start: '2026-12-01', mode: 'manual' }, noon(12, 3));
    expect(manual).toMatchObject({ mode: 'manual', name: 'Leer' });
    expect(manual!.days[1].marked).toBe(true);
    const moved = await habit.saveHabit({ start: '2026-12-03' }, noon(12, 3));
    expect(moved).toMatchObject({ start: '2026-12-03', mode: 'manual' });
    expect(moved!.days.some((d) => d.marked)).toBe(false);
  });

  it('can be removed', async () => {
    expect(await habit.saveHabit({ start: null })).toBeNull();
    expect(await habit.loadHabit()).toBeNull();
    await expect(habit.markHabitDay('2026-12-03', true, noon(12, 3))).rejects.toMatchObject({ field: 'habit' });
  });
});

describe('consultation helpers', () => {
  it('cleans titles and answers', () => {
    expect(cleanConsultaTitle('  Control   anual ')).toBe('Control anual');
    expect(cleanConsultaTitle(undefined)).toBe('');
    expect(cleanConsultaTitle('x'.repeat(81))).toBeNull();
    expect(cleanAnswer('  Todo bien  ')).toBe('Todo bien');
    expect(cleanAnswer(null)).toBe('');
    expect(cleanAnswer('x'.repeat(4001))).toBeNull();
    expect(cleanAnswer(7)).toBeNull();
  });

  it('lists the ids of the consulted notes', () => {
    const note = (id: number) => ({ id }) as never;
    const card = (items: number[]) => ({ id: 1, folderId: 1, day: '2026-12-01', title: '', eventRef: '', event: null, items: items.map((id) => ({ note: note(id), answer: '' })) });
    expect([...consultedIds([card([1, 2]), card([3])])].sort()).toEqual([1, 2, 3]);
  });
});

describe('medical history (pglite)', () => {
  let c: typeof import('@/lib/consultasRepo');
  let repo: typeof import('@/lib/repo');
  let endo: number;
  let trauma: number;
  let medico: number;
  let counter = 0;

  const note = async (folderId: number, body: string) => {
    counter += 1;
    return (await repo.createNote({ clientId: `v28-m-${counter}`, body, source: 'web', folderId, createdAt: new Date(), unlocked: none })).note!;
  };
  const now = noon(12, 9);

  beforeAll(async () => {
    c = await import('@/lib/consultasRepo');
    repo = await import('@/lib/repo');
    const folders = await repo.listFolders(none);
    medico = folders.find((f) => f.key === 'medico')!.id;
    endo = folders.find((f) => f.key === 'medico.endocrinologia')!.id;
    trauma = folders.find((f) => f.key === 'medico.traumatologia')!.id;
  });

  it('starts without history', async () => {
    expect(await c.listConsultas(endo, none)).toEqual([]);
    expect(await c.listConsultas(medico, none)).toEqual([]);
  });

  it('is only for the medical folders', async () => {
    const objetivos = (await repo.listFolders(none)).find((f) => f.key === 'objetivos.diarios')!.id;
    await expect(c.listConsultas(objetivos, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(c.listConsultas(null, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(c.listConsultas(987654, none)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('turns a ticked note into a card of today, with the note inside', async () => {
    const pregunta = await note(endo, '¿Hace falta repetir la TSH?');
    const list = await c.createConsulta({ folderId: endo, noteIds: [pregunta.id] }, none, now);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ folderId: endo, day: '2026-12-09', title: '', eventRef: '', event: null });
    expect(list[0].items.map((i) => [i.note.id, i.answer])).toEqual([[pregunta.id, '']]);
  });

  it('adds the next ticked notes of the same day to the same card', async () => {
    const otra = await note(endo, 'Ver resultados de laboratorio');
    const list = await c.createConsulta({ folderId: endo, noteIds: [otra.id] }, none, now);
    expect(list).toHaveLength(1);
    expect(list[0].items).toHaveLength(2);
    const again = await c.createConsulta({ folderId: endo, noteIds: [otra.id] }, none, now);
    expect(again[0].items).toHaveLength(2);
  });

  it('puts the cards of each discipline apart and shows all of them from the root', async () => {
    const rodilla = await note(trauma, 'Dolor de rodilla al bajar escaleras');
    const root = await c.createConsulta({ folderId: medico, noteIds: [rodilla.id] }, none, now);
    expect(root.map((x) => x.folderId).sort()).toEqual([endo, trauma].sort());
    const fromRoot = await c.createConsulta({ folderId: trauma, scope: medico, day: '2026-12-08', title: 'Desde la vista general' }, none, now);
    expect(fromRoot.map((x) => x.folderId)).toContain(endo);
    expect(fromRoot.find((x) => x.day === '2026-12-08')?.folderId).toBe(trauma);
    await expect(c.createConsulta({ folderId: medico, scope: endo }, none, now)).rejects.toMatchObject({ code: 'invalid' });
    await c.deleteConsulta(fromRoot.find((x) => x.day === '2026-12-08')!.id, medico, none);
    expect((await c.listConsultas(trauma, none)).map((x) => x.folderId)).toEqual([trauma]);
    expect((await c.listConsultas(endo, none)).map((x) => x.folderId)).toEqual([endo]);
  });

  it('rejects notes from outside the folder or the discipline', async () => {
    const fuera = await note(trauma, 'Nota de traumatología');
    await expect(c.createConsulta({ folderId: endo, noteIds: [fuera.id] }, none, now)).rejects.toMatchObject({ code: 'invalid' });
    await expect(c.createConsulta({ folderId: endo, noteIds: [987654] }, none, now)).rejects.toMatchObject({ code: 'not_found' });
    await expect(c.createConsulta({ folderId: endo, noteIds: 'x' }, none, now)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('answers a consulted note and clears the answer', async () => {
    const card = (await c.listConsultas(endo, none))[0];
    const first = card.items[0].note.id;
    const answered = await c.answerItem(first, endo, '  Sí, repetirla en 3 meses  ', none);
    expect(answered[0].items[0].answer).toBe('Sí, repetirla en 3 meses');
    expect((await c.answerItem(first, endo, '', none))[0].items[0].answer).toBe('');
    await expect(c.answerItem(first, endo, 'x'.repeat(4001), none)).rejects.toMatchObject({ code: 'too_large' });
    await expect(c.answerItem(first, endo, 5, none)).rejects.toMatchObject({ code: 'invalid' });
    const sinConsultar = await note(endo, 'Todavía sin consultar');
    await expect(c.answerItem(sinConsultar.id, endo, 'hola', none)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('gives a note back to the pending ones and removes a card left empty without a title', async () => {
    const solo = await note(trauma, 'Pedir turno de resonancia');
    const before = await c.createConsulta({ folderId: trauma, day: '2026-12-05', noteIds: [solo.id] }, none, now);
    expect(before.some((x) => x.day === '2026-12-05')).toBe(true);
    const after = await c.releaseItem(solo.id, trauma, none);
    expect(after.some((x) => x.day === '2026-12-05')).toBe(false);
    await expect(c.releaseItem(solo.id, trauma, none)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('keeps a card with a title when its last note leaves', async () => {
    const solo = await note(trauma, 'Consultar por plantillas');
    await c.createConsulta({ folderId: trauma, day: '2026-12-06', title: 'Control de pie', noteIds: [solo.id] }, none, now);
    const after = await c.releaseItem(solo.id, trauma, none);
    const card = after.find((x) => x.day === '2026-12-06')!;
    expect(card.title).toBe('Control de pie');
    expect(card.items).toEqual([]);
  });

  it('registers a past consultation by hand but not a future one', async () => {
    const list = await c.createConsulta({ folderId: endo, day: '2026-11-20', title: 'Control anual' }, none, now);
    expect(list.map((x) => x.day)).toEqual(['2026-12-09', '2026-11-20']);
    await expect(c.createConsulta({ folderId: endo, day: '2026-12-10' }, none, now)).rejects.toMatchObject({ code: 'invalid' });
    await expect(c.createConsulta({ folderId: endo, day: 'ayer' }, none, now)).rejects.toMatchObject({ code: 'invalid' });
    await expect(c.createConsulta({ folderId: endo, title: 'x'.repeat(81) }, none, now)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('links a card to the appointment of that day without touching the appointment', async () => {
    const turno = await note(endo, 'Control endocrino 02/12/2026 10:00');
    expect(turno.eventAt).not.toBeNull();
    const list = await c.createConsulta({ folderId: endo, day: '2026-12-02', title: 'Resultados' }, none, now);
    const card = list.find((x) => x.day === '2026-12-02')!;
    expect(card.eventRef).toBe(`note:${turno.id}`);
    expect(card.event).toMatchObject({ ref: `note:${turno.id}`, title: 'Control endocrino', hasTime: true, source: 'note' });
    const stored = (await repo.listNotes({ q: 'Control endocrino', unlocked: none })).notes.find((n) => n.id === turno.id)!;
    expect(stored.eventAt).toBe(turno.eventAt);
    expect(stored.body).toBe(turno.body);
  });

  it('lets the user link another event, unlink it and refuses strange references', async () => {
    const evento = await note(medico, 'Estudio de sangre 02/12/2026 08:30');
    const card = (await c.listConsultas(endo, none)).find((x) => x.day === '2026-12-02')!;
    const linked = await c.updateConsulta(card.id, endo, { eventRef: `note:${evento.id}` }, none, now);
    expect(linked.find((x) => x.id === card.id)!.event?.title).toBe('Estudio de sangre');
    const unlinked = await c.updateConsulta(card.id, endo, { eventRef: '' }, none, now);
    expect(unlinked.find((x) => x.id === card.id)).toMatchObject({ eventRef: '', event: null });
    await expect(c.updateConsulta(card.id, endo, { eventRef: 'day:2026-12-02' }, none, now)).rejects.toMatchObject({ code: 'invalid' });
    await expect(c.updateConsulta(card.id, endo, { eventRef: 'gcal:no-existe' }, none, now)).rejects.toMatchObject({ code: 'not_found' });
    const sinFecha = await note(endo, 'Nota sin fecha');
    await expect(c.updateConsulta(card.id, endo, { eventRef: `note:${sinFecha.id}` }, none, now)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('links a Google event and shows it', async () => {
    const { query } = await import('@/lib/db');
    await query(`INSERT INTO gcal_events (id, title, start_at, all_day) VALUES ('goog-qa-1', 'Control en la clínica', $1, false)`, [fromLocal(2026, 12, 4, 9, 0)]);
    const card = (await c.listConsultas(endo, none)).find((x) => x.day === '2026-11-20')!;
    const linked = await c.updateConsulta(card.id, endo, { eventRef: 'gcal:goog-qa-1' }, none, now);
    expect(linked.find((x) => x.id === card.id)!.event).toMatchObject({ ref: 'gcal:goog-qa-1', title: 'Control en la clínica', source: 'google', hasTime: true });
  });

  it('suggests the events around a day from notes and from Google, without mirrors twice', async () => {
    const { query } = await import('@/lib/db');
    const events = await c.consultaEvents('2026-12-02', none, now);
    expect(events.map((e) => e.title)).toEqual(expect.arrayContaining(['Control endocrino', 'Estudio de sangre']));
    expect(events.every((e) => e.source === 'note')).toBe(false);
    expect(events.map((e) => e.ref)).toContain('gcal:goog-qa-1');
    expect(events.map((e) => e.at)).toEqual([...events.map((e) => e.at)].sort());
    await query(`INSERT INTO gcal_links (note_id, event_id, sig, start_key) VALUES (999001, 'goog-qa-1', 's', 'k') ON CONFLICT DO NOTHING`);
    expect((await c.consultaEvents('2026-12-02', none, now)).map((e) => e.ref)).not.toContain('gcal:goog-qa-1');
    await query(`DELETE FROM gcal_links WHERE note_id = 999001`);
    expect(await c.consultaEvents('2026-06-01', none, now)).toEqual([]);
    await expect(c.consultaEvents('mañana', none, now)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('changes the date of a card and merges it into the card of that day', async () => {
    const a = await note(endo, 'Merge A');
    const b = await note(endo, 'Merge B');
    await c.createConsulta({ folderId: endo, day: '2026-10-01', noteIds: [a.id] }, none, now);
    await c.createConsulta({ folderId: endo, day: '2026-10-02', title: 'Segunda', noteIds: [b.id] }, none, now);
    const list = await c.listConsultas(endo, none);
    const first = list.find((x) => x.day === '2026-10-01')!;
    const merged = await c.updateConsulta(first.id, endo, { day: '2026-10-02' }, none, now);
    expect(merged.find((x) => x.day === '2026-10-01')).toBeUndefined();
    const target = merged.find((x) => x.day === '2026-10-02')!;
    expect(target.title).toBe('Segunda');
    expect(target.items.map((i) => i.note.id).sort()).toEqual([a.id, b.id].sort());
    const moved = await c.updateConsulta(target.id, endo, { day: '2026-09-15', title: 'Septiembre' }, none, now);
    expect(moved.find((x) => x.day === '2026-09-15')).toMatchObject({ title: 'Septiembre' });
    await expect(c.updateConsulta(target.id, endo, { day: '2027-01-01' }, none, now)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('deletes a card and the notes go back to the pending ones', async () => {
    const x = await note(endo, 'Para borrar la card');
    await c.createConsulta({ folderId: endo, day: '2026-08-08', noteIds: [x.id] }, none, now);
    const card = (await c.listConsultas(endo, none)).find((k) => k.day === '2026-08-08')!;
    const after = await c.deleteConsulta(card.id, endo, none);
    expect(after.find((k) => k.id === card.id)).toBeUndefined();
    expect(consultedIds(after).has(x.id)).toBe(false);
    await expect(c.deleteConsulta(card.id, endo, none)).rejects.toMatchObject({ code: 'not_found' });
    expect((await repo.listNotes({ q: 'Para borrar la card', unlocked: none })).notes).toHaveLength(1);
  });

  it('does not touch a card from another discipline when asked from a different folder', async () => {
    const card = (await c.listConsultas(trauma, none))[0];
    await expect(c.deleteConsulta(card.id, endo, none)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('hides consulted notes that went to the trash and forgets them when the trash empties', async () => {
    const { query } = await import('@/lib/db');
    const perdida = await note(endo, 'Nota que se borra');
    await c.createConsulta({ folderId: endo, noteIds: [perdida.id] }, none, now);
    await repo.deleteNote(perdida.id, none);
    expect(consultedIds(await c.listConsultas(endo, none)).has(perdida.id)).toBe(false);
    await repo.purgeTrash(true, Date.now() + 60 * 60 * 1000);
    expect(Number((await query('SELECT count(*)::int AS n FROM consulta_items WHERE note_id = $1', [perdida.id]))[0].n)).toBe(0);
  });

  it('refuses a locked discipline', async () => {
    const locked = (await repo.createFolder({ name: 'Cardiología QA', parentId: medico, color: null, password: 'clave1234', unlocked: none })).id;
    await expect(c.listConsultas(locked, none)).rejects.toMatchObject({ code: 'locked' });
    await expect(c.createConsulta({ folderId: locked }, none, now)).rejects.toMatchObject({ code: 'locked' });
    expect(await c.listConsultas(locked, new Set([locked]))).toEqual([]);
  });

  it('removes the cards of a discipline that is deleted', async () => {
    const { query } = await import('@/lib/db');
    const temp = (await repo.createFolder({ name: 'Disciplina temporal QA', parentId: medico, color: null, password: null, unlocked: none })).id;
    await c.createConsulta({ folderId: temp, title: 'Temporal' }, none, now);
    await repo.deleteFolder(temp, none);
    expect(Number((await query('SELECT count(*)::int AS n FROM consultas WHERE folder_id = $1', [temp]))[0].n)).toBe(0);
  });
});

describe('album helpers', () => {
  it('cleans names and descriptions', () => {
    expect(cleanAlbumName('  Primer   EP ')).toBe('Primer EP');
    expect(cleanAlbumName('')).toBeNull();
    expect(cleanAlbumName('x'.repeat(61))).toBeNull();
    expect(cleanAlbumDescription(undefined)).toBe('');
    expect(cleanAlbumDescription('  Grabado en casa\r\nen 2026 ')).toBe('Grabado en casa\nen 2026');
    expect(cleanAlbumDescription('x'.repeat(401))).toBeNull();
    expect(cleanAlbumDescription(4)).toBeNull();
  });

  it('finds the album of a song and counts them in words', () => {
    const albums = [
      { id: 1, name: 'A', description: '', imageAt: null, songIds: [10, 11] },
      { id: 2, name: 'B', description: '', imageAt: null, songIds: [12] },
    ];
    expect(albumOfSong(albums, 12)?.name).toBe('B');
    expect(albumOfSong(albums, 99)).toBeNull();
    expect([albumTag(0), albumTag(1), albumTag(5)]).toEqual(['Sin canciones', '1 canción', '5 canciones']);
  });
});

describe('albums (pglite)', () => {
  let a: typeof import('@/lib/albumsRepo');
  let repo: typeof import('@/lib/repo');
  let musica: number;
  let barras: number;
  let counter = 0;

  const song = async (title: string, folderId = musica) => {
    counter += 1;
    return (await repo.createNote({ clientId: `v28-a-${counter}`, body: title, source: 'web', folderId, createdAt: new Date(), unlocked: none })).note!;
  };
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);

  beforeAll(async () => {
    a = await import('@/lib/albumsRepo');
    repo = await import('@/lib/repo');
    const folders = await repo.listFolders(none);
    musica = folders.find((f) => f.key === 'musica')!.id;
    barras = folders.find((f) => f.key === 'musica.barras')!.id;
  });

  it('starts without albums', async () => {
    expect(await a.listAlbums(none)).toEqual([]);
  });

  it('creates albums in order with a description', async () => {
    await a.createAlbum({ name: '  Primer   EP ', description: 'Demos de casa' }, none);
    const list = await a.createAlbum({ name: 'Segundo disco' }, none);
    expect(list.map((x) => [x.name, x.description, x.imageAt, x.songIds])).toEqual([
      ['Primer EP', 'Demos de casa', null, []],
      ['Segundo disco', '', null, []],
    ]);
    await expect(a.createAlbum({ name: ' ' }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(a.createAlbum({ name: 'Ok', description: 'x'.repeat(401) }, none)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('edits the name and description separately', async () => {
    const [first] = await a.listAlbums(none);
    const renamed = await a.updateAlbum(first.id, { name: 'Primer EP (demos)' }, none);
    expect(renamed[0]).toMatchObject({ name: 'Primer EP (demos)', description: 'Demos de casa' });
    const described = await a.updateAlbum(first.id, { description: '' }, none);
    expect(described[0]).toMatchObject({ name: 'Primer EP (demos)', description: '' });
    await expect(a.updateAlbum(first.id, { name: '' }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(a.updateAlbum(987654, { name: 'X' }, none)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('groups songs in an album and moves them between albums', async () => {
    const [one, two] = await a.listAlbums(none);
    const s1 = await song('Canción uno');
    const s2 = await song('Canción dos');
    const s3 = await song('Canción tres', barras);
    const set = await a.setAlbumSongs(one.id, [s1.id, s2.id, s3.id], none);
    expect(set[0].songIds.sort()).toEqual([s1.id, s2.id, s3.id].sort());
    const moved = await a.setAlbumSongs(two.id, [s2.id], none);
    expect(moved[0].songIds.sort()).toEqual([s1.id, s3.id].sort());
    expect(moved[1].songIds).toEqual([s2.id]);
    const trimmed = await a.setAlbumSongs(one.id, [s1.id], none);
    expect(trimmed[0].songIds).toEqual([s1.id]);
    expect(trimmed[1].songIds).toEqual([s2.id]);
    await expect(a.setAlbumSongs(one.id, [987654], none)).rejects.toMatchObject({ code: 'not_found' });
    await expect(a.setAlbumSongs(one.id, 'x', none)).rejects.toMatchObject({ code: 'invalid' });
    const fuera = await repo.createNote({ clientId: 'v28-a-out', body: 'Objetivo suelto', source: 'web', folderId: (await repo.listFolders(none)).find((f) => f.key === 'objetivos.diarios')!.id, createdAt: new Date(), unlocked: none });
    await expect(a.setAlbumSongs(one.id, [fuera.note!.id], none)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('assigns one song from its own editor', async () => {
    const [one, two] = await a.listAlbums(none);
    const s = await song('Canción suelta');
    expect((await a.setSongAlbum(s.id, two.id, none)).find((x) => x.id === two.id)!.songIds).toContain(s.id);
    const swapped = await a.setSongAlbum(s.id, one.id, none);
    expect(swapped.find((x) => x.id === one.id)!.songIds).toContain(s.id);
    expect(swapped.find((x) => x.id === two.id)!.songIds).not.toContain(s.id);
    const freed = await a.setSongAlbum(s.id, null, none);
    expect(freed.every((x) => !x.songIds.includes(s.id))).toBe(true);
    await expect(a.setSongAlbum(s.id, 987654, none)).rejects.toMatchObject({ code: 'not_found' });
    await expect(a.setSongAlbum(s.id, 'uno', none)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('does not change the song when it is assigned', async () => {
    const [one] = await a.listAlbums(none);
    const s = await song('Canción intacta');
    await a.setSongAlbum(s.id, one.id, none);
    const stored = (await repo.listNotes({ q: 'Canción intacta', unlocked: none })).notes.find((n) => n.id === s.id)!;
    expect(stored.updatedAt).toBe(s.updatedAt);
    expect(stored.body).toBe(s.body);
  });

  it('stores a cover, serves it back and removes it', async () => {
    const [one] = await a.listAlbums(none);
    const saved = await a.saveAlbumImage(one.id, 'image/jpeg', jpeg, none);
    expect(saved[0].imageAt).not.toBeNull();
    const image = await a.getAlbumImage(one.id, none);
    expect(image!.mime).toBe('image/jpeg');
    expect(image!.data.equals(jpeg)).toBe(true);
    await expect(a.saveAlbumImage(one.id, 'text/html', jpeg, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(a.saveAlbumImage(one.id, 'image/png', Buffer.alloc(0), none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(a.saveAlbumImage(one.id, 'image/png', Buffer.alloc(2 * 1024 * 1024 + 1), none)).rejects.toMatchObject({ code: 'too_large' });
    await expect(a.saveAlbumImage(987654, 'image/jpeg', jpeg, none)).rejects.toMatchObject({ code: 'not_found' });
    const removed = await a.removeAlbumImage(one.id, none);
    expect(removed[0].imageAt).toBeNull();
    expect(await a.getAlbumImage(one.id, none)).toBeNull();
  });

  it('deletes an album and leaves its songs where they were', async () => {
    const extra = (await a.createAlbum({ name: 'Efímero' }, none)).find((x) => x.name === 'Efímero')!;
    const s = await song('Canción del efímero');
    await a.setAlbumSongs(extra.id, [s.id], none);
    const after = await a.deleteAlbum(extra.id, none);
    expect(after.find((x) => x.id === extra.id)).toBeUndefined();
    expect(after.every((x) => !x.songIds.includes(s.id))).toBe(true);
    expect((await repo.listNotes({ q: 'Canción del efímero', unlocked: none })).notes).toHaveLength(1);
    await expect(a.deleteAlbum(extra.id, none)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('forgets the songs of the trash once it empties', async () => {
    const { query } = await import('@/lib/db');
    const [one] = await a.listAlbums(none);
    const s = await song('Canción borrada');
    await a.setSongAlbum(s.id, one.id, none);
    await repo.deleteNote(s.id, none);
    expect((await a.listAlbums(none))[0].songIds).not.toContain(s.id);
    await repo.purgeTrash(true, Date.now() + 60 * 60 * 1000);
    expect(Number((await query('SELECT count(*)::int AS n FROM album_songs WHERE note_id = $1', [s.id]))[0].n)).toBe(0);
  });

  it('refuses everything while Música is locked', async () => {
    const { query } = await import('@/lib/db');
    await query(`UPDATE folders SET password_hash = 'x:y' WHERE id = $1`, [musica]);
    try {
      await expect(a.listAlbums(none)).rejects.toMatchObject({ code: 'locked' });
      await expect(a.createAlbum({ name: 'Bloqueado' }, none)).rejects.toMatchObject({ code: 'locked' });
      await expect(a.getAlbumImage(1, none)).rejects.toMatchObject({ code: 'locked' });
    } finally {
      await query(`UPDATE folders SET password_hash = NULL WHERE id = $1`, [musica]);
    }
  });
});
