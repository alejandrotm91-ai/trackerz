/**
 * Porcentajes de avance de la categoría «Percent Completes» del catálogo de columnas (decisión del 3-dic-2026),
 * con las definiciones de Primavera P6:
 *  - Physical % Complete: el campo phys_complete_pct de la actividad (lo que se registra a mano).
 *  - Cost % Complete = Actual Total Cost ÷ Budgeted Total Cost × 100 (decisión del 4-dic-2026; P6 divide por el At
 *    Completion = Actual + Remaining, pero en T₃ las terminadas quedan con Remaining 0 y Actual (Venta Ex) distinto de su
 *    Budgeted (Venta), así el At Completion no es la Venta: con el XER del 3-dic 230,08 M frente a 233,20 M).
 *  - Schedule % Complete = parte de la duración de línea base que debería estar hecha a la fecha de datos:
 *    tiempo laborable (calendario de la actividad) entre el inicio de línea base y la fecha de datos ÷ duración de
 *    línea base × 100; 0 antes del inicio, 100 desde el fin; un hito (inicio = fin) es 0 o 100.
 * Las bandas suman: Cost % = Σ Actual ÷ Σ Budgeted; Schedule % = Σ tiempo transcurrido ÷ Σ duración de línea
 * base; Physical % = media ponderada por el Budgeted Total Cost (sin costo en la banda, por la Original Duration).
 */
import type { Calendario } from './calendario';
import type { ModeloP6 } from './modelo';
import { celda } from './xer';

/** Cost % Complete = Actual ÷ Budgeted Total Cost × 100 (puede pasar de 100 si el real supera lo presupuestado), o null sin presupuesto. */
export function pctCosto(actual: number, presupuesto: number): number | null {
  if (Math.abs(presupuesto) < 0.005) return null;
  return (actual / presupuesto) * 100;
}

/**
 * Schedule % Complete con la línea base [inicio, fin] (minutos) a la fecha de datos. Devuelve también el tiempo
 * transcurrido y la duración de línea base (minutos laborables) para sumarlos en las bandas.
 */
export function pctProgramado(cal: Calendario | undefined, blIni: number | null | undefined, blFin: number | null | undefined, fechaDatos: number): { pct: number; trans: number; dur: number } | null {
  if (blIni == null || blFin == null) return null;
  if (blFin <= blIni) return { pct: fechaDatos >= blFin ? 100 : 0, trans: 0, dur: 0 };
  const dur = cal ? cal.entre(blIni, blFin) : blFin - blIni;
  if (dur <= 0) return { pct: fechaDatos >= blFin ? 100 : 0, trans: 0, dur: 0 };
  const hasta = Math.min(Math.max(fechaDatos, blIni), blFin);
  const trans = cal ? cal.entre(blIni, hasta) : hasta - blIni;
  return { pct: Math.min(100, Math.max(0, (trans / dur) * 100)), trans, dur };
}

/** Texto de un porcentaje con 2 decimales, 74.20% (vacío si no hay valor; decisión del 4-dic-2026). */
export const textoPct = (x: number | null | undefined) => (x == null ? '' : `${x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`);

/** Un cambio de «Physical % ← Cost %». */
export interface CambioFisico { i: number; cod: string; antes: number; despues: number; tipo: string; deltaEv: number }

/**
 * «Physical % ← Cost %» (decisión del 3-dic-2026): propone poner el Physical % Complete de cada actividad igual a su
 * % de costo a terminación (Actual Total Cost ÷ At Completion Total Cost = Actual + Remaining, 2 decimales; la definición de
 * P6 del Cost % Complete; la columna Cost % Complete de T₃ divide por el Budgeted desde el 4-dic-2026 y este botón no
 * cambia para no bajar de 100 % las terminadas con Actual < Budgeted), que es el % con el que se calcula el
 * Earned Value en las actividades de tipo Physical (`pctDesempeno`). Solo actividades iniciadas (In Progress o
 * Completed; las Not Started no llevan % físico) con costo a terminación, que cumplan `incluir` (los filtros de la
 * tabla) y cuyo % cambie más de 0,005; las que tienen avance y Actual Cost 0 no se tocan (`sinCostoReal`: el costo real
 * aún no está cargado). `deltaEv` = cambio del EV (0 si la actividad no es de tipo Physical).
 */
export function fisicoDesdeCosto(m: ModeloP6, incluir: (i: number) => boolean): { cambios: CambioFisico[]; iguales: number; sinIniciar: number; sinCosto: number; noFisicas: number; sinCostoReal: string[] } {
  const costo = new Map<string, { a: number; r: number; b: number }>();
  const de = (id: string) => costo.get(id) ?? costo.set(id, { a: 0, r: 0, b: 0 }).get(id)!;
  const tr = m.xer.tablas.get('TASKRSRC'), pc = m.xer.tablas.get('PROJCOST');
  const n = (tb: NonNullable<typeof tr>, f: string[], c: string) => Number(celda(tb, f, c)) || 0;
  for (const f of tr?.filas || []) { const x = de(celda(tr!, f, 'task_id')); x.a += n(tr!, f, 'act_reg_cost') + n(tr!, f, 'act_ot_cost'); x.r += n(tr!, f, 'remain_cost'); x.b += n(tr!, f, 'target_cost'); }
  for (const f of pc?.filas || []) { const x = de(celda(pc!, f, 'task_id')); x.a += n(pc!, f, 'act_cost'); x.r += n(pc!, f, 'remain_cost'); x.b += n(pc!, f, 'target_cost'); }
  const t = m.task;
  const cambios: CambioFisico[] = [];
  let iguales = 0, sinIniciar = 0, sinCosto = 0, noFisicas = 0;
  const sinCostoReal: string[] = [];
  t.filas.forEach((f, i) => {
    if (!incluir(i)) return;
    const tipoAct = celda(t, f, 'task_type');
    if (tipoAct === 'TT_Mile' || tipoAct === 'TT_FinMile' || tipoAct === 'TT_LOE' || tipoAct === 'TT_WBS') return;
    const c = costo.get(celda(t, f, 'task_id'));
    const p = c ? pctCosto(c.a, c.a + c.r) : null;
    if (p == null) { sinCosto++; return; }
    const despues = Math.round(Math.max(0, Math.min(100, p)) * 100) / 100;
    if (celda(t, f, 'status_code') === 'TK_NotStart') { if (despues > 0) sinIniciar++; return; }
    const antes = Number(celda(t, f, 'phys_complete_pct')) || 0;
    if (Math.abs(antes - despues) <= 0.005) { iguales++; return; }
    // Con avance pero sin Actual Cost cargado: su Cost % (0) no dice nada; se deja (cargar el costo con Cut › Actual Cost)
    if (Math.abs(c!.a) < 0.005 && antes > 0) { sinCostoReal.push(celda(t, f, 'task_code')); return; }
    const tipo = celda(t, f, 'complete_pct_type');
    const fisica = tipo !== 'CP_Drtn' && tipo !== 'CP_Units';
    if (!fisica) noFisicas++;
    cambios.push({ i, cod: celda(t, f, 'task_code'), antes, despues, tipo, deltaEv: fisica ? (c!.b * (despues - antes)) / 100 : 0 });
  });
  return { cambios, iguales, sinIniciar, sinCosto, noFisicas, sinCostoReal };
}
