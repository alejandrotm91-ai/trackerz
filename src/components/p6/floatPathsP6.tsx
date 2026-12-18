/**
 * Ventana «Float Paths» de T₃ (decisión del 10-dic-2026; botón bajo Calendar en la barra derecha): las rutas de
 * holgura (Multiple Float Paths) que dejó la última programación en TASK.float_path / float_path_order, como el
 * layout de P6 agrupado por Float Path: a la izquierda la lista de rutas, a la derecha cada ruta con sus
 * actividades en el orden de la cadena (Float Path Order), su relación con la siguiente, dónde se une a una ruta
 * anterior y un Gantt con la fecha de datos. Solo consulta; las rutas se calculan con Schedule (F9).
 */
import React from 'react';
import { ChevronDown, ChevronRight, Download, Plus, Route, X } from 'lucide-react';
import { celda } from '../../utils/p6/xer';
import type { ModeloP6 } from '../../utils/p6/modelo';
import { aMinutos } from '../../utils/p6/calendario';
import { opcionesFloatPaths, listaWbs } from '../../utils/p6/edicion';
import { embeberHitos } from '../../utils/p6/floatPaths';
import { clasificacionXer, CAMPOS_AGRUPACION, type CampoAgrupacion } from '../../utils/p6/vistaEjecucion';
import { faseDe } from '../../utils/p6/uso';

const MES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fFecha = (t: number | null) => {
  if (t == null) return '';
  const d = new Date(t * 60000);
  return `${String(d.getUTCDate()).padStart(2, '0')}-${MES[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`;
};
const ESTADO: Record<string, string> = { TK_NotStart: 'Not Started', TK_Active: 'In Progress', TK_Complete: 'Completed' };

interface ActFp {
  i: number; cod: string; nombre: string; estado: string; hito: boolean;
  /** wbs_id de la actividad (para agrupar por WBS). */
  wbs: string;
  orden: number; ini: number | null; fin: number | null; iniA: boolean; finA: boolean;
  /** Holguras en días (null si no tiene). */
  tf: number | null; ff: number | null;
  /** Relación con la siguiente de la ruta (tipo y desfase en días). */
  rel: string;
}
interface Ruta {
  k: number; acts: ActFp[]; tfMin: number | null; ini: number | null; fin: number | null; une: string;
  /** Holgura de la ruta (días): la Total Float más repetida de sus actividades no terminadas (empate: la menor). */
  tf: number | null;
  /** Clave estable para las fusiones manuales: Activity ID de su última actividad (la más cercana al fin). */
  clave: string;
}

export function rutasDeXer(m: ModeloP6): Ruta[] {
  const t = m.task, p = m.pred;
  // Rutas tal como vienen en el XER; las que son solo de hitos se reparten (como al calcular, `embeberHitos`): cada hito
  // va a la ruta de su predecesora que termina más tarde o, si no tiene ninguna en una ruta, de su sucesora más temprana
  const crudo = new Map<number, [number, number]>();
  t.filas.forEach((f, i) => { const k = Number(celda(t, f, 'float_path')); if (k) crudo.set(i, [k, Number(celda(t, f, 'float_path_order')) || 0]); });
  const predsDe = new Map<number, number[]>(), succsDe = new Map<number, number[]>();
  for (const f of p.filas) {
    const a = m.porId.get(celda(p, f, 'pred_task_id')), b = m.porId.get(celda(p, f, 'task_id'));
    if (a === undefined || b === undefined) continue;
    (predsDe.get(b) ?? predsDe.set(b, []).get(b)!).push(a);
    (succsDe.get(a) ?? succsDe.set(a, []).get(a)!).push(b);
  }
  const fecha = (i: number, c: string) => aMinutos(celda(t, t.filas[i], c)) ?? 0;
  const tipoDe = (i: number) => celda(t, t.filas[i], 'task_type');
  const { rutas: asignadas } = embeberHitos(crudo, i => tipoDe(i) === 'TT_Mile' || tipoDe(i) === 'TT_FinMile', (i, enRuta) => {
    const pr = (predsDe.get(i) ?? []).filter(enRuta).sort((a, b) => fecha(b, 'early_end_date') - fecha(a, 'early_end_date'))[0];
    if (pr !== undefined) return { j: pr, antes: false };
    const su = (succsDe.get(i) ?? []).filter(enRuta).sort((a, b) => fecha(a, 'early_start_date') - fecha(b, 'early_start_date'))[0];
    return su !== undefined ? { j: su, antes: true } : null;
  });
  const porK = new Map<number, ActFp[]>();
  t.filas.forEach((f, i) => {
    const kr = asignadas.get(i);
    if (!kr) return;
    const k = kr[0];
    const g = (c: string) => celda(t, f, c);
    const hd = m.calendarios.get(g('clndr_id'))?.horasDia || 8;
    const estado = g('status_code');
    const as = aMinutos(g('act_start_date')), af = aMinutos(g('act_end_date'));
    const d = (c: string) => (g(c) === '' || estado === 'TK_Complete' ? null : Math.round(Number(g(c)) / hd) || 0);
    const a: ActFp = {
      i, cod: g('task_code'), nombre: g('task_name'), wbs: g('wbs_id'), estado, hito: g('task_type') === 'TT_Mile' || g('task_type') === 'TT_FinMile',
      orden: kr[1],
      ini: estado !== 'TK_NotStart' && as != null ? as : aMinutos(g('early_start_date')),
      fin: estado === 'TK_Complete' && af != null ? af : aMinutos(g('early_end_date')),
      iniA: estado !== 'TK_NotStart' && as != null, finA: estado === 'TK_Complete' && af != null,
      tf: d('total_float_hr_cnt'), ff: d('free_float_hr_cnt'), rel: '',
    };
    (porK.get(k) ?? porK.set(k, []).get(k)!).push(a);
  });
  // Relaciones por par (predecesora → sucesora) y sucesoras de cada actividad
  const id = (i: number) => celda(t, t.filas[i], 'task_id');
  const rels = new Map<string, string>();
  const succs = new Map<string, string[]>();
  for (const f of p.filas) {
    const a = celda(p, f, 'pred_task_id'), b = celda(p, f, 'task_id');
    const lag = Number(celda(p, f, 'lag_hr_cnt')) || 0;
    const ia = m.porId.get(a);
    const hd = ia === undefined ? 8 : m.calendarios.get(celda(t, t.filas[ia], 'clndr_id'))?.horasDia || 8;
    const dl = Math.round(lag / hd);
    rels.set(`${a}>${b}`, `${celda(p, f, 'pred_type').replace('PR_', '')}${dl ? ` ${dl > 0 ? '+' : ''}${dl} d` : ''}`);
    (succs.get(a) ?? succs.set(a, []).get(a)!).push(b);
  }
  const rutaDe = (taskId: string) => { const i = m.porId.get(taskId); return i === undefined ? 0 : asignadas.get(i)?.[0] ?? 0; };
  return [...porK].sort((a, b) => a[0] - b[0]).map(([k, acts]) => {
    acts.sort((x, y) => x.orden - y.orden);
    acts.forEach((a, j) => { const s = acts[j + 1]; a.rel = s ? rels.get(`${id(a.i)}>${id(s.i)}`) ?? '' : ''; });
    // Dónde se une: la sucesora de la última que está en la ruta anterior de número más bajo
    const ult = acts[acts.length - 1];
    let une = '', kMin = Infinity;
    for (const s of succs.get(id(ult.i)) ?? []) {
      const ks = rutaDe(s);
      if (ks && ks < k && ks < kMin) { kMin = ks; const is = m.porId.get(s)!; une = `${celda(t, t.filas[is], 'task_code')} (path ${ks})${rels.get(`${id(ult.i)}>${s}`) ? ` · ${rels.get(`${id(ult.i)}>${s}`)}` : ''}`; }
    }
    const tfs = acts.map(a => a.tf).filter((x): x is number => x != null);
    const inis = acts.map(a => a.ini).filter((x): x is number => x != null), fins = acts.map(a => a.fin).filter((x): x is number => x != null);
    // La holgura de la ruta es la más repetida: una restricción vencida (p. ej. 13.2.E.Fin −139) no la cambia
    const cuenta = new Map<number, number>();
    for (const x of tfs) cuenta.set(x, (cuenta.get(x) ?? 0) + 1);
    let tf: number | null = null, n = 0;
    for (const [x, c] of cuenta) if (c > n || (c === n && x < tf!)) { tf = x; n = c; }
    return { k, acts, tfMin: tfs.length ? Math.min(...tfs) : null, ini: inis.length ? Math.min(...inis) : null, fin: fins.length ? Math.max(...fins) : null, une, tf, clave: ult.cod };
  });
}

/**
 * Agrupación de float paths (decisión del 10-dic-2026, a pedido del usuario: P6 no deja fusionar rutas). Las rutas que
 * en realidad son la misma (p. ej. todas las de la ruta más larga con TF −55 d, partidas solo porque la lógica tiene
 * ramas en paralelo) se fusionan para ver de verdad las rutas secundarias:
 * - automático: rutas con la misma holgura (`Ruta.tf`, ± tolerancia en días, encadenada desde la más crítica del grupo);
 * - a mano: «Merge selected» une los grupos elegidos y «Split selected» los separa en sus rutas (también del automático).
 * Las fusiones manuales se guardan por la clave de cada ruta (Activity ID de su última actividad), así siguen valiendo
 * tras otra F9 aunque cambie la numeración.
 */
export interface CfgGrupos { porTf: boolean; tol: number; uniones: string[][]; separadas: string[] }
export interface GrupoFp { id: string; n: number; rutas: Ruta[]; tf: number | null; tfMin: number | null; ini: number | null; fin: number | null; nAct: number }

export const CFG_GRUPOS_DEF: CfgGrupos = { porTf: true, tol: 0, uniones: [], separadas: [] };

export function agruparRutas(rutas: Ruta[], cfg: CfgGrupos): GrupoFp[] {
  const padre = rutas.map((_, j) => j);
  const raiz = (j: number): number => (padre[j] === j ? j : (padre[j] = raiz(padre[j])));
  const unir = (a: number, b: number) => { const x = raiz(a), y = raiz(b); if (x !== y) padre[Math.max(x, y)] = Math.min(x, y); };
  const sep = new Set(cfg.separadas);
  if (cfg.porTf) {
    const orden = rutas.map((r, j) => j).filter(j => rutas[j].tf != null && !sep.has(rutas[j].clave))
      .sort((a, b) => rutas[a].tf! - rutas[b].tf! || rutas[a].k - rutas[b].k);
    let base = -1;
    for (const j of orden) {
      if (base >= 0 && rutas[j].tf! - rutas[base].tf! <= Math.max(0, cfg.tol)) unir(base, j);
      else base = j;
    }
  }
  const porClave = new Map(rutas.map((r, j) => [r.clave, j]));
  for (const u of cfg.uniones) {
    const js = u.map(c => porClave.get(c)).filter((j): j is number => j != null);
    for (const j of js.slice(1)) unir(js[0], j);
  }
  const porRaiz = new Map<number, Ruta[]>();
  rutas.forEach((r, j) => { const x = raiz(j); (porRaiz.get(x) ?? porRaiz.set(x, []).get(x)!).push(r); });
  const min = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? Math.min(...v) : null; };
  const max = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? Math.max(...v) : null; };
  return [...porRaiz.values()].map(rs => {
    const id = rs.map(r => r.k).sort((a, b) => a - b).join('-');
    // Dentro del grupo, las rutas por su inicio de menor a mayor (decisión del 10-dic-2026); empate: número de ruta
    rs.sort((a, b) => (a.ini ?? Infinity) - (b.ini ?? Infinity) || a.k - b.k);
    return { id, n: 0, rutas: rs, tf: min(rs.map(r => r.tf)), tfMin: min(rs.map(r => r.tfMin)), ini: min(rs.map(r => r.ini)), fin: max(rs.map(r => r.fin)), nAct: rs.reduce((s, r) => s + r.acts.length, 0) };
  }).sort((a, b) => (a.tf ?? Infinity) - (b.tf ?? Infinity) || Math.min(...a.rutas.map(r => r.k)) - Math.min(...b.rutas.map(r => r.k)))
    .map((g, j) => ({ ...g, n: j + 1 }));
}

/** «2, 4–11, 13» */
export const rangos = (desordenados: number[]) => {
  const ks = [...desordenados].sort((a, b) => a - b);
  const out: string[] = [];
  for (let j = 0; j < ks.length;) {
    let h = j;
    while (h + 1 < ks.length && ks[h + 1] === ks[h] + 1) h++;
    out.push(h > j ? `${ks[j]}–${ks[h]}` : String(ks[j]));
    j = h + 1;
  }
  return out.join(', ');
};

const leerCfg = (): CfgGrupos => {
  try { return { ...CFG_GRUPOS_DEF, ...(JSON.parse(localStorage.getItem('p6.floatPaths.grupos') || '{}') as Partial<CfgGrupos>) }; } catch { return CFG_GRUPOS_DEF; }
};

/**
 * Niveles jerárquicos dentro de cada grupo (decisión del 10-dic-2026): las actividades de las rutas del grupo se
 * agrupan por los campos elegidos, en ese orden (p. ej. Float Path › SCAP, o SubC › Float Path). «Float Path» es un
 * nivel más: sin él, las actividades de todas las rutas del grupo se mezclan por el campo elegido.
 */
export type CampoFp = 'path' | 'wbs' | 'capitulo' | Exclude<CampoAgrupacion, 'macro'> | 'fase' | 'estado';
export const CAMPOS_FP: { k: CampoFp; etq: string }[] = [
  { k: 'path', etq: 'Float Path' },
  { k: 'wbs', etq: 'WBS' },
  { k: 'capitulo', etq: 'WBS chapter' },
  ...CAMPOS_AGRUPACION.filter(c => c.k !== 'macro').map(c => ({ k: c.k as CampoFp, etq: c.etq })),
  { k: 'fase', etq: 'Phase' },
  { k: 'estado', etq: 'Status' },
];
const etqCampo = (k: CampoFp) => CAMPOS_FP.find(c => c.k === k)?.etq ?? k;
const FASE_TXT: Record<string, string> = { procura: 'Procurement', flete: 'Freight', montaje: 'Installation', construccion: 'Construction' };

interface Item { a: ActFp; r: Ruta }
interface NodoFp {
  key: string; campo: CampoFp; valor: string; nivel: number; hijos: NodoFp[]; items: Item[];
  ini: number | null; fin: number | null; tfMin: number | null; ruta?: Ruta;
}

const leerNiveles = (): CampoFp[] => {
  try {
    const v = JSON.parse(localStorage.getItem('p6.floatPaths.niveles') || 'null') as CampoFp[] | null;
    if (Array.isArray(v) && v.every(k => CAMPOS_FP.some(c => c.k === k))) return v.slice(0, 4);
  } catch { /* sin almacenamiento */ }
  return ['path'];
};

/** Columnas de ancho fijo (sin el nombre ni el Gantt); el nombre y el Gantt se reparten el resto del ancho. */
const COLS = { orden: 40, id: 112, estado: 80, ini: 86, fin: 86, tf: 46, ff: 46, rel: 72 };
const FIJAS = Object.values(COLS).reduce((s, x) => s + x, 0);

export const DialogoFloatPaths: React.FC<{ m: ModeloP6; version: number; onIr: (i: number) => void; onCerrar: () => void }> = ({ m, version, onIr, onCerrar }) => {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rutas = React.useMemo(() => rutasDeXer(m), [m, version]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const op = React.useMemo(() => opcionesFloatPaths(m), [m, version]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const clasif = React.useMemo(() => clasificacionXer(m.xer), [m, version]);
  // WBS de cada actividad: código dentro del proyecto + nombre, y su capítulo (primer nivel bajo el proyecto)
  const wbsInfo = React.useMemo(() => {
    const lista = listaWbs(m);
    const porId = new Map(lista.map(w => [w.id, w]));
    const etq = (id: string) => { const w = porId.get(id); return w ? `${w.rel} ${w.nombre}`.trim() : ''; };
    const capitulo = (id: string) => {
      let w = porId.get(id);
      while (w && w.padre && porId.get(w.padre) && !porId.get(w.padre)!.proyecto) w = porId.get(w.padre);
      return w ? `${w.rel} ${w.nombre}`.trim() : '';
    };
    return { etq, capitulo };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, version]);
  const valor = React.useCallback((it: Item, k: CampoFp): string => {
    // Los hitos no tienen CAP / SCAP / SubC… ni fase (decisión del 10-dic-2026): en esos niveles van juntos como «Milestone»
    if (it.a.hito && k !== 'path' && k !== 'wbs' && k !== 'capitulo' && k !== 'estado') return 'Milestone';
    switch (k) {
      case 'path': return String(it.r.k);
      case 'wbs': return wbsInfo.etq(it.a.wbs);
      case 'capitulo': return wbsInfo.capitulo(it.a.wbs);
      case 'fase': return FASE_TXT[faseDe(it.a.nombre)];
      case 'estado': return ESTADO[it.a.estado] ?? it.a.estado;
      default: return clasif.get(it.a.cod)?.[k] ?? '';
    }
  }, [clasif, wbsInfo]);

  const [cfg, setCfgEstado] = React.useState<CfgGrupos>(leerCfg);
  const setCfg = (c: CfgGrupos) => { setCfgEstado(c); setMarcados(new Set()); try { localStorage.setItem('p6.floatPaths.grupos', JSON.stringify(c)); } catch { /* sin almacenamiento */ } };
  const [niveles, setNivelesEstado] = React.useState<CampoFp[]>(leerNiveles);
  // Ocultar los hitos (decisión del 10-dic-2026): solo actividades en las rutas, recuentos, fechas y Excel
  const [sinHitos, setSinHitosEstado] = React.useState<boolean>(() => { try { return localStorage.getItem('p6.floatPaths.sinHitos') === '1'; } catch { return false; } });
  const setSinHitos = (v: boolean) => { setSinHitosEstado(v); try { localStorage.setItem('p6.floatPaths.sinHitos', v ? '1' : '0'); } catch { /* sin almacenamiento */ } };
  const setNiveles = (n: CampoFp[]) => { setNivelesEstado(n); try { localStorage.setItem('p6.floatPaths.niveles', JSON.stringify(n)); } catch { /* sin almacenamiento */ } };
  const grupos = React.useMemo(() => agruparRutas(rutas, cfg), [rutas, cfg]);
  const [sel, setSel] = React.useState<string>(''); // '' = todos
  const [marcados, setMarcados] = React.useState<Set<string>>(new Set());
  const [cerradas, setCerradas] = React.useState<Set<string>>(new Set());
  const vistos = sel ? grupos.filter(g => g.id === sel) : grupos;
  React.useEffect(() => { if (sel && !grupos.some(g => g.id === sel)) setSel(''); }, [grupos, sel]);
  const nAct = rutas.reduce((s, r) => s + r.acts.length, 0);
  const alternar = (k: string) => setCerradas(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const marcadosG = grupos.filter(g => marcados.has(g.id));
  const fusionar = () => {
    const claves = marcadosG.flatMap(g => g.rutas.map(r => r.clave));
    if (claves.length < 2) return;
    setCfg({ ...cfg, uniones: [...cfg.uniones, claves], separadas: cfg.separadas.filter(c => !claves.includes(c)) });
  };
  const separar = () => {
    const claves = new Set(marcadosG.flatMap(g => g.rutas.map(r => r.clave)));
    if (!claves.size) return;
    setCfg({ ...cfg, uniones: cfg.uniones.map(u => u.filter(c => !claves.has(c))).filter(u => u.length > 1), separadas: [...new Set([...cfg.separadas, ...claves])] });
  };
  const hayManual = cfg.uniones.length > 0 || cfg.separadas.length > 0;

  // Árbol de cada grupo por los niveles elegidos (en un grupo de una sola ruta, «Float Path» sobra)
  const arboles = React.useMemo(() => {
    const out = new Map<string, NodoFp>();
    const resumir = (n: NodoFp) => {
      const ts = n.items;
      const v = (xs: (number | null)[], f: (...a: number[]) => number) => { const y = xs.filter((x): x is number => x != null); return y.length ? f(...y) : null; };
      n.ini = v(ts.map(t => t.a.ini), Math.min); n.fin = v(ts.map(t => t.a.fin), Math.max); n.tfMin = v(ts.map(t => t.a.tf), Math.min);
    };
    for (const g of grupos) {
      const nivs = g.rutas.length > 1 ? niveles : niveles.filter(k => k !== 'path');
      // Todas las actividades del grupo por inicio (empate: ruta y orden en la cadena)
      const items: Item[] = g.rutas.flatMap(r => r.acts.filter(a => !sinHitos || !a.hito).map(a => ({ a, r })))
        .sort((x, y) => (x.a.ini ?? Infinity) - (y.a.ini ?? Infinity) || x.r.k - y.r.k || x.a.orden - y.a.orden);
      const construir = (lista: Item[], d: number, key: string, campo: CampoFp, val: string): NodoFp => {
        const n: NodoFp = { key, campo, valor: val, nivel: d, hijos: [], items: lista, ini: null, fin: null, tfMin: null };
        resumir(n);
        if (campo === 'path') n.ruta = lista[0]?.r;
        if (d < nivs.length) {
          const k = nivs[d];
          const porValor = new Map<string, Item[]>();
          for (const it of lista) { const x = valor(it, k) || `(no ${etqCampo(k)})`; (porValor.get(x) ?? porValor.set(x, []).get(x)!).push(it); }
          n.hijos = [...porValor].map(([x, l]) => construir(l, d + 1, `${key}|${k}=${x}`, k, x));
        } else if (new Set(lista.map(t => t.r.k)).size === 1) {
          n.items = [...lista].sort((x, y) => x.a.orden - y.a.orden); // una sola ruta: orden de la cadena
        }
        return n;
      };
      out.set(g.id, construir(items, 0, `g:${g.id}`, 'path', ''));
    }
    return out;
  }, [grupos, niveles, valor, sinHitos]);
  const todasLasClaves = React.useMemo(() => {
    const s = new Set<string>();
    const rec = (n: NodoFp) => { s.add(n.key); n.hijos.forEach(rec); };
    arboles.forEach(rec);
    return s;
  }, [arboles]);
  const plegarTodo = () => setCerradas(new Set(todasLasClaves));
  const desplegarTodo = () => setCerradas(new Set());

  // Ctrl/⌘ + «+» despliega todo y Ctrl/⌘ + «−» lo pliega (en captura, para que no llegue a la tabla de T₃ ni al zoom)
  const teclaRef = React.useRef({ plegarTodo, desplegarTodo });
  teclaRef.current = { plegarTodo, desplegarTodo };
  React.useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const mas = e.key === '+' || e.key === '=' || e.code === 'NumpadAdd';
      const menos = e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract';
      if (!mas && !menos) return;
      e.preventDefault(); e.stopPropagation();
      if (mas) teclaRef.current.desplegarTodo(); else teclaRef.current.plegarTodo();
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, []);

  // Ancho: la tabla ocupa el ancho visible (sin scroll lateral); el nombre y el Gantt se reparten lo que dejan las fijas
  const tablaRef = React.useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = React.useState(1100);
  React.useLayoutEffect(() => {
    const el = tablaRef.current;
    if (!el) return;
    const medir = () => setAncho(el.clientWidth);
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [rutas.length]);
  const libre = Math.max(0, ancho - FIJAS);
  const anchoNombre = Math.max(150, Math.min(380, Math.round(libre * 0.42)));
  const anchoGantt = Math.max(140, libre - anchoNombre);
  const anchoTabla = FIJAS + anchoNombre + anchoGantt;

  // Escala del Gantt: de la primera a la última fecha de lo que está a la vista (con la fecha de datos)
  const escala = React.useMemo(() => {
    const ts = vistos.flatMap(g => [g.ini, g.fin]).filter((x): x is number => x != null);
    if (!ts.length) return null;
    const desde = Math.min(...ts, m.fechaDatos), hasta = Math.max(...ts, m.fechaDatos);
    const d0 = new Date(desde * 60000), d1 = new Date(hasta * 60000);
    const ini = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), 1) / 60000;
    const fin = Date.UTC(d1.getUTCFullYear(), d1.getUTCMonth() + 1, 1) / 60000;
    const meses: { t: number; mes: number; anio: number }[] = [];
    for (let y = d0.getUTCFullYear(), mo = d0.getUTCMonth(); ; mo++) {
      if (mo > 11) { mo = 0; y++; }
      const tt = Date.UTC(y, mo, 1) / 60000;
      if (tt >= fin) break;
      meses.push({ t: tt, mes: mo, anio: y });
    }
    return { ini, fin, meses, x: (tt: number) => ((tt - ini) / (fin - ini)) * anchoGantt };
  }, [vistos, m.fechaDatos, anchoGantt]);

  const exportar = async () => {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Float paths', { views: [{ state: 'frozen', ySplit: 1, xSplit: 5 }] });
    const extra = niveles.filter(k => k !== 'path');
    const cab = ['Group', 'Group float (d)', 'Float Path', 'Path float (d)', 'Float Path Order', 'Activity ID', 'Activity Name', 'Status', 'Start', 'Finish', 'Total Float (d)', 'Free Float (d)', 'Relationship to next', 'Joins', ...extra.map(etqCampo)];
    ws.addRow(cab);
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } }; });
    const fecha = (x: number | null) => (x == null ? null : new Date(x * 60000));
    for (const g of vistos) for (const r of g.rutas) r.acts.forEach((a, j) => {
      if (sinHitos && a.hito) return;
      const row = ws.addRow([g.n, g.tf, r.k, r.tf, a.orden, a.cod, a.nombre, ESTADO[a.estado] ?? a.estado, fecha(a.ini), fecha(a.fin), a.tf, a.ff, a.rel || null, j === r.acts.length - 1 ? r.une || null : null,
        ...extra.map(k => valor({ a, r }, k) || null)]);
      if (g.n === 1) row.getCell(1).font = { bold: true, color: { argb: 'FFB30000' } };
      if (a.tf != null && a.tf <= 0) row.getCell(11).font = { color: { argb: 'FFB30000' } };
    });
    ws.getColumn(9).numFmt = 'dd-mmm-yy'; ws.getColumn(10).numFmt = 'dd-mmm-yy';
    [8, 10, 10, 10, 10, 18, 60, 12, 11, 11, 10, 10, 16, 28, ...extra.map(() => 24)].forEach((w, k) => { ws.getColumn(k + 1).width = w; });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cab.length } };
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a'); a.href = url; a.download = `T3_float_paths_${sel ? `group${vistos[0]?.n ?? ''}_` : ''}${new Date().toISOString().slice(0, 10)}.xlsx`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const th = 'px-1.5 py-1 text-left font-semibold text-[#5A6A74] bg-[#F5F8F9] sticky top-0 z-10 border-b border-[#D5DEE2] whitespace-nowrap overflow-hidden text-ellipsis';
  const td = 'px-1.5 py-[3px] border-b border-[#EEF2F3] whitespace-nowrap overflow-hidden text-ellipsis';
  const dias = (x: number | null) => (x == null ? '' : String(x));
  const rojo = (x: number | null) => (x != null && x <= 0 ? 'text-[#B30000]' : '');
  const barra = (ini: number | null, fin: number | null, color: string) => (escala && ini != null && fin != null
    ? <div className={`absolute top-1/2 h-[3px] -mt-[1.5px] ${color}`} style={{ left: escala.x(ini), width: Math.max(2, escala.x(fin) - escala.x(ini)) }} /> : null);
  const lineaFecha = escala ? <div className="absolute top-0 bottom-0 w-px bg-[#E11D48]" style={{ left: escala.x(m.fechaDatos) }} /> : null;

  const filaAct = ({ a }: Item, sangria: number) => {
    const critica = a.tf != null && a.tf <= 0;
    return (
      <tr key={a.i} data-fp-act={a.cod} className="hover:bg-[#F7F8FC]">
        <td className={`${td} text-right text-[#5A6A74]`}>{a.orden}</td>
        <td className={td} style={{ paddingLeft: 6 + sangria }}><button onClick={() => onIr(a.i)} className="text-[#312E81] font-semibold hover:underline cursor-pointer" title={`${a.cod} · go to the activity`}>{a.cod}</button></td>
        <td className={td} title={a.nombre}>{a.nombre}</td>
        <td className={td}>{ESTADO[a.estado] ?? a.estado}</td>
        <td className={`${td} text-right`}>{fFecha(a.ini)}{a.iniA ? ' A' : ''}</td>
        <td className={`${td} text-right`}>{fFecha(a.fin)}{a.finA ? ' A' : ''}</td>
        <td className={`${td} text-right ${critica ? 'text-[#B30000] font-semibold' : ''}`}>{dias(a.tf)}</td>
        <td className={`${td} text-right`}>{dias(a.ff)}</td>
        <td className={`${td} text-[#5A6A74]`} title={a.rel}>{a.rel}</td>
        <td className="p-0 border-b border-[#EEF2F3] relative overflow-hidden">
          {lineaFecha}
          {escala && a.ini != null && a.fin != null && (a.hito ? (
            <div className="absolute top-1/2 w-[8px] h-[8px] -mt-[4px] -ml-[4px] rotate-45 bg-[#1A1A1A]" style={{ left: escala.x(a.fin) }} />
          ) : (() => {
            const x0 = escala.x(a.ini), x1 = escala.x(a.fin), xd = Math.min(Math.max(escala.x(m.fechaDatos), x0), x1);
            const enCurso = a.estado === 'TK_Active', terminada = a.estado === 'TK_Complete';
            return (
              <>
                {(enCurso && xd > x0) && <div className="absolute top-1/2 h-[8px] -mt-[4px] bg-[#2B5FD9]" style={{ left: x0, width: xd - x0 }} />}
                <div className={`absolute top-1/2 h-[8px] -mt-[4px] ${terminada ? 'bg-[#2B5FD9]' : critica ? 'bg-[#E11D2E]' : 'bg-[#2E9E3A]'}`}
                  style={{ left: enCurso ? xd : x0, width: Math.max(2, x1 - (enCurso ? xd : x0)) }} />
              </>
            );
          })())}
        </td>
      </tr>
    );
  };

  /** Sub-banda de un nivel (Float Path, SCAP, SubC…) y lo que cuelga de ella. */
  const COLOR_NIVEL = ['bg-[#E3E5F6] text-[#1E1B4B]', 'bg-[#EEF0FB] text-[#1E1B4B]', 'bg-[#F5F6FC] text-[#1E1B4B]', 'bg-[#FAFAFE] text-[#1E1B4B]'];
  const COLOR_BARRA = ['bg-[#312E81]', 'bg-[#5B63B7]', 'bg-[#8A8FC9]', 'bg-[#A5B4FC]'];
  const pintarNodo = (n: NodoFp): React.ReactNode[] => {
    const abierto = !cerradas.has(n.key);
    const sangria = 8 + 12 * (n.nivel - 1);
    const r = n.ruta;
    const fila = (
      <tr key={n.key} data-fp-nodo={n.campo} data-fp-valor={n.valor} {...(n.campo === 'path' ? { 'data-fp-subruta': n.valor } : {})}
        className={`${COLOR_NIVEL[Math.min(3, n.nivel - 1)]} cursor-pointer`} onClick={() => alternar(n.key)}>
        <td colSpan={4} className="py-[3px] pr-2 font-semibold whitespace-nowrap overflow-hidden text-ellipsis" style={{ paddingLeft: sangria }}
          title={n.campo === 'path' ? `Float Path ${n.valor}` : `${etqCampo(n.campo)}: ${n.valor}`}>
          <span className="inline-flex items-center gap-1">{abierto ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            {n.campo === 'path' ? `Float Path ${n.valor}` : n.valor === 'Milestone' ? <span data-fp-hitos>Milestone</span> : <><span className="font-normal text-[#5B63B7]">{etqCampo(n.campo)}:</span> {n.valor}</>}
          </span>
          <span className="ml-2 font-normal text-[#5B63B7]">
            ({n.items.length}){r ? ` · float ${dias(r.tf)} d${r.une ? ` · joins ${r.une}` : ' · ends here'}` : ''}
          </span>
        </td>
        <td className="px-1.5 py-[3px] text-right whitespace-nowrap">{fFecha(n.ini)}</td>
        <td className="px-1.5 py-[3px] text-right whitespace-nowrap">{fFecha(n.fin)}</td>
        <td className={`px-1.5 py-[3px] text-right ${rojo(n.tfMin)}`}>{dias(n.tfMin)}</td>
        <td colSpan={2} />
        <td className="p-0 relative overflow-hidden">{barra(n.ini, n.fin, COLOR_BARRA[Math.min(3, n.nivel - 1)])}</td>
      </tr>
    );
    if (!abierto) return [fila];
    return [fila, ...(n.hijos.length ? n.hijos.flatMap(pintarNodo) : n.items.map(it => filaAct(it, sangria + 6)))];
  };

  const usados = new Set(niveles);
  const libres = CAMPOS_FP.filter(c => !usados.has(c.k));
  return (
    <div className="fixed inset-0 z-[70] bg-black/30 flex items-center justify-center p-3" onClick={onCerrar}>
      <div id="p6-float-paths" className="bg-white rounded-xl shadow-2xl w-full max-w-[1800px] h-[90vh] flex flex-col text-xs text-[#14212A]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-[#D5DEE2]">
          <Route className="w-4 h-4 text-[#312E81]" />
          <b className="text-sm">Float Paths</b>
          <span className="text-[#5A6A74] truncate">
            {rutas.length ? `${rutas.length} paths in ${grupos.length} groups · ${nAct} activities` : 'No float paths'}
            {' · '}{op.activo ? `${op.modo === 'libre' ? 'Free Float' : 'Total Float'} · up to ${op.max} paths${op.final ? ` · ending ${(() => { const i = m.porId.get(op.final); return i === undefined ? op.final : celda(m.task, m.task.filas[i], 'task_code'); })()}` : ' · ending at the project finish'}` : 'calculation off'}
            {' · '}Data Date {fFecha(m.fechaDatos)}
          </span>
          <button id="p6-fp-exportar" onClick={exportar} disabled={!rutas.length}
            className="ml-auto shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#C9CDEB] text-[#312E81] font-semibold hover:bg-[#EEF0FB] cursor-pointer disabled:opacity-40">
            <Download className="w-3.5 h-3.5" /> Export Excel
          </button>
          <button onClick={onCerrar} className="p-1 hover:bg-[#F5F8F9] rounded cursor-pointer" title="Close"><X className="w-4 h-4" /></button>
        </div>
        {!rutas.length ? (
          <div className="p-6 text-[#5A6A74] leading-relaxed">
            This schedule has no float paths yet. Press <b>Schedule (F9)</b>, check <b>«Calculate multiple float paths»</b> (Total Float, 10 paths) and schedule; then <b>Save</b> to keep them in the XER.
          </div>
        ) : (
          <div className="flex flex-1 min-h-0">
            {/* Grupos de rutas */}
            <div className="w-[318px] shrink-0 flex flex-col border-r border-[#D5DEE2]">
              <div id="p6-fp-agrupar" className="px-2.5 py-2 border-b border-[#D5DEE2] bg-[#FAFBFD] flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 font-semibold text-[#312E81]" title="Paths with the same float (the most common Total Float of their activities) are the same path split by parallel logic: merge them to see the real secondary paths">
                    <input id="p6-fp-por-tf" type="checkbox" checked={cfg.porTf} onChange={e => setCfg({ ...cfg, porTf: e.target.checked })} /> Merge same float
                  </label>
                  <label className={`ml-auto flex items-center gap-1 ${cfg.porTf ? '' : 'opacity-40'}`} title="Paths whose float differs by at most this many days from the most critical path of the group are merged">
                    ±<input id="p6-fp-tol" type="number" min={0} max={365} value={cfg.tol} disabled={!cfg.porTf}
                      onChange={e => setCfg({ ...cfg, tol: Math.max(0, Math.min(365, Math.round(Number(e.target.value) || 0))) })}
                      className="h-[20px] w-[42px] border border-[#C9CDEB] rounded px-1 text-right" /> d
                  </label>
                </div>
                <div className="flex items-center gap-1.5">
                  <button id="p6-fp-fusionar" onClick={fusionar} disabled={marcadosG.length < 2}
                    className="px-2 py-0.5 rounded border border-[#C9CDEB] bg-white text-[#312E81] font-semibold hover:bg-[#EEF0FB] cursor-pointer disabled:opacity-40" title="Merge the checked groups into one">Merge</button>
                  <button id="p6-fp-separar" onClick={separar} disabled={!marcadosG.some(g => g.rutas.length > 1)}
                    className="px-2 py-0.5 rounded border border-[#C9CDEB] bg-white text-[#312E81] font-semibold hover:bg-[#EEF0FB] cursor-pointer disabled:opacity-40" title="Split the checked groups into their float paths (also out of the automatic merge)">Split</button>
                  <button id="p6-fp-reset" onClick={() => setCfg({ ...cfg, uniones: [], separadas: [] })} disabled={!hayManual}
                    className="ml-auto px-2 py-0.5 rounded border border-[#D5DEE2] bg-white text-[#5A6A74] hover:bg-[#F5F8F9] cursor-pointer disabled:opacity-40" title="Remove the manual merges and splits">Reset</button>
                </div>
              </div>
              <div id="p6-fp-lista" className="flex-1 overflow-auto">
                <table className="w-full border-collapse table-fixed">
                  <colgroup><col style={{ width: 24 }} /><col /><col style={{ width: 36 }} /><col style={{ width: 44 }} /><col style={{ width: 74 }} /></colgroup>
                  <thead><tr><th className={th} /><th className={th}>Group · paths</th><th className={`${th} text-right`}>Act.</th><th className={`${th} text-right`}>Float</th><th className={`${th} text-right`}>Finish</th></tr></thead>
                  <tbody>
                    <tr data-fp-ruta="todas" onClick={() => setSel('')} className={`cursor-pointer ${sel === '' ? 'bg-[#EEF0FB] font-semibold' : 'hover:bg-[#F5F8F9]'}`}>
                      <td className={td} /><td className={td}>All groups</td><td className={`${td} text-right`}>{nAct}</td><td className={td} /><td className={td} />
                    </tr>
                    {grupos.map(g => (
                      <tr key={g.id} data-fp-grupo={g.n} data-fp-rutas={g.rutas.map(r => r.k).sort((a, b) => a - b).join(',')} onClick={() => setSel(g.id)}
                        className={`cursor-pointer ${sel === g.id ? 'bg-[#EEF0FB] font-semibold' : 'hover:bg-[#F5F8F9]'}`}>
                        <td className={td} onClick={e => e.stopPropagation()}>
                          <input type="checkbox" data-fp-check={g.n} checked={marcados.has(g.id)}
                            onChange={() => setMarcados(s => { const n = new Set(s); if (n.has(g.id)) n.delete(g.id); else n.add(g.id); return n; })} />
                        </td>
                        <td className={td} title={`Float paths ${rangos(g.rutas.map(r => r.k))}`}>
                          <span className={g.n === 1 ? 'text-[#B30000] font-semibold' : ''}>Group {g.n}</span>
                          <span className="text-[#5A6A74] font-normal"> · {g.rutas.length > 1 ? 'paths' : 'path'} {rangos(g.rutas.map(r => r.k))}</span>
                        </td>
                        <td className={`${td} text-right`}>{arboles.get(g.id)?.items.length ?? g.nAct}</td>
                        <td className={`${td} text-right ${rojo(g.tf)}`}>{dias(g.tf)}</td>
                        <td className={`${td} text-right`}>{fFecha(g.fin)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            {/* Grupos con sus niveles y actividades */}
            <div className="flex-1 min-w-0 flex flex-col">
              <div className="flex items-center gap-1.5 px-3 py-1.5 border-b border-[#EEF2F3] text-[#5A6A74] flex-wrap">
                <button id="p6-fp-abrir" onClick={desplegarTodo} title="Expand all (Ctrl/⌘ + «+»)" className="px-2 py-0.5 rounded border border-[#D5DEE2] hover:bg-[#F5F8F9] cursor-pointer">Expand all</button>
                <button id="p6-fp-plegar" onClick={plegarTodo} title="Collapse all (Ctrl/⌘ + «−»)" className="px-2 py-0.5 rounded border border-[#D5DEE2] hover:bg-[#F5F8F9] cursor-pointer">Collapse all</button>
                <label className="ml-2 flex items-center gap-1 cursor-pointer text-[#312E81]" title="Hide the milestones: the paths show only activities (also in the counts, dates and Excel)">
                  <input id="p6-fp-sin-hitos" type="checkbox" checked={sinHitos} onChange={e => setSinHitos(e.target.checked)} /> Hide milestones
                </label>
                <span className="ml-3 font-semibold text-[#312E81]">Group by</span>
                <div id="p6-fp-niveles" className="flex items-center gap-1 flex-wrap">
                  {niveles.map((k, j) => (
                    <span key={j} className="inline-flex items-center gap-0.5">
                      {j > 0 && <span className="text-[#8A99A3] mx-0.5">›</span>}
                      <select id={`p6-fp-nivel-${j}`} value={k} onChange={e => setNiveles(niveles.map((x, h) => (h === j ? e.target.value as CampoFp : x)))}
                        className="h-[22px] border border-[#C9CDEB] rounded bg-white px-1 text-[#1E1B4B]">
                        {CAMPOS_FP.filter(c => c.k === k || !usados.has(c.k)).map(c => <option key={c.k} value={c.k}>{c.etq}</option>)}
                      </select>
                      <button data-fp-nivel-quitar={j} onClick={() => setNiveles(niveles.filter((_, h) => h !== j))} title="Remove this level"
                        className="p-0.5 rounded hover:bg-[#F5F8F9] cursor-pointer"><X className="w-3 h-3" /></button>
                    </span>
                  ))}
                  {niveles.length < 4 && libres.length > 0 && (
                    <button id="p6-fp-nivel-mas" onClick={() => setNiveles([...niveles, libres.find(c => c.k === 'scap')?.k ?? libres[0].k])}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-dashed border-[#8A8FC9] text-[#312E81] hover:bg-[#EEF0FB] cursor-pointer">
                      <Plus className="w-3 h-3" /> level
                    </button>
                  )}
                  {!niveles.length && <span className="italic">activities of each group by start</span>}
                </div>
                <span className="ml-auto text-[10.5px]">Group float = most common Total Float · click an Activity ID to go to it</span>
              </div>
              <div id="p6-fp-tabla" ref={tablaRef} className="flex-1 overflow-y-auto overflow-x-hidden">
                <table className="border-collapse table-fixed" style={{ width: anchoTabla }}>
                  <colgroup>
                    <col style={{ width: COLS.orden }} /><col style={{ width: COLS.id }} /><col style={{ width: anchoNombre }} /><col style={{ width: COLS.estado }} />
                    <col style={{ width: COLS.ini }} /><col style={{ width: COLS.fin }} /><col style={{ width: COLS.tf }} /><col style={{ width: COLS.ff }} />
                    <col style={{ width: COLS.rel }} /><col style={{ width: anchoGantt }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th className={`${th} text-right`} title="Float Path Order">Ord.</th><th className={th}>Activity ID</th><th className={th}>Activity Name</th><th className={th}>Status</th>
                      <th className={`${th} text-right`}>Start</th><th className={`${th} text-right`}>Finish</th><th className={`${th} text-right`}>TF (d)</th><th className={`${th} text-right`}>FF (d)</th>
                      <th className={th}>To next</th>
                      <th className={`${th} p-0`}>
                        {/* Dos filas (decisión del 10-dic-2026): años arriba y TODOS los meses abajo (nombre si cabe, si no la inicial) */}
                        <div id="p6-fp-escala" className="relative h-[30px]">
                          {escala?.meses.filter((mm, j) => j === 0 || mm.mes === 0).map(mm => {
                            const x = escala.x(mm.t);
                            const finAnio = Math.min(escala.fin, Date.UTC(mm.anio + 1, 0, 1) / 60000);
                            return <span key={`a${mm.anio}`} data-fp-anio={mm.anio} className="absolute top-0 h-[14px] text-[9.5px] font-semibold text-[#312E81] border-l border-[#C9CDEB] pl-0.5 overflow-hidden whitespace-nowrap" style={{ left: x, width: escala.x(finAnio) - x }}>{mm.anio}</span>;
                          })}
                          {escala?.meses.map(mm => {
                            const x = escala.x(mm.t), w = escala.x(Date.UTC(mm.anio, mm.mes + 1, 1) / 60000) - x;
                            const etq = w >= 22 ? MES[mm.mes] : MES[mm.mes][0];
                            return <span key={mm.t} data-fp-mes={`${mm.anio}-${mm.mes + 1}`} title={`${MES[mm.mes]} ${mm.anio}`}
                              className={`absolute top-[14px] h-[15px] font-normal text-[#5A6A74] border-l border-[#E1E5EE] overflow-hidden whitespace-nowrap text-center ${w < 9 ? 'text-[7.5px]' : 'text-[9px]'}`}
                              style={{ left: x, width: w }}>{etq}</span>;
                          })}
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {vistos.map(g => {
                      const raiz = arboles.get(g.id)!;
                      const abierto = !cerradas.has(raiz.key);
                      const una = g.rutas.length === 1 ? g.rutas[0] : null;
                      return (
                        <React.Fragment key={g.id}>
                          <tr data-fp-banda={g.n} className="bg-[#312E81] text-white cursor-pointer" onClick={() => alternar(raiz.key)}>
                            <td colSpan={4} className="px-2 py-1 font-semibold whitespace-nowrap overflow-hidden text-ellipsis">
                              <span className="inline-flex items-center gap-1">{abierto ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}Group {g.n}</span>
                              <span className="ml-2 font-normal text-white/80">
                                · float {dias(g.tf)} d · {una ? `Float Path ${una.k}` : `Float Paths ${rangos(g.rutas.map(r => r.k))}`} ({raiz.items.length})
                                {una ? (una.une ? ` · joins ${una.une}` : ' · ends here') : ''}
                              </span>
                            </td>
                            <td className="px-1.5 py-1 text-right whitespace-nowrap">{fFecha(raiz.ini)}</td>
                            <td className="px-1.5 py-1 text-right whitespace-nowrap">{fFecha(raiz.fin)}</td>
                            <td className={`px-1.5 py-1 text-right ${raiz.tfMin != null && raiz.tfMin <= 0 ? 'text-[#FFD2D2] font-semibold' : ''}`} title="Worst Total Float of the group">{dias(raiz.tfMin)}</td>
                            <td colSpan={2} />
                            <td className="p-0 relative overflow-hidden">{barra(raiz.ini, raiz.fin, 'bg-white')}</td>
                          </tr>
                          {abierto && (raiz.hijos.length ? raiz.hijos.flatMap(pintarNodo) : raiz.items.map(it => filaAct(it, 0)))}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
