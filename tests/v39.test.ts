import { describe, expect, it } from 'vitest';
import { isChord } from '@/lib/chords';
import { nameChord, type FretState } from '@/lib/chordName';

const x = null;
const name = (...frets: FretState[]) => nameChord(frets);

describe('chord naming', () => {
  it('names the open-position basics', () => {
    expect(name(x, 0, 2, 2, 1, 0)).toBe('Am');
    expect(name(x, 3, 2, 0, 1, 0)).toBe('C');
    expect(name(3, 2, 0, 0, 0, 3)).toBe('G');
    expect(name(x, x, 0, 2, 3, 2)).toBe('D');
    expect(name(x, x, 0, 2, 3, 1)).toBe('Dm');
    expect(name(0, 2, 2, 1, 0, 0)).toBe('E');
    expect(name(0, 2, 2, 0, 0, 0)).toBe('Em');
    expect(name(1, 3, 3, 2, 1, 1)).toBe('F');
  });

  it('names sevenths, suspensions and extensions', () => {
    expect(name(x, 0, 2, 0, 2, 0)).toBe('A7');
    expect(name(0, 2, 0, 1, 0, 0)).toBe('E7');
    expect(name(x, x, 0, 2, 2, 2)).toBe('Dmaj7');
    expect(name(x, x, 0, 2, 1, 2)).toBe('D7');
    expect(name(x, 0, 2, 2, 3, 0)).toBe('Asus4');
    expect(name(x, 0, 2, 2, 0, 0)).toBe('Asus2');
    expect(name(x, 0, 2, 0, 1, 0)).toBe('Am7');
    expect(name(x, 3, 2, 3, 1, 0)).toBe('C7');
    expect(name(x, 3, 2, 0, 3, 0)).toBe('Cadd9');
    expect(name(x, 0, 2, 4, 2, 0)).toBe('Aadd9');
  });

  it('shows the bass when it is not the root', () => {
    expect(name(3, 3, 2, 0, 1, 0)).toBe('C/G');
    expect(name(0, 3, 2, 0, 1, 0)).toBe('C/E');
  });

  it('follows barre shapes up the neck', () => {
    expect(name(5, 7, 7, 5, 5, 5)).toBe('Am');
    expect(name(x, 1, 3, 3, 3, 1)).toBe('Bb');
    expect(name(x, 2, 4, 4, 4, 2)).toBe('B');
  });

  it('refuses what it cannot name', () => {
    expect(name(x, x, x, x, x, x)).toBeNull();
    expect(name(x, x, x, x, x, 3)).toBeNull();
    expect(name(0, 0, 0, 0, 0, 0)).toBeNull();
    expect(name(0, 1, 2, 3, 4, 5)).toBeNull();
  });

  it('only produces names the chord line understands', () => {
    const samples: FretState[][] = [
      [x, 0, 2, 2, 1, 0],
      [x, 0, 2, 0, 1, 0],
      [x, 0, 2, 2, 3, 0],
      [3, 3, 2, 0, 1, 0],
      [x, 3, 2, 0, 3, 0],
      [x, 1, 3, 3, 3, 1],
    ];
    for (const frets of samples) {
      const result = nameChord(frets);
      expect(result).not.toBeNull();
      expect(isChord(result as string)).toBe(true);
    }
  });
});

describe('appending a drawn chord', () => {
  it('joins with the same separator the line uses', async () => {
    const { appendChord } = await import('@/lib/chords');
    expect(appendChord('', 'Am')).toBe('Am');
    expect(appendChord('  ', 'Am')).toBe('Am');
    expect(appendChord('F', 'Am')).toBe('F - Am');
    expect(appendChord('F - ', 'Am')).toBe('F - Am');
    expect(appendChord('F C\n', 'Am')).toBe('F C - Am');
  });
});

import { GET as manifestRoute } from '@/app/manifest.webmanifest/route';

describe('manifest colors follow the theme', () => {
  const read = async (query: string) => (await (await manifestRoute(new Request(`http://localhost/manifest.webmanifest${query}`))).json()) as { theme_color: string; background_color: string };

  it('uses the asked theme background for the system bars', async () => {
    const dark = await read('?t=ciruela');
    expect(dark.theme_color).toBe('#1A1221');
    expect(dark.background_color).toBe('#1A1221');
  });

  it('falls back to the default theme for unknown values', async () => {
    expect((await read('?t=nada')).theme_color).toBe('#FFFFFF');
    expect((await read('')).theme_color).toBe('#FFFFFF');
  });
});
