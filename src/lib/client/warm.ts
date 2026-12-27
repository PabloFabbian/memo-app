import type { FolderDto, NoteFilter } from '../types';
import * as api from './api';
import { collectMediaInto } from './offline';
import { keepStorage, setOfflineState, storageUsage, syncMedia } from './media';

const EVERY_MS = 6 * 3600_000;
const SETTLE_MS = 20_000;
const PAGE_CAP = 60;
let running = false;
let last = 0;

export const warming = () => running;

let touched = Date.now();
if (typeof window !== 'undefined') {
  const mark = () => {
    touched = Date.now();
  };
  window.addEventListener('pointerdown', mark, { passive: true });
  window.addEventListener('keydown', mark);
  window.addEventListener('scroll', mark, { passive: true, capture: true });
}

async function calm(manual: boolean): Promise<void> {
  if (manual) return;
  for (;;) {
    const quiet = Date.now() - touched >= 2500 && document.visibilityState === 'visible';
    if (quiet) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}

const doneRecently = (): boolean => {
  const at = offlineAt();
  return at !== null && Date.now() - Date.parse(at) < EVERY_MS;
};

let scheduled = false;

export async function warmOffline(folders: readonly FolderDto[], force = false, manual = false): Promise<void> {
  if (running || scheduled || (!force && (Date.now() - last < EVERY_MS || doneRecently()))) return;
  if (!manual && !force) {
    scheduled = true;
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
    scheduled = false;
    if (running) return;
  }
  running = true;
  last = Date.now();
  const reachable = navigator.onLine !== false && (await fetch('/api/health', { cache: 'no-store' }).then((r) => r.ok, () => false));
  if (!reachable) {
    running = false;
    return;
  }
  let failures = 0;
  const media = new Set<string>();
  collectMediaInto(media);
  setOfflineState({ running: true });

  const quiet = async <T>(job: () => Promise<T>): Promise<T | undefined> => {
    await calm(manual);
    try {
      return await job();
    } catch {
      failures += 1;
      return undefined;
    }
  };

  const chain = async (view: { folderId: number | null; unfiled?: boolean; filter: NoteFilter | null }) => {
    const first = await quiet(() => api.fetchState({ ...view, q: '', limit: 40, notes: true, folders: true }));
    let next = first?.page?.next ?? null;
    const ids: number[] = (first?.page?.notes ?? []).map((n) => n.id);
    for (let i = 0; next && i < PAGE_CAP; i += 1) {
      const page = await quiet(() => api.fetchNotes({ ...view, q: '', cursor: next, limit: 80 }));
      if (!page) break;
      for (const n of page.notes) ids.push(n.id);
      next = page.next;
    }
    return ids;
  };

  try {
    void keepStorage();
    void navigator.serviceWorker?.ready.then((reg) => reg.active?.postMessage({ type: 'precache' })).catch(() => {});
    await Promise.all([quiet(api.fetchObjetivos), quiet(api.getGastos), quiet(api.fetchLinks), quiet(api.fetchReminders), quiet(api.fetchMetrics), quiet(api.getAlbums), quiet(api.getSongOrder), quiet(api.fetchFolders)]);
    await quiet(() => api.fetchState({ folderId: null, filter: null, q: '', notes: false, folders: true }));
    await quiet(() => api.fetchState({ folderId: null, filter: null, q: '', limit: 40, notes: false, folders: true }));
    const medico = folders.find((f) => f.key === 'medico')?.id;
    const noteIds = new Set<number>();
    for (const folder of folders) {
      if (folder.locked || navigator.onLine === false) continue;
      for (const id of await chain({ folderId: folder.id, filter: null })) noteIds.add(id);
      if (folder.key === 'proyectos') {
        await quiet(() => api.fetchBriefs(folder.id));
        const docs = await quiet(() => api.fetchDocs(folder.id));
        for (const doc of docs ?? []) await quiet(() => api.fetchDoc(doc.noteId));
      }
      if (medico !== undefined && (folder.id === medico || folder.parentId === medico)) await quiet(() => api.getConsultas(folder.id));
    }
    for (const id of await chain({ folderId: null, unfiled: true, filter: null })) noteIds.add(id);
    for (const filter of [null, 'tasks', 'events'] as const) for (const id of await chain({ folderId: null, filter })) noteIds.add(id);

    const all = [...noteIds];
    for (let i = 0; i < all.length; i += 100) {
      const slice = all.slice(i, i + 100);
      const counts = await quiet(() => api.fetchEntryCounts(slice));
      for (const [id, n] of Object.entries(counts ?? {})) if (n > 0) await quiet(() => api.fetchEntries(Number(id)));
    }

    const result = await syncMedia(media, { force: manual, prune: failures === 0 && navigator.onLine !== false, pause: () => calm(manual) });
    setOfflineState({
      at: failures === 0 && !result.skipped && result.failed === 0 ? new Date().toISOString() : offlineAt(),
      total: media.size,
      have: result.have,
      failed: failures + result.failed,
      bytes: await storageUsage(),
    });
  } finally {
    collectMediaInto(null);
    running = false;
    setOfflineState({ running: false });
  }
}

const offlineAt = (): string | null => {
  try {
    const raw = localStorage.getItem('mn_offline');
    return raw ? ((JSON.parse(raw) as { at?: string | null }).at ?? null) : null;
  } catch {
    return null;
  }
};
