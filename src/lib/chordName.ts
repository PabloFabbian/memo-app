export type FretState = number | null;

export const OPEN_STRINGS = [40, 45, 50, 55, 59, 64] as const;

export const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

interface Shape {
  suffix: string;
  tones: readonly number[];
  skip?: number;
}

const SHAPES: readonly Shape[] = [
  { suffix: '', tones: [0, 4, 7] },
  { suffix: 'm', tones: [0, 3, 7] },
  { suffix: '5', tones: [0, 7] },
  { suffix: '7', tones: [0, 4, 7, 10], skip: 7 },
  { suffix: 'maj7', tones: [0, 4, 7, 11], skip: 7 },
  { suffix: 'm7', tones: [0, 3, 7, 10], skip: 7 },
  { suffix: 'sus4', tones: [0, 5, 7] },
  { suffix: 'sus2', tones: [0, 2, 7] },
  { suffix: 'dim', tones: [0, 3, 6] },
  { suffix: 'dim7', tones: [0, 3, 6, 9] },
  { suffix: 'aug', tones: [0, 4, 8] },
  { suffix: '6', tones: [0, 4, 7, 9], skip: 7 },
  { suffix: 'm6', tones: [0, 3, 7, 9], skip: 7 },
  { suffix: 'add9', tones: [0, 2, 4, 7], skip: 7 },
  { suffix: '9', tones: [0, 2, 4, 7, 10], skip: 7 },
  { suffix: 'm9', tones: [0, 2, 3, 7, 10], skip: 7 },
];

export function soundingNotes(frets: readonly FretState[]): number[] {
  const notes: number[] = [];
  frets.forEach((fret, string) => {
    if (fret === null || string >= OPEN_STRINGS.length) return;
    notes.push(OPEN_STRINGS[string] + fret);
  });
  return notes.sort((a, b) => a - b);
}

function fits(shape: Shape, root: number, present: ReadonlySet<number>): boolean {
  const wanted = new Set(shape.tones.map((t) => (root + t) % 12));
  for (const pc of present) if (!wanted.has(pc)) return false;
  for (const tone of shape.tones) {
    const pc = (root + tone) % 12;
    if (present.has(pc)) continue;
    if (tone === shape.skip) continue;
    return false;
  }
  return true;
}

interface Reading {
  root: number;
  suffix: string;
  cost: number;
}

function readFrom(root: number, present: ReadonlySet<number>): Reading | null {
  const rest = new Set([...present].map((pc) => (pc - root + 12) % 12));
  rest.delete(0);
  const has = (n: number) => rest.has(n);
  const take = (n: number) => rest.delete(n);
  const mods: string[] = [];
  let cost = 0;

  let minor = false;
  let sus = '';
  if (has(4)) {
    take(4);
    if (has(3)) {
      take(3);
      mods.push('#9');
    }
  } else if (has(3)) {
    take(3);
    minor = true;
  } else if (has(5)) {
    take(5);
    sus = 'sus4';
    cost += 1;
  } else if (has(2)) {
    take(2);
    sus = 'sus2';
    cost += 1;
  } else if (has(7)) {
    take(7);
    if (rest.size > 0) return null;
    return { root, suffix: '5', cost: 1 };
  } else {
    return null;
  }

  const major = !minor && !sus;
  let head = '';
  if (minor && has(6) && !has(7)) {
    take(6);
    if (has(9)) {
      take(9);
      head = 'dim7';
    } else if (has(10)) {
      take(10);
      head = 'm7b5';
    } else {
      head = 'dim';
    }
  } else if (major && has(8) && !has(7)) {
    take(8);
    if (has(11)) {
      take(11);
      head = 'maj7#5';
    } else if (has(10)) {
      take(10);
      head = '7#5';
    } else {
      head = 'aug';
    }
  } else {
    if (has(7)) {
      take(7);
      if (has(6)) {
        take(6);
        mods.push('#11');
      }
      if (has(8)) {
        take(8);
        mods.push('b13');
      }
    } else if (has(6)) {
      take(6);
      mods.push('b5');
    } else if (has(8)) {
      take(8);
      mods.push('#5');
    }
    const seventh = has(10) ? 10 : has(11) ? 11 : 0;
    if (seventh) {
      take(seventh);
      let step = '7';
      if (has(9)) step = '13';
      else if (has(5) && !sus) step = '11';
      else if (has(2) && sus !== 'sus2') step = '9';
      if (step === '13') {
        take(9);
        take(2);
        if (!sus) take(5);
      } else if (step === '11') {
        take(5);
        take(2);
      } else if (step === '9') {
        take(2);
      }
      if (seventh === 11) head = minor ? `mmaj${step}` : `maj${step}`;
      else head = `${minor ? 'm' : ''}${step}`;
    } else if (has(9)) {
      take(9);
      let six = '6';
      if (has(2) && sus !== 'sus2') {
        take(2);
        six = '69';
      }
      head = `${minor ? 'm' : ''}${six}`;
    } else {
      head = minor ? 'm' : '';
    }
  }

  if (has(2)) {
    take(2);
    mods.push('add9');
  }
  if (has(5)) {
    take(5);
    mods.push('add11');
  }
  if (has(9)) {
    take(9);
    mods.push('add13');
  }
  if (has(1)) {
    take(1);
    mods.push('b9');
  }
  if (rest.size > 0) return null;
  cost += mods.length;
  if (cost > 2 || (sus && mods.length > 0)) return null;
  return { root, suffix: `${head}${sus}${mods.join('')}`, cost };
}

export const INTERVAL_LABELS: Record<number, string> = {
  0: 'fundamental',
  1: '2ª menor',
  2: '2ª / 9ª',
  3: '3ª menor',
  4: '3ª mayor',
  5: '4ª / 11ª',
  6: '5ª bemol',
  7: '5ª justa',
  8: '5ª aumentada',
  9: '6ª / 13ª',
  10: '7ª menor',
  11: '7ª mayor',
};

export interface ChordNote {
  string: number;
  note: string;
  pc: number;
}

export interface ChordPart {
  note: string;
  label: string;
}

export interface ChordReading {
  name: string | null;
  notes: ChordNote[];
  parts: ChordPart[];
  also: string[];
}

function candidates(frets: readonly FretState[]): { names: { name: string; root: number; cost: number }[]; present: Set<number>; bass: number } | null {
  const notes = soundingNotes(frets);
  if (notes.length < 2) return null;
  const present = new Set(notes.map((n) => n % 12));
  if (present.size < 2) return null;
  const bass = notes[0] % 12;
  const names: { name: string; root: number; cost: number }[] = [];
  const roots = [bass, ...[...present].filter((pc) => pc !== bass)];
  for (const root of roots) {
    for (const shape of SHAPES) {
      if (!fits(shape, root, present)) continue;
      const name = `${NAMES[root]}${shape.suffix}`;
      names.push({ name: root === bass ? name : `${name}/${NAMES[bass]}`, root, cost: 0 });
      break;
    }
  }
  if (names.length === 0) {
    const found = roots
      .map((root) => readFrom(root, present))
      .filter((r): r is Reading => r !== null)
      .sort((a, b) => a.cost + (a.root === bass ? 0 : 0.5) - (b.cost + (b.root === bass ? 0 : 0.5)));
    for (const r of found) names.push({ name: `${NAMES[r.root]}${r.suffix}${r.root === bass ? '' : `/${NAMES[bass]}`}`, root: r.root, cost: r.cost });
  } else {
    for (const root of roots) {
      if (names.some((n) => n.root === root)) continue;
      const r = readFrom(root, present);
      if (r) names.push({ name: `${NAMES[r.root]}${r.suffix}${r.root === bass ? '' : `/${NAMES[bass]}`}`, root: r.root, cost: r.cost });
    }
  }
  return { names, present, bass };
}

export function nameChord(frets: readonly FretState[]): string | null {
  return candidates(frets)?.names[0]?.name ?? null;
}

export function readChord(frets: readonly FretState[]): ChordReading {
  const notes: ChordNote[] = [];
  frets.forEach((fret, string) => {
    if (fret === null || string >= OPEN_STRINGS.length) return;
    const pc = (OPEN_STRINGS[string] + fret) % 12;
    notes.push({ string, note: NAMES[pc], pc });
  });
  const found = candidates(frets);
  if (!found || found.names.length === 0) return { name: null, notes, parts: [], also: [] };
  const [first, ...others] = found.names;
  const seen = new Set<number>();
  const parts: ChordPart[] = [];
  for (const n of [...notes].sort((a, b) => ((a.pc - first.root + 12) % 12) - ((b.pc - first.root + 12) % 12))) {
    if (seen.has(n.pc)) continue;
    seen.add(n.pc);
    parts.push({ note: n.note, label: INTERVAL_LABELS[(n.pc - first.root + 12) % 12] });
  }
  return { name: first.name, notes, parts, also: others.filter((o) => o.cost === 0).slice(0, 2).map((o) => o.name) };
}
