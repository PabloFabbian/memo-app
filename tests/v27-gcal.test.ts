import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeGoogle } from './helpers/fakeGoogle';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

const NOW = new Date('2026-12-01T15:00:00.000Z');
const none = new Set<number>();
const D = (iso: string) => new Date(iso);
const ZONE = 'America/Argentina/Buenos_Aires';

describe('Event colors and in-place edits against Google (pglite + fake Google)', () => {
  const fake = new FakeGoogle();
  let repo: typeof import('@/lib/repo');
  let db: typeof import('@/lib/db');
  let sync: typeof import('@/lib/gcal/sync');
  let clientMod: typeof import('@/lib/gcal/client');
  let counter = 0;

  const client = () => clientMod.createClient(fake.config(), { sleep: async () => {} });
  const run = (options: Partial<import('@/lib/gcal/sync').SyncOptions> = {}) => sync.sync({ now: NOW, client: client(), ...options });
  const force = (options: Partial<import('@/lib/gcal/sync').SyncOptions> = {}) => run({ force: true, ...options });
  const enable = (p: { push?: boolean; pull?: boolean } = { push: true, pull: true }) => sync.configure(p);
  const when = (iso: string, end: string) => ({ start: { dateTime: iso }, end: { dateTime: end } });
  const eventOf = (noteId: number) => fake.tagged(noteId)[0] as Record<string, any>;
  const paint = (id: number, color: string | null) => repo.editEvent(id, { color, unlocked: none });

  const put = async (body: string, iso: string | null, hasTime = true) => {
    counter += 1;
    const created = await repo.createNote({ clientId: `v27-${counter}`, body, source: 'web', folderId: null, unlocked: none });
    const id = created.note!.id;
    await db.query('UPDATE notes SET event_at = $2, event_has_time = $3 WHERE id = $1', [id, iso ? D(iso) : null, hasTime]);
    return id;
  };

  const wishes = async () => (await db.query('SELECT note_id, color_id FROM event_colors ORDER BY note_id')).map((r) => [Number(r.note_id), r.color_id ?? null]);
  const linkColors = async () => (await db.query('SELECT note_id, color_id FROM gcal_links ORDER BY note_id')).map((r) => [Number(r.note_id), r.color_id ?? null]);
  const colorsOf = async () => (await sync.overview(NOW)).noteColors;
  const patchBodies = () => fake.calls('PATCH').map((r) => r.body as Record<string, unknown>);

  const started = async (body = 'Turno 3/12 10hs', iso = '2026-12-03T13:00:00Z') => {
    const id = await put(body, iso);
    await enable();
    await run();
    return { id, google: eventOf(id).id as string };
  };

  beforeAll(async () => {
    await fake.start();
    Object.assign(process.env, fake.env());
    repo = await import('@/lib/repo');
    db = await import('@/lib/db');
    sync = await import('@/lib/gcal/sync');
    clientMod = await import('@/lib/gcal/client');
  });

  afterAll(async () => {
    await fake.stop();
  });

  beforeEach(async () => {
    fake.reset();
    clientMod.resetTokens();
    for (const table of ['gcal_links', 'gcal_events', 'event_colors', 'notes', 'notes_trash']) await db.query(`DELETE FROM ${table}`);
    await db.query(`DELETE FROM settings WHERE key LIKE 'gcal.%'`);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  describe('colors chosen in the app', () => {
    it('shows the chosen color right away, even when nothing is sent to Google', async () => {
      const id = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await paint(id, '11');
      expect((await sync.status(NOW)).push).toBe(false);
      expect(await colorsOf()).toEqual({ [id]: '#D50000' });
      expect(fake.requests).toHaveLength(0);
    });

    it('sends only the color when only the color changed, then forgets the wish', async () => {
      const { id, google } = await started();
      expect(fake.calls('PATCH')).toHaveLength(0);
      await paint(id, '11');
      expect((await sync.status(NOW)).pending).toBe(1);
      expect(await colorsOf()).toEqual({ [id]: '#D50000' });

      const report = await run();
      expect(report).toMatchObject({ updated: 1, error: null });
      expect(patchBodies()).toEqual([{ colorId: '11' }]);
      expect(fake.events.get(google)!.colorId).toBe('11');
      expect(await linkColors()).toEqual([[id, '11']]);
      expect(await wishes()).toEqual([]);
      expect(await colorsOf()).toEqual({ [id]: '#D50000' });
      expect((await sync.status(NOW)).pending).toBe(0);

      expect((await force()).updated).toBe(0);
      expect(fake.calls('PATCH')).toHaveLength(1);
    });

    it('clears the color in Google when the person goes back to "Predeterminado"', async () => {
      const { id, google } = await started();
      fake.edit(google, { colorId: '4' });
      await force();
      expect(await colorsOf()).toEqual({ [id]: '#E67C73' });

      await paint(id, null);
      expect(await colorsOf()).toEqual({});
      const report = await run();
      expect(report.updated).toBe(1);
      expect(patchBodies()).toEqual([{ colorId: null }]);
      expect(fake.events.get(google)!.colorId).toBeUndefined();
      expect(await linkColors()).toEqual([[id, null]]);
      expect(await wishes()).toEqual([]);
      expect(await colorsOf()).toEqual({ [id]: '#039BE5' });
    });

    it('does not send anything when the chosen color is the one Google already has', async () => {
      const { id, google } = await started();
      fake.edit(google, { colorId: '4' });
      await force();
      await paint(id, '4');
      expect((await sync.status(NOW)).pending).toBe(0);
      await run();
      expect(fake.calls('PATCH')).toHaveLength(0);
      expect(await wishes()).toEqual([]);
      expect(await colorsOf()).toEqual({ [id]: '#E67C73' });
    });

    it('creates the event with the color the note was painted with', async () => {
      const id = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await paint(id, '2');
      await enable({ push: true });
      const report = await run();
      expect(report.created).toBe(1);
      const created = fake.calls('POST')[0].body as Record<string, unknown>;
      expect(created.colorId).toBe('2');
      expect(eventOf(id).colorId).toBe('2');
      expect(await linkColors()).toEqual([[id, '2']]);
      expect(await wishes()).toEqual([]);
    });

    it('creates the event without a color when the wish is "Predeterminado"', async () => {
      const id = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await paint(id, null);
      await enable({ push: true });
      await run();
      expect(Object.keys(fake.calls('POST')[0].body as Record<string, unknown>)).not.toContain('colorId');
      expect(await wishes()).toEqual([]);
    });

    it('holds the color while sending is off and sends it once it is turned on', async () => {
      const { id, google } = await started();
      await enable({ push: false, pull: true });
      await paint(id, '5');
      await run();
      expect(fake.calls('PATCH')).toHaveLength(0);
      expect(await wishes()).toEqual([[id, '5']]);
      expect(await colorsOf()).toEqual({ [id]: '#F6BF26' });

      await enable({ push: true, pull: true });
      await run();
      expect(patchBodies()).toEqual([{ colorId: '5' }]);
      expect(fake.events.get(google)!.colorId).toBe('5');
      expect(await wishes()).toEqual([]);
    });

    it('lets a color changed in Google afterwards win once the wish was sent', async () => {
      const { id, google } = await started();
      await paint(id, '11');
      await run();
      fake.edit(google, { colorId: '10' });
      await force();
      expect(await colorsOf()).toEqual({ [id]: '#0B8043' });
      await force();
      expect(fake.calls('PATCH')).toHaveLength(1);
      expect(fake.events.get(google)!.colorId).toBe('10');
    });

    it('keeps the wish when Google fails and sends it on the next pass', async () => {
      const { id, google } = await started();
      await paint(id, '9');
      fake.failures.push({ status: 500, times: 9, match: /PATCH/ });
      const failed = await run();
      expect(failed.error).toBe('google_down');
      expect(await wishes()).toEqual([[id, '9']]);
      expect(await colorsOf()).toEqual({ [id]: '#3F51B5' });
      fake.failures = [];

      const recovered = await force();
      expect(recovered).toMatchObject({ updated: 1, error: null });
      expect(fake.events.get(google)!.colorId).toBe('9');
      expect(await wishes()).toEqual([]);
    });

    it('sends the new text and the color in a single patch', async () => {
      const { id, google } = await started();
      await repo.editEvent(id, { title: 'Turno cardiología', color: '3', unlocked: none });
      const report = await run();
      expect(report.updated).toBe(1);
      const bodies = patchBodies();
      expect(bodies).toHaveLength(1);
      expect(bodies[0]).toMatchObject({ summary: 'Turno cardiología', colorId: '3' });
      expect(Object.keys(bodies[0])).not.toContain('start');
      expect(fake.events.get(google)).toMatchObject({ summary: 'Turno cardiología', colorId: '3' });
      expect(fake.live()).toHaveLength(1);
    });

    it('moves the event and paints it in one patch', async () => {
      const { id, google } = await started();
      await repo.editEvent(id, { date: '2026-12-04', time: '09:30', color: '8', unlocked: none });
      const report = await run();
      expect(report.updated).toBe(1);
      expect(patchBodies()).toHaveLength(1);
      expect(eventOf(id).start).toEqual({ dateTime: '2026-12-04T09:30:00-03:00', timeZone: ZONE });
      expect(eventOf(id).end).toEqual({ dateTime: '2026-12-04T10:30:00-03:00', timeZone: ZONE });
      expect(fake.events.get(google)!.colorId).toBe('8');
      expect(await wishes()).toEqual([]);
      expect(fake.live()).toHaveLength(1);
    });

    it('turns a timed event into an all-day one from the editor', async () => {
      const { id } = await started();
      await repo.editEvent(id, { time: null, unlocked: none });
      await run();
      expect(eventOf(id).start).toEqual({ date: '2026-12-03' });
      expect(eventOf(id).end).toEqual({ date: '2026-12-04' });
      expect(fake.live()).toHaveLength(1);
    });
  });

  describe('events that only live in Google', () => {
    const timed = (id: string, summary: string, start: string, end: string, extra: Record<string, unknown> = {}) => fake.add({ id, summary, ...when(start, end), ...extra });
    const mirror = async (id: string) => (await db.query('SELECT title, start_at, end_at, all_day, color_id FROM gcal_events WHERE id = $1', [id]))[0];

    const prepared = async () => {
      timed('g1', 'Almuerzo con Ana', '2026-12-03T13:00:00-03:00', '2026-12-03T14:30:00-03:00', { location: 'Palermo' });
      fake.add({ id: 'g2', summary: 'Feriado largo', start: { date: '2026-12-08' }, end: { date: '2026-12-10' } });
      await enable();
      await run();
    };
    const edit = (id: string, input: import('@/lib/gcal/sync').MirrorEdit) => sync.editMirror(id, input, { client: client() });

    it('renames the event in Google and in the mirror, and returns what the screen should show', async () => {
      await prepared();
      const saved = await edit('g1', { title: '  Almuerzo   largo  ' });
      expect(saved).toMatchObject({ id: 'g1', title: 'Almuerzo largo', place: 'Palermo', allDay: false });
      expect(patchBodies()).toEqual([{ summary: 'Almuerzo largo' }]);
      expect(fake.events.get('g1')!.summary).toBe('Almuerzo largo');
      expect((await mirror('g1')).title).toBe('Almuerzo largo');
      await force();
      expect((await mirror('g1')).title).toBe('Almuerzo largo');
    });

    it('moves the event and keeps its duration', async () => {
      await prepared();
      const saved = await edit('g1', { date: '2026-12-04', time: '09:00' });
      expect(saved.start).toBe('2026-12-04T12:00:00.000Z');
      expect(saved.end).toBe('2026-12-04T13:30:00.000Z');
      expect(fake.events.get('g1')!.start).toEqual({ dateTime: '2026-12-04T09:00:00-03:00', timeZone: ZONE });
      expect(fake.events.get('g1')!.end).toEqual({ dateTime: '2026-12-04T10:30:00-03:00', timeZone: ZONE });
    });

    it('changes only the day when the time is not touched', async () => {
      await prepared();
      const saved = await edit('g1', { date: '2026-12-05' });
      expect(saved.start).toBe('2026-12-05T16:00:00.000Z');
      expect(saved.end).toBe('2026-12-05T17:30:00.000Z');
    });

    it('keeps the length of a multi-day all-day event when it moves', async () => {
      await prepared();
      const saved = await edit('g2', { date: '2026-12-15' });
      expect(saved.allDay).toBe(true);
      expect(fake.events.get('g2')!.start).toEqual({ date: '2026-12-15' });
      expect(fake.events.get('g2')!.end).toEqual({ date: '2026-12-17' });
    });

    it('gives a time to an all-day event and drops the all-day dates', async () => {
      await prepared();
      const saved = await edit('g2', { time: '10:00' });
      expect(saved.allDay).toBe(false);
      expect(fake.events.get('g2')!.start).toEqual({ dateTime: '2026-12-08T10:00:00-03:00', timeZone: ZONE });
      expect(fake.events.get('g2')!.end).toEqual({ dateTime: '2026-12-08T11:00:00-03:00', timeZone: ZONE });
    });

    it('turns a timed event into an all-day one', async () => {
      await prepared();
      const saved = await edit('g1', { time: null });
      expect(saved.allDay).toBe(true);
      expect(fake.events.get('g1')!.start).toEqual({ date: '2026-12-03' });
      expect(fake.events.get('g1')!.end).toEqual({ date: '2026-12-04' });
    });

    it('paints the event and goes back to the calendar color', async () => {
      await prepared();
      expect((await edit('g1', { color: '11' })).color).toBe('#D50000');
      expect(fake.events.get('g1')!.colorId).toBe('11');
      expect((await edit('g1', { color: null })).color).toBe('#039BE5');
      expect(fake.events.get('g1')!.colorId).toBeUndefined();
      expect(patchBodies()).toEqual([{ colorId: '11' }, { colorId: null }]);
    });

    it('applies the text, the time and the color together', async () => {
      await prepared();
      const saved = await edit('g1', { title: 'Cena', date: '2026-12-06', time: '21:00', color: '9' });
      expect(saved).toMatchObject({ title: 'Cena', color: '#3F51B5', start: '2026-12-07T00:00:00.000Z', end: '2026-12-07T01:30:00.000Z' });
      expect(patchBodies()).toHaveLength(1);
      expect(fake.events.get('g1')).toMatchObject({ summary: 'Cena', colorId: '9' });
    });

    it('refuses to edit while sending is off', async () => {
      await prepared();
      await enable({ push: false, pull: true });
      await expect(edit('g1', { title: 'Otro' })).rejects.toMatchObject({ code: 'invalid' });
      expect(fake.calls('PATCH')).toHaveLength(0);
    });

    it('refuses to edit a calendar the app can only read', async () => {
      timed('g1', 'Almuerzo', '2026-12-03T13:00:00-03:00', '2026-12-03T14:00:00-03:00');
      fake.access = 'reader';
      await enable();
      await force();
      await expect(edit('g1', { title: 'Otro' })).rejects.toMatchObject({ code: 'invalid' });
      expect(fake.calls('PATCH')).toHaveLength(0);
    });

    it('does not know events that were never mirrored', async () => {
      await prepared();
      await expect(edit('nope', { title: 'Otro' })).rejects.toMatchObject({ code: 'not_found' });
      expect(fake.calls('PATCH')).toHaveLength(0);
    });

    it('rejects values Google would not understand before calling it', async () => {
      await prepared();
      await expect(edit('g1', { title: '   ' })).rejects.toMatchObject({ code: 'invalid' });
      await expect(edit('g1', { color: '99' })).rejects.toMatchObject({ code: 'invalid' });
      await expect(edit('g1', { date: '2026-02-30' })).rejects.toMatchObject({ code: 'invalid' });
      await expect(edit('g1', { date: '4/12' })).rejects.toMatchObject({ code: 'invalid' });
      await expect(edit('g1', { time: '25:00' })).rejects.toMatchObject({ code: 'invalid' });
      expect(fake.calls('PATCH')).toHaveLength(0);
      expect((await mirror('g1')).title).toBe('Almuerzo con Ana');
    });

    it('forgets the mirror when Google no longer has the event', async () => {
      await prepared();
      fake.drop('g1');
      await expect(edit('g1', { title: 'Otro' })).rejects.toMatchObject({ code: 'not_found' });
      expect(await mirror('g1')).toBeUndefined();
      expect(await mirror('g2')).toBeDefined();
    });

    it('reports an unreachable Google and leaves the mirror as it was', async () => {
      await prepared();
      fake.failures.push({ status: 503, times: 9, match: /PATCH/ });
      await expect(edit('g1', { title: 'Otro' })).rejects.toMatchObject({ code: 'unreachable' });
      expect((await mirror('g1')).title).toBe('Almuerzo con Ana');
    });
  });
});
