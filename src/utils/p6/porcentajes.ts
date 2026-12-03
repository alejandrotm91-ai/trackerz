/**
 * Porcentajes de avance de la categoría «Percent Completes» del catálogo de columnas (decisión del 3-dic-2026),
 * con las definiciones de Primavera P6:
 *  - Physical % Complete: el campo phys_complete_pct de la actividad (lo que se registra a mano).
 *  - Cost % Complete = Actual Total Cost ÷ At Completion Total Cost (Actual + Remaining) × 100.
 *  - Schedule % Complete = parte de la duración de línea base que debería estar hecha a la fecha de datos:
 *    tiempo laborable (calendario de la actividad) entre el inicio de línea base y la fecha de datos ÷ duración de
 *    línea base × 100; 0 antes del inicio, 100 desde el fin; un hito (inicio = fin) es 0 o 100.
 * Las bandas suman: Cost % = Σ Actual ÷ Σ At Completion; Schedule % = Σ tiempo transcurrido ÷ Σ duración de línea
 * base; Physical % = media ponderada por el Budgeted Total Cost (sin costo en la banda, por la Original Duration).
 */
import type { Calendario } from './calendario';

/** Cost % Complete (0–100) o null si no tiene costo a terminación. */
export function pctCosto(actual: number, restante: number): number | null {
  const tot = actual + restante;
  if (Math.abs(tot) < 0.005) return null;
  return (actual / tot) * 100;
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

/** Texto de un porcentaje con un decimal (vacío si no hay valor). */
export const textoPct = (x: number | null | undefined) => (x == null ? '' : `${Math.round(x * 10) / 10}%`);
