import { fromLocal } from './time';

export interface WaMessage {
  at: Date;
  sender: string;
  text: string;
}

export interface WaParseResult {
  messages: WaMessage[];
  skipped: number;
  senders: string[];
}

const INVISIBLE = /[‎‏‪-‮  ﻿]/g;

const HEADERS: { re: RegExp; order: 'time-date' | 'date-time' }[] = [
  { re: /^\[(\d{1,2}):(\d{2})(?::\d{2})?(?:\s?([ap])\.?\s?m\.?)?,\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})\]\s?(.*)$/i, order: 'time-date' },
  { re: /^\[(\d{1,2})\/(\d{1,2})\/(\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::\d{2})?(?:\s?([ap])\.?\s?m\.?)?\]\s?(.*)$/i, order: 'date-time' },
  { re: /^(\d{1,2})\/(\d{1,2})\/(\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::\d{2})?(?:\s?([ap])\.?\s?m\.?)?\s+-\s+(.*)$/i, order: 'date-time' },
];

const MEDIA = /^(?:<)?(?:multimedia|imagen|video|audio|sticker|gif|documento|contacto|ubicaci[oó]n|archivo)\s+omitid[oa](?:>)?$/i;
const DELETED = /^(?:se elimin[oó] este mensaje|eliminaste este mensaje|<se edit[oó] este mensaje\.?>)$/i;
const ATTACHED = /\(archivo adjunto\)$/i;

interface Header {
  at: Date;
  rest: string;
}

function readHeader(line: string): Header | null {
  for (const { re, order } of HEADERS) {
    const m = line.match(re);
    if (!m) continue;
    let hh: number, mm: number, ap: string | undefined, d: number, mo: number, y: number;
    if (order === 'time-date') {
      hh = +m[1]; mm = +m[2]; ap = m[3]; d = +m[4]; mo = +m[5]; y = +m[6];
    } else {
      d = +m[1]; mo = +m[2]; y = +m[3]; hh = +m[4]; mm = +m[5]; ap = m[6];
    }
    if (y < 100) y += 2000;
    if (ap) {
      const p = ap.toLowerCase() === 'p';
      if (p && hh < 12) hh += 12;
      if (!p && hh === 12) hh = 0;
    }
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || hh > 23 || mm > 59) continue;
    return { at: fromLocal(y, mo, d, hh, mm), rest: m[m.length - 1] };
  }
  return null;
}

export function parseWhatsApp(raw: string): WaParseResult {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const out: WaMessage[] = [];
  let skipped = 0;
  let current: { at: Date; sender: string; text: string; system: boolean } | null = null;

  const flush = () => {
    if (!current) return;
    const text = current.text.trim();
    const isNoise = current.system || text === '' || MEDIA.test(text) || DELETED.test(text) || ATTACHED.test(text);
    if (isNoise) skipped += 1;
    else out.push({ at: current.at, sender: current.sender, text: text.replace(/\s*<se edit[oó] este mensaje\.?>\s*$/i, '').trim() });
    current = null;
  };

  for (const original of lines) {
    const line = original.replace(INVISIBLE, ' ').replace(/^ +/, (s) => (original.startsWith(' ') ? s : ''));
    const header = readHeader(line.trim());
    if (header) {
      flush();
      const idx = header.rest.indexOf(': ');
      if (idx === -1) current = { at: header.at, sender: '', text: header.rest, system: true };
      else current = { at: header.at, sender: header.rest.slice(0, idx).replace(/^~\s?/, '').trim(), text: header.rest.slice(idx + 2), system: false };
    } else if (current) {
      current.text += '\n' + original.replace(INVISIBLE, ' ').replace(/\s+$/, '');
    }
  }
  flush();

  return { messages: out, skipped, senders: [...new Set(out.map((m) => m.sender))] };
}

export function occurrences(messages: WaMessage[]): number[] {
  const seen = new Map<string, number>();
  return messages.map((m) => {
    const key = `${m.at.toISOString()}|${m.text}`;
    const n = (seen.get(key) ?? 0) + 1;
    seen.set(key, n);
    return n;
  });
}
