import { NAMES } from './chordName';
import { parseChord } from './chordShape';
import { isChord } from './chords';
import { chordRows } from './song';

export type Kind = 'M' | 'm' | 'd' | 'a';

export interface LabChord {
  root: number;
  kind: Kind;
  text: string;
}

export interface LabInput {
  id: number;
  title: string;
  chords: string;
  lyrics: string;
}

export interface LabSongRef {
  id: number;
  title: string;
  key: string;
  shift: number;
}

export interface LabFamily {
  id: string;
  length: number;
  loop: string[];
  numerals: string[];
  songs: LabSongRef[];
}

export interface LabSet {
  id: string;
  a: LabSongRef;
  b: LabSongRef;
  shared: number;
}

export interface LabReport {
  analyzed: number;
  skipped: { id: number; title: string }[];
  families: LabFamily[];
  sets: LabSet[];
}

const MIN_LOOP = 3;
const MIN_SHARED = 4;
const MAX_LOOP = 6;
const CYCLIC_UP_TO = 8;

export function chordOf(token: string): LabChord | null {
  const spec = parseChord(token);
  if (!spec) return null;
  const kind: Kind = spec.tones.has(3) && spec.tones.has(6) ? 'd' : spec.tones.has(3) ? 'm' : spec.tones.has(8) && !spec.tones.has(7) ? 'a' : 'M';
  return { root: spec.root, kind, text: token };
}

export function sequenceOf(text: string): LabChord[] {
  const out: LabChord[] = [];
  for (const token of chordRows(text).flat()) {
    const chord = chordOf(token);
    if (!chord) continue;
    const last = out[out.length - 1];
    if (last && last.root === chord.root && last.kind === chord.kind) continue;
    out.push(chord);
  }
  return out;
}

const MAJOR_SCALE: readonly [number, Kind][] = [
  [0, 'M'],
  [2, 'm'],
  [4, 'm'],
  [5, 'M'],
  [7, 'M'],
  [9, 'm'],
  [11, 'd'],
];
const MINOR_SCALE: readonly [number, Kind][] = [
  [0, 'm'],
  [2, 'd'],
  [3, 'M'],
  [5, 'm'],
  [7, 'm'],
  [7, 'M'],
  [8, 'M'],
  [10, 'M'],
];

export interface Tonality {
  root: number;
  minor: boolean;
}

export function tonalityOf(seq: readonly LabChord[]): Tonality | null {
  if (seq.length === 0) return null;
  let best: Tonality | null = null;
  let top = -1;
  for (let root = 0; root < 12; root++) {
    for (const minor of [false, true]) {
      const scale = minor ? MINOR_SCALE : MAJOR_SCALE;
      let score = 0;
      for (const c of seq) if (scale.some(([deg, kind]) => (root + deg) % 12 === c.root && kind === c.kind)) score += 1;
      const tonic: Kind = minor ? 'm' : 'M';
      const first = seq[0];
      const last = seq[seq.length - 1];
      if (first.root === root && first.kind === tonic) score += 1.2;
      if (last.root === root && last.kind === tonic) score += 1;
      if (score > top) {
        top = score;
        best = { root, minor };
      }
    }
  }
  return best;
}

export const tonalityLabel = (t: Tonality) => `${NAMES[t.root]}${t.minor ? 'm' : ''}`;

const DEGREES_MAJOR = ['I', 'bII', 'II', 'bIII', 'III', 'IV', 'bV', 'V', 'bVI', 'VI', 'bVII', 'VII'];
const DEGREES_MINOR = ['I', 'bII', 'II', 'III', '#III', 'IV', 'bV', 'V', 'VI', '#VI', 'VII', '#VII'];

export function numeralOf(chord: LabChord, tonality: Tonality): string {
  const names = tonality.minor ? DEGREES_MINOR : DEGREES_MAJOR;
  const name = names[(chord.root - tonality.root + 12) % 12];
  const accidental = name.match(/^[b#]/)?.[0] ?? '';
  const roman = name.slice(accidental.length);
  const cased = chord.kind === 'M' || chord.kind === 'a' ? roman : roman.toLowerCase();
  return `${accidental}${cased}${chord.kind === 'd' ? '°' : chord.kind === 'a' ? '+' : ''}`;
}

interface Occurrence {
  song: number;
  start: number;
  length: number;
  root: number;
}

function loopKey(window: readonly LabChord[]): { key: string; rotation: number } {
  let best = '';
  let rotation = 0;
  for (let r = 0; r < window.length; r++) {
    const base = window[r].root;
    const text = window.map((_, i) => {
      const c = window[(r + i) % window.length];
      return `${(c.root - base + 12) % 12}${c.kind}`;
    }).join(',');
    if (best === '' || text < best) {
      best = text;
      rotation = r;
    }
  }
  return { key: best, rotation };
}

export const distinctChords = (chords: readonly LabChord[]) => new Set(chords.map((c) => `${c.root}${c.kind}`)).size;

function windowsOf(seq: readonly LabChord[], n: number): { at: number; items: LabChord[] }[] {
  const out: { at: number; items: LabChord[] }[] = [];
  const cyclic = seq.length <= CYCLIC_UP_TO;
  const last = cyclic ? seq.length - 1 : seq.length - n;
  if (seq.length < n) return out;
  for (let at = 0; at <= last; at++) out.push({ at, items: Array.from({ length: n }, (_, i) => seq[(at + i) % seq.length]) });
  return out;
}

const signed = (semitones: number) => ((semitones + 6) % 12) - 6;

export function shiftLabel(semitones: number): string {
  const s = signed(semitones);
  if (s === 0) return 'mismo tono';
  const n = Math.abs(s);
  const amount = n % 2 === 0 ? `${n / 2} ${n === 2 ? 'tono' : 'tonos'}` : `${n} ${n === 1 ? 'semitono' : 'semitonos'}`;
  return s > 0 ? `${amount} más arriba` : `${amount} más abajo`;
}

export function analyze(inputs: readonly LabInput[]): LabReport {
  const seqs = inputs.map((s) => sequenceOf(s.chords));
  const tonalities = seqs.map((seq) => tonalityOf(seq));
  const skipped: { id: number; title: string }[] = [];
  const usable: number[] = [];
  seqs.forEach((seq, i) => {
    if (distinctChords(seq) >= MIN_LOOP) usable.push(i);
    else skipped.push({ id: inputs[i].id, title: inputs[i].title });
  });

  const index = new Map<string, Map<number, Occurrence>>();
  for (const i of usable) {
    const from = seqs[i].length === MIN_LOOP ? MIN_LOOP : MIN_SHARED;
    for (let n = from; n <= Math.min(MAX_LOOP, seqs[i].length); n++) {
      for (const w of windowsOf(seqs[i], n)) {
        if (distinctChords(w.items) < MIN_LOOP) continue;
        const { key, rotation } = loopKey(w.items);
        const full = `${n}|${key}`;
        let bySong = index.get(full);
        if (!bySong) index.set(full, (bySong = new Map()));
        if (!bySong.has(i)) bySong.set(i, { song: i, start: w.at, length: n, root: w.items[rotation].root });
      }
    }
  }

  const ref = (i: number, shift: number): LabSongRef => {
    const t = tonalities[i];
    return { id: inputs[i].id, title: inputs[i].title, key: t ? tonalityLabel(t) : '', shift };
  };

  const candidates = [...index.entries()].filter(([, songs]) => songs.size >= 2).sort((a, b) => Number(b[0].split('|')[0]) - Number(a[0].split('|')[0]) || b[1].size - a[1].size);
  const covered = new Set<string>();
  const pair = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
  const families: LabFamily[] = [];
  for (const [full, songs] of candidates) {
    const ids = [...songs.keys()].sort((a, b) => a - b);
    const fresh = ids.some((a, x) => ids.slice(x + 1).some((b) => !covered.has(pair(a, b))));
    if (!fresh) continue;
    for (const a of ids) for (const b of ids) if (a < b) covered.add(pair(a, b));
    const first = songs.get(ids[0]) as Occurrence;
    const t = tonalities[ids[0]];
    const natural = windowsOf(seqs[ids[0]], first.length).find((w) => w.at === first.start)?.items ?? [];
    families.push({
      id: full,
      length: first.length,
      loop: natural.map((c) => c.text),
      numerals: t ? natural.map((c) => numeralOf(c, t)) : [],
      songs: ids.map((i) => ref(i, ((songs.get(i) as Occurrence).root - first.root + 12) % 12)),
    });
  }

  const sets: LabSet[] = [];
  for (const a of usable) {
    for (const b of usable) {
      if (a >= b || covered.has(pair(a, b))) continue;
      const A = new Set(seqs[a].map((c) => `${c.root}${c.kind}`));
      let best = 0;
      let bestShift = 0;
      for (let shift = 0; shift < 12; shift++) {
        const B = new Set(seqs[b].map((c) => `${(c.root - shift + 12) % 12}${c.kind}`));
        const inter = [...A].filter((x) => B.has(x)).length;
        const score = inter / (A.size + B.size - inter);
        if (score > best) {
          best = score;
          bestShift = shift;
        }
      }
      if (best >= 0.75) sets.push({ id: pair(a, b), a: ref(a, 0), b: ref(b, bestShift), shared: Math.round(best * 100) });
    }
  }
  sets.sort((x, y) => y.shared - x.shared);

  return { analyzed: usable.length, skipped, families, sets };
}

export function transposeChord(token: string, semitones: number): string {
  if (!isChord(token)) return token;
  const m = token.match(/^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/);
  if (!m) return token;
  const move = (name: string) => {
    const pc = chordOf(name)?.root;
    return pc === undefined ? name : NAMES[(pc + semitones + 1200) % 12];
  };
  return `${move(m[1])}${m[2]}${m[3] ? `/${move(m[3])}` : ''}`;
}

export function transposeText(text: string, semitones: number): string {
  if (semitones % 12 === 0) return text;
  return text.replace(/[^\s,;]+/g, (token) => transposeChord(token, semitones));
}

export interface UnionPart {
  title: string;
  chords: string;
  lyrics: string;
  shift: number;
}

export function unionDraft(parts: readonly UnionPart[]) {
  const base = parts[0]?.shift ?? 0;
  const chords = parts.map((p) => transposeText(p.chords, base - p.shift)).filter(Boolean).join('\n');
  const lyrics = parts.map((p) => p.lyrics).filter(Boolean).join('\n\n');
  const title = parts.map((p) => p.title).join(' + ');
  return { title, chords, lyrics, about: `Unión de ${parts.map((p) => `«${p.title}»`).join(' y ')}, armada en el Lab.` };
}
