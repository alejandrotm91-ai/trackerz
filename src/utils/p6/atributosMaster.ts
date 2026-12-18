/**
 * Atributos del Master → campos de usuario de T₃ (decisión del 30-nov-2026), con el botón «Units ← Master».
 *
 * Las columnas que conversan se llaman igual en el Master (pestaña cdo) y en el XER:
 * Grupos → 01.Grupos, Ubicacion → 02.Ubicacion, Proceso → 03.Proceso, Partidas → 04.Partidas, Tipo → 05.Tipo,
 * CAP → 06.CAP, SCAP → 07.SCAP, Unit → 08.Unit, Componente → 10.Componente, Subcontratista → 11.SubC,
 * Resp → 29. Resp, UND → 30.Unidad, id.Orig → 32. Variacion y P.Ac → 36.P.Ac (los mismos que copia «M₃ Only»).
 * Enlace por Activity ID (actividades del Master y rubros de las p6). El Master manda: si su valor es distinto se
 * sobrescribe; si en el Master está vacío (o «0») no se toca lo que tenga T₃ (se cuenta aparte).
 */
import { celda } from './xer';
import type { ModeloP6 } from './modelo';
import { ponerUdf, indiceUdf, type Cambio } from './edicion';
import { UDF_DESDE_MASTER } from './soloMaster';
import type { Actividad } from '../../types';

/** Campo de usuario de T₃ ← columna del Master. */
export const ATRIBUTOS_MASTER: [string, (a: Actividad) => string][] = [
  ...UDF_DESDE_MASTER,
  ['30.Unidad', a => a.unidad || ''],
];

export interface CambioAtributo { i: number; cod: string; udfId: string; etiqueta: string; antes: string; despues: string }

export interface ResumenAtributos {
  cambios: CambioAtributo[];
  /** Por campo: cuántos cambian, cuántos ya coinciden y cuántos tienen dato en T₃ pero no en el Master (no se tocan). */
  porCampo: { etiqueta: string; cambian: number; iguales: number; soloT3: number }[];
  actividades: number;
  enMaster: number;
}

const vacio = (v: string) => !v || v === '0';

export function compararAtributosMaster(m: ModeloP6, master: Actividad[]): ResumenAtributos {
  const t = m.task;
  const tipos = m.xer.tablas.get('UDFTYPE'), valores = m.xer.tablas.get('UDFVALUE');
  const idUdf = new Map<string, string>();
  for (const f of tipos?.filas || []) if (celda(tipos!, f, 'table_name') === 'TASK') idUdf.set(celda(tipos!, f, 'udf_type_label'), celda(tipos!, f, 'udf_type_id'));
  const actual = new Map<string, string>();
  for (const f of valores?.filas || []) actual.set(`${celda(valores!, f, 'fk_id')}|${celda(valores!, f, 'udf_type_id')}`, celda(valores!, f, 'udf_text') || celda(valores!, f, 'udf_number'));
  // Actividades del Master y rubros de las p6, por Activity ID
  const porId = new Map<string, Actividad>();
  for (const a of master) {
    if (a.activityId && !porId.has(String(a.activityId).trim())) porId.set(String(a.activityId).trim(), a);
    for (const h of a.hijosP6 || []) if (h.activityId && !porId.has(String(h.activityId).trim())) porId.set(String(h.activityId).trim(), h as unknown as Actividad);
  }
  const campos = ATRIBUTOS_MASTER.map(([etq, fn]) => ({ etiqueta: etq, id: idUdf.get(etq) || '', fn, cambian: 0, iguales: 0, soloT3: 0 })).filter(c => c.id);
  const cambios: CambioAtributo[] = [];
  let enMaster = 0;
  t.filas.forEach((f, i) => {
    const cod = celda(t, f, 'task_code');
    const a = porId.get(cod);
    if (!a) return;
    enMaster++;
    const taskId = celda(t, f, 'task_id');
    for (const c of campos) {
      const nuevo = String(c.fn(a) ?? '').trim();
      const antes = (actual.get(`${taskId}|${c.id}`) || '').trim();
      if (vacio(nuevo)) { if (!vacio(antes)) c.soloT3++; continue; }
      if (antes === nuevo) { c.iguales++; continue; }
      c.cambian++;
      cambios.push({ i, cod, udfId: c.id, etiqueta: c.etiqueta, antes, despues: nuevo });
    }
  });
  return {
    cambios, actividades: t.filas.length, enMaster,
    porCampo: campos.map(c => ({ etiqueta: c.etiqueta, cambian: c.cambian, iguales: c.iguales, soloT3: c.soloT3 })),
  };
}

/** Aplica los cambios (cada uno queda en el registro de cambios como «UDF …»). Devuelve los que fallaron. */
export function aplicarAtributosMaster(m: ModeloP6, cambios: CambioAtributo[], log: Cambio[]): string[] {
  const errores: string[] = [];
  const indice = indiceUdf(m);
  for (const c of cambios) {
    const e = ponerUdf(m, c.i, c.udfId, c.despues, log, indice);
    if (e) errores.push(`${c.cod} ${c.etiqueta}: ${e}`);
  }
  return errores;
}
