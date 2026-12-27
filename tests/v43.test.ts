import { beforeAll, describe, expect, it } from 'vitest';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

const none = new Set<number>();

describe('history of completed goals', () => {
  let repo: typeof import('@/lib/repo');
  let folderId: number;
  const NOW = new Date('2026-12-10T15:00:00.000Z');

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    folderId = (await repo.listFolders(none)).find((f) => f.key === 'objetivos.materiales')!.id;
  });

  const make = async (id: string, body: string) => (await repo.createNote({ clientId: id, body, source: 'web', folderId, unlocked: none })).note!.id;

  it('lists goals finished straight from a list, with their id', async () => {
    const id = await make('h-list', 'Armar mueble');
    await repo.updateNote(id, { done: true, now: NOW, unlocked: none });
    const data = await repo.objetivos(none, NOW);
    const items = data.history.flatMap((d) => d.items);
    expect(items.filter((i) => i.noteId === id)).toHaveLength(1);
    expect(items.find((i) => i.noteId === id)).toMatchObject({ done: true, body: 'Armar mueble' });
  });

  it('does not repeat a goal that was picked for the day', async () => {
    const id = await make('h-pick', 'Pintar pared');
    await repo.pickGoal(id, none, NOW);
    await repo.updateNote(id, { done: true, now: NOW, unlocked: none });
    const items = (await repo.objetivos(none, NOW)).history.flatMap((d) => d.items);
    expect(items.filter((i) => i.noteId === id)).toHaveLength(1);
  });

  it('removes a goal from the history when it is undone, even from another day', async () => {
    const id = await make('h-undo', 'Regar plantas');
    await repo.pickGoal(id, none, NOW);
    await repo.updateNote(id, { done: true, now: NOW, unlocked: none });
    const later = new Date('2026-12-12T15:00:00.000Z');
    await repo.updateNote(id, { done: false, now: later, unlocked: none });
    const items = (await repo.objetivos(none, later)).history.flatMap((d) => d.items);
    expect(items.some((i) => i.noteId === id && i.done)).toBe(false);
  });
});
