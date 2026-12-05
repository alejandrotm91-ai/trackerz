/**
 * Actual Cost de T₃ ← Avance (Venta Ex) de M₃, por Activity ID (pestaña «Actual Cost» del Cut).
 *
 * - Avance de una partida en M₃ = suma de su venta semanal (columna «Total» de cada semana del cdo).
 * - Actividades «p6» (agrupan rubros): como en Control de Ejecución, SUMAR.SI por la columna A = suma del avance
 *   de los rubros cuya columna A es ese Activity ID (su propia fila no suma).
 * - Se compara con el Actual Cost de la asignación del recurso de venta «V» de la actividad en el XER y se
 *   proponen las diferencias (> 0,01). Las actividades del XER que no están en M₃ no se tocan; las que tienen
 *   Actual Cost se listan aparte (`sinM3`) para borrarlas si sobran (p. ej. creadas por error).
 */
import type { MasterCdoItem } from '../../types/masterCdo';
import { celda } from './xer';
import type { ModeloP6 } from './modelo';
import { rsrcVentaId } from './edicion';

export interface FilaCosto {
  i: number;
  cod: string;
  nombre: string;
  estado: string;
  /** Actual Cost actual en T₃ (null si no tiene asignación de venta). */
  actualT3: number | null;
  avanceM3: number;
  delta: number;
  /** Activity ID «p6»: suma de sus rubros (número de rubros). */
  rubros: number;
  nota: string;
  ok: boolean;
}

/** Actividad de T₃ con Actual Cost (asignación V) que no está en M₃ (ni como partida ni como p6). */
export interface FilaSinM3 {
  i: number;
  cod: string;
  nombre: string;
  estado: string;
  wbs: string;
  actualT3: number;
  presupuesto: number;
  relaciones: number;
}

export interface ResultadoCostos {
  cambios: FilaCosto[];
  /** Actividades de T₃ con Actual Cost que no están en M₃: candidatas a borrar (decisión del 4-dic-2026). */
  sinM3: FilaSinM3[];
  iguales: number;
  noEnM3: number;
  totalT3: number;
  totalM3: number;
}

const avanceDe = (it: MasterCdoItem) => Object.values(it.ventasSemanales || {}).reduce((s, v) => s + (Number(v) || 0), 0);

export function calcularCostos(m: ModeloP6, items: MasterCdoItem[]): ResultadoCostos {
  // Avance por Activity ID: partidas directas y, para las p6, la suma de sus rubros (columna A)
  const propio = new Map<string, number>();
  const porPadre = new Map<string, { suma: number; n: number }>();
  for (const it of items) {
    if (it.esItemHoja === false) continue;
    const v = avanceDe(it);
    const padre = String(it.parentActivityId || '').trim().toLowerCase();
    if (padre) {
      const p = porPadre.get(padre) || { suma: 0, n: 0 };
      p.suma += v; p.n++;
      porPadre.set(padre, p);
    } else if (it.activityId) {
      const k = String(it.activityId).trim().toLowerCase();
      propio.set(k, (propio.get(k) || 0) + v);
    }
  }

  const t = m.task;
  const tr = m.xer.tablas.get('TASKRSRC');
  const rid = rsrcVentaId(m);
  const costoT3 = new Map<string, number>();
  const presT3 = new Map<string, number>();
  for (const f of tr?.filas || []) {
    if (celda(tr!, f, 'rsrc_id') !== rid) continue;
    const id = celda(tr!, f, 'task_id');
    costoT3.set(id, (costoT3.get(id) || 0) + (Number(celda(tr!, f, 'act_reg_cost')) || 0));
    presT3.set(id, (presT3.get(id) || 0) + (Number(celda(tr!, f, 'target_cost')) || 0));
  }
  const pw = m.xer.tablas.get('PROJWBS');
  // Código completo del WBS (p1026.6.2…): segmentos desde el nodo del proyecto
  const filaW = new Map<string, string[]>();
  for (const f of pw?.filas || []) filaW.set(celda(pw!, f, 'wbs_id'), f);
  const wbsCod = new Map<string, string>();
  const codigoWbs = (id: string): string => {
    if (wbsCod.has(id)) return wbsCod.get(id)!;
    const f = filaW.get(id);
    if (!f) return '';
    const padre = celda(pw!, f, 'parent_wbs_id');
    const c = filaW.has(padre) && celda(pw!, f, 'proj_node_flag') !== 'Y' ? [codigoWbs(padre), celda(pw!, f, 'wbs_short_name')].filter(Boolean).join('.') : celda(pw!, f, 'wbs_short_name');
    wbsCod.set(id, c);
    return c;
  };
  const nRel = new Map<string, number>();
  for (const f of m.pred.filas) for (const c of ['task_id', 'pred_task_id']) { const id = celda(m.pred, f, c); nRel.set(id, (nRel.get(id) || 0) + 1); }
  const sinM3: FilaSinM3[] = [];

  const cambios: FilaCosto[] = [];
  let iguales = 0, noEnM3 = 0, totalT3 = 0, totalM3 = 0;
  t.filas.forEach((f, i) => {
    const cod = celda(t, f, 'task_code');
    const k = cod.trim().toLowerCase();
    const hijos = porPadre.get(k);
    const enM3 = hijos || propio.has(k);
    if (!enM3) {
      noEnM3++;
      const id = celda(t, f, 'task_id');
      const ac = Math.round((costoT3.get(id) || 0) * 100) / 100;
      if (Math.abs(ac) > 0.01) sinM3.push({ i, cod, nombre: celda(t, f, 'task_name'), estado: celda(t, f, 'status_code'),
        wbs: codigoWbs(celda(t, f, 'wbs_id')), actualT3: ac, presupuesto: Math.round((presT3.get(id) || 0) * 100) / 100, relaciones: nRel.get(id) || 0 });
      return;
    }
    const avanceM3 = Math.round((hijos ? hijos.suma : propio.get(k)!) * 100) / 100;
    const id = celda(t, f, 'task_id');
    const actualT3 = costoT3.has(id) ? Math.round(costoT3.get(id)! * 100) / 100 : null;
    totalM3 += avanceM3; totalT3 += actualT3 ?? 0;
    const delta = Math.round((avanceM3 - (actualT3 ?? 0)) * 100) / 100;
    if (actualT3 != null && Math.abs(delta) <= 0.01) { iguales++; return; }
    if (actualT3 == null && avanceM3 === 0) { iguales++; return; }
    const estado = celda(t, f, 'status_code');
    let nota = '';
    if (actualT3 == null) nota = 'No sales resource (V) assignment in T₃: create it (e.g. with Master Only) or in Primavera';
    else if (estado === 'TK_NotStart' && avanceM3 > 0) nota = 'Not Started in T₃ with Venta Ex: start it in the Start tab';
    cambios.push({ i, cod, nombre: celda(t, f, 'task_name'), estado, actualT3, avanceM3, delta, rubros: hijos?.n ?? 0, nota, ok: actualT3 != null });
  });
  cambios.sort((a, b) => Number(b.ok) - Number(a.ok) || Math.abs(b.delta) - Math.abs(a.delta));
  sinM3.sort((a, b) => b.actualT3 - a.actualT3);
  return { cambios, sinM3, iguales, noEnM3, totalT3, totalM3 };
}
