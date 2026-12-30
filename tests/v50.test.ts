import { describe, expect, it } from 'vitest';
import { isChord } from '@/lib/chords';
import { nameChord, readChord, type FretState } from '@/lib/chordName';

const x = null;

describe('chord reading for learning', () => {
  it('names a shape that is not one of the basics', () => {
    const frets: FretState[] = [0, 0, 0, 3, 3, 3];
    expect(nameChord(frets)).toBe('Gm69/E');
    const reading = readChord(frets);
    expect(reading.also).toEqual([]);
    expect(reading.notes.map((n) => n.note)).toEqual(['E', 'A', 'D', 'Bb', 'D', 'G']);
  });

  it('keeps the plain names for the plain shapes', () => {
    expect(readChord([x, 0, 2, 2, 1, 0]).name).toBe('Am');
    expect(readChord([x, 3, 2, 0, 1, 0]).also).toEqual([]);
    expect(readChord([0, 0, 0, 0, 0, 0]).name).toBe('Em11');
  });

  it('describes every note by its role in the chord', () => {
    const reading = readChord([x, 0, 2, 2, 1, 0]);
    expect(reading.parts).toEqual([
      { note: 'A', label: 'fundamental' },
      { note: 'C', label: '3ª menor' },
      { note: 'E', label: '5ª justa' },
    ]);
  });

  it('names common extended chords', () => {
    expect(nameChord([x, 3, 2, 3, 2, 3])).toBe('C7b9');
    expect(nameChord([x, 0, 2, 0, 2, 0])).toBe('A7');
    expect(nameChord([x, x, 0, 2, 3, 3])).toBe('Dsus4');
    expect(nameChord([3, x, 0, 0, 0, 1])).toBe('G7');
  });

  it('gives nothing for fewer than two different notes', () => {
    expect(readChord([x, x, x, x, x, x]).name).toBeNull();
    expect(readChord([x, x, x, x, x, 3]).name).toBeNull();
  });

  it('only produces names the chord line understands', () => {
    const samples: FretState[][] = [
      [0, 0, 0, 3, 3, 3],
      [0, 0, 0, 0, 0, 0],
      [x, 3, 2, 3, 1, 3],
      [x, 0, 2, 0, 2, 3],
      [x, 3, 2, 3, 3, 3],
      [0, 2, 0, 1, 3, 0],
    ];
    for (const frets of samples) {
      const reading = readChord(frets);
      expect(reading.name).not.toBeNull();
      for (const name of [reading.name as string, ...reading.also]) expect(isChord(name), name).toBe(true);
    }
  });

  it('accepts the usual chord spellings', () => {
    for (const name of ['Am', 'C#m7', 'Bb', 'Dsus4', 'G7sus4', 'Cmaj9', 'Em7b5', 'Fmaj7#11', 'A/C#', 'Cadd9', 'E7b9']) expect(isChord(name), name).toBe(true);
    for (const name of ['Hm', 'Dim', 'Add9', 'Amen', 'Be', 'C--']) expect(isChord(name), name).toBe(false);
  });
});
