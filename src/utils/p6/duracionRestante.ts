/**
 * Duración restante por rendimiento (botón «Rem. Dur.», decisión del 8-dic-2026).
 *
 * Para un conjunto de actividades elegido por el usuario (subcontratista, SCAP, fase, ubicación —como Level—):
 * rendimiento = Budgeted Units ÷ Original Duration (unidades por día laborable de su calendario) de la asignación
 * de material de la actividad (recurso de venta, la misma de «Units & attributes ← Master») y
 * Remaining Duration = Remaining Units ÷ rendimiento = Original × Remaining Units ÷ Budgeted Units,
 * en días enteros hacia arriba (mínimo 1 día si quedan unidades).
 *
 * Solo las In Progress: en las Not Started la Remaining es la Original (Remaining Units = Budgeted) y las
 * Completed no tienen restante. Sin Budgeted Units u Original Duration no hay rendimiento; con 0 Remaining Units
 * no se propone nada (se cierran con Cut).
 */
import { celda, ponerCelda } from './xer';
import type { ModeloP6 } from './modelo';
import { editarActividad, type Cambio } from './edicion';

export interface FilaRestante {
  i: number;
  cod: string;
  nombre: string;
  /** Horas por día del calendario de la actividad. */
  hd: number;
  bud: number;
  act: number;
  rem: number;
  /** Original y Remaining Duration actuales (horas). */
  durO: number;
  durR: number;
  /** Unidades por día (Budgeted ÷ Original). */
  rend: number | null;
  /** Remaining Duration propuesta (horas), null si no se puede calcular. */
  propR: number | null;
  /** Hay cambio de al menos un día. */
  cambia: boolean;
  nota: string;
}

/** Asignación de material de cada actividad (la de RT_Mat; si no, la primera), como `cargarUnidadesMaster`. */
function asignaciones(m: ModeloP6): Map<string, string[]> {
  const tr = m.xer.tablas.get('TASKRSRC');
  const a = new Map<string, string[]>();
  for (const f of tr?.filas || []) {
    const id = celda(tr!, f, 'task_id');
    const ya = a.get(id);
    if (!ya || (celda(tr!, ya, 'rsrc_type') !== 'RT_Mat' && celda(tr!, f, 'rsrc_type') === 'RT_Mat')) a.set(id, f);
  }
  return a;
}

export function calcularRestantes(m: ModeloP6, conjunto: number[]): { filas: FilaRestante[]; sinIniciar: number; terminadas: number } {
  const t = m.task, tr = m.xer.tablas.get('TASKRSRC');
  const asig = asignaciones(m);
  const filas: FilaRestante[] = [];
  let sinIniciar = 0, terminadas = 0;
  for (const i of conjunto) {
    const f = t.filas[i];
    const estado = celda(t, f, 'status_code');
    if (estado === 'TK_NotStart') { sinIniciar++; continue; }
    if (estado === 'TK_Complete') { terminadas++; continue; }
    const hd = m.calendarios.get(celda(t, f, 'clndr_id'))?.horasDia || 8;
    const durO = Number(celda(t, f, 'target_drtn_hr_cnt')) || 0;
    const durR = Number(celda(t, f, 'remain_drtn_hr_cnt')) || 0;
    const fa = asig.get(celda(t, f, 'task_id'));
    const q = (c: string) => (fa && tr ? Number(celda(tr, fa, c)) || 0 : 0);
    const bud = q('target_qty'), act = q('act_reg_qty') + q('act_ot_qty'), rem = q('remain_qty');
    const base = { i, cod: celda(t, f, 'task_code'), nombre: celda(t, f, 'task_name'), hd, bud, act, rem, durO, durR };
    let nota = '', rend: number | null = null, propR: number | null = null;
    if (!fa) nota = 'No resource assignment';
    else if (bud <= 0) nota = 'No Budgeted Units (load them with «Units & attributes ← Master»)';
    else if (durO <= 0) nota = 'No Original Duration';
    else {
      rend = bud / (durO / hd);
      if (rem <= 1e-9) nota = 'No Remaining Units: finish it with Cut';
      else {
        const dias = Math.max(1, Math.ceil(rem / rend - 1e-6));
        propR = dias * hd;
      }
    }
    const cambia = propR != null && Math.abs(propR - durR) >= hd - 1e-6;
    filas.push({ ...base, rend, propR, cambia, nota });
  }
  return { filas, sinIniciar, terminadas };
}

/** Aplica las Remaining Duration propuestas (horas) y pone al día Remaining Units por hora de la asignación. */
export function aplicarRestantes(m: ModeloP6, filas: FilaRestante[], log: Cambio[]): number {
  const tr = m.xer.tablas.get('TASKRSRC');
  const asig = asignaciones(m);
  let n = 0;
  for (const r of filas) {
    if (r.propR == null) continue;
    editarActividad(m, r.i, { durRestante: r.propR }, log);
    const fa = asig.get(celda(m.task, m.task.filas[r.i], 'task_id'));
    if (fa && tr && r.propR > 0) ponerCelda(tr, fa, 'remain_qty_per_hr', (Math.round(r.rem / r.propR * 1e6) / 1e6).toString());
    n++;
  }
  return n;
}
