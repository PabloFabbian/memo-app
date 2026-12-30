import { beforeAll, describe, expect, it } from 'vitest';
import { mergeOrder } from '@/lib/folderOrder';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

const none = new Set<number>();

describe('mergeOrder', () => {
  it('replaces the subset slots in sequence and keeps the rest in place', () => {
    expect(mergeOrder([1, 2, 3, 4, 5], [4, 2])).toEqual([1, 4, 3, 2, 5]);
    expect(mergeOrder([1, 2, 3], [3, 2, 1])).toEqual([3, 2, 1]);
  });

  it('rejects unknown or repeated ids', () => {
    expect(mergeOrder([1, 2, 3], [1, 9])).toBeNull();
    expect(mergeOrder([1, 2, 3], [1, 1])).toBeNull();
  });
});

describe('reorderRoots', () => {
  let repo: typeof import('@/lib/repo');

  beforeAll(async () => {
    repo = await import('@/lib/repo');
  });

  const rootIds = async () => (await repo.listFolders(none)).filter((f) => f.parentId === null).sort((a, b) => a.position - b.position || a.id - b.id).map((f) => f.id);

  it('saves a full new order of the root folders', async () => {
    const ids = await rootIds();
    const next = [...ids].reverse();
    await repo.reorderRoots(next);
    expect(await rootIds()).toEqual(next);
  });

  it('keeps the folders left out of a partial order in their slots', async () => {
    const ids = await rootIds();
    const next = [...ids];
    [next[0], next[2]] = [next[2], next[0]];
    await repo.reorderRoots([ids[2], ids[0]]);
    expect(await rootIds()).toEqual(next);
  });

  it('refuses ids that are not root folders or are repeated', async () => {
    const ids = await rootIds();
    await expect(repo.reorderRoots([ids[0], ids[0]])).rejects.toThrow();
    await expect(repo.reorderRoots([999999])).rejects.toThrow();
    await expect(repo.reorderRoots([])).rejects.toThrow();
    await expect(repo.reorderRoots('x')).rejects.toThrow();
    expect(await rootIds()).toEqual(ids);
  });
});
