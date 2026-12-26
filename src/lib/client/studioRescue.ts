const DB_NAME = 'studio';
const MAGIC = 'STUDIOMQ';
const VERSION = 1;

interface RescueClip {
  recordingId: string;
}

interface RescueTrack {
  clips?: RescueClip[];
}

export interface RescueProject {
  id: string;
  name: string;
  number: number;
  updatedAt: number;
  tracks: RescueTrack[];
  [key: string]: unknown;
}

interface RescueRecording {
  id: string;
  sampleRate: number;
  frames: number;
  createdAt: number;
  pcm: Int16Array;
}

export function takesOf(project: RescueProject): number {
  return project.tracks.reduce((sum, track) => sum + (track.clips?.length ?? 0), 0);
}

export function packMaqueta(project: RescueProject, recordings: RescueRecording[], now: number = Date.now()): Uint8Array {
  const encoder = new TextEncoder();
  const header = {
    version: VERSION,
    exportedAt: now,
    project,
    recordings: recordings.map(({ id, sampleRate, frames, createdAt }) => ({ id, sampleRate, frames, createdAt })),
  };
  const head = encoder.encode(JSON.stringify(header));
  const prefix = MAGIC.length + 4;
  const body = recordings.reduce((sum, r) => sum + r.pcm.length * 2, 0);
  const out = new Uint8Array(prefix + head.length + body);
  out.set(encoder.encode(MAGIC), 0);
  new DataView(out.buffer).setUint32(MAGIC.length, head.length, true);
  out.set(head, prefix);
  let at = prefix + head.length;
  for (const { pcm } of recordings) {
    const view = new DataView(out.buffer, at, pcm.length * 2);
    for (let i = 0; i < pcm.length; i += 1) view.setInt16(i * 2, pcm[i], true);
    at += pcm.length * 2;
  }
  return out;
}

export function maquetaFileName(project: RescueProject): string {
  const label = `Maqueta ${project.number}`;
  const base = (project.name === 'Sin título' ? label : `${project.name} - ${label}`).replace(/[\\/:*?"<>|]+/g, '-').slice(0, 90);
  return `${base}.maqueta`;
}

const wrap = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('indexeddb'));
  });

async function exists(): Promise<boolean> {
  if (typeof indexedDB === 'undefined') return false;
  const list = indexedDB.databases;
  if (typeof list !== 'function') return true;
  const all = await indexedDB.databases();
  return all.some((d) => d.name === DB_NAME);
}

async function open(): Promise<IDBDatabase | null> {
  if (!(await exists())) return null;
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('indexeddb'));
    request.onblocked = () => reject(new Error('indexeddb'));
  });
  const names = db.objectStoreNames;
  if (!names.contains('projects') || !names.contains('recordings') || !names.contains('recmeta')) {
    db.close();
    return null;
  }
  return db;
}

export async function listLocalProjects(): Promise<RescueProject[]> {
  const db = await open();
  if (!db) return [];
  try {
    const all = (await wrap(db.transaction('projects', 'readonly').objectStore('projects').getAll())) as RescueProject[];
    return all.sort((a, b) => b.updatedAt - a.updatedAt);
  } finally {
    db.close();
  }
}

export async function packLocalProject(project: RescueProject): Promise<Uint8Array> {
  const db = await open();
  if (!db) throw new Error('missing');
  try {
    const used = new Set(project.tracks.flatMap((t) => (t.clips ?? []).map((c) => c.recordingId)));
    const recordings: RescueRecording[] = [];
    for (const id of used) {
      const tx = db.transaction(['recmeta', 'recordings'], 'readonly');
      const info = (await wrap(tx.objectStore('recmeta').get(id))) as { sampleRate: number; frames: number; createdAt: number } | undefined;
      const found = (await wrap(tx.objectStore('recordings').get(id))) as { pcm: Int16Array } | undefined;
      if (info && found) recordings.push({ id, sampleRate: info.sampleRate, frames: info.frames, createdAt: info.createdAt, pcm: found.pcm });
    }
    return packMaqueta(project, recordings);
  } finally {
    db.close();
  }
}
