/**
 * Valor ganado (Earned Value) de T₃ en el campo de usuario «Earned Value Cost Calc.» (FT_MONEY).
 *
 * Como P6 con la técnica «Activity percent complete»:
 *   EV = BAC × Performance % Complete
 *   BAC (Budget at Completion) = Budgeted Total Cost de la actividad = Σ target_cost de sus asignaciones (TASKRSRC)
 *        + Σ target_cost de sus gastos (PROJCOST); en T₃ es la Venta (recurso «V»), así el EV es la valorización económica.
 *   Performance % Complete = el % de la actividad según su tipo: Physical (phys_complete_pct), Duration
 *        ((Original − Remaining) ÷ Original) o Units (Actual ÷ (Actual + Remaining) de trabajo).
 * Se redondea a 2 decimales. Los valores que ya traía el XER los calculaba Primavera con esa fórmula
 * (9.385 de 9.525 coincidían; el resto estaba desfasado porque el % cambió después).
 */
import { celda } from './xer';
import type { ModeloP6 } from './modelo';
import { indiceUdf, ponerUdf, type Cambio } from './edicion';

export const ETIQUETA_EV = 'Earned Value Cost Calc.';

/** udf_type_id del campo «Earned Value Cost Calc.» de actividades (null si el XER no lo tiene). */
export function udfEvId(m: ModeloP6 | null): string | null {
  const tipos = m?.xer.tablas.get('UDFTYPE');
  if (!tipos) return null;
  const f = tipos.filas.find(x => celda(tipos, x, 'table_name') === 'TASK' && (celda(tipos, x, 'udf_type_label') || celda(tipos, x, 'udf_type_name')).trim().toLowerCase() === ETIQUETA_EV.toLowerCase());
  return f ? celda(tipos, f, 'udf_type_id') : null;
}

/** Performance % Complete (0–100) de la actividad i según su tipo de % completado. */
export function pctDesempeno(m: ModeloP6, i: number): number {
  const t = m.task, f = t.filas[i];
  const n = (c: string) => Number(celda(t, f, c)) || 0;
  const tipo = celda(t, f, 'complete_pct_type');
  let p: number;
  if (tipo === 'CP_Drtn') {
    const o = n('target_drtn_hr_cnt');
    p = celda(t, f, 'status_code') === 'TK_Complete' ? 100 : o > 0 ? ((o - n('remain_drtn_hr_cnt')) / o) * 100 : 0;
  } else if (tipo === 'CP_Units') {
    const a = n('act_work_qty'), r = n('remain_work_qty');
    p = a + r > 0 ? (a / (a + r)) * 100 : celda(t, f, 'status_code') === 'TK_Complete' ? 100 : 0;
  } else p = n('phys_complete_pct');
  return Math.max(0, Math.min(100, p));
}

const r2 = (x: number) => Math.round(x * 100) / 100;

/** BAC (Budgeted Total Cost) por task_id: asignaciones de recursos + gastos. */
export function bacPorTarea(m: ModeloP6): Map<string, number> {
  const out = new Map<string, number>();
  for (const tabla of ['TASKRSRC', 'PROJCOST']) {
    const tb = m.xer.tablas.get(tabla);
    for (const f of tb?.filas || []) {
      const id = celda(tb!, f, 'task_id');
      out.set(id, (out.get(id) ?? 0) + (Number(celda(tb!, f, 'target_cost')) || 0));
    }
  }
  return out;
}

/** EV por task_id (2 decimales) de todas las actividades con BAC; las demás no figuran (EV 0). */
export function valoresGanados(m: ModeloP6): Map<string, number> {
  const bac = bacPorTarea(m);
  const out = new Map<string, number>();
  const t = m.task;
  t.filas.forEach((f, i) => {
    const id = celda(t, f, 'task_id');
    const b = bac.get(id);
    if (b) out.set(id, r2((b * pctDesempeno(m, i)) / 100));
  });
  return out;
}

/**
 * Escribe el EV en «Earned Value Cost Calc.» de cada actividad: con BAC, su valor; sin BAC, 0 solo si ya tenía
 * un valor distinto (no se crean ceros en hitos). Devuelve cuántos valores cambiaron (null si el XER no tiene el campo).
 */
export function actualizarValorGanado(m: ModeloP6, log: Cambio[] = []): { cambios: number; total: number } | null {
  const udf = udfEvId(m);
  if (!udf) return null;
  const ev = valoresGanados(m);
  const idx = indiceUdf(m);
  const valores = m.xer.tablas.get('UDFVALUE');
  let cambios = 0, total = 0;
  const t = m.task;
  t.filas.forEach((f, i) => {
    const id = celda(t, f, 'task_id');
    const v = ev.get(id);
    total += v ?? 0;
    const existe = idx.get(`${id}|${udf}`);
    if (v == null && !existe) return;
    const nuevo = (v ?? 0).toFixed(2);
    const antes = existe && valores ? celda(valores, existe, 'udf_number') : '';
    if (antes !== '' && Math.abs((Number(antes) || 0) - Number(nuevo)) < 0.005) return;
    if (ponerUdf(m, i, udf, nuevo, log, idx) == null) cambios++;
  });
  return { cambios, total: r2(total) };
}
