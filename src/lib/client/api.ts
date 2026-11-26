import type { CreateResult, FolderDto, HomeDto, ImportsDto, NoteDto, NoteFilter, NotesPage, StatsDto } from '../types';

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

export const fetchStats = (folder?: number | 'none' | null) =>
  request<StatsDto>(`/api/stats${folder === undefined || folder === null ? '' : `?folder=${folder}`}`);

export const fetchHome = () => request<HomeDto>('/api/home');

export const fetchFolders = () => request<{ folders: FolderDto[] }>('/api/folders').then((r) => r.folders);

export const postNote = (item: { clientId: string; body: string; folderId: number | null; createdAt: string }) =>
  request<CreateResult>('/api/notes', { method: 'POST', body: JSON.stringify(item) });

export const patchNote = (id: number, patch: Record<string, unknown>) =>
  request<{ note: NoteDto }>(`/api/notes/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }).then((r) => r.note);

export const removeNote = (id: number) => request<{ ok: true }>(`/api/notes/${id}`, { method: 'DELETE' });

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
