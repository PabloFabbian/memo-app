import type { LinkPreview } from './linkmeta';
import type { SongFields } from './song';

export type Source = 'web' | 'telegram' | 'whatsapp';
export type FolderSource = 'none' | 'auto' | 'manual' | 'tag';

export interface FolderDto {
  id: number;
  parentId: number | null;
  key: string | null;
  name: string;
  color: string;
  position: number;
  count: number;
  hasPassword: boolean;
  locked: boolean;
}

export interface NoteDto {
  id: number;
  clientId: string;
  body: string;
  folderId: number | null;
  folderSource: FolderSource;
  source: Source;
  isTask: boolean;
  done: boolean;
  eventAt: string | null;
  eventHasTime: boolean;
  hasAudio: boolean;
  audioSeconds: number | null;
  song: SongFields | null;
  link: LinkPreview | null;
  createdAt: string;
  updatedAt: string;
}

export interface EntryDto {
  id: number;
  noteId: number;
  body: string;
  image: string | null;
  link: LinkPreview | null;
  createdAt: string;
  updatedAt: string;
}

export interface EntriesDto {
  note: NoteDto;
  entries: EntryDto[];
}

export interface NotesPage {
  notes: NoteDto[];
  next: string | null;
}

export type NoteFilter = 'tasks' | 'events';

export interface CreateResult {
  note: NoteDto | null;
  duplicate: boolean;
  hiddenIn: string | null;
}

export interface StatsDto {
  total: number;
  unfiled: number;
  pending: number;
}

export interface HomeList {
  key: string;
  folderId: number;
  name: string;
  color: string;
  done: number;
  total: number;
  items: NoteDto[];
}

export interface HomeDto {
  nextEvent: NoteDto | null;
  session: NoteDto | null;
  goals: { done: number; total: number };
  lists: HomeList[];
}

export interface ImportBatchDto {
  name: string;
  count: number;
  first: string;
  last: string;
}

export interface ImportsDto {
  batches: ImportBatchDto[];
  legacy: number;
}

export interface StateDto {
  folders: FolderDto[] | null;
  stats: StatsDto;
  scope: StatsDto | null;
  home: HomeDto;
  page: NotesPage | null;
}

export interface BandejaItem {
  note: NoteDto;
  suggestion: { folderId: number; confidence: number } | null;
}

export interface BandejaDto {
  total: number;
  items: BandejaItem[];
  today: NoteDto[];
}

export interface GoalListDto {
  key: string;
  folderId: number;
  name: string;
  color: string;
  done: number;
  total: number;
  items: NoteDto[];
}

export interface GoalDayDto {
  day: string;
  label: string;
  done: number;
  today: boolean;
}

export interface ObjetivosDto {
  lists: GoalListDto[];
  week: GoalDayDto[];
  streak: number;
}
