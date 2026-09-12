// Tiny IndexedDB store for EPUB blobs. Books are too large for localStorage,
// so the raw .epub file lives here (keyed by post id) while the small post
// metadata stays in localStorage.

const DB_NAME = 'lull';
const STORE = 'epubs';

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx(mode, fn) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const store = t.objectStore(STORE);
    let out;
    const rq = fn(store);
    if (rq) rq.onsuccess = () => { out = rq.result; };
    t.oncomplete = () => resolve(out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error);
  }));
}

export const idbPutBlob = (key, blob) => tx('readwrite', (s) => s.put(blob, key));
export const idbGetBlob = (key) => tx('readonly', (s) => s.get(key));
export const idbDeleteBlob = (key) => tx('readwrite', (s) => s.delete(key));

// Generic aliases — the store holds any structured-clonable value (used for the
// small 3D "book asset" records: a downscaled cover thumbnail + colour + pages).
export const idbPut = idbPutBlob;
export const idbGet = idbGetBlob;
export const idbDel = idbDeleteBlob;
