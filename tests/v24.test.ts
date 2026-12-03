import { describe, expect, it } from 'vitest';
import { chordCells, chordRows, cleanFret, cleanRating, cleanSong, parseSong, repeatOf, songOfNote } from '@/lib/song';

describe('song rating and fret', () => {
  it('keeps only whole ratings from 1 to 5', () => {
    expect([1, 3, 5].map(cleanRating)).toEqual([1, 3, 5]);
    expect(['4', ' 2 '].map(cleanRating)).toEqual([4, 2]);
    expect([0, 6, -1, 2.5, 'x', null, undefined, ''].map(cleanRating)).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('keeps only whole frets from 1 to 24', () => {
    expect([1, 12, 24].map(cleanFret)).toEqual([1, 12, 24]);
    expect(['3', '07'].map(cleanFret)).toEqual([3, 7]);
    expect([0, 25, -2, 1.5, 'x', null, ''].map(cleanFret)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it('adds the fields only when they are set', () => {
    expect(cleanSong({ title: 'A', chords: 'Am', lyrics: '' })).toEqual({ title: 'A', chords: 'Am', lyrics: '' });
    expect(cleanSong({ title: 'A', chords: 'Am', lyrics: '', rating: 4, fret: 3 })).toEqual({ title: 'A', chords: 'Am', lyrics: '', rating: 4, fret: 3 });
    expect(cleanSong({ title: 'A', rating: 9, fret: 99 })).toEqual({ title: 'A', chords: '', lyrics: '' });
  });

  it('survives a round trip through the stored JSON', () => {
    const stored = JSON.stringify(cleanSong({ title: 'A', chords: 'Am', lyrics: 'x', rating: 5, fret: 2 }));
    expect(parseSong(stored)).toEqual({ title: 'A', chords: 'Am', lyrics: 'x', rating: 5, fret: 2 });
    expect(parseSong(JSON.stringify({ title: 'Vieja', chords: '', lyrics: 'letra' }))).toEqual({ title: 'Vieja', chords: '', lyrics: 'letra' });
  });

  it('reads the structured fields of a note before guessing from the body', () => {
    const song = cleanSong({ title: 'A', chords: 'Am', lyrics: 'l', rating: 3 });
    expect(songOfNote({ body: 'otro texto', song }).rating).toBe(3);
    expect(songOfNote({ body: 'Mi canción\nAm F C G\nverso', song: null }).rating).toBeUndefined();
  });
});

describe('repeat markers in chords', () => {
  it('recognises the usual ways of writing them', () => {
    expect(['(x2)', 'x2', 'X3', '(×4)', '2x', '(3x)', 'x10'].map(repeatOf)).toEqual([2, 2, 3, 4, 2, 3, 10]);
  });

  it('ignores what is not a repeat', () => {
    expect(['x1', 'x', 'Am', '(x)', 'x100', '2', 'xx2'].map(repeatOf)).toEqual([null, null, null, null, null, null, null]);
  });

  it('turns markers into badges and keeps chords as chords', () => {
    expect(chordCells('Am F C G (x2)')).toEqual([
      [
        { kind: 'chord', text: 'Am' },
        { kind: 'chord', text: 'F' },
        { kind: 'chord', text: 'C' },
        { kind: 'chord', text: 'G' },
        { kind: 'repeat', times: 2 },
      ],
    ]);
  });

  it('handles spaced markers and one line per part', () => {
    expect(chordCells('Am F (x 3)\nC - G x2')).toEqual([
      [
        { kind: 'chord', text: 'Am' },
        { kind: 'chord', text: 'F' },
        { kind: 'repeat', times: 3 },
      ],
      [
        { kind: 'chord', text: 'C' },
        { kind: 'chord', text: 'G' },
        { kind: 'repeat', times: 2 },
      ],
    ]);
  });

  it('keeps chordRows free of markers', () => {
    expect(chordRows('Am F C G (x2)\n(x3)\nDm')).toEqual([['Am', 'F', 'C', 'G'], ['Dm']]);
  });
});
