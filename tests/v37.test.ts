import { describe, expect, it } from 'vitest';
import { audioFileName, fetchWhole, needsConversion } from '@/lib/client/shareAudio';

describe('shared audio file names', () => {
  it('uses the right extension for the type', () => {
    expect(audioFileName('Aún', 'audio/mpeg')).toBe('Aún.mp3');
    expect(audioFileName('Aún', 'audio/mp4')).toBe('Aún.m4a');
    expect(audioFileName('Aún', 'audio/x-wav')).toBe('Aún.wav');
    expect(audioFileName('Aún', 'audio/webm;codecs=opus')).toBe('Aún.webm');
    expect(audioFileName('Aún', 'audio/x-custom')).toBe('Aún.custom');
    expect(audioFileName('Aún', '')).toBe('Aún.audio');
  });

  it('cleans characters that break file names', () => {
    expect(audioFileName('Mi: "canción" / demo?', 'audio/mpeg')).toBe('Mi canción demo.mp3');
    expect(audioFileName('   ', 'audio/mpeg')).toBe('Canción.mp3');
  });
});

describe('fetching a whole audio', () => {
  const bytes = new Uint8Array(250).map((_, i) => i % 251);
  const serve = (chunk: number): typeof fetch =>
    (async (_url: unknown, init?: RequestInit) => {
      const range = new Headers(init?.headers).get('range');
      const start = range ? Number(/bytes=(\d+)-/.exec(range)?.[1]) : 0;
      const end = Math.min(bytes.length - 1, start + chunk - 1);
      const partial = range !== null || end < bytes.length - 1;
      const headers: Record<string, string> = { 'content-type': 'audio/mp4' };
      if (partial) headers['content-range'] = `bytes ${start}-${end}/${bytes.length}`;
      return new Response(bytes.slice(start, end + 1), { status: partial ? 206 : 200, headers });
    }) as typeof fetch;

  it('joins every chunk when the server answers partially', async () => {
    const blob = await fetchWhole('/a', serve(100));
    expect(blob.size).toBe(250);
    expect(blob.type).toBe('audio/mp4');
    expect(new Uint8Array(await blob.arrayBuffer())).toEqual(bytes);
  });

  it('takes a complete answer as is', async () => {
    expect((await fetchWhole('/a', serve(1000))).size).toBe(250);
  });

  it('fails when the server stops short', async () => {
    const short: typeof fetch = (async (_u: unknown, init?: RequestInit) =>
      init?.headers
        ? new Response(null, { status: 404 })
        : new Response(bytes.slice(0, 100), { status: 206, headers: { 'content-range': 'bytes 0-99/250' } })) as typeof fetch;
    await expect(fetchWhole('/a', short)).rejects.toThrow();
  });
});

describe('formats WhatsApp can open', () => {
  it('converts everything but the common audio formats', () => {
    for (const ok of ['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/amr', 'audio/3gpp', 'audio/mp4;codecs=mp4a.40.2']) expect(needsConversion(ok)).toBe(false);
    for (const bad of ['audio/webm', 'audio/webm;codecs=opus', 'audio/ogg', 'audio/wav', 'audio/flac', 'video/webm', '']) expect(needsConversion(bad)).toBe(true);
  });
});
