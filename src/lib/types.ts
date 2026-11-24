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
  createdAt: string;
  updatedAt: string;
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

export interface HomeDto {
  nextEvent: NoteDto | null;
  session: NoteDto | null;
  goals: { done: number; total: number };
}
