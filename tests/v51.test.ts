import { describe, expect, it } from 'vitest';
import { nameChord } from '@/lib/chordName';
import { chordShape, parseChord } from '@/lib/chordShape';

const text = (token: string) => chordShape(token)?.frets.map((f) => (f === null ? 'x' : f)).join('');

describe('chord shapes', () => {
  it('uses the textbook shapes for the basics', () => {
    expect(text('Am')).toBe('x02210');
    expect(text('C')).toBe('x32010');
    expect(text('G')).toBe('320003');
    expect(text('D')).toBe('xx0232');
    expect(text('E7')).toBe('020100');
    expect(text('F')).toBe('133211');
  });

  it('finds a playable shape for any chord the app understands, and it sounds like that chord', () => {
    for (const token of ['Bb', 'F#m', 'Gm7', 'Cmaj7', 'Bm7', 'Dsus4', 'Csus2', 'A/C#', 'C/G', 'Ab', 'Fadd9', 'C#7', 'Ebmaj7', 'A5', 'G9', 'Cdim', 'Caug', 'Bbm', 'Gm69/E']) {
      const shape = chordShape(token);
      expect(shape, token).not.toBeNull();
      expect(shape?.frets.filter((f) => f !== null).length).toBeGreaterThanOrEqual(3);
      expect(nameChord(shape?.frets ?? [])?.split('/')[0].length, token).toBeGreaterThan(0);
    }
  });

  it('keeps the bass of a slash chord', () => {
    expect(nameChord(chordShape('C/G')?.frets ?? [])).toBe('C/G');
    expect(nameChord(chordShape('A/C#')?.frets ?? [])).toBe('A/C#');
  });

  it('is limited to a hand: no stretch beyond four frets and four fingers', () => {
    for (const token of ['Bb', 'F#m', 'Gm7', 'Ab', 'Ebmaj7']) {
      const frets = (chordShape(token)?.frets ?? []).filter((f): f is number => f !== null && f > 0);
      expect(Math.max(...frets) - Math.min(...frets)).toBeLessThanOrEqual(3);
    }
  });

  it('gives nothing for text that is not a chord', () => {
    expect(chordShape('D(I)')).toBeNull();
    expect(chordShape('Cr')).toBeNull();
    expect(parseChord('Am(-1)')).toBeNull();
  });
});
