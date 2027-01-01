import { describe, expect, it } from 'vitest';
import { analyze, numeralOf, sequenceOf, shiftLabel, tonalityLabel, tonalityOf, transposeChord, transposeText, unionDraft } from '@/lib/lab';

const song = (id: number, title: string, chords: string, lyrics = '') => ({ id, title, chords, lyrics });

describe('lab: tonality and numerals', () => {
  it('finds the key of a progression', () => {
    const am = tonalityOf(sequenceOf('Am F C G'));
    expect(am && tonalityLabel(am)).toBe('Am');
    const c = tonalityOf(sequenceOf('C G Am F'));
    expect(c && tonalityLabel(c)).toBe('C');
    const e = tonalityOf(sequenceOf('Em C G D'));
    expect(e && tonalityLabel(e)).toBe('Em');
  });

  it('writes the chords as numerals of the key', () => {
    const seq = sequenceOf('Am F C G');
    const key = tonalityOf(seq);
    expect(key && seq.map((c) => numeralOf(c, key))).toEqual(['i', 'VI', 'III', 'VII']);
  });

  it('ignores what it cannot read and collapses repeats', () => {
    expect(sequenceOf('Am Am D(I) F (x2) C').map((c) => c.text)).toEqual(['Am', 'F', 'C']);
  });
});

describe('lab: analysis', () => {
  const songs = [song(1, 'Uno', 'Am F C G'), song(2, 'Dos', 'Em C G D'), song(3, 'Tres', 'C G Am F'), song(4, 'Cuatro', 'D G A Bm'), song(5, 'Cinco', 'Am')];

  it('groups songs that run the same loop in any key or starting point', () => {
    const report = analyze(songs);
    expect(report.families).toHaveLength(1);
    const [family] = report.families;
    expect(family.length).toBe(4);
    expect(family.songs.map((s) => s.id)).toEqual([1, 2, 3]);
    expect(family.loop).toEqual(['Am', 'F', 'C', 'G']);
    expect(family.songs.map((s) => s.shift)).toEqual([0, 7, 0]);
    expect(report.skipped.map((s) => s.id)).toEqual([5]);
    expect(report.analyzed).toBe(4);
  });

  it('finds songs with the same chords in a different order', () => {
    const report = analyze([song(1, 'A', 'Am Dm E F G'), song(2, 'B', 'Am G F E Dm')]);
    expect(report.families.length + report.sets.length).toBeGreaterThan(0);
    expect(analyze([song(1, 'A', 'Am Dm E F C'), song(2, 'B', 'Dm Am F C E')]).sets[0]?.shared).toBe(100);
  });

  it('matches short songs only when the whole song is the same three chords', () => {
    expect(analyze([song(1, 'A', 'Am F G'), song(2, 'B', 'Em C D')]).families[0]?.length).toBe(3);
    expect(analyze([song(1, 'A', 'Am F C G'), song(2, 'B', 'E A B C#m')]).families).toEqual([]);
    expect(analyze([song(1, 'A', 'Am F C G'), song(2, 'B', 'E A B C#m')]).sets[0]?.b.shift).toBe(4);
  });

  it('says nothing when songs have nothing in common', () => {
    const report = analyze([song(1, 'A', 'Am Dm E F'), song(2, 'B', 'D A B C#m')]);
    expect(report.families).toEqual([]);
    expect(report.sets).toEqual([]);
  });

  it('describes the distance between keys', () => {
    expect(shiftLabel(0)).toBe('mismo tono');
    expect(shiftLabel(2)).toBe('1 tono más arriba');
    expect(shiftLabel(7)).toBe('5 semitonos más abajo');
    expect(shiftLabel(10)).toBe('1 tono más abajo');
  });
});

describe('lab: joining songs', () => {
  it('transposes chords and keeps everything else', () => {
    expect(transposeChord('Am', 2)).toBe('Bm');
    expect(transposeChord('F#m7/C#', -2)).toBe('Em7/B');
    expect(transposeChord('D(I)', 3)).toBe('D(I)');
    expect(transposeText('Am - F (x2)\nC G', 3)).toBe('Cm - Ab (x2)\nEb Bb');
  });

  it('builds a draft with the second song brought to the key of the first', () => {
    const draft = unionDraft([
      { title: 'Uno', chords: 'Am F C G', lyrics: 'letra uno', shift: 0 },
      { title: 'Dos', chords: 'Em C G D', lyrics: 'letra dos', shift: 7 },
    ]);
    expect(draft.title).toBe('Uno + Dos');
    expect(draft.chords).toBe('Am F C G\nAm F C G');
    expect(draft.lyrics).toBe('letra uno\n\nletra dos');
    expect(draft.about).toContain('«Uno» y «Dos»');
  });
});
