import { eq, sql } from 'drizzle-orm';
import type { Db } from './index.ts';
import { masterPlans, masterWeeks, masterItems } from './schema.ts';
import type { MasterCdoPlanDoc, MasterCdoWeek, MasterCdoItem } from '../types/masterCdo.ts';

// D1 permite como máximo 100 parámetros por consulta y ~100 KB por sentencia.
const MAX_PARAMS = 99;
const MAX_BYTES = 60_000;

function normalizeItem(item: MasterCdoItem): MasterCdoItem {
  return {
    ...item,
    wbs: item.wbs || '',
    idOrig: item.idOrig || '',
    activityId: item.activityId || '',
    descripcion: item.descripcion || '',
    unidad: item.unidad || '',
    cantidadPresupuesto: item.cantidadPresupuesto || 0,
    precio: item.precio || 0,
    // Step 0 es un valor real (la partida no vende: p. ej. suministros .A); antes `|| 1` lo volvía 1 (16-dic-2026)
    step: item.step === null || item.step === undefined || (item.step as unknown) === '' ? 1 : Number(item.step) || 0,
    venta: item.venta || 0,
    subcontratista: item.subcontratista || '',
    pAc: item.pAc || '',
    cap: item.cap || '',
    scap: item.scap || '',
    proceso: item.proceso || '',
    status: item.status || '',
    esItemHoja: item.esItemHoja ?? true,
    wbsRaw: item.wbsRaw || '',
    wbsDesc: item.wbsDesc || '',
    macro: item.macro || '',
    grupo: item.grupo || '',
    tipo: item.tipo || '',
    partidas: item.partidas || '',
    componente: item.componente || '',
    unit: item.unit || '',
    ubicacion: item.ubicacion || '',
    resp: item.resp || '',
    notas: item.notas || '',
    cantidadesSemanales: item.cantidadesSemanales || {},
    ventasSemanales: item.ventasSemanales || {},
  };
}

/** Agrupa filas en lotes que respetan los límites de D1. */
function chunkRows<T>(rows: T[], columns: number, sizeOf: (row: T) => number): T[][] {
  const perStatement = Math.floor(MAX_PARAMS / columns);
  const chunks: T[][] = [];
  let current: T[] = [];
  let bytes = 0;
  for (const row of rows) {
    const rowBytes = sizeOf(row);
    if (current.length > 0 && (current.length >= perStatement || bytes + rowBytes > MAX_BYTES)) {
      chunks.push(current);
      current = [];
      bytes = 0;
    }
    current.push(row);
    bytes += rowBytes;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

/** Otra persona guardó el Master entre que se comprobó la versión y se escribió. */
export class ConflictoVersion extends Error {}

/**
 * Guarda el plan escribiendo solo lo que cambia. `partidas` trae todas las filas (`items`) o, si son las mismas de la
 * nube, solo las que cambiaron (`cambios`). `version` = updatedAt que se reemplaza; si la nube ya tiene otra, no se
 * escribe nada (ConflictoVersion).
 */
export async function saveMasterPlanToDb(
  db: Db,
  planId: string,
  planData: MasterCdoPlanDoc,
  partidas: { items?: MasterCdoItem[]; cambios?: MasterCdoItem[] },
  version?: string
) {
  const actual = await getMasterPlanMeta(db, planId);
  if (version ? actual?.updatedAt !== version : !!partidas.cambios) throw new ConflictoVersion();

  const planValues = {
    id: planId,
    fileName: planData.fileName,
    totalRows: planData.totalRows,
    updatedAt: planData.updatedAt,
    updatedBy: planData.updatedBy,
    totales: planData.totales,
  };

  const weekRows = (planData.semanas ?? []).map(w => ({
    id: `${planId}_${w.id}`, // prefijo con planId para garantizar unicidad
    planId,
    fecha: w.fecha,
    label: w.label,
    cerrada: w.cerrada || false,
  }));
  const itemRows = (partidas.cambios ?? partidas.items ?? []).map(item => {
    const normalized = normalizeItem(item);
    return { id: `${planId}_${item.id}`, planId, wbs: normalized.wbs, data: normalized };
  });
  if (new Set(itemRows.map(r => r.id)).size !== itemRows.length) throw new Error('Hay partidas con el mismo identificador.');

  const { id: _id, ...planSet } = planValues;
  const statements: any[] = [];
  if (actual?.updatedAt) {
    // El batch es una sola transacción: si la versión ya no es la leída, file_name queda nulo, la columna no lo admite
    // y no se escribe nada.
    statements.push(db.update(masterPlans).set({
      ...planSet,
      fileName: sql`CASE WHEN ${masterPlans.updatedAt} = ${actual.updatedAt} THEN ${planValues.fileName} END`,
    }).where(eq(masterPlans.id, planId)));
  } else {
    statements.push(db.insert(masterPlans).values(planValues).onConflictDoUpdate({ target: masterPlans.id, set: planSet }));
  }

  const semanasNube = await db.select().from(masterWeeks).where(eq(masterWeeks.planId, planId));
  const firma = (ws: typeof weekRows) => JSON.stringify(ws.map(w => [w.id, w.fecha, w.label, w.cerrada]));
  if (firma(semanasNube as typeof weekRows) !== firma(weekRows)) {
    statements.push(db.delete(masterWeeks).where(eq(masterWeeks.planId, planId)));
    for (const chunk of chunkRows(weekRows, 5, w => JSON.stringify(w).length)) {
      statements.push(db.insert(masterWeeks).values(chunk));
    }
  }

  // Con otras filas (o en otro orden, que es el de lectura) se reemplazan todas
  if (!partidas.cambios) {
    const ids = await db.select({ id: masterItems.id }).from(masterItems).where(eq(masterItems.planId, planId));
    if (ids.length !== itemRows.length || ids.some((r, i) => r.id !== itemRows[i].id)) {
      statements.push(db.delete(masterItems).where(eq(masterItems.planId, planId)));
    }
  }
  for (const chunk of chunkRows(itemRows, 4, r => JSON.stringify(r.data).length + 200)) {
    statements.push(db.insert(masterItems).values(chunk).onConflictDoUpdate({
      target: masterItems.id,
      set: { wbs: sql`excluded.wbs`, data: sql`excluded.data` },
      setWhere: sql`${masterItems.data} IS NOT excluded.data`,
    }));
  }

  try {
    await db.batch(statements as [any, ...any[]]);
  } catch (error: any) {
    if (/NOT NULL constraint failed: master_plans\.file_name/.test(`${error?.message} ${error?.cause?.message}`)) throw new ConflictoVersion();
    console.error("Database query failed (saveMasterPlanToDb):", error);
    throw new Error("Failed to save master plan to D1.", { cause: error });
  }
}

/** Solo la cabecera del plan (fecha de la última sincronización), sin descargar las partidas. */
export async function getMasterPlanMeta(db: Db, planId: string) {
  const plans = await db.select({
    updatedAt: masterPlans.updatedAt,
    updatedBy: masterPlans.updatedBy,
    fileName: masterPlans.fileName,
    totalRows: masterPlans.totalRows,
  }).from(masterPlans).where(eq(masterPlans.id, planId));
  return plans[0] || null;
}

export async function getMasterPlanFromDb(db: Db, planId: string) {
  try {
    const plans = await db.select().from(masterPlans).where(eq(masterPlans.id, planId));
    if (plans.length === 0) return null;

    const plan = plans[0];
    const weeksData = await db.select().from(masterWeeks).where(eq(masterWeeks.planId, planId));
    const itemsData = await db.select().from(masterItems).where(eq(masterItems.planId, planId));

    const semanas: MasterCdoWeek[] = weeksData.map(w => ({
      id: w.id.replace(`${planId}_`, ''),
      fecha: w.fecha,
      label: w.label,
      cerrada: w.cerrada || false,
    }));

    const items: MasterCdoItem[] = itemsData.map(i => {
      const data = i.data as MasterCdoItem;
      return { ...data, id: i.id.replace(`${planId}_`, '') };
    });

    return {
      planDoc: {
        id: plan.id,
        fileName: plan.fileName,
        totalRows: plan.totalRows || 0,
        updatedAt: plan.updatedAt || '',
        updatedBy: plan.updatedBy || '',
        totales: plan.totales as any,
        semanas,
      } as MasterCdoPlanDoc,
      items,
    };
  } catch (error) {
    console.error("Database query failed (getMasterPlanFromDb):", error);
    throw new Error("Failed to load master plan from D1.", { cause: error });
  }
}
