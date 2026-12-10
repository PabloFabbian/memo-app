import { describe, expect, it } from 'vitest';
import { isSongOrder, SONG_ORDER_DEFAULT, SONG_ORDERS, sortSongs, type SongSortKey } from '@/lib/song';

const song = (position: number, title: string, rating = 0, fret = 0): SongSortKey => ({ title, rating, fret, position });
const titles = (list: SongSortKey[]) => list.map((s) => s.title);

const LIST = [song(0, 'Zamba de prueba', 3, 5), song(1, 'árbol', 5, 0), song(2, 'Arena', 0, 2), song(3, 'Tema 10', 5, 12), song(4, 'Tema 2', 1, 0), song(5, 'Aire', 3, 5)];

describe('song order', () => {
  it('lists the orders with the newest first as the default', () => {
    expect(SONG_ORDER_DEFAULT).toBe('recientes');
    expect(SONG_ORDERS[0]).toBe(SONG_ORDER_DEFAULT);
    expect(new Set(SONG_ORDERS).size).toBe(SONG_ORDERS.length);
  });

  it('only accepts known orders', () => {
    expect(SONG_ORDERS.every(isSongOrder)).toBe(true);
    expect(['', 'x', 'RECIENTES', 'titulo ', null, undefined, 3, {}].map(isSongOrder)).toEqual([false, false, false, false, false, false, false, false]);
  });

  it('keeps the server order for the newest and reverses it for the oldest', () => {
    expect(titles(sortSongs(LIST, 'recientes'))).toEqual(titles(LIST));
    expect(titles(sortSongs(LIST, 'antiguas'))).toEqual([...titles(LIST)].reverse());
  });

  it('sorts by title ignoring case and accents, with numbers in order', () => {
    expect(titles(sortSongs(LIST, 'titulo'))).toEqual(['Aire', 'árbol', 'Arena', 'Tema 2', 'Tema 10', 'Zamba de prueba']);
    expect(titles(sortSongs(LIST, 'titulo-desc'))).toEqual(['Zamba de prueba', 'Tema 10', 'Tema 2', 'Arena', 'árbol', 'Aire']);
  });

  it('breaks title ties by the newest first in both directions', () => {
    const same = [song(0, 'Igual', 1), song(1, 'Igual', 2), song(2, 'IGUAL', 3)];
    expect(sortSongs(same, 'titulo').map((s) => s.position)).toEqual([0, 1, 2]);
    expect(sortSongs(same, 'titulo-desc').map((s) => s.position)).toEqual([0, 1, 2]);
  });

  it('puts the best rated first and the worst rated first, always leaving unrated songs last', () => {
    expect(titles(sortSongs(LIST, 'mejores'))).toEqual(['árbol', 'Tema 10', 'Zamba de prueba', 'Aire', 'Tema 2', 'Arena']);
    expect(titles(sortSongs(LIST, 'peores'))).toEqual(['Tema 2', 'Zamba de prueba', 'Aire', 'árbol', 'Tema 10', 'Arena']);
  });

  it('sorts by fret in both directions, always leaving songs without fret last', () => {
    expect(titles(sortSongs(LIST, 'traste'))).toEqual(['Arena', 'Zamba de prueba', 'Aire', 'Tema 10', 'árbol', 'Tema 2']);
    expect(titles(sortSongs(LIST, 'traste-desc'))).toEqual(['Tema 10', 'Zamba de prueba', 'Aire', 'Arena', 'árbol', 'Tema 2']);
  });

  it('keeps the newest first among songs with the same rating or fret', () => {
    const tied = [song(2, 'C', 4, 3), song(0, 'A', 4, 3), song(1, 'B', 4, 3)];
    expect(titles(sortSongs(tied, 'mejores'))).toEqual(['A', 'B', 'C']);
    expect(titles(sortSongs(tied, 'peores'))).toEqual(['A', 'B', 'C']);
    expect(titles(sortSongs(tied, 'traste'))).toEqual(['A', 'B', 'C']);
    expect(titles(sortSongs(tied, 'traste-desc'))).toEqual(['A', 'B', 'C']);
  });

  it('never loses, repeats or mutates songs', () => {
    const before = titles(LIST);
    for (const order of SONG_ORDERS) {
      const sorted = sortSongs(LIST, order);
      expect(sorted).not.toBe(LIST);
      expect([...titles(sorted)].sort()).toEqual([...before].sort());
    }
    expect(titles(LIST)).toEqual(before);
    expect(sortSongs([], 'mejores')).toEqual([]);
  });

  it('keeps extra fields of each song', () => {
    const rich = LIST.map((s) => ({ ...s, note: { id: s.position } }));
    expect(sortSongs(rich, 'mejores')[0].note).toEqual({ id: 1 });
  });
});
