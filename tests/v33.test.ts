import { beforeAll, describe, expect, it } from 'vitest';
import { sortSongs } from '@/lib/song';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

const none = new Set<number>();

describe('manual song order', () => {
  let repo: typeof import('@/lib/repo');
  const ids: number[] = [];
  beforeAll(async () => {
    repo = await import('@/lib/repo');
    const music = (await repo.listFolders(none)).find((f) => f.key === 'musica')!.id;
    for (const title of ['Uno', 'Dos', 'Tres']) {
      const r = await repo.createNote({ clientId: `ord-${title}`, body: '', folderId: music, song: { title, chords: '', lyrics: '' }, source: 'web', unlocked: none });
      ids.push(r.note!.id);
    }
  });

  it('starts without a stored order', async () => {
    expect(await repo.songOrder(none)).toEqual([]);
  });

  it('stores the order it is given and returns it', async () => {
    await repo.reorderSongs([ids[2], ids[0], ids[1]], none);
    expect(await repo.songOrder(none)).toEqual([ids[2], ids[0], ids[1]]);
    await repo.reorderSongs([ids[1], ids[2], ids[0]], none);
    expect(await repo.songOrder(none)).toEqual([ids[1], ids[2], ids[0]]);
  });

  it('ignores ids that are not songs and rejects malformed input', async () => {
    await repo.reorderSongs([999999, ids[0]], none);
    expect(await repo.songOrder(none)).toContain(ids[0]);
    expect(await repo.songOrder(none)).not.toContain(999999);
    await expect(repo.reorderSongs('x', none)).rejects.toThrow();
    await expect(repo.reorderSongs([1.5], none)).rejects.toThrow();
  });

  it('sorts by the stored rank and sends the rest after, newest first', () => {
    const song = (title: string, position: number, rank?: number) => ({ title, rating: 0, fret: 0, position, rank });
    const sorted = sortSongs([song('c', 2), song('a', 0, 1), song('b', 1, 0), song('d', 3)], 'manual').map((s) => s.title);
    expect(sorted).toEqual(['b', 'a', 'c', 'd']);
  });
});
