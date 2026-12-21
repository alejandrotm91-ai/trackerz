/**
 * Window Analysis — AACE RP 29R-03, MIP 3.4 «Observational / Dynamic / Contemporaneous Split».
 *
 * Para cada par de actualizaciones consecutivas N → N+1 se arma el programa intermedio H (half-step):
 * una copia de N con SOLO el avance de N+1 (inicio real, fin real, % que sube y duración restante que
 * baja; 3.4.K.4.b) y la fecha de datos de N+1. Recalculado con el mismo motor:
 *   H − N   = efecto del avance del período (slippage / gain by progress)
 *   N+1 − H = efecto de las revisiones que no son avance (lógica, duraciones, restricciones, calendarios…)
 * y los dos suman N+1 − N (3.4.K.4.f). Las actividades se enlazan por Activity ID (task_code): cada corte
 * es otro proyecto de P6 y los task_id cambian.
 * Signo: positivo = el fin se va más tarde (retraso), negativo = más temprano (ganancia), en días calendario.
 */
import { Calendario, aMinutos, type Minutos } from './calendario';
import { programar, rutaMasLarga, esLoe, holguraHaciaFin, type ActividadCpm, type Rel } from './cpm';
import { crearModelo, entradasCpm, lagSsDesdeInicioTemprano, type ModeloP6 } from './modelo';
import { clasificacionXer, type Clasificacion } from './vistaEjecucion';
import { calcularFloatPaths, rutasGuardadas } from './floatPaths';
import { opcionesFloatPaths } from './edicion';
import { celda, type TablaXer, type Xer } from './xer';

const DIA = 1440;

/** Huella de un XER, para que el informe diga con qué archivos se hizo. */
export interface HuellaXer {
  archivo: string;
  bytes: number;
  /** SHA-256 del archivo (hex). */
  sha256: string;
  proyecto: string;
  nombreProyecto: string;
  fechaDatos: Minutos;
  /** Fecha de exportación de la cabecera ERMHDR. */
  exportado: string;
  version: string;
  nAct: number;
  nRel: number;
  mustFinishBy: Minutos | null;
  /** Opciones de programación de SCHEDOPTIONS (sched_*). */
  opciones: Record<string, string>;
}

export async function sha256(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, '0')).join('');
}

export function huellaDe(archivo: string, bytes: number, hash: string, x: Xer): HuellaXer {
  const proj = x.tablas.get('PROJECT');
  const p = proj?.filas[0];
  const g = (c: string) => (proj && p ? celda(proj, p, c) : '');
  const wbs = x.tablas.get('PROJWBS');
  let nombreProyecto = '';
  if (wbs) for (const f of wbs.filas) if (celda(wbs, f, 'proj_node_flag') === 'Y') { nombreProyecto = celda(wbs, f, 'wbs_name'); break; }
  const so = x.tablas.get('SCHEDOPTIONS');
  const opciones: Record<string, string> = {};
  if (so?.filas[0]) so.campos.forEach((c, i) => { if (c.startsWith('sched_')) opciones[c] = so.filas[0][i] ?? ''; });
  return {
    archivo, bytes, sha256: hash,
    proyecto: g('proj_short_name'), nombreProyecto,
    fechaDatos: aMinutos(g('last_recalc_date')) ?? aMinutos(g('plan_start_date')) ?? 0,
    exportado: x.cabecera[1] || '', version: x.cabecera[0] || '',
    nAct: x.tablas.get('TASK')?.filas.length || 0,
    nRel: x.tablas.get('TASKPRED')?.filas.length || 0,
    mustFinishBy: aMinutos(g('plan_end_date')),
    opciones,
  };
}

/**
 * Huella rápida desde el texto, sin leer el XER entero (para ordenar 50 archivos por fecha de datos sin
 * partir todas sus filas): solo PROJECT, SCHEDOPTIONS, el nodo proyecto de PROJWBS y el nº de filas de TASK / TASKPRED.
 */
export function huellaTexto(archivo: string, bytes: number, hash: string, texto: string): HuellaXer {
  const tablas = new Map<string, TablaXer>();
  const quiero = new Set(['PROJECT', 'SCHEDOPTIONS']);
  let cabecera: string[] = [];
  let actual = '', campos: string[] = [];
  let nAct = 0, nRel = 0, nombreProyecto = '';
  let iNodo = -1, iNombre = -1;
  let pos = 0;
  while (pos < texto.length) {
    let fin = texto.indexOf('\n', pos);
    if (fin < 0) fin = texto.length;
    const linea = texto.charCodeAt(fin - 1) === 13 ? texto.slice(pos, fin - 1) : texto.slice(pos, fin);
    pos = fin + 1;
    if (linea.startsWith('%R\t')) {
      if (actual === 'TASK') nAct++;
      else if (actual === 'TASKPRED') nRel++;
      else if (quiero.has(actual)) tablas.get(actual)!.filas.push(linea.slice(3).split('\t'));
      else if (actual === 'PROJWBS' && !nombreProyecto && iNodo >= 0) {
        const f = linea.slice(3).split('\t');
        if (f[iNodo] === 'Y') nombreProyecto = f[iNombre] ?? '';
      }
    } else if (linea.startsWith('%T\t')) actual = linea.slice(3);
    else if (linea.startsWith('%F\t')) {
      campos = linea.slice(3).split('\t');
      if (quiero.has(actual)) { const idx: Record<string, number> = {}; campos.forEach((c, i) => { idx[c] = i; }); tablas.set(actual, { nombre: actual, campos, filas: [], idx }); }
      if (actual === 'PROJWBS') { iNodo = campos.indexOf('proj_node_flag'); iNombre = campos.indexOf('wbs_name'); }
    } else if (linea.startsWith('ERMHDR')) cabecera = linea.split('\t').slice(1);
  }
  const h = huellaDe(archivo, bytes, hash, { cabecera, tablas, orden: [] });
  return { ...h, nombreProyecto, nAct, nRel };
}

/** Un programa calculado con el motor de T₃. */
export interface Programa {
  m: ModeloP6;
  acts: ActividadCpm[];
  rels: Rel[];
  fin: Minutos;
  lp: Set<number>;
  /** task_code → índice en TASK. */
  porCodigo: Map<string, number>;
  /** Comparación con las fechas que trae el XER (no terminadas): nº con fin temprano distinto y fin del proyecto guardado. */
  motor: { distintas: number; finGuardado: Minutos | null };
}

export function calcularPrograma(x: Xer): Programa {
  const m = crearModelo(x);
  const { acts, rels } = entradasCpm(m);
  const res = programar(acts, rels, { fechaDatos: m.fechaDatos, finProyecto: m.finProyecto, lagSsDesdeInicioTemprano: lagSsDesdeInicioTemprano(m) });
  const lp = rutaMasLarga(acts, rels, res.finTemprano);
  const t = m.task;
  const porCodigo = new Map<string, number>();
  let distintas = 0, finGuardado: Minutos | null = null;
  t.filas.forEach((f, i) => {
    porCodigo.set(celda(t, f, 'task_code'), i);
    if (celda(t, f, 'status_code') === 'TK_Complete') return;
    const ee = aMinutos(celda(t, f, 'early_end_date'));
    if (ee == null) return;
    if (!esLoe(acts[i])) finGuardado = finGuardado == null ? ee : Math.max(finGuardado, ee);
    if (acts[i].EF != null && Math.abs(acts[i].EF! - ee) > 1) distintas++;
  });
  return { m, acts, rels, fin: res.finTemprano, lp, porCodigo, motor: { distintas, finGuardado } };
}

/** Inicio y fin que muestra T₃: real si lo hay, si no el temprano. */
const inicioDe = (a: ActividadCpm) => (a.estado !== 'NoIniciada' && a.inicioReal != null ? a.inicioReal : a.ES ?? null);
const finDeAct = (a: ActividadCpm) => (a.estado === 'Terminada' && a.finReal != null ? a.finReal : a.EF ?? null);

/** Fin de la actividad de control (null = fin del proyecto). */
export function finSeguimiento(p: Programa, codigo: string | null): Minutos | null {
  if (!codigo) return p.fin;
  const i = p.porCodigo.get(codigo);
  return i === undefined ? null : finDeAct(p.acts[i]);
}

// ── Half-step ──────────────────────────────────────────────────────────────────────────────────

export interface AvanceAplicado {
  inicios: number;
  fines: number;
  pct: number;
  restante: number;
}

export type TipoMolestia = 'nombre' | 'inicio_real' | 'fin_real' | 'retroceso' | 'opciones';

export interface Molestia {
  tipo: TipoMolestia;
  codigo: string;
  nombre: string;
  antes: string;
  despues: string;
}

const ORDEN_ESTADO: Record<string, number> = { TK_NotStart: 0, TK_Active: 1, TK_Complete: 2 };

function copiarTabla(t: TablaXer): TablaXer {
  return { ...t, filas: t.filas.map(f => f.slice()) };
}

/**
 * H = N con el avance de N+1 (3.4.K.4.a–c). Solo cambia TASK y la fecha de datos de PROJECT; el resto
 * de tablas (lógica, calendarios, restricciones) son las de N. Las correcciones de fechas reales ya
 * informadas y el avance que retrocede no se aplican: son «nuisances» (3.4.K.4.h), se listan aparte.
 */
export function crearHalfStep(xN: Xer, xN1: Xer): { xer: Xer; avance: AvanceAplicado; molestias: Molestia[] } {
  const tN = xN.tablas.get('TASK')!, t1 = xN1.tablas.get('TASK')!;
  const task = copiarTabla(tN);
  const proj = copiarTabla(xN.tablas.get('PROJECT')!);
  const p1 = xN1.tablas.get('PROJECT')!;
  const ddN1 = celda(p1, p1.filas[0], 'last_recalc_date');
  proj.filas[0][proj.idx.last_recalc_date] = ddN1;
  const tablas = new Map(xN.tablas);
  tablas.set('TASK', task);
  tablas.set('PROJECT', proj);
  const porCodigo1 = new Map<string, string[]>();
  for (const f of t1.filas) porCodigo1.set(celda(t1, f, 'task_code'), f);
  const avance: AvanceAplicado = { inicios: 0, fines: 0, pct: 0, restante: 0 };
  const molestias: Molestia[] = [];
  const g = (f: string[], c: string) => celda(task, f, c);
  const g1 = (f: string[], c: string) => celda(t1, f, c);
  const put = (f: string[], c: string, v: string) => { const i = task.idx[c]; if (i !== undefined) f[i] = v; };
  for (const f of task.filas) {
    const codigo = g(f, 'task_code');
    const f1 = porCodigo1.get(codigo);
    if (!f1) continue;
    const nombre = g(f, 'task_name');
    if (g1(f1, 'task_name') !== nombre) molestias.push({ tipo: 'nombre', codigo, nombre, antes: nombre, despues: g1(f1, 'task_name') });
    const st0 = g(f, 'status_code'), st1 = g1(f1, 'status_code');
    const o0 = ORDEN_ESTADO[st0] ?? 0, o1 = ORDEN_ESTADO[st1] ?? 0;
    const as0 = g(f, 'act_start_date'), as1 = g1(f1, 'act_start_date');
    const af0 = g(f, 'act_end_date'), af1 = g1(f1, 'act_end_date');
    if (as0 && as1 && as0.slice(0, 16) !== as1.slice(0, 16)) molestias.push({ tipo: 'inicio_real', codigo, nombre, antes: as0, despues: as1 });
    if (af0 && af1 && af0.slice(0, 16) !== af1.slice(0, 16)) molestias.push({ tipo: 'fin_real', codigo, nombre, antes: af0, despues: af1 });
    if (o1 < o0) { molestias.push({ tipo: 'retroceso', codigo, nombre, antes: st0, despues: st1 }); continue; }
    // Inicio real
    if (o1 >= 1 && o0 === 0 && as1) {
      put(f, 'act_start_date', as1);
      put(f, 'status_code', 'TK_Active');
      avance.inicios++;
    }
    // Fin real
    if (o1 === 2 && o0 < 2) {
      if (!g(f, 'act_start_date')) put(f, 'act_start_date', as1 || af1);
      put(f, 'act_end_date', af1 || ddN1);
      put(f, 'status_code', 'TK_Complete');
      put(f, 'remain_drtn_hr_cnt', '0');
      put(f, 'phys_complete_pct', g1(f1, 'phys_complete_pct') || '100');
      avance.fines++;
      continue;
    }
    if (o1 === 0) continue; // sin iniciar: lo que cambie es revisión, no avance
    // % que sube
    const pc0 = Number(g(f, 'phys_complete_pct')) || 0, pc1 = Number(g1(f1, 'phys_complete_pct')) || 0;
    if (pc1 > pc0) { put(f, 'phys_complete_pct', g1(f1, 'phys_complete_pct')); avance.pct++; }
    // Duración restante que baja
    const rd0 = Number(g(f, 'remain_drtn_hr_cnt')), rd1 = Number(g1(f1, 'remain_drtn_hr_cnt'));
    if (g1(f1, 'remain_drtn_hr_cnt') !== '' && isFinite(rd1) && (!isFinite(rd0) || g(f, 'remain_drtn_hr_cnt') === '' || rd1 < rd0)) {
      put(f, 'remain_drtn_hr_cnt', g1(f1, 'remain_drtn_hr_cnt'));
      avance.restante++;
    }
    // Suspensión / reanudación informadas en el período
    for (const c of ['suspend_date', 'resume_date']) if (g1(f1, c) && g1(f1, c) !== g(f, c)) put(f, c, g1(f1, c));
  }
  return { xer: { cabecera: xN.cabecera, tablas, orden: xN.orden }, avance, molestias };
}

// ── Catálogo de revisiones (no avance) entre N y N+1 ────────────────────────────────────────────

export type TipoRevision =
  | 'act_nueva' | 'act_borrada' | 'rel_nueva' | 'rel_borrada' | 'rel_tipo' | 'rel_desfase'
  | 'restriccion' | 'dur_original' | 'rest_aumenta' | 'rest_no_iniciada' | 'calendario_asig'
  | 'calendario_dias' | 'tipo_act' | 'must_finish_by';

/** Etiquetas en inglés (la interfaz de T₃ está en inglés), en el orden de 3.4.K.4. */
export const TIPOS_REVISION: { id: TipoRevision; nombre: string }[] = [
  { id: 'act_nueva', nombre: 'Activity added' },
  { id: 'act_borrada', nombre: 'Activity deleted' },
  { id: 'rel_nueva', nombre: 'Relationship added' },
  { id: 'rel_borrada', nombre: 'Relationship deleted' },
  { id: 'rel_tipo', nombre: 'Relationship type changed' },
  { id: 'rel_desfase', nombre: 'Lag changed' },
  { id: 'restriccion', nombre: 'Constraint added / deleted / changed' },
  { id: 'dur_original', nombre: 'Original Duration changed' },
  { id: 'rest_aumenta', nombre: 'Remaining Duration increased (started)' },
  { id: 'rest_no_iniciada', nombre: 'Remaining Duration changed (not started)' },
  { id: 'calendario_asig', nombre: 'Calendar assignment changed' },
  { id: 'calendario_dias', nombre: 'Calendar work days / holidays changed' },
  { id: 'tipo_act', nombre: 'Activity type changed' },
  { id: 'must_finish_by', nombre: 'Must Finish By changed' },
];

export const TIPOS_MOLESTIA: { id: TipoMolestia; nombre: string }[] = [
  { id: 'nombre', nombre: 'Activity name changed (same ID)' },
  { id: 'inicio_real', nombre: 'Actual Start changed after being reported' },
  { id: 'fin_real', nombre: 'Actual Finish changed after being reported' },
  { id: 'retroceso', nombre: 'Progress reversed (status went back)' },
  { id: 'opciones', nombre: 'Scheduling option changed' },
];

export interface Revision {
  tipo: TipoRevision;
  /** Activity ID (en relaciones, la sucesora). */
  codigo: string;
  nombre: string;
  /** En relaciones, la predecesora. */
  pred?: string;
  antes: string;
  despues: string;
  /** 'LP' en la ruta más larga de H o N+1, 'NC' casi crítica, '' ninguna. */
  ruta: 'LP' | 'NC' | '';
}

const dias = (h: number, cal: Calendario | undefined) => Math.round((h / (cal?.horasDia || 8)) * 10) / 10;
const textoDias = (h: string, cal: Calendario | undefined) => (h === '' ? '' : `${dias(Number(h) || 0, cal)} d`);
const TIPO_REL_TXT: Record<string, string> = { PR_FS: 'FS', PR_SS: 'SS', PR_FF: 'FF', PR_SF: 'SF' };
const CSTR_TXT: Record<string, string> = {
  CS_MSO: 'Start On', CS_MSOA: 'Start On or After', CS_MSOB: 'Start On or Before', CS_MEO: 'Finish On',
  CS_MEOA: 'Finish On or After', CS_MEOB: 'Finish On or Before', CS_ALAP: 'As Late As Possible',
  CS_MANDSTART: 'Mandatory Start', CS_MANDFIN: 'Mandatory Finish',
};
const textoRestr = (t: string, d: string) => (t ? `${CSTR_TXT[t] || t}${d ? ` ${d.slice(0, 10)}` : ''}` : '');

/**
 * Holgura hacia el fin de control de cada actividad (minutos de trabajo; NaN = no conduce a él), solo por la lógica:
 * `holguraHaciaFin` del CPM anclado en la actividad de control (si sigue viva) o en el fin temprano del proyecto.
 * Se calcula una vez por programa y actividad de control.
 */
const cacheHc = new WeakMap<Programa, Map<string, Float64Array>>();
export function holguraControl(p: Programa, seg: string | null): Float64Array {
  const m = cacheHc.get(p) ?? cacheHc.set(p, new Map()).get(p)!;
  const k = seg ?? '';
  let v = m.get(k);
  if (!v) {
    const t = seg ? p.porCodigo.get(seg) : undefined;
    const obj = t !== undefined && p.acts[t].estado !== 'Terminada' && p.acts[t].EF != null ? t : null;
    v = holguraHaciaFin(p.acts, p.rels, p.fin, obj);
    m.set(k, v);
  }
  return v;
}

/**
 * Criticidad de una actividad en un programa (decisión del 21-dic-2026, a pedido del usuario: antes era TF ≤ menor TF
 * de la ruta más larga + período y se colaban hitos con restricciones vencidas que no tocan el fin): por la holgura
 * hacia el fin de control, solo por la lógica (`holguraControl`). «LP» = la ruta más larga de T₃ (sin actividad de
 * control) o holgura hacia ella ≤ 0 (con actividad de control); «NC» = casi crítica, holgura hacia el fin ≤ el umbral
 * (`crearUmbral`: por defecto el tiempo laborable del período en su calendario, 3.4.G). Las que no conducen al fin de control no cuentan.
 */
function criticidad(p: Programa, i: number | undefined, umbral: (i: number) => number, seg: string | null): 'LP' | 'NC' | '' {
  if (i === undefined) return '';
  const a = p.acts[i];
  if (a.estado === 'Terminada') return '';
  const hc = holguraControl(p, seg)[i];
  const conControl = !!seg && p.porCodigo.get(seg) !== undefined && !isNaN(holguraControl(p, seg)[p.porCodigo.get(seg)!]);
  if (conControl ? hc <= 0 : p.lp.has(i)) return 'LP';
  if (isNaN(hc) || esLoe(a)) return '';
  return hc <= umbral(i) ? 'NC' : '';
}

/** Holgura hacia el fin de control en días laborables del calendario de la actividad (null si no conduce a él). */
export function diasHc(p: Programa, i: number | undefined, seg: string | null): number | null {
  if (i === undefined) return null;
  const v = holguraControl(p, seg)[i];
  return isNaN(v) ? null : Math.round(v / 60 / (p.acts[i].cal.horasDia || 8));
}

export function catalogoRevisiones(xN: Xer, xN1: Xer, H: Programa, P1: Programa, pN: Programa, umbral: (p: Programa, i: number) => number, seg: string | null = null): { revisiones: Revision[]; molestias: Molestia[] } {
  const tN = xN.tablas.get('TASK')!, t1 = xN1.tablas.get('TASK')!;
  const calN = pN.m.calendarios, cal1 = P1.m.calendarios;
  const ruta = (codigo: string, borrada = false): Revision['ruta'] => {
    const a = criticidad(H, H.porCodigo.get(codigo), i => umbral(H, i), seg);
    if (a === 'LP' || borrada) return a;
    const b = criticidad(P1, P1.porCodigo.get(codigo), i => umbral(P1, i), seg);
    return a === 'NC' ? (b === 'LP' ? 'LP' : 'NC') : b;
  };
  const out: Revision[] = [];
  const molestias: Molestia[] = [];
  const filasN = new Map<string, string[]>(), filas1 = new Map<string, string[]>();
  for (const f of tN.filas) filasN.set(celda(tN, f, 'task_code'), f);
  for (const f of t1.filas) filas1.set(celda(t1, f, 'task_code'), f);
  const nombreCal = (cals: Map<string, Calendario>, id: string) => cals.get(id)?.nombre || id;
  // Actividades
  for (const [codigo, f1] of filas1) {
    const f0 = filasN.get(codigo);
    const nombre = celda(t1, f1, 'task_name');
    const c1 = cal1.get(celda(t1, f1, 'clndr_id'));
    if (!f0) { out.push({ tipo: 'act_nueva', codigo, nombre, antes: '', despues: `${textoDias(celda(t1, f1, 'target_drtn_hr_cnt'), c1)} · ${celda(t1, f1, 'status_code').replace('TK_', '')}`, ruta: ruta(codigo) }); continue; }
    const c0 = calN.get(celda(tN, f0, 'clndr_id'));
    const g0 = (c: string) => celda(tN, f0, c), g1 = (c: string) => celda(t1, f1, c);
    const st1 = g1('status_code'), st0 = g0('status_code');
    if (g0('task_type') !== g1('task_type')) out.push({ tipo: 'tipo_act', codigo, nombre, antes: g0('task_type'), despues: g1('task_type'), ruta: ruta(codigo) });
    if (nombreCal(calN, g0('clndr_id')) !== nombreCal(cal1, g1('clndr_id'))) out.push({ tipo: 'calendario_asig', codigo, nombre, antes: nombreCal(calN, g0('clndr_id')), despues: nombreCal(cal1, g1('clndr_id')), ruta: ruta(codigo) });
    const r0 = textoRestr(g0('cstr_type'), g0('cstr_date')) + (g0('cstr_type2') ? ` + ${textoRestr(g0('cstr_type2'), g0('cstr_date2'))}` : '');
    const r1 = textoRestr(g1('cstr_type'), g1('cstr_date')) + (g1('cstr_type2') ? ` + ${textoRestr(g1('cstr_type2'), g1('cstr_date2'))}` : '');
    if (r0 !== r1) out.push({ tipo: 'restriccion', codigo, nombre, antes: r0 || '(none)', despues: r1 || '(none)', ruta: ruta(codigo) });
    if (st1 === 'TK_Complete') continue;
    const od0 = Number(g0('target_drtn_hr_cnt')) || 0, od1 = Number(g1('target_drtn_hr_cnt')) || 0;
    if (Math.abs(od0 - od1) > 0.01) out.push({ tipo: 'dur_original', codigo, nombre, antes: textoDias(g0('target_drtn_hr_cnt'), c0), despues: textoDias(g1('target_drtn_hr_cnt'), c1), ruta: ruta(codigo) });
    const rd0 = Number(g0('remain_drtn_hr_cnt')) || 0, rd1 = Number(g1('remain_drtn_hr_cnt')) || 0;
    if (st1 === 'TK_NotStart' && st0 === 'TK_NotStart' && Math.abs(rd0 - rd1) > 0.01 && Math.abs(od0 - od1) <= 0.01) out.push({ tipo: 'rest_no_iniciada', codigo, nombre, antes: textoDias(g0('remain_drtn_hr_cnt'), c0), despues: textoDias(g1('remain_drtn_hr_cnt'), c1), ruta: ruta(codigo) });
    if (st1 === 'TK_Active' && st0 === 'TK_Active' && rd1 > rd0 + 0.01) out.push({ tipo: 'rest_aumenta', codigo, nombre, antes: textoDias(g0('remain_drtn_hr_cnt'), c0), despues: `${textoDias(g1('remain_drtn_hr_cnt'), c1)}${rd1 > od1 ? ' (> Original)' : ''}`, ruta: ruta(codigo) });
  }
  for (const [codigo, f0] of filasN) if (!filas1.has(codigo)) out.push({ tipo: 'act_borrada', codigo, nombre: celda(tN, f0, 'task_name'), antes: celda(tN, f0, 'status_code').replace('TK_', ''), despues: '', ruta: ruta(codigo, true) });
  // Relaciones (por pareja de Activity ID; con varias entre la misma pareja, por tipo)
  const rels = (x: Xer, t: TablaXer) => {
    const p = x.tablas.get('TASKPRED')!;
    const codigoDe = new Map<string, string>();
    const calDe = new Map<string, string>();
    for (const f of t.filas) { codigoDe.set(celda(t, f, 'task_id'), celda(t, f, 'task_code')); calDe.set(celda(t, f, 'task_code'), celda(t, f, 'clndr_id')); }
    const mapa = new Map<string, { tipo: string; lag: string }[]>();
    for (const f of p.filas) {
      const a = codigoDe.get(celda(p, f, 'pred_task_id')), b = codigoDe.get(celda(p, f, 'task_id'));
      if (!a || !b) continue;
      const k = `${a}\u0000${b}`;
      const l = mapa.get(k) || [];
      l.push({ tipo: celda(p, f, 'pred_type'), lag: celda(p, f, 'lag_hr_cnt') });
      mapa.set(k, l);
    }
    return { mapa, calDe };
  };
  const R0 = rels(xN, tN), R1 = rels(xN1, t1);
  const txtRel = (r: { tipo: string; lag: string }, cal: Calendario | undefined) => `${TIPO_REL_TXT[r.tipo] || r.tipo}${Number(r.lag) ? ` ${dias(Number(r.lag), cal) > 0 ? '+' : ''}${dias(Number(r.lag), cal)} d` : ''}`;
  const nombre1 = (c: string) => { const f = filas1.get(c) || filasN.get(c); return f ? celda(filas1.has(c) ? t1 : tN, f, 'task_name') : ''; };
  for (const [k, l1] of R1.mapa) {
    const [a, b] = k.split('\u0000');
    const l0 = R0.mapa.get(k);
    const cal = cal1.get(R1.calDe.get(a) || '');
    if (!l0) {
      // Actividades nuevas: sus relaciones ya cuentan con la actividad, pero se listan igual
      for (const r of l1) out.push({ tipo: 'rel_nueva', codigo: b, pred: a, nombre: nombre1(b), antes: '', despues: txtRel(r, cal), ruta: ruta(b) });
      continue;
    }
    if (l0.length === 1 && l1.length === 1) {
      if (l0[0].tipo !== l1[0].tipo) out.push({ tipo: 'rel_tipo', codigo: b, pred: a, nombre: nombre1(b), antes: txtRel(l0[0], calN.get(R0.calDe.get(a) || '')), despues: txtRel(l1[0], cal), ruta: ruta(b) });
      else if (Math.abs((Number(l0[0].lag) || 0) - (Number(l1[0].lag) || 0)) > 0.01) out.push({ tipo: 'rel_desfase', codigo: b, pred: a, nombre: nombre1(b), antes: txtRel(l0[0], calN.get(R0.calDe.get(a) || '')), despues: txtRel(l1[0], cal), ruta: ruta(b) });
      continue;
    }
    for (const r of l1) {
      const r0 = l0.find(x => x.tipo === r.tipo);
      if (!r0) out.push({ tipo: 'rel_nueva', codigo: b, pred: a, nombre: nombre1(b), antes: '', despues: txtRel(r, cal), ruta: ruta(b) });
      else if (Math.abs((Number(r0.lag) || 0) - (Number(r.lag) || 0)) > 0.01) out.push({ tipo: 'rel_desfase', codigo: b, pred: a, nombre: nombre1(b), antes: txtRel(r0, cal), despues: txtRel(r, cal), ruta: ruta(b) });
    }
    for (const r of l0) if (!l1.some(x => x.tipo === r.tipo)) out.push({ tipo: 'rel_borrada', codigo: b, pred: a, nombre: nombre1(b), antes: txtRel(r, calN.get(R0.calDe.get(a) || '')), despues: '', ruta: ruta(b, true) });
  }
  for (const [k, l0] of R0.mapa) {
    if (R1.mapa.has(k)) continue;
    const [a, b] = k.split('\u0000');
    for (const r of l0) out.push({ tipo: 'rel_borrada', codigo: b, pred: a, nombre: nombre1(b), antes: txtRel(r, calN.get(R0.calDe.get(a) || '')), despues: '', ruta: ruta(b, true) });
  }
  // Calendarios: días laborables y feriados (por nombre: cada corte es otro proyecto y los id cambian)
  const cN = xN.tablas.get('CALENDAR'), c1 = xN1.tablas.get('CALENDAR');
  if (cN && c1) {
    const datos = (t: TablaXer) => { const m = new Map<string, string>(); for (const f of t.filas) m.set(celda(t, f, 'clndr_name'), celda(t, f, 'clndr_data').replace(/\s+/g, '')); return m; };
    const dN = datos(cN), d1 = datos(c1);
    const uso = new Map<string, number>();
    for (const f of t1.filas) { const n = nombreCal(cal1, celda(t1, f, 'clndr_id')); uso.set(n, (uso.get(n) || 0) + 1); }
    for (const [n, d] of d1) {
      const d0 = dN.get(n);
      if (d0 === undefined || d0 === d || !uso.get(n)) continue;
      const e0 = [...(calN.values())].find(c => c.nombre === n)?.excepciones.size ?? 0;
      const e1 = [...(cal1.values())].find(c => c.nombre === n)?.excepciones.size ?? 0;
      out.push({ tipo: 'calendario_dias', codigo: n, nombre: `${uso.get(n)} activities use it`, antes: `${e0} exceptions`, despues: `${e1} exceptions`, ruta: '' });
    }
  }
  // Must Finish By y opciones de programación
  const pN0 = xN.tablas.get('PROJECT')!, pN1 = xN1.tablas.get('PROJECT')!;
  const mfb0 = celda(pN0, pN0.filas[0], 'plan_end_date'), mfb1 = celda(pN1, pN1.filas[0], 'plan_end_date');
  if (mfb0.slice(0, 16) !== mfb1.slice(0, 16)) out.push({ tipo: 'must_finish_by', codigo: '(project)', nombre: '', antes: mfb0.slice(0, 16) || '(none)', despues: mfb1.slice(0, 16) || '(none)', ruta: '' });
  const s0 = xN.tablas.get('SCHEDOPTIONS'), s1 = xN1.tablas.get('SCHEDOPTIONS');
  if (s0?.filas[0] && s1?.filas[0]) for (const c of s1.campos) {
    if (!c.startsWith('sched_') || s0.idx[c] === undefined) continue;
    const a = celda(s0, s0.filas[0], c), b = celda(s1, s1.filas[0], c);
    if (a !== b) molestias.push({ tipo: 'opciones', codigo: c, nombre: '', antes: a, despues: b });
  }
  return { revisiones: out, molestias };
}

// ── Análisis de una ventana ─────────────────────────────────────────────────────────────────────

export interface FilaAvance {
  codigo: string;
  nombre: string;
  ruta: 'LP' | 'NC';
  /** También en la ruta más larga de H (lo que conduce después del período). */
  lpH: boolean;
  estadoN: string;
  estadoN1: string;
  inicioN: Minutos | null;
  finN: Minutos | null;
  inicioH: Minutos | null;
  finH: Minutos | null;
  /** Holgura total en N y en H (días laborables de su calendario). */
  tfN: number | null;
  tfH: number | null;
  /** Holgura hacia el fin de control en N y en H, solo por la lógica (días laborables; null = no conduce a él). */
  hcN: number | null;
  hcH: number | null;
  /** Fin en H − fin en N (días calendario; + = retraso). */
  dFin: number | null;
  dInicio: number | null;
}

export interface HitoVentana {
  codigo: string;
  nombre: string;
  finN: Minutos | null;
  finH: Minutos | null;
  finN1: Minutos | null;
}

export interface Ventana {
  n: number;
  /**
   * Clasificación (campos de usuario del XER: SCAP, CAP, SubC, …) de las actividades que salen en la ventana
   * (Progress, Revisions, Delay chains), por Activity ID; la de N+1 o, si se borró, la de N. Para agruparlas.
   */
  clasif: Record<string, Clasificacion>;
  /**
   * Float Path de N (Multiple Float Paths) de las actividades que salen en la ventana, por Activity ID: las rutas que
   * trae el XER de N (las de P6 o de la última F9) o, si no trae, las que calcula T₃ con el mismo motor (decisión del
   * 21-dic-2026, para agrupar también por Float Path).
   */
  fp: Record<string, [number, number]>;
  /** De dónde salen las rutas de N, cuántas y cuántas actividades tienen ruta. */
  fpN: { origen: 'XER' | 'T₃'; rutas: number; acts: number };
  a: HuellaXer;
  b: HuellaXer;
  /** Días calendario entre las dos fechas de datos. */
  diasPeriodo: number;
  finN: Minutos | null;
  finH: Minutos | null;
  finN1: Minutos | null;
  /** Días calendario (+ = retraso). */
  dAvance: number | null;
  dRevision: number | null;
  dTotal: number | null;
  /** Lo mismo en días laborables del calendario de la actividad de control. */
  dAvanceLab: number | null;
  dRevisionLab: number | null;
  hitos: HitoVentana[];
  avance: AvanceAplicado;
  filasAvance: FilaAvance[];
  revisiones: Revision[];
  molestias: Molestia[];
  /** Avisos de validez (3.4.K.4.g y calibración del motor). */
  avisos: string[];
  motorN: Programa['motor'];
  motorN1: Programa['motor'];
  lpN: number;
  lpH: number;
  lpN1: number;
  /** Cadenas de retraso del período y prueba but-for (null si no se calculó). */
  concurrencia: Concurrencia | null;
}

const difDias = (a: Minutos | null, b: Minutos | null) => (a == null || b == null ? null : Math.round(((b - a) / DIA) * 10) / 10);

export interface OpcionesVentana {
  /** Activity ID de control (vacío = fin del proyecto). */
  seguimiento: string;
  /** Hitos intermedios a seguir (Activity ID). */
  hitos: string[];
  /** Calcular las cadenas de retraso y la concurrencia (but-for); cuesta una programación por cadena. */
  concurrencia?: boolean;
  /** Umbral de casi crítica (por defecto, el período: 3.4.G). */
  casiCritica?: CasiCritica;
}

/**
 * Umbral de casi crítica (fase 3, decisión del 21-dic-2026): sobre la holgura hacia el fin de control, en el
 * calendario de cada actividad. «periodo» = valor × tiempo laborable del período N → N+1 (3.4.G; 1 por defecto);
 * «dias» = valor días laborables fijos (0 = solo la ruta más larga); «pct» = valor % de la duración restante hasta
 * el fin de control (desde la fecha de datos del programa que se mira hasta el fin de control en él).
 */
export type ModoCasiCritica = 'periodo' | 'dias' | 'pct';
export interface CasiCritica { modo: ModoCasiCritica; valor: number }
export const CASI_CRITICA_DEF: CasiCritica = { modo: 'periodo', valor: 1 };
export const LIMITES_CASI_CRITICA: Record<ModoCasiCritica, [number, number]> = { periodo: [0, 20], dias: [0, 999], pct: [0, 100] };
export function normalizarCasiCritica(c: Partial<CasiCritica> | null | undefined): CasiCritica {
  const modo: ModoCasiCritica = c?.modo === 'dias' || c?.modo === 'pct' ? c.modo : 'periodo';
  const [lo, hi] = LIMITES_CASI_CRITICA[modo];
  const v = Number(c?.valor);
  return { modo, valor: isFinite(v) ? Math.min(hi, Math.max(lo, v)) : modo === 'periodo' ? 1 : modo === 'dias' ? 10 : 5 };
}
/** Texto del umbral («≤ the period (21 d)», «≤ 10 work days», «≤ 5 % of the remaining duration»). */
export function textoCasiCritica(c: CasiCritica, diasPeriodo?: number | null): string {
  const n = (x: number) => String(Math.round(x * 100) / 100);
  if (c.modo === 'dias') return c.valor ? `float to finish ≤ ${n(c.valor)} work day${c.valor === 1 ? '' : 's'}` : 'longest path only (0 days)';
  if (c.modo === 'pct') return c.valor ? `float to finish ≤ ${n(c.valor)} % of the remaining duration to the finish` : 'longest path only (0 %)';
  if (!c.valor) return 'longest path only (0 × period)';
  const per = diasPeriodo != null ? ` (${n(diasPeriodo * c.valor)} calendar d)` : '';
  return `float to finish ≤ ${c.valor === 1 ? 'the period' : `${n(c.valor)} × the period`}${per}`;
}

/** Umbral de casi crítica de 3.4.G: tiempo laborable del período en el calendario de cada actividad (sobre la holgura hacia el fin de control). */
export const umbralPeriodo = (desde: Minutos, hasta: Minutos) => (p: Programa, i: number) => p.acts[i].cal.entre(desde, hasta);

/** Umbral configurable (minutos de trabajo en el calendario de la actividad). */
export function crearUmbral(c: CasiCritica | undefined, desde: Minutos, hasta: Minutos, seg: string | null): (p: Programa, i: number) => number {
  const u = normalizarCasiCritica(c ?? CASI_CRITICA_DEF);
  if (u.modo === 'periodo') return (p, i) => p.acts[i].cal.entre(desde, hasta) * u.valor;
  if (u.modo === 'dias') return (p, i) => u.valor * (p.acts[i].cal.horasDia || 8) * 60;
  const fin = new Map<Programa, Minutos | null>();
  return (p, i) => {
    if (!fin.has(p)) {
      const t = seg ? p.porCodigo.get(seg) : undefined;
      fin.set(p, t !== undefined && p.acts[t].estado !== 'Terminada' && p.acts[t].EF != null ? p.acts[t].EF! : p.fin);
    }
    const f = fin.get(p);
    return f == null || f <= p.m.fechaDatos ? 0 : (p.acts[i].cal.entre(p.m.fechaDatos, f) * u.valor) / 100;
  };
}

export function analizarVentana(n: number, xN: Xer, pN: Programa, hN: HuellaXer, xN1: Xer, p1: Programa, h1: HuellaXer, op: OpcionesVentana): Ventana {
  const hs = crearHalfStep(xN, xN1);
  const H = calcularPrograma(hs.xer);
  const ddN = pN.m.fechaDatos, dd1 = p1.m.fechaDatos;
  const seg = op.seguimiento.trim() || null;
  const umbral = crearUmbral(op.casiCritica, ddN, dd1, seg);
  const finN = finSeguimiento(pN, seg), finH = finSeguimiento(H, seg), finN1 = finSeguimiento(p1, seg);
  const iSeg = seg ? p1.porCodigo.get(seg) ?? pN.porCodigo.get(seg) : undefined;
  const calSeg = iSeg !== undefined ? (p1.porCodigo.get(seg!) !== undefined ? p1.acts[iSeg].cal : pN.acts[iSeg].cal) : p1.m.calendarios.values().next().value as Calendario;
  const lab = (a: Minutos | null, b: Minutos | null) => (a == null || b == null ? null : Math.round(((calSeg.trabajo(b) - calSeg.trabajo(a)) / 60 / (calSeg.horasDia || 8)) * 10) / 10);
  const { revisiones, molestias } = catalogoRevisiones(xN, xN1, H, p1, pN, umbral, seg);
  // Avance: actividades críticas y casi críticas de N (3.4.E.11)
  const filasAvance: FilaAvance[] = [];
  const tN = pN.m.task;
  const estado = (p: Programa, i: number | undefined) => (i === undefined ? '' : celda(p.m.task, p.m.task.filas[i], 'status_code').replace('TK_', ''));
  const diasTF = (a: ActividadCpm | undefined) => (a?.TF == null ? null : Math.round(a.TF / 60 / (a.cal.horasDia || 8)));
  pN.acts.forEach((a, i) => {
    if (a.estado === 'Terminada' || esLoe(a)) return;
    const c = criticidad(pN, i, k => umbral(pN, k), seg);
    if (!c) return;
    const codigo = celda(tN, tN.filas[i], 'task_code');
    const iH = H.porCodigo.get(codigo);
    const aH = iH !== undefined ? H.acts[iH] : undefined;
    const i1 = p1.porCodigo.get(codigo);
    filasAvance.push({
      codigo, nombre: celda(tN, tN.filas[i], 'task_name'), ruta: c, lpH: iH !== undefined && H.lp.has(iH),
      estadoN: estado(pN, i), estadoN1: i1 === undefined ? '(deleted)' : estado(p1, i1),
      inicioN: inicioDe(a), finN: finDeAct(a), inicioH: aH ? inicioDe(aH) : null, finH: aH ? finDeAct(aH) : null,
      tfN: diasTF(a), tfH: diasTF(aH), hcN: diasHc(pN, i, seg), hcH: diasHc(H, iH, seg),
      dFin: aH ? difDias(finDeAct(a), finDeAct(aH)) : null, dInicio: aH ? difDias(inicioDe(a), inicioDe(aH)) : null,
    });
  });
  filasAvance.sort((x, y) => (x.ruta === y.ruta ? 0 : x.ruta === 'LP' ? -1 : 1) || (y.dFin ?? -1e9) - (x.dFin ?? -1e9) || (x.inicioN ?? 0) - (y.inicioN ?? 0));
  const hitos: HitoVentana[] = op.hitos.filter(Boolean).map(codigo => {
    const i1 = p1.porCodigo.get(codigo), i0 = pN.porCodigo.get(codigo);
    const nombre = i1 !== undefined ? celda(p1.m.task, p1.m.task.filas[i1], 'task_name') : i0 !== undefined ? celda(tN, tN.filas[i0], 'task_name') : '(not found)';
    return { codigo, nombre, finN: finSeguimiento(pN, codigo), finH: finSeguimiento(H, codigo), finN1: finSeguimiento(p1, codigo) };
  });
  const diasPeriodo = Math.round(((dd1 - ddN) / DIA) * 10) / 10;
  const dAvance = difDias(finN, finH), dRevision = difDias(finH, finN1), dTotal = difDias(finN, finN1);
  const avisos: string[] = [];
  if (diasPeriodo <= 0) avisos.push(`Data dates not in order (${diasPeriodo} d).`);
  if (dAvance != null && dAvance > diasPeriodo + 0.05) avisos.push(`Progress slippage (${dAvance} d) is greater than the period (${diasPeriodo} d): a non-progress revision may have slipped into H, or lack of progress pushed work into non-work time (3.4.K.4.g).`);
  if (pN.motor.distintas) avisos.push(`N recalculated with the T₃ engine: ${pN.motor.distintas} activities with a different early finish than the XER.`);
  if (p1.motor.distintas) avisos.push(`N+1 recalculated with the T₃ engine: ${p1.motor.distintas} activities with a different early finish than the XER.`);
  for (const [h, nombre] of [[hN, 'N'], [h1, 'N+1']] as const) {
    if (h.opciones.sched_retained_logic && h.opciones.sched_retained_logic !== 'Y') avisos.push(`${nombre} uses ${h.opciones.sched_progress_override === 'Y' ? 'Progress Override' : 'Actual Dates'}: the T₃ engine always uses Retained Logic.`);
  }
  if (seg && (finN == null || finN1 == null)) avisos.push(`Tracking activity ${seg} is not in ${finN == null ? 'N' : 'N+1'}.`);
  const concurrencia = op.concurrencia === false ? null : analizarConcurrencia(pN, H, seg, umbral);
  const cN = clasificacionXer(xN), c1 = clasificacionXer(xN1);
  const clasif: Record<string, Clasificacion> = {};
  const poner = (cod: string | undefined) => { if (cod && !clasif[cod]) { const c = c1.get(cod) ?? cN.get(cod); if (c) clasif[cod] = c; } };
  const fpN = floatPathsDe(pN);
  const fp: Record<string, [number, number]> = {};
  const ponerFp = (cod: string | undefined) => { if (cod && !fp[cod]) { const i = pN.porCodigo.get(cod); const r = i === undefined ? undefined : fpN.rutas.get(i); if (r) fp[cod] = r; } };
  filasAvance.forEach(f => { poner(f.codigo); ponerFp(f.codigo); });
  revisiones.forEach(r => { ponerFp(r.codigo); ponerFp(r.pred); });
  concurrencia?.cadenas.forEach(c => c.acts.forEach(a => ponerFp(a.codigo)));
  revisiones.forEach(r => { poner(r.codigo); poner(r.pred); });
  concurrencia?.cadenas.forEach(c => c.acts.forEach(a => poner(a.codigo)));
  return {
    n, clasif, fp, fpN: { origen: fpN.origen, rutas: fpN.n, acts: fpN.rutas.size }, a: hN, b: h1, diasPeriodo, finN, finH, finN1, dAvance, dRevision, dTotal,
    dAvanceLab: lab(finN, finH), dRevisionLab: lab(finH, finN1),
    hitos, avance: hs.avance, filasAvance, revisiones, molestias: [...hs.molestias, ...molestias], avisos,
    motorN: pN.motor, motorN1: p1.motor, lpN: pN.lp.size, lpH: H.lp.size, lpN1: p1.lp.size,
    concurrencia,
  };
}

/**
 * Float paths de un programa: los que trae su XER o, si no trae ninguno, los que calcula T₃ (con las opciones de
 * SCHEDOPTIONS si están activas, como mucho 100 rutas; si no, Total Float y 10 rutas).
 */
export function floatPathsDe(p: Programa): { origen: 'XER' | 'T₃'; rutas: Map<number, [number, number]>; n: number } {
  const g = rutasGuardadas(p.m);
  if (g.size) return { origen: 'XER', rutas: g, n: new Set([...g.values()].map(r => r[0])).size };
  const op = opcionesFloatPaths(p.m);
  const t = p.m.task;
  const r = calcularFloatPaths(p.acts, p.rels, i => celda(t, t.filas[i], 'task_code'), {
    modo: op.activo ? op.modo : 'total', max: op.activo ? Math.min(op.max, 100) : 10,
    final: op.activo && op.final ? (p.m.porId.get(op.final) ?? null) : null,
  });
  return { origen: 'T₃', rutas: r.rutas, n: r.n };
}

// ── Concurrencia: cadenas de retraso y prueba but-for (fase 1, sin responsables) ─────────────────

/**
 * Qué le faltó a una actividad respecto de lo que N preveía a la fecha de datos de N+1 y cómo «curarla»
 * (dejarla como estaba prevista): planificada terminada → terminada en su fin temprano de N; planificada
 * iniciada → iniciada en su inicio temprano de N con la duración restante prevista.
 */
interface Deficit {
  i: number;
  texto: string;
  desde: Minutos;
  cura: Partial<ActividadCpm>;
}

export interface ActRetraso {
  codigo: string;
  nombre: string;
  /** Qué le faltó en el período («Not started», «Not finished», «Behind»). */
  deficit: string;
  /** Desde cuándo, según N, tendría que haber estado hecha (inicio o fin previsto, o la fecha de datos de N). */
  desde: Minutos;
  finN: Minutos | null;
  finH: Minutos | null;
  /** Fin en H − fin en N (días calendario). */
  dFin: number | null;
  ruta: 'LP' | 'NC';
  subc: string;
}

export interface CadenaRetraso {
  /** Número de la cadena en la ventana (1 = la que más retrasa por sí sola). */
  k: number;
  acts: ActRetraso[];
  /** Primera fecha desde la que falta avance en la cadena. */
  desde: Minutos;
  /**
   * Retraso propio (but-for): cuánto se va el fin de control si SOLO esta cadena se queda como quedó y todas
   * las demás avanzan como N preveía (días calendario). > 0 = por sí sola retrasa el proyecto.
   */
  propio: number;
  /** Otras cadenas (k) que también retrasan por sí solas en la misma ventana: concurrencia funcional posible. */
  concurre: number[];
  subc: string[];
}

export interface Concurrencia {
  cadenas: CadenaRetraso[];
  /** Actividades sospechosas (críticas o casi críticas en N con falta de avance). */
  sospechosas: number;
  /** Cadenas que no se simularon por el tope (las de menor retraso). */
  omitidas: number;
  finH: Minutos | null;
  /** Fin si todas las sospechosas hubieran avanzado como N preveía. */
  finSinRetrasos: Minutos | null;
  /** finH − finSinRetrasos: retraso del período que explican las cadenas (días calendario). */
  explicado: number | null;
  /** Días en los que al menos dos cadenas retrasan por sí solas (el 2º mayor retraso propio). */
  concurrentes: number;
  /** Días que solo explica la cadena dominante (1º − 2º retraso propio). */
  solo: number;
  /** Cadena dominante (k) si una retrasa más que las demás. */
  dominante: number | null;
  /** Programaciones hechas. */
  corridas: number;
}

const MAX_CADENAS = 20;

const MESES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fDia = (t: Minutos) => { const d = new Date(t * 60000); return `${String(d.getUTCDate()).padStart(2, '0')}-${MESES[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`; };

function deficitDe(pN: Programa, H: Programa, i: number, dd1: Minutos): Deficit | null {
  const a = pN.acts[i], h = H.acts[i];
  if (a.estado === 'Terminada' || esLoe(a) || a.ES == null || a.EF == null || !h) return null;
  if (a.ES >= dd1) return null; // N no preveía avance en el período
  const iniPrev = a.estado !== 'NoIniciada' && a.inicioReal != null ? a.inicioReal : a.ES;
  if (a.EF <= dd1) {
    if (h.estado === 'Terminada') return null;
    return { i, texto: `Not finished (planned finish ${fDia(a.EF)})`, desde: a.EF,
      cura: { estado: 'Terminada', inicioReal: h.inicioReal ?? iniPrev, finReal: a.EF, durRest: 0 } };
  }
  // Prevista en curso a la fecha de datos de N+1: lo que le quedaría
  const hecho = a.cal.entre(Math.max(a.ES, pN.m.fechaDatos), dd1);
  const restPrev = Math.max(0, a.durRest - hecho);
  if (h.estado === 'Terminada') return null;
  if (h.estado === 'NoIniciada') return { i, texto: `Not started (planned start ${fDia(a.ES)})`, desde: a.ES,
    cura: { estado: 'EnCurso', inicioReal: iniPrev, finReal: null, durRest: restPrev } };
  if (h.durRest > restPrev + 60) {
    const hd = 60 * (a.cal.horasDia || 8);
    return { i, texto: `Behind: ${Math.round(h.durRest / hd * 10) / 10} d remaining vs ${Math.round(restPrev / hd * 10) / 10} d planned`, desde: Math.max(a.ES, pN.m.fechaDatos),
      cura: { durRest: restPrev } };
  }
  return null;
}

/**
 * Fase 1 de la concurrencia (3.4.H; 4.2.D): en el período, las actividades críticas o casi críticas de N
 * que no avanzaron lo previsto se agrupan en cadenas independientes (una sospechosa que arrastra a otra
 * por la lógica va en la misma cadena) y se hace la prueba but-for programando H con todas las cadenas
 * «curadas» menos una. Las cadenas que por sí solas retrasan el fin en la misma ventana son concurrencia
 * funcional posible; quién es responsable de cada una lo decide el analista (fase 2).
 */
export function analizarConcurrencia(pN: Programa, H: Programa, seg: string | null, umbral: (p: Programa, i: number) => number): Concurrencia {
  const dd1 = H.m.fechaDatos;
  const clasif = clasificacionXer(pN.m.xer);
  const t = pN.m.task;
  const defs: Deficit[] = [];
  const rutaDe = new Map<number, 'LP' | 'NC'>();
  pN.acts.forEach((_, i) => {
    const c = criticidad(pN, i, k => umbral(pN, k), seg);
    if (!c) return;
    const d = deficitDe(pN, H, i, dd1);
    if (d) { defs.push(d); rutaDe.set(i, c); }
  });
  // Cadenas: unión de las sospechosas que se alcanzan por la lógica (sucesoras)
  const succs: number[][] = pN.acts.map(() => []);
  for (const r of H.rels) succs[r.pred].push(r.succ);
  const esSosp = new Map(defs.map((d, k) => [d.i, k]));
  const padre = defs.map((_, k) => k);
  const raiz = (k: number): number => (padre[k] === k ? k : (padre[k] = raiz(padre[k])));
  for (let k = 0; k < defs.length; k++) {
    const visto = new Uint8Array(pN.acts.length);
    const pila = [defs[k].i];
    visto[defs[k].i] = 1;
    while (pila.length) {
      const v = pila.pop()!;
      for (const w of succs[v]) {
        if (visto[w]) continue;
        visto[w] = 1;
        const j = esSosp.get(w);
        if (j !== undefined) padre[raiz(j)] = raiz(k);
        pila.push(w);
      }
    }
  }
  const grupos = new Map<number, Deficit[]>();
  defs.forEach((d, k) => { const r = raiz(k); (grupos.get(r) ?? grupos.set(r, []).get(r)!).push(d); });
  const finDe = (acts: ActividadCpm[], finT: Minutos) => {
    if (!seg) return finT;
    const i = H.porCodigo.get(seg);
    return i === undefined ? null : finDeAct(acts[i]);
  };
  const finH = finSeguimiento(H, seg);
  const filasGrupo = [...grupos.values()].map(ds => {
    const acts: ActRetraso[] = ds.map(d => {
      const a = pN.acts[d.i], h = H.acts[d.i];
      const codigo = celda(t, t.filas[d.i], 'task_code');
      return { codigo, nombre: celda(t, t.filas[d.i], 'task_name'), deficit: d.texto, desde: d.desde, finN: finDeAct(a), finH: finDeAct(h), dFin: difDias(finDeAct(a), finDeAct(h)), ruta: rutaDe.get(d.i)!, subc: clasif.get(codigo)?.subcontratista || '' };
    }).sort((x, y) => (x.finN ?? 0) - (y.finN ?? 0));
    return { ds, acts, peso: Math.max(...acts.map(a => a.dFin ?? 0)) };
  }).sort((x, y) => y.peso - x.peso);
  const usadas = filasGrupo.slice(0, MAX_CADENAS);
  const omitidas = filasGrupo.length - usadas.length;
  let corridas = 0;
  const simular = (curar: Deficit[]) => {
    const acts = H.acts.map(a => ({ ...a }));
    for (const d of curar) Object.assign(acts[d.i], d.cura);
    const res = programar(acts, H.rels, { fechaDatos: dd1, finProyecto: H.m.finProyecto, lagSsDesdeInicioTemprano: lagSsDesdeInicioTemprano(H.m) });
    corridas++;
    return finDe(acts, res.finTemprano);
  };
  const todas = usadas.flatMap(g => g.ds);
  const finSin = todas.length ? simular(todas) : finH;
  const cadenas: CadenaRetraso[] = usadas.map(g => {
    const resto = usadas.filter(x => x !== g).flatMap(x => x.ds);
    const fin = usadas.length === 1 ? finH : simular(resto);
    const subc = [...new Set(g.acts.map(a => a.subc).filter(Boolean))];
    return { k: 0, acts: g.acts, desde: Math.min(...g.acts.map(a => a.desde)), propio: Math.max(0, difDias(finSin, fin) ?? 0), concurre: [], subc };
  }).sort((x, y) => y.propio - x.propio || x.desde - y.desde);
  cadenas.forEach((c, k) => { c.k = k + 1; });
  const conRetraso = cadenas.filter(c => c.propio > 0);
  for (const c of conRetraso) c.concurre = conRetraso.filter(o => o !== c).map(o => o.k);
  const p1 = conRetraso[0]?.propio ?? 0, p2 = conRetraso[1]?.propio ?? 0;
  return {
    cadenas, sospechosas: defs.length, omitidas, finH, finSinRetrasos: finSin, explicado: difDias(finSin, finH),
    concurrentes: Math.round(p2 * 10) / 10, solo: Math.round((p1 - p2) * 10) / 10, dominante: p1 > p2 ? conRetraso[0].k : null, corridas,
  };
}

// ── Cadena de actualizaciones ───────────────────────────────────────────────────────────────────

export interface FuenteXer {
  huella: HuellaXer;
  /** Lee el XER solo cuando toca (con 50 actualizaciones nunca hay más de dos en memoria). */
  cargar: () => Promise<Xer>;
}

/**
 * Todas las ventanas de la cadena, ordenada por fecha de datos (3.4.K.1 «All Periods»). Cada XER se lee y
 * se programa una sola vez: el N+1 de una ventana es el N de la siguiente. `paso` se llama antes de cada
 * archivo (para mostrar el avance y dejar respirar a la interfaz); si `cancelado()` devuelve true se para.
 */
export async function analizarCadena(fuentes: FuenteXer[], op: OpcionesVentana, paso?: (k: number, total: number, texto: string) => Promise<void> | void, cancelado?: () => boolean): Promise<Ventana[]> {
  const orden = [...fuentes].sort((a, b) => a.huella.fechaDatos - b.huella.fechaDatos);
  const out: Ventana[] = [];
  let prev: { x: Xer; p: Programa; h: HuellaXer } | null = null;
  for (let k = 0; k < orden.length; k++) {
    if (cancelado?.()) break;
    const f = orden[k];
    await paso?.(k, orden.length, `Reading ${f.huella.archivo}`);
    const x = await f.cargar();
    await paso?.(k, orden.length, k ? `Window ${k}: half-step and comparison` : 'Scheduling the first update');
    const p = calcularPrograma(x);
    if (prev) out.push(analizarVentana(k, prev.x, prev.p, prev.h, x, p, f.huella, op));
    prev = { x, p, h: f.huella };
  }
  return out;
}

/** Total de la cadena: la suma de los períodos debe ser la diferencia entre la primera y la última actualización (3.4.E.16). */
export function totalCadena(v: Ventana[]) {
  const suma = (k: 'dAvance' | 'dRevision' | 'dTotal') => Math.round(v.reduce((s, x) => s + (x[k] ?? 0), 0) * 10) / 10;
  const sumaC = (f: (c: Concurrencia) => number | null) => Math.round(v.reduce((s, x) => s + (x.concurrencia ? f(x.concurrencia) ?? 0 : 0), 0) * 10) / 10;
  const finPrimero = v[0]?.finN ?? null, finUltimo = v[v.length - 1]?.finN1 ?? null;
  return {
    avance: suma('dAvance'), revision: suma('dRevision'), total: suma('dTotal'), finPrimero, finUltimo, directo: difDias(finPrimero, finUltimo),
    /** Concurrencia de la cadena: suma de las ventanas (3.4.E.16). */
    explicado: sumaC(c => c.explicado), concurrentes: sumaC(c => c.concurrentes), solo: sumaC(c => c.solo),
    ventanasConcurrencia: v.filter(x => (x.concurrencia?.concurrentes ?? 0) > 0).length,
  };
}
