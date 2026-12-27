import { beforeAll, describe, expect, it } from 'vitest';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

const none = new Set<number>();

describe('first-run onboarding', () => {
  let repo: typeof import('@/lib/repo');
  let onboarding: typeof import('@/lib/onboardingRepo');
  let state: typeof import('@/lib/onboardingState');
  let db: typeof import('@/lib/db');

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    onboarding = await import('@/lib/onboardingRepo');
    state = await import('@/lib/onboardingState');
    db = await import('@/lib/db');
  });

  const keys = async () => (await repo.listFolders(none)).filter((f) => f.parentId === null).map((f) => f.key);

  it('starts pending on a fresh database and says so in the home summary', async () => {
    expect(await state.isOnboarded()).toBe(false);
    expect((await repo.homeSummary(none)).onboarded).toBe(false);
  });

  it('rejects a malformed selection and stays pending', async () => {
    await expect(onboarding.finishOnboarding({ keep: 'musica' })).rejects.toMatchObject({ code: 'invalid' });
    await expect(onboarding.finishOnboarding({})).rejects.toMatchObject({ code: 'invalid' });
    expect(await state.isOnboarded()).toBe(false);
  });

  it('removes the optional sections left out, but never one that has notes', async () => {
    const links = (await repo.listFolders(none)).find((f) => f.key === 'links')!;
    await repo.createNote({ clientId: 'ob-1', body: 'Algo guardado', source: 'web', folderId: links.id, unlocked: none });
    const result = await onboarding.finishOnboarding({ keep: ['musica', 'gastos'] });
    expect(result.removed).toEqual(expect.arrayContaining(['psicologa', 'frases', 'medico', 'redes', 'proyectos', 'semana']));
    expect(result.removed).not.toContain('links');
    expect(result.removed).not.toContain('musica');
    const left = await keys();
    expect(left).toEqual(expect.arrayContaining(['objetivos', 'eventos', 'musica', 'gastos', 'links']));
    expect(left).not.toContain('psicologa');
    expect(await state.isOnboarded()).toBe(true);
    expect((await repo.homeSummary(none)).onboarded).toBe(true);
  });

  it('ignores keys that are not optional sections', async () => {
    await onboarding.finishOnboarding({ keep: ['objetivos', 'nada'] });
    expect(await keys()).toEqual(['objetivos', 'eventos', 'links']);
  });

  it('skip only marks it as done', async () => {
    await db.query("DELETE FROM settings WHERE key = 'onboarded'");
    const before = await keys();
    expect(await onboarding.finishOnboarding({ skip: true })).toEqual({ removed: [] });
    expect(await keys()).toEqual(before);
    expect(await state.isOnboarded()).toBe(true);
  });

  it('the upgrade step marks existing databases as done and leaves fresh ones pending', async () => {
    const { MIGRATIONS } = await import('@/lib/schema');
    const step = MIGRATIONS[MIGRATIONS.length - 1];
    await db.query("DELETE FROM settings WHERE key = 'onboarded'");
    await db.query("DELETE FROM settings WHERE key = 'seeded'");
    for (const sql of step) await db.query(sql);
    expect(await state.isOnboarded()).toBe(false);
    await db.query("INSERT INTO settings (key, value) VALUES ('seeded', '1')");
    for (const sql of step) await db.query(sql);
    expect(await state.isOnboarded()).toBe(true);
  });
});
