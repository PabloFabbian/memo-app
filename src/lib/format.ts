import { cleanUrl } from './text';

export type Inline =
  | { t: 'text'; v: string }
  | { t: 'url'; v: string }
  | { t: 'code'; v: string }
  | { t: 'b' | 'i' | 's'; c: Inline[] };

export type Block =
  | { t: 'line'; c: Inline[] }
  | { t: 'bullet'; p: string; c: Inline[] }
  | { t: 'number'; p: string; n: string; c: Inline[] }
  | { t: 'quote'; p: string; c: Inline[] }
  | { t: 'pre'; v: string };

interface Atom {
  start: number;
  end: number;
  node: Inline;
}

interface Scan {
  line: string;
  starts: Map<number, Atom>;
  covered: boolean[];
}

const MARKS: Record<string, 'b' | 'i' | 's'> = { '*': 'b', _: 'i', '~': 's' };
const SPAN_LIMIT = 2000;
const URL_AT = /https?:\/\/[^\s<>"]+/iy;
const FENCE = /```([\s\S]*?)```/g;
const BULLET = /^([ \t]{0,3}[-*•][ \t]+)(?=\S)/;
const NUMBER = /^([ \t]{0,3}(\d{1,3})[.)][ \t]+)(?=\S)/;
const QUOTE = /^([ \t]{0,3}>[ \t]?)/;
const WORD = /[\p{L}\p{N}]/u;

const isWord = (ch: string | undefined): boolean => ch !== undefined && WORD.test(ch);
const isSpace = (ch: string | undefined): boolean => ch === undefined || /\s/.test(ch);

function codeAt(line: string, i: number): Atom | null {
  if (isWord(line[i - 1])) return null;
  if (line.startsWith('```', i)) {
    const j = line.indexOf('```', i + 3);
    if (j === -1 || line.slice(i + 3, j).trim() === '') return null;
    return { start: i, end: j + 3, node: { t: 'code', v: line.slice(i + 3, j) } };
  }
  const next = line[i + 1];
  if (isSpace(next) || next === '`') return null;
  const stop = Math.min(line.length, i + SPAN_LIMIT);
  for (let j = i + 2; j < stop; j += 1) {
    if (line[j] === '\n') return null;
    if (line[j] !== '`' || isSpace(line[j - 1]) || isWord(line[j + 1]) || line[j + 1] === '`') continue;
    return { start: i, end: j + 1, node: { t: 'code', v: line.slice(i + 1, j) } };
  }
  return null;
}

function atomsOf(line: string): Atom[] {
  const out: Atom[] = [];
  let i = 0;
  while (i < line.length) {
    const ch = line[i];
    if (ch === '`') {
      const atom = codeAt(line, i);
      if (atom) {
        out.push(atom);
        i = atom.end;
        continue;
      }
      while (line[i] === '`') i += 1;
      continue;
    }
    if (ch === 'h' || ch === 'H') {
      URL_AT.lastIndex = i;
      const m = URL_AT.exec(line);
      if (m) {
        const url = cleanUrl(m[0]);
        if (url.length > url.indexOf('//') + 2) {
          out.push({ start: i, end: i + url.length, node: { t: 'url', v: url } });
          i += url.length;
          continue;
        }
      }
    }
    i += 1;
  }
  return out;
}

function canOpen(s: Scan, i: number, to: number): boolean {
  const ch = s.line[i];
  const next = s.line[i + 1];
  return !isWord(s.line[i - 1]) && i + 1 < to && !isSpace(next) && next !== ch;
}

function closer(s: Scan, i: number, to: number): number {
  const ch = s.line[i];
  const stop = Math.min(to, i + SPAN_LIMIT);
  for (let j = i + 2; j < stop; j += 1) {
    if (s.line[j] === '\n') return -1;
    if (s.line[j] !== ch || s.covered[j] || isSpace(s.line[j - 1]) || isWord(s.line[j + 1])) continue;
    return j;
  }
  return -1;
}

function scan(s: Scan, from: number, to: number): Inline[] {
  const out: Inline[] = [];
  let buf = '';
  const flush = () => {
    if (buf) out.push({ t: 'text', v: buf });
    buf = '';
  };
  let i = from;
  while (i < to) {
    const atom = s.starts.get(i);
    if (atom) {
      flush();
      out.push(atom.node);
      i = atom.end;
      continue;
    }
    const ch = s.line[i];
    const kind = MARKS[ch];
    if (kind && canOpen(s, i, to)) {
      const j = closer(s, i, to);
      if (j !== -1) {
        flush();
        out.push({ t: kind, c: scan(s, i + 1, j) });
        i = j + 1;
        continue;
      }
    }
    buf += ch;
    i += 1;
  }
  flush();
  return out;
}

export function parseInline(line: string): Inline[] {
  if (!/[*_~`]|https?:\/\//i.test(line)) return line === '' ? [] : [{ t: 'text', v: line }];
  const atoms = atomsOf(line);
  const covered: boolean[] = [];
  const starts = new Map<number, Atom>();
  for (const a of atoms) {
    starts.set(a.start, a);
    for (let k = a.start; k < a.end; k += 1) covered[k] = true;
  }
  return scan({ line, starts, covered }, 0, line.length);
}

function lineBlock(line: string): Block {
  const bullet = line.match(BULLET);
  if (bullet) return { t: 'bullet', p: bullet[1], c: parseInline(line.slice(bullet[1].length)) };
  const number = line.match(NUMBER);
  if (number) return { t: 'number', p: number[1], n: number[2], c: parseInline(line.slice(number[1].length)) };
  const quote = line.match(QUOTE);
  if (quote) return { t: 'quote', p: quote[1], c: parseInline(line.slice(quote[1].length)) };
  return { t: 'line', c: parseInline(line) };
}

function blocksOf(input: string): Block[] {
  const src = input.replace(/\r\n?/g, '\n');
  const parts: { pre: boolean; v: string }[] = [];
  let last = 0;
  if (src.includes('```')) {
    for (const m of src.matchAll(FENCE)) {
      if (!m[1].includes('\n')) continue;
      const code = m[1].replace(/^[^\S\n]*\n/, '').replace(/\n[^\S\n]*$/, '');
      if (code.trim() === '') continue;
      parts.push({ pre: false, v: src.slice(last, m.index) }, { pre: true, v: code });
      last = m.index + m[0].length;
    }
  }
  parts.push({ pre: false, v: src.slice(last) });
  const blocks: Block[] = [];
  parts.forEach((part, k) => {
    if (part.pre) {
      blocks.push({ t: 'pre', v: part.v });
      return;
    }
    const lines = part.v.split('\n');
    if (k > 0 && lines[0] === '') lines.shift();
    if (k < parts.length - 1 && lines[lines.length - 1] === '') lines.pop();
    for (const line of lines) blocks.push(lineBlock(line));
  });
  return blocks;
}

export function parseBlocks(input: string): Block[] {
  const blocks = blocksOf(input);
  while (blocks.length > 0) {
    const tail = blocks[blocks.length - 1];
    if (tail.t === 'line' && tail.c.length === 0) blocks.pop();
    else break;
  }
  return blocks;
}

function plainInline(nodes: Inline[]): string {
  let out = '';
  for (const n of nodes) out += 'c' in n ? plainInline(n.c) : n.v;
  return out;
}

export function stripMarks(input: string): string {
  if (!/[*_~`]/.test(input)) return input;
  return blocksOf(input)
    .map((b) => (b.t === 'pre' ? b.v : (b.t === 'line' ? '' : b.p) + plainInline(b.c)))
    .join('\n');
}

export function plainLine(input: string): string {
  return plainInline(parseInline(input));
}
