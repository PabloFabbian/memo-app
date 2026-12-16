import { beforeAll, describe, expect, it } from 'vitest';
import { emptyHistory, HISTORY_LIMIT, moveId, record, reorderItems, shiftId, stepBack, stepForward } from '@/lib/goalOrder';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';

describe('goal order helpers', () => {
  const items = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];

  it('puts the listed ids first and keeps the rest in place', () => {
    expect(reorderItems(items, [3, 1]).map((x) => x.id)).toEqual([3, 1, 2, 4]);
    expect(reorderItems(items, [9, 2, 2]).map((x) => x.id)).toEqual([2, 1, 3, 4]);
    expect(reorderItems(items, []).map((x) => x.id)).toEqual([1, 2, 3, 4]);
  });

  it('moves an id to a slot among the others', () => {
    expect(moveId([1, 2, 3, 4], 4, 0)).toEqual([4, 1, 2, 3]);
    expect(moveId([1, 2, 3, 4], 1, 3)).toEqual([2, 3, 4, 1]);
    expect(moveId([1, 2, 3, 4], 2, 1)).toEqual([1, 2, 3, 4]);
    expect(moveId([1, 2, 3, 4], 2, 99)).toEqual([1, 3, 4, 2]);
    expect(moveId([1, 2, 3], 7, 0)).toEqual([1, 2, 3]);
  });

  it('shifts one step up or down and stops at the ends', () => {
    expect(shiftId([1, 2, 3], 2, -1)).toEqual([2, 1, 3]);
    expect(shiftId([1, 2, 3], 2, 1)).toEqual([1, 3, 2]);
    const same = [1, 2, 3];
    expect(shiftId(same, 1, -1)).toBe(same);
    expect(shiftId(same, 3, 1)).toBe(same);
  });

  it('walks back and forward through the history and drops the future after a new move', () => {
    let h = emptyHistory();
    h = record(h, { folderId: 1, before: [1, 2, 3], after: [2, 1, 3] });
    h = record(h, { folderId: 1, before: [2, 1, 3], after: [3, 2, 1] });
    const back = stepBack(h)!;
    expect(back.move.after).toEqual([3, 2, 1]);
    const again = stepBack(back.history)!;
    expect(again.move.before).toEqual([1, 2, 3]);
    expect(stepBack(again.history)).toBeNull();
    const forward = stepForward(again.history)!;
    expect(forward.move.after).toEqual([2, 1, 3]);
    expect(stepForward(emptyHistory())).toBeNull();
    const fresh = record(back.history, { folderId: 2, before: [5, 6], after: [6, 5] });
    expect(fresh.redo).toEqual([]);
    expect(fresh.undo).toHaveLength(2);
  });

  it('keeps a bounded history', () => {
    let h = emptyHistory();
    for (let i = 0; i < HISTORY_LIMIT + 10; i += 1) h = record(h, { folderId: 1, before: [i], after: [i + 1] });
    expect(h.undo).toHaveLength(HISTORY_LIMIT);
  });
});

describe('saved goal order', () => {
  type Repo = typeof import('@/lib/repo');
  let repo: Repo;
  const none = new Set<number>();
  let daily: number;
  let counter = 0;

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    const folders = await repo.listFolders(none);
    daily = folders.find((f) => f.key === 'objetivos.diarios')!.id;
  });

  const goal = async (body: string) => {
    counter += 1;
    const r = await repo.createNote({ clientId: `ord-${counter}`, body, source: 'web', folderId: daily, createdAt: new Date(Date.now() + counter * 1000), unlocked: none });
    return r.note!;
  };
  const order = async () => (await repo.homeSummary(none)).lists.find((l) => l.folderId === daily)!.items.filter((n) => !n.done).map((n) => n.body);

  it('lists the newest first until it is reordered', async () => {
    await goal('uno');
    await goal('dos');
    await goal('tres');
    expect((await order()).slice(0, 3)).toEqual(['tres', 'dos', 'uno']);
  });

  it('keeps the order that was saved, in Home and in Objetivos', async () => {
    const [tres, dos, uno] = (await repo.homeSummary(none)).lists.find((l) => l.folderId === daily)!.items.filter((n) => !n.done);
    await repo.reorderGoals(daily, [uno.id, tres.id, dos.id], none);
    expect(await order()).toEqual(['uno', 'tres', 'dos']);
    const full = (await repo.objetivos(none)).lists.find((l) => l.folderId === daily)!.items.filter((n) => !n.done).map((n) => n.body);
    expect(full).toEqual(['uno', 'tres', 'dos']);
  });

  it('puts a new goal on top and leaves the others where they were', async () => {
    await goal('cuatro');
    expect(await order()).toEqual(['cuatro', 'uno', 'tres', 'dos']);
  });

  it('appends the goals it was not told about, ignores strangers and survives a partial list', async () => {
    const items = (await repo.homeSummary(none)).lists.find((l) => l.folderId === daily)!.items.filter((n) => !n.done);
    const dos = items.find((n) => n.body === 'dos')!;
    await repo.reorderGoals(daily, [dos.id, 999999, dos.id], none);
    expect(await order()).toEqual(['dos', 'cuatro', 'uno', 'tres']);
  });

  it('does not touch the update time', async () => {
    const before = (await repo.homeSummary(none)).lists.find((l) => l.folderId === daily)!.items.find((n) => n.body === 'dos')!;
    const ids = (await repo.homeSummary(none)).lists.find((l) => l.folderId === daily)!.items.filter((n) => !n.done).map((n) => n.id).reverse();
    await repo.reorderGoals(daily, ids, none);
    const after = (await repo.homeSummary(none)).lists.find((l) => l.folderId === daily)!.items.find((n) => n.body === 'dos')!;
    expect(after.updatedAt).toBe(before.updatedAt);
  });

  it('rejects other folders and bad input', async () => {
    const folders = await repo.listFolders(none);
    const other = folders.find((f) => !String(f.key ?? '').startsWith('objetivos.'))!;
    await expect(repo.reorderGoals(other.id, [1], none)).rejects.toMatchObject({ code: 'not_found' });
    await expect(repo.reorderGoals(daily, 'x', none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.reorderGoals(daily, [1.5], none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.reorderGoals(123456, [1], none)).rejects.toMatchObject({ code: 'not_found' });
  });
});
