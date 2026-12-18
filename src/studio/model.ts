export interface Clip {
  id: string;
  recordingId: string;
  start: number;
  offset: number;
  duration: number;
  label: string;
}

export interface Track {
  id: string;
  name: string;
  volume: number;
  muted: boolean;
  solo: boolean;
  clips: Clip[];
}

export interface Project {
  id: string;
  name: string;
  number: number;
  bpm: number;
  tracks: Track[];
  memoNoteId: number | null;
  memoTitle: string;
  createdAt: number;
  updatedAt: number;
}

export interface RecordingInfo {
  id: string;
  projectId: string;
  sampleRate: number;
  frames: number;
  bucket: number;
  peaks: Uint8Array;
  createdAt: number;
}

export const DEFAULT_TRACK_NAMES = ['Guitarra', '2da guitarra', 'Voz principal', 'Coros', 'Percusión'] as const;
export const DEFAULT_NAME = 'Sin título';
export const DEFAULT_VOLUME = 70;
export const DEFAULT_BPM = 96;
export const BPM_MIN = 40;
export const BPM_MAX = 240;
export const TRACK_MAX = 9;

export function newId(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

export function newTrack(name: string): Track {
  return { id: newId(), name, volume: DEFAULT_VOLUME, muted: false, solo: false, clips: [] };
}

export function newProject(number: number, now: number = Date.now()): Project {
  return {
    id: newId(),
    name: DEFAULT_NAME,
    number,
    bpm: DEFAULT_BPM,
    tracks: DEFAULT_TRACK_NAMES.map(newTrack),
    memoNoteId: null,
    memoTitle: '',
    createdAt: now,
    updatedAt: now,
  };
}

export function cleanBpm(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_BPM;
  return Math.min(BPM_MAX, Math.max(BPM_MIN, Math.round(n)));
}

export function cleanName(value: unknown, fallback: string): string {
  const text = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
  return text || fallback;
}
