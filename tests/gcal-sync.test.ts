import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeGoogle } from './helpers/fakeGoogle';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

const NOW = new Date('2026-12-01T15:00:00.000Z');
const none = new Set<number>();
const D = (iso: string) => new Date(iso);
const ZONE = 'America/Argentina/Buenos_Aires';

describe('Google Calendar sync (pglite + fake Google)', () => {
  const fake = new FakeGoogle();
  let repo: typeof import('@/lib/repo');
  let db: typeof import('@/lib/db');
  let sync: typeof import('@/lib/gcal/sync');
  let clientMod: typeof import('@/lib/gcal/client');
  let counter = 0;
  let eventos: number;

  const client = () => clientMod.createClient(fake.config(), { sleep: async () => {} });
  const run = (options: Partial<import('@/lib/gcal/sync').SyncOptions> = {}) => sync.sync({ now: NOW, client: client(), ...options });
  const force = (options: Partial<import('@/lib/gcal/sync').SyncOptions> = {}) => run({ force: true, ...options });

  const put = async (body: string, iso: string | null, hasTime = true, folderId: number | null = null, unlocked: ReadonlySet<number> = none) => {
    counter += 1;
    const created = await repo.createNote({ clientId: `gc-${counter}`, body, source: 'web', folderId, unlocked });
    const id = created.note!.id;
    await db.query('UPDATE notes SET event_at = $2, event_has_time = $3 WHERE id = $1', [id, iso ? D(iso) : null, hasTime]);
    return id;
  };

  const row = async (id: number) => (await db.query('SELECT event_at, event_has_time, updated_at, folder_id FROM notes WHERE id = $1', [id]))[0];
  const links = async () => await db.query('SELECT note_id, event_id, sig, start_key FROM gcal_links ORDER BY note_id');
  const mirrored = async () => (await db.query('SELECT id, title, all_day FROM gcal_events ORDER BY start_at, id')).map((r) => `${r.id}:${r.title}${r.all_day ? ' (todo el día)' : ''}`);
  const instance = async () => String(await repo.getSetting('gcal.instance'));
  const eventOf = (noteId: number) => fake.tagged(noteId)[0] as Record<string, any>;
  const when = (iso: string, end: string) => ({ start: { dateTime: iso }, end: { dateTime: end } });
  const stamp = (id: string, iso: string) => {
    (fake.events.get(id) as Record<string, unknown>).updated = iso;
  };
  const enable = (p: { push?: boolean; pull?: boolean } = { push: true, pull: true }) => sync.configure(p);

  beforeAll(async () => {
    await fake.start();
    Object.assign(process.env, fake.env());
    repo = await import('@/lib/repo');
    db = await import('@/lib/db');
    sync = await import('@/lib/gcal/sync');
    clientMod = await import('@/lib/gcal/client');
    eventos = (await repo.listFolders(none)).find((f) => f.key === 'eventos')!.id;
  });

  afterAll(async () => {
    await fake.stop();
  });

  beforeEach(async () => {
    fake.reset();
    clientMod.resetTokens();
    for (const table of ['gcal_links', 'gcal_events', 'notes', 'notes_trash']) await db.query(`DELETE FROM ${table}`);
    await db.query(`DELETE FROM settings WHERE key LIKE 'gcal.%'`);
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  describe('sending notes to Google', () => {
    it('does nothing until a switch is turned on', async () => {
      await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      const report = await run();
      expect(report.ran).toBe(false);
      expect(fake.requests).toHaveLength(0);
    });

    it('creates future events with the right payload and skips past ones', async () => {
      const dentist = await put('Turno dentista 3/12 10hs', '2026-12-03T13:00:00Z');
      const birthday = await put('Cumpleaños de Mati 5/12', '2026-12-05T03:00:00Z', false);
      const old = await put('Evento viejo 20/11', '2026-11-20T13:00:00Z');
      await enable({ push: true });
      const report = await run();
      expect(report).toMatchObject({ ran: true, created: 2, error: null });
      expect(fake.live()).toHaveLength(2);

      const timed = eventOf(dentist);
      expect(timed.summary).toBe('Turno dentista');
      expect(timed.description).toBe('Turno dentista 3/12 10hs');
      expect(timed.start).toEqual({ dateTime: '2026-12-03T10:00:00-03:00', timeZone: ZONE });
      expect(timed.end).toEqual({ dateTime: '2026-12-03T11:00:00-03:00', timeZone: ZONE });
      expect(timed.extendedProperties.private).toEqual({ mn: String(dentist), mi: await instance() });
      expect(await instance()).toMatch(/^[0-9a-f]{12}$/);

      const allDay = eventOf(birthday);
      expect(allDay.start).toEqual({ date: '2026-12-05' });
      expect(allDay.end).toEqual({ date: '2026-12-06' });
      expect(fake.tagged(old)).toHaveLength(0);
      expect((await links()).map((l) => Number(l.note_id))).toEqual([dentist, birthday]);
      expect(fake.requests.filter((r) => r.query.sendUpdates).every((r) => r.query.sendUpdates === 'none')).toBe(true);
    });

    it('does not repeat work when nothing changed', async () => {
      await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable({ push: true });
      await run();
      const before = fake.requests.length;
      expect((await run()).created).toBe(0);
      expect((await run({ due: true })).ran).toBe(false);
      expect((await force()).created).toBe(0);
      expect(fake.calls('POST')).toHaveLength(1);
      expect(fake.calls('PATCH')).toHaveLength(0);
      expect(fake.requests.length).toBeGreaterThan(before);
    });

    it('patches only the text when only the text changed', async () => {
      const id = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable({ push: true });
      await run();
      await repo.updateNote(id, { body: 'Turno cardiología 3/12 10hs\nLlevar estudios', eventAt: '2026-12-03T13:00:00.000Z', unlocked: none });
      const report = await run();
      expect(report.updated).toBe(1);
      const patches = fake.calls('PATCH');
      expect(patches).toHaveLength(1);
      expect(patches[0].body).toEqual({ summary: 'Turno cardiología', description: 'Turno cardiología 3/12 10hs\nLlevar estudios' });
      expect(fake.calls('GET').filter((r) => r.path.endsWith('/events') === false)).toHaveLength(0);
      expect(fake.live()).toHaveLength(1);
    });

    it('moves the event when the note changes day, keeping a longer duration Google already had', async () => {
      const id = await put('Reunión 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable({ push: true });
      await run();
      const google = eventOf(id).id as string;
      fake.edit(google, { end: { dateTime: '2026-12-03T12:30:00-03:00' } });
      stamp(google, '2026-11-01T00:00:00.000Z');
      await db.query('UPDATE notes SET event_at = $2 WHERE id = $1', [id, D('2026-12-04T17:00:00Z')]);
      await db.query('UPDATE notes SET updated_at = $2 WHERE id = $1', [id, D('2026-11-30T00:00:00Z')]);
      const report = await run({ force: true });
      expect(report.updated).toBe(1);
      expect(eventOf(id).start).toEqual({ dateTime: '2026-12-04T14:00:00-03:00', timeZone: ZONE });
      expect(eventOf(id).end).toEqual({ dateTime: '2026-12-04T16:30:00-03:00', timeZone: ZONE });
      expect(fake.live()).toHaveLength(1);
    });

    it('turns an all-day event into a timed one and back', async () => {
      const id = await put('Mudanza 7/12', '2026-12-07T03:00:00Z', false);
      await enable({ push: true });
      await run();
      await db.query('UPDATE notes SET event_at = $2, event_has_time = true WHERE id = $1', [id, D('2026-12-07T12:00:00Z')]);
      await force();
      expect(eventOf(id).start).toEqual({ dateTime: '2026-12-07T09:00:00-03:00', timeZone: ZONE });
      expect(eventOf(id).start.date).toBeUndefined();
      await db.query('UPDATE notes SET event_at = $2, event_has_time = false WHERE id = $1', [id, D('2026-12-08T03:00:00Z')]);
      await force();
      expect(eventOf(id).start).toEqual({ date: '2026-12-08' });
      expect(eventOf(id).end).toEqual({ date: '2026-12-09' });
    });

    it('removes the event when the note is deleted and brings it back when restored', async () => {
      const id = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable({ push: true });
      await run();
      await repo.deleteNote(id, none);
      expect((await run()).removed).toBe(1);
      expect(fake.live()).toHaveLength(0);
      expect(await links()).toHaveLength(0);
      await repo.restoreNote(id, none);
      expect((await run()).created).toBe(1);
      expect(fake.live()).toHaveLength(1);
      expect(eventOf(id).summary).toBe('Turno');
    });

    it('removes the event when the note loses its date', async () => {
      const id = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable({ push: true });
      await run();
      await repo.updateNote(id, { eventAt: null, unlocked: none });
      expect((await run()).removed).toBe(1);
      expect(fake.live()).toHaveLength(0);
      expect(await links()).toHaveLength(0);
    });

    it('never sends notes from password-protected folders and withdraws the ones that move in', async () => {
      const safe = await repo.createFolder({ name: 'Privado test', password: '1234', unlocked: none });
      const open = new Set([safe.id]);
      const secret = await put('Sesión 3/12 18hs', '2026-12-03T21:00:00Z', true, safe.id, open);
      const visible = await put('Turno 4/12 10hs', '2026-12-04T13:00:00Z');
      await enable({ push: true });
      expect((await run()).created).toBe(1);
      expect(fake.tagged(secret)).toHaveLength(0);
      expect(fake.tagged(visible)).toHaveLength(1);
      expect((await sync.status(NOW)).toSend).toBe(0);

      await repo.updateNote(visible, { folderId: safe.id, unlocked: open });
      expect((await run()).removed).toBe(1);
      expect(fake.live()).toHaveLength(0);
      expect(await links()).toHaveLength(0);
    });

    it('previews how many events will be sent before the switch is on', async () => {
      await put('Uno 3/12', '2026-12-03T13:00:00Z');
      await put('Dos 4/12', '2026-12-04T13:00:00Z');
      await put('Viejo 1/11', '2026-11-01T13:00:00Z');
      const before = await sync.status(NOW);
      expect(before).toMatchObject({ configured: true, push: false, pull: false, toSend: 2, pending: 0, linked: [] });
      expect(before.email).toBe(fake.email);
      await enable({ push: true });
      await run();
      const after = await sync.status(NOW);
      expect(after).toMatchObject({ push: true, toSend: 0, pending: 0, error: null, calendarName: 'Pablo', access: 'owner' });
      expect(after.linked).toHaveLength(2);
      expect(after.syncedAt).toBe(NOW.toISOString());
    });

    it('stops at the time budget and carries on with the next pass', async () => {
      for (let i = 1; i <= 3; i += 1) await put(`Evento ${i}/12`, `2026-12-0${i + 2}T13:00:00Z`);
      await enable({ push: true });
      const first = await run({ budgetMs: -1 });
      expect(first.created).toBe(0);
      expect(await repo.getSetting('gcal.more')).toBe('1');
      const second = await run({ due: true });
      expect(second.created).toBe(3);
      expect(await repo.getSetting('gcal.more')).toBeNull();
      expect((await run({ due: true })).ran).toBe(false);
    });
  });

  describe('reading from Google', () => {
    const timed = (id: string, summary: string, start: string, end: string, extra: Record<string, unknown> = {}) => fake.add({ id, summary, ...when(start, end), ...extra });

    it('mirrors events without turning them into notes', async () => {
      timed('g1', 'Almuerzo con Ana', '2026-12-03T13:00:00-03:00', '2026-12-03T14:00:00-03:00', { location: 'Palermo' });
      fake.add({ id: 'g2', summary: 'Feriado', start: { date: '2026-12-08' }, end: { date: '2026-12-09' } });
      timed('g3', 'Cancelado', '2026-12-04T13:00:00-03:00', '2026-12-04T14:00:00-03:00', { status: 'cancelled' });
      timed('g4', 'No voy', '2026-12-04T15:00:00-03:00', '2026-12-04T16:00:00-03:00', { attendees: [{ self: true, responseStatus: 'declined' }] });
      timed('g5', 'Lejano', '2028-01-04T15:00:00-03:00', '2028-01-04T16:00:00-03:00');
      timed('g6', 'Muy viejo', '2026-01-04T15:00:00-03:00', '2026-01-04T16:00:00-03:00');
      const notes = await db.query('SELECT count(*)::int AS n FROM notes');
      await enable({ pull: true });
      const report = await run();
      expect(report).toMatchObject({ ran: true, pulled: true, error: null });
      expect(await mirrored()).toEqual(['g1:Almuerzo con Ana', 'g2:Feriado (todo el día)']);
      expect((await db.query('SELECT count(*)::int AS n FROM notes'))[0].n).toBe(notes[0].n);
      expect(fake.calls('POST')).toHaveLength(0);
      const overview = await sync.overview(NOW);
      expect(overview.events.map((e) => [e.id, e.place, e.allDay])).toEqual([
        ['g1', 'Palermo', false],
        ['g2', null, true],
      ]);
      expect(overview.events[0].link).toMatch(/^https:\/\//);
    });

    it('reads every page and drops what disappeared or was cancelled', async () => {
      fake.pageSize = 2;
      for (let i = 1; i <= 5; i += 1) timed(`p${i}`, `Evento ${i}`, `2026-12-0${i}T10:00:00-03:00`, `2026-12-0${i}T11:00:00-03:00`);
      await enable({ pull: true });
      await run();
      expect(await mirrored()).toHaveLength(5);
      fake.drop('p2');
      fake.edit('p3', { summary: 'Evento 3 editado' });
      await force();
      expect(await mirrored()).toEqual(['p1:Evento 1', 'p3:Evento 3 editado', 'p4:Evento 4', 'p5:Evento 5']);
    });

    it('does not mirror its own events, but does mirror those of another installation', async () => {
      const mine = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable();
      await run();
      timed('x1', 'De otra instalación', '2026-12-04T10:00:00-03:00', '2026-12-04T11:00:00-03:00', { extendedProperties: { private: { mn: String(mine), mi: 'otra-instal' } } });
      timed('x2', 'Sin instalación', '2026-12-05T10:00:00-03:00', '2026-12-05T11:00:00-03:00', { extendedProperties: { private: { mn: '999999' } } });
      await force();
      expect(await mirrored()).toEqual(['x1:De otra instalación', 'x2:Sin instalación']);
      expect(fake.events.get('x1')?.status).toBe('confirmed');
      expect(fake.events.get('x2')?.status).toBe('confirmed');
      expect(fake.live().map((e) => e.id)).toEqual(expect.arrayContaining([eventOf(mine).id, 'x1', 'x2']));
      expect(fake.live()).toHaveLength(3);
    });

    it('treats the instances of a recurring event of ours as plain Google events', async () => {
      const mine = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable();
      await run();
      const tag = { private: { mn: String(mine), mi: await instance() } };
      timed('r1', 'Turno', '2026-12-10T10:00:00-03:00', '2026-12-10T11:00:00-03:00', { extendedProperties: tag, recurringEventId: 'base' });
      timed('r2', 'Turno', '2026-12-17T10:00:00-03:00', '2026-12-17T11:00:00-03:00', { extendedProperties: tag, recurringEventId: 'base' });
      await force();
      expect(fake.events.get('r1')?.status).toBe('confirmed');
      expect(fake.events.get('r2')?.status).toBe('confirmed');
      expect(await mirrored()).toEqual(['r1:Turno', 'r2:Turno']);
    });

    it('forgets the mirror when the switch is turned off', async () => {
      timed('g1', 'Almuerzo', '2026-12-03T13:00:00-03:00', '2026-12-03T14:00:00-03:00');
      await enable({ pull: true });
      await run();
      expect(await mirrored()).toHaveLength(1);
      await enable({ pull: false });
      expect(await mirrored()).toHaveLength(0);
      expect((await sync.overview(NOW)).events).toEqual([]);
      expect((await run({ force: true })).ran).toBe(false);
    });

  });

  describe('changes made in Google', () => {
    const start = async () => {
      const id = await put('Turno dentista 3/12 10hs', '2026-12-03T13:00:00Z', true, eventos);
      await enable();
      await run();
      return { id, google: eventOf(id).id as string };
    };

    it('moves the note when the event is moved in Google, without touching its edit date', async () => {
      const { id, google } = await start();
      const before = await row(id);
      const rev = (await sync.status(NOW)).rev;
      fake.edit(google, when('2026-12-04T09:30:00-03:00', '2026-12-04T10:30:00-03:00'));
      const calls = fake.calls().length;
      const report = await force();
      expect(report.applied).toBe(1);
      expect((await sync.status(NOW)).rev).toBe(rev + 1);
      const after = await row(id);
      expect(after.event_at).toEqual(D('2026-12-04T12:30:00Z'));
      expect(after.event_has_time).toBe(true);
      expect(after.updated_at).toEqual(before.updated_at);
      expect((await links())[0].start_key).toBe('T2026-12-04T12:30:00.000Z');
      expect(fake.calls('PATCH')).toHaveLength(0);
      expect(fake.calls().length).toBeGreaterThan(calls);
      expect((await force()).applied).toBe(0);
      expect((await sync.status(NOW)).rev).toBe(rev + 1);
    });

    it('turns the note into an all-day event when Google makes it all-day', async () => {
      const { id, google } = await start();
      fake.edit(google, { start: { date: '2026-12-05', dateTime: null, timeZone: null }, end: { date: '2026-12-06', dateTime: null, timeZone: null } });
      await force();
      const after = await row(id);
      expect(after.event_has_time).toBe(false);
      expect(after.event_at).toEqual(D('2026-12-05T03:00:00Z'));
      expect((await links())[0].start_key).toBe('D2026-12-05');
    });

    it('lets Google win when it was the latest change on both sides', async () => {
      const { id, google } = await start();
      await db.query('UPDATE notes SET event_at = $2, updated_at = $3 WHERE id = $1', [id, D('2026-12-06T13:00:00Z'), D('2026-11-30T10:00:00Z')]);
      fake.edit(google, when('2026-12-04T09:30:00-03:00', '2026-12-04T10:30:00-03:00'));
      stamp(google, '2026-11-30T12:00:00.000Z');
      await force();
      expect((await row(id)).event_at).toEqual(D('2026-12-04T12:30:00Z'));
      expect(fake.calls('PATCH')).toHaveLength(0);
    });

    it('lets the app win when it was the latest change on both sides', async () => {
      const { id, google } = await start();
      await db.query('UPDATE notes SET event_at = $2, updated_at = $3 WHERE id = $1', [id, D('2026-12-06T13:00:00Z'), D('2026-11-30T14:00:00Z')]);
      fake.edit(google, when('2026-12-04T09:30:00-03:00', '2026-12-04T10:30:00-03:00'));
      stamp(google, '2026-11-30T12:00:00.000Z');
      await force();
      expect((await row(id)).event_at).toEqual(D('2026-12-06T13:00:00Z'));
      expect(eventOf(id).start).toEqual({ dateTime: '2026-12-06T10:00:00-03:00', timeZone: ZONE });
    });

    it('clears the date and leaves Eventos when the event is deleted in Google', async () => {
      const { id, google } = await start();
      const inbox = await put('Otra nota 8/12', '2026-12-08T13:00:00Z');
      await run({ force: true });
      const other = eventOf(inbox).id as string;
      fake.drop(google);
      const report = await force();
      expect(report.error).toBeNull();
      const gone = await row(id);
      expect(gone.event_at).toBeNull();
      expect(gone.event_has_time).toBe(false);
      expect(gone.folder_id).toBeNull();
      expect((await db.query('SELECT folder_source FROM notes WHERE id = $1', [id]))[0].folder_source).toBe('none');
      expect((await db.query('SELECT count(*)::int AS n FROM notes WHERE id = $1', [id]))[0].n).toBe(1);
      expect((await links()).map((l) => l.event_id)).toEqual([other]);
      await force();
      expect(fake.live().map((e) => e.id)).toEqual([other]);
      expect(fake.calls('POST')).toHaveLength(2);
    });

    it('keeps the folder of a note that was not in Eventos when its event is deleted', async () => {
      const folder = (await repo.listFolders(none)).find((f) => f.key === 'psicologa')!.id;
      const id = await put('Sesión 3/12 18hs', '2026-12-03T21:00:00Z', true, folder);
      await enable();
      await run();
      fake.drop(eventOf(id).id);
      await force();
      const after = await row(id);
      expect(after.event_at).toBeNull();
      expect(after.folder_id).toBe(folder);
    });

    it('recreates an event the person deleted in Google when they then edit the note in the app', async () => {
      const id = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable({ push: true });
      await run();
      fake.drop(eventOf(id).id);
      await repo.updateNote(id, { body: 'Turno cardiología 3/12 10hs', eventAt: '2026-12-03T13:00:00.000Z', unlocked: none });
      await run();
      expect(fake.live()).toHaveLength(1);
      expect(eventOf(id).summary).toBe('Turno cardiología');
    });
  });

  describe('duplicates and strays', () => {
    it('removes a second event tagged for the same note', async () => {
      const id = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable();
      await run();
      const first = eventOf(id);
      fake.add({ id: 'dup', summary: 'Turno', ...when('2026-12-03T10:00:00-03:00', '2026-12-03T11:00:00-03:00'), extendedProperties: first.extendedProperties });
      await force();
      expect(fake.live().map((e) => e.id)).toEqual([first.id]);
    });

    it('adopts an event whose link was lost instead of creating another one', async () => {
      const id = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable();
      await run();
      const google = eventOf(id).id;
      await db.query('DELETE FROM gcal_links');
      const report = await force();
      expect(report.created).toBe(0);
      expect(fake.calls('POST')).toHaveLength(1);
      expect((await links()).map((l) => [Number(l.note_id), l.event_id])).toEqual([[id, google]]);
    });

    it('lets the app keep its own time when it adopts an event that was moved in Google meanwhile', async () => {
      const id = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable();
      await run();
      const google = eventOf(id).id;
      await db.query('DELETE FROM gcal_links');
      fake.edit(google, when('2026-12-04T09:30:00-03:00', '2026-12-04T10:30:00-03:00'));
      await force();
      expect(eventOf(id).start).toEqual({ dateTime: '2026-12-03T10:00:00-03:00', timeZone: ZONE });
    });

    it('removes an own event whose note no longer exists', async () => {
      const id = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable();
      await run();
      const ghost = fake.add({ id: 'ghost', summary: 'Fantasma', ...when('2026-12-09T10:00:00-03:00', '2026-12-09T11:00:00-03:00'), extendedProperties: { private: { mn: '987654', mi: await instance() } } });
      await force();
      expect(fake.events.get(String(ghost.id))?.status).toBe('cancelled');
      expect(fake.tagged(id)).toHaveLength(1);
    });

    it('re-points the link to the surviving event when the linked one vanished and a copy exists', async () => {
      const id = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable();
      await run();
      const original = eventOf(id);
      fake.drop(original.id as string);
      fake.add({ id: 'copy', summary: 'Turno', ...when('2026-12-03T10:00:00-03:00', '2026-12-03T11:00:00-03:00'), extendedProperties: original.extendedProperties });
      await force();
      expect((await links()).map((l) => l.event_id)).toEqual(['copy']);
      expect((await row(id)).event_at).toEqual(D('2026-12-03T13:00:00Z'));
      expect(fake.live().map((e) => e.id)).toEqual(['copy']);
    });
  });

  describe('failures', () => {
    it('records the error, creates nothing twice and recovers on the next try', async () => {
      const id = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable({ push: true });
      fake.failures.push({ status: 500, times: 9, match: /POST/ });
      const failed = await run();
      expect(failed.error).toBe('google_down');
      expect(await links()).toHaveLength(0);
      expect((await sync.status(NOW)).error).toBe('google_down');
      fake.failures = [];

      const quiet = await run();
      expect(quiet.ran).toBe(false);
      expect(fake.calls('POST')).toHaveLength(1);

      const recovered = await force();
      expect(recovered).toMatchObject({ created: 1, error: null });
      expect(fake.tagged(id)).toHaveLength(1);
      expect((await sync.status(NOW)).error).toBeNull();
      const later = await run({ now: new Date(NOW.getTime() + 5 * 60000) });
      expect(later.error).toBeNull();
      expect(fake.live()).toHaveLength(1);
    });

    it('retries on its own once the pause after an error has passed', async () => {
      await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable({ push: true });
      fake.failures.push({ status: 500, times: 1, match: /POST/ });
      await run();
      expect(fake.live()).toHaveLength(0);
      const report = await run({ now: new Date(NOW.getTime() + 3 * 60000) });
      expect(report.created).toBe(1);
    });

    it('names the problem when Google refuses', async () => {
      await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable({ push: true });
      fake.access = 'reader';
      expect((await force()).error).toBe('read_only');
      fake.access = 'owner';
      fake.shared = false;
      expect((await force()).error).toBe('not_found');
      fake.shared = true;
      fake.apiEnabled = false;
      expect((await force()).error).toBe('api_disabled');
      fake.apiEnabled = true;
      expect((await force()).error).toBeNull();
      expect(fake.live()).toHaveLength(1);
    });

    it('skips an event Google rejects and carries on with the others', async () => {
      await put('Uno 3/12', '2026-12-03T13:00:00Z');
      await put('Dos 4/12', '2026-12-04T13:00:00Z');
      await enable({ push: true });
      fake.failures.push({ status: 400, times: 1, match: /POST/, reason: 'badRequest' });
      const report = await run();
      expect(report).toMatchObject({ created: 1, skipped: 1, error: null });
      expect(fake.live()).toHaveLength(1);
      const next = await force();
      expect(next.created).toBe(1);
      expect(fake.live()).toHaveLength(2);
    });

    it('keeps the error of a failed read and does not touch notes', async () => {
      const id = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable();
      await run();
      fake.failures.push({ status: 500, times: 9, match: /GET/ });
      const report = await force();
      expect(report.error).toBe('google_down');
      expect((await row(id)).event_at).toEqual(D('2026-12-03T13:00:00Z'));
      expect(await links()).toHaveLength(1);
    });
  });

  describe('safety nets', () => {
    it('does not run twice at once', async () => {
      await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable({ push: true });
      await repo.setSetting('gcal.lease', String(NOW.getTime() + 20000));
      expect((await run()).ran).toBe(false);
      expect(fake.requests).toHaveLength(0);
      await repo.setSetting('gcal.lease', String(NOW.getTime() - 1));
      expect((await run()).ran).toBe(true);
      expect(await repo.getSetting('gcal.lease')).toBe('0');
    });

    it('lets only one of two simultaneous runs through', async () => {
      await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable({ push: true });
      const results = await Promise.all([run(), run(), run()]);
      expect(results.filter((r) => r.ran)).toHaveLength(1);
      expect(fake.calls('POST')).toHaveLength(1);
    });

    it('starts over when the calendar is changed instead of clearing the dates of the notes', async () => {
      const id = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z', true, eventos);
      await enable();
      await run();
      expect(await links()).toHaveLength(1);
      const previous = process.env.GOOGLE_CALENDAR_ID;
      process.env.GOOGLE_CALENDAR_ID = 'otro@example.com';
      try {
        const report = await force({ client: clientMod.createClient({ ...fake.config(), calendarId: 'otro@example.com' }, { sleep: async () => {} }) });
        expect(report.error).toBe('not_found');
        expect(await links()).toHaveLength(0);
        expect(await repo.getSetting('gcal.calendar')).toBe('otro@example.com');
        const note = await row(id);
        expect(note.event_at).toEqual(D('2026-12-03T13:00:00Z'));
        expect(note.folder_id).toBe(eventos);
      } finally {
        process.env.GOOGLE_CALENDAR_ID = previous;
      }
      const back = await force();
      expect(back.error).toBeNull();
      expect(back.created).toBe(0);
      expect(fake.calls('POST')).toHaveLength(1);
      expect((await links()).map((l) => Number(l.note_id))).toEqual([id]);
    });

    it('is inert when the Google variables are missing', async () => {
      await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable();
      const saved = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
      delete process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
      try {
        expect((await run()).ran).toBe(false);
        const status = await sync.status(NOW);
        expect(status).toMatchObject({ configured: false, issue: 'missing', push: false, pull: false, linked: [] });
      } finally {
        process.env.GOOGLE_SERVICE_ACCOUNT_JSON = saved;
      }
    });

    it('tests the connection without writing anything', async () => {
      const ok = await sync.testConnection(client());
      expect(ok).toEqual({ ok: true, error: null, calendarName: 'Pablo', access: 'owner' });
      fake.shared = false;
      expect(await sync.testConnection(client())).toMatchObject({ ok: false, error: 'not_found' });
      fake.shared = true;
      fake.access = 'reader';
      expect(await sync.testConnection(client())).toMatchObject({ ok: true, access: 'reader' });
      expect(fake.calls('POST')).toHaveLength(0);
      expect(fake.calls('PATCH')).toHaveLength(0);
    });
  });

  describe('event colors', () => {
    const timed = (id: string, summary: string, start: string, end: string, extra: Record<string, unknown> = {}) => fake.add({ id, summary, ...when(start, end), ...extra });

    it('mirrors the color of each event and falls back to the calendar color', async () => {
      timed('c1', 'Roja', '2026-12-03T10:00:00-03:00', '2026-12-03T11:00:00-03:00', { colorId: '11' });
      timed('c2', 'Sin color', '2026-12-04T10:00:00-03:00', '2026-12-04T11:00:00-03:00');
      timed('c3', 'Inválido', '2026-12-05T10:00:00-03:00', '2026-12-05T11:00:00-03:00', { colorId: '99' });
      await enable({ pull: true });
      await run();
      const { events, calendarColor } = await sync.overview(NOW);
      expect(calendarColor).toBe('#039BE5');
      expect(events.map((e) => [e.id, e.color])).toEqual([
        ['c1', '#D50000'],
        ['c2', '#039BE5'],
        ['c3', '#039BE5'],
      ]);
      expect(fake.requests.some((r) => r.query.fields?.includes('colorId'))).toBe(true);
    });

    it('uses the chosen calendar color for events without a color of their own', async () => {
      timed('c1', 'Roja', '2026-12-03T10:00:00-03:00', '2026-12-03T11:00:00-03:00', { colorId: '11' });
      timed('c2', 'Sin color', '2026-12-04T10:00:00-03:00', '2026-12-04T11:00:00-03:00');
      await enable({ pull: true });
      await run();
      await sync.configure({ color: '#8e24aa' });
      const { events, calendarColor } = await sync.overview(NOW);
      expect(calendarColor).toBe('#8E24AA');
      expect(events.map((e) => e.color)).toEqual(['#D50000', '#8E24AA']);
    });

    it('ignores a calendar color that is not a hex value', async () => {
      await sync.configure({ color: 'rojo' });
      expect((await sync.overview(NOW)).calendarColor).toBe('#039BE5');
      await sync.configure({ color: '#12' });
      expect((await sync.overview(NOW)).calendarColor).toBe('#039BE5');
    });

    it('changing the calendar color does not require a new pull', async () => {
      timed('c2', 'Sin color', '2026-12-04T10:00:00-03:00', '2026-12-04T11:00:00-03:00');
      await enable({ pull: true });
      await run();
      const before = fake.requests.length;
      await sync.configure({ color: '#0B8043' });
      expect((await sync.overview(NOW)).events[0].color).toBe('#0B8043');
      expect(fake.requests.length).toBe(before);
    });

    it('follows the color a linked event has in Google', async () => {
      const id = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable();
      await run();
      expect((await sync.overview(NOW)).noteColors).toEqual({ [id]: '#039BE5' });
      fake.edit(eventOf(id).id, { colorId: '4' });
      await force();
      expect((await sync.overview(NOW)).noteColors).toEqual({ [id]: '#E67C73' });
      fake.edit(eventOf(id).id, { colorId: null });
      await force();
      expect((await sync.overview(NOW)).noteColors).toEqual({ [id]: '#039BE5' });
    });

    it('does not report note colors while sending is off', async () => {
      const id = await put('Turno 3/12 10hs', '2026-12-03T13:00:00Z');
      await enable({ push: true });
      await run();
      expect(Object.keys((await sync.overview(NOW)).noteColors)).toEqual([String(id)]);
      await enable({ push: false, pull: true });
      expect((await sync.overview(NOW)).noteColors).toEqual({});
    });

    it('keeps the color of the mirror when an event is edited in Google', async () => {
      timed('c1', 'Reunión', '2026-12-03T10:00:00-03:00', '2026-12-03T11:00:00-03:00', { colorId: '2' });
      await enable({ pull: true });
      await run();
      fake.edit('c1', { colorId: '3' });
      await force();
      expect((await sync.overview(NOW)).events[0].color).toBe('#8E24AA');
      fake.edit('c1', { colorId: null });
      await force();
      expect((await sync.overview(NOW)).events[0].color).toBe('#039BE5');
    });
  });
});
