import { beforeEach, describe, expect, it } from 'vitest';

const store = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  value: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) },
  configurable: true,
});

const note = (id: number, over: Record<string, unknown> = {}) => ({ id, body: `n${id}`, folderId: 1, isTask: true, done: false, song: null, ...over });

describe('offline operations overlay', () => {
  beforeEach(() => store.clear());

  it('applies pending patches and deletions to cached data and recounts lists', async () => {
    const ops = await import('@/lib/client/ops');
    store.set('mn_ops', JSON.stringify([
      { id: 'a', method: 'PATCH', url: '/api/notes/2', body: '{"done":true}', at: 1 },
      { id: 'b', method: 'DELETE', url: '/api/notes/3', body: null, at: 2 },
    ]));
    const data = { home: { lists: [{ key: 'x', done: 0, total: 3, items: [note(1), note(2), note(3)] }] }, page: { notes: [note(2), note(3)] } };
    const out = ops.overlay(data) as typeof data;
    expect(out.home.lists[0].items.map((n) => [n.id, n.done])).toEqual([[1, false], [2, true]]);
    expect(out.home.lists[0]).toMatchObject({ done: 1, total: 2 });
    expect(out.page.notes.map((n) => n.id)).toEqual([2]);
  });

  it('leaves data untouched without pending operations', async () => {
    const ops = await import('@/lib/client/ops');
    const data = { notes: [note(1)] };
    expect(ops.overlay(data)).toBe(data);
  });

  it('only queues note edits and order writes', async () => {
    const ops = await import('@/lib/client/ops');
    expect(ops.queueable('PATCH', '/api/notes/5')).toBe(true);
    expect(ops.queueable('DELETE', '/api/notes/5')).toBe(true);
    expect(ops.queueable('PUT', '/api/musica/order')).toBe(true);
    expect(ops.queueable('POST', '/api/notes')).toBe(false);
    expect(ops.queueable('PATCH', '/api/notes/5/audio')).toBe(false);
  });
});
