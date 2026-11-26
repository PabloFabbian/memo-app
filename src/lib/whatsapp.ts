import { fromLocal } from './time';

export type DateOrder = 'dmy' | 'mdy';

export interface WaMessage {
  at: Date;
  sender: string;
  text: string;
}

export interface WaParseOptions {
  order?: DateOrder;
  now?: Date;
}

export interface WaParseResult {
  messages: WaMessage[];
  skipped: number;
  senders: string[];
  order: DateOrder;
  detected: DateOrder;
  ambiguous: boolean;
  reordered: boolean;
  mismatched: number;
  orderMatters: boolean;
}

interface RawDate {
  y: number;
  p: number;
  q: number;
  yearFirst: boolean;
}

interface RawTime {
  hh: number;
  mm: number;
}

interface Header {
  date: RawDate;
  time: RawTime;
  rest: string;
}

const INVISIBLE = /[‎‏‪-‮﻿]/g;
const SPACES = /[    ]/g;

const DATE = String.raw`\d{1,4}[/.\-]\d{1,2}[/.\-]\d{1,4}`;
const TIME = String.raw`\d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]\.?\s?m\.?)?`;
const GAP = String.raw`(?:,\s*|\s+)`;

const HEADERS: { re: RegExp; date: number; time: number }[] = [
  { re: new RegExp(String.raw`^\[\s*(${DATE})${GAP}(${TIME})\s*\]\s?(.*)$`, 'i'), date: 1, time: 2 },
  { re: new RegExp(String.raw`^\[\s*(${TIME})${GAP}(${DATE})\s*\]\s?(.*)$`, 'i'), date: 2, time: 1 },
  { re: new RegExp(String.raw`^(${DATE})${GAP}(${TIME})\s+[-–—]\s+(.*)$`, 'i'), date: 1, time: 2 },
];

const MEDIA =
  /^<?(?:(?:multimedia|imagen|video|audio|sticker|gif|documento|contacto|ubicaci[oó]n|archivo)\s+omitid[oa]|(?:media|image|video|audio|sticker|gif|document|contact card|location|file)\s+omitted)>?$/i;
const DELETED =
  /^(?:se elimin[oó] este mensaje|eliminaste este mensaje|this message was deleted|you deleted this message|<se edit[oó] este mensaje\.?>|<this message was edited>)$/i;
const ATTACHED = /\((?:archivo adjunto|file attached)\)$|^<(?:adjunto|attached):[^>]*>$/i;
const EDITED = /\s*<(?:se edit[oó] este mensaje\.?|this message was edited)>\s*$/i;

function readDate(text: string): RawDate | null {
  const m = text.match(/^(\d{1,4})[/.\-](\d{1,2})[/.\-](\d{1,4})$/);
  if (!m) return null;
  const [, a, b, c] = m;
  if (a.length === 4) return c.length <= 2 ? { y: +a, p: +b, q: +c, yearFirst: true } : null;
  if (a.length > 2 || (c.length !== 2 && c.length !== 4)) return null;
  return { y: c.length === 2 ? 2000 + +c : +c, p: +a, q: +b, yearFirst: false };
}

function readTime(text: string): RawTime | null {
  const m = text.match(/^(\d{1,2}):(\d{2})(?::\d{2})?(?:\s?([ap])\.?\s?m\.?)?$/i);
  if (!m) return null;
  let hh = +m[1];
  const mm = +m[2];
  if (m[3]) {
    if (hh > 12) return null;
    const pm = m[3].toLowerCase() === 'p';
    if (pm && hh < 12) hh += 12;
    if (!pm && hh === 12) hh = 0;
  }
  return hh > 23 || mm > 59 ? null : { hh, mm };
}

function readHeader(line: string): Header | null {
  for (const h of HEADERS) {
    const m = line.match(h.re);
    if (!m) continue;
    const date = readDate(m[h.date]);
    const time = readTime(m[h.time]);
    if (date && time) return { date, time, rest: m[3] };
  }
  return null;
}

function resolve(d: RawDate, t: RawTime, order: DateOrder): Date | null {
  const dayFirst = !d.yearFirst && order === 'dmy';
  const day = dayFirst ? d.p : d.q;
  const month = dayFirst ? d.q : d.p;
  if (d.y < 2000 || d.y > 2100 || month < 1 || month > 12 || day < 1) return null;
  if (day > new Date(Date.UTC(d.y, month, 0)).getUTCDate()) return null;
  return fromLocal(d.y, month, day, t.hh, t.mm);
}

function detect(headers: Header[], now: Date): { order: DateOrder; ambiguous: boolean } {
  const plain = headers.filter((h) => !h.date.yearFirst);
  if (plain.length === 0) return { order: 'dmy', ambiguous: false };

  let dmyBad = 0;
  let mdyBad = 0;
  for (const h of plain) {
    if (!resolve(h.date, h.time, 'dmy')) dmyBad += 1;
    if (!resolve(h.date, h.time, 'mdy')) mdyBad += 1;
  }
  if (dmyBad !== mdyBad) return { order: dmyBad < mdyBad ? 'dmy' : 'mdy', ambiguous: false };

  const limit = now.getTime() + 36 * 3600 * 1000;
  const score = (order: DateOrder) => {
    let inversions = 0;
    let future = 0;
    let previous = -Infinity;
    for (const h of headers) {
      const at = resolve(h.date, h.time, order);
      if (!at) continue;
      const t = at.getTime();
      if (t < previous) inversions += 1;
      if (t > limit) future += 1;
      previous = t;
    }
    return { inversions, future };
  };
  const dmy = score('dmy');
  const mdy = score('mdy');
  if (dmy.inversions !== mdy.inversions) return { order: dmy.inversions < mdy.inversions ? 'dmy' : 'mdy', ambiguous: false };
  if (dmy.future !== mdy.future) return { order: dmy.future < mdy.future ? 'dmy' : 'mdy', ambiguous: false };
  return { order: 'dmy', ambiguous: plain.some((h) => h.date.p !== h.date.q) };
}

export function parseWhatsApp(raw: string, options: WaParseOptions = {}): WaParseResult {
  const entries = raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((original) => {
      const line = original.replace(INVISIBLE, '').replace(SPACES, ' ');
      return { header: readHeader(line.trim()), text: line };
    });

  const headers = entries.flatMap((e) => (e.header ? [e.header] : []));
  const guess = detect(headers, options.now ?? new Date());
  const order = options.order ?? guess.order;

  const out: WaMessage[] = [];
  let skipped = 0;
  let mismatched = 0;
  let current: { at: Date; sender: string; text: string; system: boolean } | null = null;

  const flush = () => {
    if (!current) return;
    const text = current.text.trim();
    const noise = current.system || text === '' || MEDIA.test(text) || DELETED.test(text) || ATTACHED.test(text);
    if (noise) skipped += 1;
    else out.push({ at: current.at, sender: current.sender, text: text.replace(EDITED, '').trim() });
    current = null;
  };

  for (const { header, text } of entries) {
    const at = header ? resolve(header.date, header.time, order) : null;
    if (header && at) {
      flush();
      const idx = header.rest.indexOf(': ');
      current =
        idx === -1
          ? { at, sender: '', text: header.rest, system: true }
          : { at, sender: header.rest.slice(0, idx).replace(/^~\s?/, '').trim(), text: header.rest.slice(idx + 2), system: false };
    } else {
      if (header) mismatched += 1;
      if (current) current.text += '\n' + text.replace(/\s+$/, '');
    }
  }
  flush();

  const reordered = out.some((m, i) => i > 0 && m.at.getTime() < out[i - 1].at.getTime());
  if (reordered) out.sort((a, b) => a.at.getTime() - b.at.getTime());

  return {
    messages: out,
    skipped,
    senders: [...new Set(out.map((m) => m.sender))],
    order,
    detected: guess.order,
    ambiguous: guess.ambiguous,
    reordered,
    mismatched,
    orderMatters: headers.some((h) => !h.date.yearFirst),
  };
}

export function chatLabel(name: string): string {
  const base = name
    .replace(/\.txt$/i, '')
    .replace(/\s*\(\d+\)\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
  return !base || base === '_chat' ? 'Chat de WhatsApp' : base.slice(0, 100);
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
