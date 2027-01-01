import { leadingChords } from './chords';
import { stripMarks } from './format';

export interface SongFields {
  title: string;
  lyrics: string;
  chords: string;
  rating?: number;
  fret?: number;
  about?: string;
  studio?: string;
  cover?: string;
}

export interface SongDraft {
  title: string;
  chords: string;
  lyrics: string;
  about: string;
}

export const SONG_MAX = { title: 120, chords: 2000, lyrics: 16000, about: 1200, studio: 400 } as const;
export const SONG_RATING_MAX = 7;
export const SONG_FRET_MAX = 24;
export const AUDIO_DIRECT_MAX_BYTES = 4 * 1024 * 1024;
export const AUDIO_PART_BYTES = 3 * 1024 * 1024;
export const AUDIO_MAX_BYTES = 100 * 1024 * 1024;
export const AUDIO_MAX_LABEL = '100 MB';
export const AUDIO_READ_BYTES = 3 * 1024 * 1024;
export const AUDIO_MAX_PARTS = Math.ceil(AUDIO_MAX_BYTES / AUDIO_PART_BYTES) + 1;
export const AUDIO_UPLOAD_ID = /^[A-Za-z0-9_-]{8,64}$/;

const TITLE_GUESS_MAX = 80;
const unixLines = (text: string) => text.replace(/\r\n?/g, '\n');

function boundedInt(value: unknown, max: number): number {
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value.trim()) : value;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= max ? n : 0;
}

export const cleanRating = (value: unknown): number => boundedInt(value, SONG_RATING_MAX);
export const cleanFret = (value: unknown): number => boundedInt(value, SONG_FRET_MAX);

const STUDIO_URL = /^https?:\/\/[^\s<>"']+$/i;
const COVER_STAMP = /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/;

export function cleanStudio(value: unknown): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  return raw.length <= SONG_MAX.studio && STUDIO_URL.test(raw) ? raw : '';
}

export const songCoverUrl = (noteId: number, cover: string): string => `/api/notes/${noteId}/image?v=${encodeURIComponent(cover)}`;

export function cleanSong(input: { title?: unknown; lyrics?: unknown; chords?: unknown; rating?: unknown; fret?: unknown; about?: unknown; studio?: unknown; cover?: unknown }): SongFields {
  const text = (value: unknown, max: number) => (typeof value === 'string' ? unixLines(value).trim().slice(0, max) : '');
  const rating = cleanRating(input.rating);
  const fret = cleanFret(input.fret);
  const about = text(input.about, SONG_MAX.about);
  const studio = cleanStudio(input.studio);
  const cover = typeof input.cover === 'string' && COVER_STAMP.test(input.cover) ? input.cover : '';
  return {
    title: text(input.title, SONG_MAX.title).replace(/\s*\n\s*/g, ' '),
    chords: text(input.chords, SONG_MAX.chords),
    lyrics: text(input.lyrics, SONG_MAX.lyrics),
    ...(rating > 0 ? { rating } : {}),
    ...(fret > 0 ? { fret } : {}),
    ...(about ? { about } : {}),
    ...(studio ? { studio } : {}),
    ...(cover ? { cover } : {}),
  };
}

export const isEmptySong = (song: SongFields): boolean => !song.title && !song.chords && !song.lyrics;

export function composeSong(song: SongFields): string {
  return [song.title, song.chords, song.lyrics].filter(Boolean).join('\n\n');
}

function chordsOnly(line: string): string | null {
  const split = leadingChords(line.trim());
  return split && split.rest === '' ? split.chords.join(' ') : null;
}

export function songFromBody(body: string): SongFields {
  const text = unixLines(body).trim();
  if (!text) return { title: '', chords: '', lyrics: '' };

  const lead = leadingChords(text);
  if (lead) {
    const [first = '', ...more] = lead.rest.split('\n');
    const head = first.trim();
    if (head && head.length <= TITLE_GUESS_MAX) return cleanSong({ title: head, chords: lead.chords.join(' '), lyrics: more.join('\n') });
    return cleanSong({ title: '', chords: lead.chords.join(' '), lyrics: lead.rest });
  }

  const [first = '', ...tail] = text.split('\n');
  const head = first.trim();
  if (head.length > TITLE_GUESS_MAX) return cleanSong({ title: '', chords: '', lyrics: text });
  const rest = tail.join('\n').trim();
  const [second = '', ...after] = rest.split('\n');
  const asChords = second ? chordsOnly(second) : null;
  if (asChords) return cleanSong({ title: head, chords: asChords, lyrics: after.join('\n') });
  return cleanSong({ title: head, chords: '', lyrics: rest });
}

export function songOfNote(note: { body: string; song: SongFields | null }): SongFields {
  return note.song ?? songFromBody(note.body);
}

export type ChordCell = { kind: 'chord'; text: string } | { kind: 'repeat'; times: number };

const REPEAT = /^\(?(?:[xX×](\d{1,2})|(\d{1,2})[xX×])\)?$/;

export function repeatOf(token: string): number | null {
  const m = token.match(REPEAT);
  const times = m ? Number(m[1] ?? m[2]) : 0;
  return times >= 2 ? times : null;
}

const tightRepeats = (line: string) => line.replace(/\(\s*(?:[xX×]\s*(\d{1,2})|(\d{1,2})\s*[xX×])\s*\)/g, (_all, a, b) => `(x${a ?? b})`);

export function chordCells(text: string): ChordCell[][] {
  return unixLines(text)
    .split('\n')
    .map((line) =>
      tightRepeats(line)
        .split(/[\s,;]+/)
        .filter((token) => token && !/^[-–|/]+$/.test(token))
        .map((token): ChordCell => {
          const times = repeatOf(token);
          return times === null ? { kind: 'chord', text: token } : { kind: 'repeat', times };
        }),
    )
    .filter((row) => row.length > 0);
}

export function chordRows(text: string): string[][] {
  return chordCells(text)
    .map((row) => row.flatMap((cell) => (cell.kind === 'chord' ? [cell.text] : [])))
    .filter((row) => row.length > 0);
}

export function songTitle(fields: SongFields, index: number): string {
  const lyric = stripMarks(fields.lyrics.split('\n')[0]).trim();
  const chords = chordRows(fields.chords).flat();
  return fields.title || (lyric.length > 44 ? `${lyric.slice(0, 43)}…` : lyric) || chords.slice(0, 4).join(' ') || `Sin nombre ${index + 1}`;
}

export const SONG_ORDERS = ['recientes', 'antiguas', 'titulo', 'titulo-desc', 'mejores', 'peores', 'traste', 'traste-desc', 'manual'] as const;
export type SongOrder = (typeof SONG_ORDERS)[number];
export const SONG_ORDER_DEFAULT: SongOrder = 'recientes';

export const isSongOrder = (value: unknown): value is SongOrder => typeof value === 'string' && (SONG_ORDERS as readonly string[]).includes(value);

export interface SongSortKey {
  title: string;
  rating: number;
  fret: number;
  position: number;
  rank?: number;
}

const collator = new Intl.Collator('es', { sensitivity: 'base', numeric: true });

const byPosition = (a: SongSortKey, b: SongSortKey) => a.position - b.position;

function byValue(pick: (song: SongSortKey) => number, direction: 1 | -1) {
  return (a: SongSortKey, b: SongSortKey) => {
    const x = pick(a);
    const y = pick(b);
    if (x === y) return byPosition(a, b);
    if (x === 0) return 1;
    if (y === 0) return -1;
    return (x - y) * direction;
  };
}

const COMPARATORS: Record<SongOrder, (a: SongSortKey, b: SongSortKey) => number> = {
  recientes: byPosition,
  antiguas: (a, b) => byPosition(b, a),
  titulo: (a, b) => collator.compare(a.title, b.title) || byPosition(a, b),
  'titulo-desc': (a, b) => collator.compare(b.title, a.title) || byPosition(a, b),
  mejores: byValue((s) => s.rating, -1),
  peores: byValue((s) => s.rating, 1),
  traste: byValue((s) => s.fret, 1),
  'traste-desc': byValue((s) => s.fret, -1),
  manual: (a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || byPosition(a, b),
};

export const SWIPE_MIN_DISTANCE = 64;
export const SWIPE_MAX_MS = 900;
export const SWIPE_RATIO = 1.6;

export type SwipeDirection = 'next' | 'prev';

export function swipeOf(dx: number, dy: number, ms: number): SwipeDirection | null {
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(ms)) return null;
  if (ms > SWIPE_MAX_MS || Math.abs(dx) < SWIPE_MIN_DISTANCE || Math.abs(dx) < Math.abs(dy) * SWIPE_RATIO) return null;
  return dx < 0 ? 'next' : 'prev';
}

export function neighbour<T extends { id: number }>(items: readonly T[], currentId: number | null, direction: SwipeDirection): T | null {
  if (items.length === 0) return null;
  const at = items.findIndex((item) => item.id === currentId);
  if (at < 0) return direction === 'next' ? items[0] : items[items.length - 1];
  return items[at + (direction === 'next' ? 1 : -1)] ?? null;
}

export const sortSongs = <T extends SongSortKey>(songs: readonly T[], order: SongOrder): T[] => [...songs].sort(COMPARATORS[order]);

export function parseSong(value: unknown): SongFields | null {
  let raw = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return cleanSong(raw as Record<string, unknown>);
}
