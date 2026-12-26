export type FretState = number | null;

export const OPEN_STRINGS = [40, 45, 50, 55, 59, 64] as const;

const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'] as const;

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

export function nameChord(frets: readonly FretState[]): string | null {
  const notes = soundingNotes(frets);
  if (notes.length < 2) return null;
  const present = new Set(notes.map((n) => n % 12));
  if (present.size < 2) return null;
  const bass = notes[0] % 12;
  const roots = [bass, ...[...present].filter((pc) => pc !== bass)];
  for (const root of roots) {
    for (const shape of SHAPES) {
      if (!fits(shape, root, present)) continue;
      const name = `${NAMES[root]}${shape.suffix}`;
      return root === bass ? name : `${name}/${NAMES[bass]}`;
    }
  }
  return null;
}
