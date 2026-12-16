import { describe, expect, it } from 'vitest';
import { cacheable, markStale, recall, remember, servedStale } from '@/lib/client/offline';
import { cleanRating, SONG_RATING_MAX } from '@/lib/song';

describe('ratings from 1 to 7', () => {
  it('accepts every whole value up to 7 and nothing above', () => {
    expect(SONG_RATING_MAX).toBe(7);
    expect([1, 2, 3, 4, 5, 6, 7].map(cleanRating)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect([0, 8, 9, -1, 3.5].map(cleanRating)).toEqual([0, 0, 0, 0, 0]);
  });
});

describe('offline read cache', () => {
  it('keeps reads of the app data and skips sessions, search and integrations', () => {
    expect(cacheable('/api/state?folder=3&limit=40')).toBe(true);
    expect(cacheable('/api/albums')).toBe(true);
    expect(cacheable('/api/notes/12/doc')).toBe(true);
    expect(cacheable('/api/state?q=hola')).toBe(false);
    expect(cacheable('/api/notes?folder=2&q=abc&limit=5')).toBe(false);
    expect(cacheable('/api/auth')).toBe(false);
    expect(cacheable('/api/lock')).toBe(false);
    expect(cacheable('/api/ai')).toBe(false);
    expect(cacheable('/api/gcal/test')).toBe(false);
    expect(cacheable('/other')).toBe(false);
  });

  it('does nothing where the Cache API is missing', async () => {
    await remember('/api/albums', { albums: [] });
    expect(await recall('/api/albums')).toBeUndefined();
  });

  it('remembers whether the last read came from the cache', () => {
    markStale(true);
    expect(servedStale()).toBe(true);
    markStale(false);
    expect(servedStale()).toBe(false);
  });
});
