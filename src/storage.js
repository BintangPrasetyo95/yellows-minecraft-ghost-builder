// @ts-check
// Browser storage for the current project (IndexedDB). The only module that touches storage.
// Everything fails soft: if storage is blocked (private mode, full disk) the app still works,
// it just won't remember the project between visits.

const DB = 'ghost-builder';
const STORE = 'projects';
const KEY = 'current';
const LEGACY_PACK_KEY = 'ghostbuilder.pack'; // before M8 only the pack UUIDs/version were kept here

/** @returns {Promise<IDBDatabase>} */
function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** @template T @param {'readonly' | 'readwrite'} mode @param {(s: IDBObjectStore) => IDBRequest<T>} fn @returns {Promise<T>} */
async function tx(mode, fn) {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

/** Saved project text (serializeProject output), or null. */
export async function loadSavedProject() {
  try {
    const v = await tx('readonly', s => s.get(KEY));
    return typeof v === 'string' ? v : null;
  } catch {
    return null;
  }
}

/** @param {string} text serialized project @returns {Promise<boolean>} true if saved */
export async function saveProject(text) {
  try {
    await tx('readwrite', s => s.put(text, KEY));
    return true;
  } catch {
    return false;
  }
}

export async function clearSavedProject() {
  try { await tx('readwrite', s => s.delete(KEY)); } catch { /* ignore */ }
  try { localStorage.removeItem(LEGACY_PACK_KEY); } catch { /* ignore */ }
}

/** Pack info kept by older versions of the page (UUIDs + version), or null. */
export function loadLegacyPackInfo() {
  try {
    const saved = JSON.parse(localStorage.getItem(LEGACY_PACK_KEY) ?? 'null');
    if (saved && saved.headerUuid && saved.moduleUuid && Array.isArray(saved.version)) return saved;
  } catch { /* ignore */ }
  return null;
}
