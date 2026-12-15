/**
 * Ventana «4-Week Look-ahead» (decisión del 11-dic-2026; botón «4-Week» junto a «Remaining work»): la obra que se
 * va a ejecutar desde la fecha de datos hasta DD + 4 semanas con la programación actual — las actividades no
 * terminadas cuyo trabajo restante (inicio restante → fin temprano) cae en la ventana, con la cantidad (Remaining
 * Units de sus asignaciones) y la venta (Remaining Cost) planificadas en cada semana, repartidas en el tiempo
 * laborable de su calendario como Activity Usage. Semanas del cdo (domingo a sábado): la 1ª va de la fecha de datos
 * al sábado siguiente (si la fecha de datos es sábado, de su domingo siguiente). Agrupación jerárquica con su propio
 * «Group & Sort» (decisión del 15-dic-2026: como el de T₃ — por campos en varios niveles o por la WBS, colores por
 * nivel, totales de grupo, orden de las bandas), con el Excel de lo que se ve. Solo consulta.
 */
import React from 'react';
import { X, ChevronRight, ChevronDown, FileSpreadsheet, CalendarRange, ArrowUp, ArrowDown, Layers } from 'lucide-react';
import { celda } from '../../utils/p6/xer';
import { aMinutos } from '../../utils/p6/calendario';
import type { ModeloP6 } from '../../utils/p6/modelo';
import { CAMPOS_AGRUPACION, valorCampo, etiquetaCampo, etiquetaUbicacion, ordenUbicacion, type CampoAgrupacion, type Clasificacion } from '../../utils/p6/vistaEjecucion';
import { calcularUso } from '../../utils/p6/uso';
import type { ClaveVista } from './nombresVistas';
import type { Actividad } from '../../types';

const MES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fCorta = (t: number | null | undefined) => {
  if (t == null || !isFinite(t)) return '';
  const d = new Date(t * 60000);
  return `${String(d.getUTCDate()).padStart(2, '0')}-${MES[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`;
};
const fDia = (t: number) => { const d = new Date(t * 60000); return `${String(d.getUTCDate()).padStart(2, '0')}-${MES[d.getUTCMonth()]}`; };
const ESTADO: Record<string, string> = { TK_NotStart: 'Not Started', TK_Active: 'In Progress', TK_Complete: 'Completed' };
const num = (v: number, d = 2) => (Math.abs(v) > 0.005 ? v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '');
const CLAVE_LS = 'p6.cuatroSemanas';
/** Agrupación: por campos de la Constructiva (niveles) o por la jerarquía WBS de T₃. */
type Modo4 = 'campos' | 'wbs';
/** Opciones de Group & Sort de la ventana. */
interface Opc4 {
  /** Subtotales (cantidad y venta por semana) en las bandas (Show Group Totals). */
  totales: boolean;
  /** Orden de las bandas de cada nivel: venta de la ventana (mayor → menor), alfabético / código, orden de la WBS. */
  orden: 'venta' | 'alfa' | 'wbs';
  /** WBS: mostrar código y/o nombre en las bandas. */
  codigo: boolean;
  nombre: boolean;
}
type Paleta = [string, string][];
const OPC_DEF: Opc4 = { totales: true, orden: 'venta', codigo: true, nombre: true };
/** Colores [fondo, texto] por nivel: escala azul marino de la ventana. */
const PALETA_DEF = (): Paleta => [['#C7CBEF', '#1E1B4B'], ['#E3E5F6', '#1E1B4B'], ['#EEF0FB', '#312E81'], ['#F7F8FD', '#312E81'], ['#FFF4CC', '#14212A'], ['#E3F4E8', '#14212A'], ['#FCE7F1', '#14212A'], ['#EDE7FB', '#14212A']];
const PALETAS_DEF = (): Record<Modo4, Paleta> => ({ campos: PALETA_DEF(), wbs: PALETA_DEF() });
const colorNivel = (p: Paleta, i: number): [string, string] => p[i] ?? PALETA_DEF()[i % 8];
const MAX_NIVELES = 7;
interface Cfg {
  semanas: number; modo: Modo4; niveles: CampoAgrupacion[]; opc: Opc4; paletas: Record<Modo4, Paleta>;
  hitos: boolean; sinD: boolean; filtrosTabla: boolean; soloConValor: boolean; texto: string;
}
const POR_DEF: Cfg = { semanas: 4, modo: 'campos', niveles: ['subcontratista'], opc: OPC_DEF, paletas: PALETAS_DEF(), hitos: true, sinD: true, filtrosTabla: true, soloConValor: true, texto: '' };
/** Ajustes guardados; los de antes del 15-dic-2026 traen un solo campo `agrupar` ('ninguno' = sin agrupar). */
const leerCfg = (): Cfg => {
  try {
    const v = localStorage.getItem(CLAVE_LS);
    if (!v) return POR_DEF;
    const o = JSON.parse(v) as Partial<Cfg> & { agrupar?: string };
    const niveles = Array.isArray(o.niveles) ? o.niveles
      : o.agrupar === 'ninguno' ? [] : o.agrupar ? [o.agrupar as CampoAgrupacion] : POR_DEF.niveles;
    const { agrupar: _a, ...resto } = o; // eslint-disable-line @typescript-eslint/no-unused-vars
    return { ...POR_DEF, ...resto, niveles, modo: o.modo === 'wbs' ? 'wbs' : 'campos', opc: { ...OPC_DEF, ...(o.opc || {}) }, paletas: { ...PALETAS_DEF(), ...(o.paletas || {}) }, texto: '' };
  } catch { return POR_DEF; }
};

/** Límites de las semanas: [fecha de datos, fin de la 1ª semana (sábado 24:00), … ]. */
export function semanasLookahead(dd: number, n: number): number[] {
  const d = new Date(dd * 60000);
  const dia = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 60000;
  // Domingo de la semana de la fecha de datos; si es sábado, la semana siguiente (el corte del cdo es el sábado)
  const domingo = d.getUTCDay() === 6 ? dia + 1440 : dia - d.getUTCDay() * 1440;
  const out = [dd];
  for (let k = 1; k <= n; k++) out.push(domingo + k * 7 * 1440);
  return out;
}

interface Fila4 {
  i: number; cod: string; nombre: string; subc: string; estado: string; hito: boolean;
  ini: number | null; iniA: boolean; fin: number | null; tf: number | null; hd: number; unidad: string;
  q: number[]; v: number[]; qTot: number; vTot: number; remQ: number; remV: number;
}
/** Banda de la agrupación: `nivel` 0 = primer nivel; `ruta` = etiquetas desde el primer nivel; la raíz es nivel −1. */
interface Nodo4 {
  clave: string; etq: string; nivel: number; ruta: string[]; seq: number; orden: number;
  hijos: Nodo4[]; filas: Fila4[]; n: number;
  q: number[]; v: number[]; qTot: number; vTot: number; remQ: number; remV: number; unidades: Set<string>;
}

export const DialogoCuatroSemanas: React.FC<{
  m: ModeloP6; clasif: Map<string, Clasificacion>; master: Map<string, Actividad>; version: number;
  /** Filtros de la tabla de T₃ (fase, ubicación, tipo, Filters, búsqueda…); null si no hay ninguno. */
  filtroTabla: ((i: number) => boolean) | null;
  /** Nombres de vista del usuario (T₃ WBS / Construction). */
  nombreVista: (k: ClaveVista) => string;
  onIr: (i: number) => void; onCerrar: () => void;
}> = ({ m, clasif, master, version, filtroTabla, nombreVista, onIr, onCerrar }) => {
  const t = m.task;
  const [cfg, setCfg] = React.useState<Cfg>(leerCfg);
  React.useEffect(() => { try { localStorage.setItem(CLAVE_LS, JSON.stringify({ ...cfg, texto: '' })); } catch { /* sin almacenamiento */ } }, [cfg]);
  const [borrador, setBorrador] = React.useState('');
  const [verGrupo, setVerGrupo] = React.useState(false);
  const campo = React.useCallback((cod: string, k: CampoAgrupacion) => valorCampo(master.get(cod), k, clasif.get(cod)), [master, clasif]);

  const lim = React.useMemo(() => semanasLookahead(m.fechaDatos, cfg.semanas), [m.fechaDatos, cfg.semanas]);
  const nS = lim.length - 1;
  const finVentana = lim[nS];

  // WBS del XER: por cada wbs_id, su cadena desde el primer nivel bajo el proyecto (sin el nodo del proyecto)
  const wbsDe = React.useMemo(() => {
    const w = m.xer.tablas.get('PROJWBS');
    const nodos = new Map<string, { padre: string; cod: string; nombre: string; seq: number }>();
    for (const fw of w?.filas || []) nodos.set(celda(w!, fw, 'wbs_id'), { padre: celda(w!, fw, 'parent_wbs_id'), cod: celda(w!, fw, 'wbs_short_name'), nombre: celda(w!, fw, 'wbs_name'), seq: Number(celda(w!, fw, 'seq_num')) || 0 });
    const cache = new Map<string, { id: string; cod: string; nombre: string; seq: number }[]>();
    return (id: string) => {
      const c = cache.get(id);
      if (c) return c;
      const r: { id: string; cod: string; nombre: string; seq: number }[] = [];
      for (let x = id; nodos.has(x) && nodos.has(nodos.get(x)!.padre); x = nodos.get(x)!.padre) { const n = nodos.get(x)!; r.unshift({ id: x, cod: n.cod, nombre: n.nombre, seq: n.seq }); }
      cache.set(id, r);
      return r;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, version]);
  // Partida D (WBS de primer nivel «D»: pendientes de confirmar, fechas provisionales)
  const esPartidaD = React.useCallback((i: number) => wbsDe(celda(t, t.filas[i], 'wbs_id'))[0]?.cod === 'D', [wbsDe, t]);

  // Cantidad y venta restantes repartidas por semana (mismo reparto que Activity Usage › Remaining)
  const usoU = React.useMemo(() => calcularUso(m, lim, 'units'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, lim, version]);
  const usoC = React.useMemo(() => calcularUso(m, lim, 'cost'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, lim, version]);

  const filas = React.useMemo<Fila4[]>(() => {
    const out: Fila4[] = [];
    const txt = cfg.texto.trim().toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
    const aplicarTabla = cfg.filtrosTabla && filtroTabla;
    t.filas.forEach((fl, i) => {
      const g = (c: string) => celda(t, fl, c);
      const estado = g('status_code'), tipo = g('task_type');
      if (estado === 'TK_Complete' || tipo === 'TT_LOE' || tipo === 'TT_WBS') return;
      const hito = tipo === 'TT_Mile' || tipo === 'TT_FinMile';
      if (hito && !cfg.hitos) return;
      if (cfg.sinD && esPartidaD(i)) return;
      if (aplicarTabla && !filtroTabla!(i)) return;
      const cod = g('task_code'), nombre = g('task_name');
      if (txt.length && !txt.some(x => cod.toLowerCase().includes(x) || nombre.toLowerCase().includes(x))) return;
      // Trabajo restante: del inicio restante (en curso: no antes de la fecha de datos) al fin temprano
      const es = aMinutos(g('early_start_date')), ef = aMinutos(g('early_end_date')), as = aMinutos(g('act_start_date'));
      const rs = estado === 'TK_Active' ? Math.max(es ?? m.fechaDatos, m.fechaDatos) : es;
      if (rs == null || ef == null) return;
      if (hito ? !((tipo === 'TT_FinMile' ? ef : rs) >= m.fechaDatos && (tipo === 'TT_FinMile' ? ef : rs) < finVentana) : !(rs < finVentana && ef > m.fechaDatos)) return;
      const q = new Array(nS).fill(0), v = new Array(nS).fill(0);
      const tu = usoU.get(i)?.r, tc = usoC.get(i)?.r;
      if (tu) tu.vals.forEach((x, k) => { const p = tu.desde + k; if (p < nS) q[p] += x; });
      if (tc) tc.vals.forEach((x, k) => { const p = tc.desde + k; if (p < nS) v[p] += x; });
      const tf = g('total_float_hr_cnt');
      const cal = m.calendarios.get(g('clndr_id'));
      const a = master.get(cod);
      const qTot = q.reduce((s, x) => s + x, 0), vTot = v.reduce((s, x) => s + x, 0);
      if (cfg.soloConValor && Math.abs(qTot) < 0.005 && Math.abs(vTot) < 0.005) return;
      out.push({
        i, cod, nombre, subc: campo(cod, 'subcontratista'), estado, hito,
        ini: estado !== 'TK_NotStart' && as != null ? as : es, iniA: estado !== 'TK_NotStart' && as != null, fin: ef,
        tf: tf === '' ? null : Number(tf), hd: cal?.horasDia || 8,
        unidad: String(a?.unidad ?? '').trim(),
        q, v, qTot, vTot,
        remQ: 0, remV: 0,
      });
    });
    // Totales restantes de la actividad (toda su duración, no solo la ventana)
    const tr = m.xer.tablas.get('TASKRSRC');
    if (tr) {
      const porId = new Map(out.map(x => [celda(t, t.filas[x.i], 'task_id'), x]));
      for (const fr of tr.filas) {
        const x = porId.get(celda(tr, fr, 'task_id'));
        if (!x) continue;
        x.remV += Number(celda(tr, fr, 'remain_cost')) || 0;
        x.remQ += Number(celda(tr, fr, 'remain_qty')) || 0;
      }
    }
    return out.sort((a, b) => (a.ini ?? 0) - (b.ini ?? 0) || a.cod.localeCompare(b.cod, 'es', { numeric: true }));
  }, [t, m, cfg, filtroTabla, esPartidaD, usoU, usoC, nS, finVentana, campo, master, clasif]);

  // Árbol de bandas (Group & Sort): por campos —cada nivel un campo de la Constructiva— o por la WBS de T₃
  const modo: Modo4 = cfg.modo;
  const paleta = cfg.paletas[modo] ?? PALETA_DEF();
  const arbol = React.useMemo(() => {
    const nuevo = (clave: string, etq: string, nivel: number, ruta: string[], seq = 0, orden = 0): Nodo4 =>
      ({ clave, etq, nivel, ruta, seq, orden, hijos: [], filas: [], n: 0, q: new Array(nS).fill(0), v: new Array(nS).fill(0), qTot: 0, vTot: 0, remQ: 0, remV: 0, unidades: new Set() });
    const raiz = nuevo('__raiz', '', -1, []);
    const mapa = new Map<string, Nodo4>();
    const etqWbs = (cod: string, nombre: string) => [cfg.opc.codigo ? cod : '', cfg.opc.nombre ? nombre : ''].filter(Boolean).join(' ') || cod;
    for (const x of filas) {
      let padre = raiz;
      if (modo === 'wbs') {
        const cadena = wbsDe(celda(t, t.filas[x.i], 'wbs_id'));
        cadena.forEach((w, j) => {
          const clave = `w:${w.id}`;
          let h = mapa.get(clave);
          if (!h) { const etq = etqWbs(cadena.slice(0, j + 1).map(c => c.cod).join('.'), w.nombre); h = nuevo(clave, etq, j, [...padre.ruta, etq], w.seq); mapa.set(clave, h); padre.hijos.push(h); }
          padre = h;
        });
      } else {
        cfg.niveles.forEach((k, j) => {
          const val = campo(x.cod, k);
          const etq = k === 'ubicacion' && val ? etiquetaUbicacion(val) : (val || (x.hito ? 'Milestones' : `(no ${etiquetaCampo(k)})`));
          const clave = `${padre.clave}\u0001${etq}`;
          let h = mapa.get(clave);
          if (!h) { h = nuevo(clave, etq, j, [...padre.ruta, etq], 0, k === 'ubicacion' ? ordenUbicacion(etq) : 0); mapa.set(clave, h); padre.hijos.push(h); }
          padre = h;
        });
      }
      padre.filas.push(x);
    }
    const cmp = (a: Nodo4, b: Nodo4) => {
      if (cfg.opc.orden === 'alfa') return a.etq.localeCompare(b.etq, 'es', { numeric: true });
      if (cfg.opc.orden === 'wbs' && modo === 'wbs') return a.seq - b.seq || a.etq.localeCompare(b.etq, 'es', { numeric: true });
      return a.orden - b.orden || b.vTot - a.vTot || b.n - a.n || a.etq.localeCompare(b.etq, 'es', { numeric: true });
    };
    const sumar = (nd: Nodo4) => {
      const sumarUno = (q: number[], v: number[], qTot: number, vTot: number, remQ: number, remV: number) => {
        for (let p = 0; p < nS; p++) { nd.q[p] += q[p]; nd.v[p] += v[p]; }
        nd.qTot += qTot; nd.vTot += vTot; nd.remQ += remQ; nd.remV += remV;
      };
      for (const x of nd.filas) { sumarUno(x.q, x.v, x.qTot, x.vTot, x.remQ, x.remV); nd.n++; if (x.qTot > 0.005 && x.unidad) nd.unidades.add(x.unidad.toLowerCase()); }
      for (const h of nd.hijos) { sumar(h); sumarUno(h.q, h.v, h.qTot, h.vTot, h.remQ, h.remV); nd.n += h.n; h.unidades.forEach(u => nd.unidades.add(u)); }
      nd.hijos.sort(cmp);
    };
    sumar(raiz);
    const claves: string[] = [];
    const rec = (nd: Nodo4) => { for (const h of nd.hijos) { claves.push(h.clave); rec(h); } };
    rec(raiz);
    let prof = 0;
    for (const nd of mapa.values()) prof = Math.max(prof, nd.nivel + 1);
    return { raiz, claves, prof };
  }, [filas, modo, cfg.niveles, cfg.opc, campo, nS, wbsDe, t]);
  const raiz = arbol.raiz;
  const total = { v: raiz.v, vTot: raiz.vTot };

  const [abiertos, setAbiertos] = React.useState<Set<string>>(() => new Set());
  const todosAbiertos = arbol.claves.length > 0 && arbol.claves.every(k => abiertos.has(k));
  // Un solo grupo arriba: desplegado
  React.useEffect(() => { if (raiz.hijos.length === 1) setAbiertos(s => new Set([...s, raiz.hijos[0].clave])); }, [raiz.hijos.length === 1 ? raiz.hijos[0].clave : '']); // eslint-disable-line react-hooks/exhaustive-deps
  const alternar = (k: string) => setAbiertos(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  // Filas a la vista: en cada banda primero sus actividades (en la WBS pueden tener) y luego sus sub-bandas
  type FilaVista = { tipo: 'g'; nd: Nodo4 } | { tipo: 'a'; x: Fila4; r: number; nivel: number };
  const vista = React.useMemo<FilaVista[]>(() => {
    const out: FilaVista[] = [];
    const rec = (nd: Nodo4) => {
      nd.filas.forEach((x, r) => out.push({ tipo: 'a', x, r, nivel: nd.nivel + 1 }));
      for (const h of nd.hijos) { out.push({ tipo: 'g', nd: h }); if (abiertos.has(h.clave)) rec(h); }
    };
    rec(raiz);
    return out;
  }, [raiz, abiertos]);

  /** Nombre de cada columna de nivel (Excel y resumen de la barra). */
  const nombresNiveles = modo === 'wbs' ? Array.from({ length: arbol.prof }, (_, j) => `WBS level ${j + 1}`) : cfg.niveles.map(etiquetaCampo);
  const resumenGrupo = modo === 'wbs' ? nombreVista('wbs') : cfg.niveles.length ? cfg.niveles.map(etiquetaCampo).join(' › ') : '(none)';

  // «Week n · dd-Mmm → dd-Mmm» (la 1ª desde el día de la fecha de datos hasta su sábado)
  const etqSemana = (k: number) => ({ w: `Week ${k + 1}`, rango: `${fDia(lim[k])} → ${fDia(lim[k + 1] - 1440)}` });
  const dias = (h: number | null, hd: number) => (h == null ? '' : String(Math.round(h / hd) || 0));
  const qGrupo = (gr: Nodo4) => (gr.unidades.size === 1 ? [...gr.unidades][0] : '');

  const exportar = async () => {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('4-Week Look-ahead', { views: [{ state: 'frozen', xSplit: 2, ySplit: 3 }] });
    ws.properties.outlineProperties = { summaryBelow: false, summaryRight: false };
    const titulo = `${cfg.semanas}-Week Look-ahead · Data Date ${fCorta(m.fechaDatos)} ${new Date(m.fechaDatos * 60000).toISOString().slice(11, 16)} → ${fCorta(finVentana - 1)} · grouped by ${resumenGrupo}${cfg.filtrosTabla && filtroTabla ? ' · T3 table filters' : ''}${cfg.texto ? ` · «${cfg.texto}»` : ''}${cfg.sinD ? ' · without «D» items' : ''}`;
    ws.addRow([titulo]).font = { bold: true };
    const fijas = ['Activity ID', 'Activity Name', 'SubC', 'Status', 'Start', 'Finish', 'Total Float (d)', 'Unit'];
    const nF = fijas.length;
    const r2: string[] = new Array(nF).fill('');
    const r3 = [...fijas];
    for (let k = 0; k < nS; k++) { const e = etqSemana(k); r2.push(`${e.w} · ${e.rango}`, ''); r3.push('Qty', 'Sales'); }
    r2.push(`${cfg.semanas}-week total`, '', 'Remaining (whole activity)', ''); r3.push('Qty', 'Sales', 'Qty', 'Sales');
    // Al final, una columna por nivel de la agrupación (para filtrar en Excel)
    for (const nn of nombresNiveles) { r2.push(''); r3.push(nn); }
    ws.addRow(r2); ws.addRow(r3);
    const P0 = nF + 1;
    const nCols = nF + 2 * (nS + 2) + nombresNiveles.length;
    for (let k = 0; k <= nS + 1; k++) ws.mergeCells(2, P0 + 2 * k, 2, P0 + 2 * k + 1);
    [2, 3].forEach(r => { const row = ws.getRow(r); row.font = { bold: true, color: { argb: 'FFFFFFFF' } }; row.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; for (let c = 1; c <= nCols; c++) row.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } }; });
    ws.getRow(3).getCell(2).alignment = { horizontal: 'left' };
    const fechaXl = (x: number | null) => (x == null ? null : new Date(x * 60000));
    const filaNum = (row: import('exceljs').Row) => {
      for (let c = P0; c < P0 + 2 * (nS + 2); c++) row.getCell(c).numFmt = '#,##0.00';
      row.getCell(5).numFmt = 'dd-mmm-yy'; row.getCell(6).numFmt = 'dd-mmm-yy';
    };
    const niv = (ruta: string[]) => nombresNiveles.map((_, j) => ruta[j] ?? '');
    const argb = (hex: string) => `FF${hex.replace('#', '').toUpperCase()}`;
    const tot = ws.addRow(['TOTAL', `${filas.length} activities`, '', '', '', '', '', '', ...total.v.flatMap(x => [null, x]), null, total.vTot, null, raiz.remV, ...niv([])]);
    filaNum(tot); tot.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    for (let c = 1; c <= nCols; c++) tot.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E1B4B' } };
    const lvl = (n: number) => Math.max(0, Math.min(7, n));
    const actividad = (x: Fila4, nivel: number, ruta: string[]) => {
      const r = ws.addRow([x.cod, x.nombre, x.subc, ESTADO[x.estado] ?? x.estado, fechaXl(x.ini), fechaXl(x.fin), x.tf == null ? null : Math.round(x.tf / x.hd), x.unidad,
        ...x.q.flatMap((q, p) => [q || null, x.v[p] || null]), x.qTot || null, x.vTot || null, x.remQ || null, x.remV || null, ...niv(ruta)]);
      filaNum(r);
      r.outlineLevel = lvl(nivel);
      if (x.tf != null && x.tf <= 0) r.getCell(7).font = { color: { argb: 'FFC00000' }, bold: true };
    };
    const rec = (nd: Nodo4) => {
      nd.filas.forEach(x => actividad(x, nd.nivel + 1, nd.ruta));
      for (const h of nd.hijos) {
        const u = qGrupo(h);
        const con = cfg.opc.totales;
        const rg = ws.addRow([`${'  '.repeat(h.nivel)}${h.etq}`, `${h.n} ${h.n === 1 ? 'activity' : 'activities'}`, '', '', '', '', '', u,
          ...h.q.flatMap((q, p) => [con && u ? q : null, con ? h.v[p] : null]), con && u ? h.qTot : null, con ? h.vTot : null, con && u ? h.remQ : null, con ? h.remV : null, ...niv(h.ruta)]);
        filaNum(rg);
        rg.outlineLevel = lvl(h.nivel);
        const [bg, tx] = colorNivel(paleta, h.nivel);
        rg.font = { bold: true, color: { argb: argb(tx) } };
        for (let c = 1; c <= nCols; c++) rg.getCell(c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(bg) } };
        rec(h);
      }
    };
    rec(raiz);
    ws.properties.outlineLevelRow = Math.min(7, arbol.prof);
    ws.columns.forEach((c, k) => { c.width = k === 0 ? 18 : k === 1 ? 52 : k === 2 ? 16 : k < nF ? 11 : k >= nCols - nombresNiveles.length ? 24 : 13; });
    ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: nCols } };
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a');
    a.href = url; a.download = `T3_${cfg.semanas}week_lookahead_${new Date(m.fechaDatos * 60000).toISOString().slice(0, 10)}.xlsx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  // Ctrl/⌘ + «+» / «−»: desplegar / plegar todo (sin dejar pasar el atajo a la tabla de T₃ ni al zoom)
  React.useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') { e.preventDefault(); e.stopPropagation(); setAbiertos(new Set(arbol.claves)); }
      else if (e.key === '-' || e.code === 'NumpadSubtract') { e.preventDefault(); e.stopPropagation(); setAbiertos(new Set()); }
    };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [arbol]);

  const th = 'px-1.5 py-1 font-semibold whitespace-nowrap';
  const tdN = 'px-1.5 text-right tabular-nums whitespace-nowrap';
  const sombra = (k: number) => (k % 2 === 0 ? 'bg-[#F7F8FD]' : '');
  return (<>
    <div className="fixed inset-0 z-[70] bg-black/30 flex items-center justify-center p-4" onClick={onCerrar}>
      <div id="p6-4s" className="bg-white rounded-xl shadow-2xl w-full max-w-[1880px] h-[90vh] flex flex-col overflow-hidden text-[11px] text-[#14212A]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-4 py-2 bg-[#1E1B4B] text-white">
          <CalendarRange className="w-4 h-4" />
          <div className="font-bold text-sm">{cfg.semanas}-Week Look-ahead</div>
          <div className="text-indigo-200 text-[11px]">Data Date {fCorta(m.fechaDatos)} → {fCorta(finVentana - 1)} · current schedule (Remaining Units / Remaining Cost per week)</div>
          <button onClick={onCerrar} className="ml-auto p-1 rounded hover:bg-white/15 cursor-pointer" title="Close"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex flex-wrap items-center gap-3 px-4 py-2 border-b border-[#C9CDEB] bg-[#EEF0FB]">
          <label className="flex items-center gap-1">Weeks
            <select id="p6-4s-semanas" value={cfg.semanas} onChange={e => setCfg(c => ({ ...c, semanas: Number(e.target.value) }))} className="border border-[#C9CDEB] rounded px-1 py-0.5 bg-white">
              {[1, 2, 3, 4, 5, 6, 8, 12].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <button id="p6-4s-grupo" onClick={() => setVerGrupo(true)} title="Group and Sort: grouping levels, band colors, group totals and band order"
            className="px-2 py-0.5 rounded border border-[#C9CDEB] bg-white hover:bg-[#E3E5F6] flex items-center gap-1 cursor-pointer">
            <Layers className="w-3.5 h-3.5 text-[#312E81]" /> Group &amp; Sort <span id="p6-4s-grupo-resumen" className="text-[#5B63B7] max-w-[320px] truncate">· {resumenGrupo}</span>
          </button>
          <label className={`flex items-center gap-1 cursor-pointer px-2 py-0.5 rounded border ${cfg.soloConValor ? 'border-amber-400 bg-amber-100 font-semibold text-amber-800' : 'border-[#C9CDEB] bg-white'}`} title="Show only the activities with planned quantity or sales in the window (without them, also the ones with no values and the milestones)">
            <input id="p6-4s-solo-valor" type="checkbox" checked={cfg.soloConValor} onChange={e => setCfg(c => ({ ...c, soloConValor: e.target.checked }))} /> Only with qty / sales
          </label>
          <div className="flex items-center gap-1">
            <input id="p6-4s-texto" value={borrador} onChange={e => setBorrador(e.target.value)} placeholder="Activity ID or name + Enter"
              onKeyDown={e => { if (e.key === 'Enter') setCfg(c => ({ ...c, texto: borrador })); if (e.key === 'Escape') setBorrador(cfg.texto); }}
              className={`border rounded px-2 py-0.5 w-56 ${borrador !== cfg.texto ? 'border-amber-400 bg-amber-50' : cfg.texto ? 'border-amber-400 bg-amber-100' : 'border-[#C9CDEB] bg-white'}`} />
            {cfg.texto && <button id="p6-4s-texto-quitar" onClick={() => { setBorrador(''); setCfg(c => ({ ...c, texto: '' })); }} className="p-0.5 rounded hover:bg-white cursor-pointer" title="Clear search"><X className="w-3 h-3" /></button>}
          </div>
          <label className="flex items-center gap-1 cursor-pointer" title={filtroTabla ? 'Only the activities that pass the filters of the T₃ table (phase, location, type, Filters, search)' : 'The T₃ table has no filters'}>
            <input id="p6-4s-filtros" type="checkbox" checked={cfg.filtrosTabla} disabled={!filtroTabla} onChange={e => setCfg(c => ({ ...c, filtrosTabla: e.target.checked }))} />
            <span className={filtroTabla ? (cfg.filtrosTabla ? 'font-semibold text-amber-700' : '') : 'text-gray-400'}>Apply T₃ table filters</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer"><input id="p6-4s-hitos" type="checkbox" checked={cfg.hitos} onChange={e => setCfg(c => ({ ...c, hitos: e.target.checked }))} /> Milestones</label>
          <label className="flex items-center gap-1 cursor-pointer" title="Items of the «D» WBS (pending confirmation by the Engineer) have provisional dates"><input id="p6-4s-sin-d" type="checkbox" checked={cfg.sinD} onChange={e => setCfg(c => ({ ...c, sinD: e.target.checked }))} /> Without «D» items</label>
          <div className="ml-auto flex items-center gap-2">
            <button id="p6-4s-abrir" onClick={() => setAbiertos(todosAbiertos ? new Set() : new Set(arbol.claves))} className="px-2 py-0.5 rounded border border-[#C9CDEB] bg-white hover:bg-[#E3E5F6] cursor-pointer">{todosAbiertos ? 'Collapse all' : 'Expand all'}</button>
            <button id="p6-4s-exportar" onClick={exportar} disabled={!filas.length} className="px-2 py-0.5 rounded bg-[#312E81] text-white hover:bg-[#1E1B4B] disabled:opacity-40 flex items-center gap-1 cursor-pointer"><FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel</button>
          </div>
        </div>
        <div id="p6-4s-resumen" className="flex flex-wrap gap-2 px-4 py-2 border-b border-[#C9CDEB]">
          <div className="px-3 py-1 rounded-lg bg-[#1E1B4B] text-white"><div className="text-[10px] text-indigo-200">Activities</div><div className="font-bold text-sm">{filas.length.toLocaleString('en-US')}</div></div>
          {total.v.map((x, k) => { const e = etqSemana(k); return (
            <div key={k} data-4s-semana={k + 1} className="px-3 py-1 rounded-lg bg-[#EEF0FB] border border-[#C9CDEB]"><div className="text-[10px] text-[#5B63B7]">{e.w} · {e.rango}</div><div className="font-bold text-sm text-[#312E81] tabular-nums">{num(x) || '0.00'}</div></div>
          ); })}
          <div className="px-3 py-1 rounded-lg bg-[#312E81] text-white"><div className="text-[10px] text-indigo-200">{cfg.semanas}-week sales</div><div id="p6-4s-total" className="font-bold text-sm tabular-nums">{num(total.vTot) || '0.00'}</div></div>
        </div>
        <div id="p6-4s-tabla" className="flex-1 overflow-auto">
          {!filas.length ? (
            <div className="p-6 text-center text-gray-500">No activities with remaining work between the Data Date and {fCorta(finVentana - 1)}.</div>
          ) : (
            <table className="min-w-full border-collapse">
              <thead className="sticky top-0 z-[2] bg-[#312E81] text-white">
                <tr>
                  <th className={`${th} text-left sticky left-0 bg-[#312E81]`} rowSpan={2}>Activity ID</th>
                  <th className={`${th} text-left`} rowSpan={2}>Activity Name</th>
                  <th className={th} rowSpan={2}>SubC</th>
                  <th className={th} rowSpan={2}>Status</th>
                  <th className={th} rowSpan={2}>Start</th>
                  <th className={th} rowSpan={2}>Finish</th>
                  <th className={th} rowSpan={2}>TF</th>
                  <th className={th} rowSpan={2}>Unit</th>
                  {Array.from({ length: nS }, (_, k) => { const e = etqSemana(k); return <th key={k} colSpan={2} className={`${th} border-l border-white/30`}>{e.w}<div className="font-normal text-[10px] text-indigo-200">{e.rango}</div></th>; })}
                  <th colSpan={2} className={`${th} border-l border-white/30 bg-[#1E1B4B]`}>{cfg.semanas}-week total</th>
                  <th colSpan={2} className={`${th} border-l border-white/30`}>Remaining<div className="font-normal text-[10px] text-indigo-200">whole activity</div></th>
                </tr>
                <tr className="text-[10px]">
                  {Array.from({ length: nS + 2 }, (_, k) => (
                    <React.Fragment key={k}><th className={`${th} border-l border-white/30 ${k === nS ? 'bg-[#1E1B4B]' : ''}`}>Qty</th><th className={`${th} ${k === nS ? 'bg-[#1E1B4B]' : ''}`}>Sales</th></React.Fragment>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr data-4s-total className="bg-[#1E1B4B] text-white font-bold">
                  <td className="px-1.5 sticky left-0 bg-[#1E1B4B]">TOTAL</td><td className="px-1.5">{filas.length} activities</td><td colSpan={6} />
                  {total.v.map((x, k) => <React.Fragment key={k}><td className="border-l border-white/20" /><td className={tdN}>{num(x)}</td></React.Fragment>)}
                  <td className="border-l border-white/20" /><td className={tdN}>{num(total.vTot)}</td>
                  <td className="border-l border-white/20" /><td className={tdN}>{num(raiz.remV)}</td>
                </tr>
                {vista.map(f => {
                  if (f.tipo === 'a') {
                    const x = f.x;
                    return (
                      <tr key={`a${x.i}`} data-4s-act={x.cod} className={`border-b border-gray-100 hover:bg-amber-50 ${sombra(f.r)}`}>
                        <td className="px-1.5 sticky left-0 bg-inherit font-mono text-[10px] whitespace-nowrap">
                          <button onClick={() => onIr(x.i)} className="text-[#312E81] hover:underline cursor-pointer" title="Go to the activity">{x.cod}</button>
                        </td>
                        <td className="px-1.5 max-w-[340px] truncate" title={x.nombre}>{x.nombre}</td>
                        <td className="px-1.5 whitespace-nowrap">{x.subc}</td>
                        <td className="px-1.5 whitespace-nowrap">{ESTADO[x.estado] ?? x.estado}</td>
                        <td className={tdN}>{fCorta(x.ini)}{x.iniA ? ' A' : ''}</td>
                        <td className={tdN}>{fCorta(x.fin)}</td>
                        <td className={`${tdN} ${x.tf != null && x.tf <= 0 ? 'text-red-600 font-semibold' : ''}`}>{dias(x.tf, x.hd)}</td>
                        <td className="px-1.5 text-center">{x.unidad}</td>
                        {x.v.map((v, k) => <React.Fragment key={k}><td className={`${tdN} border-l border-gray-200`}>{num(x.q[k])}</td><td className={tdN}>{num(v)}</td></React.Fragment>)}
                        <td className={`${tdN} border-l border-gray-200 font-semibold`}>{num(x.qTot)}</td><td className={`${tdN} font-semibold`}>{num(x.vTot)}</td>
                        <td className={`${tdN} border-l border-gray-200 text-gray-500`}>{num(x.remQ)}</td><td className={`${tdN} text-gray-500`}>{num(x.remV)}</td>
                      </tr>
                    );
                  }
                  const gr = f.nd;
                  const abierto = abiertos.has(gr.clave);
                  const u = qGrupo(gr);
                  const con = cfg.opc.totales;
                  const [bg, tx] = colorNivel(paleta, gr.nivel);
                  const borde = { borderColor: 'rgba(30,27,75,0.15)' };
                  return (
                    <tr key={gr.clave} data-4s-grupo={gr.etq} data-4s-nivel={gr.nivel} className="font-semibold cursor-pointer hover:brightness-95 border-b" style={{ background: bg, color: tx, ...borde }} onClick={() => alternar(gr.clave)}>
                      <td className="px-1.5 sticky left-0 whitespace-nowrap" colSpan={2} style={{ background: bg, paddingLeft: 6 + 10 * gr.nivel }}>
                        <span className="inline-flex items-center gap-1">{abierto ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}{gr.etq} <span className="font-normal opacity-75">({gr.n})</span></span>
                      </td>
                      <td colSpan={5} /><td className="px-1.5 text-center">{u}</td>
                      {gr.v.map((x, k) => <React.Fragment key={k}><td className={`${tdN} border-l`} style={borde}>{con && u ? num(gr.q[k]) : ''}</td><td className={tdN}>{con ? num(x) : ''}</td></React.Fragment>)}
                      <td className={`${tdN} border-l`} style={borde}>{con && u ? num(gr.qTot) : ''}</td><td className={tdN}>{con ? num(gr.vTot) : ''}</td>
                      <td className={`${tdN} border-l`} style={borde}>{con && u ? num(gr.remQ) : ''}</td><td className={tdN}>{con ? num(gr.remV) : ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <div className="px-4 py-1 border-t border-[#C9CDEB] text-[10px] text-[#5B63B7]">
          Activities not completed whose remaining work (remaining start → early finish) falls in the window; Qty = Remaining Units and Sales = Remaining Cost of their resource assignments, spread over the working time of each activity calendar (as Activity Usage › Remaining). Load units with «Units &amp; attributes ← Master» and run F9 first. Ctrl/⌘ + «+» / «−» expands / collapses.
        </div>
      </div>
    </div>
    {verGrupo && (
      <DialogoGrupo4s modo={cfg.modo} niveles={cfg.niveles} opc={cfg.opc} paletas={cfg.paletas} nombreVista={nombreVista} hayMaster={master.size > 0}
        onAplicar={(modo, niveles, opc, paletas) => {
          const cambia = modo !== cfg.modo || niveles.join() !== cfg.niveles.join();
          setCfg(c => ({ ...c, modo, niveles, opc, paletas }));
          if (cambia) setAbiertos(new Set());
        }}
        onCerrar={() => setVerGrupo(false)} />
    )}
  </>);
};

/** Sección con título (como la ventana Group & Sort de T₃). */
const Seccion: React.FC<{ titulo: string; children: React.ReactNode }> = ({ titulo, children }) => (
  <div className="border border-[#C3C3C3] bg-white">
    <div className="px-2 py-1 font-bold bg-[#E8E8E8] border-b border-[#C3C3C3]">{titulo}</div>
    <div className="p-2">{children}</div>
  </div>
);

/**
 * «Group and Sort» del 4-Week Look-ahead (decisión del 15-dic-2026): las mismas funciones que el de la tabla de T₃ —
 * agrupar por la WBS o por campos en varios niveles (elegir, mover, quitar, añadir), colores [fondo, texto] por nivel,
 * totales de grupo, orden de las bandas y código / nombre en la WBS—, con sus propios ajustes (`p6.cuatroSemanas`).
 */
const DialogoGrupo4s: React.FC<{
  modo: Modo4; niveles: CampoAgrupacion[]; opc: Opc4; paletas: Record<Modo4, Paleta>; nombreVista: (k: ClaveVista) => string; hayMaster: boolean;
  onAplicar: (modo: Modo4, niveles: CampoAgrupacion[], opc: Opc4, paletas: Record<Modo4, Paleta>) => void; onCerrar: () => void;
}> = ({ modo, niveles, opc, paletas, nombreVista, hayMaster, onAplicar, onCerrar }) => {
  const [md, setMd] = React.useState<Modo4>(modo);
  const [nv, setNv] = React.useState<CampoAgrupacion[]>(niveles);
  const [op, setOp] = React.useState<Opc4>(opc);
  const [pals, setPals] = React.useState<Record<Modo4, Paleta>>(paletas);
  const campos = md === 'campos';
  const pal = pals[md] ?? PALETA_DEF();
  const ponerColor = (i: number, c: 0 | 1, v: string) => setPals(x => {
    const q = [...(x[md] ?? PALETA_DEF())];
    while (q.length <= i) q.push(colorNivel(q, q.length));
    q[i] = c === 0 ? [v, q[i][1]] : [q[i][0], v];
    return { ...x, [md]: q };
  });
  React.useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onCerrar(); } };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [onCerrar]);
  const filas: { etq: string; k?: CampoAgrupacion; j: number }[] = campos
    ? nv.map((k, j) => ({ etq: k === 'ubicacion' ? 'Location (02.Ubicacion)' : etiquetaCampo(k), k, j }))
    : Array.from({ length: MAX_NIVELES + 1 }, (_, j) => ({ etq: `WBS level ${j + 1}`, j }));
  const botonP6 = 'w-full px-3 py-1.5 border border-[#B5B5B5] bg-[#F5F5F5] hover:bg-white rounded-sm flex items-center gap-2 cursor-pointer';
  const casilla = (k: 'totales' | 'codigo' | 'nombre', etq: string, sangria = false) => (
    <label className={`flex items-center gap-2 cursor-pointer ${sangria ? 'pl-6' : ''}`}>
      <input id={`p6-4s-grupo-${k}`} type="checkbox" checked={op[k]} onChange={e => setOp({ ...op, [k]: e.target.checked })} /> {etq}
    </label>
  );
  return (
    <div className="fixed inset-0 z-[90] bg-black/30 flex items-center justify-center p-4" onClick={e => { e.stopPropagation(); onCerrar(); }}>
      <div id="p6-4s-grupo-dialogo" className="w-[820px] max-w-full max-h-[90vh] overflow-auto bg-[#F0F0F0] border border-[#9A9A9A] shadow-2xl text-[11.5px] text-[#1A1A1A]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-3 py-1.5 bg-white border-b border-[#C3C3C3]">
          <b>Group and Sort · 4-Week Look-ahead · {campos ? nombreVista('ejecucion') : nombreVista('wbs')}</b>
          <button onClick={onCerrar} className="p-1 hover:bg-[#F0F0F0] rounded cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex gap-3 p-3">
          <div className="flex-1 flex flex-col gap-3 min-w-0">
            <Seccion titulo="Display Options">
              {casilla('totales', 'Show Group Totals (quantity and sales per week, window total and remaining on each band)')}
            </Seccion>
            <Seccion titulo="Group By">
              <div className="flex items-center gap-3 mb-2">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input id="p6-4s-grupo-wbs" type="radio" checked={!campos} onChange={() => setMd('wbs')} /> {nombreVista('wbs')} (WBS hierarchy)
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer" title={hayMaster ? 'Group by activity fields (01.Grupos, 05.Tipo, 07.SCAP, 11.SubC…)' : 'Fields of the XER (load the Master for the rest)'}>
                  <input id="p6-4s-grupo-campos" type="radio" checked={campos} onChange={() => setMd('campos')} /> {nombreVista('ejecucion')} (by fields)
                </label>
              </div>
              <table className="w-full border-collapse">
                <thead><tr className="text-left text-[10.5px] text-[#3A3A3A] bg-[#F5F5F5]">
                  <th className="px-2 py-1 border border-[#D5D5D5]">Group By</th>
                  <th className="px-2 border border-[#D5D5D5] w-[220px]">Font &amp; Color</th>
                  {campos && <th className="px-2 border border-[#D5D5D5] w-[90px]"></th>}
                </tr></thead>
                <tbody>
                  <tr><td className="px-2 py-1 border border-[#D5D5D5] text-[#5A5A5A]">Total (all activities)</td>
                    <td className="px-2 py-1 border border-[#D5D5D5]"><span className="block px-2 py-0.5 font-bold bg-[#1E1B4B] text-white">TOTAL</span></td>{campos && <td className="border border-[#D5D5D5]" />}</tr>
                  {filas.map(f => {
                    const [bg, tx] = colorNivel(pal, f.j);
                    return (
                      <tr key={f.j} data-4s-grupo-nivel={f.j}>
                        <td className="px-2 py-1 border border-[#D5D5D5]">
                          {f.k != null ? (
                            <select id={`p6-4s-grupo-nivel-${f.j}`} value={f.k} onChange={e => { const k = e.target.value as CampoAgrupacion; setNv(v => v.map((x, y) => (y === f.j ? k : x))); }} className="border border-[#B5B5B5] px-1 py-0.5 bg-white">
                              {CAMPOS_AGRUPACION.filter(c => c.k === f.k || !nv.includes(c.k)).map(c => <option key={c.k} value={c.k}>{c.etq}</option>)}
                            </select>
                          ) : <span className="text-[#5A5A5A]">{f.etq}</span>}
                        </td>
                        <td className="px-2 py-1 border border-[#D5D5D5]">
                          <div className="flex items-center gap-1.5">
                            <span className="flex-1 px-2 py-0.5 font-bold truncate" style={{ background: bg, color: tx, paddingLeft: 8 + 10 * f.j }}>{f.etq}</span>
                            <label title="Background color" className="cursor-pointer"><input type="color" value={bg} onChange={e => ponerColor(f.j, 0, e.target.value)} className="w-6 h-5 p-0 border-0 cursor-pointer" /></label>
                            <label title="Text color" className="cursor-pointer flex items-center"><span className="text-[10px] font-bold mr-0.5">A</span><input type="color" value={tx} onChange={e => ponerColor(f.j, 1, e.target.value)} className="w-6 h-5 p-0 border-0 cursor-pointer" /></label>
                          </div>
                        </td>
                        {campos && (
                          <td className="px-1 border border-[#D5D5D5] text-center whitespace-nowrap">
                            <button disabled={f.j === 0} title="Move up" onClick={() => setNv(v => { const c = [...v]; [c[f.j - 1], c[f.j]] = [c[f.j], c[f.j - 1]]; return c; })} className="px-1 disabled:opacity-30 cursor-pointer"><ArrowUp className="w-3.5 h-3.5 inline" /></button>
                            <button disabled={f.j === nv.length - 1} title="Move down" onClick={() => setNv(v => { const c = [...v]; [c[f.j], c[f.j + 1]] = [c[f.j + 1], c[f.j]]; return c; })} className="px-1 disabled:opacity-30 cursor-pointer"><ArrowDown className="w-3.5 h-3.5 inline" /></button>
                            <button data-4s-grupo-quitar={f.j} title="Remove level" onClick={() => setNv(v => v.filter((_, y) => y !== f.j))} className="px-1 text-red-600 cursor-pointer"><X className="w-3.5 h-3.5 inline" /></button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                  {campos && !nv.length && <tr><td colSpan={3} className="px-2 py-1 border border-[#D5D5D5] text-[#5A5A5A] italic">No grouping: the activities go directly under TOTAL</td></tr>}
                </tbody>
              </table>
              {campos && nv.length < MAX_NIVELES && (
                <select id="p6-4s-grupo-nivel-mas" value="" onChange={e => { const k = e.target.value as CampoAgrupacion; if (k) setNv(v => [...v, k]); }} className="mt-2 border border-[#B5B5B5] px-1 py-0.5 bg-white cursor-pointer">
                  <option value="">+ Add grouping level</option>
                  {CAMPOS_AGRUPACION.filter(c => !nv.includes(c.k)).map(c => <option key={c.k} value={c.k}>{c.etq}</option>)}
                </select>
              )}
              {!campos && (
                <select id="p6-4s-grupo-por-campo" value="" title="Regroup the activities by a field instead of the WBS"
                  onChange={e => { const k = e.target.value as CampoAgrupacion; if (k) { setMd('campos'); setNv([k]); } }} className="mt-2 border border-[#B5B5B5] px-1 py-0.5 bg-white cursor-pointer">
                  <option value="">+ Group by field instead of WBS…</option>
                  {CAMPOS_AGRUPACION.map(c => <option key={c.k} value={c.k}>{c.etq}</option>)}
                </select>
              )}
            </Seccion>
            <Seccion titulo="Group By Options">
              <div className="flex flex-col gap-1.5">
                <label className="flex items-center gap-2">Sort bands by
                  <select id="p6-4s-grupo-orden" value={op.orden === 'wbs' && campos ? 'venta' : op.orden} onChange={e => setOp({ ...op, orden: e.target.value as Opc4['orden'] })} className="border border-[#B5B5B5] px-1 py-0.5 bg-white">
                    <option value="venta">Sales in the window (high → low)</option>
                    <option value="alfa">Alphabetical / code</option>
                    {!campos && <option value="wbs">WBS order</option>}
                  </select>
                </label>
                {!campos && <>
                  <div className="text-[#5A5A5A] mt-1">Show:</div>
                  {casilla('codigo', 'ID / Code', true)}
                  {casilla('nombre', 'Name / Description', true)}
                </>}
                <div className="text-[10.5px] text-[#5A6A74] mt-1">The bands only include activities with remaining work in the window (no empty bands). Location keeps the order PTAR Merinos, EBAR Progreso, Guayacanes.</div>
              </div>
            </Seccion>
          </div>
          <div className="w-[120px] shrink-0 flex flex-col gap-1.5">
            <button id="p6-4s-grupo-ok" className={botonP6} onClick={() => { onAplicar(md, nv, op, pals); onCerrar(); }}><span className="text-emerald-600 font-bold">✓</span> OK</button>
            <button id="p6-4s-grupo-cancelar" className={botonP6} onClick={onCerrar}><span className="text-red-600 font-bold">⊘</span> Cancel</button>
            <div className="h-2" />
            <button id="p6-4s-grupo-aplicar" className={botonP6} onClick={() => onAplicar(md, nv, op, pals)}><span className="text-[#312E81] font-bold">↻</span> Apply</button>
            <button id="p6-4s-grupo-def" className={botonP6} onClick={() => { setOp(OPC_DEF); setPals(x => ({ ...x, [md]: PALETA_DEF() })); if (campos) setNv(POR_DEF.niveles); }}><span className="text-emerald-700 font-bold">▶</span> Default</button>
          </div>
        </div>
      </div>
    </div>
  );
};
