import { describe, expect, it } from 'vitest';
import type { GEvent } from '@/lib/gcal/client';
import { durationOf, eventKey, eventTitle, keyToTime, mirrorOf, noteKey, offsetIso, signature, slots, tagOf, toInsert, toTextPatch, toTimePatch } from '@/lib/gcal/map';
import { windowOf } from '@/lib/gcal/mirror';
import { mergeTime, planPush, type Link, type PushNote } from '@/lib/gcal/sync';

const at = (iso: string) => new Date(iso);
const note = (id: number, body: string, iso: string, hasTime = true, updated = '2026-11-20T12:00:00Z'): PushNote => ({ id, body, at: at(iso), hasTime, updatedAt: at(updated), folderId: null });
const linkOf = (n: PushNote, over: Partial<Link> = {}): Link => ({ noteId: n.id, eventId: `ev${n.id}`, sig: signature(n.body), startKey: noteKey(n.at, n.hasTime), ...over });

describe('event title', () => {
  it('drops the date and time words but keeps the subject', () => {
    expect(eventTitle('turno mañana 15:30')).toBe('turno');
    expect(eventTitle('cumple de Mati 3/12 21hs')).toBe('cumple de Mati');
    expect(eventTitle('Sesión con Julieta jueves 18hs')).toBe('Sesión con Julieta');
    expect(eventTitle('Reunión con Juan el viernes a las 10:00')).toBe('Reunión con Juan');
    expect(eventTitle('Dentista para el 15 de diciembre')).toBe('Dentista');
    expect(eventTitle('Pagar expensas en 3 días')).toBe('Pagar expensas');
  });

  it('uses the first non-empty line and ignores links', () => {
    expect(eventTitle('\n\nReunión con Juan viernes 10:00\nTraer notebook')).toBe('Reunión con Juan');
    expect(eventTitle('Entradas https://tickets.example.com/a?b=1 12/12 20hs')).toBe('Entradas');
  });

  it('falls back to the whole line when nothing else is left', () => {
    expect(eventTitle('mañana')).toBe('mañana');
    expect(eventTitle('15:30')).toBe('15:30');
    expect(eventTitle('   ')).toBe('Evento');
  });

  it('caps very long titles', () => {
    expect(eventTitle(`${'a'.repeat(300)} 3/12`).length).toBeLessThanOrEqual(120);
  });
});

describe('signature', () => {
  it('changes with the title or the details and ignores outer whitespace', () => {
    const base = signature('Turno dentista 3/12 10hs');
    expect(signature('  Turno dentista 3/12 10hs \n')).toBe(base);
    expect(signature('Turno dentista 4/12 10hs')).not.toBe(base);
    expect(signature('Turno dentista 3/12 10hs\nLlevar estudios')).not.toBe(base);
    expect(base).toMatch(/^[0-9a-f]{16}$/);
  });
});

describe('time keys', () => {
  it('round-trips timed and all-day events', () => {
    const timed = noteKey(at('2026-12-03T13:00:00Z'), true);
    expect(timed).toBe('T2026-12-03T13:00:00.000Z');
    expect(keyToTime(timed)).toEqual({ at: at('2026-12-03T13:00:00Z'), hasTime: true });
    const allDay = noteKey(at('2026-12-03T03:00:00Z'), false);
    expect(allDay).toBe('D2026-12-03');
    expect(keyToTime(allDay)).toEqual({ at: at('2026-12-03T03:00:00Z'), hasTime: false });
    expect(keyToTime('X')).toBeNull();
    expect(keyToTime('D2026-13')).toBeNull();
    expect(keyToTime('Tbasura')).toBeNull();
  });

  it('reads the start of a Google event in either form', () => {
    expect(eventKey({ id: 'a', start: { dateTime: '2026-12-03T10:00:00-03:00' } })).toBe('T2026-12-03T13:00:00.000Z');
    expect(eventKey({ id: 'a', start: { date: '2026-12-03' } })).toBe('D2026-12-03');
    expect(eventKey({ id: 'a', start: { dateTime: 'nope' } })).toBeNull();
    expect(eventKey({ id: 'a' })).toBeNull();
  });
});

describe('payloads', () => {
  it('sends timed events in Buenos Aires with a one hour default', () => {
    const n = note(7, 'Turno dentista 3/12 10hs', '2026-12-03T13:00:00Z');
    const body = toInsert(n, 'abc123');
    expect(body.summary).toBe('Turno dentista');
    expect(body.description).toBe('Turno dentista 3/12 10hs');
    expect(body.start).toEqual({ dateTime: '2026-12-03T10:00:00-03:00', timeZone: 'America/Argentina/Buenos_Aires' });
    expect(body.end).toEqual({ dateTime: '2026-12-03T11:00:00-03:00', timeZone: 'America/Argentina/Buenos_Aires' });
    expect(body.extendedProperties).toEqual({ private: { mn: '7', mi: 'abc123' } });
  });

  it('sends date-only events as all-day with an exclusive end', () => {
    const body = toInsert(note(8, 'Cumple Mati 5/12', '2026-12-05T03:00:00Z', false), 'abc123');
    expect(body.start).toEqual({ date: '2026-12-05' });
    expect(body.end).toEqual({ date: '2026-12-06' });
  });

  it('omits the description when it would repeat the title', () => {
    const body = toInsert(note(9, 'Dentista', '2026-12-03T13:00:00Z'), 'abc123');
    expect(body.description).toBeUndefined();
    expect(toTextPatch(note(9, 'Dentista', '2026-12-03T13:00:00Z'))).toEqual({ summary: 'Dentista', description: '' });
  });

  it('caps the description Google accepts', () => {
    const body = toInsert(note(10, `Reunión ${'x'.repeat(9000)}`, '2026-12-03T13:00:00Z'), 'abc123');
    expect(body.description?.length).toBe(8000);
  });

  it('clears the unused fields when switching between all-day and timed', () => {
    const timed = slots(at('2026-12-03T13:00:00Z'), true, 3600000, true);
    expect(timed.start).toEqual({ dateTime: '2026-12-03T10:00:00-03:00', timeZone: 'America/Argentina/Buenos_Aires', date: null });
    const allDay = toTimePatch(note(1, 'x', '2026-12-03T03:00:00Z', false), 3600000);
    expect(allDay.start).toEqual({ date: '2026-12-03', dateTime: null, timeZone: null });
    expect(allDay.end).toEqual({ date: '2026-12-04', dateTime: null, timeZone: null });
    expect(offsetIso(at('2026-12-03T02:30:00Z'))).toBe('2026-12-02T23:30:00-03:00');
  });

  it('keeps the duration Google already has', () => {
    const e: GEvent = { id: 'a', start: { dateTime: '2026-12-03T10:00:00-03:00' }, end: { dateTime: '2026-12-03T12:30:00-03:00' } };
    expect(durationOf(e)).toBe(150 * 60000);
    expect(durationOf({ id: 'a', start: { date: '2026-12-03' }, end: { date: '2026-12-04' } })).toBeNull();
    const patch = toTimePatch(note(1, 'x', '2026-12-04T13:00:00Z'), 150 * 60000);
    expect(patch.end?.dateTime).toBe('2026-12-04T12:30:00-03:00');
  });
});

describe('own events', () => {
  const own = (extra: Partial<GEvent> = {}, props: Record<string, string> = { mn: '12', mi: 'abc123' }): GEvent => ({ id: 'e', extendedProperties: { private: props }, ...extra });

  it('recognizes only the events this installation created', () => {
    expect(tagOf(own(), 'abc123')).toBe(12);
    expect(tagOf(own(), 'otra')).toBeNull();
    expect(tagOf(own({}, { mn: '12' }), 'abc123')).toBeNull();
    expect(tagOf(own({}, { mn: 'x', mi: 'abc123' }), 'abc123')).toBeNull();
    expect(tagOf(own({}, { mn: '0', mi: 'abc123' }), 'abc123')).toBeNull();
    expect(tagOf({ id: 'e' }, 'abc123')).toBeNull();
  });

  it('ignores the instances of a recurring event', () => {
    expect(tagOf(own({ recurringEventId: 'master' }), 'abc123')).toBeNull();
  });
});

describe('mirrored events', () => {
  const base = (extra: Partial<GEvent>): GEvent => ({ id: 'g1', summary: 'Almuerzo', start: { dateTime: '2026-12-03T13:00:00-03:00' }, end: { dateTime: '2026-12-03T14:00:00-03:00' }, ...extra });

  it('maps timed and all-day events', () => {
    const timed = mirrorOf(base({ location: 'Café Martínez\nCorrientes 1234', htmlLink: 'https://www.google.com/calendar/event?eid=abc', updated: '2026-11-20T12:00:00.000Z' }));
    expect(timed).toMatchObject({ id: 'g1', title: 'Almuerzo', allDay: false, place: 'Café Martínez', link: 'https://www.google.com/calendar/event?eid=abc' });
    expect(timed?.start).toEqual(at('2026-12-03T16:00:00Z'));
    expect(timed?.end).toEqual(at('2026-12-03T17:00:00Z'));
    const day = mirrorOf({ id: 'g2', summary: 'Feriado', start: { date: '2026-12-08' }, end: { date: '2026-12-09' } });
    expect(day).toMatchObject({ allDay: true });
    expect(day?.start).toEqual(at('2026-12-08T03:00:00Z'));
  });

  it('skips what is not an event the person attends', () => {
    expect(mirrorOf(base({ status: 'cancelled' }))).toBeNull();
    expect(mirrorOf(base({ eventType: 'workingLocation' }))).toBeNull();
    expect(mirrorOf(base({ attendees: [{ self: true, responseStatus: 'declined' }] }))).toBeNull();
    expect(mirrorOf(base({ attendees: [{ self: true, responseStatus: 'accepted' }] }))).not.toBeNull();
    expect(mirrorOf(base({ start: {} }))).toBeNull();
  });

  it('cleans titles, links and ranges', () => {
    expect(mirrorOf(base({ summary: undefined }))?.title).toBe('(Sin título)');
    expect(mirrorOf(base({ summary: '  Con   espacios  ' }))?.title).toBe('Con espacios');
    expect(mirrorOf(base({ htmlLink: 'javascript:alert(1)' }))?.link).toBeNull();
    expect(mirrorOf(base({ end: { dateTime: '2026-12-03T13:00:00-03:00' } }))?.end).toBeNull();
  });
});

describe('push plan', () => {
  const today = at('2026-12-01T03:00:00Z');

  it('creates future events that have no link and ignores past ones', () => {
    const future = note(1, 'Turno 3/12 10hs', '2026-12-03T13:00:00Z');
    const later = note(2, 'Hoy temprano', '2026-12-01T10:00:00Z');
    const past = note(3, 'Pasado', '2026-11-30T13:00:00Z');
    const ops = planPush([past, later, future], [], today);
    expect(ops.map((o) => o.kind)).toEqual(['create', 'create']);
    expect(ops.map((o) => (o.kind === 'create' ? o.note.id : 0))).toEqual([2, 1]);
  });

  it('updates what changed and leaves the rest alone', () => {
    const same = note(1, 'Igual', '2026-12-03T13:00:00Z');
    const text = note(2, 'Texto nuevo', '2026-12-03T13:00:00Z');
    const time = note(3, 'Hora nueva', '2026-12-04T13:00:00Z');
    const both = note(4, 'Ambos nuevos', '2026-12-05T13:00:00Z');
    const links = [linkOf(same), linkOf(text, { sig: 'viejo' }), linkOf(time, { startKey: 'T2026-12-03T13:00:00.000Z' }), linkOf(both, { sig: 'viejo', startKey: 'D2026-12-01' })];
    const ops = planPush([same, text, time, both], links, today);
    expect(ops.map((o) => (o.kind === 'update' ? [o.note.id, o.text, o.time] : null))).toEqual([
      [2, true, false],
      [3, false, true],
      [4, true, true],
    ]);
  });

  it('keeps updating past events that already have a link', () => {
    const past = note(1, 'Pasado editado', '2026-11-20T13:00:00Z');
    expect(planPush([past], [linkOf(past, { sig: 'viejo' })], today).map((o) => o.kind)).toEqual(['update']);
  });

  it('removes the event of a note that is gone', () => {
    const kept = note(1, 'Sigue', '2026-12-03T13:00:00Z');
    const ghost = linkOf(note(2, 'Borrada', '2026-12-03T13:00:00Z'));
    const ops = planPush([kept], [linkOf(kept), ghost], today);
    expect(ops).toEqual([{ kind: 'remove', link: ghost }]);
  });
});

describe('time merge', () => {
  const t = (iso: string) => `T${at(iso).toISOString()}`;
  const link = t('2026-12-03T13:00:00Z');
  const google = t('2026-12-04T13:00:00Z');
  const mine = t('2026-12-05T13:00:00Z');
  const earlier = at('2026-11-20T12:00:00Z');
  const later = at('2026-11-25T12:00:00Z');

  it('does nothing when Google did not move the event', () => {
    expect(mergeTime({ linkKey: link, googleKey: link, noteKey: mine, googleUpdated: later, noteUpdated: earlier })).toEqual({ action: 'none' });
    expect(mergeTime({ linkKey: link, googleKey: null, noteKey: mine, googleUpdated: later, noteUpdated: earlier })).toEqual({ action: 'none' });
  });

  it('follows Google when only Google moved it', () => {
    expect(mergeTime({ linkKey: link, googleKey: google, noteKey: link, googleUpdated: later, noteUpdated: earlier })).toEqual({ action: 'apply', key: google });
  });

  it('just records the link when both already agree', () => {
    expect(mergeTime({ linkKey: link, googleKey: google, noteKey: google, googleUpdated: later, noteUpdated: earlier })).toEqual({ action: 'adopt', key: google });
  });

  it('lets the most recent change win when both moved it', () => {
    expect(mergeTime({ linkKey: link, googleKey: google, noteKey: mine, googleUpdated: later, noteUpdated: earlier })).toEqual({ action: 'apply', key: google });
    expect(mergeTime({ linkKey: link, googleKey: google, noteKey: mine, googleUpdated: earlier, noteUpdated: later })).toEqual({ action: 'push' });
    expect(mergeTime({ linkKey: link, googleKey: google, noteKey: mine, googleUpdated: null, noteUpdated: later })).toEqual({ action: 'push' });
  });
});

describe('sync window', () => {
  it('covers 45 days back and 180 days ahead from the start of the day', () => {
    const { from, to } = windowOf(at('2026-12-01T15:00:00Z'));
    expect(from).toEqual(at('2026-10-17T03:00:00Z'));
    expect(to).toEqual(at('2027-05-31T03:00:00Z'));
  });
});
