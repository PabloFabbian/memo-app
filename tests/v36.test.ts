import { describe, expect, it } from 'vitest';
import { shapeChordInput } from '@/lib/chords';

const type = (before: string, at: number, char: string) => shapeChordInput(before, before.slice(0, at) + char + before.slice(at), at + 1);

describe('chord typing', () => {
  it('adds the separator when the first space follows a chord', () => {
    expect(type('Am', 2, ' ')).toEqual({ value: 'Am - ', caret: 5 });
    expect(type('Am - F', 6, ' ')).toEqual({ value: 'Am - F - ', caret: 9 });
    expect(type('Am7/G', 5, ' ')).toEqual({ value: 'Am7/G - ', caret: 8 });
    expect(type('Am - F(x2)', 10, ' ')).toEqual({ value: 'Am - F(x2) - ', caret: 13 });
  });

  it('works at the end of a line in the middle of the text', () => {
    expect(type('Am\nC', 2, ' ')).toEqual({ value: 'Am - \nC', caret: 5 });
    expect(type('Am F', 2, ' ')).toBeNull();
    expect(type('Am F', 4, ' ')).toEqual({ value: 'Am F - ', caret: 7 });
  });

  it('leaves spaces alone anywhere else', () => {
    expect(type('', 0, ' ')).toBeNull();
    expect(type('Am - ', 5, ' ')).toBeNull();
    expect(type('Am -', 4, ' ')).toBeNull();
    expect(type('Am,', 3, ' ')).toBeNull();
    expect(type('Am\n', 3, ' ')).toBeNull();
    expect(type('Am', 1, ' ')).toBeNull();
  });

  it('capitalizes only the first letter of a chord', () => {
    expect(type('', 0, 'a')).toEqual({ value: 'A', caret: 1 });
    expect(type('Am - ', 5, 'f')).toEqual({ value: 'Am - F', caret: 6 });
    expect(type('Am\n', 3, 'g')).toEqual({ value: 'Am\nG', caret: 4 });
    expect(type('A', 1, 'm')).toBeNull();
    expect(type('A', 1, 'b')).toBeNull();
    expect(type('Am - ', 5, 'h')).toBeNull();
    expect(type('Am - ', 5, 'F')).toBeNull();
  });

  it('ignores pastes and deletions', () => {
    expect(shapeChordInput('Am', 'Am F', 4)).toBeNull();
    expect(shapeChordInput('Am F', 'Am', 2)).toBeNull();
    expect(shapeChordInput('Am', 'Gm', 1)).toBeNull();
  });
});
