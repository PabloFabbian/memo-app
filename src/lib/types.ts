import type { NoteAudio } from './audios';
import type { HabitDto } from './habit';
import type { SemanaDto } from './semana';
import type { LinkPreview } from './linkmeta';
import type { MetricPoint } from './redes';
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
  cover: string | null;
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
  audios: NoteAudio[];
  song: SongFields | null;
  link: LinkPreview | null;
  reflection: string;
  reviewed: boolean;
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

export type MetricDto = MetricPoint;

export interface GcalEventDto {
  id: string;
  title: string;
  start: string;
  end: string | null;
  allDay: boolean;
  place: string | null;
  link: string | null;
  color: string;
}

export interface LinkDto {
  anchor: string;
  note: NoteDto;
}

export interface PickDto {
  note: NoteDto;
  listKey: string;
  listName: string;
  color: string;
  doneAt: string | null;
}

export interface TodayDto {
  day: string;
  picks: PickDto[];
}

export interface HomeDto {
  session: NoteDto | null;
  goals: { done: number; total: number };
  lists: HomeList[];
  today: TodayDto;
  habit?: HabitDto | null;
  semana?: SemanaDto;
  onboarded?: boolean;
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

export interface GoalHistoryItem {
  noteId: number;
  body: string;
  listName: string;
  color: string;
  done: boolean;
}

export interface GoalHistoryDay {
  day: string;
  label: string;
  done: number;
  total: number;
  complete: boolean;
  items: GoalHistoryItem[];
}

export interface ObjetivosDto {
  lists: GoalListDto[];
  week: GoalDayDto[];
  streak: number;
  today: TodayDto;
  history: GoalHistoryDay[];
  completed: number;
}

export type GcalIssue = 'missing' | 'bad_key' | 'missing_calendar';
export type GcalErrorCode = 'network' | 'auth' | 'api_disabled' | 'not_found' | 'read_only' | 'rate_limit' | 'google_down' | 'unknown';
export type GcalAccess = 'owner' | 'writer' | 'reader' | 'freeBusyReader';

export interface GcalStatusDto {
  configured: boolean;
  issue: GcalIssue | null;
  email: string | null;
  calendarName: string | null;
  access: GcalAccess | null;
  push: boolean;
  pull: boolean;
  syncedAt: string | null;
  error: GcalErrorCode | null;
  toSend: number;
  pending: number;
  linked: number[];
  rev: number;
}

export interface GcalDto {
  status: GcalStatusDto;
  events: GcalEventDto[];
  calendarColor: string;
  noteColors: Record<string, string>;
}

export interface GcalSyncReportDto {
  ran: boolean;
  pulled: boolean;
  created: number;
  updated: number;
  removed: number;
  applied: number;
  skipped: number;
  error: GcalErrorCode | null;
}

export interface GcalSyncDto extends GcalDto {
  report: GcalSyncReportDto;
}

export interface GcalTestDto {
  ok: boolean;
  error: GcalErrorCode | null;
  calendarName: string | null;
  access: GcalAccess | null;
}

export type { ExpenseDto, GastosDto } from './gastos';

export interface RecapItem {
  id: number;
  body: string;
  day: string | null;
  later: boolean;
}

export interface RecapList {
  key: string;
  name: string;
  color: string;
  done: RecapItem[];
  pending: RecapItem[];
  doneTotal: number;
  summary: boolean;
}

export interface RecapEvent {
  id: number;
  day: string;
  time: string | null;
  title: string;
}

export interface RecapSong {
  id: number;
  day: string;
  title: string;
  hasAudio: boolean;
}

export interface RecapDay {
  day: string;
  done: number;
  events: number;
  songs: number;
}

export interface RecapTotals {
  done: number;
  pending: number;
  events: number;
  songs: number;
  entries: number;
}

export interface RecapStats {
  activeDays: number;
  bestStreak: number;
  bestDay: { day: string; score: number } | null;
}

export interface RecapPrevious {
  month: string;
  label: string;
  totals: RecapTotals;
  stats: RecapStats;
}

export interface RecapDto {
  month: string;
  label: string;
  first: string;
  last: string;
  totals: RecapTotals;
  stats: RecapStats;
  previous: RecapPrevious | null;
  days: RecapDay[];
  lists: RecapList[];
  events: RecapEvent[];
  songs: RecapSong[];
}
