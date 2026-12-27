import { beforeAll, describe, expect, it } from 'vitest';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

const none = new Set<number>();

describe('startup path', () => {
  let db: typeof import('@/lib/db');
  let repo: typeof import('@/lib/repo');

  beforeAll(async () => {
    db = await import('@/lib/db');
    repo = await import('@/lib/repo');
  });

  it('keeps the data when the migration check runs again on a ready database', async () => {
    const before = (await repo.listFolders(none)).length;
    await db.migrate();
    await db.migrate();
    expect((await repo.listFolders(none)).length).toBe(before);
  });

  it('applies a missing migration record instead of skipping it', async () => {
    const rows = await db.query('SELECT max(id)::int AS last FROM _migrations');
    const last = Number(rows[0].last);
    await db.query('DELETE FROM _migrations WHERE id = $1', [last]);
    await db.migrate();
    const again = await db.query('SELECT id FROM _migrations WHERE id = $1', [last]);
    expect(again.length).toBe(1);
  });

  it('builds the home summary with every part present', async () => {
    const home = await repo.homeSummary(none);
    expect(home.today.picks).toEqual([]);
    expect(home.lists.length).toBeGreaterThan(0);
    expect(home.semana).toBeDefined();
    expect(typeof home.onboarded).toBe('boolean');
    expect(home.habit).toBeNull();
  });
});
