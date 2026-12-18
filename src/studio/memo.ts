import { stripMarks } from '@/lib/format';
import { ApiError, NetworkError, fetchFolders, fetchNotes, postSong, putAudio } from '@/lib/client/api';
import { chordRows, songOfNote, songTitle } from '@/lib/song';
import type { NoteDto } from '@/lib/types';

export interface SongRef {
  id: number;
  folderId: number | null;
  title: string;
  album: string;
  lyrics: string[];
  chords: string[][];
  audios: number;
}

export interface MemoLibrary {
  songs: SongRef[];
  musicId: number | null;
}

const PAGES = 6;

function toSong(note: NoteDto, index: number, rootId: number, names: Map<number, string>): SongRef {
  const fields = songOfNote(note);
  return {
    id: note.id,
    folderId: note.folderId,
    title: songTitle(fields, index),
    album: note.folderId !== null && note.folderId !== rootId ? (names.get(note.folderId) ?? '') : '',
    lyrics: stripMarks(fields.lyrics)
      .split('\n')
      .map((line) => line.trimEnd()),
    chords: chordRows(fields.chords),
    audios: note.audios.length,
  };
}

export async function loadLibrary(): Promise<MemoLibrary> {
  const folders = await fetchFolders();
  const root = folders.find((f) => f.key === 'musica');
  if (!root) return { songs: [], musicId: null };
  const names = new Map(folders.map((f) => [f.id, f.name]));
  const notes: NoteDto[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < PAGES; page += 1) {
    const result = await fetchNotes({ folderId: root.id, filter: null, q: '', cursor, limit: 100 });
    notes.push(...result.notes);
    if (!result.next) break;
    cursor = result.next;
  }
  return { songs: notes.map((note, index) => toSong(note, index, root.id, names)), musicId: root.id };
}

export async function createSong(title: string, folderId: number): Promise<SongRef> {
  const clientId = `studio-${(globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`).slice(0, 60)}`;
  const result = await postSong({ clientId, folderId, createdAt: new Date().toISOString(), song: { title, lyrics: '', chords: '' } });
  if (!result.note) throw new ApiError(500, 'server');
  return toSong(result.note, 0, folderId, new Map());
}

export async function sendToMemo(noteId: number, blob: Blob, seconds: number, name: string, onProgress?: (fraction: number) => void): Promise<void> {
  await putAudio(noteId, blob, seconds, name, onProgress);
}

export function memoLink(song: Pick<SongRef, 'id' | 'folderId'>): string {
  return song.folderId === null ? '/' : `/?f=${song.folderId}&n=${song.id}`;
}

export function exportName(number: number, now: Date = new Date()): string {
  const two = (value: number) => String(value).padStart(2, '0');
  return `Maqueta ${number} · ${two(now.getDate())}/${two(now.getMonth() + 1)} ${two(now.getHours())}:${two(now.getMinutes())}`;
}

export function memoProblem(error: unknown): string {
  if (error instanceof NetworkError) return 'No hay conexión con Memo. La mezcla sigue acá: probá de nuevo o descargala.';
  if (error instanceof ApiError) {
    if (error.code === 'conflict') return 'Esa canción ya tiene 10 audios. Borrá alguno en Memo y probá de nuevo.';
    if (error.code === 'too_large') return 'El audio pesa más de 100 MB. Probá con MP3.';
    if (error.code === 'locked') return 'La carpeta de esa canción está bloqueada. Abrila en Memo y volvé.';
    if (error.code === 'not_found') return 'No encontramos esa canción en Memo.';
  }
  return 'Memo no pudo guardar el audio. Probá de nuevo.';
}
