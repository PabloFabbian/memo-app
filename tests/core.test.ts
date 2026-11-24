import { describe, expect, it } from 'vitest';
import { classify } from '@/lib/classify';
import { leadingChords } from '@/lib/chords';
import { parseEvent } from '@/lib/events';
import { occurrences, parseWhatsApp } from '@/lib/whatsapp';
import { fromLocal, toLocal } from '@/lib/time';

const now = fromLocal(2026, 11, 24, 10, 0);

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
