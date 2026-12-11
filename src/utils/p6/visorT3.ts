/**
 * Visor de T₃ en la pestaña Cronograma (decisión del 10-dic-2026: sustituye al Gantt del Master).
 * Lee el XER guardado en la nube y arma la jerarquía WBS de T₃ con las mismas reglas que la tabla de T₃:
 * - inicio = inicio real si no está «Not Started», si no el temprano; fin = fin real si está terminada, si no el temprano;
 * - las bandas resumen TODAS sus actividades (inicio más temprano, fin más tardío, nº y críticas), sin excluir nada;
 * - holgura total en horas (las terminadas sin holgura), crítica si ≤ 0;
 * - línea base de los campos de usuario blStartP6 / blFinishP6 (`lineaBaseUdf`).
 * Solo consulta: no cambia nada del cronograma.
 */
import { celda, leerXer, type Xer } from './xer';
import { crearModelo, type ModeloP6 } from './modelo';
import { aMinutos } from './calendario';
import { lineaBaseUdf } from './lineaBase';
import { leerXerDeNube, type MetaXer } from './xerNube';

/** Intervalo [inicio, fin, rojo (1/0)] en minutos. */
export type TramoT3 = [number, number, number];

export interface ActT3 {
  /** Fila de TASK (para los filtros). */
  i: number;
  cod: string; nombre: string; estado: string; tipo: string;
  ini: number | null; fin: number | null; iniA: boolean; finA: boolean;
  /** Inicio restante de las en curso (early_start). */
  resto: number | null;
  /** Holgura total en horas (null si terminada) y horas/día de su calendario. */
  tf: number | null; hd: number;
  lb: [number, number] | null;
  critica: boolean;
}

export interface NodoT3 {
  id: string; cod: string; codCompleto: string; nombre: string; seq: number; nivel: number;
  hijos: NodoT3[]; tareas: ActT3[];
  ini: number | null; fin: number | null; n: number; criticas: number;
  lbIni: number | null; lbFin: number | null; restFin: number | null;
  /** Tramos con trabajo (la barra de la banda plegada deja ver los huecos), real y restante. */
  tramos: TramoT3[]; tReal: TramoT3[]; tRest: TramoT3[];
}

export interface VisorT3 {
  raices: NodoT3[];
  fechaDatos: number;
  finProyecto: number | null;
  proyecto: string;
  meta: MetaXer | null;
  nActividades: number;
  /** Modelo del XER, WBS (código completo y nombre) y línea base, para la ventana Filters. */
  m: ModeloP6;
  wbs: Map<string, { cod: string; nombre: string }>;
  lb: Record<string, [number | null, number | null]>;
}

/** Une los intervalos que se tocan o se solapan (el rojo gana). */
export function unirTramos(t: TramoT3[]): TramoT3[] {
  if (t.length < 2) return t.slice();
  const o = t.slice().sort((x, y) => x[0] - y[0]);
  const r: TramoT3[] = [[...o[0]] as TramoT3];
  for (let k = 1; k < o.length; k++) {
    const u = r[r.length - 1], c = o[k];
    if (c[0] <= u[1]) { u[1] = Math.max(u[1], c[1]); u[2] = u[2] || c[2]; } else r.push([...c] as TramoT3);
  }
  return r;
}

const natural = (a: string, b: string) => a.localeCompare(b, 'es', { numeric: true });
export const esHitoT3 = (tipo: string) => tipo === 'TT_Mile' || tipo === 'TT_FinMile';

/** Códigos completos, orden y resumen de cada nodo (como `resumirNodo` de T₃). */
function resumir(n: NodoT3, nivel: number, padre: NodoT3 | undefined, fechaDatos: number) {
  n.nivel = nivel;
  n.codCompleto = padre ? `${padre.codCompleto}.${n.cod}` : n.cod;
  n.hijos.sort((a, b) => a.seq - b.seq || natural(a.cod, b.cod));
  n.tareas.sort((a, b) => (a.ini ?? 0) - (b.ini ?? 0) || natural(a.cod, b.cod));
  const mn = (a: number | null, b: number | null) => (a == null ? b : b == null ? a : Math.min(a, b));
  const mx = (a: number | null, b: number | null) => (a == null ? b : b == null ? a : Math.max(a, b));
  for (const h of n.hijos) {
    resumir(h, nivel + 1, n, fechaDatos);
    n.ini = mn(n.ini, h.ini); n.fin = mx(n.fin, h.fin); n.n += h.n; n.criticas += h.criticas;
    n.lbIni = mn(n.lbIni, h.lbIni); n.lbFin = mx(n.lbFin, h.lbFin); n.restFin = mx(n.restFin, h.restFin);
    n.tramos.push(...h.tramos); n.tReal.push(...h.tReal); n.tRest.push(...h.tRest);
  }
  for (const v of n.tareas) {
    n.n++; if (v.critica) n.criticas++;
    n.ini = mn(n.ini, v.ini); n.fin = mx(n.fin, v.fin);
    if (v.lb) { n.lbIni = mn(n.lbIni, v.lb[0]); n.lbFin = mx(n.lbFin, v.lb[1]); }
    // Tramos de la barra resumen: hitos como punto; las LOE no (cubrirían los huecos)
    if (v.ini != null && v.fin != null && v.tipo !== 'TT_LOE' && v.tipo !== 'TT_WBS') n.tramos.push([v.ini, v.fin, 0]);
    // Trabajo real y restante: solo tareas (no hitos ni LOE), como P6
    if (esHitoT3(v.tipo) || v.tipo === 'TT_LOE' || v.tipo === 'TT_WBS') continue;
    if (v.iniA && v.ini != null) {
      const fr = v.estado === 'TK_Complete' ? v.fin : fechaDatos;
      if (fr != null) n.tReal.push([v.ini, Math.max(v.ini, fr), 0]);
    }
    if (v.estado !== 'TK_Complete') {
      n.restFin = mx(n.restFin, v.fin);
      const ri = v.resto ?? v.ini;
      if (ri != null && v.fin != null) n.tRest.push([Math.min(ri, v.fin), v.fin, v.critica ? 1 : 0]);
    }
  }
  n.tramos = unirTramos(n.tramos); n.tReal = unirTramos(n.tReal); n.tRest = unirTramos(n.tRest);
}

export function visorDeXer(xer: Xer, meta: MetaXer | null = null): VisorT3 {
  const m = crearModelo(xer);
  const t = m.task;
  const lb = lineaBaseUdf(xer)?.act ?? {};
  const nodos = new Map<string, NodoT3>();
  const padreDe = new Map<string, string>();
  const w = xer.tablas.get('PROJWBS');
  let proyecto = '';
  for (const f of w?.filas || []) {
    const g = (c: string) => celda(w!, f, c);
    if (g('proj_node_flag') === 'Y' && !proyecto) proyecto = g('wbs_name');
    padreDe.set(g('wbs_id'), g('parent_wbs_id'));
    nodos.set(g('wbs_id'), {
      id: g('wbs_id'), cod: g('wbs_short_name'), codCompleto: '', nombre: g('wbs_name'), seq: Number(g('seq_num')) || 0, nivel: 0,
      hijos: [], tareas: [], ini: null, fin: null, n: 0, criticas: 0, lbIni: null, lbFin: null, restFin: null, tramos: [], tReal: [], tRest: [],
    });
  }
  const raices: NodoT3[] = [];
  for (const n of nodos.values()) {
    const p = nodos.get(padreDe.get(n.id) ?? '');
    if (p) p.hijos.push(n); else raices.push(n);
  }
  let nAct = 0;
  t.filas.forEach((f, i) => {
    const g = (c: string) => celda(t, f, c);
    const nodo = nodos.get(g('wbs_id'));
    if (!nodo) return;
    const estado = g('status_code');
    const as = aMinutos(g('act_start_date')), af = aMinutos(g('act_end_date'));
    const es = aMinutos(g('early_start_date')), ef = aMinutos(g('early_end_date'));
    const tfTxt = g('total_float_hr_cnt');
    const tf = tfTxt === '' || estado === 'TK_Complete' ? null : Number(tfTxt);
    const cod = g('task_code');
    const b = lb[cod];
    nodo.tareas.push({
      i, cod, nombre: g('task_name'), estado, tipo: g('task_type'),
      ini: estado !== 'TK_NotStart' && as != null ? as : es,
      fin: estado === 'TK_Complete' && af != null ? af : ef,
      iniA: estado !== 'TK_NotStart' && as != null, finA: estado === 'TK_Complete' && af != null,
      resto: estado === 'TK_Active' ? es : null,
      tf, hd: m.calendarios.get(g('clndr_id'))?.horasDia || 8,
      lb: b && b[0] != null && b[1] != null ? [b[0], b[1]] : null,
      critica: tf != null && tf <= 0,
    });
    nAct++;
  });
  raices.sort((a, b) => a.seq - b.seq || natural(a.cod, b.cod));
  raices.forEach(r => resumir(r, 0, undefined, m.fechaDatos));
  const wbs = new Map<string, { cod: string; nombre: string }>();
  for (const n of nodos.values()) wbs.set(n.id, { cod: n.codCompleto, nombre: n.nombre });
  // Como «Hide if empty» de T₃: fuera los WBS sin actividades
  const podar = (n: NodoT3) => { n.hijos = n.hijos.filter(h => h.n > 0); n.hijos.forEach(podar); };
  const vivas = raices.filter(r => r.n > 0);
  vivas.forEach(podar);
  return { raices: vivas, fechaDatos: m.fechaDatos, finProyecto: m.finProyecto, proyecto: proyecto || meta?.proyecto || '', meta, nActividades: nAct, m, wbs, lb };
}

/** Copia del árbol con solo las actividades que pasan (búsqueda), resumida de nuevo y sin bandas vacías. */
export function filtrarVisor(v: VisorT3, pasa: (a: ActT3) => boolean): NodoT3[] {
  const clonar = (n: NodoT3): NodoT3 => ({
    ...n, hijos: n.hijos.map(clonar), tareas: n.tareas.filter(pasa),
    ini: null, fin: null, n: 0, criticas: 0, lbIni: null, lbFin: null, restFin: null, tramos: [], tReal: [], tRest: [],
  });
  const raices = v.raices.map(clonar);
  raices.forEach(r => resumir(r, 0, undefined, v.fechaDatos));
  const podar = (n: NodoT3) => { n.hijos = n.hijos.filter(h => h.n > 0); n.hijos.forEach(podar); };
  const vivas = raices.filter(r => r.n > 0);
  vivas.forEach(podar);
  return vivas;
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
