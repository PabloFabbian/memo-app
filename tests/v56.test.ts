import { describe, expect, it } from 'vitest';
import { recapHeadline, recapRows, recapStats } from '@/lib/resumen';
import type { RecapDay, RecapDto, RecapPrevious } from '@/lib/types';

const day = (n: number, done = 0, events = 0, songs = 0): RecapDay => ({ day: `2026-11-${String(n).padStart(2, '0')}`, done, events, songs });

const dto = (done: number, extra: Partial<RecapDto> = {}): RecapDto => ({
  month: '2026-11',
  label: 'noviembre 2026',
  first: '2026-01',
  last: '2026-12',
  totals: { done, pending: 4, events: 2, songs: 1, entries: 0 },
  stats: { activeDays: 6, bestStreak: 3, bestDay: { day: '2026-11-12', score: 5 } },
  previous: null,
  days: [],
  lists: [],
  events: [],
  songs: [],
  ...extra,
});

const prev = (done: number, events = 2, songs = 1): RecapPrevious => ({
  month: '2026-10',
  label: 'octubre 2026',
  totals: { done, pending: 0, events, songs, entries: 0 },
  stats: { activeDays: 4, bestStreak: 2, bestDay: null },
});

describe('recapStats', () => {
  it('cuenta días activos, mejor racha y mejor día', () => {
    const s = recapStats([day(1, 1), day(2, 0, 1), day(3), day(4, 2, 1, 1), day(5, 1), day(6, 1)]);
    expect(s.activeDays).toBe(5);
    expect(s.bestStreak).toBe(3);
    expect(s.bestDay).toEqual({ day: '2026-11-04', score: 4 });
  });
  it('sin actividad no hay mejor día', () => {
    expect(recapStats([day(1), day(2)])).toEqual({ activeDays: 0, bestStreak: 0, bestDay: null });
  });
});

describe('recapHeadline', () => {
  it('celebra cuando supera al mes anterior', () => {
    const h = recapHeadline(dto(20), prev(12));
    expect(h.title).toBe('Hiciste 20 cosas en noviembre');
    expect(h.note).toBe('Superaste a octubre por 8 cosas.');
    expect(h.wins).toBeGreaterThan(0);
  });
  it('empata', () => {
    expect(recapHeadline(dto(12), prev(12)).note).toBe('Empataste con octubre.');
  });
  it('si quedó abajo, plantea la marca a alcanzar sin reproche', () => {
    const h = recapHeadline(dto(9), prev(12));
    expect(h.note).toBe('Octubre es tu marca: 12. Estuviste a 3 de alcanzarla.');
  });
  it('sin mes anterior solo muestra lo hecho', () => {
    expect(recapHeadline(dto(1), null)).toEqual({ title: 'Hiciste 1 cosa en noviembre', note: null, wins: 0, rows: 0 });
  });
  it('con cero hechas destaca los días activos', () => {
    expect(recapHeadline(dto(0), null).title).toBe('Tuviste 6 días activos en noviembre');
  });
});

describe('recapRows', () => {
  it('omite categorías vacías en ambos meses', () => {
    const rows = recapRows(dto(5, { totals: { done: 5, pending: 0, events: 0, songs: 0, entries: 0 } }), prev(3, 0, 0));
    expect(rows.map((r) => r.key)).toEqual(['done', 'activeDays', 'bestStreak']);
  });
});
