/**
 * Lectura de los planes de la nube (cronograma, personal, XER de T₃ y M₃) con copia en este navegador.
 *
 * Cada publicación tiene su identificador y su contenido no cambia después. Al entrar se pregunta a la nube cuál es la
 * versión vigente y, si ya está en este navegador (IndexedDB), no se vuelve a descargar. Al llegar una versión nueva se
 * borra la anterior. La copia se borra al cerrar sesión.
 */
import { apiFetch, ApiError } from './api';
import { borrarIdbPrefijo, getIdbItem, setIdbItems } from './idbStorage';

const PREFIJO = 'nube|';
const claveParte = (grupo: string, version: string, parte: string) => `${PREFIJO}${grupo}|${version}|${parte}`;
const claveVigente = (grupo: string) => `${PREFIJO}${grupo}|vigente`;
/** Copia de antes del 24-dic-2026 (el plan entero, aparte): se borra al guardar la primera con este formato. */
const CLAVES_ANTIGUAS = ['control_tracker_plan_backup', 'control_tracker_plan_backup_version'];

interface Vigente { id: string; meta: any; partes: string[] }

/** Sube al cerrar sesión: lo que se estaba descargando ya no se guarda. */
let sesion = 0;

const leerJson = async (b: Blob): Promise<any> => JSON.parse(await b.text());

/** Guarda una versión completa y borra las demás del grupo, con la pantalla ya dibujada. */
function guardar(grupo: string, vigente: Vigente, blobs: Record<string, Blob>) {
  const deSesion = sesion;
  window.setTimeout(async () => {
    if (deSesion !== sesion) return;
    try {
      const valores: Record<string, unknown> = { [claveVigente(grupo)]: vigente };
      Object.entries(blobs).forEach(([parte, b]) => { valores[claveParte(grupo, vigente.id, parte)] = b; });
      const otras = (k: string) => k !== claveVigente(grupo) && !k.startsWith(claveParte(grupo, vigente.id, ''));
      await setIdbItems(valores);
      await borrarIdbPrefijo(`${PREFIJO}${grupo}|`, otras);
      if (deSesion !== sesion) await borrarIdbPrefijo(PREFIJO);
      else if (grupo === 'master') for (const k of CLAVES_ANTIGUAS) await borrarIdbPrefijo(k);
    } catch (e) {
      console.warn('No se pudo guardar la copia local de la nube:', e);
    }
  }, 1500);
}

/** Las partes de una versión: de este navegador las que estén y de la nube, a la vez, las que falten. */
async function leerPartes(grupo: string, id: string, meta: any, urls: Record<string, string>): Promise<Record<string, any>> {
  const partes = Object.keys(urls);
  const datos: Record<string, any> = {};
  const nuevos: Record<string, Blob> = {};
  let completa = true;
  await Promise.all(partes.map(async parte => {
    const guardado = await getIdbItem<Blob>(claveParte(grupo, id, parte));
    if (guardado instanceof Blob) {
      try { datos[parte] = await leerJson(guardado); return; } catch { /* copia dañada: se descarga */ }
    }
    const b = await (await apiFetch(urls[parte])).blob();
    datos[parte] = await leerJson(b);
    // Una sección vacía puede ser un plan que se acaba de reemplazar: no se guarda
    if (Array.isArray(datos[parte]) && !datos[parte].length) completa = false; else nuevos[parte] = b;
  }));
  if (completa && Object.keys(nuevos).length) guardar(grupo, { id, meta, partes }, nuevos);
  return datos;
}

export interface PlanLeido {
  id: string;
  meta: any;
  partes: Record<string, any[]>;
  /** La nube no respondió: es la última versión guardada en este navegador. */
  copia: boolean;
  /** Error de la nube cuando `copia`. */
  error?: unknown;
}

type Kind = 'master' | 'personal' | 'p6';

/**
 * Plan vigente de un tipo con las secciones pedidas; null si no hay ninguno publicado. Con `conCopia`, si la nube no
 * responde se usa la última versión guardada en este navegador (si está completa).
 */
export async function leerPlanNube(
  kind: Kind,
  secciones: (meta: any) => string[],
  { conCopia = false, onVigente }: { conCopia?: boolean; onVigente?: (meta: any) => void } = {}
): Promise<PlanLeido | null> {
  try {
    const r = await apiFetch(`/api/cloud/${kind}/active`, undefined, [404]);
    if (r.status === 404) return null;
    const { id, meta } = await r.json();
    onVigente?.(meta);
    const urls = Object.fromEntries(secciones(meta).map(s => [s, `/api/cloud/${kind}/${id}/${s}`]));
    return { id, meta, partes: await leerPartes(kind, id, meta, urls), copia: false };
  } catch (error) {
    if (!conCopia || (error instanceof ApiError && error.status === 401)) throw error;
    const v = await getIdbItem<Vigente>(claveVigente(kind));
    if (!v) throw error;
    const partes: Record<string, any[]> = {};
    for (const parte of v.partes) {
      const b = await getIdbItem<Blob>(claveParte(kind, v.id, parte));
      if (!(b instanceof Blob)) throw error;
      partes[parte] = await leerJson(b);
    }
    return { id: v.id, meta: v.meta, partes, copia: true, error };
  }
}

/** Un documento con versión conocida (M₃: su fecha en la nube): de este navegador si está, si no de `url`. */
export async function leerVersionNube(grupo: string, version: string, url: string): Promise<any> {
  return (await leerPartes(grupo, version, null, { datos: url })).datos;
}

/** Al cerrar sesión: borra de este navegador lo descargado de la nube (no los borradores de M₃ sin sincronizar). */
export async function borrarCacheNube(): Promise<void> {
  sesion++;
  try {
    await borrarIdbPrefijo(PREFIJO);
    for (const k of CLAVES_ANTIGUAS) await borrarIdbPrefijo(k);
  } catch (e) {
    console.warn('No se pudo borrar la copia local de la nube:', e);
  }
}
