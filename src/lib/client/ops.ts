import type { NoteDto } from '../types';

const KEY = 'mn_ops';
const API_CACHE = 'mn-api-v1';
const NOTE_ID = /^\/api\/notes\/(\d+)$/;
const PATCH_KEYS = ['body', 'done', 'isTask', 'folderId', 'song', 'reflection', 'reviewed'] as const;

export interface Op {
  id: string;
  method: 'PATCH' | 'PUT' | 'DELETE';
  url: string;
  body: string | null;
  at: number;
}

const seen = new Map<number, NoteDto>();

const isNote = (v: unknown): v is NoteDto => {
  if (v === null || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return typeof r.id === 'number' && typeof r.body === 'string' && 'folderId' in r && 'isTask' in r && 'done' in r;
};

export function readOps(): Op[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as Op[]).filter((o) => o && typeof o.id === 'string' && typeof o.url === 'string') : [];
  } catch {
    return [];
  }
}

function writeOps(ops: Op[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(ops));
  } catch {}
}

export const pendingOps = (): number => readOps().length;

export function indexNotes(data: unknown, depth = 0): void {
  if (depth > 10 || data === null || typeof data !== 'object') return;
  if (Array.isArray(data)) {
    for (const item of data) indexNotes(item, depth + 1);
    return;
  }
  if (isNote(data)) {
    if (seen.size > 3000) seen.clear();
    seen.set(data.id, data);
  }
  for (const value of Object.values(data as Record<string, unknown>)) if (value !== null && typeof value === 'object') indexNotes(value, depth + 1);
}

async function findNote(id: number): Promise<NoteDto | undefined> {
  const hit = seen.get(id);
  if (hit) return hit;
  try {
    const cache = await caches.open(API_CACHE);
    for (const key of await cache.keys()) {
      const res = await cache.match(key);
      if (!res) continue;
      indexNotes(await res.json());
      const found = seen.get(id);
      if (found) return found;
    }
  } catch {}
  return undefined;
}

const parse = (body: string | null): Record<string, unknown> => {
  try {
    const value: unknown = body ? JSON.parse(body) : {};
    return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

function merge(note: NoteDto, patch: Record<string, unknown>): NoteDto {
  const next: Record<string, unknown> = { ...note };
  for (const k of PATCH_KEYS) if (k in patch) next[k] = k === 'song' && patch.song && note.song ? { ...note.song, ...(patch.song as object) } : patch[k];
  if (patch.isTask === false) next.done = false;
  return next as unknown as NoteDto;
}

const noteIdOf = (url: string): number | null => {
  const m = NOTE_ID.exec(url.split('?')[0]);
  return m ? Number(m[1]) : null;
};

export function queueable(method: string, url: string): boolean {
  const path = url.split('?')[0];
  if (method === 'PATCH' || method === 'DELETE') return NOTE_ID.test(path);
  return method === 'PUT' && (path === '/api/objetivos/order' || path === '/api/musica/order');
}

export async function queueOffline(method: string, url: string, body: string | null): Promise<unknown | undefined> {
  if (!queueable(method, url) || typeof localStorage === 'undefined') return undefined;
  const id = noteIdOf(url);
  let result: unknown = { ok: true };
  if (method === 'PATCH') {
    const base = id === null ? undefined : await findNote(id);
    if (!base) return undefined;
    const current = applyToNote(base, readOps());
    result = { note: merge(current, parse(body)) };
    seen.set(id as number, (result as { note: NoteDto }).note);
  }
  const op: Op = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`, method: method as Op['method'], url, body, at: Date.now() };
  writeOps([...readOps(), op]);
  return result;
}

function applyToNote(note: NoteDto, ops: readonly Op[]): NoteDto {
  let next = note;
  for (const op of ops) if (op.method === 'PATCH' && noteIdOf(op.url) === note.id) next = merge(next, parse(op.body));
  return next;
}

function overlayNode(node: unknown, patches: ReadonlyMap<number, Record<string, unknown>[]>, gone: ReadonlySet<number>, depth: number): unknown {
  if (depth > 12 || node === null || typeof node !== 'object') return node;
  if (Array.isArray(node)) {
    const out: unknown[] = [];
    for (const item of node) {
      if (isNote(item) && gone.has(item.id)) continue;
      out.push(overlayNode(item, patches, gone, depth + 1));
    }
    return out;
  }
  const rec = node as Record<string, unknown>;
  if (isNote(rec)) {
    let next: NoteDto = rec;
    for (const p of patches.get(rec.id) ?? []) next = merge(next, p);
    return { ...next };
  }
  for (const [k, v] of Object.entries(rec)) if (v !== null && typeof v === 'object') rec[k] = overlayNode(v, patches, gone, depth + 1);
  if (Array.isArray(rec.items) && typeof rec.done === 'number' && typeof rec.total === 'number' && rec.items.every(isNote)) {
    rec.done = (rec.items as NoteDto[]).filter((n) => n.done).length;
    rec.total = rec.items.length;
  }
  return rec;
}

export function overlay<T>(data: T): T {
  const ops = readOps();
  if (ops.length === 0) return data;
  const patches = new Map<number, Record<string, unknown>[]>();
  const gone = new Set<number>();
  for (const op of ops) {
    const id = noteIdOf(op.url);
    if (id === null) continue;
    if (op.method === 'DELETE') gone.add(id);
    else if (op.method === 'PATCH') patches.set(id, [...(patches.get(id) ?? []), parse(op.body)]);
  }
  return overlayNode(data, patches, gone, 0) as T;
}

let flushing = false;

export async function flushOps(): Promise<{ sent: number; left: number }> {
  if (flushing) return { sent: 0, left: pendingOps() };
  flushing = true;
  let sent = 0;
  try {
    for (const op of readOps()) {
      let res: Response;
      try {
        res = await fetch(op.url, { method: op.method, headers: { 'content-type': 'application/json' }, body: op.body });
      } catch {
        break;
      }
      if (res.status === 401 || res.status >= 500) break;
      writeOps(readOps().filter((o) => o.id !== op.id));
      sent += 1;
    }
  } finally {
    flushing = false;
  }
  return { sent, left: pendingOps() };
}
