import { beforeAll, describe, expect, it } from 'vitest';
import { activityHours, bandAt, cleanActivities, cleanGrid, dayBlocks, dayHours, dropActivity, emptyGrid, nextActivityId, paintCell, parseStoredSemana, plannedHours, setCell, weekdayIndex } from '@/lib/semana';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

describe('weekly sheet model', () => {
  it('starts empty with the default activities', () => {
    const data = parseStoredSemana(null);
    expect(data.grid).toEqual(emptyGrid());
    expect(data.activities.map((a) => a.name)).toEqual(['Proyecto', 'Estudio', 'Reunión', 'Gym', 'Ocio']);
    expect(plannedHours(data.grid)).toBe(0);
  });

  it('paints one band and toggles it off when painted again', () => {
    const once = paintCell(emptyGrid(), 2, 1, 'a');
    expect(once[2]).toBe('.a..');
    expect(paintCell(once, 2, 1, 'a')[2]).toBe('....');
    expect(setCell(once, 2, 1, 'b')[2]).toBe('.b..');
  });

  it('merges contiguous bands of the same activity into one block and keeps empties apart', () => {
    expect(dayBlocks('aab.')).toEqual([
      { from: 0, span: 2, id: 'a' },
      { from: 2, span: 1, id: 'b' },
      { from: 3, span: 1, id: '.' },
    ]);
    expect(dayBlocks('....').map((b) => b.span)).toEqual([1, 1, 1, 1]);
  });

  it('adds hours per activity and per day', () => {
    const grid = ['aab.', '.a..', ...Array.from({ length: 5 }, () => '....')];
    expect(activityHours(grid, 'a')).toBe(3 + 4 + 4);
    expect(dayHours(grid[0])).toBe(3 + 4 + 4);
    expect(plannedHours(grid)).toBe(3 + 4 + 4 + 4);
  });

  it('clears the cells of a removed activity', () => {
    expect(dropActivity(['aab.', '.a.b'], 'a')).toEqual(['..b.', '...b']);
  });

  it('validates activities and the grid', () => {
    expect(cleanActivities([{ id: 'a', name: ' Gym  ', color: '#12a38f' }])).toEqual([{ id: 'a', name: 'Gym', color: '#12A38F' }]);
    expect(cleanActivities([{ id: 'a', name: '', color: '#12A38F' }])).toBeNull();
    expect(cleanActivities([{ id: 'A', name: 'x', color: '#12A38F' }])).toBeNull();
    expect(cleanActivities([{ id: 'a', name: 'x', color: 'rojo' }])).toBeNull();
    expect(cleanActivities([{ id: 'a', name: 'x', color: '#12A38F' }, { id: 'a', name: 'y', color: '#12A38F' }])).toBeNull();
    expect(cleanActivities(Array.from({ length: 9 }, (_, i) => ({ id: String.fromCharCode(97 + i), name: 'x', color: '#12A38F' })))).toBeNull();
    const activities = [{ id: 'a', name: 'x', color: '#12A38F' }];
    expect(cleanGrid(['a...', 'z...', ...Array.from({ length: 5 }, () => '....')], activities)?.[1]).toBe('....');
    expect(cleanGrid(['a...'], activities)).toBeNull();
    expect(cleanGrid(Array.from({ length: 7 }, () => 'aaa'), activities)).toBeNull();
  });

  it('picks the first unused letter for a new activity', () => {
    expect(nextActivityId([{ id: 'a', name: 'x', color: '#12A38F' }, { id: 'c', name: 'y', color: '#12A38F' }])).toBe('b');
  });

  it('reads the weekday and the band in Buenos Aires time', () => {
    const sunday = new Date('2026-12-27T15:00:00.000Z');
    expect(weekdayIndex(sunday)).toBe(6);
    expect(bandAt(sunday)).toBe(1);
    expect(bandAt(new Date('2026-12-27T14:59:00.000Z'))).toBe(0);
    expect(bandAt(new Date('2026-12-27T18:30:00.000Z'))).toBe(1);
    expect(bandAt(new Date('2026-12-27T19:00:00.000Z'))).toBe(2);
    expect(bandAt(new Date('2026-12-27T23:00:00.000Z'))).toBe(3);
    expect(bandAt(new Date('2026-12-28T00:30:00.000Z'))).toBe(3);
    expect(bandAt(new Date('2026-12-27T10:00:00.000Z'))).toBeNull();
    expect(weekdayIndex(new Date('2026-12-28T03:30:00.000Z'))).toBe(0);
  });

  it('falls back to the default when the stored value is damaged', () => {
    expect(parseStoredSemana('{nope').grid).toEqual(emptyGrid());
    expect(parseStoredSemana(JSON.stringify({ activities: [], grid: ['x'] })).grid).toEqual(emptyGrid());
  });
});

describe('weekly sheet storage', () => {
  let repo: typeof import('@/lib/semanaRepo');
  let main: typeof import('@/lib/repo');

  beforeAll(async () => {
    repo = await import('@/lib/semanaRepo');
    main = await import('@/lib/repo');
  });

  it('creates the Semana section', async () => {
    const folders = await main.listFolders(new Set());
    const folder = folders.find((f) => f.key === 'semana');
    expect(folder?.parentId).toBeNull();
    expect(folder?.name).toBe('Semana');
  });

  it('loads the default sheet, saves a grid and returns it in the home summary', async () => {
    expect((await repo.loadSemana()).grid).toEqual(emptyGrid());
    const grid = ['aab.', ...Array.from({ length: 6 }, () => '....')];
    const saved = await repo.saveSemana({ grid });
    expect(saved.grid).toEqual(grid);
    expect((await repo.loadSemana()).grid).toEqual(grid);
    const home = await main.homeSummary(new Set());
    expect(home.semana?.grid).toEqual(grid);
  });

  it('keeps the grid when only the activities change and clears removed ones', async () => {
    const activities = [{ id: 'a', name: 'Foco', color: '#7BAF1E' }];
    const saved = await repo.saveSemana({ activities, grid: ['aab.', ...Array.from({ length: 6 }, () => '....')] });
    expect(saved.activities).toEqual(activities);
    expect(saved.grid[0]).toBe('aa..');
  });

  it('rejects invalid input without changing the stored sheet', async () => {
    const before = await repo.loadSemana();
    await expect(repo.saveSemana({ grid: ['a'] })).rejects.toMatchObject({ field: 'grid' });
    await expect(repo.saveSemana({ activities: [{ id: '1', name: 'x', color: '#7BAF1E' }] })).rejects.toMatchObject({ field: 'activities' });
    expect(await repo.loadSemana()).toEqual(before);
  });
});

describe('manifest shortcut', () => {
  it('points the app icon menu to the Semana section', async () => {
    const route = await import('@/app/manifest.webmanifest/route');
    const main = await import('@/lib/repo');
    const folder = (await main.listFolders(new Set())).find((f) => f.key === 'semana')!;
    const manifest = (await (await route.GET(new Request('http://localhost/manifest.webmanifest'))).json()) as { shortcuts: { name: string; url: string }[] };
    expect(manifest.shortcuts).toEqual([expect.objectContaining({ name: 'Semana', url: `/?f=${folder.id}` })]);
  });
});

describe('bottom bar pairs', () => {
  it('offers Semana as the other face of Eventos, and back', async () => {
    const { navAlt } = await import('@/lib/navTabs');
    const valid = new Set(['eventos', 'semana', 'musica', 'search']);
    expect(navAlt(['eventos', 'search'], 0, valid)).toBe('semana');
    expect(navAlt(['semana', 'search'], 0, valid)).toBe('eventos');
    expect(navAlt(['eventos', 'search'], 1, valid)).toBeNull();
    expect(navAlt(['musica', 'search'], 0, valid)).toBeNull();
    expect(navAlt(['eventos', 'semana'], 0, valid)).toBeNull();
    expect(navAlt(['eventos', 'search'], 0, new Set(['eventos']))).toBeNull();
  });
});
