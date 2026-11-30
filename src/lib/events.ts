import { stripMarks } from './format';
import { normalize } from './text';
import { addDays, fromLocal, startOfDay, toLocal } from './time';

export interface ParsedEvent {
  at: Date;
  hasTime: boolean;
}

const WEEKDAYS: Record<string, number> = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 };
const MONTHS: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8,
  septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
};

const EVENT_WORDS =
  /\b(turno|reunion|cita|cumple|cumpleanos|recital|ensayo|clase|examen|parcial|final|entrega|vence|vencimiento|cena|almuerzo|desayuno|juntada|llevar|partido|show|concierto|vuelo|viaje|entrevista|evento|llamada|llamar|pagar|cobrar|sesion|fiesta|casamiento|visita)\b/;

function readTime(n: string): { hh: number; mm: number } | null {
  let m = n.match(/\b(\d{1,2}):(\d{2})\b/);
  if (m) return valid(+m[1], +m[2]);
  m = n.match(/\b(\d{1,2})\s?(?:hs|hrs|h|horas)\b/);
  if (m) return valid(+m[1], 0);
  m = n.match(/\ba las (\d{1,2})(?::(\d{2}))?\b/);
  if (m) return valid(+m[1], m[2] ? +m[2] : 0);
  m = n.match(/\b(\d{1,2})\s?(am|pm)\b/);
  if (m) {
    let h = +m[1];
    if (m[2] === 'pm' && h < 12) h += 12;
    if (m[2] === 'am' && h === 12) h = 0;
    return valid(h, 0);
  }
  return null;
}

function valid(hh: number, mm: number) {
  return hh < 24 && mm < 60 ? { hh, mm } : null;
}

function validDate(y: number, m: number, d: number): boolean {
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

export function parseEvent(text: string, now: Date): ParsedEvent | null {
  const n = normalize(stripMarks(text));
  const today = toLocal(now);
  const time = readTime(n);
  const hasWord = EVENT_WORDS.test(n);

  let date: { y: number; m: number; d: number } | null = null;
  let explicit = false;
  let explicitYear = false;

  const numeric = n.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  const written = n.match(new RegExp(`\\b(\\d{1,2}) de (${Object.keys(MONTHS).join('|')})(?: de (\\d{4}))?\\b`));
  if (numeric) {
    const d = +numeric[1];
    const m = +numeric[2];
    let y = numeric[3] ? +numeric[3] : today.y;
    if (numeric[3] && numeric[3].length === 2) y += 2000;
    if (validDate(y, m, d)) {
      date = { y, m, d };
      explicit = true;
      explicitYear = Boolean(numeric[3]);
    }
  }
  if (!date && written) {
    const d = +written[1];
    const m = MONTHS[written[2]];
    const y = written[3] ? +written[3] : today.y;
    if (validDate(y, m, d)) {
      date = { y, m, d };
      explicit = true;
      explicitYear = Boolean(written[3]);
    }
  }
  if (!date) {
    let base: Date | null = null;
    const withoutMorning = n.replace(/\b(?:la|de la|esta|en la|por la|a la|toda la|una|cada) manana\b/g, ' ');
    if (/\bpasado manana\b/.test(n)) base = addDays(startOfDay(now), 2);
    else if (/\bmanana\b/.test(withoutMorning)) base = addDays(startOfDay(now), 1);
    else if (/\bhoy\b/.test(n)) base = startOfDay(now);
    if (!base) {
      const wd = n.match(/\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/);
      if (wd) {
        const target = WEEKDAYS[wd[1]];
        let delta = (target - today.dow + 7) % 7;
        if (delta === 0) {
          const later = time ? time.hh * 60 + time.mm > today.hh * 60 + today.mm : false;
          if (!later) delta = 7;
        }
        base = addDays(startOfDay(now), delta);
      }
    }
    if (!base) {
      const inDays = n.match(/\ben (\d{1,3}) dias?\b/);
      if (inDays) base = addDays(startOfDay(now), +inDays[1]);
    }
    if (base) {
      const p = toLocal(base);
      date = { y: p.y, m: p.m, d: p.d };
    }
  }

  if (!date) {
    if (time && hasWord) {
      const later = time.hh * 60 + time.mm > today.hh * 60 + today.mm;
      const base = later ? startOfDay(now) : addDays(startOfDay(now), 1);
      const p = toLocal(base);
      date = { y: p.y, m: p.m, d: p.d };
    } else {
      return null;
    }
  }

  if (!explicit && !time && !hasWord) return null;

  const at = fromLocal(date.y, date.m, date.d, time?.hh ?? 0, time?.mm ?? 0);

  if (explicit && !explicitYear && at.getTime() < startOfDay(now).getTime()) return null;
  if (!explicit && at.getTime() < startOfDay(now).getTime()) return null;

  return { at, hasTime: Boolean(time) };
}
