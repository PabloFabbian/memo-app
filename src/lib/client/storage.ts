import type { FolderDto, HomeDto, NoteDto, StatsDto } from '../types';
import { clearApiCache } from './offline';
import { overlay } from './ops';

export interface OutboxItem {
  clientId: string;
  body: string;
  folderId: number | null;
  createdAt: string;
}

const OUTBOX = 'mn_outbox';
const SNAP = 'mn_snap:';

export function readOutbox(): OutboxItem[] {
  try {
    const raw = localStorage.getItem(OUTBOX);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as OutboxItem[]).filter((i) => i && typeof i.clientId === 'string' && typeof i.body === 'string') : [];
  } catch {
    return [];
  }
}

export function writeOutbox(items: OutboxItem[]): void {
  try {
    localStorage.setItem(OUTBOX, JSON.stringify(items));
  } catch {}
}

export interface Snapshot {
  folders: FolderDto[];
  notes: NoteDto[];
  next: string | null;
  stats?: StatsDto;
  scope?: StatsDto;
  home?: HomeDto;
}

export function saveSnapshot(key: string, snap: Snapshot): void {
  try {
    localStorage.setItem(SNAP + key, JSON.stringify({ ...snap, notes: snap.notes.slice(0, 60) }));
  } catch {}
}

export function readSnapshot(key: string): Snapshot | null {
  try {
    const raw = localStorage.getItem(SNAP + key);
    return raw ? overlay(JSON.parse(raw) as Snapshot) : null;
  } catch {
    return null;
  }
}

export function clearSnapshots(): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith(SNAP)) localStorage.removeItem(k);
  } catch {}
}

export async function clearPageCache(): Promise<void> {
  await clearApiCache();
  try {
    if (typeof caches === 'undefined') return;
    await caches.delete('mn-pages-v2');
    const cache = await caches.open('mn-pages-v2');
    await cache.add('/offline.html');
  } catch {}
}

export function newClientId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return `web:${crypto.randomUUID()}`;
  return `web:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}
