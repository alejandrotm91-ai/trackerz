/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { MasterCdoItem, MasterCdoWeek } from '../types/masterCdo';

const DB_NAME = 'master_cdo_local_db';
const STORE_NAME = 'drafts';
const DB_VERSION = 1;

// Versión de la estructura del Master. La 2 cuelga las partidas P6 de su actividad
// (parentActivityId); los borradores anteriores se descartan y el Master se reconstruye.
export const MASTER_DRAFT_SCHEMA_VERSION = 2;

export interface LocalMasterDraft {
  schemaVersion?: number;
  planId: string;
  fileName: string;
  items: MasterCdoItem[];
  semanas: MasterCdoWeek[];
  updatedAt: string;
  isSyncedWithCloud: boolean;
  /** Versión de la nube (su updatedAt, hora del servidor) de la que parte este borrador. */
  cloudUpdatedAt?: string;
}

/** Copia del borrador local que se reemplazó al traer de la nube una versión más reciente. */
export const RESPALDO_BORRADOR_ID = 'master_cdo_default__respaldo';

/**
 * ¿Hay que presentar la versión de la nube en vez del borrador local?
 * - Si la nube sigue en la versión de la que parte el borrador, gana el borrador (es igual o más nuevo).
 * - Si la nube cambió después y el borrador no tenía cambios sin sincronizar, gana la nube.
 * - Si los dos cambiaron, gana el más reciente.
 */
export function nubeMasReciente(
  nubeUpdatedAt: string | null | undefined,
  local: { updatedAt?: string; isSyncedWithCloud?: boolean; cloudUpdatedAt?: string } | null
): boolean {
  if (!nubeUpdatedAt) return false;
  if (!local) return true;
  if (local.cloudUpdatedAt) {
    if (local.cloudUpdatedAt === nubeUpdatedAt) return false;
    if (local.isSyncedWithCloud) return true;
  }
  const tn = Date.parse(nubeUpdatedAt), tl = Date.parse(local.updatedAt || '');
  if (!Number.isFinite(tl)) return true;
  return Number.isFinite(tn) && tn > tl;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('IndexedDB not supported'));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'planId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Guardar las ~18.700 partidas en cada edición detenía la pantalla ~0,1 s. Tras una copia completa, las ediciones
 * siguientes se guardan en un registro aparte solo con las partidas distintas de esa copia; al leer se juntan.
 * La «marca» dice cuál es la copia completa: si otra pestaña la reemplazó, se vuelve a guardar entera.
 */
interface CambiosBorrador extends Omit<LocalMasterDraft, 'items' | 'semanas'> { base: string; items: MasterCdoItem[] }
const claveCambios = (id: string) => `${id}__cambios`;
const claveMarca = (id: string) => `${id}__marca`;
const MAX_CAMBIOS = 1000;
let copiaCompleta: { planId: string; items: MasterCdoItem[]; semanas: MasterCdoWeek[]; updatedAt: string } | null = null;

/** Partidas distintas de la última copia completa; null si hay que guardarla entera. */
function cambiosDesdeCopia(planId: string, items: MasterCdoItem[], semanas: MasterCdoWeek[]): MasterCdoItem[] | null {
  const c = copiaCompleta;
  if (!c || c.planId !== planId || c.semanas !== semanas || c.items.length !== items.length) return null;
  const out: MasterCdoItem[] = [];
  for (let i = 0; i < items.length; i++) {
    if (items[i] === c.items[i]) continue;
    if (items[i].id !== c.items[i].id || out.length >= MAX_CAMBIOS) return null;
    out.push(items[i]);
  }
  return out;
}

function guardarCambios(db: IDBDatabase, registro: CambiosBorrador): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    let vale = false;
    const marca = store.get(claveMarca(registro.planId));
    marca.onsuccess = () => {
      vale = marca.result?.updatedAt === registro.base;
      if (vale) store.put({ ...registro, planId: claveCambios(registro.planId) });
    };
    tx.oncomplete = () => resolve(vale);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

/**
 * Saves draft locally into IndexedDB with timestamp and sync flag
 */
export async function saveLocalMasterDraft(
  planId: string,
  fileName: string,
  items: MasterCdoItem[],
  semanas: MasterCdoWeek[],
  isSyncedWithCloud: boolean = false,
  cloudUpdatedAt?: string
): Promise<LocalMasterDraft> {
  const draft: LocalMasterDraft = {
    schemaVersion: MASTER_DRAFT_SCHEMA_VERSION,
    planId: planId || 'master_cdo_default',
    fileName,
    items,
    semanas,
    updatedAt: new Date().toISOString(),
    isSyncedWithCloud,
    cloudUpdatedAt
  };

  try {
    const db = await openDB();
    const cambios = cambiosDesdeCopia(draft.planId, items, semanas);
    const { semanas: _s, ...cabecera } = draft;
    if (!cambios || !(await guardarCambios(db, { ...cabecera, items: cambios, base: copiaCompleta!.updatedAt }))) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        store.put(draft);
        store.put({ planId: claveMarca(draft.planId), updatedAt: draft.updatedAt });
        store.delete(claveCambios(draft.planId));
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      copiaCompleta = { planId: draft.planId, items, semanas, updatedAt: draft.updatedAt };
    }
  } catch (err) {
    console.warn('Could not save draft to IndexedDB:', err);
  }

  // Also update metadata in localStorage for quick synchronous check
  try {
    const meta = {
      planId: draft.planId,
      fileName: draft.fileName,
      updatedAt: draft.updatedAt,
      isSyncedWithCloud,
      itemsCount: items.length,
      semanasCount: semanas.length
    };
    localStorage.setItem('master_cdo_draft_meta', JSON.stringify(meta));
  } catch (e) {
    // Ignore quota or access errors
  }

  return draft;
}

/**
 * Loads the local draft from IndexedDB
 */
export async function loadLocalMasterDraft(planId: string = 'master_cdo_default'): Promise<LocalMasterDraft | null> {
  try {
    const db = await openDB();
    return await new Promise<LocalMasterDraft | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(planId);
      const reqCambios = store.get(claveCambios(planId));
      tx.oncomplete = () => {
        let draft: LocalMasterDraft | null = req.result || null;
        const cambios: CambiosBorrador | undefined = reqCambios.result;
        if (draft && cambios && cambios.base === draft.updatedAt) {
          const porId = new Map(cambios.items.map(i => [i.id, i]));
          const { base: _b, items: _i, planId: _p, ...cabecera } = cambios;
          draft = { ...draft, ...cabecera, items: draft.items.map(i => porId.get(i.id) ?? i) };
        }
        if (draft && draft.schemaVersion !== MASTER_DRAFT_SCHEMA_VERSION) {
          console.info('Borrador del Master con estructura anterior: se ignora y se reconstruye.');
          resolve(null);
          return;
        }
        resolve(draft);
      };
      tx.onerror = () => resolve(null);
    });
  } catch (err) {
    console.warn('Error reading from IndexedDB:', err);
    return null;
  }
}

/**
 * Clears the local draft
 */
export async function clearLocalMasterDraft(planId: string = 'master_cdo_default'): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      [planId, claveCambios(planId), claveMarca(planId)].forEach(k => store.delete(k));
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    localStorage.removeItem('master_cdo_draft_meta');
  } catch (e) {
    console.warn('Error clearing local draft:', e);
  }
}

/** ¿Está el borrador de M₃ de este navegador sin sincronizar con la nube? null si no hay borrador. */
export function borradorSinSincronizar(): boolean | null {
  try {
    const meta = JSON.parse(localStorage.getItem('master_cdo_draft_meta') || 'null');
    return meta && meta.planId !== RESPALDO_BORRADOR_ID ? !meta.isSyncedWithCloud : null;
  } catch {
    return null;
  }
}
