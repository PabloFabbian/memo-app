import type { FolderDto } from '../types';
import * as api from './api';

const EVERY_MS = 5 * 60_000;
let running = false;
let last = 0;

const quiet = async (job: () => Promise<unknown>): Promise<unknown> => {
  try {
    return await job();
  } catch {
    return undefined;
  }
};

export async function warmOffline(folders: readonly FolderDto[], force = false): Promise<void> {
  if (running || (!force && Date.now() - last < EVERY_MS)) return;
  running = true;
  last = Date.now();
  try {
    await Promise.all([quiet(api.fetchObjetivos), quiet(api.getGastos), quiet(api.fetchLinks), quiet(api.fetchReminders), quiet(api.fetchMetrics), quiet(api.getAlbums)]);
    const medico = folders.find((f) => f.key === 'medico')?.id;
    for (const folder of folders) {
      if (folder.locked || navigator.onLine === false) continue;
      await quiet(() => api.fetchState({ folderId: folder.id, filter: null, q: '', limit: 40, notes: true, folders: true }));
      if (folder.key === 'proyectos') {
        await quiet(() => api.fetchBriefs(folder.id));
        const docs = (await quiet(() => api.fetchDocs(folder.id))) as { noteId: number }[] | undefined;
        for (const doc of docs ?? []) await quiet(() => api.fetchDoc(doc.noteId));
      }
      if (medico !== undefined && (folder.id === medico || folder.parentId === medico)) await quiet(() => api.getConsultas(folder.id));
    }
    await quiet(() => api.fetchState({ folderId: null, unfiled: true, filter: null, q: '', limit: 40, notes: true, folders: true }));
  } finally {
    running = false;
  }
}
