import { isChord } from './chords';
import { OPEN_STRINGS, type FretState } from './chordName';

const LETTERS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export interface ChordSpec {
  root: number;
  bass: number | null;
  tones: ReadonlySet<number>;
  needed: ReadonlySet<number>;
}

export interface ChordShape {
  frets: FretState[];
  base: number;
}

function pitch(letter: string, accidental: string | undefined): number {
  const shift = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
  return (LETTERS[letter] + shift + 12) % 12;
}

export function parseChord(token: string): ChordSpec | null {
  if (!isChord(token)) return null;
  const m = token.match(/^([A-G])([#b]?)([^/]*)(?:\/([A-G])([#b]?))?$/);
  if (!m) return null;
  const root = pitch(m[1], m[2]);
  const bass = m[4] ? pitch(m[4], m[5]) : null;
  let rest = m[3];
  const tones = new Set<number>([0]);
  let quality: 'major' | 'minor' | 'dim' | 'aug' | 'sus' = 'major';
  const lead = rest.match(/^(maj|min|dim|aug|m|sus)?/);
  let word = lead?.[1] ?? '';
  rest = rest.slice(word.length);
  if (word === 'sus' && /^[24]/.test(rest)) {
    rest = `sus${rest}`;
    word = '';
    tones.add(7);
  }
  if (word === 'm' || word === 'min') quality = 'minor';
  else if (word === 'dim') quality = 'dim';
  else if (word === 'aug') quality = 'aug';
  else if (word === 'sus') quality = 'sus';
  let seventh = word === 'maj' ? 11 : 10;
  const num = rest.match(/^\d{1,2}/)?.[0] ?? '';
  rest = rest.slice(num.length);

  if (quality === 'major' && !rest.startsWith('sus')) tones.add(4);
  if (quality === 'minor') tones.add(3);
  if (quality === 'dim') {
    tones.add(3);
    tones.add(6);
    seventh = 9;
  }
  if (quality === 'aug') {
    tones.add(4);
    tones.add(8);
  }
  if (quality === 'sus') tones.add(5);
  if (quality === 'major' || quality === 'minor') tones.add(7);
  if (quality === 'sus') tones.add(7);

  let top = 0;
  if (num === '5') {
    tones.delete(4);
    tones.delete(3);
  } else if (num === '6') tones.add(9);
  else if (num === '69') {
    tones.add(9);
    tones.add(2);
  } else if (num === '7') top = 7;
  else if (num === '9') top = 9;
  else if (num === '11') top = 11;
  else if (num === '13') top = 13;
  else if (num !== '') return null;
  if (top >= 7) tones.add(seventh);
  if (top >= 9) tones.add(2);
  if (top >= 11) tones.add(5);
  if (top >= 13) tones.add(9);

  const extras = /[#b]\d{1,2}|sus[24]?|add\d{1,2}|maj\d{1,2}|m\d{1,2}/g;
  for (const mod of rest.match(extras) ?? []) {
    if (mod === 'b5') {
      tones.delete(7);
      tones.add(6);
    } else if (mod === '#5') {
      tones.delete(7);
      tones.add(8);
    } else if (mod === 'b9') tones.add(1);
    else if (mod === '#9') tones.add(3);
    else if (mod === '#11') tones.add(6);
    else if (mod === 'b13') tones.add(8);
    else if (mod === 'sus' || mod === 'sus4') {
      tones.delete(4);
      tones.delete(3);
      tones.add(5);
    } else if (mod === 'sus2') {
      tones.delete(4);
      tones.delete(3);
      tones.add(2);
    } else if (mod === 'add9') tones.add(2);
    else if (mod === 'add11') tones.add(5);
    else if (mod === 'add13') tones.add(9);
    else if (mod.startsWith('maj')) {
      tones.add(11);
      if (mod === 'maj9') tones.add(2);
      if (mod === 'maj11') tones.add(5);
      if (mod === 'maj13') tones.add(9);
    } else return null;
  }

  const needed = new Set(tones);
  if (tones.size > 3) needed.delete(7);
  if (top >= 13) {
    needed.delete(2);
    needed.delete(5);
  }
  if (top === 11) needed.delete(2);
  if (top === 11 && tones.has(4)) needed.delete(4);
  return { root, bass, tones, needed };
}

const OPEN: Record<string, string> = {
  C: 'x32010',
  D: 'xx0232',
  E: '022100',
  G: '320003',
  A: 'x02220',
  Am: 'x02210',
  Dm: 'xx0231',
  Em: '022000',
  C7: 'x32310',
  D7: 'xx0212',
  E7: '020100',
  G7: '320001',
  A7: 'x02020',
  B7: 'x21202',
  Am7: 'x02010',
  Dm7: 'xx0211',
  Em7: '022030',
  Cmaj7: 'x32000',
  Dmaj7: 'xx0222',
  Fmaj7: 'xx3210',
  Gmaj7: '320002',
  Amaj7: 'x02120',
  Asus2: 'x02200',
  Asus4: 'x02230',
  Dsus2: 'xx0230',
  Dsus4: 'xx0233',
  Esus4: '022200',
  Cadd9: 'x32030',
  F: '133211',
  B: 'x24442',
  Fm: '133111',
  Bm: 'x24432',
  Cm: 'x35543',
  Gm: '355333',
};

function fromText(text: string): ChordShape {
  const frets = [...text].map((c): FretState => (c === 'x' ? null : Number(c)));
  return withBase(frets);
}

function withBase(frets: FretState[]): ChordShape {
  const used = frets.filter((f): f is number => f !== null && f > 0);
  if (used.length === 0) return { frets, base: 1 };
  const min = Math.min(...used);
  const max = Math.max(...used);
  return { frets, base: max <= 5 ? 1 : min };
}

function cost(frets: readonly FretState[], spec: ChordSpec): number | null {
  const first = frets.findIndex((f) => f !== null);
  const last = frets.length - 1 - [...frets].reverse().findIndex((f) => f !== null);
  if (first < 0) return null;
  let muted = 0;
  for (let s = first; s <= last; s++) if (frets[s] === null) return null;
  muted = first + (frets.length - 1 - last);
  const sounding = last - first + 1;
  if (sounding < Math.min(4, spec.tones.size + (spec.tones.size > 3 ? 0 : 1))) return null;

  const present = new Set<number>();
  let bass = -1;
  for (let s = first; s <= last; s++) {
    const pc = (OPEN_STRINGS[s] + (frets[s] as number)) % 12;
    const rel = (pc - spec.root + 12) % 12;
    if (!spec.tones.has(rel)) return null;
    present.add(rel);
    if (bass < 0) bass = pc;
  }
  for (const need of spec.needed) if (!present.has(need)) return null;

  const fretted = frets.map((f) => (f === null ? 0 : f)).filter((f) => f > 0);
  const low = fretted.length > 0 ? Math.min(...fretted) : 0;
  const high = fretted.length > 0 ? Math.max(...fretted) : 0;
  if (high - low > 3) return null;
  const atLow = frets.map((f, s) => (f === low && low > 0 ? s : -1)).filter((s) => s >= 0);
  let fingers = fretted.length;
  if (atLow.length >= 2) {
    const from = atLow[0];
    const to = atLow[atLow.length - 1];
    for (let s = from; s <= to; s++) if (frets[s] === 0) return null;
    fingers = fretted.length - atLow.length + 1;
  }
  if (fingers > 4) return null;

  const wantedBass = spec.bass ?? spec.root;
  const bassPenalty = bass === wantedBass ? 0 : spec.bass !== null ? 12 : 4;
  const fifth = present.has(7) || spec.tones.has(6) || spec.tones.has(8) ? 0 : 1;
  return low * 2 + fingers + muted * 1.5 + bassPenalty + fifth + (high - low) * 0.3 + (atLow.length >= 2 ? 1.5 : 0);
}

const memo = new Map<string, ChordShape | null>();

export function chordShape(token: string): ChordShape | null {
  if (memo.has(token)) return memo.get(token) ?? null;
  const known = OPEN[token];
  if (known) {
    const shape = fromText(known);
    memo.set(token, shape);
    return shape;
  }
  const spec = parseChord(token);
  let best: ChordShape | null = null;
  if (spec) {
    let bestCost = Infinity;
    const strings = OPEN_STRINGS.length;
    for (let low = 1; low <= 12; low++) {
      const choices: (number | null)[] = [null, 0];
      for (let f = low; f < low + 4; f++) choices.push(f);
      const frets: FretState[] = new Array<FretState>(strings).fill(null);
      const walk = (s: number) => {
        if (s === strings) {
          const c = cost(frets, spec);
          if (c !== null && c + (low > 1 ? 0 : 0) < bestCost) {
            bestCost = c;
            best = withBase([...frets]);
          }
          return;
        }
        for (const choice of choices) {
          if (choice === 0 && low > 3) continue;
          frets[s] = choice;
          walk(s + 1);
        }
      };
      walk(0);
      if (best && low >= 3) break;
    }
  }
  memo.set(token, best);
  return best;
}
