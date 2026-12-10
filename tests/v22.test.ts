import { beforeAll, describe, expect, it } from 'vitest';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';

type Repo = typeof import('@/lib/repo');
let repo: Repo;
let diarios: number;
let materiales: number;
let other: number;
const none = new Set<number>();
const now = new Date('2026-12-02T15:00:00Z');
const tomorrow = new Date('2026-12-03T15:00:00Z');

async function goal(folderId: number, body: string) {
  const r = await repo.createNote({ clientId: `v22-${body}`, body, source: 'web', folderId, createdAt: new Date(), unlocked: none });
  if (!r.note) throw new Error('note not created');
  return r.note;
}

beforeAll(async () => {
  repo = await import('@/lib/repo');
  await repo.listFolders(none);
  const folders = await repo.listFolders(none);
  diarios = folders.find((f) => f.key === 'objetivos.diarios')!.id;
  materiales = folders.find((f) => f.key === 'objetivos.materiales')!.id;
  other = folders.find((f) => f.key === 'musica')!.id;
});

describe('picks of the day', () => {
  it('starts empty and carries the Argentina day key', async () => {
    const today = await repo.todayPicks(none, now);
    expect(today).toEqual({ day: '2026-12-02', picks: [] });
  });

  it('picks goals in order and exposes their list', async () => {
    const a = await goal(diarios, 'Tomar agua');
    const b = await goal(materiales, 'Ahorrar para el auto');
    await repo.pickGoal(a.id, none, now);
    const today = await repo.pickGoal(b.id, none, now);
    expect(today.picks.map((p) => p.note.id)).toEqual([a.id, b.id]);
    expect(today.picks[0]).toMatchObject({ listKey: 'objetivos.diarios', listName: 'Diarios', doneAt: null });
    expect(today.picks[1].listKey).toBe('objetivos.materiales');
  });

  it('picking twice does not duplicate', async () => {
    const c = await goal(diarios, 'Leer');
    await repo.pickGoal(c.id, none, now);
    const again = await repo.pickGoal(c.id, none, now);
    expect(again.picks.filter((p) => p.note.id === c.id)).toHaveLength(1);
  });

  it('only pending goals can be picked', async () => {
    const note = await goal(other, 'una letra');
    await expect(repo.pickGoal(note.id, none, now)).rejects.toMatchObject({ code: 'invalid' });
    const d = await goal(diarios, 'Ya hecho');
    await repo.updateNote(d.id, { done: true, unlocked: none });
    await expect(repo.pickGoal(d.id, none, now)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.pickGoal(999999, none, now)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('unpicks a pending goal but not a completed one', async () => {
    const e = await goal(diarios, 'Correr');
    await repo.pickGoal(e.id, none, now);
    const after = await repo.unpickGoal(e.id, none, now);
    expect(after.picks.some((p) => p.note.id === e.id)).toBe(false);
    const f = await goal(diarios, 'Estirar');
    await repo.pickGoal(f.id, none, now);
    await repo.updateNote(f.id, { done: true, now, unlocked: none });
    await expect(repo.unpickGoal(f.id, none, now)).rejects.toMatchObject({ code: 'conflict' });
  });

  it('records the completion time and clears it when unchecked', async () => {
    const g = await goal(diarios, 'Meditar');
    await repo.pickGoal(g.id, none, now);
    await repo.updateNote(g.id, { done: true, now, unlocked: none });
    let today = await repo.todayPicks(none, now);
    expect(today.picks.find((p) => p.note.id === g.id)?.doneAt).not.toBeNull();
    await repo.updateNote(g.id, { done: false, now, unlocked: none });
    today = await repo.todayPicks(none, now);
    expect(today.picks.find((p) => p.note.id === g.id)?.doneAt).toBeNull();
  });

  it('shows the picks in the home summary', async () => {
    const h = await repo.homeSummary(none, now);
    expect(h.today.day).toBe('2026-12-02');
    expect(h.today.picks.length).toBeGreaterThan(0);
  });

  it('starts a fresh day with the pending picks and keeps yesterday in the history', async () => {
    const a = await goal(diarios, 'Dia uno A');
    const b = await goal(diarios, 'Dia uno B');
    const d1 = new Date('2026-12-10T15:00:00Z');
    await repo.pickGoal(a.id, none, d1);
    await repo.pickGoal(b.id, none, d1);
    await repo.updateNote(a.id, { done: true, now: d1, unlocked: none });
    const nextDay = new Date('2026-12-11T15:00:00Z');
    const carried = (await repo.todayPicks(none, nextDay)).picks;
    const ids = carried.map((p) => p.note.id);
    expect(ids).toContain(b.id);
    expect(ids).not.toContain(a.id);
    expect(carried.every((p) => p.doneAt === null)).toBe(true);
    const data = await repo.objetivos(none, nextDay);
    const entry = data.history.find((d) => d.day === '2026-12-10');
    expect(entry).toBeDefined();
  });

  it('history lists only days with completions, with their items', async () => {
    const a = await goal(materiales, 'Hist A');
    const b = await goal(diarios, 'Hist B');
    const c = await goal(diarios, 'Hist C');
    const day = new Date('2026-11-20T15:00:00Z');
    for (const n of [a, b, c]) await repo.pickGoal(n.id, none, day);
    for (const n of [a, b, c]) await repo.updateNote(n.id, { done: true, now: day, unlocked: none });
    const lone = await goal(diarios, 'Hist lone');
    await repo.pickGoal(lone.id, none, new Date('2026-11-21T15:00:00Z'));
    const data = await repo.objetivos(none, new Date('2026-12-15T15:00:00Z'));
    const full = data.history.find((d) => d.day === '2026-11-20');
    expect(full).toMatchObject({ done: 3, total: 3, complete: true });
    expect(full?.items.map((i) => i.body)).toEqual(['Hist A', 'Hist B', 'Hist C']);
    expect(full?.items[0]).toMatchObject({ listName: 'Materiales', done: true });
    expect(data.history.some((d) => d.day === '2026-11-21')).toBe(false);
    expect(data.completed).toBeGreaterThanOrEqual(1);
  });

  it('history survives deleting the goal', async () => {
    const a = await goal(diarios, 'Efímero');
    const day = new Date('2026-11-25T15:00:00Z');
    await repo.pickGoal(a.id, none, day);
    await repo.updateNote(a.id, { done: true, now: day, unlocked: none });
    await repo.deleteNote(a.id, none);
    const data = await repo.objetivos(none, new Date('2026-12-15T15:00:00Z'));
    expect(data.history.find((d) => d.day === '2026-11-25')?.items.map((i) => i.body)).toContain('Efímero');
    expect((await repo.todayPicks(none, day)).picks.some((p) => p.note.id === a.id)).toBe(false);
  });

  it('caps the picks of one day', async () => {
    const day = new Date('2026-10-01T15:00:00Z');
    const made = [];
    for (let i = 0; i < 12; i += 1) made.push(await goal(diarios, `cap ${i}`));
    for (const n of made) await repo.pickGoal(n.id, none, day);
    const extra = await goal(diarios, 'cap extra');
    await expect(repo.pickGoal(extra.id, none, day)).rejects.toMatchObject({ code: 'too_large' });
  });

  it('labels the history days like the feed', async () => {
    const data = await repo.objetivos(none, tomorrow);
    const label = data.history.find((d) => d.day === '2026-12-02')?.label;
    expect(label === undefined || label === 'Ayer').toBe(true);
  });

  it('takes today picks out of the home lists and keeps the pending ones in the panel the next day', async () => {
    const day = new Date('2026-12-28T15:00:00Z');
    const before = await repo.homeSummary(none, day);
    const list = (h: typeof before) => h.lists.find((l) => l.key === 'objetivos.materiales')!;
    const n = await goal(materiales, 'Sale de la lista');
    const total = list(await repo.homeSummary(none, day)).total;
    expect(total).toBe(list(before).total + 1);
    await repo.pickGoal(n.id, none, day);
    const during = await repo.homeSummary(none, day);
    expect(list(during).total).toBe(total - 1);
    expect(list(during).items.some((x) => x.id === n.id)).toBe(false);
    expect(during.today.picks.some((p) => p.note.id === n.id)).toBe(true);
    const next = await repo.homeSummary(none, new Date('2026-12-29T15:00:00Z'));
    expect(list(next).total).toBe(total - 1);
    expect(list(next).items.some((x) => x.id === n.id)).toBe(false);
    expect(next.today.picks.some((p) => p.note.id === n.id)).toBe(true);
  });

  it('puts an unpicked goal back in its list', async () => {
    const day = new Date('2026-12-30T15:00:00Z');
    const n = await goal(materiales, 'Vuelve a la lista');
    await repo.pickGoal(n.id, none, day);
    await repo.unpickGoal(n.id, none, day);
    const h = await repo.homeSummary(none, day);
    expect(h.lists.find((l) => l.key === 'objetivos.materiales')!.items.some((x) => x.id === n.id)).toBe(true);
  });
});
