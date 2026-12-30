import { AUDIO_DIRECT_MAX_BYTES, AUDIO_PART_BYTES, type SongFields } from '../song';
import type { AiStatus } from '../ai';
import { markStale, recall, remember } from './offline';
import { overlay, queueOffline } from './ops';
import type { AlbumDto } from '../albums';
import type { BoardDto, TileInput } from '../boards';
import type { ConsultaDto, ConsultaEventDto } from '../consultas';
import type { ExpenseInput, GastosDto } from '../gastos';
import type { HabitDto, HabitMode } from '../habit';
import type { SemanaActivity, SemanaDto } from '../semana';
import type { SemanaShare } from '../semanaShare';
import type { ReminderDto } from '../reminders';
import type { BriefDto, BriefJobDto, DocBrief, DocDto, DocPatch, DocSummary, PromptTemplateDto } from '../proyectos';
import type { EventEdit } from '../events';
import type { CreateResult, EntriesDto, EntryDto, GcalDto, GcalEventDto, GcalSyncDto, GcalTestDto, LinkDto, MetricDto, ObjetivosDto, FolderDto, ImportsDto, NoteDto, NoteFilter, NotesPage, RecapDto, StateDto, TodayDto } from '../types';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}

export class NetworkError extends Error {}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const read = !init?.method || init.method === 'GET';
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) } });
  } catch {
    if (read) {
      const saved = await recall(url);
      if (saved !== undefined) {
        markStale(true);
        return overlay(saved) as T;
      }
    } else {
      const queued = await queueOffline(init?.method ?? '', url, typeof init?.body === 'string' ? init.body : null);
      if (queued !== undefined) return queued as T;
    }
    throw new NetworkError('network');
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.status === 401 && data.error === 'unauthorized') {
    window.location.href = '/login';
    throw new ApiError(401, 'unauthorized');
  }
  if (!res.ok) throw new ApiError(res.status, typeof data.error === 'string' ? data.error : 'error');
  if (read) {
    markStale(false);
    void remember(url, data);
  }
  return data as T;
}

export interface NotesQuery {
  folderId: number | null;
  unfiled?: boolean;
  filter: NoteFilter | null;
  q: string;
  cursor?: string | null;
  limit?: number;
}

export function fetchNotes(p: NotesQuery): Promise<NotesPage> {
  const sp = new URLSearchParams();
  if (p.unfiled) sp.set('folder', 'none');
  else if (p.folderId !== null) sp.set('folder', String(p.folderId));
  if (p.filter) sp.set('filter', p.filter);
  if (p.q) sp.set('q', p.q);
  if (p.cursor) sp.set('cursor', p.cursor);
  if (p.limit) sp.set('limit', String(p.limit));
  return request<NotesPage>(`/api/notes?${sp}`);
}

export interface StateQuery extends NotesQuery {
  notes: boolean;
  folders: boolean;
}

export function fetchState(p: StateQuery): Promise<StateDto> {
  const sp = new URLSearchParams();
  if (p.unfiled) sp.set('folder', 'none');
  else if (p.folderId !== null) sp.set('folder', String(p.folderId));
  if (p.filter) sp.set('filter', p.filter);
  if (p.q) sp.set('q', p.q);
  if (p.limit) sp.set('limit', String(p.limit));
  if (!p.notes) sp.set('notes', '0');
  if (!p.folders) sp.set('folders', '0');
  return request<StateDto>(`/api/state?${sp}`);
}

export const fetchObjetivos = () => request<ObjetivosDto>('/api/objetivos');

export const fetchResumen = (month?: string) => request<RecapDto>(month ? `/api/resumen?month=${month}` : '/api/resumen');

export const pickGoal = (noteId: number) => request<{ today: TodayDto }>('/api/picks', { method: 'POST', body: JSON.stringify({ noteId }) }).then((r) => r.today);

export const unpickGoal = (noteId: number) => request<{ today: TodayDto }>(`/api/picks/${noteId}`, { method: 'DELETE' }).then((r) => r.today);

export const fetchFolders = () => request<{ folders: FolderDto[] }>('/api/folders').then((r) => r.folders);

export const postNote = (item: { clientId: string; body: string; folderId: number | null; createdAt: string }) =>
  request<CreateResult>('/api/notes', { method: 'POST', body: JSON.stringify(item) });

export const patchNote = (id: number, patch: Record<string, unknown>) =>
  request<{ note: NoteDto }>(`/api/notes/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }).then((r) => r.note);

export const editEvent = (id: number, edit: EventEdit) =>
  request<{ note: NoteDto }>(`/api/notes/${id}/event`, { method: 'PATCH', body: JSON.stringify(edit) }).then((r) => r.note);

export const editGoogleEvent = (id: string, edit: EventEdit) =>
  request<{ event: GcalEventDto }>(`/api/gcal/events/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(edit) }).then((r) => r.event);

export const removeNote = (id: number) => request<{ ok: true }>(`/api/notes/${id}`, { method: 'DELETE' });

export const restoreNote = (id: number) => request<{ note: NoteDto }>(`/api/notes/${id}/restore`, { method: 'POST' }).then((r) => r.note);

export const postSong = (item: { clientId: string; folderId: number | null; createdAt: string; song: SongFields }) =>
  request<CreateResult>('/api/notes', { method: 'POST', body: JSON.stringify({ ...item, body: '' }) });

export const patchSong = (id: number, song: SongFields) => patchNote(id, { song });

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const uploadId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`).replace(/[^A-Za-z0-9_-]/g, '');

async function putAudioDirect(id: number, blob: Blob, seconds: number | null, name: string): Promise<NoteDto> {
  const params = new URLSearchParams();
  if (seconds !== null) params.set('seconds', String(Math.round(seconds)));
  if (name) params.set('name', name);
  const text = params.toString();
  const suffix = text ? `?${text}` : '';
  let res: Response;
  try {
    res = await fetch(`/api/notes/${id}/audio${suffix}`, {
      method: 'PUT',
      headers: { 'content-type': blob.type || 'audio/webm' },
      body: blob,
    });
  } catch {
    throw new NetworkError('network');
  }
  const data = (await res.json().catch(() => ({}))) as { note?: NoteDto; error?: string };
  if (res.status === 401) {
    window.location.href = '/login';
    throw new ApiError(401, 'unauthorized');
  }
  if (res.status === 413) throw new ApiError(413, 'too_large');
  if (!res.ok || !data.note) throw new ApiError(res.status, typeof data.error === 'string' ? data.error : 'error');
  return data.note;
}

async function putAudioPart(id: number, upload: string, index: number, chunk: Blob): Promise<void> {
  let last: Error = new NetworkError('network');
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt > 0) await pause(700 * attempt);
    let res: Response;
    try {
      res = await fetch(`/api/notes/${id}/audio/parts?upload=${upload}&part=${index}`, { method: 'PUT', headers: { 'content-type': 'application/octet-stream' }, body: chunk });
    } catch {
      last = new NetworkError('network');
      continue;
    }
    if (res.ok) return;
    if (res.status === 401) {
      window.location.href = '/login';
      throw new ApiError(401, 'unauthorized');
    }
    if (res.status === 413) throw new ApiError(413, 'too_large');
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    last = new ApiError(res.status, typeof data.error === 'string' ? data.error : 'error');
    if (res.status < 500) throw last;
  }
  throw last;
}

export async function putAudio(id: number, blob: Blob, seconds: number | null, name: string, onProgress?: (fraction: number) => void): Promise<NoteDto> {
  const mime = blob.type || 'audio/webm';
  if (blob.size <= AUDIO_DIRECT_MAX_BYTES) {
    const note = await putAudioDirect(id, blob, seconds, name);
    onProgress?.(1);
    return note;
  }
  const upload = uploadId();
  const parts = Math.ceil(blob.size / AUDIO_PART_BYTES);
  onProgress?.(0);
  for (let index = 0; index < parts; index += 1) {
    await putAudioPart(id, upload, index, blob.slice(index * AUDIO_PART_BYTES, (index + 1) * AUDIO_PART_BYTES, mime));
    onProgress?.((index + 1) / (parts + 1));
  }
  const done = await request<{ note: NoteDto }>(`/api/notes/${id}/audio/parts`, {
    method: 'POST',
    body: JSON.stringify({ upload, parts, size: blob.size, mime, seconds: seconds !== null ? Math.round(seconds) : null, name }),
  });
  onProgress?.(1);
  return done.note;
}

export const fetchPreview = (id: number, force = false) =>
  request<{ note: NoteDto }>(`/api/notes/${id}/preview`, { method: 'POST', body: JSON.stringify({ force }) }).then((r) => r.note);

export const patchLink = (id: number, link: { title: string; description: string; image?: string | null }, body?: string) =>
  patchNote(id, { link, ...(body !== undefined ? { body } : {}) });

export const deleteSongCover = (id: number) => request<{ note: NoteDto }>(`/api/notes/${id}/image`, { method: 'DELETE' }).then((r) => r.note);

export async function putImage(id: number, blob: Blob): Promise<NoteDto> {
  let res: Response;
  try {
    res = await fetch(`/api/notes/${id}/image`, { method: 'PUT', headers: { 'content-type': blob.type || 'image/jpeg' }, body: blob });
  } catch {
    throw new NetworkError('network');
  }
  const data = (await res.json().catch(() => ({}))) as { note?: NoteDto; error?: string };
  if (res.status === 401) {
    window.location.href = '/login';
    throw new ApiError(401, 'unauthorized');
  }
  if (res.status === 413) throw new ApiError(413, 'too_large');
  if (!res.ok || !data.note) throw new ApiError(res.status, typeof data.error === 'string' ? data.error : 'error');
  return data.note;
}

export const fetchEntries = (noteId: number) => request<EntriesDto>(`/api/notes/${noteId}/entries`);

export const fetchEntryCounts = (ids: number[]) =>
  request<{ counts: Record<string, number> }>(`/api/entries?ids=${ids.join(',')}`).then((r) => r.counts);

export const postEntry = (noteId: number, body: string, image?: { mime: string; data: string }) =>
  request<{ entry: EntryDto }>(`/api/notes/${noteId}/entries`, { method: 'POST', body: JSON.stringify({ body, ...(image ? { image } : {}) }) }).then((r) => r.entry);

export const patchEntry = (id: number, body: string) =>
  request<{ entry: EntryDto }>(`/api/entries/${id}`, { method: 'PATCH', body: JSON.stringify({ body }) }).then((r) => r.entry);

export const removeEntry = (id: number) => request<{ ok: true }>(`/api/entries/${id}`, { method: 'DELETE' });

export const restoreEntry = (id: number) => request<{ entry: EntryDto }>(`/api/entries/${id}/restore`, { method: 'POST' }).then((r) => r.entry);

export const fetchEntryPreview = (id: number, force = false) =>
  request<{ entry: EntryDto }>(`/api/entries/${id}/preview`, { method: 'POST', body: JSON.stringify({ force }) }).then((r) => r.entry);

export const deleteEntryImage = (id: number) => request<{ entry: EntryDto }>(`/api/entries/${id}/image`, { method: 'DELETE' }).then((r) => r.entry);

export async function putEntryImage(id: number, blob: Blob): Promise<EntryDto> {
  let res: Response;
  try {
    res = await fetch(`/api/entries/${id}/image`, { method: 'PUT', headers: { 'content-type': blob.type || 'image/jpeg' }, body: blob });
  } catch {
    throw new NetworkError('network');
  }
  const data = (await res.json().catch(() => ({}))) as { entry?: EntryDto; error?: string };
  if (res.status === 401) {
    window.location.href = '/login';
    throw new ApiError(401, 'unauthorized');
  }
  if (res.status === 413) throw new ApiError(413, 'too_large');
  if (!res.ok || !data.entry) throw new ApiError(res.status, typeof data.error === 'string' ? data.error : 'error');
  return data.entry;
}

export const renameAudio = (id: number, audioId: number, name: string) =>
  request<{ note: NoteDto }>(`/api/notes/${id}/audio`, { method: 'PATCH', body: JSON.stringify({ audio: audioId, name }) }).then((r) => r.note);

export const reorderAudios = (id: number, order: number[]) =>
  request<{ note: NoteDto }>(`/api/notes/${id}/audio`, { method: 'PATCH', body: JSON.stringify({ order }) }).then((r) => r.note);

export const deleteAudio = (id: number, audioId: number) => request<{ note: NoteDto }>(`/api/notes/${id}/audio?a=${audioId}`, { method: 'DELETE' }).then((r) => r.note);

export const createFolder = (body: { name: string; parentId: number | null; color: string | null; password: string | null }) =>
  request<{ folders: FolderDto[] }>('/api/folders', { method: 'POST', body: JSON.stringify(body) }).then((r) => r.folders);

export const updateFolder = (id: number, patch: Record<string, unknown>) =>
  request<{ folders: FolderDto[] }>(`/api/folders/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }).then((r) => r.folders);

export const reorderFolders = (ids: number[]) =>
  request<{ folders: FolderDto[] }>('/api/folders/order', { method: 'PUT', body: JSON.stringify({ ids }) }).then((r) => r.folders);

export const deleteFolder = (id: number) => request<{ folders: FolderDto[] }>(`/api/folders/${id}`, { method: 'DELETE' }).then((r) => r.folders);

export const unlockFolder = (id: number, password: string) =>
  request<{ ok: true }>(`/api/folders/${id}/unlock`, { method: 'POST', body: JSON.stringify({ password }) });

export const lockAll = () => request<{ ok: true }>('/api/lock', { method: 'POST' });

export const importItems = (items: { at: string; text: string; occ: number }[], batch: string) =>
  request<{ created: number; duplicates: number; hidden: number }>('/api/import', { method: 'POST', body: JSON.stringify({ items, batch }) });

export const fetchImports = () => request<ImportsDto>('/api/import');

export const deleteImports = (target: { batch: string } | { legacy: true }) =>
  request<{ deleted: number; skipped: number }>('/api/import', { method: 'DELETE', body: JSON.stringify(target) });

export const logout = () => request<{ ok: true }>('/api/auth', { method: 'DELETE' });

export const fetchGcal = () => request<GcalDto>('/api/gcal');

export const saveGcal = (patch: { push?: boolean; pull?: boolean; color?: string }) => request<GcalSyncDto>('/api/gcal', { method: 'POST', body: JSON.stringify(patch) });

export const syncGcal = () => request<GcalSyncDto>('/api/gcal/sync', { method: 'POST' });

export const testGcal = () => request<GcalTestDto>('/api/gcal/test', { method: 'POST' });

export const fetchMetrics = () => request<{ metrics: MetricDto[] }>('/api/redes/metrics').then((r) => r.metrics);

export const postMetric = (item: { platform: string; value: number; day?: string }) =>
  request<{ metrics: MetricDto[] }>('/api/redes/metrics', { method: 'POST', body: JSON.stringify(item) }).then((r) => r.metrics);

export const removeMetric = (id: number) => request<{ metrics: MetricDto[] }>(`/api/redes/metrics/${id}`, { method: 'DELETE' }).then((r) => r.metrics);

export const fetchDoc = (noteId: number) => request<{ note: NoteDto; doc: DocDto }>(`/api/notes/${noteId}/doc`);

export const saveDoc = (noteId: number, patch: DocPatch) =>
  request<{ doc: DocDto }>(`/api/notes/${noteId}/doc`, { method: 'PUT', body: JSON.stringify(patch) }).then((r) => r.doc);

export const fetchDocs = (folderId: number) => request<{ docs: DocSummary[] }>(`/api/docs?folder=${folderId}`).then((r) => r.docs);

export const fetchBriefs = (folderId: number) => request<{ docs: DocBrief[] }>(`/api/docs?folder=${folderId}&briefs=1`).then((r) => r.docs);

export const requestBrief = (noteId: number, input: { transcript: string; sideA: string; sideB: string; heldOn: string }) =>
  request<BriefDto>(`/api/notes/${noteId}/brief`, { method: 'POST', body: JSON.stringify(input) });

export const getSongOrder = () => request<{ ids: number[] }>('/api/musica/order').then((r) => r.ids);
export const putSongOrder = (ids: number[]) => request<{ ok: boolean }>('/api/musica/order', { method: 'PUT', body: JSON.stringify({ ids }) });
export const reorderGoals = (folderId: number, ids: number[]) => request<{ ok: boolean }>('/api/objetivos/order', { method: 'PUT', body: JSON.stringify({ folderId, ids }) });

export const startBriefJob = (noteId: number, transcript: string) => request<BriefJobDto>(`/api/notes/${noteId}/brief`, { method: 'POST', body: JSON.stringify({ auto: true, transcript }) });

export const fetchBriefJob = (noteId: number) => request<BriefJobDto>(`/api/notes/${noteId}/brief`);

export const fetchAi = () => request<AiStatus>('/api/ai');

export const fetchPromptTemplate = () => request<PromptTemplateDto>('/api/proyectos/prompt');

export const savePromptTemplate = (template: string) => request<PromptTemplateDto>('/api/proyectos/prompt', { method: 'PUT', body: JSON.stringify({ template }) });

export const getGastos = () => request<GastosDto>('/api/gastos');
export const addExpense = (input: Partial<ExpenseInput>) => request<GastosDto>('/api/gastos', { method: 'POST', body: JSON.stringify(input) });
export const saveExpense = (id: number, input: Partial<ExpenseInput> & { paid?: boolean }) => request<GastosDto>(`/api/gastos/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
export const removeExpense = (id: number) => request<GastosDto>(`/api/gastos/${id}`, { method: 'DELETE' });
export const saveIncome = (income: number | null) => request<GastosDto>('/api/gastos/income', { method: 'PUT', body: JSON.stringify({ income }) });

export const finishOnboarding = (input: { keep?: string[]; skip?: boolean }) => request<{ removed: string[] }>('/api/onboarding', { method: 'POST', body: JSON.stringify(input) });

export const getSemanaShare = () => request<{ share: SemanaShare | null }>('/api/semana/share');

export const saveSemanaShare = (input: { enabled?: boolean; names?: boolean; title?: string; regenerate?: boolean }) => request<{ share: SemanaShare | null }>('/api/semana/share', { method: 'PUT', body: JSON.stringify(input) });

export const getSemana = () => request<SemanaDto>('/api/semana');
export const saveSemana = (input: { grid?: string[]; activities?: SemanaActivity[] }) => request<SemanaDto>('/api/semana', { method: 'PUT', body: JSON.stringify(input) });

export const getBoard = (folderId: number) => request<BoardDto>(`/api/boards?folder=${folderId}`);
export const addBoardSection = (folderId: number, name: string) => request<BoardDto>('/api/boards/sections', { method: 'POST', body: JSON.stringify({ folderId, name }) });
export const renameBoardSection = (id: number, name: string) => request<BoardDto>(`/api/boards/sections/${id}`, { method: 'PATCH', body: JSON.stringify({ name }) });
export const removeBoardSection = (id: number) => request<BoardDto>(`/api/boards/sections/${id}`, { method: 'DELETE' });
export const addBoardTile = (input: Partial<TileInput> & { sectionId: number }) => request<BoardDto>('/api/boards/tiles', { method: 'POST', body: JSON.stringify(input) });
export const saveBoardTile = (id: number, input: Partial<TileInput> & { sectionId?: number }) => request<BoardDto>(`/api/boards/tiles/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
export const removeBoardTile = (id: number) => request<BoardDto>(`/api/boards/tiles/${id}`, { method: 'DELETE' });

export const saveHabit = (input: { start: string | null; name?: string; mode?: HabitMode }) => request<{ habit: HabitDto | null }>('/api/habit', { method: 'PUT', body: JSON.stringify(input) }).then((r) => r.habit);
export const markHabit = (day: string, marked: boolean) => request<{ habit: HabitDto | null }>('/api/habit/day', { method: 'PUT', body: JSON.stringify({ day, marked }) }).then((r) => r.habit);

export const getConsultas = (folder: number) => request<{ consultas: ConsultaDto[] }>(`/api/consultas?folder=${folder}`).then((r) => r.consultas);
export const addConsulta = (input: { folderId: number; scope: number; day?: string; title?: string; eventRef?: string; noteIds?: number[] }) =>
  request<{ consultas: ConsultaDto[] }>('/api/consultas', { method: 'POST', body: JSON.stringify(input) }).then((r) => r.consultas);
export const saveConsulta = (id: number, folder: number, input: { day?: string; title?: string; eventRef?: string }) =>
  request<{ consultas: ConsultaDto[] }>(`/api/consultas/${id}?folder=${folder}`, { method: 'PATCH', body: JSON.stringify(input) }).then((r) => r.consultas);
export const removeConsulta = (id: number, folder: number) => request<{ consultas: ConsultaDto[] }>(`/api/consultas/${id}?folder=${folder}`, { method: 'DELETE' }).then((r) => r.consultas);
export const answerConsulta = (noteId: number, folder: number, answer: string) =>
  request<{ consultas: ConsultaDto[] }>(`/api/consultas/items/${noteId}?folder=${folder}`, { method: 'PUT', body: JSON.stringify({ answer }) }).then((r) => r.consultas);
export const releaseConsulta = (noteId: number, folder: number) => request<{ consultas: ConsultaDto[] }>(`/api/consultas/items/${noteId}?folder=${folder}`, { method: 'DELETE' }).then((r) => r.consultas);
export const getConsultaEvents = (day: string) => request<{ events: ConsultaEventDto[] }>(`/api/consultas/events?day=${day}`).then((r) => r.events);

export const getAlbums = () => request<{ albums: AlbumDto[] }>('/api/albums').then((r) => r.albums);
export const addAlbum = (input: { name: string; description?: string }) => request<{ albums: AlbumDto[] }>('/api/albums', { method: 'POST', body: JSON.stringify(input) }).then((r) => r.albums);
export const saveAlbum = (id: number, input: { name?: string; description?: string }) => request<{ albums: AlbumDto[] }>(`/api/albums/${id}`, { method: 'PATCH', body: JSON.stringify(input) }).then((r) => r.albums);
export const removeAlbum = (id: number) => request<{ albums: AlbumDto[] }>(`/api/albums/${id}`, { method: 'DELETE' }).then((r) => r.albums);
export const putAlbumSongs = (id: number, noteIds: number[]) => request<{ albums: AlbumDto[] }>(`/api/albums/${id}/songs`, { method: 'PUT', body: JSON.stringify({ noteIds }) }).then((r) => r.albums);
export const putSongAlbum = (noteId: number, albumId: number | null) => request<{ albums: AlbumDto[] }>(`/api/albums/songs/${noteId}`, { method: 'PUT', body: JSON.stringify({ albumId }) }).then((r) => r.albums);
export const deleteAlbumImage = (id: number) => request<{ albums: AlbumDto[] }>(`/api/albums/${id}/image`, { method: 'DELETE' }).then((r) => r.albums);

export async function putAlbumImage(id: number, blob: Blob): Promise<AlbumDto[]> {
  let res: Response;
  try {
    res = await fetch(`/api/albums/${id}/image`, { method: 'PUT', headers: { 'content-type': blob.type || 'image/jpeg' }, body: blob });
  } catch {
    throw new NetworkError('network');
  }
  const data = (await res.json().catch(() => ({}))) as { albums?: AlbumDto[]; error?: string };
  if (res.status === 401) {
    window.location.href = '/login';
    throw new ApiError(401, 'unauthorized');
  }
  if (res.status === 413) throw new ApiError(413, 'too_large');
  if (!res.ok || !data.albums) throw new ApiError(res.status, typeof data.error === 'string' ? data.error : 'error');
  return data.albums;
}

export const fetchLinks = () => request<{ links: LinkDto[] }>('/api/links').then((r) => r.links);

export const linkNote = (anchor: string, noteId: number) => request<{ links: LinkDto[] }>('/api/links', { method: 'POST', body: JSON.stringify({ anchor, noteId }) }).then((r) => r.links);

export const unlinkNote = (anchor: string, noteId: number) => request<{ links: LinkDto[] }>('/api/links', { method: 'DELETE', body: JSON.stringify({ anchor, noteId }) }).then((r) => r.links);

export const fetchReminders = () => request<{ reminders: ReminderDto[] }>('/api/reminders').then((r) => r.reminders);
export const saveReminder = (noteId: number, at: string) => request<{ reminders: ReminderDto[] }>(`/api/notes/${noteId}/reminder`, { method: 'PUT', body: JSON.stringify({ at }) }).then((r) => r.reminders);
export const clearReminder = (noteId: number) => request<{ reminders: ReminderDto[] }>(`/api/notes/${noteId}/reminder`, { method: 'DELETE' }).then((r) => r.reminders);

export const fetchPush = () => request<{ configured: boolean; publicKey: string | null }>('/api/push');
export const savePushSubscription = (subscription: PushSubscriptionJSON) => request<{ ok: true }>('/api/push', { method: 'PUT', body: JSON.stringify(subscription) });
export const dropPushSubscription = (endpoint: string) => request<{ ok: true }>('/api/push', { method: 'DELETE', body: JSON.stringify({ endpoint }) });
