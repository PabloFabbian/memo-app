import { stripMarks } from './format';
import { stripUrls } from './text';

export const TITLE_MAX = 120;

const MONTHS = 'enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|setiembre|octubre|noviembre|diciembre';
const DAYS = 'lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo';
const LEAD = '(?:\\b(?:para|desde|hasta|del|el)\\s+)?';

const WHEN: RegExp[] = [
  new RegExp(`${LEAD}\\b\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?\\b`, 'giu'),
  new RegExp(`${LEAD}\\b\\d{1,2}\\s+de\\s+(?:${MONTHS})(?:\\s+de\\s+\\d{4})?\\b`, 'giu'),
  /(?:\ba\s+las\s+)?\b\d{1,2}:\d{2}\b(?:\s*(?:hs|hrs|h|horas)\b)?/giu,
  /(?:\ba\s+las\s+)?\b\d{1,2}\s?(?:hs|hrs|h|horas|am|pm)\b/giu,
  /\ba\s+las\s+\d{1,2}\b/giu,
  new RegExp(`(?:\\b(?:para|desde|hasta|este|pr[oó]ximo|el)\\s+)?\\b(?:${DAYS})\\b`, 'giu'),
  /\bpasado\s+ma[ñn]ana\b/giu,
  /(?<!\b(?:la|esta|una|cada)\s)\bma[ñn]ana\b/giu,
  /\bhoy\b/giu,
  /\ben\s+\d{1,3}\s+d[ií]as?\b/giu,
];

const DANGLING = /(?:\s+(?:el|la|los|las|de|del|para|a|al|en|con|por|y|e|o|desde|hasta|este|esta))+$/iu;
const EDGES = /^[\s,.;:·\-–—|]+|[\s,.;:·\-–—|]+$/gu;

export function eventTitle(body: string): string {
  const line = stripUrls(stripMarks(body.split('\n').find((l) => l.trim() !== '') ?? '')).trim();
  let text = line;
  for (const pattern of WHEN) text = text.replace(pattern, ' ');
  text = text.replace(/\s+/g, ' ').replace(EDGES, '').replace(DANGLING, '').replace(EDGES, '').trim();
  const clean = /\p{L}/u.test(text) && text.length >= 2 ? text : line;
  const out = (clean || body.trim()).slice(0, TITLE_MAX).trim();
  return out || 'Evento';
}

export function withoutWhen(line: string): string {
  const text = line
    .split(/(https?:\/\/[^\s<>"]+)/i)
    .map((part, i) => (i % 2 === 1 ? part : WHEN.reduce((acc, pattern) => acc.replace(pattern, ' '), part)))
    .join('');
  return text.replace(/[ \t]+/g, ' ').replace(EDGES, '').trim();
}
