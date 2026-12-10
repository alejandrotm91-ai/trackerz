/**
 * Visor de fechas de T₃ en el Gantt de la pestaña Cronograma (decisión del 10-dic-2026).
 * Convierte el XER de la nube en «actividades» con la misma forma que las del Master
 * (wbs «p.<código>», partidas y hojas), así el Gantt de Cronograma las dibuja con su
 * misma jerarquía, colores, filtros y diseño, pero con las fechas de T₃.
 * Solo consulta: no cambia nada del cronograma.
 */
import { celda, leerXer, type Xer } from './xer';
import { crearModelo } from './modelo';
import { listaWbs } from './edicion';
import { lineaBaseUdf } from './lineaBase';
import { totalesCosto } from './uso';
import { leerXerDeNube, type MetaXer } from './xerNube';

export interface VisorT3 {
  /** Partidas (WBS, esItemHoja false) y actividades (esItemHoja true) con la forma del Master. */
  actividades: any[];
  /** Fecha de datos del XER. */
  fechaDatos: Date | null;
  proyecto: string;
  meta: MetaXer | null;
  nActividades: number;
}

/** Minutos «ingenuos» del XER → Date local con la misma fecha y hora. */
const aFecha = (t: number | null | undefined): Date | null => {
  if (t == null || !isFinite(t)) return null;
  const d = new Date(t * 60000);
  return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes());
};

const minutos = (s: string): number | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(s || '');
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) / 60000 : null;
};

const ESTADO: Record<string, string> = { TK_NotStart: 'Not Started', TK_Active: 'In Progress', TK_Complete: 'Completed' };

/** Campos de usuario de texto de TASK por etiqueta sin el número delante («11.SubC» → «subc»). */
function udfsTexto(xer: Xer): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>();
  const tipos = xer.tablas.get('UDFTYPE'), valores = xer.tablas.get('UDFVALUE');
  if (!tipos || !valores) return out;
  const etq = new Map<string, string>();
  for (const f of tipos.filas) {
    if (celda(tipos, f, 'table_name') !== 'TASK') continue;
    etq.set(celda(tipos, f, 'udf_type_id'), celda(tipos, f, 'udf_type_label').trim().toLowerCase().replace(/^\d+\.\s*/, ''));
  }
  for (const f of valores.filas) {
    const k = etq.get(celda(valores, f, 'udf_type_id'));
    if (!k) continue;
    const v = celda(valores, f, 'udf_text').trim();
    if (!v) continue;
    const id = celda(valores, f, 'fk_id');
    (out.get(id) || out.set(id, new Map()).get(id)!).set(k, v);
  }
  return out;
}

/** Valor de campo de usuario «con dato» (vacío, «0», «-» o «Hito» = sin dato). */
const dato = (v: string | undefined) => (v && !['0', '-', 'hito'].includes(v.toLowerCase()) ? v : '');

export function visorDeXer(xer: Xer, meta: MetaXer | null = null): VisorT3 {
  const m = crearModelo(xer);
  const t = m.task;
  const wbs = listaWbs(m);
  const porId = new Map(wbs.map(o => [o.id, o]));
  const proyecto = wbs.find(o => o.proyecto)?.nombre || meta?.proyecto || '';
  const actividades: any[] = [];

  // Partidas: un nodo por WBS bajo el proyecto («p.3.6»); el nodo del proyecto no se dibuja
  for (const o of wbs) {
    if (o.proyecto || !o.rel) continue;
    actividades.push({ id: `wbs_${o.id}`, activityId: '', wbs: `p.${o.rel}`, descripcion: o.nombre, esItemHoja: false });
  }

  const lb = lineaBaseUdf(xer)?.act ?? {};
  const udf = udfsTexto(xer);
  const unidades = totalesCosto(m, 'units');
  let n = 0;
  t.filas.forEach(f => {
    const g = (c: string) => celda(t, f, c);
    const w = porId.get(g('wbs_id'));
    if (!w || w.proyecto || !w.rel) return;
    const estado = g('status_code');
    const cal = m.calendarios.get(g('clndr_id'));
    const hd = cal?.horasDia || 8;
    const ini = estado !== 'TK_NotStart' && g('act_start_date') ? minutos(g('act_start_date')) : minutos(g('early_start_date')) ?? minutos(g('target_start_date'));
    const fin = estado === 'TK_Complete' && g('act_end_date') ? minutos(g('act_end_date')) : minutos(g('early_end_date')) ?? minutos(g('target_end_date'));
    const tfH = g('total_float_hr_cnt');
    const cod = g('task_code');
    const u = udf.get(g('task_id'));
    const val = (k: string) => dato(u?.get(k));
    const bl = lb[cod];
    const cant = unidades.get(g('task_id'))?.b;
    actividades.push({
      id: cod,
      activityId: cod,
      wbs: `p.${w.rel}`,
      descripcion: g('task_name'),
      esItemHoja: true,
      start: aFecha(ini),
      finish: aFecha(fin),
      blStart: aFecha(bl?.[0] ?? null),
      blFinish: aFecha(bl?.[1] ?? null),
      // Holgura total en días enteros (como T₃); las terminadas no tienen
      totalFloat: tfH === '' || estado === 'TK_Complete' ? null : Math.round(Number(tfH) / hd),
      p6Status: ESTADO[estado] || estado,
      avanceAT: Number(g('phys_complete_pct')) || 0,
      grupo: val('grupos') || val('grupo'),
      componente: val('componente'),
      tipo: val('tipo'),
      subcontratista: val('subc') || val('subcontratista'),
      scap: val('scap'),
      cap: val('cap'),
      unit: val('unit'),
      pAc: val('p.ac'),
      ubicacion: val('ubicacion'),
      unidad: val('unidad'),
      cantidadCdo: cant ? Math.round(cant * 100) / 100 : undefined,
      esT3: true,
    });
    n++;
  });
  return { actividades, fechaDatos: aFecha(m.fechaDatos), proyecto, meta, nActividades: n };
}

let cache: Promise<VisorT3 | null> | null = null;

/** Lee el XER vigente de la nube (una vez por sesión; `recargar` vuelve a leerlo). */
export function cargarVisorT3(recargar = false): Promise<VisorT3 | null> {
  if (!cache || recargar) {
    cache = leerXerDeNube().then(r => (r ? visorDeXer(leerXer(r.texto), r.meta) : null));
    cache.catch(() => { cache = null; });
  }
  return cache;
}
