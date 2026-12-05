/**
 * Notas de campo de M₃ (decisión del 3-dic-2026): el anotador de campo deja, sobre una partida de la hoja del Master,
 * el status que ve en obra (In Progress / Completed), una cantidad y un comentario; quedan en el servidor para todos
 * (`/api/notas-campo`, una fila de kv_docs por nota) y el analista las exporta a Excel para dar el avance que falte y
 * las marca como atendidas (solo el admin).
 */
import { apiFetch } from './api';

export type EstadoNota = 'In Progress' | 'Completed';

export interface NotaCampo {
  id: string;
  /** Partida: Activity ID; si no tiene, WBS | descripción. */
  clave: string;
  estado: EstadoNota;
  cantidad: number | null;
  activityId: string;
  idOrig: string;
  wbs: string;
  descripcion: string;
  unidad: string;
  comentario: string;
  autor: string;
  creadaEn: string;
  atendida: boolean;
  atendidaPor: string;
  atendidaEn: string;
}

export type NotaNueva = Pick<NotaCampo, 'clave' | 'estado' | 'cantidad' | 'activityId' | 'idOrig' | 'wbs' | 'descripcion' | 'unidad' | 'comentario'>;

/** Clave de una partida de M₃ para sus notas. */
export function claveNota(n: { activityId?: string; wbs?: string; descripcion?: string; itemRef?: { activityId?: string; wbs?: string } }): string {
  const id = String(n.activityId || n.itemRef?.activityId || '').trim();
  return id || `${String(n.wbs || n.itemRef?.wbs || '').trim()}|${String(n.descripcion || '').trim()}`;
}

export async function leerNotas(): Promise<NotaCampo[]> {
  return (await apiFetch('/api/notas-campo')).json();
}

export async function crearNota(n: NotaNueva): Promise<NotaCampo> {
  return (await apiFetch('/api/notas-campo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(n) })).json();
}

export async function marcarAtendida(id: string, atendida: boolean): Promise<NotaCampo> {
  return (await apiFetch(`/api/notas-campo/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ atendida }) })).json();
}

export async function borrarNota(id: string): Promise<void> {
  await apiFetch(`/api/notas-campo/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

let yo: Promise<{ username: string; role: string } | null> | null = null;
/** Usuario con sesión (una vez por carga de la página). */
export function usuarioActual() {
  if (!yo) yo = apiFetch('/api/auth/me', undefined, [401]).then(r => (r.ok ? r.json() : null)).catch(() => null);
  return yo;
}
