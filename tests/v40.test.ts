import { beforeAll, describe, expect, it } from 'vitest';
import { isMonthKey, monthKeyOf, monthLabel, monthRange, shiftMonth, weekdayIndex } from '@/lib/resumen';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

const none = new Set<number>();

describe('monthly recap helpers', () => {
  it('validates, shifts and labels month keys', () => {
    expect(isMonthKey('2026-11')).toBe(true);
    expect(isMonthKey('2026-13')).toBe(false);
    expect(isMonthKey('2026-1')).toBe(false);
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(monthLabel('2026-11')).toBe('noviembre 2026');
    expect(monthLabel('2026-11', false)).toBe('noviembre');
    expect(monthKeyOf(new Date('2026-12-01T02:00:00Z'))).toBe('2026-11');
    expect(monthKeyOf(new Date('2026-12-01T03:00:00Z'))).toBe('2026-12');
  });

  it('lists the days of a month with Monday-first weekdays', () => {
    const { days } = monthRange('2026-11');
    expect(days).toHaveLength(30);
    expect(days[0]).toBe('2026-11-01');
    expect(weekdayIndex('2026-11-01')).toBe(6);
    expect(monthRange('2028-02').days).toHaveLength(29);
  });
});

describe('monthly recap (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  let db: typeof import('@/lib/db');
  let recap: typeof import('@/lib/resumenRepo');
  const NOW = new Date('2026-12-02T15:00:00.000Z');
  let folderId: number;

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    db = await import('@/lib/db');
    recap = await import('@/lib/resumenRepo');
    folderId = (await repo.listFolders(none)).find((f) => f.key === 'objetivos.materiales')!.id;
  });

  const goal = async (id: string, body: string, created: string) => {
    const r = await repo.createNote({ clientId: id, body, source: 'web', folderId, unlocked: none });
    await db.query('UPDATE notes SET created_at = $2 WHERE id = $1', [r.note!.id, new Date(created)]);
    return r.note!.id;
  };

  it('stamps done_at when a goal is completed and clears it when reopened', async () => {
    const id = await goal('rc-stamp', 'Comprar cuaderno', '2026-11-03T12:00:00Z');
    await repo.updateNote(id, { done: true, now: new Date('2026-11-10T13:00:00Z'), unlocked: none });
    expect(new Date(String((await db.query('SELECT done_at FROM notes WHERE id = $1', [id]))[0].done_at)).toISOString()).toBe('2026-11-10T13:00:00.000Z');
    await repo.updateNote(id, { done: false, unlocked: none });
    expect((await db.query('SELECT done_at FROM notes WHERE id = $1', [id]))[0].done_at).toBeNull();
  });

  it('splits a month into done, pending and done-later goals', async () => {
    const hecha = await goal('rc-done', 'Armar portfolio', '2026-11-02T12:00:00Z');
    await repo.updateNote(hecha, { done: true, now: new Date('2026-11-12T15:00:00Z'), unlocked: none });
    await goal('rc-pending', 'Llamar al médico', '2026-11-05T12:00:00Z');
    const despues = await goal('rc-later', 'Ordenar fotos', '2026-11-06T12:00:00Z');
    await repo.updateNote(despues, { done: true, now: new Date('2026-12-01T15:00:00Z'), unlocked: none });
    await goal('rc-future', 'Cosa de diciembre', '2026-12-01T12:00:00Z');

    const r = await recap.resumen('2026-11', none, NOW);
    expect(r.month).toBe('2026-11');
    expect(r.days).toHaveLength(30);
    const list = r.lists.find((l) => l.key === 'objetivos.materiales')!;
    expect(list.done.map((i) => i.body)).toContain('Armar portfolio');
    expect(list.done.find((i) => i.body === 'Armar portfolio')?.day).toBe('2026-11-12');
    expect(list.pending.map((i) => i.body)).toContain('Llamar al médico');
    expect(list.pending.find((i) => i.body === 'Ordenar fotos')).toMatchObject({ later: true, day: '2026-12-01' });
    expect(list.pending.map((i) => i.body)).not.toContain('Cosa de diciembre');
    expect(r.days.find((d) => d.day === '2026-11-12')?.done).toBeGreaterThanOrEqual(1);
    expect(r.totals.done).toBeGreaterThanOrEqual(1);
    expect(r.first <= '2026-11').toBe(true);
  });

  it('compares a month with the one before it and reports activity stats', async () => {
    const a = await goal('rc-cmp-a', 'Hecha de octubre', '2026-10-02T12:00:00Z');
    await repo.updateNote(a, { done: true, now: new Date('2026-10-05T15:00:00Z'), unlocked: none });
    const r = await recap.resumen('2026-11', none, NOW);
    expect(r.previous?.month).toBe('2026-10');
    expect(r.previous?.totals.done).toBeGreaterThanOrEqual(1);
    expect(r.stats.activeDays).toBeGreaterThanOrEqual(1);
    expect(r.stats.bestStreak).toBeGreaterThanOrEqual(1);
    expect(r.stats.bestDay?.score).toBeGreaterThanOrEqual(1);
    const first = await recap.resumen(r.first, none, NOW);
    expect(first.previous).toBeNull();
  });

  it('defaults to the previous month and rejects future or malformed months', async () => {
    expect((await recap.resumen(undefined, none, NOW)).month).toBe('2026-11');
    await expect(recap.resumen('2027-01', none, NOW)).rejects.toThrow();
    await expect(recap.resumen('nope', none, NOW)).rejects.toThrow();
  });

  it('hides goals of locked folders', async () => {
    await repo.createFolder({ name: 'Cerrada', password: 'clave123', unlocked: none });
    const locked = (await repo.listFolders(none)).find((f) => f.name === 'Cerrada')!;
    const open = new Set([locked.id]);
    const r = await repo.createNote({ clientId: 'rc-locked', body: 'Evento secreto 5/11 10:00', source: 'web', folderId: locked.id, unlocked: open });
    await db.query('UPDATE notes SET event_at = $2, event_has_time = true WHERE id = $1', [r.note!.id, new Date('2026-11-05T13:00:00Z')]);
    expect((await recap.resumen('2026-11', none, NOW)).events.some((e) => e.id === r.note!.id)).toBe(false);
    expect((await recap.resumen('2026-11', open, NOW)).events.some((e) => e.id === r.note!.id)).toBe(true);
  });
});
