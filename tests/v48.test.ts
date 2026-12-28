import { beforeAll, describe, expect, it } from 'vitest';
import { findMedia } from '@/lib/client/media';
import { cleanSong, cleanStudio, songCoverUrl, SONG_MAX } from '@/lib/song';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

const none = new Set<number>();
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

describe('song extras: pure helpers', () => {
  it('keeps a clean description and a web link, and drops anything else', () => {
    const song = cleanSong({ title: 'a', chords: 'Am F', about: '  Nació en una gira.  ', studio: 'https://studio.example.com/x?id=1' });
    expect(song.about).toBe('Nació en una gira.');
    expect(song.studio).toBe('https://studio.example.com/x?id=1');
    expect(cleanSong({ title: 'a', studio: 'javascript:alert(1)' }).studio).toBeUndefined();
    expect(cleanSong({ title: 'a', studio: 'studio.example.com' }).studio).toBeUndefined();
    expect(cleanSong({ title: 'a', studio: 'https://a.com/ b' }).studio).toBeUndefined();
    expect(cleanStudio(`https://a.com/${'x'.repeat(SONG_MAX.studio)}`)).toBe('');
  });

  it('caps the description length and only accepts a timestamp as cover', () => {
    expect(cleanSong({ title: 'a', about: 'x'.repeat(5000) }).about?.length).toBe(SONG_MAX.about);
    expect(cleanSong({ title: 'a', cover: 'cualquier cosa' }).cover).toBeUndefined();
    expect(cleanSong({ title: 'a', cover: '2026-12-28T02:00:00.000Z' }).cover).toBe('2026-12-28T02:00:00.000Z');
  });

  it('lists the cover as media to keep offline', () => {
    const out = new Set<string>();
    findMedia({ page: { notes: [{ id: 7, song: { title: 'a', chords: '', lyrics: '', cover: '2026-12-28T02:00:00.000Z' }, audios: [] }] } }, out);
    expect([...out]).toContain(songCoverUrl(7, '2026-12-28T02:00:00.000Z'));
  });
});

describe('song extras: storage', () => {
  let repo: typeof import('@/lib/repo');
  let id = 0;

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    const folders = await repo.listFolders(none);
    const musica = folders.find((f) => f.key === 'musica');
    const made = await repo.createNote({ clientId: 'song-extras-1', source: 'web', body: '', folderId: musica?.id ?? null, unlocked: none, song: { title: 'Aún', chords: 'Am F C G', lyrics: 'la la', about: 'Primera', studio: 'https://studio.example.com/a', cover: '2026-01-01T00:00:00.000Z' } });
    id = made.note?.id ?? 0;
  });

  it('saves the description and link, and ignores a cover sent by the client', async () => {
    const note = await repo.assertNoteAccess(id, none, await repo.loadFolders());
    expect(note?.song?.about).toBe('Primera');
    expect(note?.song?.studio).toBe('https://studio.example.com/a');
    expect(note?.song?.cover).toBeUndefined();
  });

  it('stores the cover, keeps it when the fields are edited, and removes it', async () => {
    const withCover = await repo.saveImage(id, 'image/png', png, none);
    const stamp = withCover.song?.cover;
    expect(stamp).toBeTruthy();
    expect(withCover.link).toBeNull();
    expect(await repo.getImage(id, none)).toMatchObject({ mime: 'image/png' });

    const edited = await repo.updateNote(id, { song: { title: 'Aún', chords: 'Am F', lyrics: 'la', about: 'Segunda', cover: 'falso' }, unlocked: none });
    expect(edited.song?.about).toBe('Segunda');
    expect(edited.song?.studio).toBeUndefined();
    expect(edited.song?.cover).toBe(stamp);

    const removed = await repo.removeSongCover(id, none);
    expect(removed.song?.cover).toBeUndefined();
    expect(removed.song?.about).toBe('Segunda');
    expect(await repo.getImage(id, none)).toBeNull();
  });
});
