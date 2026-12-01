const DB_NAME = 'mn-share';
const STORE = 'files';

interface Stored {
  name: string;
  type: string;
  blob: Blob;
}

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') return resolve(null);
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { autoIncrement: true });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function takeSharedFiles(): Promise<File[]> {
  const db = await openDb();
  if (!db) return [];
  try {
    const rows = await new Promise<Stored[]>((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      const request = store.getAll();
      let found: Stored[] = [];
      request.onsuccess = () => {
        found = request.result as Stored[];
        if (found.length > 0) store.clear();
      };
      tx.oncomplete = () => resolve(found);
      tx.onerror = () => resolve([]);
      tx.onabort = () => resolve([]);
    });
    return rows.filter((row) => row.blob instanceof Blob && row.blob.size > 0).map((row) => (row.blob instanceof File ? row.blob : new File([row.blob], row.name || 'audio', { type: row.type })));
  } finally {
    db.close();
  }
}
