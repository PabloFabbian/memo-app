import { findMedia } from './media';
import { indexNotes } from './ops';

const CACHE = 'mn-api-v1';
const KEEP_MAX = 4000;
const SKIP = /^\/api\/(auth|lock|ai|health|push|import|gcal\/(test|sync))(\/|\?|$)/;

let stale = false;
let writes = 0;

let collector: Set<string> | null = null;

export const collectMediaInto = (target: Set<string> | null) => {
  collector = target;
};

export const servedStale = () => stale;
export const markStale = (value: boolean) => {
  stale = value;
};

const usable = () => typeof caches !== 'undefined';

export function cacheable(url: string): boolean {
  if (!url.startsWith('/api/') || SKIP.test(url)) return false;
  return !/[?&]q=/.test(url);
}

async function trim(cache: Cache): Promise<void> {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - KEEP_MAX))) await cache.delete(key);
}

export async function remember(url: string, data: unknown): Promise<void> {
  if (collector) findMedia(data, collector);
  indexNotes(data);
  if (!usable() || !cacheable(url)) return;
  try {
    const cache = await caches.open(CACHE);
    await cache.put(url, new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } }));
    writes += 1;
    if (writes % 25 === 0) await trim(cache);
  } catch {}
}

export async function recall(url: string): Promise<unknown | undefined> {
  if (!usable() || !cacheable(url)) return undefined;
  try {
    const hit = await (await caches.open(CACHE)).match(url);
    return hit ? await hit.json() : undefined;
  } catch {
    return undefined;
  }
}

export async function clearApiCache(): Promise<void> {
  stale = false;
  try {
    if (usable()) await caches.delete(CACHE);
  } catch {}
}
