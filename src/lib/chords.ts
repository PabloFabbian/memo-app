const CHORD = /^[A-G](?:#|b)?(?:maj|min|dim|aug|m|sus)?(?:\d{1,2})?(?:[#b]\d{1,2}|sus[24]?|add\d{1,2}|maj\d{1,2}|m\d{1,2})*(?:\/[A-G](?:#|b)?)?$/;
const SEPARATORS = new Set(['-', '–', '|', '/']);

export function isChord(token: string): boolean {
  return CHORD.test(token);
}

export interface ChordSplit {
  chords: string[];
  rest: string;
}

export function leadingChords(body: string): ChordSplit | null {
  const lines = body.split('\n');
  const first = lines[0] ?? '';
  const chords: string[] = [];
  let pos = 0;
  const step = /^[ \t]*([^\s,;]+)[,;]?/;
  while (pos < first.length) {
    const m = first.slice(pos).match(step);
    if (!m) break;
    const token = m[1];
    if (isChord(token)) {
      chords.push(token);
    } else if (chords.length > 0 && SEPARATORS.has(token)) {
      // separator between chords
    } else {
      break;
    }
    pos += m[0].length;
  }
  if (chords.length === 0) return null;
  const afterFirst = first.slice(pos).replace(/^[\s,;:.|–-]+/, '');
  const rest = [afterFirst, ...lines.slice(1)].join('\n').trim();
  const onlyChords = chords.length >= 2 && rest.length === 0 && body.length <= 60;
  if (chords.length >= 3 || onlyChords) return { chords, rest };
  return null;
}

export function looksLikeChordNote(body: string): boolean {
  return leadingChords(body) !== null;
}

export interface ChordEdit {
  value: string;
  caret: number;
}

const GLUE = /[\s,;\-–|/]/;
const FIRST = /[a-g]/;

export function shapeChordInput(previous: string, next: string, caret: number): ChordEdit | null {
  if (next.length !== previous.length + 1 || caret < 1 || caret > next.length) return null;
  const at = caret - 1;
  if (next.slice(0, at) + next.slice(caret) !== previous) return null;
  const typed = next[at];
  const before = at > 0 ? next[at - 1] : '';
  const after = next[caret] ?? '';
  const edge = after === '' || after === '\n' || after === '\r';
  if (typed === ' ') {
    if (!before || GLUE.test(before) || !edge) return null;
    return { value: `${next.slice(0, at)} - ${next.slice(caret)}`, caret: caret + 2 };
  }
  if (FIRST.test(typed) && (before === '' || /\s/.test(before))) {
    return { value: `${next.slice(0, at)}${typed.toUpperCase()}${next.slice(caret)}`, caret };
  }
  return null;
}

export function appendChord(line: string, chord: string): string {
  const text = line.trimEnd();
  if (text === '') return chord;
  const last = text[text.length - 1];
  if (GLUE.test(last)) return `${text} ${chord}`;
  return `${text} - ${chord}`;
}
