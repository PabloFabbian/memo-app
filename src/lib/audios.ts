import { normalize } from './text';

export const AUDIO_MAX_COUNT = 10;
export const AUDIO_NAME_MAX = 60;
export const MAIN_AUDIO_NAME = 'Canción';

export interface NoteAudio {
  id: number;
  name: string;
  seconds: number | null;
  size: number | null;
}

export interface StoredAudio {
  id: number;
  name: string;
  seconds: number | null;
  size: number;
  mime: string;
  fileId: string | null;
}

export function cleanAudioName(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, AUDIO_NAME_MAX).trim() : '';
}

export function parseAudios(value: unknown): StoredAudio[] {
  let raw = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const list: StoredAudio[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const id = typeof o.id === 'number' && Number.isInteger(o.id) && o.id > 0 ? o.id : null;
    if (id === null || seen.has(id)) continue;
    seen.add(id);
    list.push({
      id,
      name: cleanAudioName(o.name),
      seconds: typeof o.seconds === 'number' && Number.isFinite(o.seconds) ? o.seconds : null,
      size: typeof o.size === 'number' && Number.isFinite(o.size) && o.size > 0 ? o.size : 0,
      mime: typeof o.mime === 'string' ? o.mime : '',
      fileId: typeof o.fileId === 'string' && o.fileId ? o.fileId : null,
    });
  }
  return list;
}

export const isMainAudio = (name: string): boolean => normalize(cleanAudioName(name)) === 'cancion';

export const publicAudio = (audio: StoredAudio): NoteAudio => ({ id: audio.id, name: audio.name, seconds: audio.seconds, size: audio.size > 0 ? audio.size : null });

export const audioBlobKind = (id: number): `audio:${number}` => `audio:${id}`;

export const audioLabel = (audio: { name: string }, index: number): string => audio.name || `Audio ${index + 1}`;

export const audioCount = (n: number): string => `${n} ${n === 1 ? 'audio' : 'audios'}`;

export const audioUrl = (noteId: number, audioId: number, version: string): string => `/api/audio/${noteId}?a=${audioId}&v=${encodeURIComponent(version)}`;
