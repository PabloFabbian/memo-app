import { beforeAll, describe, expect, it } from 'vitest';
import { AUDIO_MAX_COUNT, AUDIO_NAME_MAX, audioBlobKind, audioCount, audioLabel, audioUrl, cleanAudioName, parseAudios, publicAudio } from '@/lib/audios';
import { MIGRATIONS } from '@/lib/schema';

process.env.MN_DB = 'pglite';
process.env.MN_PGLITE_DIR = 'memory://';
process.env.SESSION_SECRET = 'test-secret-test-secret';

const none = new Set<number>();
const filled = (n: number, value: number) => Buffer.alloc(n, value);

describe('audio list helpers', () => {
  it('cleans the name of an audio', () => {
    expect(cleanAudioName('  Toma   1 \n final ')).toBe('Toma 1 final');
    expect(cleanAudioName('')).toBe('');
    expect(cleanAudioName(42)).toBe('');
    expect(cleanAudioName(null)).toBe('');
    expect(cleanAudioName(undefined)).toBe('');
    expect(cleanAudioName('a'.repeat(AUDIO_NAME_MAX + 40))).toHaveLength(AUDIO_NAME_MAX);
    expect(cleanAudioName(`${'x'.repeat(AUDIO_NAME_MAX - 1)} yyyy`)).toBe('x'.repeat(AUDIO_NAME_MAX - 1));
  });

  it('reads the stored list defensively', () => {
    expect(parseAudios(null)).toEqual([]);
    expect(parseAudios('no es json')).toEqual([]);
    expect(parseAudios('{"id":1}')).toEqual([]);
    expect(parseAudios({ id: 1 })).toEqual([]);
    expect(parseAudios('[]')).toEqual([]);
    const list = parseAudios([
      { id: 2, name: ' Coro ', seconds: 12.5, size: 900, mime: 'audio/mpeg', fileId: null },
      { id: 0, name: 'cero' },
      { id: -3, name: 'negativo' },
      { id: 1.5, name: 'decimal' },
      { id: '4', name: 'texto' },
      null,
      'suelto',
      { id: 2, name: 'repetido' },
      { id: 7 },
      { id: 9, name: 'Voz', seconds: 'x', size: -4, mime: 5, fileId: '' },
    ]);
    expect(list).toEqual([
      { id: 2, name: 'Coro', seconds: 12.5, size: 900, mime: 'audio/mpeg', fileId: null },
      { id: 7, name: '', seconds: null, size: 0, mime: '', fileId: null },
      { id: 9, name: 'Voz', seconds: null, size: 0, mime: '', fileId: null },
    ]);
    expect(parseAudios(JSON.stringify([{ id: 3, name: 'x', seconds: 4, size: 5, mime: 'audio/ogg', fileId: 'tg' }]))).toEqual([{ id: 3, name: 'x', seconds: 4, size: 5, mime: 'audio/ogg', fileId: 'tg' }]);
  });

  it('exposes only what the screen needs', () => {
    const shown = publicAudio({ id: 1, name: 'A', seconds: 3, size: 100, mime: 'audio/ogg', fileId: 'secreto' });
    expect(shown).toEqual({ id: 1, name: 'A', seconds: 3, size: 100 });
    expect(Object.keys(shown).sort()).toEqual(['id', 'name', 'seconds', 'size']);
    expect(publicAudio({ id: 2, name: '', seconds: null, size: 0, mime: 'audio/ogg', fileId: 'x' }).size).toBeNull();
  });

  it('names, counts and addresses audios', () => {
    expect(audioBlobKind(3)).toBe('audio:3');
    expect(audioLabel({ name: 'Demo' }, 0)).toBe('Demo');
    expect(audioLabel({ name: '' }, 0)).toBe('Audio 1');
    expect(audioLabel({ name: '' }, 4)).toBe('Audio 5');
    expect(audioCount(1)).toBe('1 audio');
    expect(audioCount(2)).toBe('2 audios');
    expect(audioCount(0)).toBe('0 audios');
    expect(audioUrl(7, 2, 'a b')).toBe('/api/audio/7?a=2&v=a%20b');
    expect(AUDIO_MAX_COUNT).toBe(10);
  });
});

describe('several audios per song (pglite)', () => {
  let repo: typeof import('@/lib/repo');
  let db: typeof import('@/lib/db');
  let musica: number;
  let counter = 0;

  const song = async (title: string, folderId = musica, unlocked: ReadonlySet<number> = none) => {
    counter += 1;
    const r = await repo.createNote({ clientId: `v19-${counter}`, body: '', source: 'web', folderId, song: { title, lyrics: '', chords: '' }, unlocked });
    return r.note!.id;
  };
  const upload = () => `up${(counter += 1)}-bbbbbbbb`;
  const kinds = async (id: number) => (await db.query('SELECT kind FROM note_blobs WHERE note_id = $1 ORDER BY kind', [id])).map((r) => String(r.kind));
  const listed = async (title: string) => (await repo.listNotes({ q: title, unlocked: none })).notes.find((n) => n.song?.title === title)!;

  beforeAll(async () => {
    repo = await import('@/lib/repo');
    db = await import('@/lib/db');
    musica = (await repo.listFolders(none)).find((f) => f.key === 'musica')!.id;
  });

  it('adds audios one after another, each with its own name, id, length and size', async () => {
    const id = await song('Con varios');
    const first = await repo.saveAudio(id, 'audio/webm;codecs=opus', filled(300, 1), 42, '  Voz   base ', none);
    expect(first.audios).toEqual([{ id: 1, name: 'Voz base', seconds: 42, size: 300 }]);
    const second = await repo.saveAudio(id, 'audio/mpeg', filled(500, 2), null, '', none);
    expect(second.audios.map((a) => a.id)).toEqual([1, 2]);
    expect(second.audios[1]).toEqual({ id: 2, name: '', seconds: null, size: 500 });
    expect(second.hasAudio).toBe(true);
    expect(second.audioSeconds).toBe(42);

    const up = upload();
    await repo.saveAudioPart(id, up, 0, filled(400, 3), none);
    await repo.saveAudioPart(id, up, 1, filled(200, 4), none);
    const third = await repo.finishAudio(id, { upload: up, parts: 2, size: 600, mime: 'audio/mp4', seconds: 75, name: '  Estribillo ' }, none);
    expect(third.audios.map((a) => [a.id, a.name, a.seconds, a.size])).toEqual([
      [1, 'Voz base', 42, 300],
      [2, '', null, 500],
      [3, 'Estribillo', 75, 600],
    ]);

    expect(await kinds(id)).toEqual(['audio:1', 'audio:2', 'audio:3']);
    expect((await repo.readBlobRange(id, 'audio:1', 0, 299))?.equals(filled(300, 1))).toBe(true);
    expect((await repo.readBlobRange(id, 'audio:2', 0, 499))?.equals(filled(500, 2))).toBe(true);
    expect((await repo.readBlobRange(id, 'audio:3', 0, 599))?.equals(Buffer.concat([filled(400, 3), filled(200, 4)]))).toBe(true);
    expect((await listed('Con varios')).audios).toHaveLength(3);
  });

  it('serves the first audio by default and the others by their id', async () => {
    const id = await song('Por id');
    await repo.saveAudio(id, 'audio/ogg', filled(50, 1), 3, '', none);
    await repo.saveAudio(id, 'audio/wav', filled(80, 2), 4, 'Otra', none);
    expect(await repo.getAudio(id, null, none)).toEqual({ kind: 'local', audioId: 1, mime: 'audio/ogg', size: 50 });
    expect(await repo.getAudio(id, 1, none)).toEqual({ kind: 'local', audioId: 1, mime: 'audio/ogg', size: 50 });
    expect(await repo.getAudio(id, 2, none)).toEqual({ kind: 'local', audioId: 2, mime: 'audio/wav', size: 80 });
    expect(await repo.getAudio(id, 3, none)).toBeNull();
    expect(await repo.getAudio(999999, null, none)).toBeNull();
  });

  it('renames one audio and leaves the others alone', async () => {
    const id = await song('Renombrable');
    await repo.saveAudio(id, 'audio/ogg', filled(10, 1), 1, 'Uno', none);
    await repo.saveAudio(id, 'audio/ogg', filled(20, 2), 2, 'Dos', none);
    const renamed = await repo.renameAudio(id, 2, '  Coro   final ', none);
    expect(renamed.audios).toEqual([
      { id: 1, name: 'Uno', seconds: 1, size: 10 },
      { id: 2, name: 'Coro final', seconds: 2, size: 20 },
    ]);
    expect((await listed('Renombrable')).audios[1].name).toBe('Coro final');
    expect((await repo.renameAudio(id, 1, '', none)).audios[0].name).toBe('');
    expect((await repo.renameAudio(id, 1, 'z'.repeat(200), none)).audios[0].name).toHaveLength(AUDIO_NAME_MAX);
    await expect(repo.renameAudio(id, 9, 'Nada', none)).rejects.toMatchObject({ code: 'not_found' });
    await expect(repo.renameAudio(999999, 1, 'Nada', none)).rejects.toMatchObject({ code: 'not_found' });
    expect(await kinds(id)).toEqual(['audio:1', 'audio:2']);
    expect((await repo.readBlobRange(id, 'audio:2', 0, 19))?.equals(filled(20, 2))).toBe(true);
  });

  it('removes one audio with its bytes and keeps the others playable', async () => {
    const id = await song('Quitable');
    await repo.saveAudio(id, 'audio/ogg', filled(10, 1), 1, 'A', none);
    await repo.saveAudio(id, 'audio/ogg', filled(20, 2), 2, 'B', none);
    await repo.saveAudio(id, 'audio/ogg', filled(30, 3), 3, 'C', none);
    const without = await repo.removeAudio(id, 2, none);
    expect(without.audios.map((a) => [a.id, a.name])).toEqual([
      [1, 'A'],
      [3, 'C'],
    ]);
    expect(await kinds(id)).toEqual(['audio:1', 'audio:3']);
    expect(await repo.getAudio(id, 2, none)).toBeNull();
    expect(await repo.readBlobRange(id, 'audio:2', 0, 19)).toBeNull();
    expect((await repo.readBlobRange(id, 'audio:3', 0, 29))?.equals(filled(30, 3))).toBe(true);
    await expect(repo.removeAudio(id, 2, none)).rejects.toMatchObject({ code: 'not_found' });

    const added = await repo.saveAudio(id, 'audio/ogg', filled(40, 4), 4, 'D', none);
    expect(added.audios.map((a) => a.id)).toEqual([1, 3, 4]);

    const first = await repo.removeAudio(id, 1, none);
    expect(first.audios.map((a) => a.id)).toEqual([3, 4]);
    expect(await repo.getAudio(id, null, none)).toMatchObject({ kind: 'local', audioId: 3 });
    expect(first.audioSeconds).toBe(3);

    await repo.removeAudio(id, 3, none);
    const empty = await repo.removeAudio(id, 4, none);
    expect(empty.hasAudio).toBe(false);
    expect(empty.audios).toEqual([]);
    expect(empty.audioSeconds).toBeNull();
    expect(await kinds(id)).toEqual([]);
    expect(await repo.getAudio(id, null, none)).toBeNull();
  });

  it('refuses the audio after the limit and leaves nothing behind', async () => {
    const id = await song('Al limite');
    for (let i = 1; i <= AUDIO_MAX_COUNT; i += 1) await repo.saveAudio(id, 'audio/ogg', filled(10, i), i, `Toma ${i}`, none);
    await expect(repo.saveAudio(id, 'audio/ogg', filled(10, 99), 1, 'Una más', none)).rejects.toMatchObject({ code: 'conflict' });
    const up = upload();
    await repo.saveAudioPart(id, up, 0, filled(10, 98), none);
    await expect(repo.finishAudio(id, { upload: up, parts: 1, size: 10, mime: 'audio/ogg', seconds: 1, name: 'Otra más' }, none)).rejects.toMatchObject({ code: 'conflict' });
    const note = await listed('Al limite');
    expect(note.audios).toHaveLength(AUDIO_MAX_COUNT);
    expect(await kinds(id)).toHaveLength(AUDIO_MAX_COUNT);
    expect(note.audios.map((a) => a.name)).not.toContain('Una más');

    await repo.removeAudio(id, 4, none);
    const again = await repo.saveAudio(id, 'audio/ogg', filled(10, 7), 7, 'Ahora sí', none);
    expect(again.audios).toHaveLength(AUDIO_MAX_COUNT);
    expect(again.audios[AUDIO_MAX_COUNT - 1].name).toBe('Ahora sí');
    expect(again.audios[AUDIO_MAX_COUNT - 1].id).toBe(AUDIO_MAX_COUNT + 1);
  });

  it('keeps the audios when the song itself is edited', async () => {
    const id = await song('Editable');
    await repo.saveAudio(id, 'audio/ogg', filled(10, 1), 1, 'Base', none);
    await repo.saveAudio(id, 'audio/ogg', filled(10, 2), 2, 'Coro', none);
    const edited = await repo.updateNote(id, { song: { title: 'Editada', lyrics: 'letra', chords: 'Am' }, unlocked: none });
    expect(edited.song?.title).toBe('Editada');
    expect(edited.audios.map((a) => a.name)).toEqual(['Base', 'Coro']);
    const moved = await repo.updateNote(id, { folderId: null, unlocked: none });
    expect(moved.audios).toHaveLength(2);
  });

  it('applies the locked-folder rules to every audio operation', async () => {
    const secret = await repo.createFolder({ name: 'Cantos privados', password: 'abcd1234', unlocked: none });
    const open = new Set([secret.id]);
    const id = await song('Secreta', secret.id, open);
    await repo.saveAudio(id, 'audio/ogg', filled(10, 1), 1, 'Mío', open);
    const up = upload();
    await expect(repo.saveAudio(id, 'audio/ogg', filled(10, 2), 1, 'Ajeno', none)).rejects.toMatchObject({ code: 'locked' });
    await expect(repo.saveAudioPart(id, up, 0, filled(10, 2), none)).rejects.toMatchObject({ code: 'locked' });
    await expect(repo.finishAudio(id, { upload: up, parts: 1, size: 10, mime: 'audio/ogg', seconds: null, name: 'Ajeno' }, none)).rejects.toMatchObject({ code: 'locked' });
    await expect(repo.renameAudio(id, 1, 'Ajeno', none)).rejects.toMatchObject({ code: 'locked' });
    await expect(repo.removeAudio(id, 1, none)).rejects.toMatchObject({ code: 'locked' });
    await expect(repo.getAudio(id, 1, none)).rejects.toMatchObject({ code: 'locked' });
    await expect(repo.getAudio(id, null, none)).rejects.toMatchObject({ code: 'locked' });
    expect(await repo.getAudio(id, 1, open)).toEqual({ kind: 'local', audioId: 1, mime: 'audio/ogg', size: 10 });
    expect(await kinds(id)).toEqual(['audio:1']);
    const notes = (await repo.listNotes({ folderId: secret.id, unlocked: open })).notes;
    expect(notes[0].audios.map((a) => a.name)).toEqual(['Mío']);
  });

  it('keeps every audio through the trash and clears them when the trash is emptied', async () => {
    const id = await song('Papelera');
    await repo.saveAudio(id, 'audio/ogg', filled(10, 1), 1, 'Uno', none);
    await repo.saveAudio(id, 'audio/mpeg', filled(20, 2), 2, 'Dos', none);
    await repo.deleteNote(id, none);
    const back = await repo.restoreNote(id, none);
    expect(back.audios).toEqual([
      { id: 1, name: 'Uno', seconds: 1, size: 10 },
      { id: 2, name: 'Dos', seconds: 2, size: 20 },
    ]);
    expect(await repo.getAudio(id, 2, none)).toEqual({ kind: 'local', audioId: 2, mime: 'audio/mpeg', size: 20 });
    expect(await kinds(id)).toEqual(['audio:1', 'audio:2']);

    await repo.deleteNote(id, none);
    await db.query(`UPDATE notes_trash SET deleted_at = now() - interval '11 minutes' WHERE id = $1`, [id]);
    await repo.purgeTrash(true);
    expect(await kinds(id)).toEqual([]);
    await expect(repo.restoreNote(id, none)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('keeps a voice note stored outside the app next to the audios added later', async () => {
    const created = await repo.createNote({ clientId: 'v19-tg', body: 'nota de voz', source: 'web', unlocked: none });
    const id = created.note!.id;
    await db.query(`UPDATE notes SET audios = $2::jsonb WHERE id = $1`, [id, JSON.stringify([{ id: 1, name: '', seconds: 12, size: 0, mime: 'audio/ogg', fileId: 'AgAD-voz' }])]);
    const stored = (await repo.listNotes({ q: 'nota de voz', unlocked: none })).notes.find((n) => n.id === id)!;
    expect(stored.audios).toEqual([{ id: 1, name: '', seconds: 12, size: null }]);
    expect(stored.hasAudio).toBe(true);
    expect(stored.audioSeconds).toBe(12);
    expect(await repo.getAudio(id, null, none)).toEqual({ kind: 'telegram', fileId: 'AgAD-voz' });

    const more = await repo.saveAudio(id, 'audio/ogg', filled(30, 5), 8, 'Mi toma', none);
    expect(more.audios.map((a) => [a.id, a.name, a.seconds])).toEqual([
      [1, '', 12],
      [2, 'Mi toma', 8],
    ]);
    expect(await repo.getAudio(id, 2, none)).toEqual({ kind: 'local', audioId: 2, mime: 'audio/ogg', size: 30 });

    const only = await repo.removeAudio(id, 1, none);
    expect(only.audios.map((a) => a.id)).toEqual([2]);
    expect(await repo.getAudio(id, null, none)).toMatchObject({ kind: 'local', audioId: 2 });
  });

  describe('upgrade from the single audio of older versions', () => {
    const group = MIGRATIONS.find((m) => m.join('\n').includes('audios jsonb'))!;
    const run = async () => {
      for (const statement of group) await db.query(statement);
    };
    const legacyBlob = (id: number, bytes: number[]) =>
      db.query(`INSERT INTO note_blobs (note_id, kind, mime, size, data) VALUES ($1, 'audio', 'audio/mpeg', $2, decode($3, 'base64'))`, [id, bytes.length, Buffer.from(bytes).toString('base64')]);

    it('keeps its place in the list and appears once', () => {
      expect(group).toBeDefined();
      expect(MIGRATIONS.indexOf(group)).toBe(14);
      expect(MIGRATIONS.filter((m) => m.join('\n').includes('audios jsonb'))).toHaveLength(1);
    });

    it('turns the old columns and blob into the first audio without copying the bytes', async () => {
      const local = await song('Vieja con archivo');
      await db.query(`UPDATE notes SET audios = '[]'::jsonb, audio_local = true, audio_seconds = 33 WHERE id = $1`, [local]);
      await legacyBlob(local, [1, 2, 3, 4]);

      const remote = (await repo.createNote({ clientId: 'v19-old-tg', body: 'voz vieja', source: 'web', unlocked: none })).note!.id;
      await db.query(`UPDATE notes SET audios = '[]'::jsonb, audio_file_id = 'tg-old', audio_seconds = 9 WHERE id = $1`, [remote]);

      const trashed = await song('Vieja en la papelera');
      await repo.deleteNote(trashed, none);
      await db.query(`UPDATE notes_trash SET audios = '[]'::jsonb, audio_local = true, audio_seconds = 5 WHERE id = $1`, [trashed]);
      await legacyBlob(trashed, [9, 8, 7]);

      const plain = await song('Sin audio');

      await run();
      await run();

      const note = await listed('Vieja con archivo');
      expect(note.audios).toEqual([{ id: 1, name: '', seconds: 33, size: 4 }]);
      expect(note.hasAudio).toBe(true);
      expect(await repo.getAudio(local, null, none)).toEqual({ kind: 'local', audioId: 1, mime: 'audio/mpeg', size: 4 });
      expect((await repo.readBlobRange(local, 'audio:1', 0, 3))?.equals(Buffer.from([1, 2, 3, 4]))).toBe(true);
      expect(await kinds(local)).toEqual(['audio:1']);

      const voice = (await repo.listNotes({ q: 'voz vieja', unlocked: none })).notes[0];
      expect(voice.audios).toEqual([{ id: 1, name: '', seconds: 9, size: null }]);
      expect(await repo.getAudio(remote, null, none)).toEqual({ kind: 'telegram', fileId: 'tg-old' });

      const restored = await repo.restoreNote(trashed, none);
      expect(restored.audios).toEqual([{ id: 1, name: '', seconds: 5, size: 3 }]);
      expect(await kinds(trashed)).toEqual(['audio:1']);
      expect((await repo.readBlobRange(trashed, 'audio:1', 0, 2))?.equals(Buffer.from([9, 8, 7]))).toBe(true);

      expect((await listed('Sin audio')).audios).toEqual([]);
      expect(await kinds(plain)).toEqual([]);

      const next = await repo.saveAudio(local, 'audio/ogg', filled(10, 6), 2, 'Nuevo', none);
      expect(next.audios.map((a) => a.id)).toEqual([1, 2]);
      expect(await kinds(local)).toEqual(['audio:1', 'audio:2']);
    });
  });
});
