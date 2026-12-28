import { audioUrl } from '../audios';
import { songCoverUrl } from '../song';

export const MEDIA_CACHE = 'mn-media-v1';
const IMAGE = /^\/api\/(notes|albums|entries)\/\d+\/image\?v=[^"\s]+$/;
const STATE_KEY = 'mn_offline';

export interface OfflineState {
  at: string | null;
  total: number;
  have: number;
  failed: number;
  bytes: number | null;
  running: boolean;
}

interface Connection {
  type?: string;
  saveData?: boolean;
}

export function findMedia(data: unknown, out: Set<string>, depth = 0): void {
  if (depth > 12 || data === null || typeof data !== 'object') return;
  if (Array.isArray(data)) {
    for (const item of data) findMedia(item, out, depth + 1);
    return;
  }
  const rec = data as Record<string, unknown>;
  if (typeof rec.id === 'number' && typeof rec.updatedAt === 'string' && Array.isArray(rec.audios)) {
    for (const a of rec.audios as unknown[]) {
      const id = a && typeof a === 'object' ? (a as { id?: unknown }).id : undefined;
      if (typeof id === 'number') out.add(audioUrl(rec.id, id, rec.updatedAt));
    }
  }
  if (typeof rec.id === 'number' && rec.song && typeof rec.song === 'object') {
    const cover = (rec.song as { cover?: unknown }).cover;
    if (typeof cover === 'string' && cover) out.add(songCoverUrl(rec.id, cover));
  }
  for (const value of Object.values(rec)) {
    if (typeof value === 'string') {
      if (value.charCodeAt(0) === 47 && IMAGE.test(value)) out.add(value);
    } else findMedia(value, out, depth + 1);
  }
}
export function readOfflineState(): OfflineState {
  const idle: OfflineState = { at: null, total: 0, have: 0, failed: 0, bytes: null, running: false };
  try {
    const raw = localStorage.getItem(STATE_KEY);
    return raw ? { ...idle, ...(JSON.parse(raw) as Partial<OfflineState>), running: false } : idle;
  } catch {
    return idle;
  }
}

const listeners = new Set<(s: OfflineState) => void>();
let current: OfflineState | null = null;

export const offlineState = (): OfflineState => current ?? (current = readOfflineState());

export function setOfflineState(patch: Partial<OfflineState>): void {
  current = { ...offlineState(), ...patch };
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify({ ...current, running: false }));
  } catch {}
  listeners.forEach((l) => l(current as OfflineState));
}

export function onOfflineState(listener: (s: OfflineState) => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function storageUsage(): Promise<number | null> {
  try {
    const est = await navigator.storage?.estimate?.();
    return est?.usage ?? null;
  } catch {
    return null;
  }
}

export async function keepStorage(): Promise<void> {
  try {
    await navigator.storage?.persist?.();
  } catch {}
}

export function metered(): boolean {
  const c = (navigator as unknown as { connection?: Connection }).connection;
  return c?.type === 'cellular' || c?.saveData === true;
}

const norm = (u: string): string => {
  const x = new URL(u, location.origin);
  return x.pathname + x.search;
};

export async function syncMedia(rawUrls: ReadonlySet<string>, opts: { force: boolean; prune: boolean; pause?: () => Promise<void> }): Promise<{ have: number; failed: number; skipped: boolean }> {
  if (typeof caches === 'undefined') return { have: 0, failed: 0, skipped: true };
  const urls = new Set([...rawUrls].map(norm));
  const cache = await caches.open(MEDIA_CACHE);
  const held = new Set((await cache.keys()).map((r) => norm(r.url)));
  const missing = [...urls].filter((u) => !held.has(u));
  let failed = 0;
  let skipped = false;
  const downloading = missing.length > 0 && !opts.force && metered();
  if (downloading) skipped = true;
  else {
    const queue = [...missing];
    const worker = async () => {
      for (let u = queue.shift(); u !== undefined; u = queue.shift()) {
        if (navigator.onLine === false) {
          failed += 1;
          continue;
        }
        try {
          await opts.pause?.();
          const res = await fetch(u, { credentials: 'same-origin' });
          if (res.status === 200) await cache.put(u, res);
          else if (res.status !== 404 && res.status !== 403) failed += 1;
        } catch {
          failed += 1;
        }
      }
    };
    await Promise.all([worker(), worker()]);
  }
  if (opts.prune && failed === 0 && !skipped) {
    for (const r of await cache.keys()) if (!urls.has(norm(r.url))) await cache.delete(r);
  }
  const now = new Set((await cache.keys()).map((r) => norm(r.url)));
  let have = 0;
  for (const u of urls) if (now.has(u)) have += 1;
  return { have, failed, skipped };
}
