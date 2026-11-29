import { describe, expect, it } from 'vitest';
import { chordRows, cleanSong, composeSong, parseSong, songFromBody } from '@/lib/song';
import { cleanImageUrl, decodeEntities, parseHtmlMeta, parseStoredLink, searchable, toPreview } from '@/lib/linkmeta';
import { assertPublicUrl, fetchPreview, isPrivateAddress } from '@/lib/preview';
import { parseRange } from '@/lib/range';
import { fromLocal, monthProgress } from '@/lib/time';

describe('song helpers', () => {
  it('cleans and composes the fields', () => {
    expect(cleanSong({ title: '  Hola\nmundo ', lyrics: 'a\r\nb ', chords: ' Am ', extra: 1 } as never)).toEqual({ title: 'Hola mundo', lyrics: 'a\nb', chords: 'Am' });
    expect(composeSong({ title: 'T', chords: '', lyrics: 'L' })).toBe('T\n\nL');
    expect(cleanSong({ title: 5, lyrics: null })).toEqual({ title: '', lyrics: '', chords: '' });
  });

  it('splits old music notes into the four fields', () => {
    expect(songFromBody('Am F C G\nMi canción\nprimer verso\nsegundo verso')).toEqual({ title: 'Mi canción', chords: 'Am F C G', lyrics: 'primer verso\nsegundo verso' });
    expect(songFromBody('Mi canción\nAm F C G\nprimer verso')).toEqual({ title: 'Mi canción', chords: 'Am F C G', lyrics: 'primer verso' });
    expect(songFromBody('Solo una idea\nsin acordes')).toEqual({ title: 'Solo una idea', chords: '', lyrics: 'sin acordes' });
    expect(songFromBody('Una sola línea')).toEqual({ title: 'Una sola línea', chords: '', lyrics: '' });
    const long = 'x'.repeat(200);
    expect(songFromBody(long)).toEqual({ title: '', chords: '', lyrics: long });
    expect(songFromBody('   ')).toEqual({ title: '', chords: '', lyrics: '' });
  });

  it('turns chords into rows of tokens', () => {
    expect(chordRows('Am - F  C, G\n\nDm | E7')).toEqual([
      ['Am', 'F', 'C', 'G'],
      ['Dm', 'E7'],
    ]);
  });

  it('reads stored json defensively', () => {
    expect(parseSong('{"title":"a","lyrics":"b","chords":"c"}')).toEqual({ title: 'a', lyrics: 'b', chords: 'c' });
    expect(parseSong('no json')).toBeNull();
    expect(parseSong(null)).toBeNull();
    expect(parseSong([1])).toBeNull();
  });
});

describe('link metadata', () => {
  const html = `<!doctype html><html><head><meta charset="utf-8">
    <title>Título &amp; más</title>
    <meta name="description" content="Descripci&oacute;n de la p&aacute;gina">
    <meta property="og:title" content="Título de OpenGraph &#39;ok&#39;">
    <meta property="og:description" content="Línea uno
      línea dos">
    <meta property="og:image" content="/img/portada.png?x=1&amp;y=2">
    </head><body><meta property="og:title" content="No debería leerse"></body></html>`;

  it('prefers Open Graph, decodes entities and resolves the image', () => {
    expect(parseHtmlMeta(html, 'https://sitio.com/a/b')).toEqual({
      title: "Título de OpenGraph 'ok'",
      description: 'Línea uno línea dos',
      image: 'https://sitio.com/img/portada.png?x=1&y=2',
    });
  });

  it('falls back to the title tag, the plain description and twitter images', () => {
    const plain = `<title> Solo título </title><meta name="description" content="Plana"><meta name="twitter:image" content="http://cdn.sitio.com/t.jpg">`;
    expect(parseHtmlMeta(plain, 'https://sitio.com')).toEqual({ title: 'Solo título', description: 'Plana', image: 'https://cdn.sitio.com/t.jpg' });
    expect(parseHtmlMeta('<p>nada</p>', 'https://sitio.com')).toEqual({ title: '', description: '', image: '' });
  });

  it('decodes entities and validates image addresses', () => {
    expect(decodeEntities('a &amp; b &lt;c&gt; &#x41;&#66; &iquest;qu&eacute;? &desconocida;')).toBe('a & b <c> AB ¿qué? &desconocida;');
    expect(cleanImageUrl('http://a.com/x.jpg')).toBe('https://a.com/x.jpg');
    expect(cleanImageUrl('javascript:alert(1)')).toBe('');
    expect(cleanImageUrl('data:image/png;base64,AAAA')).toBe('');
    expect(cleanImageUrl('x'.repeat(1200))).toBe('');
    expect(cleanImageUrl(null)).toBe('');
  });

  it('maps stored links to what the app shows', () => {
    const stored = parseStoredLink({ url: 'https://a.com', title: ' T ', description: 'D', image: 'local', at: '2026-11-29T00:00:00.000Z' });
    expect(toPreview(stored, 7, 123)).toEqual({ url: 'https://a.com', title: 'T', description: 'D', image: '/api/notes/7/image?v=123' });
    expect(toPreview(parseStoredLink({ url: '', title: '', description: '', image: 'ftp://x' }), 1, 1)).toEqual({ url: null, title: '', description: '', image: null });
    expect(toPreview(null, 1, 1)).toBeNull();
    expect(searchable('cuerpo', { title: 'T', description: '' })).toBe('cuerpo\nT');
  });
});

describe('safe preview fetching', () => {
  it('flags private and reserved addresses', () => {
    for (const ip of ['127.0.0.1', '10.0.0.5', '192.168.1.20', '172.16.0.1', '172.31.255.255', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1']) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ['8.8.8.8', '172.32.0.1', '1.1.1.1', '2606:4700:4700::1111', '::ffff:8.8.8.8']) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });

  it('only accepts public http(s) addresses', async () => {
    const resolve = async (host: string) => (host === 'interno.example.com' ? ['10.1.2.3'] : ['93.184.216.34']);
    await expect(assertPublicUrl('https://ok.example.com/x', resolve)).resolves.toBeInstanceOf(URL);
    await expect(assertPublicUrl('ftp://ok.example.com/x', resolve)).rejects.toThrow();
    await expect(assertPublicUrl('http://localhost:3000', resolve)).rejects.toThrow();
    await expect(assertPublicUrl('http://127.0.0.1', resolve)).rejects.toThrow();
    await expect(assertPublicUrl('http://[::1]/', resolve)).rejects.toThrow();
    await expect(assertPublicUrl('https://interno.example.com', resolve)).rejects.toThrow();
    await expect(assertPublicUrl('http://servidor.local/', resolve)).rejects.toThrow();
  });

  const page = (head: string, init: ResponseInit = {}) => new Response(`<html><head>${head}</head><body></body></html>`, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, ...init });
  const resolve = async () => ['93.184.216.34'];

  it('follows redirects, re-checking every hop, and reads the page head', async () => {
    const seen: string[] = [];
    const fetchImpl = (async (input: URL | string) => {
      const url = String(input);
      seen.push(url);
      if (url === 'https://corto.example.com/x') return new Response(null, { status: 301, headers: { location: 'https://largo.example.com/articulo' } });
      return page('<meta property="og:title" content="Artículo"><meta property="og:image" content="/p.jpg">');
    }) as typeof fetch;
    const meta = await fetchPreview('https://corto.example.com/x', { fetchImpl, resolve });
    expect(seen).toEqual(['https://corto.example.com/x', 'https://largo.example.com/articulo']);
    expect(meta).toEqual({ title: 'Artículo', description: '', image: 'https://largo.example.com/p.jpg' });
  });

  it('refuses redirects that lead to private addresses', async () => {
    const fetchImpl = (async () => new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data' } })) as typeof fetch;
    await expect(fetchPreview('https://trampa.example.com', { fetchImpl, resolve })).rejects.toThrow();
  });

  it('gives up on loops, errors and non-page content', async () => {
    const loop = (async () => new Response(null, { status: 302, headers: { location: 'https://a.example.com/' } })) as typeof fetch;
    await expect(fetchPreview('https://a.example.com/', { fetchImpl: loop, resolve })).rejects.toThrow('redirects');
    const missing = (async () => new Response('no', { status: 404 })) as typeof fetch;
    await expect(fetchPreview('https://a.example.com/', { fetchImpl: missing, resolve })).rejects.toThrow('404');
    const pdf = (async () => new Response('%PDF', { status: 200, headers: { 'content-type': 'application/pdf' } })) as typeof fetch;
    await expect(fetchPreview('https://a.example.com/a.pdf', { fetchImpl: pdf, resolve })).resolves.toEqual({ title: '', description: '', image: '' });
    const image = (async () => new Response('x', { status: 200, headers: { 'content-type': 'image/png' } })) as typeof fetch;
    await expect(fetchPreview('https://a.example.com/foto.png', { fetchImpl: image, resolve })).resolves.toEqual({ title: '', description: '', image: 'https://a.example.com/foto.png' });
  });

  it('decodes legacy charsets and stops reading after the head', async () => {
    const latin1 = Buffer.from('<head><meta charset="iso-8859-1"><title>Canci\xf3n</title></head>' + 'x'.repeat(50), 'latin1');
    const fetchImpl = (async () => new Response(latin1, { status: 200, headers: { 'content-type': 'text/html' } })) as typeof fetch;
    expect((await fetchPreview('https://a.example.com/', { fetchImpl, resolve })).title).toBe('Canción');
  });
});

describe('byte ranges', () => {
  it('parses the usual forms', () => {
    expect(parseRange(null, 100)).toBeNull();
    expect(parseRange('bytes=0-9', 100)).toEqual([0, 9]);
    expect(parseRange('bytes=50-', 100)).toEqual([50, 99]);
    expect(parseRange('bytes=-10', 100)).toEqual([90, 99]);
    expect(parseRange('bytes=90-500', 100)).toEqual([90, 99]);
    expect(parseRange('bytes=100-', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=20-10', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=-0', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=0-1,5-6', 100)).toBeNull();
    expect(parseRange('items=0-1', 100)).toBeNull();
  });
});

describe('month progress', () => {
  it('counts the days of the month from left to right', () => {
    const start = monthProgress(fromLocal(2026, 11, 1, 0, 0));
    expect(start).toMatchObject({ day: 1, days: 30, left: 29, month: 'noviembre', year: 2026 });
    expect(start.fraction).toBe(0);
    const mid = monthProgress(fromLocal(2026, 11, 15, 12, 0));
    expect(mid.fraction).toBeCloseTo(14.5 / 30, 6);
    const today = monthProgress(fromLocal(2026, 11, 29, 12, 0));
    expect(today).toMatchObject({ day: 29, left: 1 });
    expect(today.fraction).toBeCloseTo(28.5 / 30, 6);
    const last = monthProgress(fromLocal(2026, 11, 30, 23, 59));
    expect(last.left).toBe(0);
    expect(last.fraction).toBeGreaterThan(0.999);
    expect(last.fraction).toBeLessThanOrEqual(1);
  });

  it('knows the length of every month', () => {
    expect(monthProgress(fromLocal(2028, 2, 10)).days).toBe(29);
    expect(monthProgress(fromLocal(2026, 2, 10)).days).toBe(28);
    expect(monthProgress(fromLocal(2026, 12, 31, 23, 30)).days).toBe(31);
    expect(monthProgress(fromLocal(2026, 12, 31, 23, 30)).month).toBe('diciembre');
  });
});
