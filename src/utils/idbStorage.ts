/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

const DB_NAME = 'ProjectTrackerDB';
const DB_VERSION = 1;
const STORE_NAME = 'app_cache';

/**
 * Opens or initializes the IndexedDB database instance.
 */
function getDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB not supported'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Retrieves data from IndexedDB.
 */
export async function getIdbItem<T>(key: string): Promise<T | null> {
  try {
    const db = await getDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result !== undefined ? req.result : null);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn(`IndexedDB get error for key "${key}":`, err);
    return null;
  }
}

/** Guarda varias claves a la vez: o quedan todas o ninguna. */
export async function setIdbItems(valores: Record<string, unknown>): Promise<void> {
  const db = await getDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      Object.entries(valores).forEach(([k, v]) => store.put(v, k));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

/** Borra las claves que empiezan por `prefijo` (y que cumplen `cuales`, si se indica). */
export async function borrarIdbPrefijo(prefijo: string, cuales: (clave: string) => boolean = () => true): Promise<void> {
  const db = await getDB();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAllKeys(IDBKeyRange.bound(prefijo, `${prefijo}\uffff`));
      req.onsuccess = () => req.result.forEach(k => { if (cuales(String(k))) store.delete(k); });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}
