import { beforeAll, describe, expect, it } from 'vitest';
import { defaultSemana } from '@/lib/semana';
import { parseShare, publicBlocks, publicWeek } from '@/lib/semanaShare';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

const sheet = () => {
  const data = defaultSemana();
  data.grid = ['aab.', '.c..', ...Array.from({ length: 5 }, () => '....')];
  return data;
};

describe('public week', () => {
  it('shows only free and busy when names are off, without leaking activity names or colors', () => {
    const week = publicWeek(sheet(), { names: false, title: '' });
    expect(week.days[0].map((c) => c.free)).toEqual([false, false, false, true]);
    expect(JSON.stringify(week)).not.toMatch(/Proyecto|Estudio|Reunión|#7BAF1E/);
    expect(week.days[0][0]).toEqual({ free: false, label: null, color: null });
  });

  it('shows the activity names and colors when the owner allows it', () => {
    const week = publicWeek(sheet(), { names: true, title: 'Horarios' });
    expect(week.days[0][0]).toEqual({ free: false, label: 'Proyecto', color: '#7BAF1E' });
    expect(week.days[0][2]).toEqual({ free: false, label: 'Estudio', color: '#E8833A' });
    expect(week.title).toBe('Horarios');
  });

  it('adds the free hours of each day', () => {
    const week = publicWeek(sheet(), { names: false, title: '' });
    expect(week.freeHours[0]).toBe(3);
    expect(week.freeHours[1]).toBe(5 + 4 + 3);
    expect(week.freeHours[6]).toBe(15);
  });

  it('merges busy neighbours only when they look the same', () => {
    const hidden = publicWeek(sheet(), { names: false, title: '' });
    expect(publicBlocks(hidden.days[0]).map((b) => [b.from, b.span])).toEqual([[0, 3], [3, 1]]);
    const named = publicWeek(sheet(), { names: true, title: '' });
    expect(publicBlocks(named.days[0]).map((b) => [b.from, b.span])).toEqual([[0, 2], [2, 1], [3, 1]]);
  });

  it('ignores a damaged stored share', () => {
    expect(parseShare('{x')).toBeNull();
    expect(parseShare(JSON.stringify({ token: 'corto', names: true, title: '' }))).toBeNull();
    expect(parseShare(JSON.stringify({ token: 'A'.repeat(32), names: 'si', title: '' }))).toBeNull();
    expect(parseShare(JSON.stringify({ token: 'A'.repeat(32), names: true, title: 'x' }))).toEqual({ token: 'A'.repeat(32), names: true, title: 'x' });
  });
});

describe('sharing the week', () => {
  let repo: typeof import('@/lib/semanaShareRepo');
  let sheetRepo: typeof import('@/lib/semanaRepo');

  beforeAll(async () => {
    repo = await import('@/lib/semanaShareRepo');
    sheetRepo = await import('@/lib/semanaRepo');
  });

  it('is off until the owner creates a link', async () => {
    expect(await repo.loadShare()).toBeNull();
    await expect(repo.saveShare({ names: true })).rejects.toMatchObject({ field: 'enabled' });
  });

  it('creates a private link that keeps working while settings change', async () => {
    const first = await repo.saveShare({ enabled: true });
    expect(first?.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(first).toMatchObject({ names: false, title: '' });
    const renamed = await repo.saveShare({ title: ' Mis  horarios ', names: true });
    expect(renamed).toEqual({ token: first!.token, names: true, title: 'Mis horarios' });
  });

  it('serves the week only for the exact token', async () => {
    await sheetRepo.saveSemana({ grid: ['aab.', ...Array.from({ length: 6 }, () => '....')] });
    const share = (await repo.loadShare())!;
    expect((await repo.publicWeekFor(share.token))?.days[0][0].label).toBe('Proyecto');
    expect(await repo.publicWeekFor(`${share.token.slice(0, 31)}${share.token.endsWith('A') ? 'B' : 'A'}`)).toBeNull();
    expect(await repo.publicWeekFor('corto')).toBeNull();
    expect(await repo.publicWeekFor('../../etc/passwd')).toBeNull();
  });

  it('rejects invalid settings', async () => {
    await expect(repo.saveShare({ title: 'x'.repeat(41) })).rejects.toMatchObject({ field: 'title' });
    await expect(repo.saveShare({ names: 'si' })).rejects.toMatchObject({ field: 'names' });
  });

  it('a new link kills the old one and stopping kills both', async () => {
    const old = (await repo.loadShare())!;
    const fresh = (await repo.saveShare({ regenerate: true }))!;
    expect(fresh.token).not.toBe(old.token);
    expect(fresh.names).toBe(old.names);
    expect(await repo.publicWeekFor(old.token)).toBeNull();
    expect(await repo.publicWeekFor(fresh.token)).not.toBeNull();
    expect(await repo.saveShare({ enabled: false })).toBeNull();
    expect(await repo.publicWeekFor(fresh.token)).toBeNull();
    expect(await repo.loadShare()).toBeNull();
  });
});
