import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { AUDIO_ACCEPT, audioTypeOf, partCount, titleFromFileName } from '@/lib/audioFile';
import { GET as manifestRoute } from '@/app/manifest.webmanifest/route';

const manifest = async (theme = '') => (await (await manifestRoute(new Request(`http://localhost/manifest.webmanifest${theme ? `?t=${theme}` : ''}`))).json()) as { share_target?: { action?: string; method?: string; enctype?: string; params?: unknown }; icons?: { sizes: string; src: string }[]; theme_color?: string; background_color?: string };
import { MIGRATIONS } from '@/lib/schema';
import { AUDIO_DIRECT_MAX_BYTES, AUDIO_MAX_BYTES, AUDIO_MAX_LABEL, AUDIO_MAX_PARTS, AUDIO_PART_BYTES, AUDIO_UPLOAD_ID, SONG_MAX, songTitle } from '@/lib/song';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

const none = new Set<number>();
const filled = (n: number, value: number) => Buffer.alloc(n, value);
const MIB = 1024 * 1024;

describe('audio file helpers', () => {
  it('derives a song title from a file name', () => {
    expect(titleFromFileName('Mi_canción  nueva.m4a')).toBe('Mi canción nueva');
    expect(titleFromFileName('C:\\Users\\yo\\grabacion_1.mp3')).toBe('grabacion 1');
    expect(titleFromFileName('/sdcard/Recordings/Voz 001.ogg')).toBe('Voz 001');
    expect(titleFromFileName('sin-extension')).toBe('sin-extension');
    expect(titleFromFileName('.mp3')).toBe('');
    expect(titleFromFileName(`${'a'.repeat(300)}.wav`)).toHaveLength(SONG_MAX.title);
  });

  it('recognises audio by declared type or by extension', () => {
    expect(audioTypeOf({ name: 'x.bin', type: 'audio/mpeg' })).toBe('audio/mpeg');
    expect(audioTypeOf({ name: 'x', type: 'Audio/MP4; codecs=mp4a' })).toBe('audio/mp4');
    expect(audioTypeOf({ name: 'x.webm', type: 'video/webm' })).toBe('video/webm');
    expect(audioTypeOf({ name: 'Voz.M4A', type: '' })).toBe('audio/mp4');
    expect(audioTypeOf({ name: 'voz.amr', type: 'application/octet-stream' })).toBe('audio/amr');
    expect(audioTypeOf({ name: 'voz.3gp', type: '' })).toBe('audio/3gpp');
    expect(audioTypeOf({ name: 'foto.png', type: 'image/png' })).toBeNull();
    expect(audioTypeOf({ name: 'notas.txt', type: '' })).toBeNull();
  });

  it('lists the accepted audio types for the picker', () => {
    const accept = AUDIO_ACCEPT.split(',');
    expect(accept).toContain('audio/*');
    expect(accept).toEqual(expect.arrayContaining(['.mp3', '.m4a', '.wav', '.ogg', '.opus', '.amr']));
  });

  it('splits a file into the right number of parts', () => {
    expect(partCount(1, AUDIO_PART_BYTES)).toBe(1);
    expect(partCount(AUDIO_PART_BYTES, AUDIO_PART_BYTES)).toBe(1);
    expect(partCount(AUDIO_PART_BYTES + 1, AUDIO_PART_BYTES)).toBe(2);
    expect(partCount(AUDIO_MAX_BYTES, AUDIO_PART_BYTES)).toBeLessThanOrEqual(AUDIO_MAX_PARTS);
    expect(partCount(0, AUDIO_PART_BYTES)).toBe(1);
  });

  it('builds a readable name for songs without a title', () => {
    expect(songTitle({ title: 'Ira', lyrics: '', chords: '' }, 0)).toBe('Ira');
    expect(songTitle({ title: '', lyrics: '*Mañana* sale el sol', chords: 'Am F' }, 0)).toBe('Mañana sale el sol');
    expect(songTitle({ title: '', lyrics: '', chords: 'Am F C G Em' }, 0)).toBe('Am F C G');
    expect(songTitle({ title: '', lyrics: '', chords: '' }, 2)).toBe('Sin nombre 3');
    expect(songTitle({ title: '', lyrics: 'x'.repeat(60), chords: '' }, 0)).toHaveLength(44);
  });
});

describe('audio limits', () => {
  it('keeps the parts under the single-request limit and the maximum within reach', () => {
    expect(AUDIO_PART_BYTES).toBeLessThan(AUDIO_DIRECT_MAX_BYTES);
    expect(AUDIO_DIRECT_MAX_BYTES).toBeLessThanOrEqual(4 * MIB);
    expect(AUDIO_MAX_BYTES).toBe(100 * MIB);
    expect(AUDIO_MAX_LABEL).toBe('100 MB');
    expect(AUDIO_MAX_PARTS).toBeGreaterThanOrEqual(Math.ceil(AUDIO_MAX_BYTES / AUDIO_PART_BYTES));
  });

  it('accepts only sane upload ids', () => {
    expect(AUDIO_UPLOAD_ID.test('3f1b2a4c-9d8e-4f10-a1b2-c3d4e5f60718')).toBe(true);
    expect(AUDIO_UPLOAD_ID.test('abc')).toBe(false);
    expect(AUDIO_UPLOAD_ID.test("x'; DROP TABLE notes;--")).toBe(false);
    expect(AUDIO_UPLOAD_ID.test('a'.repeat(65))).toBe(false);
  });

  it('declares the staging table in the migrations', () => {
    const sql = MIGRATIONS.flat().join('\n');
    expect(sql).toContain('audio_parts');
    expect(sql).toMatch(/PRIMARY KEY \(upload_id, part\)/);
  });
});

describe('chunked audio upload (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  let db: typeof import('@/lib/db');
  let musica: number;
  let counter = 0;

  const song = async (title: string, folderId = musica, unlocked: ReadonlySet<number> = none) => {
    counter += 1;
    const r = await repo.createNote({ clientId: `v14-${counter}`, body: '', source: 'web', folderId, song: { title, lyrics: '', chords: '' }, unlocked });
    return r.note!.id;
  };
  const upload = () => `up${(counter += 1)}-aaaaaaaa`;
  const staged = async (id: string) => Number((await db.query('SELECT count(*)::int AS n FROM audio_parts WHERE upload_id = $1', [id]))[0].n);

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    db = await import('@/lib/db');
    musica = (await repo.listFolders(none)).find((f) => f.key === 'musica')!.id;
  });

  it('assembles the parts in order, whatever order they arrive in', async () => {
    const id = await song('En partes');
    const up = upload();
    const a = filled(1000, 1);
    const b = filled(1000, 2);
    const c = filled(500, 3);
    await repo.saveAudioPart(id, up, 2, c, none);
    await repo.saveAudioPart(id, up, 0, a, none);
    await repo.saveAudioPart(id, up, 1, b, none);
    const note = await repo.finishAudio(id, { upload: up, parts: 3, size: 2500, mime: 'audio/mpeg', seconds: 61, name: '' }, none);
    expect(note.hasAudio).toBe(true);
    expect(note.audioSeconds).toBe(61);
    expect(await repo.getAudio(id, null, none)).toEqual({ kind: 'local', audioId: 1, mime: 'audio/mpeg', size: 2500 });
    expect((await repo.readBlobRange(id, 'audio:1', 0, 2499))?.equals(Buffer.concat([a, b, c]))).toBe(true);
    expect((await repo.readBlobRange(id, 'audio:1', 990, 1009))?.equals(Buffer.concat([a.subarray(990), b.subarray(0, 10)]))).toBe(true);
    expect(await staged(up)).toBe(0);
  });

  it('adds the assembled audio next to the one that was already there', async () => {
    const id = await song('Con audio viejo');
    await repo.saveAudio(id, 'audio/ogg', filled(300, 9), 5, '', none);
    const up = upload();
    await repo.saveAudioPart(id, up, 0, filled(700, 4), none);
    const note = await repo.finishAudio(id, { upload: up, parts: 1, size: 700, mime: 'audio/mp4', seconds: null, name: 'Toma 2' }, none);
    expect(note.audios.map((a) => [a.id, a.name, a.seconds, a.size])).toEqual([
      [1, '', 5, 300],
      [2, 'Toma 2', null, 700],
    ]);
    expect(note.audioSeconds).toBe(5);
    expect(await repo.getAudio(id, 2, none)).toEqual({ kind: 'local', audioId: 2, mime: 'audio/mp4', size: 700 });
    expect((await repo.readBlobRange(id, 'audio:2', 0, 699))?.equals(filled(700, 4))).toBe(true);
    expect(await repo.getAudio(id, 1, none)).toEqual({ kind: 'local', audioId: 1, mime: 'audio/ogg', size: 300 });
    expect((await repo.readBlobRange(id, 'audio:1', 0, 299))?.equals(filled(300, 9))).toBe(true);
  });

  it('lets a part be sent again and keeps the latest copy', async () => {
    const id = await song('Reintento');
    const up = upload();
    await repo.saveAudioPart(id, up, 0, filled(100, 1), none);
    await repo.saveAudioPart(id, up, 0, filled(100, 8), none);
    await repo.finishAudio(id, { upload: up, parts: 1, size: 100, mime: 'audio/wav', seconds: 2, name: '' }, none);
    expect((await repo.readBlobRange(id, 'audio:1', 0, 99))?.equals(filled(100, 8))).toBe(true);
  });

  it('refuses to finish an incomplete or inconsistent upload and leaves the audios as they were', async () => {
    const id = await song('Incompleta');
    await repo.saveAudio(id, 'audio/ogg', filled(50, 5), 3, '', none);
    const up = upload();
    await repo.saveAudioPart(id, up, 0, filled(100, 1), none);
    await repo.saveAudioPart(id, up, 2, filled(100, 3), none);
    await expect(repo.finishAudio(id, { upload: up, parts: 3, size: 300, mime: 'audio/mpeg', seconds: null, name: '' }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.finishAudio(id, { upload: up, parts: 2, size: 200, mime: 'audio/mpeg', seconds: null, name: '' }, none)).rejects.toMatchObject({ code: 'invalid' });
    await repo.saveAudioPart(id, up, 1, filled(100, 2), none);
    await expect(repo.finishAudio(id, { upload: up, parts: 3, size: 299, mime: 'audio/mpeg', seconds: null, name: '' }, none)).rejects.toMatchObject({ code: 'invalid' });
    expect((await repo.listNotes({ q: 'Incompleta', unlocked: none })).notes[0].audios).toHaveLength(1);
    expect(await repo.getAudio(id, null, none)).toEqual({ kind: 'local', audioId: 1, mime: 'audio/ogg', size: 50 });
    const done = await repo.finishAudio(id, { upload: up, parts: 3, size: 300, mime: 'audio/mpeg', seconds: null, name: '' }, none);
    expect(done.audios).toHaveLength(2);
    expect(await repo.getAudio(id, 2, none)).toEqual({ kind: 'local', audioId: 2, mime: 'audio/mpeg', size: 300 });
  });

  it('does not let another note claim the parts of an upload', async () => {
    const owner = await song('Dueña');
    const thief = await song('Otra');
    const up = upload();
    await repo.saveAudioPart(owner, up, 0, filled(100, 1), none);
    await expect(repo.finishAudio(thief, { upload: up, parts: 1, size: 100, mime: 'audio/mpeg', seconds: null, name: '' }, none)).rejects.toMatchObject({ code: 'invalid' });
    expect(await repo.getAudio(thief, null, none)).toBeNull();
  });

  it('validates the upload id, part numbers, sizes and type', async () => {
    const id = await song('Validaciones');
    const up = upload();
    await expect(repo.saveAudioPart(id, 'corto', 0, filled(10, 1), none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.saveAudioPart(id, up, -1, filled(10, 1), none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.saveAudioPart(id, up, AUDIO_MAX_PARTS, filled(10, 1), none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.saveAudioPart(id, up, 0, Buffer.alloc(0), none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.saveAudioPart(id, up, 0, filled(AUDIO_DIRECT_MAX_BYTES + 1, 1), none)).rejects.toMatchObject({ code: 'too_large' });
    await repo.saveAudioPart(id, up, 0, filled(10, 1), none);
    await expect(repo.finishAudio(id, { upload: up, parts: 1, size: 10, mime: 'text/html', seconds: null, name: '' }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.finishAudio(id, { upload: up, parts: 0, size: 10, mime: 'audio/mpeg', seconds: null, name: '' }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.finishAudio(id, { upload: up, parts: AUDIO_MAX_PARTS + 1, size: 10, mime: 'audio/mpeg', seconds: null, name: '' }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.finishAudio(id, { upload: up, parts: 1, size: 0, mime: 'audio/mpeg', seconds: null, name: '' }, none)).rejects.toMatchObject({ code: 'invalid' });
    await expect(repo.finishAudio(id, { upload: up, parts: 1, size: AUDIO_MAX_BYTES + 1, mime: 'audio/mpeg', seconds: null, name: '' }, none)).rejects.toMatchObject({ code: 'too_large' });
    await expect(repo.finishAudio(id, { upload: 'no valido!', parts: 1, size: 10, mime: 'audio/mpeg', seconds: null, name: '' }, none)).rejects.toMatchObject({ code: 'invalid' });
  });

  it('refuses parts for notes in locked folders and for notes that do not exist', async () => {
    const secret = await repo.createFolder({ name: 'Privada v14', password: 'clave1234', unlocked: none });
    const open = new Set([secret.id]);
    const id = await song('Secreta', secret.id, open);
    const up = upload();
    await repo.saveAudioPart(id, up, 0, filled(10, 1), open);
    await expect(repo.saveAudioPart(id, up, 1, filled(10, 1), none)).rejects.toMatchObject({ code: 'locked' });
    await expect(repo.finishAudio(id, { upload: up, parts: 1, size: 10, mime: 'audio/mpeg', seconds: null, name: '' }, none)).rejects.toMatchObject({ code: 'locked' });
    await expect(repo.saveAudioPart(987654, upload(), 0, filled(10, 1), none)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('drops staged parts that were abandoned', async () => {
    const id = await song('Abandonada');
    const old = upload();
    await repo.saveAudioPart(id, old, 0, filled(10, 1), none);
    await db.query(`UPDATE audio_parts SET created_at = now() - interval '7 hours' WHERE upload_id = $1`, [old]);
    await repo.saveAudioPart(id, upload(), 0, filled(10, 1), none);
    expect(await staged(old)).toBe(0);
  });

  it('stores a large file split into many parts', async () => {
    const id = await song('Veinte megas');
    const up = upload();
    const total = AUDIO_PART_BYTES * 7 + 5;
    const count = partCount(total, AUDIO_PART_BYTES);
    for (let index = 0; index < count; index += 1) {
      const size = Math.min(AUDIO_PART_BYTES, total - index * AUDIO_PART_BYTES);
      await repo.saveAudioPart(id, up, index, filled(size, (index % 250) + 1), none);
    }
    const note = await repo.finishAudio(id, { upload: up, parts: count, size: total, mime: 'audio/wav', seconds: 120, name: '' }, none);
    expect(note.hasAudio).toBe(true);
    expect(await repo.getAudio(id, null, none)).toEqual({ kind: 'local', audioId: 1, mime: 'audio/wav', size: total });
    const edge = AUDIO_PART_BYTES * 2;
    const around = await repo.readBlobRange(id, 'audio:1', edge - 2, edge + 1);
    expect(Array.from(around ?? [])).toEqual([2, 2, 3, 3]);
    const tail = await repo.readBlobRange(id, 'audio:1', total - 1, total - 1);
    expect(tail?.[0]).toBe(((count - 1) % 250) + 1);
    expect(await staged(up)).toBe(0);
  }, 60000);

  it('keeps the single-request path limited to 4 MiB', async () => {
    const id = await song('Directo');
    await expect(repo.saveAudio(id, 'audio/mpeg', filled(AUDIO_DIRECT_MAX_BYTES + 1, 1), null, '', none)).rejects.toMatchObject({ code: 'too_large' });
    const ok = await repo.saveAudio(id, 'audio/mpeg', filled(AUDIO_DIRECT_MAX_BYTES, 1), null, '', none);
    expect(ok.hasAudio).toBe(true);
  });
});

describe('receiving audio from the Android share sheet', () => {
  it('declares a share target that takes audio files', async () => {
    const target = (await manifest()).share_target;
    expect(target?.action).toBe('/share-target');
    expect(target?.method).toBe('POST');
    expect(target?.enctype).toBe('multipart/form-data');
    const files = (target?.params as { files?: { name: string; accept: string[] }[] } | undefined)?.files ?? [];
    expect(files[0]?.name).toBe('audio');
    expect(files[0]?.accept).toContain('audio/*');
  });

  it('has a service worker that stashes shared files and never caches the share redirect', () => {
    const sw = readFileSync(join(process.cwd(), 'public', 'sw.js'), 'utf8');
    expect(sw).toContain("'/share-target'");
    expect(sw).toContain("form.getAll('audio')");
    expect(sw).toContain('indexedDB.open');
    expect(sw).toContain("searchParams.has('share')");
  });
});
