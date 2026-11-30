import { describe, expect, it } from 'vitest';
import { classify } from '@/lib/classify';
import { leadingChords } from '@/lib/chords';
import { parseEvent } from '@/lib/events';
import { chatLabel, occurrences, parseWhatsApp } from '@/lib/whatsapp';
import { suggest } from '@/lib/suggest';
import { matchRanges } from '@/lib/text';
import { fromLocal, toLocal } from '@/lib/time';
import { EMPTY_VIEW, HOME_VIEW, itemOnly, parseView, viewUrl, type View } from '@/lib/view';

const now = fromLocal(2026, 11, 24, 10, 0);

describe('evento creado desde el formulario', () => {
  const ref = fromLocal(2026, 11, 22, 12, 0);
  it('toma fecha y hora numéricas aunque el título no tenga palabra de evento', () => {
    const e = parseEvent('Proyecto nuevo 24/12/2026 10:30', ref)!;
    const p = toLocal(e.at);
    expect([p.y, p.m, p.d, p.hh, p.mm]).toEqual([2026, 12, 24, 10, 30]);
    expect(e.hasTime).toBe(true);
  });
  it('sin hora queda como evento de día completo', () => {
    const e = parseEvent('Cumpleaños de Ana 12/12/2026', ref)!;
    expect(e.hasTime).toBe(false);
    expect(toLocal(e.at).d).toBe(12);
  });
});

describe('events', () => {
  it('reads tomorrow with time', () => {
    const e = parseEvent('turno con el dentista mañana 15:30', now)!;
    expect(e.hasTime).toBe(true);
    const p = toLocal(e.at);
    expect([p.y, p.m, p.d, p.hh, p.mm]).toEqual([2026, 11, 25, 15, 30]);
  });
  it('reads numeric date', () => {
    const p = toLocal(parseEvent('cumple de Juan 3/12', now)!.at);
    expect([p.m, p.d]).toEqual([12, 3]);
  });
  it('reads "d de mes"', () => {
    const p = toLocal(parseEvent('recital 5 de diciembre 21hs', now)!.at);
    expect([p.m, p.d, p.hh]).toEqual([12, 5, 21]);
  });
  it('ignores "la mañana" as noun', () => {
    expect(parseEvent('escuchar música por la mañana', now)).toBeNull();
  });
  it('ignores past dates', () => {
    expect(parseEvent('turno 3/11', now)).toBeNull();
  });
  it('plain note has no event', () => {
    expect(parseEvent('comprar pan', now)).toBeNull();
  });
  it('weekday', () => {
    const p = toLocal(parseEvent('reunión el viernes 9:00', now)!.at);
    expect([p.m, p.d, p.hh]).toEqual([11, 27, 9]);
  });
});

describe('chords', () => {
  it('detects leading chords', () => {
    const r = leadingChords('Am G C F no sé qué decir')!;
    expect(r.chords).toEqual(['Am', 'G', 'C', 'F']);
    expect(r.rest).toBe('no sé qué decir');
  });
  it('rejects regular sentence', () => {
    expect(leadingChords('A mí me gusta')).toBeNull();
    expect(leadingChords('Comprar pan')).toBeNull();
  });
  it('accepts short chord-only note', () => {
    expect(leadingChords('Em - G')).not.toBeNull();
  });
});

describe('classify', () => {
  const k = (t: string) => classify(t, now).folderKey;
  it('medical specialty', () => expect(k('Turno traumatólogo rodilla')).toBe('medico.traumatologia'));
  it('endocrino', () => expect(k('Pedir turno endocrinólogo')).toBe('medico.endocrinologia'));
  it('psychologist', () => expect(k('Hablar con la psicóloga sobre el trabajo')).toBe('psicologa.temas'));
  it('psych message', () => expect(k('Julieta: te cuento que esta semana…')).toBe('psicologa.mensajes'));
  it('music chords', () => expect(k('Am G C F\nvolver a empezar')).toBe('musica'));
  it('link', () => expect(k('https://example.com/articulo')).toBe('links'));
  it('quote', () => expect(k('“Lo importante es seguir” - Alguien')).toBe('frases'));
  it('event', () => expect(k('Cena con Mati mañana 21:00')).toBe('eventos'));
  it('task goes to objetivos', () => expect(k('Comprar yerba')).toBe('objetivos.extras'));
  it('daily task', () => expect(k('Hacer ejercicio todos los días')).toBe('objetivos.diarios'));
  it('plain stays unclassified', () => expect(k('Hoy me sentí raro pero bien')).toBeNull());
  it('social task', () => expect(k('Llamar a mamá')).toBe('objetivos.sociales'));
  it('material task', () => expect(k('Comprar una guitarra')).toBe('objetivos.materiales'));
  it('year task', () => expect(k('Terminar la carrera este año')).toBe('objetivos.anuales'));
  it('long term goals go to Extras', () => expect(k('Aprender inglés a largo plazo #obj')).toBe('objetivos.extras'));
  it('goal tags pick the list and are stripped', () => {
    expect(k('correr 5k #diario')).toBe('objetivos.diarios');
    expect(k('ahorrar para el auto #material')).toBe('objetivos.materiales');
    expect(k('ver a los chicos #social')).toBe('objetivos.sociales');
    expect(k('hacer un viaje largo #año')).toBe('objetivos.anuales');
    expect(classify('correr 5k #diario', now).body).toBe('correr 5k');
  });
  it('plain note', () => expect(classify('Una idea suelta sobre el diseño', now).folderSource).toBe('none'));
  it('tag forces folder and is stripped', () => {
    const c = classify('algo importante #psico', now);
    expect(c.folderKey).toBe('psicologa.temas');
    expect(c.folderSource).toBe('tag');
    expect(c.body).toBe('algo importante');
  });
  it('checkbox is a task', () => {
    const c = classify('[ ] llamar al banco', now);
    expect(c.isTask).toBe(true);
    expect(c.body).toBe('llamar al banco');
  });
});

describe('whatsapp', () => {
  const raw = [
    '[14:22, 18/11/2026] Pablo Fabbian: Comprar yerba',
    '[14:25, 18/11/2026] Pablo Fabbian: Línea uno',
    'línea dos',
    '[14:30, 18/11/2026] Pablo Fabbian: <Multimedia omitido>',
    '[14:31, 18/11/2026] Los mensajes y llamadas están cifrados',
    '[15:00, 18/11/2026] Pablo Fabbian: Comprar yerba',
    '[15:00, 18/11/2026] Pablo Fabbian: Comprar yerba',
  ].join('\n');
  it('parses and skips noise', () => {
    const r = parseWhatsApp(raw);
    expect(r.messages.length).toBe(4);
    expect(r.skipped).toBe(2);
    expect(r.messages[1].text).toBe('Línea uno\nlínea dos');
    const p = toLocal(r.messages[0].at);
    expect([p.y, p.m, p.d, p.hh, p.mm]).toEqual([2026, 11, 18, 14, 22]);
  });
  it('occurrence counter separates identical messages', () => {
    const occ = occurrences(parseWhatsApp(raw).messages);
    expect(occ).toEqual([1, 1, 1, 2]);
  });
  it('android format', () => {
    const r = parseWhatsApp('18/11/2026 14:22 - Pablo: hola\n19/11/2026 9:05 - Pablo: chau');
    expect(r.messages.map((m) => m.text)).toEqual(['hola', 'chau']);
  });
  it('bracket date-first with seconds', () => {
    const r = parseWhatsApp('[18/11/2026, 14:22:10] Pablo: hola');
    expect(r.messages.length).toBe(1);
  });
});

describe('whatsapp formats and order', () => {
  const clock = fromLocal(2026, 11, 25, 21, 0);
  const parse = (raw: string, order?: 'dmy' | 'mdy') => parseWhatsApp(raw, { now: clock, order });
  const stamp = (r: ReturnType<typeof parseWhatsApp>, i: number) => {
    const p = toLocal(r.messages[i].at);
    return [p.y, p.m, p.d, p.hh, p.mm];
  };

  it('splits and sorts month-first exports', () => {
    const r = parse(
      ['11/25/26, 9:15 PM - Pablo: Comprar yerba', 'segunda línea', '11/26/26, 8:03 AM - Pablo: Llamar', '3/4/26, 8:03 AM - Pablo: marzo o abril'].join('\n'),
    );
    expect(r.order).toBe('mdy');
    expect(r.ambiguous).toBe(false);
    expect(r.reordered).toBe(true);
    expect(r.messages.map((m) => m.text)).toEqual(['marzo o abril', 'Comprar yerba\nsegunda línea', 'Llamar']);
    expect(stamp(r, 0)).toEqual([2026, 3, 4, 8, 3]);
    expect(stamp(r, 1)).toEqual([2026, 11, 25, 21, 15]);
  });

  it('reads dotted, hyphenated and ISO dates in every header style', () => {
    const lines = [
      '25.11.26, 21:15 - Pablo: hola',
      '25-11-2026 21:15 - Pablo: hola',
      '2026-11-25 21:15 - Pablo: hola',
      '[2026-11-25, 21:15:03] Pablo: hola',
      '[25.11.2026 21:15:03] Pablo: hola',
      '[21:15:03, 25/11/2026] Pablo: hola',
      '25.11.26, 21:15 – Pablo: hola',
    ];
    for (const line of lines) {
      const r = parse(line);
      expect(r.messages.length, line).toBe(1);
      expect(stamp(r, 0), line).toEqual([2026, 11, 25, 21, 15]);
    }
  });

  it('reads 12 hour exports with narrow no-break spaces', () => {
    const us = parse('[11/25/26, 9:15:03 PM] Pablo: hola\n[11/26/26, 12:05:00 AM] Pablo: chau');
    expect(us.order).toBe('mdy');
    expect(stamp(us, 0)).toEqual([2026, 11, 25, 21, 15]);
    expect(stamp(us, 1)).toEqual([2026, 11, 26, 0, 5]);
    const es = parse('25/11/26, 9:15 p. m. - Pablo: hola');
    expect(stamp(es, 0)).toEqual([2026, 11, 25, 21, 15]);
  });

  it('takes day-first when a day is above 12', () => {
    const r = parse('13/11/26 10:00 - Pablo: a\n2/12/26 11:00 - Pablo: b');
    expect(r.order).toBe('dmy');
    expect(r.ambiguous).toBe(false);
    expect(stamp(r, 1)).toEqual([2026, 12, 2, 11, 0]);
  });

  it('uses chronological order to tell the formats apart', () => {
    const r = parse('1/2/26 10:00 - A: uno\n2/1/26 10:00 - A: dos');
    expect(r.order).toBe('mdy');
    expect(r.ambiguous).toBe(false);
    expect(r.reordered).toBe(false);
  });

  it('uses dates in the future to break a tie', () => {
    expect(parse('12/11/26, 8:03 AM - Pablo: x').order).toBe('dmy');
    expect(parse('11/12/26, 8:03 AM - Pablo: x').order).toBe('mdy');
  });

  it('flags small ambiguous files and honours a forced order', () => {
    const raw = '3/4/26, 8:03 AM - Pablo: uno\n5/4/26, 8:03 AM - Pablo: dos';
    const auto = parse(raw);
    expect(auto.ambiguous).toBe(true);
    expect(auto.order).toBe('dmy');
    expect(stamp(auto, 0)).toEqual([2026, 4, 3, 8, 3]);
    const forced = parse(raw, 'mdy');
    expect(forced.order).toBe('mdy');
    expect(forced.detected).toBe('dmy');
    expect(stamp(forced, 0)).toEqual([2026, 3, 4, 8, 3]);
  });

  it('keeps same-minute messages in file order when sorting', () => {
    const r = parse('25/11/26 10:01 - A: tercero\n25/11/26 10:00 - A: primero\n25/11/26 10:00 - A: segundo');
    expect(r.reordered).toBe(true);
    expect(r.messages.map((m) => m.text)).toEqual(['primero', 'segundo', 'tercero']);
  });

  it('skips english media and system lines', () => {
    const r = parse(
      [
        '11/25/26, 9:15 PM - Pablo: <Media omitted>',
        '11/25/26, 9:16 PM - Pablo: image omitted',
        '11/25/26, 9:17 PM - Pablo: This message was deleted',
        '11/25/26, 9:18 PM - Messages and calls are end-to-end encrypted.',
        '11/25/26, 9:19 PM - Pablo: IMG-20261125-WA0001.jpg (file attached)',
        '11/25/26, 9:20 PM - Pablo: hola',
      ].join('\n'),
    );
    expect(r.messages.map((m) => m.text)).toEqual(['hola']);
    expect(r.skipped).toBe(5);
  });

  it('counts header-looking lines that do not fit the forced order', () => {
    const r = parse('11/25/26, 9:15 PM - Pablo: a\n11/26/26, 9:15 PM - Pablo: b', 'dmy');
    expect(r.mismatched).toBe(2);
    expect(r.messages.length).toBe(0);
  });

  it('knows when the date order does not matter', () => {
    expect(parse('2026-11-25 21:15 - Pablo: hola').orderMatters).toBe(false);
    expect(parse('25/11/26 21:15 - Pablo: hola').orderMatters).toBe(true);
  });

  it('names a chat after its file', () => {
    expect(chatLabel('WhatsApp Chat with Mati (1).txt')).toBe('WhatsApp Chat with Mati');
    expect(chatLabel('Chat de WhatsApp con  Ana.txt')).toBe('Chat de WhatsApp con Ana');
    expect(chatLabel('_chat.txt')).toBe('Chat de WhatsApp');
    expect(chatLabel('')).toBe('Chat de WhatsApp');
  });
});

describe('home time labels', () => {
  const now = fromLocal(2026, 11, 23, 12, 0);
  it('formats dates relative to today', async () => {
    const t = await import('@/lib/time');
    expect(t.longDate(now)).toBe('Lunes 23 de noviembre');
    expect(t.eventWhen(fromLocal(2026, 11, 24, 10, 0), true, now)).toBe('Mañana · mar 24 · 10:00');
    expect(t.eventWhen(fromLocal(2026, 11, 23, 18, 0), true, now)).toBe('Hoy · lun 23 · 18:00');
    expect(t.eventWhen(fromLocal(2026, 12, 3, 15, 30), true, now)).toBe('jue 3/12 · 15:30');
    expect(t.sessionLabel(fromLocal(2026, 11, 27, 9, 0), true)).toBe('Vie 27 · 9:00');
    expect(t.untilLabel(fromLocal(2026, 11, 27, 9, 0), now)).toBe('Faltan 4 días');
    expect(t.untilLabel(fromLocal(2026, 11, 24, 9, 0), now)).toBe('Es mañana');
  });
});

describe('search highlight', () => {
  it('ignores accents and case', () => {
    const text = 'Canción de la Mañana';
    expect(matchRanges(text, 'cancion mana').map(([a, b]) => text.slice(a, b))).toEqual(['Canción', 'Maña']);
  });

  it('merges overlapping matches and ignores empty queries', () => {
    expect(matchRanges('abcabc', 'abc ab')).toEqual([[0, 6]]);
    expect(matchRanges('hola', '   ')).toEqual([]);
  });
});

describe('view urls', () => {
  const read = (v: View) => {
    const sp = new URLSearchParams(viewUrl(v).slice(2));
    return parseView((key) => sp.get(key) ?? undefined);
  };

  it('round-trips every kind of view', () => {
    const views: View[] = [
      HOME_VIEW,
      EMPTY_VIEW,
      { ...EMPTY_VIEW, folderId: 7 },
      { ...EMPTY_VIEW, folderId: 7, filter: 'tasks' },
      { ...EMPTY_VIEW, unfiled: true },
      { ...EMPTY_VIEW, q: 'hola mundo' },
      { ...EMPTY_VIEW, folderId: 7, item: 42 },
    ];
    for (const v of views) expect(read(v)).toEqual(v);
  });

  it('keeps an open item only inside a folder and without a search', () => {
    expect(viewUrl({ ...EMPTY_VIEW, folderId: 7, item: 42 })).toBe('/?f=7&n=42');
    expect(viewUrl({ ...EMPTY_VIEW, item: 42 })).toBe('/?v=buscar');
    expect(viewUrl({ ...EMPTY_VIEW, folderId: 7, item: 42, q: 'x' })).toBe('/?f=7&q=x');
    const get = (raw: Record<string, string>) => parseView((key) => raw[key]);
    expect(get({ f: '7', n: '42' }).item).toBe(42);
    expect(get({ f: '7', n: '-3' }).item).toBeNull();
    expect(get({ f: '7', n: 'abc' }).item).toBeNull();
    expect(get({ n: '42', v: 'buscar' }).item).toBeNull();
    expect(get({ f: '7', n: '42', q: 'x' }).item).toBeNull();
  });

  it('tells apart a change of data from a change of the open item', () => {
    const base: View = { ...EMPTY_VIEW, folderId: 7 };
    expect(itemOnly(base, { ...base, item: 5 })).toBe(true);
    expect(itemOnly({ ...base, item: 5 }, base)).toBe(true);
    expect(itemOnly(base, { ...base })).toBe(false);
    expect(itemOnly(base, { ...base, folderId: 8, item: 5 })).toBe(false);
    expect(itemOnly(base, { ...base, q: 'a', item: 5 })).toBe(false);
  });

  it('uses the home page only without parameters', () => {
    expect(viewUrl(HOME_VIEW)).toBe('/');
    expect(viewUrl(EMPTY_VIEW)).toBe('/?v=buscar');
  });

  it('sends the old all-notes address to the home page', () => {
    const get = (raw: Record<string, string>) => parseView((key) => raw[key]);
    expect(get({ v: 'todo' })).toEqual(HOME_VIEW);
    expect(get({ v: 'buscar' })).toEqual(EMPTY_VIEW);
  });
});

describe('suggest', () => {
  it('proposes a folder with a bounded confidence', () => {
    const a = suggest('me duele la rodilla y no tengo los estudios');
    expect(a?.folderKey).toBe('medico');
    expect(a!.confidence).toBeGreaterThanOrEqual(50);
    expect(a!.confidence).toBeLessThanOrEqual(92);
    expect(suggest('me falta frenar, no me falta tiempo')?.folderKey).toBe('frases');
    expect(suggest('hoy tuve ansiedad antes de la sesión')?.folderKey).toBe('psicologa.temas');
  });

  it('stays silent without signals and ranks more hits higher', () => {
    expect(suggest('algo suelto')).toBeNull();
    expect(suggest('dolor y más dolor, turno y receta')!.confidence).toBeGreaterThan(suggest('dolor')!.confidence);
  });
});
