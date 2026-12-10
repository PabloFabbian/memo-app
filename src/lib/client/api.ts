import { AUDIO_DIRECT_MAX_BYTES, AUDIO_PART_BYTES, type SongFields } from '../song';
import type { ExpenseInput, GastosDto } from '../gastos';
import type { BriefDto, DocBrief, DocDto, DocPatch, DocSummary, PromptTemplateDto } from '../proyectos';
import type { EventEdit } from '../events';
import type { CreateResult, EntriesDto, EntryDto, GcalDto, GcalEventDto, GcalSyncDto, GcalTestDto, LinkDto, MetricDto, ObjetivosDto, FolderDto, ImportsDto, NoteDto, NoteFilter, NotesPage, StateDto, TodayDto } from '../types';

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
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) } });
  } catch {
    throw new NetworkError('network');
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.status === 401 && data.error === 'unauthorized') {
    window.location.href = '/login';
    throw new ApiError(401, 'unauthorized');
  }
  if (!res.ok) throw new ApiError(res.status, typeof data.error === 'string' ? data.error : 'error');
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

export const fetchPromptTemplate = () => request<PromptTemplateDto>('/api/proyectos/prompt');

export const savePromptTemplate = (template: string) => request<PromptTemplateDto>('/api/proyectos/prompt', { method: 'PUT', body: JSON.stringify({ template }) });

export const getGastos = () => request<GastosDto>('/api/gastos');
export const addExpense = (input: Partial<ExpenseInput>) => request<GastosDto>('/api/gastos', { method: 'POST', body: JSON.stringify(input) });
export const saveExpense = (id: number, input: Partial<ExpenseInput>) => request<GastosDto>(`/api/gastos/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
export const removeExpense = (id: number) => request<GastosDto>(`/api/gastos/${id}`, { method: 'DELETE' });
export const saveIncome = (income: number | null) => request<GastosDto>('/api/gastos/income', { method: 'PUT', body: JSON.stringify({ income }) });

export const fetchLinks = () => request<{ links: LinkDto[] }>('/api/links').then((r) => r.links);

export const linkNote = (anchor: string, noteId: number) => request<{ links: LinkDto[] }>('/api/links', { method: 'POST', body: JSON.stringify({ anchor, noteId }) }).then((r) => r.links);

export const unlinkNote = (anchor: string, noteId: number) => request<{ links: LinkDto[] }>('/api/links', { method: 'DELETE', body: JSON.stringify({ anchor, noteId }) }).then((r) => r.links);
