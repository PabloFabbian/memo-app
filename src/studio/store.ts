import type { Project, RecordingInfo } from './model';

const DB_NAME = 'studio';
const DB_VERSION = 1;
const PROJECTS = 'projects';
const RECORDINGS = 'recordings';
const META = 'recmeta';

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (opening) return opening;
  opening = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('indexeddb'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(PROJECTS)) db.createObjectStore(PROJECTS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(RECORDINGS)) db.createObjectStore(RECORDINGS, { keyPath: 'id' });
      if (!db.objectStoreNames.contains(META)) db.createObjectStore(META, { keyPath: 'id' }).createIndex('projectId', 'projectId');
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {
        db.close();
        opening = null;
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error('indexeddb'));
    request.onblocked = () => reject(new Error('indexeddb'));
  }).catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}

const wrap = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('indexeddb'));
  });

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('indexeddb'));
    tx.onabort = () => reject(tx.error ?? new Error('indexeddb'));
  });
}

export async function listProjects(): Promise<Project[]> {
  const db = await open();
  const all = (await wrap(db.transaction(PROJECTS, 'readonly').objectStore(PROJECTS).getAll())) as Project[];
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getProject(id: string): Promise<Project | null> {
  const db = await open();
  const found = (await wrap(db.transaction(PROJECTS, 'readonly').objectStore(PROJECTS).get(id))) as Project | undefined;
  return found ?? null;
}

export async function saveProject(project: Project): Promise<void> {
  const db = await open();
  const tx = db.transaction(PROJECTS, 'readwrite');
  tx.objectStore(PROJECTS).put(project);
  await finished(tx);
}

export async function putRecording(info: RecordingInfo, pcm: Int16Array): Promise<void> {
  const db = await open();
  const tx = db.transaction([RECORDINGS, META], 'readwrite');
  tx.objectStore(RECORDINGS).put({ id: info.id, pcm });
  tx.objectStore(META).put(info);
  await finished(tx);
}

export async function getRecordingInfos(projectId: string): Promise<RecordingInfo[]> {
  const db = await open();
  const index = db.transaction(META, 'readonly').objectStore(META).index('projectId');
  return (await wrap(index.getAll(projectId))) as RecordingInfo[];
}

export async function getPcm(id: string): Promise<Int16Array | null> {
  const db = await open();
  const found = (await wrap(db.transaction(RECORDINGS, 'readonly').objectStore(RECORDINGS).get(id))) as { pcm: Int16Array } | undefined;
  return found?.pcm ?? null;
}

export async function dropRecordings(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const db = await open();
  const tx = db.transaction([RECORDINGS, META], 'readwrite');
  for (const id of ids) {
    tx.objectStore(RECORDINGS).delete(id);
    tx.objectStore(META).delete(id);
  }
  await finished(tx);
}

export async function deleteProject(id: string): Promise<void> {
  const infos = await getRecordingInfos(id);
  await dropRecordings(infos.map((i) => i.id));
  const db = await open();
  const tx = db.transaction(PROJECTS, 'readwrite');
  tx.objectStore(PROJECTS).delete(id);
  await finished(tx);
}

export async function storageEstimate(): Promise<{ used: number; quota: number } | null> {
  try {
    const estimate = await navigator.storage?.estimate?.();
    if (!estimate || typeof estimate.usage !== 'number' || typeof estimate.quota !== 'number') return null;
    return { used: estimate.usage, quota: estimate.quota };
  } catch {
    return null;
  }
}

export async function keepStorage(): Promise<void> {
  try {
    await navigator.storage?.persist?.();
  } catch {}
}
