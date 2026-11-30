export type Wrap = '*' | '_' | '~' | '`' | '```';
export type ListKind = 'bullet' | 'number' | 'quote';

export type Shortcut = { type: 'wrap'; mark: Wrap } | { type: 'lines'; kind: ListKind };

export interface Edit {
  value: string;
  start: number;
  end: number;
}

export interface KeyLike {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

const LETTER = /[\p{L}\p{N}]/u;
const PREFIX: Record<ListKind, RegExp> = {
  bullet: /^[ \t]{0,3}[-*•][ \t]+/,
  number: /^[ \t]{0,3}\d{1,3}[.)][ \t]+/,
  quote: /^[ \t]{0,3}>[ \t]?/,
};
const ANY_PREFIX = [PREFIX.bullet, PREFIX.number, PREFIX.quote];

export function shortcutFor(e: KeyLike, mac: boolean): Shortcut | null {
  if (e.altKey || (mac ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey)) return null;
  const letter = /^[a-z]$/i.test(e.key) ? e.key.toLowerCase() : e.code.startsWith('Key') ? e.code.slice(3).toLowerCase() : '';
  if (e.shiftKey) {
    if (letter === 'x') return { type: 'wrap', mark: '~' };
    if (letter === 'm') return { type: 'wrap', mark: '```' };
    if (e.code === 'Digit8') return { type: 'lines', kind: 'bullet' };
    if (e.code === 'Digit7') return { type: 'lines', kind: 'number' };
    if (e.code === 'Digit9') return { type: 'lines', kind: 'quote' };
    return null;
  }
  if (letter === 'b') return { type: 'wrap', mark: '*' };
  if (letter === 'i') return { type: 'wrap', mark: '_' };
  if (letter === 'e') return { type: 'wrap', mark: '`' };
  return null;
}

const ordered = (a: number, b: number): [number, number] => (a <= b ? [a, b] : [b, a]);

function trimRange(value: string, from: number, to: number): [number, number] {
  let s = from;
  let e = to;
  while (s < e && /\s/.test(value[s])) s += 1;
  while (e > s && /\s/.test(value[e - 1])) e -= 1;
  return [s, e];
}

function wordAround(value: string, at: number): [number, number] | null {
  let s = at;
  let e = at;
  while (s > 0 && LETTER.test(value[s - 1])) s -= 1;
  while (e < value.length && LETTER.test(value[e])) e += 1;
  return s === e ? null : [s, e];
}

function pair(value: string, at: number, mark: Wrap): Edit {
  const caret = at + mark.length;
  return { value: value.slice(0, at) + mark + mark + value.slice(at), start: caret, end: caret };
}

function wrapOne(value: string, s: number, e: number, mark: Wrap): Edit {
  const m = mark.length;
  const inner = value.slice(s, e);
  if (inner.length >= 2 * m + 1 && inner.startsWith(mark) && inner.endsWith(mark)) {
    return { value: value.slice(0, s) + inner.slice(m, inner.length - m) + value.slice(e), start: s, end: e - 2 * m };
  }
  if (s >= m && value.slice(s - m, s) === mark && value.slice(e, e + m) === mark) {
    return { value: value.slice(0, s - m) + inner + value.slice(e + m), start: s - m, end: e - m };
  }
  return { value: value.slice(0, s) + mark + inner + mark + value.slice(e), start: s + m, end: e + m };
}

function wrapEach(value: string, s: number, e: number, mark: Wrap): Edit {
  const m = mark.length;
  const segments: [number, number][] = [];
  let at = s;
  for (const line of value.slice(s, e).split('\n')) {
    const [a, b] = trimRange(value, at, at + line.length);
    if (a < b) segments.push([a, b]);
    at += line.length + 1;
  }
  const marked = (text: string) => text.length >= 2 * m + 1 && text.startsWith(mark) && text.endsWith(mark);
  const remove = segments.length > 0 && segments.every(([a, b]) => marked(value.slice(a, b)));
  let out = '';
  let cursor = 0;
  let start = -1;
  let end = 0;
  for (const [a, b] of segments) {
    out += value.slice(cursor, a);
    const text = value.slice(a, b);
    const add = !remove && !marked(text);
    if (start === -1) start = out.length + (add ? m : 0);
    out += remove ? text.slice(m, text.length - m) : add ? mark + text + mark : text;
    end = out.length - (add ? m : 0);
    cursor = b;
  }
  if (start === -1) return { value, start: s, end: e };
  return { value: out + value.slice(cursor), start, end };
}

export function toggleWrap(value: string, from: number, to: number, mark: Wrap): Edit {
  const [a, b] = ordered(from, to);
  let s = a;
  let e = b;
  if (a === b) {
    const word = wordAround(value, a);
    if (!word) return pair(value, a, mark);
    [s, e] = word;
  } else {
    [s, e] = trimRange(value, a, b);
    if (s === e) return pair(value, a, mark);
  }
  if (mark !== '```' && value.slice(s, e).includes('\n')) return wrapEach(value, s, e, mark);
  return wrapOne(value, s, e, mark);
}

function bare(line: string, only?: ListKind): string {
  for (const re of only ? [PREFIX[only]] : ANY_PREFIX) {
    const m = line.match(re);
    if (m) return line.slice(m[0].length);
  }
  return line;
}

export function toggleLines(value: string, from: number, to: number, kind: ListKind): Edit {
  const [a, b] = ordered(from, to);
  const first = a === 0 ? 0 : value.lastIndexOf('\n', a - 1) + 1;
  const stop = b > a && value[b - 1] === '\n' ? b - 1 : b;
  const nl = value.indexOf('\n', stop);
  const last = nl === -1 ? value.length : nl;
  const lines = value.slice(first, last).split('\n');
  const several = lines.length > 1;
  const live = (line: string) => !several || line.trim() !== '';
  const active = lines.filter(live);
  const remove = active.length > 0 && active.every((line) => PREFIX[kind].test(line));
  let n = 0;
  const next = lines.map((line) => {
    if (!live(line)) return line;
    if (remove) return bare(line, kind);
    const text = bare(line);
    n += 1;
    return (kind === 'bullet' ? '- ' : kind === 'number' ? `${n}. ` : '> ') + text;
  });
  const joined = next.join('\n');
  const value2 = value.slice(0, first) + joined + value.slice(last);
  if (a === b) {
    const caret = Math.max(first, a + joined.length - lines.join('\n').length);
    return { value: value2, start: caret, end: caret };
  }
  return { value: value2, start: first, end: first + joined.length };
}
