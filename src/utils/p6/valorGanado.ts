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
/** Planned Value (PV) = «Plan a la fecha» de pg-004 (columna G), cargado con «Units & attributes ← Master». */
export const ETIQUETA_PV = '17.Planned Value';
/** Schedule Variance = EV − PV, se pone al día con el EV. */
export const ETIQUETA_SV = 'Schedule Variance Calc.';

/** udf_type_id del campo de usuario de actividades con esa etiqueta (sin distinguir mayúsculas; null si no está). */
function udfPorEtiqueta(m: ModeloP6 | null, etiqueta: string): string | null {
  const tipos = m?.xer.tablas.get('UDFTYPE');
  if (!tipos) return null;
  const f = tipos.filas.find(x => celda(tipos, x, 'table_name') === 'TASK' && (celda(tipos, x, 'udf_type_label') || celda(tipos, x, 'udf_type_name')).trim().toLowerCase() === etiqueta.toLowerCase());
  return f ? celda(tipos, f, 'udf_type_id') : null;
}

/** udf_type_id del campo «Earned Value Cost Calc.» de actividades (null si el XER no lo tiene). */
export function udfEvId(m: ModeloP6 | null): string | null { return udfPorEtiqueta(m, ETIQUETA_EV); }
/** udf_type_id del campo «17.Planned Value». */
export function udfPvId(m: ModeloP6 | null): string | null { return udfPorEtiqueta(m, ETIQUETA_PV); }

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

/** Valor numérico guardado de un campo de usuario por task_id. */
export function valoresNumUdf(m: ModeloP6, udf: string | null): Map<string, number> {
  const out = new Map<string, number>();
  const v = m.xer.tablas.get('UDFVALUE');
  if (!udf || !v) return out;
  for (const f of v.filas) if (celda(v, f, 'udf_type_id') === udf) out.set(celda(v, f, 'fk_id'), Number(celda(v, f, 'udf_number')) || 0);
  return out;
}

/** AC (Actual Cost) por task_id = Actual Total Cost: act_reg_cost + act_ot_cost de TASKRSRC + act_cost de PROJCOST. */
export function costoRealPorTarea(m: ModeloP6): Map<string, number> {
  const out = new Map<string, number>();
  const tr = m.xer.tablas.get('TASKRSRC'), pc = m.xer.tablas.get('PROJCOST');
  for (const f of tr?.filas || []) {
    const id = celda(tr!, f, 'task_id');
    out.set(id, (out.get(id) ?? 0) + (Number(celda(tr!, f, 'act_reg_cost')) || 0) + (Number(celda(tr!, f, 'act_ot_cost')) || 0));
  }
  for (const f of pc?.filas || []) {
    const id = celda(pc!, f, 'task_id');
    out.set(id, (out.get(id) ?? 0) + (Number(celda(pc!, f, 'act_cost')) || 0));
  }
  return out;
}

/** PV / EV / AC de una actividad o de un grupo (sumados). */
export interface ValorGanadoAct { pv: number; ev: number; ac: number }

/**
 * Gestión del valor ganado por task_id (decisión del 3-dic-2026): PV = «17.Planned Value» (pg-004), EV en vivo
 * (BAC × Performance % Complete) y AC = Actual Total Cost. De ahí SV = EV − PV, CV = EV − AC, SPI = EV ÷ PV y
 * CPI = EV ÷ AC (`indices`). Solo figuran las actividades con alguno de los tres.
 */
export function valorGanadoPorTarea(m: ModeloP6): Map<string, ValorGanadoAct> {
  const pv = valoresNumUdf(m, udfPvId(m)), ev = valoresGanados(m), ac = costoRealPorTarea(m);
  const out = new Map<string, ValorGanadoAct>();
  for (const f of m.task.filas) {
    const id = celda(m.task, f, 'task_id');
    const x = { pv: pv.get(id) ?? 0, ev: ev.get(id) ?? 0, ac: ac.get(id) ?? 0 };
    if (x.pv || x.ev || x.ac) out.set(id, x);
  }
  return out;
}

/** SV, CV, SPI y CPI de unos PV / EV / AC (los índices, null si el divisor es 0). En los grupos, de los valores sumados. */
export function indices(x: ValorGanadoAct): { sv: number; cv: number; spi: number | null; cpi: number | null } {
  return { sv: r2(x.ev - x.pv), cv: r2(x.ev - x.ac), spi: Math.abs(x.pv) > 0.005 ? x.ev / x.pv : null, cpi: Math.abs(x.ac) > 0.005 ? x.ev / x.ac : null };
}

export interface CambioPlanned { i: number; cod: string; antes: number | null; despues: number }

/**
 * «17.Planned Value» ← «Plan a la fecha» de pg-004 por Activity ID (`planAFechaPorId`): las actividades de T₃ que
 * están en pg-004 toman su G; las que no están pasan a 0 si tenían otro valor (no tienen venta planificada a la fecha).
 */
export function compararPlannedValue(m: ModeloP6, plan: Map<string, number>): { cambios: CambioPlanned[]; iguales: number; enPg: number; aCero: number; total: number } | null {
  const udf = udfPvId(m);
  if (!udf || !plan.size) return null;
  const actual = valoresNumUdf(m, udf);
  const cambios: CambioPlanned[] = [];
  let iguales = 0, enPg = 0, aCero = 0, total = 0;
  m.task.filas.forEach((f, i) => {
    const id = celda(m.task, f, 'task_id'), cod = celda(m.task, f, 'task_code').trim();
    const g = plan.get(cod);
    const antes = actual.has(id) ? actual.get(id)! : null;
    if (g != null) { enPg++; total += g; }
    const despues = r2(g ?? 0);
    if (g == null && (antes == null || Math.abs(antes) < 0.005)) return;
    if (antes != null && Math.abs(antes - despues) < 0.005) { iguales++; return; }
    if (g == null) aCero++;
    cambios.push({ i, cod, antes, despues });
  });
  return { cambios, iguales, enPg, aCero, total: r2(total) };
}

export function aplicarPlannedValue(m: ModeloP6, cambios: CambioPlanned[], log: Cambio[]): string[] {
  const udf = udfPvId(m);
  if (!udf) return ['«17.Planned Value» is not in the XER'];
  const idx = indiceUdf(m), errores: string[] = [];
  for (const c of cambios) { const e = ponerUdf(m, c.i, udf, c.despues.toFixed(2), log, idx); if (e) errores.push(`${c.cod}: ${e}`); }
  return errores;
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
  // «Schedule Variance Calc.» = EV − PV (con «17.Planned Value»), con la misma regla: no se crean ceros nuevos
  const svUdf = udfPorEtiqueta(m, ETIQUETA_SV), pvUdf = udfPvId(m);
  if (svUdf && pvUdf) {
    // Se leen del mismo índice (sin volver a recorrer UDFVALUE)
    const guardado = (id: string, campo: string): number | undefined => {
      const fila = valores && idx.get(`${id}|${campo}`);
      return fila ? Number(celda(valores, fila, 'udf_number')) || 0 : undefined;
    };
    t.filas.forEach((f, i) => {
      const id = celda(t, f, 'task_id');
      const sv = r2((ev.get(id) ?? 0) - (guardado(id, pvUdf) ?? 0));
      const antes = guardado(id, svUdf);
      if (antes == null ? Math.abs(sv) < 0.005 : Math.abs(antes - sv) < 0.005) return;
      if (ponerUdf(m, i, svUdf, sv.toFixed(2), log, idx) == null) cambios++;
    });
  }
  return { cambios, total: r2(total) };
}
