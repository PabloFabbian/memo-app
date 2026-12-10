import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { isMainAudio, MAIN_AUDIO_NAME } from '@/lib/audios';
import { editedMirror, paintedNotes } from '@/lib/client/eventEdit';
import { giveBackToLists, todayOf } from '@/lib/client/picks';
import { editedEvent, editedTime, eventStamp, parseEvent, rewriteEvent } from '@/lib/events';
import { eventTitle, withoutWhen } from '@/lib/eventTitle';
import { idOfColor, PALETTE } from '@/lib/gcal/colors';
import { MIGRATIONS } from '@/lib/schema';
import { neighbour, SWIPE_MAX_MS, SWIPE_MIN_DISTANCE, swipeOf } from '@/lib/song';
import { fromLocal, toLocal } from '@/lib/time';
import type { GcalEventDto, HomeDto, NoteDto, PickDto } from '@/lib/types';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

const none = new Set<number>();
const filled = (n: number, value: number) => Buffer.alloc(n, value);
const nov = (day: number) => new Date(Date.UTC(2026, 10, day, 15));
const oct = (day: number) => new Date(Date.UTC(2026, 9, day, 15));
const key = (day: number) => `2026-11-${String(day).padStart(2, '0')}`;

describe('main recording name', () => {
  it('recognises "Canción" ignoring case, accents and spaces', () => {
    expect(MAIN_AUDIO_NAME).toBe('Canción');
    for (const name of ['Canción', 'canción', 'CANCIÓN', 'cancion', 'CANCION', '  Canción ', 'Canción\n', 'CaNcIóN']) expect(isMainAudio(name)).toBe(true);
    for (const name of ['', 'Canción 2', 'Mi canción', 'Canciones', 'Voz', 'Cancion final', 'cancío', 'Canci on']) expect(isMainAudio(name)).toBe(false);
  });
});

describe('swipe between songs', () => {
  it('needs a long, quick and mostly horizontal gesture', () => {
    expect(swipeOf(-120, 10, 300)).toBe('next');
    expect(swipeOf(120, -10, 300)).toBe('prev');
    expect(swipeOf(-SWIPE_MIN_DISTANCE, 0, 300)).toBe('next');
    expect(swipeOf(SWIPE_MIN_DISTANCE, 0, 300)).toBe('prev');
    expect(swipeOf(-(SWIPE_MIN_DISTANCE - 1), 0, 300)).toBeNull();
    expect(swipeOf(-120, 10, SWIPE_MAX_MS)).toBe('next');
    expect(swipeOf(-120, 10, SWIPE_MAX_MS + 1)).toBeNull();
    expect(swipeOf(-80, 50, 300)).toBe('next');
    expect(swipeOf(-80, 51, 300)).toBeNull();
    expect(swipeOf(-80, 200, 300)).toBeNull();
    expect(swipeOf(0, 0, 0)).toBeNull();
  });

  it('ignores gestures with values that are not numbers', () => {
    expect(swipeOf(Number.NaN, 0, 100)).toBeNull();
    expect(swipeOf(-200, Number.POSITIVE_INFINITY, 100)).toBeNull();
    expect(swipeOf(-200, 0, Number.NaN)).toBeNull();
  });

  it('finds the next and previous song in the list as shown', () => {
    const list = [{ id: 7 }, { id: 3 }, { id: 9 }];
    expect(neighbour(list, 7, 'next')).toEqual({ id: 3 });
    expect(neighbour(list, 3, 'next')).toEqual({ id: 9 });
    expect(neighbour(list, 9, 'next')).toBeNull();
    expect(neighbour(list, 9, 'prev')).toEqual({ id: 3 });
    expect(neighbour(list, 7, 'prev')).toBeNull();
  });

  it('starts from an end when the current song is not in the list', () => {
    const list = [{ id: 1 }, { id: 2 }];
    expect(neighbour(list, 99, 'next')).toEqual({ id: 1 });
    expect(neighbour(list, 99, 'prev')).toEqual({ id: 2 });
    expect(neighbour(list, null, 'next')).toEqual({ id: 1 });
    expect(neighbour([], 1, 'next')).toBeNull();
    expect(neighbour([], null, 'prev')).toBeNull();
  });
});

describe('home lists kept in the client', () => {
  const note = (id: number, done: boolean, createdAt: string): NoteDto => ({
    id,
    clientId: `c${id}`,
    body: `n${id}`,
    folderId: 1,
    folderSource: 'manual',
    source: 'web',
    isTask: true,
    done,
    eventAt: null,
    eventHasTime: false,
    hasAudio: false,
    audioSeconds: null,
    audios: [],
    song: null,
    link: null,
    reflection: '',
    reviewed: false,
    createdAt,
    updatedAt: createdAt,
  });
  const home = (items: NoteDto[]): HomeDto => ({
    session: null,
    goals: { done: 0, total: 0 },
    lists: [{ key: 'objetivos.materiales', folderId: 1, name: 'Materiales', color: '#111111', done: items.filter((n) => n.done).length, total: items.length, items }],
    today: { day: '2026-11-01', picks: [] },
  });
  const pick = (n: NoteDto): PickDto => ({ note: n, listKey: 'objetivos.materiales', listName: 'Materiales', color: '#111111', doneAt: null });

  it('puts a given back goal first among the pending ones without dropping any', () => {
    const items = Array.from({ length: 9 }, (_, i) => note(i + 1, false, `2026-11-0${(i % 9) + 1}T10:00:00.000Z`));
    const back = note(50, false, '2026-11-20T10:00:00.000Z');
    const next = giveBackToLists({ ...home(items), today: { day: '2026-11-21', picks: [pick(back)] } }, pick(back));
    const list = next.lists[0];
    expect(list.items).toHaveLength(10);
    expect(list.items[0].id).toBe(50);
    expect(list.total).toBe(10);
    expect(todayOf(next).picks).toEqual([]);
  });

  it('keeps at most six finished goals when giving one back', () => {
    const finished = Array.from({ length: 6 }, (_, i) => note(100 + i, true, `2026-10-0${i + 1}T10:00:00.000Z`));
    const back = note(7, false, '2026-11-01T10:00:00.000Z');
    const next = giveBackToLists(home(finished), pick(back));
    expect(next.lists[0].items.filter((n) => n.done)).toHaveLength(6);
    expect(next.lists[0].items[0].id).toBe(7);
    const more = giveBackToLists(home(finished), pick(note(8, true, '2026-12-01T10:00:00.000Z')));
    expect(more.lists[0].items.filter((n) => n.done)).toHaveLength(6);
  });
});

describe('event text helpers', () => {
  const at = (y: number, m: number, d: number, hh?: number, mm?: number) => fromLocal(y, m, d, hh, mm);

  it('writes the stamp the creation dialog uses', () => {
    expect(eventStamp(at(2026, 12, 15, 9, 5), true)).toBe('15/12/2026 09:05');
    expect(eventStamp(at(2026, 1, 3), false)).toBe('03/01/2026');
    expect(eventStamp(at(2027, 11, 30, 23, 59), true)).toBe('30/11/2027 23:59');
  });

  it('removes only the date and time words of a line', () => {
    expect(withoutWhen('Turno dentista 3/12 10hs')).toBe('Turno dentista');
    expect(withoutWhen('jueves 15:30 reunión con *Marcos*')).toBe('reunión con *Marcos*');
    expect(withoutWhen('Cena el 24 de diciembre a las 21:00')).toBe('Cena');
    expect(withoutWhen('Ver https://ejemplo.com/12/05/2026 mañana')).toBe('Ver https://ejemplo.com/12/05/2026');
    expect(withoutWhen('Sin fecha')).toBe('Sin fecha');
    expect(withoutWhen('15/12 10:30')).toBe('');
  });

  it('rewrites the first line and keeps the rest of the note', () => {
    expect(rewriteEvent('Turno dentista 3/12 10hs', { title: 'Turno dentista', at: at(2026, 12, 15, 18, 30), hasTime: true })).toBe('Turno dentista 15/12/2026 18:30');
    expect(rewriteEvent('Reunión viernes 18hs\nLlevar el contrato\n\nPedir factura', { title: 'Reunión', at: at(2026, 12, 18, 18, 0), hasTime: true })).toBe(
      'Reunión 18/12/2026 18:00\nLlevar el contrato\n\nPedir factura',
    );
    expect(rewriteEvent('\n\nTurno 3/12\notra línea', { title: 'Turno', at: at(2026, 12, 4), hasTime: false })).toBe('\n\nTurno 04/12/2026\notra línea');
  });

  it('uses the new title and keeps the links of the old line', () => {
    expect(rewriteEvent('Turno dentista 3/12 10hs', { title: '  Control   cardiología ', at: at(2026, 12, 15), hasTime: false })).toBe('Control cardiología 15/12/2026');
    expect(rewriteEvent('Reunión https://meet.google.com/abc-defg-hij jueves 15:30', { title: 'Standup', at: at(2026, 12, 17, 15, 30), hasTime: true })).toBe(
      'Standup https://meet.google.com/abc-defg-hij 17/12/2026 15:30',
    );
  });

  it('keeps marks and links when only the date changes', () => {
    expect(rewriteEvent('*Turno* https://x.com/y viernes 18:30', { title: 'Turno', at: at(2026, 12, 11, 19, 0), hasTime: true })).toBe('*Turno* https://x.com/y 11/12/2026 19:00');
    expect(rewriteEvent('Ver https://ejemplo.com/12/05/2026 mañana', { title: 'Ver', at: at(2026, 12, 20), hasTime: false })).toBe('Ver https://ejemplo.com/12/05/2026 20/12/2026');
  });

  it('does not let a date typed in the title change the date of the event', () => {
    const body = rewriteEvent('Cena 24/12 21hs', { title: 'Cena 25/12 familiar', at: at(2026, 12, 26, 21, 0), hasTime: true });
    expect(body).toBe('Cena familiar 26/12/2026 21:00');
    expect(parseEvent(body, at(2026, 12, 1))).toEqual({ at: at(2026, 12, 26, 21, 0), hasTime: true });
  });

  it('writes something the parser reads back as the same moment', () => {
    const now = at(2026, 12, 9, 12);
    const bodies = ['Turno dentista 3/12 10hs', 'jueves 15:30 reunión con *Marcos*', 'cumple de Ana mañana', 'Cena el 24 de diciembre a las 21:00', 'Pagar alquiler\nTransferencia', 'Clase 7/3'];
    const moments = [at(2026, 12, 10, 8, 5), at(2027, 2, 28), at(2026, 12, 9, 0, 0), at(2025, 6, 1, 23, 59), at(2030, 1, 31, 12, 0)];
    for (const body of bodies) {
      for (const moment of moments) {
        const hasTime = moment.getTime() !== at(toLocal(moment).y, toLocal(moment).m, toLocal(moment).d).getTime();
        const next = rewriteEvent(body, { title: eventTitle(body), at: moment, hasTime });
        expect(parseEvent(next, now), `${body} -> ${next}`).toEqual({ at: moment, hasTime });
        expect(eventTitle(next)).toBe(eventTitle(body));
        expect(next.split('\n').slice(1)).toEqual(body.split('\n').slice(1));
      }
    }
  });

  it('reads the moment of an edit from the date and the time inputs', () => {
    const base = at(2026, 12, 15, 10, 30).toISOString();
    expect(editedTime(base, true, {})).toEqual({ at: new Date(base), hasTime: true });
    expect(editedTime(base, true, { date: '2026-12-20' })).toEqual({ at: at(2026, 12, 20, 10, 30), hasTime: true });
    expect(editedTime(base, true, { time: '08:05' })).toEqual({ at: at(2026, 12, 15, 8, 5), hasTime: true });
    expect(editedTime(base, true, { time: null })).toEqual({ at: at(2026, 12, 15), hasTime: false });
    expect(editedTime(base, true, { time: '' })).toEqual({ at: at(2026, 12, 15), hasTime: false });
    const allDay = at(2026, 12, 15).toISOString();
    expect(editedTime(allDay, false, { date: '2026-12-16' })).toEqual({ at: at(2026, 12, 16), hasTime: false });
    expect(editedTime(allDay, false, { time: '18:00' })).toEqual({ at: at(2026, 12, 15, 18, 0), hasTime: true });
    expect(editedTime(allDay, false, { date: '2027-01-02', time: '07:15' })).toEqual({ at: at(2027, 1, 2, 7, 15), hasTime: true });
  });

  it('rejects dates and times that do not exist', () => {
    const base = at(2026, 12, 15, 10, 30).toISOString();
    for (const date of ['2026-02-31', '2026-13-01', '15/12/2026', '2026-1-5', '', 'mañana']) expect(editedTime(base, true, { date })).toBeNull();
    for (const time of ['24:00', '9:30', '10:60', '10', 'a las diez']) expect(editedTime(base, true, { time })).toBeNull();
    expect(editedTime('no es una fecha', true, {})).toBeNull();
  });

  it('reports what changed and only touches the text when something did', () => {
    const current = { body: 'Turno dentista 3/12 10hs\nLlevar estudios', eventAt: at(2026, 12, 3, 10, 0).toISOString(), eventHasTime: true };
    const same = editedEvent(current, {});
    expect(same).toMatchObject({ body: current.body, moved: false, renamed: false });
    expect(editedEvent(current, { title: 'Turno dentista' })).toMatchObject({ body: current.body, moved: false, renamed: false });
    expect(editedEvent(current, { date: '2026-12-03', time: '10:00' })).toMatchObject({ body: current.body, moved: false });
    const moved = editedEvent(current, { date: '2026-12-04' });
    expect(moved).toMatchObject({ moved: true, renamed: false, hasTime: true, body: 'Turno dentista 04/12/2026 10:00\nLlevar estudios' });
    const renamed = editedEvent(current, { title: 'Control' });
    expect(renamed).toMatchObject({ moved: false, renamed: true, body: 'Control 03/12/2026 10:00\nLlevar estudios' });
    expect(editedEvent(current, { time: null })).toMatchObject({ moved: true, hasTime: false, body: 'Turno dentista 03/12/2026\nLlevar estudios' });
  });

  it('refuses an empty title or an invalid moment', () => {
    const current = { body: 'Turno 3/12', eventAt: at(2026, 12, 3).toISOString(), eventHasTime: false };
    expect(editedEvent(current, { title: '   ' })).toBeNull();
    expect(editedEvent(current, { date: '2026-02-30' })).toBeNull();
    expect(editedEvent(current, { time: '25:00' })).toBeNull();
  });
});

describe('event colors in the client', () => {
  it('maps a color back to its Google id, leaving the calendar color as the default', () => {
    expect(idOfColor('#039BE5', '#039BE5')).toBeNull();
    expect(idOfColor('#d50000', '#039BE5')).toBe('11');
    expect(idOfColor('#D50000', '#039BE5')).toBe('11');
    expect(idOfColor('#0B8043', '#0b8043')).toBeNull();
    expect(idOfColor('#123456', '#039BE5')).toBeNull();
    expect(new Set(PALETTE.map((c) => c.id)).size).toBe(PALETTE.length);
    for (const c of PALETTE) expect(idOfColor(c.hex, '#000000')).toBe(c.id);
  });

  it('paints and clears the color of a note without touching the others', () => {
    const before = { '1': '#D50000', '2': '#33B679' };
    const painted = paintedNotes(before, 1, '2', '#039BE5');
    expect(painted).toEqual({ '1': '#33B679', '2': '#33B679' });
    expect(before).toEqual({ '1': '#D50000', '2': '#33B679' });
    expect(paintedNotes(before, 2, null, '#039BE5')).toEqual({ '1': '#D50000' });
    expect(paintedNotes(before, 3, '99', '#039BE5')).toEqual({ ...before, '3': '#039BE5' });
  });

  it('previews the edit of an event of Google before the server answers', () => {
    const event: GcalEventDto = { id: 'g1', title: 'Dentista', start: fromLocal(2026, 12, 3, 10, 0).toISOString(), end: fromLocal(2026, 12, 3, 11, 0).toISOString(), allDay: false, place: 'Centro', link: 'https://www.google.com/x', color: '#039BE5' };
    expect(editedMirror(event, {}, '#039BE5')).toEqual(event);
    expect(editedMirror(event, { title: 'Control' }, '#039BE5')).toEqual({ ...event, title: 'Control' });
    expect(editedMirror(event, { color: '3' }, '#039BE5').color).toBe('#8E24AA');
    expect(editedMirror(event, { color: null }, '#0B8043').color).toBe('#0B8043');
    const moved = editedMirror(event, { date: '2026-12-05', time: null }, '#039BE5');
    expect(moved).toMatchObject({ start: fromLocal(2026, 12, 5).toISOString(), end: null, allDay: true, title: 'Dentista', place: 'Centro' });
    expect(editedMirror(event, { time: '18:45' }, '#039BE5').start).toBe(fromLocal(2026, 12, 3, 18, 45).toISOString());
  });
});

describe('pending goals stay in the panel of the day (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  let db: typeof import('@/lib/db');
  let diarios: number;
  let materiales: number;
  let sociales: number;
  let counter = 0;

  const goal = async (folderId: number, body: string) => {
    counter += 1;
    const r = await repo.createNote({ clientId: `v27-g-${counter}`, body, source: 'web', folderId, createdAt: new Date(), unlocked: none });
    return r.note!;
  };
  const ids = async (day: Date) => (await repo.todayPicks(none, day)).picks.map((p) => p.note.id);

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    db = await import('@/lib/db');
    const folders = await repo.listFolders(none);
    diarios = folders.find((f) => f.key === 'objetivos.diarios')!.id;
    materiales = folders.find((f) => f.key === 'objetivos.materiales')!.id;
    sociales = folders.find((f) => f.key === 'objetivos.sociales')!.id;
  });

  beforeEach(async () => {
    await db.query('DELETE FROM goal_picks');
  });

  it('brings the unfinished picks of the last day to the next one, in order', async () => {
    const a = await goal(diarios, 'Arrastre A');
    const b = await goal(diarios, 'Arrastre B');
    const c = await goal(materiales, 'Arrastre C');
    for (const n of [a, b, c]) await repo.pickGoal(n.id, none, nov(2));
    await repo.updateNote(b.id, { done: true, now: nov(2), unlocked: none });
    const next = await repo.todayPicks(none, nov(3));
    expect(next.day).toBe(key(3));
    expect(next.picks.map((p) => p.note.id)).toEqual([a.id, c.id]);
    expect(next.picks.every((p) => p.doneAt === null && !p.note.done)).toBe(true);
    expect(next.picks[1]).toMatchObject({ listKey: 'objetivos.materiales', listName: 'Materiales' });
    expect(await ids(nov(3))).toEqual([a.id, c.id]);
  });

  it('keeps the same pick when asked again and never duplicates it', async () => {
    const a = await goal(diarios, 'Sin duplicar');
    await repo.pickGoal(a.id, none, nov(4));
    const first = await repo.todayPicks(none, nov(5));
    const again = await repo.todayPicks(none, nov(5));
    const home = await repo.homeSummary(none, nov(5));
    expect(first.picks.filter((p) => p.note.id === a.id)).toHaveLength(1);
    expect(again.picks.map((p) => p.note.id)).toEqual(first.picks.map((p) => p.note.id));
    expect(home.today.picks.filter((p) => p.note.id === a.id)).toHaveLength(1);
    const rows = await db.query('SELECT count(*)::int AS n FROM goal_picks WHERE day = $1::date AND note_id = $2', [key(5), a.id]);
    expect(Number(rows[0].n)).toBe(1);
  });

  it('takes the carried picks out of the lists of the home screen', async () => {
    const a = await goal(materiales, 'Fuera de la lista');
    const before = (await repo.homeSummary(none, nov(6))).lists.find((l) => l.key === 'objetivos.materiales')!;
    expect(before.items.some((n) => n.id === a.id)).toBe(true);
    await repo.pickGoal(a.id, none, nov(6));
    const after = (await repo.homeSummary(none, nov(7))).lists.find((l) => l.key === 'objetivos.materiales')!;
    expect(after.items.some((n) => n.id === a.id)).toBe(false);
    expect(after.total).toBe(before.total - 1);
  });

  it('does not bring back what was finished, and shows it as finished in the history', async () => {
    const a = await goal(diarios, 'Historial hecho');
    const b = await goal(diarios, 'Historial pendiente');
    await repo.pickGoal(a.id, none, nov(8));
    await repo.pickGoal(b.id, none, nov(8));
    await repo.updateNote(a.id, { done: true, now: nov(8), unlocked: none });
    const next = await ids(nov(9));
    expect(next).toContain(b.id);
    expect(next).not.toContain(a.id);
    const data = await repo.objetivos(none, nov(9));
    const day = data.history.find((d) => d.day === key(8))!;
    expect(day.items.map((i) => [i.body, i.done])).toEqual([
      ['Historial hecho', true],
      ['Historial pendiente', false],
    ]);
    expect(day).toMatchObject({ done: 1, total: 2, complete: false });
    expect(data.history.some((d) => d.day === key(9))).toBe(false);
  });

  it('does not bring back a pick the person took off the day', async () => {
    const a = await goal(diarios, 'Se saca de hoy');
    await repo.pickGoal(a.id, none, nov(10));
    expect(await ids(nov(11))).toContain(a.id);
    await repo.unpickGoal(a.id, none, nov(11));
    expect(await ids(nov(11))).not.toContain(a.id);
    expect(await ids(nov(12))).not.toContain(a.id);
    expect(await ids(nov(13))).not.toContain(a.id);
    const list = (await repo.homeSummary(none, nov(12))).lists.find((l) => l.key === 'objetivos.diarios')!;
    expect(list.items.some((n) => n.id === a.id)).toBe(true);
  });

  it('chains through the days when nobody opened the app in between', async () => {
    const a = await goal(sociales, 'Cadena larga');
    await repo.pickGoal(a.id, none, nov(14));
    expect(await ids(nov(20))).toContain(a.id);
    expect(await ids(nov(21))).toContain(a.id);
    const rows = await db.query('SELECT day::text AS day FROM goal_picks WHERE note_id = $1 ORDER BY day', [a.id]);
    expect(rows.map((r) => String(r.day))).toEqual([key(14), key(20), key(21)]);
  });

  it('carries first when the first thing done on a new day is picking another goal', async () => {
    const a = await goal(diarios, 'Viene de ayer');
    const b = await goal(diarios, 'Se suma hoy');
    await repo.pickGoal(a.id, none, nov(22));
    const today = await repo.pickGoal(b.id, none, nov(23));
    expect(today.picks.map((p) => p.note.id)).toEqual([a.id, b.id]);
    const unpicked = await repo.unpickGoal(a.id, none, nov(24));
    expect(unpicked.picks.map((p) => p.note.id)).toEqual([b.id]);
  });

  it('counts a goal finished as the first thing of the day as done that day', async () => {
    const a = await goal(diarios, 'Se termina al abrir');
    await repo.pickGoal(a.id, none, nov(25));
    await repo.updateNote(a.id, { done: true, now: nov(26), unlocked: none });
    const today = await repo.todayPicks(none, nov(26));
    expect(today.picks.map((p) => [p.note.id, p.note.done, p.doneAt !== null])).toEqual([[a.id, true, true]]);
    const before = await db.query('SELECT done_at FROM goal_picks WHERE note_id = $1 AND day = $2::date', [a.id, key(25)]);
    expect(before[0].done_at).toBeNull();
    expect(await ids(nov(27))).toEqual([]);
  });

  it('skips goals that are done somewhere else or no longer exist', async () => {
    const done = await goal(diarios, 'Hecho por fuera');
    const gone = await goal(diarios, 'Borrado');
    const stay = await goal(diarios, 'Sigue en pie');
    for (const n of [done, gone, stay]) await repo.pickGoal(n.id, none, nov(27));
    await repo.updateNote(done.id, { done: true, now: oct(1), unlocked: none });
    await repo.deleteNote(gone.id, none);
    const next = await ids(nov(28));
    expect(next).toContain(stay.id);
    expect(next).not.toContain(done.id);
    expect(next).not.toContain(gone.id);
  });

  it('only looks at the latest earlier day with picks, so old data is not brought back', async () => {
    const old = await goal(diarios, 'Dato viejo');
    const newer = await goal(diarios, 'Dato nuevo');
    await db.query(
      `INSERT INTO goal_picks (day, note_id, position, body, list_key, list_name, color) VALUES ('2026-09-01', $1, 0, 'Dato viejo', 'objetivos.diarios', 'Diarios', '#111111')`,
      [old.id],
    );
    await db.query(
      `INSERT INTO goal_picks (day, note_id, position, body, list_key, list_name, color, done_at) VALUES ('2026-09-02', $1, 0, 'Dato nuevo', 'objetivos.diarios', 'Diarios', '#111111', now())`,
      [newer.id],
    );
    const next = await ids(new Date(Date.UTC(2026, 8, 3, 15)));
    expect(next).not.toContain(old.id);
    expect(next).not.toContain(newer.id);
  });
});

describe('every pending goal shows in the home lists (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  let anuales: number;
  let counter = 0;

  const goal = async (body: string) => {
    counter += 1;
    const r = await repo.createNote({ clientId: `v27-h-${counter}`, body, source: 'web', folderId: anuales, createdAt: new Date(), unlocked: none });
    return r.note!;
  };

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    anuales = (await repo.listFolders(none)).find((f) => f.key === 'objetivos.anuales')!.id;
  });

  it('lists all the pending goals and caps only the finished ones', async () => {
    const base = (await repo.homeSummary(none)).lists.find((l) => l.key === 'objetivos.anuales')!;
    const pending: number[] = [];
    for (let i = 0; i < 14; i += 1) pending.push((await goal(`Pendiente ${i}`)).id);
    const finished: number[] = [];
    for (let i = 0; i < 9; i += 1) {
      const n = await goal(`Hecho ${i}`);
      await repo.updateNote(n.id, { done: true, unlocked: none });
      finished.push(n.id);
    }
    const list = (await repo.homeSummary(none)).lists.find((l) => l.key === 'objetivos.anuales')!;
    expect(list.total).toBe(base.total + 23);
    expect(list.done).toBe(base.done + 9);
    expect(list.items.filter((n) => !n.done).slice(0, 14).map((n) => n.id)).toEqual([...pending].reverse());
    expect(list.items.filter((n) => !n.done)).toHaveLength(list.total - list.done);
    expect(list.items.filter((n) => n.done)).toHaveLength(6);
    expect(list.items.filter((n) => n.done).map((n) => n.id)).toEqual([...finished].reverse().slice(0, 6));
    expect(list.items.findIndex((n) => n.done)).toBe(list.total - list.done);
  });
});

describe('recordings of a song (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  let db: typeof import('@/lib/db');
  let musica: number;
  let counter = 0;

  const song = async (title: string, unlocked: ReadonlySet<number> = none, folderId = musica) => {
    counter += 1;
    const r = await repo.createNote({ clientId: `v27-s-${counter}`, body: '', source: 'web', folderId, song: { title, lyrics: '', chords: '' }, unlocked });
    return r.note!.id;
  };
  const add = (id: number, name: string, seed = 1) => repo.saveAudio(id, 'audio/ogg', filled(20 + seed, seed), seed, name, none);
  const names = (note: NoteDto) => note.audios.map((a) => a.name);
  const order = (note: NoteDto) => note.audios.map((a) => a.id);
  const fetchNote = async (id: number) => {
    const rows = await db.query('SELECT audios, updated_at FROM notes WHERE id = $1', [id]);
    const stamp = rows[0].updated_at;
    const audios = typeof rows[0].audios === 'string' ? JSON.parse(rows[0].audios) : rows[0].audios;
    return { audios: (audios as { id: number }[]).map((a) => a.id), updatedAt: stamp instanceof Date ? stamp.getTime() : Date.parse(String(stamp)) };
  };

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    db = await import('@/lib/db');
    musica = (await repo.listFolders(none)).find((f) => f.key === 'musica')!.id;
  });

  it('puts a recording named "Canción" first when it is added', async () => {
    const id = await song('Primera la canción');
    await add(id, 'Voz', 1);
    const second = await add(id, 'Canción', 2);
    expect(names(second)).toEqual(['Canción', 'Voz']);
    expect(order(second)).toEqual([2, 1]);
    const third = await add(id, 'Otra toma', 3);
    expect(names(third)).toEqual(['Canción', 'Voz', 'Otra toma']);
    expect(await repo.getAudio(id, null, none)).toMatchObject({ kind: 'local', audioId: 2 });
    expect(await repo.getAudio(id, 1, none)).toMatchObject({ kind: 'local', audioId: 1 });
    expect((await repo.readBlobRange(id, 'audio:2', 0, 21))?.equals(filled(22, 2))).toBe(true);
  });

  it('accepts the name with other case or accents', async () => {
    const id = await song('Mayúsculas');
    await add(id, 'Voz', 1);
    expect(names(await add(id, ' CANCIÓN ', 2))).toEqual(['CANCIÓN', 'Voz']);
    const other = await song('Sin tilde');
    await add(other, 'Voz', 1);
    expect(names(await add(other, 'cancion', 2))).toEqual(['cancion', 'Voz']);
  });

  it('does not move recordings that only look like the name', async () => {
    const id = await song('Parecidos');
    await add(id, 'Voz', 1);
    expect(names(await add(id, 'Canción final', 2))).toEqual(['Voz', 'Canción final']);
    expect(names(await add(id, 'Mi canción', 3))).toEqual(['Voz', 'Canción final', 'Mi canción']);
    expect(names(await add(id, '', 4))).toEqual(['Voz', 'Canción final', 'Mi canción', '']);
  });

  it('puts the newest "Canción" first when there are two', async () => {
    const id = await song('Dos canciones');
    await add(id, 'Canción', 1);
    const second = await add(id, 'Canción', 2);
    expect(order(second)).toEqual([2, 1]);
  });

  it('moves a recording to the front when it is renamed to "Canción"', async () => {
    const id = await song('Renombrar al frente');
    await add(id, 'Voz', 1);
    await add(id, 'Toma', 2);
    await add(id, 'Otra', 3);
    const renamed = await repo.renameAudio(id, 3, 'canción', none);
    expect(order(renamed)).toEqual([3, 1, 2]);
    expect(names(renamed)).toEqual(['canción', 'Voz', 'Toma']);
    const away = await repo.renameAudio(id, 3, 'Demo', none);
    expect(order(away)).toEqual([3, 1, 2]);
    const plain = await repo.renameAudio(id, 2, 'Coro', none);
    expect(order(plain)).toEqual([3, 1, 2]);
  });

  it('reorders the recordings and keeps the files', async () => {
    const id = await song('Ordenable');
    for (const [name, seed] of [['Uno', 1], ['Dos', 2], ['Tres', 3]] as const) await add(id, name, seed);
    const moved = await repo.reorderAudios(id, [3, 1, 2], none);
    expect(order(moved)).toEqual([3, 1, 2]);
    expect(names(moved)).toEqual(['Tres', 'Uno', 'Dos']);
    expect(await repo.getAudio(id, null, none)).toMatchObject({ kind: 'local', audioId: 3 });
    expect((await repo.readBlobRange(id, 'audio:1', 0, 20))?.equals(filled(21, 1))).toBe(true);
    expect((await repo.readBlobRange(id, 'audio:3', 0, 22))?.equals(filled(23, 3))).toBe(true);
    const back = await repo.reorderAudios(id, [1, 2, 3], none);
    expect(order(back)).toEqual([1, 2, 3]);
  });

  it('keeps recordings missing from the order at the end, and ignores ids that do not exist', async () => {
    const id = await song('Orden parcial');
    for (const [name, seed] of [['Uno', 1], ['Dos', 2], ['Tres', 3], ['Cuatro', 4]] as const) await add(id, name, seed);
    expect(order(await repo.reorderAudios(id, [3], none))).toEqual([3, 1, 2, 4]);
    expect(order(await repo.reorderAudios(id, [4, 99, 2], none))).toEqual([4, 2, 3, 1]);
  });

  it('does not change the version of the song, so cached recordings keep working', async () => {
    const id = await song('Misma versión');
    await add(id, 'Uno', 1);
    await add(id, 'Dos', 2);
    const before = await fetchNote(id);
    await new Promise((resolve) => setTimeout(resolve, 15));
    await repo.reorderAudios(id, [2, 1], none);
    const after = await fetchNote(id);
    expect(after.audios).toEqual([2, 1]);
    expect(after.updatedAt).toBe(before.updatedAt);
  });

  it('rejects orders that make no sense', async () => {
    const id = await song('Órdenes inválidos');
    await add(id, 'Uno', 1);
    await add(id, 'Dos', 2);
    for (const bad of [[], [1, 1], [0], [-1, 2], [1.5], Array.from({ length: 11 }, (_, i) => i + 1)]) {
      await expect(repo.reorderAudios(id, bad, none)).rejects.toMatchObject({ code: 'invalid' });
    }
    expect(order((await repo.reorderAudios(id, [1, 2], none)))).toEqual([1, 2]);
    await expect(repo.reorderAudios(999999, [1], none)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('refuses to reorder the recordings of a locked folder', async () => {
    const secret = await repo.createFolder({ name: 'Privada', parentId: musica, password: 'clave-v27', unlocked: none });
    const open = new Set([secret.id]);
    const id = await song('Escondida', open, secret.id);
    await repo.saveAudio(id, 'audio/ogg', filled(10, 1), 1, 'Uno', open);
    await repo.saveAudio(id, 'audio/ogg', filled(10, 2), 1, 'Dos', open);
    await expect(repo.reorderAudios(id, [2, 1], none)).rejects.toMatchObject({ code: 'locked' });
    expect(order(await repo.reorderAudios(id, [2, 1], open))).toEqual([2, 1]);
  });

  it('reorders songs that already existed when the migration runs, and can run twice', async () => {
    const group = MIGRATIONS.find((m) => m.join('\n').includes('moved boolean'))!;
    const entry = (id: number, name: string) => ({ id, name, seconds: 1, size: 1, mime: 'audio/ogg', fileId: null });
    const buried = await song('Enterrada');
    const first = await song('Ya primera');
    const plain = await song('Sin canción');
    const single = await song('Una sola');
    const set = (id: number, audios: unknown[]) => db.query('UPDATE notes SET audios = $2::jsonb WHERE id = $1', [id, JSON.stringify(audios)]);
    await set(buried, [entry(1, 'Voz'), entry(2, 'Otra'), entry(3, 'CANCIÓN'), entry(4, 'Más')]);
    await set(first, [entry(1, 'Canción'), entry(2, 'Voz')]);
    await set(plain, [entry(1, 'Voz'), entry(2, 'Otra')]);
    await set(single, [entry(1, 'Canción')]);
    for (let i = 0; i < 2; i += 1) for (const statement of group) await db.query(statement);
    expect((await fetchNote(buried)).audios).toEqual([3, 1, 2, 4]);
    expect((await fetchNote(first)).audios).toEqual([1, 2]);
    expect((await fetchNote(plain)).audios).toEqual([1, 2]);
    expect((await fetchNote(single)).audios).toEqual([1]);
  });
});

describe('editing an event in place (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  let db: typeof import('@/lib/db');
  let colors: typeof import('@/lib/eventColors');
  let counter = 0;

  const make = async (body: string) => {
    counter += 1;
    const r = await repo.createNote({ clientId: `v27-e-${counter}`, body, source: 'web', unlocked: none });
    return r.note!;
  };
  const wish = async (id: number) => (await colors.loadWishes()).get(id);

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    db = await import('@/lib/db');
    colors = await import('@/lib/eventColors');
    await repo.listFolders(none);
  });

  it('moves an event to another day and hour, rewriting the first line', async () => {
    const note = await make('Turno dentista 15/12/2030 10:00\nLlevar estudios');
    expect(note.eventAt).toBe(fromLocal(2030, 12, 15, 10, 0).toISOString());
    const saved = await repo.editEvent(note.id, { date: '2030-12-20', time: '18:30', unlocked: none });
    expect(saved.body).toBe('Turno dentista 20/12/2030 18:30\nLlevar estudios');
    expect(saved.eventAt).toBe(fromLocal(2030, 12, 20, 18, 30).toISOString());
    expect(saved.eventHasTime).toBe(true);
    expect(saved.id).toBe(note.id);
    expect(Date.parse(saved.updatedAt)).toBeGreaterThanOrEqual(Date.parse(note.updatedAt));
    const stored = (await repo.listNotes({ q: 'dentista', unlocked: none })).notes.find((n) => n.id === note.id)!;
    expect(stored.body).toBe(saved.body);
    expect(stored.eventAt).toBe(saved.eventAt);
  });

  it('renames an event and keeps its moment', async () => {
    const note = await make('Reunión 15/12/2030 16:00');
    const saved = await repo.editEvent(note.id, { title: '  Reunión   con   Marcos ', unlocked: none });
    expect(saved.body).toBe('Reunión con Marcos 15/12/2030 16:00');
    expect(saved.eventAt).toBe(note.eventAt);
    expect(saved.eventHasTime).toBe(true);
  });

  it('turns it into an all-day event when the time is cleared, and back', async () => {
    const note = await make('Cumple de Ana 15/12/2030 20:00');
    const allDay = await repo.editEvent(note.id, { time: null, unlocked: none });
    expect(allDay.eventHasTime).toBe(false);
    expect(allDay.eventAt).toBe(fromLocal(2030, 12, 15).toISOString());
    expect(allDay.body).toBe('Cumple de Ana 15/12/2030');
    const timed = await repo.editEvent(note.id, { time: '09:15', unlocked: none });
    expect(timed.eventHasTime).toBe(true);
    expect(timed.eventAt).toBe(fromLocal(2030, 12, 15, 9, 15).toISOString());
    expect(timed.body).toBe('Cumple de Ana 15/12/2030 09:15');
  });

  it('can move an event to a day in the past', async () => {
    const note = await make('Vencimiento 15/12/2030');
    const saved = await repo.editEvent(note.id, { date: '2020-01-02', unlocked: none });
    expect(saved.eventAt).toBe(fromLocal(2020, 1, 2).toISOString());
    expect(saved.body).toBe('Vencimiento 02/01/2020');
  });

  it('leaves the note untouched when only the color changes', async () => {
    const note = await make('Ensayo 15/12/2030 19:00');
    const saved = await repo.editEvent(note.id, { color: '11', unlocked: none });
    expect(saved.body).toBe(note.body);
    expect(saved.eventAt).toBe(note.eventAt);
    expect(saved.updatedAt).toBe(note.updatedAt);
    expect(await wish(note.id)).toBe('11');
    await repo.editEvent(note.id, { color: '3', unlocked: none });
    expect(await wish(note.id)).toBe('3');
    await repo.editEvent(note.id, { color: null, unlocked: none });
    expect(await wish(note.id)).toBeNull();
    const rows = await db.query('SELECT count(*)::int AS n FROM event_colors WHERE note_id = $1', [note.id]);
    expect(Number(rows[0].n)).toBe(1);
  });

  it('saves everything together', async () => {
    const note = await make('Clase 15/12/2030 08:00');
    const saved = await repo.editEvent(note.id, { title: 'Clase de guitarra', date: '2030-12-16', time: '21:00', color: '2', unlocked: none });
    expect(saved.body).toBe('Clase de guitarra 16/12/2030 21:00');
    expect(saved.eventAt).toBe(fromLocal(2030, 12, 16, 21, 0).toISOString());
    expect(await wish(note.id)).toBe('2');
  });

  it('rejects what it cannot understand without changing anything', async () => {
    const note = await make('Turno 15/12/2030 10:00');
    for (const bad of [{ date: '2030-02-30' }, { date: 'mañana' }, { time: '25:00' }, { title: '   ' }, { color: 'rojo' }, { color: '99' }]) {
      await expect(repo.editEvent(note.id, { ...bad, unlocked: none })).rejects.toMatchObject({ code: 'invalid' });
    }
    expect((await repo.listNotes({ q: 'Turno 15', unlocked: none })).notes.find((n) => n.id === note.id)?.body).toBe(note.body);
    expect(await wish(note.id)).toBeUndefined();
  });

  it('only edits notes that are events and that exist', async () => {
    const plain = await make('Una nota cualquiera sin fecha');
    await expect(repo.editEvent(plain.id, { title: 'Otra', unlocked: none })).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.editEvent(999999, { title: 'Otra', unlocked: none })).rejects.toMatchObject({ code: 'not_found' });
  });

  it('does not touch events of a locked folder', async () => {
    const reserved = await repo.createFolder({ name: 'Reservada', password: 'clave-v27', unlocked: none });
    const open = new Set([reserved.id]);
    counter += 1;
    const made = await repo.createNote({ clientId: `v27-e-${counter}`, body: 'Estudio 15/12/2030 07:00', source: 'web', folderId: reserved.id, unlocked: open });
    await expect(repo.editEvent(made.note!.id, { title: 'Otro', unlocked: none })).rejects.toMatchObject({ code: 'locked' });
    expect((await repo.editEvent(made.note!.id, { title: 'Otro', unlocked: open })).body).toBe('Otro 15/12/2030 07:00');
  });

  it('forgets the color when the event is gone for good, and keeps it if the event comes back', async () => {
    const note = await make('Fiesta 15/12/2030 22:00');
    await repo.editEvent(note.id, { color: '5', unlocked: none });
    await repo.deleteNote(note.id, none);
    await repo.purgeTrash(true);
    expect(await wish(note.id)).toBe('5');
    await repo.restoreNote(note.id, none);
    expect(await wish(note.id)).toBe('5');
    await repo.deleteNote(note.id, none);
    await repo.purgeTrash(true, Date.now() + 11 * 60 * 1000);
    expect(await wish(note.id)).toBeUndefined();
  });

  it('tidies the colors that are already settled', async () => {
    const note = await make('Cita 15/12/2030 11:00');
    const other = await make('Cita 16/12/2030 11:00');
    await colors.setWish(note.id, null);
    await colors.setWish(other.id, '4');
    await db.query(`INSERT INTO gcal_links (note_id, event_id, sig, start_key, color_id) VALUES ($1, 'ev1', 's', 'k', '4')`, [other.id]);
    await colors.settleWishes();
    expect(await wish(note.id)).toBeUndefined();
    expect(await wish(other.id)).toBeUndefined();
    await colors.setWish(note.id, '7');
    await db.query(`INSERT INTO gcal_links (note_id, event_id, sig, start_key, color_id) VALUES ($1, 'ev2', 's', 'k', '9')`, [note.id]);
    await colors.settleWishes();
    expect(await wish(note.id)).toBe('7');
    await colors.setWish(note.id, null);
    await colors.settleWishes();
    expect(await wish(note.id)).toBeNull();
  });

  it('lists the new table in its migration group', () => {
    const group = MIGRATIONS.find((statements) => statements.join('\n').includes('event_colors'));
    expect(group).toBeDefined();
  });
});
