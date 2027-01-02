import { describe, expect, it } from 'vitest';
import { GET } from '@/app/api/version/route';

describe('api/version', () => {
  it('devuelve la versión compilada sin cachear', async () => {
    const res = GET();
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(await res.json()).toEqual({ build: process.env.NEXT_PUBLIC_BUILD ?? '' });
  });
});
