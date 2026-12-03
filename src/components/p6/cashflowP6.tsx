/**
 * Vista «Cashflow» de T₃ (antes «Resources»): análisis de la venta y el cashflow (`utils/p6/cashflow.ts`).
 * Por períodos (Weeks / Months / Quarters / Years), agrupado como elija el usuario (WBS, disciplina —05.Tipo—,
 * grupo —01.Grupos—, ubicación o subcontratista), con Budgeted / Actual / Remaining y su acumulado.
 * Regla de cobro del equipamiento (opcional): la compra (.D) se certifica con el flete (.E) → el 80 % en el flete.
 * Arriba: curva del período y acumulada y el cruce con lo planillado de equipamiento (pestaña Certificación).
 */
import React from 'react';
import { ChevronDown, ChevronRight, Download } from 'lucide-react';
import type { ModeloP6 } from '../../utils/p6/modelo';
import { celda } from '../../utils/p6/xer';
import { periodosDeEscala, totalesCosto, type LineaBaseFilas } from '../../utils/p6/uso';
import { calcularFlujo, esGrupoEquipo, familiasEquipo, PCT_INICIO_INSTALACION } from '../../utils/p6/cashflow';
import { etiquetaUbicacion, type CampoAgrupacion } from '../../utils/p6/vistaEjecucion';
import type { PlanillaItem } from '../../types';
import { apiFetch } from '../../utils/api';
import { cruzarCertificacion, sinCruceCertificacion, type PartidaMaster } from '../../utils/p6/certificacion';

/** Regla de ajuste del Remaining (compartida en la nube, la edita el admin). */
interface ReglaRestante { activa: boolean; subc: string; texto: string; pct: number }
const DOC_REGLAS = '/api/docs/p6_cashflow_ajustes';
const REGLAS_DEF: ReglaRestante[] = [
  { activa: true, subc: 'Juana', texto: 'adoqu', pct: 60 },
  { activa: true, subc: 'Juana', texto: 'canaleta', pct: 60 },
  { activa: true, subc: 'EECOL', texto: 'cablead', pct: 75 },
];
const PI = Math.round(PCT_INICIO_INSTALACION * 100), PF = 100 - PI;
/** Grupo de la partida D (WBS «D», pendientes de confirmar por el Ingeniero): aislado y siempre al final. */
const CLAVE_D = '__partidaD__';
const ETQ_D = 'Partida D – Pendientes de confirmar por el Ingeniero';
const normTxt = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

type Agrupar = 'wbs' | 'tipo' | 'grupo' | 'ubicacion' | 'subcontratista';
type Escala = 'weeks' | 'months' | 'quarters' | 'years';
type Ambito = 'todo' | 'equipo' | 'construccion';
type Serie = 'b' | 'a' | 'r' | 'f';

interface Ajustes {
  agrupar: Agrupar;
  nivelesWbs: number;
  escala: Escala;
  series: Serie[];
  acumulado: boolean;
  regla: boolean;
  ambito: Ambito;
  /** Nivel adicional por SubC (11.SubC) bajo los grupos de equipamiento. */
  subcEquipo: boolean;
  /** Corte de cobro de los fletes: después de este día del mes, al mes siguiente (0 = sin corte). */
  corteFlete: number;
  /** Remaining de equipos según la Certificación (Planillas). */
  remCert: boolean;
  /** Equipos terminados y certificados: sin Remaining (error de cuantificación). */
  /** Rubros de equipo terminados en T₃ y con certificación: sin Remaining (lo no certificado es error de cuantificación). */
  sinRemTerminados: boolean;
  /** Ver solo: todo, las familias cruzadas con la Certificación, las de equipo sin certificación o las terminadas y
   * certificadas (con su Remaining). */
  verCert: 'todo' | 'cert' | 'sinCert' | 'terminados';
}
const AJUSTES_DEF: Ajustes = { agrupar: 'tipo', nivelesWbs: 3, escala: 'months', series: ['b', 'a', 'r'], acumulado: false, regla: true, ambito: 'todo', subcEquipo: true, corteFlete: 22, remCert: true, sinRemTerminados: true, verCert: 'todo' };
const LS = 'p6.cashflow';
const leer = (): Ajustes => {
  try {
    const g = JSON.parse(localStorage.getItem(LS) || '{}');
    // Ajuste anterior (desplegable Remove remaining / Review only these / Off)
    if (g.terminadosCert === 'no') g.sinRemTerminados ??= false;
    if (g.terminadosCert === 'revisar') g.verCert ??= 'terminados';
    delete g.terminadosCert;
    return { ...AJUSTES_DEF, ...g };
  } catch { return AJUSTES_DEF; }
};

const AGRUPAR: [Agrupar, string][] = [['wbs', 'WBS'], ['tipo', 'Discipline (05.Tipo)'], ['grupo', 'Group (01.Grupos)'], ['ubicacion', 'Location'], ['subcontratista', 'SubC']];
const ESCALAS: [Escala, string, number][] = [['weeks', 'Weeks', 8], ['months', 'Months', 3], ['quarters', 'Quarters', 1], ['years', 'Years', 0.5]];
const SERIES: [Serie, string, string, string][] = [
  ['b', 'Budgeted', 'Planned billing (baseline dates)', '#1F4E79'],
  ['a', 'Actual', 'Billed to date (actual cost, equipment purchase only once its freight has started)', '#2B7F52'],
  ['r', 'Remaining', 'Forecast billing (remaining cost on the remaining dates)', '#C2410C'],
  ['f', 'Act + Rem', 'Actual + Remaining (forecast at completion)', '#CD0000'],
];
const AMBITOS: [Ambito, string][] = [['todo', 'All'], ['equipo', 'Equipment'], ['construccion', 'Construction']];
const CW = 104, ANCHO_NOMBRE = 300, ANCHO_SERIE = 66, ANCHO_TOT = 118, ANCHO_PEND = 108;
const ANCHO_IZQ = ANCHO_NOMBRE + ANCHO_SERIE + ANCHO_TOT + ANCHO_PEND;
const FILA = 20;

const r2 = (x: number) => Math.round(x * 100) / 100;
const fmt = (v: number, dec = 2) => v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });

interface Nodo {
  key: string;
  label: string;
  nivel: number;
  hijos: Map<string, Nodo>;
  acts: number[];
  per: Record<'b' | 'a' | 'r', Float64Array>;
  tot: { b: number; a: number; r: number; p: number };
}

/** Status de T₃ para el filtro del Cashflow (varios a la vez). */
const ESTADOS_CF: [string, string][] = [['TK_NotStart', 'Not Started'], ['TK_Active', 'In Progress'], ['TK_Complete', 'Completed']];

export const VistaCashflow: React.FC<{
  m: ModeloP6;
  version: number;
  lineaBase: LineaBaseFilas;
  nombreLB: string;
  campo: (i: number, k: CampoAgrupacion) => string;
  /** Filtros globales de la barra superior (fase y ubicación). */
  incluir: (i: number) => boolean;
  hayFiltroGlobal: boolean;
  hojasPlanilla?: PlanillaItem[];
  /** El admin puede editar las reglas de ajuste del Remaining. */
  editable?: boolean;
  /** Partidas del Master (para explicar lo que no cruza con la Certificación). */
  master?: PartidaMaster[];
}> = ({ m, version, lineaBase, nombreLB, campo, incluir, hayFiltroGlobal, hojasPlanilla, editable, master }) => {
  const [aj, setAj] = React.useState<Ajustes>(leer);
  React.useEffect(() => { try { localStorage.setItem(LS, JSON.stringify(aj)); } catch { /* sin almacenamiento */ } }, [aj]);
  const set = <K extends keyof Ajustes>(k: K, v: Ajustes[K]) => setAj(a => ({ ...a, [k]: v }));
  const [abiertos, setAbiertos] = React.useState<Set<string>>(new Set());
  const grupo = React.useCallback((i: number) => campo(i, 'grupo'), [campo]);

  // Reglas de ajuste del Remaining: cada período al % y el saldo al último período con Remaining
  const [reglas, setReglas] = React.useState<ReglaRestante[]>(REGLAS_DEF);
  const [verReglas, setVerReglas] = React.useState(false);
  const [estadoReglas, setEstadoReglas] = React.useState('');
  React.useEffect(() => {
    let vivo = true;
    apiFetch(DOC_REGLAS, { cache: 'no-store' }, [404]).then(async r => {
      if (vivo && r.status !== 404) { const v = await r.json(); if (Array.isArray(v)) setReglas(v); }
    }).catch(() => { /* sin red: reglas por defecto */ });
    return () => { vivo = false; };
  }, []);
  const guardarReglas = async (rs: ReglaRestante[]) => {
    setReglas(rs);
    if (!editable) return;
    setEstadoReglas('Saving…');
    try {
      await apiFetch(DOC_REGLAS, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rs) });
      setEstadoReglas('Saved for everyone');
    } catch (e) { setEstadoReglas(`Not saved: ${(e as Error)?.message || e}`); }
  };
  const reglaDe = React.useCallback((i: number): ReglaRestante | null => {
    const sc = normTxt(campo(i, 'subcontratista'));
    if (!sc) return null;
    for (const r of reglas) {
      if (!r.activa || !r.subc.trim() || normTxt(r.subc) !== sc) continue;
      const q = normTxt(r.texto);
      if (q && !normTxt(`${celda(m.task, m.task.filas[i], 'task_name')} ${campo(i, 'scap')}`).includes(q)) continue;
      return r;
    }
    return null;
  }, [reglas, campo, m]);
  const [borrador, setBorrador] = React.useState<ReglaRestante[]>(REGLAS_DEF);
  React.useEffect(() => { if (verReglas) setBorrador(reglas.map(r => ({ ...r }))); }, [verReglas, reglas]);
  const statsReglas = React.useMemo(() => {
    if (!verReglas) return [];
    const tot = new Map<string, number>();
    const tr = m.xer.tablas.get('TASKRSRC');
    for (const f of tr?.filas || []) { const id = celda(tr!, f, 'task_id'); tot.set(id, (tot.get(id) || 0) + (Number(celda(tr!, f, 'remain_cost')) || 0)); }
    return borrador.map(r => {
      let n = 0, rem = 0;
      const sc = normTxt(r.subc), q = normTxt(r.texto);
      if (!sc) return { n, rem };
      m.task.filas.forEach((f, i) => {
        if (normTxt(campo(i, 'subcontratista')) !== sc) return;
        if (q && !normTxt(`${celda(m.task, f, 'task_name')} ${campo(i, 'scap')}`).includes(q)) return;
        const x = tot.get(celda(m.task, f, 'task_id')) || 0;
        if (x > 0.005) { n++; rem += x; }
      });
      return { n, rem };
    });
  }, [verReglas, borrador, m, campo]);
  const subcs = React.useMemo(() => {
    if (!verReglas) return [] as string[];
    const s = new Set<string>();
    m.task.filas.forEach((_, i) => { const v = campo(i, 'subcontratista'); if (v) s.add(v); });
    return [...s].sort((a, b) => a.localeCompare(b, 'es'));
  }, [verReglas, m, campo]);
  // Cruce con la Certificación (Planillas): % certificado por familia de equipo
  const certFam = React.useMemo(() => {
    if (!hojasPlanilla?.length) return null;
    return cruzarCertificacion(m, hojasPlanilla, familiasEquipo(m, grupo));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, version, hojasPlanilla, grupo]);
  const certPorAct = React.useMemo(() => {
    const r = new Map<number, number>();
    for (const c of certFam?.values() || []) { r.set(c.iE, c.p); if (c.iF != null) r.set(c.iF, c.p); r.set(c.iD, c.p); }
    return r;
  }, [certFam]);
  const factorRestante = React.useCallback((i: number) => { const r = reglaDe(i); return r ? Math.min(100, Math.max(0, r.pct)) / 100 : null; }, [reglaDe]);

  // Períodos: del primer al último valor de cualquier actividad
  const lim = React.useMemo(() => {
    const t = m.task;
    let lo = Infinity, hi = -Infinity;
    const g = (f: string[], c: string) => { const s = celda(t, f, c); if (!s) return null; const d = Date.parse(s.replace(' ', 'T') + 'Z'); return isNaN(d) ? null : d / 60000; };
    for (const f of t.filas) {
      for (const c of ['act_start_date', 'target_start_date', 'early_start_date']) { const v = g(f, c); if (v != null && v < lo) lo = v; }
      for (const c of ['act_end_date', 'target_end_date', 'early_end_date']) { const v = g(f, c); if (v != null && v > hi) hi = v; }
    }
    for (const p of lineaBase || []) { if (p?.[0] != null && p[0] < lo) lo = p[0]; if (p?.[1] != null && p[1] > hi) hi = p[1]; }
    if (!isFinite(lo) || !isFinite(hi)) return { t: [] as number[], etq: [] as string[] };
    const px = ESCALAS.find(e => e[0] === aj.escala)![2];
    const ps = periodosDeEscala(lo, hi, px);
    return { t: ps.map(p => p.t), etq: ps.slice(0, -1).map(p => p.etq) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, version, aj.escala, lineaBase]);
  const nP = Math.max(0, lim.t.length - 1);

  const flujo = React.useMemo(() => (nP ? calcularFlujo(m, lim.t, lineaBase, grupo, aj.regla, aj.corteFlete || null, factorRestante, aj.remCert && certFam ? certFam : undefined, aj.sinRemTerminados && aj.verCert !== 'terminados') : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, version, lim, lineaBase, grupo, aj.regla, aj.corteFlete, factorRestante, aj.remCert, certFam, aj.sinRemTerminados, aj.verCert]);
  // Familias de equipo (.D → .E, con su .F) que no cruzan con la Certificación
  const sinCertFam = React.useMemo(() => {
    if (!certFam || !flujo) return [] as { iD: number; iE: number; iF: number | null }[];
    const porCod = new Map<string, number>();
    m.task.filas.forEach((f, i) => porCod.set(celda(m.task, f, 'task_code'), i));
    return [...flujo.familias].filter(([iD]) => !certFam.has(iD)).map(([iD, iE]) => ({
      iD, iE, iF: porCod.get(celda(m.task, m.task.filas[iD], 'task_code').replace(/\.D$/, '.F')) ?? null,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [certFam, flujo, m, version]);
  // «Ver solo»: las actividades (.D, .E y .F) de las familias cruzadas con la Certificación, o solo de las terminadas
  // y certificadas con faltante (en ese caso con su Remaining, para revisarlas y actualizar el contrato)
  const revTerminados = React.useMemo(() => {
    if (aj.verCert === 'todo' || !aj.remCert || !certFam || !flujo) return null;
    const r = new Set<number>();
    if (aj.verCert === 'sinCert') {
      for (const f of sinCertFam) { r.add(f.iD); r.add(f.iE); if (f.iF != null) r.add(f.iF); }
      return r;
    }
    const ids = aj.verCert === 'terminados' ? [...flujo.anuladas.keys()] : [...certFam.keys()];
    for (const iD of ids) { const c = certFam.get(iD); if (!c) continue; r.add(iD); r.add(c.iE); if (c.iF != null) r.add(c.iF); }
    return r;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aj.verCert, aj.remCert, certFam, flujo]);
  const [verMenuCert, setVerMenuCert] = React.useState(false);
  const menuCertRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!verMenuCert) return;
    const fuera = (e: MouseEvent) => { if (menuCertRef.current && !menuCertRef.current.contains(e.target as Node)) setVerMenuCert(false); };
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, [verMenuCert]);
  const nAnul = flujo?.anuladas.size || 0;
  const totAnul = flujo ? [...flujo.anuladas.values()].reduce((a, b) => a + b, 0) : 0;

  // Rutas WBS (código + nombre) de cada actividad
  const rutaWbs = React.useMemo(() => {
    const w = m.xer.tablas.get('PROJWBS');
    const nodos = new Map<string, { padre: string; cod: string; nombre: string }>();
    for (const f of w?.filas || []) nodos.set(celda(w!, f, 'wbs_id'), { padre: celda(w!, f, 'parent_wbs_id'), cod: celda(w!, f, 'wbs_short_name'), nombre: celda(w!, f, 'wbs_name') });
    const cache = new Map<string, { k: string; l: string }[]>();
    const ruta = (id: string): { k: string; l: string }[] => {
      if (cache.has(id)) return cache.get(id)!;
      const n = nodos.get(id);
      if (!n) return [];
      const p = nodos.has(n.padre) ? ruta(n.padre) : [];
      const r = [...p, { k: id, l: `${n.cod} ${n.nombre}` }];
      cache.set(id, r);
      return r;
    };
    return (i: number) => ruta(celda(m.task, m.task.filas[i], 'wbs_id')).slice(1); // sin la raíz del proyecto
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, version]);
  // Partida D: WBS de primer nivel «D» (pendientes de confirmar por el Ingeniero)
  const esPartidaD = React.useMemo(() => {
    const w = m.xer.tablas.get('PROJWBS');
    const nodos = new Map<string, { padre: string; cod: string }>();
    for (const f of w?.filas || []) nodos.set(celda(w!, f, 'wbs_id'), { padre: celda(w!, f, 'parent_wbs_id'), cod: celda(w!, f, 'wbs_short_name') });
    const cache = new Map<string, boolean>();
    const enD = (id: string): boolean => {
      if (cache.has(id)) return cache.get(id)!;
      const r: string[] = [];
      for (let x = nodos.get(id); x; x = nodos.get(x.padre)) r.unshift(x.cod);
      const v = r[1] === 'D';
      cache.set(id, v);
      return v;
    };
    return (i: number) => enD(celda(m.task, m.task.filas[i], 'wbs_id'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, version]);

  // Flete (.E) → su compra (.D), para tomar el SubC de la compra si el flete no lo tiene (como en Arrivals)
  const compraDe = React.useMemo(() => {
    const r = new Map<number, number>();
    for (const [d, e] of familiasEquipo(m, grupo)) r.set(e, d);
    return r;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, version, grupo]);
  const ruta = React.useCallback((i: number): { k: string; l: string }[] => {
    const v = (k: CampoAgrupacion, vacio: string) => campo(i, k) || vacio;
    let r: { k: string; l: string }[];
    const d = esPartidaD(i);
    switch (aj.agrupar) {
      case 'wbs': {
        r = rutaWbs(i).slice(0, aj.nivelesWbs);
        if (d && r.length) r[0] = { k: CLAVE_D, l: r[0].l };
        return r;
      }
      case 'tipo': r = [v('tipo', '(no Discipline)'), v('grupo', '(no Group)')].map(l => ({ k: l, l })); break;
      case 'grupo': r = [v('grupo', '(no Group)'), v('tipo', '(no Discipline)')].map(l => ({ k: l, l })); break;
      case 'ubicacion': r = [etiquetaUbicacion(campo(i, 'ubicacion')), v('grupo', '(no Group)')].map(l => ({ k: l, l })); break;
      case 'subcontratista': r = [v('subcontratista', '(no SubC)'), v('grupo', '(no Group)')].map(l => ({ k: l, l })); break;
    }
    // Equipamiento: un nivel más por subcontratista (CMO, Prominent…)
    if (aj.agrupar !== 'subcontratista' && aj.subcEquipo && esGrupoEquipo(grupo(i))) {
      const d = compraDe.get(i);
      const sc = campo(i, 'subcontratista') || (d != null ? campo(d, 'subcontratista') : '');
      r.push({ k: `subc:${sc}`, l: sc ? `SubC ${sc}` : '(no SubC assigned)' });
    }
    // Partida D: aislada en su propio grupo de primer nivel, siempre al final
    return d ? [{ k: CLAVE_D, l: ETQ_D }, ...r] : r;
  }, [aj.agrupar, aj.nivelesWbs, aj.subcEquipo, campo, rutaWbs, grupo, compraDe, esPartidaD]);

  // Filtros por SubC (el del flete sin SubC es el de su compra, como en la agrupación), Activity ID y «32. Variacion»
  // (texto contenido, sin distinguir mayúsculas; varios separados por coma = cualquiera de ellos)
  const subcDe = React.useCallback((i: number) => {
    const d = compraDe.get(i);
    return campo(i, 'subcontratista') || (d != null ? campo(d, 'subcontratista') : '');
  }, [campo, compraDe]);
  const variacionDe = React.useMemo(() => {
    const tipos = m.xer.tablas.get('UDFTYPE'), valoresUdf = m.xer.tablas.get('UDFVALUE');
    const tv = tipos?.filas.find(f => celda(tipos, f, 'table_name') === 'TASK' && celda(tipos, f, 'udf_type_label') === '32. Variacion');
    const idVar = tv ? celda(tipos!, tv, 'udf_type_id') : null;
    const porTask = new Map<string, string>();
    for (const f of valoresUdf?.filas || []) if (celda(valoresUdf!, f, 'udf_type_id') === idVar) porTask.set(celda(valoresUdf!, f, 'fk_id'), celda(valoresUdf!, f, 'udf_text') || celda(valoresUdf!, f, 'udf_number'));
    return (i: number) => porTask.get(celda(m.task, m.task.filas[i], 'task_id')) || '';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, version]);
  const [fSubc, setFSubc] = React.useState('');
  const [fId, setFId] = React.useState('');
  const [fVar, setFVar] = React.useState('');
  /** Status de la actividad en T₃ (status_code del XER): TK_NotStart / TK_Active / TK_Complete. */
  /** Status de T₃ elegidos (varios a la vez, decisión del 3-dic-2026); vacío = todos. */
  const [fEstado, setFEstado] = React.useState<string[]>([]);
  const [menuEstado, setMenuEstado] = React.useState(false);
  const terminos = (t: string) => t.split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  const tId = React.useMemo(() => terminos(fId), [fId]);
  const tVar = React.useMemo(() => terminos(fVar), [fVar]);
  const hayFiltroTexto = !!fSubc || tId.length > 0 || tVar.length > 0 || fEstado.length > 0;
  const enAmbito = React.useCallback((i: number) => {
    if (revTerminados && !revTerminados.has(i)) return false;
    if (fSubc && (subcDe(i) || '(no SubC)') !== fSubc) return false;
    if (fEstado.length && !fEstado.includes(celda(m.task, m.task.filas[i], 'status_code'))) return false;
    if (tId.length) { const c = celda(m.task, m.task.filas[i], 'task_code').toLowerCase(); if (!tId.some(t => c.includes(t))) return false; }
    if (tVar.length) { const v = variacionDe(i).toLowerCase(); if (!tVar.some(t => v.includes(t))) return false; }
    if (aj.ambito === 'todo') return true;
    return esGrupoEquipo(grupo(i)) === (aj.ambito === 'equipo');
  }, [aj.ambito, grupo, revTerminados, fSubc, tId, tVar, subcDe, variacionDe, m, fEstado]);
  // SubC con importe en el flujo, para el desplegable
  const listaSubc = React.useMemo(() => {
    if (!flujo) return [] as string[];
    const r = new Set<string>();
    for (const i of flujo.porAct.keys()) r.add(subcDe(i) || '(no SubC)');
    return [...r].sort((a, b) => (a === '(no SubC)' ? 1 : b === '(no SubC)' ? -1 : a.localeCompare(b, 'es')));
  }, [flujo, subcDe]);
  // Ctrl/⌘ + «+» despliega todo y Ctrl/⌘ + «−» lo pliega (en vez del zoom del navegador)
  const teclasNivel = React.useRef<{ todo: () => void; nada: () => void } | null>(null);
  React.useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') { e.preventDefault(); teclasNivel.current?.todo(); }
      else if (e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract') { e.preventDefault(); teclasNivel.current?.nada(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  // Árbol con los valores por período de cada nivel
  const raiz = React.useMemo<Nodo | null>(() => {
    if (!flujo) return null;
    const nuevo = (key: string, label: string, nivel: number): Nodo => ({
      key, label, nivel, hijos: new Map(), acts: [],
      per: { b: new Float64Array(nP), a: new Float64Array(nP), r: new Float64Array(nP) }, tot: { b: 0, a: 0, r: 0, p: 0 },
    });
    const r = nuevo('', 'Total', -1);
    for (const [i, u] of flujo.porAct) {
      if (!incluir(i) || !enAmbito(i)) continue;
      const camino = [r];
      let n = r;
      for (const seg of ruta(i)) {
        let h = n.hijos.get(seg.k);
        if (!h) { h = nuevo(`${n.key}/${seg.k}`, seg.l, n.nivel + 1); n.hijos.set(seg.k, h); }
        camino.push(h); n = h;
      }
      n.acts.push(i);
      for (const nd of camino) {
        for (const s of ['b', 'a', 'r'] as const) {
          const tr = u[s];
          if (!tr) continue;
          for (let k = 0; k < tr.vals.length; k++) { nd.per[s][tr.desde + k] += tr.vals[k]; nd.tot[s] += tr.vals[k]; }
        }
        nd.tot.p += u.pendiente || 0;
      }
    }
    // La partida D lleva el número siguiente al último de los grupos numerados (p. ej. «12.»)
    const gD = r.hijos.get(CLAVE_D);
    if (gD && aj.agrupar !== 'wbs') {
      const nums = [...r.hijos.values()].filter(h => h !== gD).map(h => /^(\d+)\s*\./.exec(h.label)?.[1]).filter(Boolean).map(Number);
      if (nums.length) gD.label = `${String(Math.max(...nums) + 1).padStart(2, '0')}. ${ETQ_D}`;
    }
    return r;
  }, [flujo, nP, incluir, enAmbito, ruta, aj.agrupar]);

  const esD = (n: Nodo) => n.key.endsWith(`/${CLAVE_D}`);
  const orden = (a: Nodo, b: Nodo) => Number(esD(a)) - Number(esD(b)) || a.label.localeCompare(b.label, 'es', { numeric: true });
  const etqAct = (i: number) => `${celda(m.task, m.task.filas[i], 'task_code')} · ${celda(m.task, m.task.filas[i], 'task_name')}`;

  const cacheAct = React.useMemo(() => new Map<number, { per: Record<'b' | 'a' | 'r', Float64Array>; tot: { b: number; a: number; r: number; p: number } }>(), [flujo, nP]);
  const datosAct = React.useCallback((i: number) => {
    const c = cacheAct.get(i);
    if (c) return c;
    const r = calcAct(i);
    cacheAct.set(i, r);
    return r;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheAct]);
  const calcAct = (i: number) => {
    const u = flujo?.porAct.get(i);
    const per = { b: new Float64Array(nP), a: new Float64Array(nP), r: new Float64Array(nP) };
    const tot = { b: 0, a: 0, r: 0, p: u?.pendiente || 0 };
    for (const s of ['b', 'a', 'r'] as const) { const tr = u?.[s]; if (tr) for (let k = 0; k < tr.vals.length; k++) { per[s][tr.desde + k] += tr.vals[k]; tot[s] += tr.vals[k]; } }
    return { per, tot };
  };

  // Orden por un período (clic en la cabecera del mes o de Total): mayor → menor → menor → mayor → normal
  const [ordenCol, setOrdenCol] = React.useState<{ col: number | 'tot'; dir: 1 | -1 } | null>(null);
  React.useEffect(() => setOrdenCol(null), [aj.escala]);
  const serieOrden: Serie = aj.series[0] ?? 'b';
  const valorOrden = React.useCallback((x: { per: Record<'b' | 'a' | 'r', Float64Array>; tot: { b: number; a: number; r: number } }) => {
    if (!ordenCol) return 0;
    const s = serieOrden;
    if (ordenCol.col === 'tot') return s === 'f' ? x.tot.a + x.tot.r : x.tot[s];
    const v = (k: number) => (s === 'f' ? x.per.a[k] + x.per.r[k] : x.per[s][k]);
    if (!aj.acumulado) return v(ordenCol.col);
    let acc = 0; for (let k = 0; k <= ordenCol.col; k++) acc += v(k);
    return acc;
  }, [ordenCol, serieOrden, aj.acumulado]);
  const clicOrden = (col: number | 'tot') => setOrdenCol(o => (!o || o.col !== col ? { col, dir: -1 } : o.dir === -1 ? { col, dir: 1 } : null));
  const flechaOrden = (col: number | 'tot') => (ordenCol?.col === col ? (ordenCol.dir === -1 ? ' ▼' : ' ▲') : '');
  const nombreSerieOrden = SERIES.find(x => x[0] === serieOrden)![1];

  // Filtro por período: clic en una barra del gráfico (otra vez o ✕ para quitarlo). Solo filas con importe en ese
  // período (series visibles, valor del período —no acumulado—) y solo esa columna con valores.
  const [perSel, setPerSel] = React.useState<number | null>(null);
  React.useEffect(() => setPerSel(null), [aj.escala]);
  const tieneEnPer = React.useCallback((x: { per: Record<'b' | 'a' | 'r', Float64Array> }) => {
    if (perSel == null) return true;
    return aj.series.some(sr => Math.abs(sr === 'f' ? x.per.a[perSel] + x.per.r[perSel] : x.per[sr][perSel]) >= 0.005);
  }, [perSel, aj.series]);

  // Filas visibles
  type Fila = { tipo: 'nodo'; n: Nodo } | { tipo: 'act'; i: number; nivel: number };
  const filas = React.useMemo<Fila[]>(() => {
    const out: Fila[] = [];
    if (!raiz) return out;
    const rec = (n: Nodo) => {
      out.push({ tipo: 'nodo', n });
      if (n.nivel >= 0 && !abiertos.has(n.key)) return;
      const hijos = [...n.hijos.values()];
      if (ordenCol) hijos.sort((a, b) => Number(esD(a)) - Number(esD(b)) || ordenCol.dir * (valorOrden(a) - valorOrden(b)) || orden(a, b)); else hijos.sort(orden);
      hijos.filter(h => tieneEnPer(h)).forEach(rec);
      if (n.nivel >= 0) {
        const acts = perSel == null ? [...n.acts] : n.acts.filter(i => tieneEnPer(datosAct(i)));
        const porNombre = (a: number, b: number) => etqAct(a).localeCompare(etqAct(b), 'es', { numeric: true });
        if (ordenCol) { const val = new Map(acts.map(i => [i, valorOrden(datosAct(i))])); acts.sort((a, b) => ordenCol.dir * (val.get(a)! - val.get(b)!) || porNombre(a, b)); } else acts.sort(porNombre);
        acts.forEach(i => out.push({ tipo: 'act', i, nivel: n.nivel + 1 }));
      }
    };
    rec(raiz);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raiz, abiertos, ordenCol, valorOrden, datosAct, perSel, tieneEnPer]);

  const fletesFam = React.useMemo(() => new Set(flujo ? flujo.familias.values() : []), [flujo]);
  const perDD = React.useMemo(() => { let k = -1; lim.t.forEach((t, j) => { if (t <= m.fechaDatos && j < nP) k = j; }); return k; }, [lim, nP, m.fechaDatos]);
  // Al abrir o cambiar de escala, el período de la fecha de datos a la vista
  const scroller = React.useRef<HTMLDivElement>(null);
  const cuerpoRef = React.useRef<HTMLDivElement>(null);
  // Solo se dibujan las filas y las columnas de período a la vista (la tabla puede tener miles de filas × 80 meses)
  const [vp, setVp] = React.useState({ top: 0, h: 900, left: 0, w: 1600 });
  const rafVp = React.useRef(0);
  const medir = React.useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    setVp(v => (v.top === el.scrollTop && v.h === el.clientHeight && v.left === el.scrollLeft && v.w === el.clientWidth ? v
      : { top: el.scrollTop, h: el.clientHeight, left: el.scrollLeft, w: el.clientWidth }));
  }, []);
  const alDesplazar = () => { cancelAnimationFrame(rafVp.current); rafVp.current = requestAnimationFrame(medir); };
  React.useEffect(() => {
    medir();
    const el = scroller.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => medir());
    ro.observe(el);
    return () => ro.disconnect();
  }, [medir]);
  React.useEffect(() => {
    const el = scroller.current;
    if (el && perDD >= 0) el.scrollLeft = Math.max(0, perDD * CW - (el.clientWidth - ANCHO_IZQ) / 2);
    medir();
  }, [perDD, aj.escala, medir]);

  // Valores de una serie para un nodo o actividad
  const valores = React.useCallback((x: { per: Record<'b' | 'a' | 'r', Float64Array> }, s: Serie) => {
    const v = s === 'f' ? x.per.a.map((a, k) => a + x.per.r[k]) : x.per[s];
    if (!aj.acumulado) return v;
    const c = new Float64Array(v.length); let acc = 0;
    for (let k = 0; k < v.length; k++) { acc += v[k]; c[k] = acc; }
    return c;
  }, [aj.acumulado]);

  // Cruce con la Certificación (planillas): solo equipamiento (EQ + EE de la Sábana) frente al equipamiento de T₃
  const planilla = React.useMemo(() => {
    const hojas = (hojasPlanilla || []).filter(h => h.tipoG === 'EQ' || h.tipoG === 'EE');
    if (!hojas.length) return null;
    const suma = (k: 'contrato' | 'acum' | 'anterior' | 'cert' | 'exc') => hojas.reduce((s, h) => s + (h[k] || 0), 0);
    const por = (g: string) => hojas.filter(h => h.tipoG === g).reduce((s, h) => s + (h.acum || 0), 0);
    return { contrato: suma('contrato'), acum: suma('acum'), anterior: suma('anterior'), cert: suma('cert'), exc: suma('exc'), eq: por('EQ'), ee: por('EE') };
  }, [hojasPlanilla]);
  const equipoT3 = React.useMemo(() => {
    if (!flujo) return null;
    let b = 0, a = 0, r = 0, p = 0, costoReal = 0, nPend = 0;
    for (const [i, x] of flujo.totales) {
      if (!esGrupoEquipo(grupo(i))) continue;
      costoReal += x.a; b += x.b;
    }
    for (const [i, u] of flujo.porAct) {
      if (!esGrupoEquipo(grupo(i))) continue;
      for (const s of ['a', 'r'] as const) { const tr = u[s]; if (tr) for (const v of tr.vals) { if (s === 'a') a += v; else r += v; } }
      if (u.pendiente) { p += u.pendiente; nPend++; }
    }
    return { b, a, r, p, costoReal, nPend };
  }, [flujo, grupo]);

  // Export Excel con el formato a la vista (ExcelJS, se carga solo al exportar): las mismas filas que la tabla
  // (grupos desplegados o plegados, actividades, orden y filtro de período), las series visibles, la jerarquía con
  // sangría, esquema de Excel (+/−) y los colores de la pantalla; solo los períodos cuyo total (fila Total, series
  // visibles) no es cero y solo las filas con algún importe. Al final, una columna por nivel de la jerarquía y otra «SubC» para filtrar.
  const [exportando, setExportando] = React.useState(false);
  const exportar = async () => {
    if (!raiz || exportando) return;
    setExportando(true);
    try {
      const ExcelJS = (await import('exceljs')).default;
      const nivelesCab = aj.agrupar === 'wbs' ? Array.from({ length: aj.nivelesWbs }, (_, k) => `WBS ${k + 1}`)
        : aj.agrupar === 'tipo' ? ['Discipline (05.Tipo)', 'Group (01.Grupos)']
        : aj.agrupar === 'grupo' ? ['Group (01.Grupos)', 'Discipline (05.Tipo)']
        : aj.agrupar === 'ubicacion' ? ['Location', 'Group (01.Grupos)']
        : ['SubC', 'Group (01.Grupos)'];
      const conSubc = aj.agrupar !== 'subcontratista' && aj.subcEquipo;
      const seriesV = SERIES.filter(x => aj.series.includes(x[0]));
      const totSerie = seriesV.map(([sr]) => valores(raiz, sr));
      const perExp = (perSel == null ? lim.etq.map((_, k) => k) : [perSel]).filter(k => totSerie.some(v => Math.abs(v[k]) >= 0.005));
      const cabNiveles = [...nivelesCab, ...(conSubc ? ['SubC'] : [])];
      // Columnas: nombre, Activity ID, 32. Variacion, Contract (Certificación), serie, Total, Not billable, períodos, niveles
      const C_SER = 5, C_TOT = 6, C_PEND = 7, P0 = 8, PN = P0 + perExp.length - 1;
      const cab = [AGRUPAR.find(x => x[0] === aj.agrupar)![1], 'Activity ID', '32. Variacion', 'Contract (Certification)', 'Series', 'Total', 'Not billable', ...perExp.map(k => lim.etq[k]), ...cabNiveles];
      // «32. Variacion» de cada actividad
      const tipos = m.xer.tablas.get('UDFTYPE'), valoresUdf = m.xer.tablas.get('UDFVALUE');
      const tv = tipos?.filas.find(f => celda(tipos, f, 'table_name') === 'TASK' && celda(tipos, f, 'udf_type_label') === '32. Variacion');
      const idVar = tv ? celda(tipos!, tv, 'udf_type_id') : null;
      const variacion = new Map<string, string>();
      for (const f of valoresUdf?.filas || []) if (celda(valoresUdf!, f, 'udf_type_id') === idVar) variacion.set(celda(valoresUdf!, f, 'fk_id'), celda(valoresUdf!, f, 'udf_text') || celda(valoresUdf!, f, 'udf_number'));
      // Contrato de la Certificación (Σ contrato de sus filas de la Sábana) en la fila del flete .E de cada familia
      // (la que cobra el 80 %); si varias familias comparten las mismas filas, se reparte según su Budgeted D + E + F
      // para no contarlo dos veces al sumar los grupos.
      const contratoAct = new Map<number, number>();
      if (certFam) {
        const tot = totalesCosto(m, 'cost');
        const bDe = (i: number | null) => (i == null ? 0 : tot.get(celda(m.task, m.task.filas[i], 'task_id'))?.b || 0);
        const grupos = new Map<string, { i: number; v: number; c: number }[]>();
        for (const c of certFam.values()) {
          const k = `${c.partida}|${c.codCert}`;
          if (!grupos.has(k)) grupos.set(k, []);
          grupos.get(k)!.push({ i: c.iE ?? c.iD, v: bDe(c.iD) + bDe(c.iE) + bDe(c.iF), c: c.contrato });
        }
        for (const fs of grupos.values()) {
          const sv = fs.reduce((a, f) => a + f.v, 0);
          for (const f of fs) contratoAct.set(f.i, f.c * (sv > 0 ? f.v / sv : 1 / fs.length));
        }
      }
      const memoContrato = new Map<string, number>();
      const contratoNodo = (n: Nodo): number => {
        const c = memoContrato.get(n.key);
        if (c != null) return c;
        let x = 0;
        for (const i of n.acts) x += contratoAct.get(i) || 0;
        for (const h of n.hijos.values()) x += contratoNodo(h);
        memoContrato.set(n.key, x);
        return x;
      };
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Cashflow', { views: [{ state: 'frozen', xSplit: C_PEND, ySplit: 1 }], properties: { outlineProperties: { summaryBelow: false, summaryRight: false } } as never });
      ws.columns = cab.map((_, c) => ({ width: c === 0 ? 55 : c === 1 || c === 2 ? 16 : c === 3 ? 18 : c === 4 ? 12 : c < P0 - 1 ? 18 : c <= PN - 1 ? 15 : 24 }));
      const hx = (c: string) => `FF${c.replace('#', '').toUpperCase()}`;
      const relleno = (c: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: hx(c) } });
      const borde = { style: 'thin' as const, color: { argb: 'FFE3E8EB' } };
      const h = ws.addRow(cab);
      h.font = { bold: true, size: 9, color: { argb: 'FF2D3A42' } };
      h.height = 18;
      h.eachCell((c, ci) => {
        const k = perExp[ci - P0];
        c.fill = relleno(ci >= P0 && k === perDD ? '#FFE9A8' : ci > PN ? '#F4F5F7' : '#EEF0F2');
        c.alignment = { vertical: 'middle', wrapText: ci === 4, horizontal: ci === 4 || (ci >= C_TOT && ci <= PN) ? 'right' : 'left' };
        c.border = { bottom: { style: 'thin', color: { argb: 'FF9AA6AD' } } };
      });
      // Camino (etiquetas por nivel) y SubC de cada fila a la vista
      const pila: Nodo[] = [];
      for (const fl of filas) {
        const esNodo = fl.tipo === 'nodo';
        const nivel = esNodo ? fl.n.nivel : fl.nivel;
        if (esNodo) { pila[nivel + 1] = fl.n; pila.length = nivel + 2; }
        const cadena = pila.slice(1, esNodo ? nivel + 2 : nivel + 1);
        let subc = '';
        const camino: string[] = [];
        for (const nd of cadena) { const seg = nd.key.split('/').pop() || ''; if (seg.startsWith('subc:')) subc = seg.slice(5) || '(no SubC assigned)'; else camino.push(nd.label); }
        const datos = esNodo ? fl.n : datosAct(fl.i);
        // Filas sin importe en las series visibles (total, períodos exportados y no facturable en cero): fuera
        const conImporte = nivel < 0 || Math.abs(datos.tot.p) >= 0.005 || seriesV.some(([sr]) => {
          const v = valores(datos, sr);
          return Math.abs(sr === 'f' ? datos.tot.a + datos.tot.r : datos.tot[sr as 'b' | 'a' | 'r']) >= 0.005 || perExp.some(k => Math.abs(v[k]) >= 0.005);
        });
        if (!conImporte) continue;
        const tags = esNodo || !aj.regla ? [] : [
          fletesFam.has(fl.i) ? '80 %' : '', flujo?.instalaciones.has(fl.i) ? `${PI}/${PF}` : '',
          aj.remCert && certPorAct.has(fl.i) ? `cert ${Math.round((certPorAct.get(fl.i) || 0) * 100)} %` : '', flujo?.familias.has(fl.i) ? '→ freight' : '',
        ].filter(Boolean);
        const nombre = (esNodo ? fl.n.label : etqAct(fl.i)) + (tags.length ? `  [${tags.join(' · ')}]` : '');
        const fondo = !esNodo ? '#FFFFFF' : nivel < 0 ? '#14212A' : nivel === 0 ? '#DCE6F0' : nivel === 1 ? '#EEF3F8' : '#F7F9FB';
        const blanco = esNodo && nivel < 0;
        seriesV.forEach(([sr, l, , col], si) => {
          const v = valores(datos, sr);
          const total = sr === 'f' ? datos.tot.a + datos.tot.r : datos.tot[sr as 'b' | 'a' | 'r'];
          const pend = si === 0 && Math.abs(datos.tot.p) >= 0.005 ? r2(datos.tot.p) : null;
          const idAct = esNodo ? '' : celda(m.task, m.task.filas[fl.i], 'task_code');
          const varAct = esNodo ? '' : variacion.get(celda(m.task, m.task.filas[fl.i], 'task_id')) || '';
          const contr = si > 0 ? null : esNodo ? contratoNodo(fl.n) : contratoAct.get(fl.i) ?? null;
          const fila = ws.addRow([nombre, idAct, varAct, contr != null && Math.abs(contr) >= 0.005 ? r2(contr) : null, l, r2(total), pend, ...perExp.map(k => (Math.abs(v[k]) >= 0.005 ? r2(v[k]) : null)),
            ...nivelesCab.map((_, k) => (nivel < 0 ? (k === 0 ? 'Total' : '') : camino[k] ?? '')), ...(conSubc ? [subc] : [])]);
          fila.outlineLevel = Math.min(7, Math.max(0, nivel + 1));
          fila.font = { size: 9 };
          fila.eachCell({ includeEmpty: true }, (c, ci) => {
            const k = perExp[ci - P0];
            const enPer = ci >= P0 && ci <= PN;
            c.fill = relleno(ci > PN ? (blanco ? '#14212A' : '#FAFBFC') : enPer && k === perDD && !blanco && !esNodo ? '#FFFBEA' : fondo);
            c.font = {
              size: 9,
              bold: (ci === 1 && esNodo) || ci === C_TOT || (ci === 4 && esNodo),
              color: { argb: blanco ? 'FFFFFFFF' : ci === 1 || ci === 2 || ci === 3 ? 'FF1B2A33' : ci === 4 ? 'FF312E81' : ci === C_PEND ? 'FF8A6D00' : ci === C_SER || ci === C_TOT || enPer ? hx(col) : 'FF5A6A74' },
            };
            // Sangría mínima, como en pantalla: grupos un nivel por nivel (el Total y el primer nivel sin sangría) y las actividades a la altura de su grupo
            if (ci === 1) c.alignment = { indent: Math.max(0, esNodo ? nivel : nivel - 1), vertical: 'middle' };
            if (ci === 4 || (ci >= C_TOT && ci <= PN)) c.numFmt = '#,##0.00';
            if (si === seriesV.length - 1) c.border = { bottom: borde };
          });
        });
      }
      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cab.length } };
      const buf = await wb.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `T3_cashflow_${aj.escala}${perSel != null ? `_${lim.etq[perSel].replace(/\s+/g, '')}` : ''}${aj.acumulado ? '_cum' : ''}.xlsx`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } finally {
      setExportando(false);
    }
  };

  // Lo que no cruzó entre la Certificación (Sábana EQ / EE) y T₃, con lo que dice el Master de cada H
  const sinCruce = React.useMemo(() => {
    if (!hojasPlanilla?.length || !certFam) return null;
    const tot = totalesCosto(m, 'cost');
    const costo = (i: number | null) => (i == null ? { b: 0, a: 0, r: 0 } : tot.get(celda(m.task, m.task.filas[i], 'task_id')) || { b: 0, a: 0, r: 0 });
    return sinCruceCertificacion(m, hojasPlanilla, familiasEquipo(m, grupo), certFam, master || [], costo, i => campo(i, 'subcontratista'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, version, hojasPlanilla, certFam, master, grupo, campo]);
  const exportarSinCruce = async () => {
    if (!sinCruce) return;
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const hoja = (nombre: string, cab: [string, number, boolean?][], filas: (string | number | null)[][]) => {
      const ws = wb.addWorksheet(nombre, { views: [{ state: 'frozen', ySplit: 1 }] });
      ws.columns = cab.map(([, w]) => ({ width: w }));
      const h = ws.addRow(cab.map(c => c[0]));
      h.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
      h.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } }; c.alignment = { vertical: 'middle', wrapText: true }; });
      h.height = 28;
      for (const f of filas) {
        const r = ws.addRow(f);
        r.font = { size: 9 };
        cab.forEach(([, , n], k) => { if (n) r.getCell(k + 1).numFmt = '#,##0.00'; });
      }
      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cab.length } };
    };
    // Resumen por motivo
    const resumen = new Map<string, { n: number; a: number; b: number }>();
    for (const x of sinCruce.certificacion) { const k = `Certification · ${x.motivo}`; const r = resumen.get(k) || { n: 0, a: 0, b: 0 }; r.n++; r.a += x.contrato; r.b += x.certificado; resumen.set(k, r); }
    for (const x of sinCruce.familias) { const k = `T₃ · ${x.motivo}`; const r = resumen.get(k) || { n: 0, a: 0, b: 0 }; r.n++; r.a += x.budgeted; r.b += x.actual; resumen.set(k, r); }
    hoja('Summary', [['Side · Reason', 90], ['Items', 10], ['Contract / Budgeted', 18, true], ['Certified / Actual', 18, true]],
      [...resumen].map(([k, r]) => [k, r.n, r.a, r.b]));
    hoja('Certification not in T3', [['Sábana code', 14], ['Type', 6], ['H (PARTIDA)', 16], ['Description', 50], ['Unit', 7], ['Contract', 15, true], ['Certified', 15, true], ['% certified', 10],
      ['Qty contract', 12, true], ['Qty certified', 12, true], ['Reason', 60], ['Master Activity ID', 22], ['Master description', 45], ['Master p6 activity', 18], ['In T₃', 7], ['SubC (Master)', 16], ['Venta (Master)', 15, true]],
      sinCruce.certificacion.map(x => [x.cod, x.tipoG, x.partida, x.desc, x.unidad, x.contrato, x.certificado, x.contrato ? `${Math.round((x.certificado / x.contrato) * 1000) / 10} %` : '',
        x.qContrato, x.qAcum, x.motivo, x.master.map(y => y.activityId).join(' | '), [...new Set(x.master.map(y => y.desc))].join(' | '), [...new Set(x.master.map(y => y.p6).filter(Boolean))].join(' | '),
        x.master.length ? (x.master.some(y => y.enT3) ? 'Yes' : 'No') : '', [...new Set(x.master.map(y => y.subc).filter(Boolean))].join(' | '), x.master.length ? x.master.reduce((s2, y) => s2 + y.venta, 0) : null]));
    hoja('T3 families without cert', [['Activity ID (base)', 16], ['Name (.D)', 55], ['SubC', 14], ['32. Variacion', 16], ['Status .D / .E / .F', 34], ['Budgeted', 15, true], ['Actual', 15, true], ['Remaining', 15, true], ['Reason', 55]],
      sinCruce.familias.map(x => [x.base, x.nombre, x.subc, x.variacion, x.estados, x.budgeted, x.actual, x.remaining, x.motivo]));
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a');
    a.href = url; a.download = `T3_certification_unmatched_${new Date().toISOString().slice(0, 10)}.xlsx`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  if (!raiz || !nP) {
    return <div id="p6-vista-recursos" className="flex-1 flex items-center justify-center bg-white text-[#5A6A74] text-xs">No cost assignments to analyse.</div>;
  }

  // Gráfico: período (barras Actual + Remaining) y acumulados (Budgeted y Actual + Remaining)
  const tot = raiz;
  const perAR = Array.from(tot.per.a, (a, k) => a + tot.per.r[k]);
  const cumB: number[] = [], cumF: number[] = [];
  { let x = 0, y = 0; for (let k = 0; k < nP; k++) { x += tot.per.b[k]; y += perAR[k]; cumB.push(x); cumF.push(y); } }
  const maxBar = Math.max(1, ...perAR, ...Array.from(tot.per.b));
  const maxCum = Math.max(1, cumB[nP - 1] || 0, cumF[nP - 1] || 0);
  const AG = 150, PAD = 14;
  const yBar = (v: number) => AG - PAD - (v / maxBar) * (AG - 2 * PAD);
  const yCum = (v: number) => AG - PAD - (v / maxCum) * (AG - 2 * PAD);
  const linea = (vals: number[], desde = 0, hasta = nP - 1) => vals.slice(desde, hasta + 1).map((v, k) => `${k ? 'L' : 'M'}${(desde + k + 1) * CW} ${yCum(v)}`).join(' ');
  const series = SERIES.filter(s => aj.series.includes(s[0]));
  const toggleSerie = (s: Serie) => set('series', aj.series.includes(s) ? aj.series.filter(x => x !== s) : SERIES.map(x => x[0]).filter(x => x === s || aj.series.includes(x)));
  const abrirNivel = (nivel: number) => {
    const ks = new Set<string>();
    const rec = (n: Nodo) => { if (n.nivel >= 0 && n.nivel < nivel) ks.add(n.key); n.hijos.forEach(rec); };
    rec(raiz);
    setAbiertos(ks);
  };
  teclasNivel.current = { todo: () => abrirNivel(99), nada: () => setAbiertos(new Set()) };
  const boton = (activo: boolean) => `px-2 py-0.5 rounded border text-[11px] cursor-pointer ${activo ? 'bg-[#312E81] border-[#312E81] text-white' : 'bg-white border-[#C3C3C3] text-[#14212A] hover:bg-[#F2F4F7]'}`;
  const anchoTotal = ANCHO_IZQ + nP * CW;
  // Ventana visible: filas [f0, f1) y columnas de período [c0, c1), con margen
  const altoFila = Math.max(1, series.length) * FILA + 1;
  const topCuerpo = cuerpoRef.current?.offsetTop ?? AG + 23;
  const f0 = Math.max(0, Math.floor((vp.top - topCuerpo) / altoFila) - 15);
  const f1 = Math.min(filas.length, Math.ceil((vp.top + vp.h - topCuerpo) / altoFila) + 15);
  const c0 = Math.max(0, Math.floor(vp.left / CW) - 2);
  const c1 = Math.min(nP, Math.max(c0, Math.ceil((vp.left + vp.w - ANCHO_IZQ) / CW) + 2));

  return (
    <div id="p6-vista-recursos" className="flex-1 flex flex-col min-h-0 bg-white">
      {/* Barra de opciones */}
      <div className="flex items-start gap-3 px-3 py-1.5 border-b border-[#D5DEE2] bg-[#F7F8FA] text-[11px] text-[#14212A]">
        {/* Título y, debajo, el desplegable Certification (cálculo y «Show only») */}
        <div className="flex flex-col items-start gap-1 shrink-0">
          <span className="font-semibold text-[12px] leading-[22px]">Cashflow</span>
            {aj.regla && (
              <div ref={menuCertRef} className="relative">
                <button id="p6-cf-cert-menu" onClick={() => setVerMenuCert(v => !v)} disabled={!certFam}
                  title={certFam ? 'Certification (Planillas): how the equipment Remaining is calculated and which items to show' : 'No Certification (Planillas) loaded with the Master'}
                  className={`px-2 py-0.5 rounded border text-[11px] cursor-pointer flex items-center gap-1 disabled:opacity-50 ${aj.verCert !== 'todo' && aj.remCert && certFam ? 'bg-[#FFF2C2] border-[#E3B505] text-[#6B5200] font-semibold' : aj.remCert && certFam ? 'bg-[#E0E3F5] border-[#B9BEEA] text-[#312E81]' : 'bg-white border-[#C3C3C3]'}`}>
                  Certification{!certFam ? '' : !aj.remCert ? ': off' : aj.verCert === 'cert' ? ` · only certified (${certFam.size})` : aj.verCert === 'sinCert' ? ` · only without certification (${sinCertFam.length})` : aj.verCert === 'terminados' ? ` · only finished & certified (${nAnul})` : ` (${certFam.size})`}
                  {verMenuCert ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                </button>
                {verMenuCert && certFam && (
                  <div id="p6-cf-cert-panel" className="absolute left-0 top-full mt-1 z-[30] bg-white border border-[#C3C3C3] rounded-lg shadow-xl p-2.5 w-[430px] text-[11px] flex flex-col gap-1.5">
                    <div className="text-[10px] uppercase tracking-wide text-[#5A6A74] font-semibold">Calculation</div>
                    <label className="flex items-start gap-1.5 cursor-pointer" title="Equipment Remaining from the Certification (Planillas, column H = «32. Variacion»): what is not yet certified of the 80 % is billed at the freight start (already started → next month) and of the 20 % with the installation rule; the rest keep the T₃ rule">
                      <input id="p6-cf-cert" type="checkbox" className="mt-0.5" checked={aj.remCert} onChange={e => set('remCert', e.target.checked)} />
                      <span>Remaining from Certification <span className="text-[#5A6A74]">({certFam.size} items matched; the «cert n %» tag in their rows)</span></span>
                    </label>
                    <label className={`flex items-start gap-1.5 ${aj.remCert ? 'cursor-pointer' : 'opacity-50'}`} title="Equipment items finished in T₃ (purchase, freight and installation completed) with a certification below 100 % (e.g. 16.8.4.1): what is not certified is a quantification error, so they get no Remaining">
                      <input id="p6-cf-sin-rem-terminados" type="checkbox" className="mt-0.5" disabled={!aj.remCert} checked={aj.sinRemTerminados} onChange={e => set('sinRemTerminados', e.target.checked)} />
                      <span>Finished &amp; certified → no remaining <span className="text-[#5A6A74]">({nAnul} · {fmt(totAnul)})</span></span>
                    </label>
                    <div className="text-[10px] uppercase tracking-wide text-[#5A6A74] font-semibold mt-1 border-t border-[#EEF0F2] pt-1.5">Show only</div>
                    <label className={`flex items-start gap-1.5 ${aj.remCert ? 'cursor-pointer' : 'opacity-50'}`} title="Only the equipment items (.D / .E / .F) matched with the Certification: table, chart, cards and Excel">
                      <input id="p6-cf-solo-cert" type="checkbox" className="mt-0.5" disabled={!aj.remCert} checked={aj.verCert === 'cert'} onChange={e => set('verCert', e.target.checked ? 'cert' : 'todo')} />
                      <span>Certified items <span className="text-[#5A6A74]">({certFam.size})</span></span>
                    </label>
                    <label className={`flex items-start gap-1.5 ${aj.remCert ? 'cursor-pointer' : 'opacity-50'}`} title="Only the equipment items (.D / .E / .F) with no match in the Certification (no «32. Variacion», H not in the Sábana or contract 0): they keep the T₃ rule">
                      <input id="p6-cf-solo-sin-cert" type="checkbox" className="mt-0.5" disabled={!aj.remCert} checked={aj.verCert === 'sinCert'} onChange={e => set('verCert', e.target.checked ? 'sinCert' : 'todo')} />
                      <span>Without certification <span className="text-[#5A6A74]">({sinCertFam.length})</span></span>
                    </label>
                    <label className={`flex items-start gap-1.5 ${aj.remCert ? 'cursor-pointer' : 'opacity-50'}`} title="Only the finished & certified items, with the Remaining that is not certified (not removed while this is on), to review them and update the contract">
                      <input id="p6-cf-solo-terminados" type="checkbox" className="mt-0.5" disabled={!aj.remCert} checked={aj.verCert === 'terminados'} onChange={e => set('verCert', e.target.checked ? 'terminados' : 'todo')} />
                      <span>Finished &amp; certified, with their remaining to review <span className="text-[#5A6A74]">({nAnul} · {fmt(totAnul)})</span></span>
                    </label>
                  </div>
                )}
              </div>
            )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 flex-1 min-w-0">
        <label className="flex items-center gap-1">Group by
          <select id="p6-cf-agrupar" value={aj.agrupar} onChange={e => { set('agrupar', e.target.value as Agrupar); setAbiertos(new Set()); }} className="border border-[#C3C3C3] rounded px-1 py-0.5 bg-white">
            {AGRUPAR.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        {aj.agrupar === 'wbs' && (
          <label className="flex items-center gap-1">Levels
            <select id="p6-cf-niveles" value={aj.nivelesWbs} onChange={e => set('nivelesWbs', Number(e.target.value))} className="border border-[#C3C3C3] rounded px-1 py-0.5 bg-white">
              {[1, 2, 3, 4, 5, 6, 8].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        )}
        <div className="flex items-center gap-1">
          {AMBITOS.map(([k, l]) => <button key={k} id={`p6-cf-ambito-${k}`} className={boton(aj.ambito === k)} onClick={() => set('ambito', k)}>{l}</button>)}
        </div>
        <div className="flex items-center gap-1">
          {ESCALAS.map(([k, l]) => <button key={k} id={`p6-cf-escala-${k}`} className={boton(aj.escala === k)} onClick={() => set('escala', k)}>{l}</button>)}
        </div>
        <div className="flex items-center gap-1">
          {SERIES.map(([k, l, tt, col]) => (
            <button key={k} id={`p6-cf-serie-${k}`} title={tt} onClick={() => toggleSerie(k)}
              className={`px-2 py-0.5 rounded border text-[11px] cursor-pointer flex items-center gap-1 ${aj.series.includes(k) ? 'bg-white border-[#8A8FC9] shadow-sm' : 'bg-white/50 border-[#D5DEE2] text-[#9AA6AD]'}`}>
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: aj.series.includes(k) ? col : '#D5DEE2' }} />{l}
            </button>
          ))}
        </div>
        {aj.agrupar !== 'subcontratista' && (
          <label className="flex items-center gap-1 cursor-pointer" title="Equipment (Ingeniería, Procura_Eq, Flete_Eq, Precom_Eq): one more level by subcontractor (11.SubC)">
            <input id="p6-cf-subc" type="checkbox" checked={aj.subcEquipo} onChange={e => set('subcEquipo', e.target.checked)} />SubC level (Equipment)
          </label>
        )}
        <label className="flex items-center gap-1 cursor-pointer"><input id="p6-cf-acumulado" type="checkbox" checked={aj.acumulado} onChange={e => set('acumulado', e.target.checked)} />Cumulative</label>
        <label className="flex items-center gap-1 cursor-pointer" title={`Equipment billing rule: the purchase (.D, 60 %) is certified together with the freight (.E, 20 %) — the whole 80 % on the day the freight starts; the installation (.F, 20 %) in two milestones: ${PI} % on its start day and ${PF} % on its finish day. Off = cost as executed.`}>
          <input id="p6-cf-regla" type="checkbox" checked={aj.regla} onChange={e => set('regla', e.target.checked)} />Equipment billing (80 % freight · {PI}/{PF} installation)
        </label>
        <div className="relative flex items-center gap-2">
          <button id="p6-cf-reglas" onClick={() => setVerReglas(v => !v)}
            title="Remaining adjustments: for the activities of a SubC (and text in the name or SCAP) each period of Remaining is kept at a % and the rest goes to their last period"
            className={`px-2 py-0.5 rounded border text-[11px] cursor-pointer ${reglas.some(r => r.activa) ? 'bg-[#FFF2C2] border-[#E3B505] text-[#6B5200]' : 'bg-white border-[#C3C3C3]'}`}>
            Remaining adj. ({reglas.filter(r => r.activa).length})
          </button>

          {verReglas && (
            <div id="p6-cf-reglas-panel" className="absolute left-0 top-full mt-1 z-[30] bg-white border border-[#C3C3C3] rounded-lg shadow-xl p-3 w-[640px] text-[11px]" onClick={e => e.stopPropagation()}>
              <div className="font-semibold text-[12px] mb-1">Remaining adjustments</div>
              <div className="text-[#5A6A74] mb-2">For each activity of the SubC whose name or SCAP contains the text, every period of its <b>Remaining</b> is kept at the % and the rest is moved to its last period with Remaining (the total does not change). Budgeted and Actual are not touched. Shared with everyone{editable ? '' : ' · only the admin can change them'}.</div>
              <table className="w-full border-collapse">
                <thead><tr className="text-[#5A6A74] text-left">
                  <th className="py-1 pr-1">On</th><th className="py-1 pr-1">SubC</th><th className="py-1 pr-1">Name / SCAP contains</th><th className="py-1 pr-1 text-right">% per period</th><th className="py-1 pr-1 text-right">Activities</th><th className="py-1 pr-1 text-right">Remaining</th><th />
                </tr></thead>
                <tbody>
                  {borrador.map((r, k) => (
                    <tr key={k} className="border-t border-[#EEF0F2]">
                      <td className="py-1 pr-1"><input type="checkbox" disabled={!editable} checked={r.activa} onChange={e => setBorrador(b => b.map((x, j) => (j === k ? { ...x, activa: e.target.checked } : x)))} /></td>
                      <td className="py-1 pr-1"><input list="p6-cf-subcs" disabled={!editable} value={r.subc} onChange={e => setBorrador(b => b.map((x, j) => (j === k ? { ...x, subc: e.target.value } : x)))} className="w-32 border border-[#C3C3C3] rounded px-1 py-0.5" /></td>
                      <td className="py-1 pr-1"><input disabled={!editable} value={r.texto} placeholder="(all)" onChange={e => setBorrador(b => b.map((x, j) => (j === k ? { ...x, texto: e.target.value } : x)))} className="w-36 border border-[#C3C3C3] rounded px-1 py-0.5" /></td>
                      <td className="py-1 pr-1 text-right"><input type="number" min={0} max={100} disabled={!editable} value={r.pct} onChange={e => setBorrador(b => b.map((x, j) => (j === k ? { ...x, pct: Math.min(100, Math.max(0, Number(e.target.value) || 0)) } : x)))} className="w-14 border border-[#C3C3C3] rounded px-1 py-0.5 text-right" /> %</td>
                      <td className="py-1 pr-1 text-right">{statsReglas[k]?.n ?? 0}</td>
                      <td className="py-1 pr-1 text-right">{fmt(statsReglas[k]?.rem ?? 0)}</td>
                      <td className="py-1">{editable && <button className="text-[#B30000] cursor-pointer px-1" title="Remove rule" onClick={() => setBorrador(b => b.filter((_, j) => j !== k))}>✕</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <datalist id="p6-cf-subcs">{subcs.map(x => <option key={x} value={x} />)}</datalist>
              <div className="flex items-center gap-2 mt-2">
                {editable && <button className={boton(false)} onClick={() => setBorrador(b => [...b, { activa: true, subc: '', texto: '', pct: 100 }])}>+ Add rule</button>}
                <span className="text-[#8A6D00]">{estadoReglas}</span>
                <button className={`${boton(false)} ml-auto`} onClick={() => setVerReglas(false)}>Close</button>
                {editable && <button id="p6-cf-reglas-guardar" className={boton(true)} onClick={() => { guardarReglas(borrador); setVerReglas(false); }}>Apply &amp; save</button>}
              </div>
            </div>
          )}
        </div>
        {aj.regla && (
          <label className="flex items-center gap-1" title="Freight billing cut-off: a freight billing (80 %) dated after this day of the month moves to the 1st of the next month. 0 = no cut-off.">
            Freight cut-off day
            <input id="p6-cf-corte" type="number" min={0} max={31} value={aj.corteFlete}
              onChange={e => set('corteFlete', Math.min(31, Math.max(0, Math.round(Number(e.target.value) || 0))))}
              className="w-12 border border-[#C3C3C3] rounded px-1 py-0.5 bg-white text-right" />
          </label>
        )}
        {/* Filtros: SubC, Activity ID y 32. Variacion */}
        <div className="flex items-center gap-1.5">
          <select id="p6-cf-f-subc" value={fSubc} onChange={e => setFSubc(e.target.value)} title="Only the activities of this SubC (a freight without SubC takes the one of its purchase)"
            className={`border rounded px-1 py-0.5 max-w-[150px] ${fSubc ? 'bg-[#FFF2C2] border-[#E3B505] text-[#6B5200] font-semibold' : 'bg-white border-[#C3C3C3]'}`}>
            <option value="">All SubC</option>
            {listaSubc.map(x => <option key={x} value={x}>{x}</option>)}
          </select>
          <div className="relative">
            <button id="p6-cf-f-estado" type="button" onClick={() => setMenuEstado(v => !v)} title="Only the activities with these statuses in T₃ (one or more)"
              className={`border rounded px-1.5 py-0.5 cursor-pointer ${fEstado.length ? 'bg-[#FFF2C2] border-[#E3B505] text-[#6B5200] font-semibold' : 'bg-white border-[#C3C3C3]'}`}>
              {fEstado.length ? ESTADOS_CF.filter(([k]) => fEstado.includes(k)).map(([, n]) => n).join(' + ') : 'All status'} ▾
            </button>
            {menuEstado && (
              <>
                <div className="fixed inset-0 z-[60]" onClick={() => setMenuEstado(false)} />
                <div id="p6-cf-f-estado-menu" className="absolute left-0 top-full mt-1 z-[61] w-[170px] bg-white border border-[#C3C3C3] rounded shadow-lg p-1">
                  <label className="flex items-center gap-2 px-2 py-1 hover:bg-[#F5F8F9] cursor-pointer font-semibold">
                    <input type="checkbox" checked={!fEstado.length} onChange={() => setFEstado([])} /> All status
                  </label>
                  {ESTADOS_CF.map(([k, n]) => (
                    <label key={k} className="flex items-center gap-2 px-2 py-1 hover:bg-[#F5F8F9] cursor-pointer">
                      <input type="checkbox" data-estado-cf={k} checked={fEstado.includes(k)}
                        onChange={() => setFEstado(l => { const x = l.includes(k) ? l.filter(y => y !== k) : [...l, k]; return ESTADOS_CF.map(([c]) => c).filter(c => x.includes(c)); })} /> {n}
                    </label>
                  ))}
                </div>
              </>
            )}
          </div>
          <input id="p6-cf-f-id" value={fId} onChange={e => setFId(e.target.value)} placeholder="Activity ID" title="Activity ID contains (several separated by commas)"
            className={`w-28 border rounded px-1 py-0.5 ${tId.length ? 'bg-[#FFF2C2] border-[#E3B505]' : 'bg-white border-[#C3C3C3]'}`} />
          <input id="p6-cf-f-var" value={fVar} onChange={e => setFVar(e.target.value)} placeholder="32. Variacion" title="«32. Variacion» contains (several separated by commas)"
            className={`w-28 border rounded px-1 py-0.5 ${tVar.length ? 'bg-[#FFF2C2] border-[#E3B505]' : 'bg-white border-[#C3C3C3]'}`} />
          {hayFiltroTexto && <button id="p6-cf-f-quitar" className="text-[#5A6A74] hover:text-red-600 cursor-pointer px-1" title="Clear the SubC / status / Activity ID / 32. Variacion filters" onClick={() => { setFSubc(''); setFEstado([]); setFId(''); setFVar(''); }}>✕</button>}
        </div>
        <div className="flex items-center gap-1 ml-auto">
          <button className={boton(false)} onClick={() => setAbiertos(new Set())} title="Collapse all (Ctrl −)">Collapse</button>
          <button className={boton(false)} onClick={() => abrirNivel(99)} title="Expand all, down to the activities (Ctrl +)">Expand all</button>
          <button id="p6-cf-exportar" className={`${boton(false)} flex items-center gap-1`} onClick={exportar} disabled={exportando}><Download className="w-3 h-3" />{exportando ? 'Exporting…' : 'Export Excel'}</button>
        </div>
        </div>
      </div>

      {/* Resumen y cruce con las planillas */}
      <div className="flex flex-wrap gap-2 px-3 py-2 border-b border-[#D5DEE2] text-[11px]">
        {([
          ['Budgeted', tot.tot.b, `Planned billing on the «${nombreLB}» dates`, '#1F4E79'],
          ['Actual (billed)', tot.tot.a, aj.regla ? 'Actual cost billable to the Data Date: equipment purchases only once their freight has started' : 'Actual cost as executed', '#2B7F52'],
          ['Remaining (forecast)', tot.tot.r, 'Remaining cost on the remaining dates (equipment purchase + freight: 80 % on the freight start)', '#C2410C'],
          ['Act + Rem', tot.tot.a + tot.tot.r, 'Forecast at completion', '#CD0000'],
        ] as const).map(([l, v, tt, col]) => (
          <div key={l} title={tt} className="border border-[#D5DEE2] rounded-lg px-2.5 py-1 min-w-[130px]">
            <div className="text-[10px] uppercase tracking-wide text-[#5A6A74] font-semibold">{l}</div>
            <div className="text-[15px] font-semibold" style={{ color: col }}>{fmt(v)}</div>
          </div>
        ))}
        {aj.regla && (
          <div id="p6-cf-pendiente" title={`Executed but not yet billable: actual cost of equipment purchases (.D) whose freight (.E) has not started (billed on the day the freight starts) and of equipment installations (.F) in progress above the ${PI} % billed at their start (the ${PF} % is billed on their finish day). Included in Remaining.`}
            className="border border-[#F2C94C] bg-[#FFFBEA] rounded-lg px-2.5 py-1 min-w-[150px]">
            <div className="text-[10px] uppercase tracking-wide text-[#8A6D00] font-semibold">Executed not billable</div>
            <div className="text-[15px] font-semibold text-[#8A6D00]">{fmt(tot.tot.p)}</div>
            <div className="text-[10px] text-[#8A6D00]">{(() => {
              const pend = flujo ? [...flujo.porAct].filter(([i, u]) => u.pendiente && incluir(i) && enAmbito(i)) : [];
              const inst = pend.filter(([i]) => flujo!.instalaciones.has(i));
              const sumInst = inst.reduce((acc, [, u]) => acc + (u.pendiente || 0), 0);
              return `purchase without freight · ${pend.length - inst.length} items${inst.length ? ` | installation in progress · ${inst.length} items (${fmt(sumInst)})` : ''}`;
            })()}</div>
          </div>
        )}
        <div id="p6-cf-planillas" className="border border-[#D5DEE2] rounded-lg px-2.5 py-1 ml-auto">
          <div className="text-[10px] uppercase tracking-wide text-[#5A6A74] font-semibold flex items-center gap-2">Certification (Planillas) vs T₃ · Equipment
            {sinCruce && (
              <button id="p6-cf-sin-cruce" onClick={exportarSinCruce}
                title={`Excel with what did not match between the Certification (Sábana EQ / EE) and T₃: ${sinCruce.certificacion.length} Sábana rows (certified ${fmt(sinCruce.certificacion.reduce((s2, x) => s2 + x.certificado, 0))}) with the reason and the Master items with that H (e.g. rubros of p6 activities), and ${sinCruce.familias.length} T₃ equipment families without certification`}
                className="normal-case tracking-normal font-semibold px-1.5 py-0.5 rounded border border-[#C3C3C3] bg-white hover:bg-[#F5F8F9] text-[#312E81] cursor-pointer flex items-center gap-1">
                <Download className="w-3 h-3" />Unmatched ({sinCruce.certificacion.length} · {sinCruce.familias.length})
              </button>
            )}
          </div>
          {planilla && equipoT3 ? (
            <table className="text-[11px] mt-0.5">
              <thead><tr className="text-[#5A6A74]"><th /><th className="px-2 text-right font-medium">Planillas</th><th className="px-2 text-right font-medium">T₃</th><th className="px-2 text-right font-medium">Diff.</th></tr></thead>
              <tbody>
                <tr><td className="pr-2" title="Planilla: contract amount of Equipamiento Mecánico + Eléctrico. T₃: budgeted cost of the equipment groups (Ingeniería, Procura_Eq, Flete_Eq, Precom_Eq)">Contract / Budget</td>
                  <td className="px-2 text-right">{fmt(planilla.contrato)}</td><td className="px-2 text-right">{fmt(equipoT3.b)}</td><td className="px-2 text-right">{fmt(equipoT3.b - planilla.contrato)}</td></tr>
                <tr><td className="pr-2" title={`Planilla: certified to date (EQ ${fmt(planilla.eq)} + EE ${fmt(planilla.ee)}; previous ${fmt(planilla.anterior)}, this period ${fmt(planilla.cert)}). T₃: billable actual with the freight rule (whole project, no filters)`}>Certified / Billable</td>
                  <td className="px-2 text-right font-semibold">{fmt(planilla.acum)}</td><td className="px-2 text-right font-semibold">{fmt(equipoT3.a)}</td>
                  <td className={`px-2 text-right font-semibold ${equipoT3.a - planilla.acum < 0 ? 'text-red-600' : 'text-[#2B7F52]'}`}>{fmt(equipoT3.a - planilla.acum)}</td></tr>
                <tr className="text-[#5A6A74]"><td className="pr-2" title="T₃ actual cost of the equipment groups as executed and the part not yet billable (purchases without freight)">Executed (T₃)</td>
                  <td /><td className="px-2 text-right">{fmt(equipoT3.costoReal)}</td><td className="px-2 text-right text-[#8A6D00]" title="Executed not billable">{fmt(equipoT3.p)}</td></tr>
              </tbody>
            </table>
          ) : <div className="text-[#9AA6AD] mt-1">Load the Master with its «Sabana» sheet to compare with the Certification.</div>}
        </div>
        {hayFiltroGlobal && <div className="text-[10px] text-[#8A6D00] self-end">Phase / location filters of the top bar applied</div>}
      </div>

      {/* Tabla con gráfico, scroll horizontal común */}
      <div ref={scroller} onScroll={alDesplazar} className="flex-1 min-h-0 overflow-auto relative" id="p6-cf-tabla">
        <div style={{ width: anchoTotal }}>
          {/* Gráfico */}
          <div className="flex border-b border-[#D5DEE2]" style={{ height: AG }}>
            <div className="sticky left-0 z-[6] bg-white border-r border-[#D5DEE2] px-3 py-2 text-[10.5px] text-[#5A6A74] flex flex-col gap-1" style={{ width: ANCHO_IZQ, minWidth: ANCHO_IZQ }}>
              <div className="font-semibold text-[#14212A] flex items-center gap-2">Period ({ESCALAS.find(e => e[0] === aj.escala)![1].toLowerCase()}) and cumulative
                {perSel != null ? (
                  <span id="p6-cf-periodo-sel" className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#312E81] text-white font-semibold text-[10px]"
                    title="The table shows only the rows with an amount in this period. Click the bar again or ✕ to clear">
                    Filtered: {lim.etq[perSel]}
                    <button className="cursor-pointer hover:text-[#FFB4B4]" onClick={() => setPerSel(null)} title="Clear period filter">✕</button>
                  </span>
                ) : <span className="font-normal text-[#9AA6AD]">· click a bar to filter its period</span>}
              </div>
              <div className="flex items-center gap-1.5"><span className="w-3 h-2.5 bg-[#2B7F52]" />Actual (billed) per period</div>
              <div className="flex items-center gap-1.5"><span className="w-3 h-2.5 bg-[#F59E52]" />Remaining (forecast) per period</div>
              <div className="flex items-center gap-1.5"><span className="w-3 h-0 border-t-2 border-[#1F4E79]" />Cumulative Budgeted · {fmt(cumB[nP - 1] || 0)}</div>
              <div className="flex items-center gap-1.5"><span className="w-3 h-0 border-t-2 border-[#CD0000]" />Cumulative Actual + Remaining · {fmt(cumF[nP - 1] || 0)}</div>
              <div className="flex items-center gap-1.5"><span className="w-3 h-0 border-t-2 border-dashed border-[#14212A]" />Data Date</div>
              <div className="text-[9.5px] text-[#9AA6AD] mt-auto">Bars: max {fmt(maxBar)} / period · lines: max {fmt(maxCum)}</div>
            </div>
            <svg width={nP * CW} height={AG} className="block">
              {Array.from({ length: nP }, (_, k) => {
                const a = tot.per.a[k], r = tot.per.r[k];
                const x = k * CW + 14, w = CW - 28;
                return (
                  <g key={k} data-cf-barra={k} className="cursor-pointer" opacity={perSel != null && perSel !== k ? 0.35 : 1}
                    onClick={() => setPerSel(p => (p === k ? null : k))}>
                    <title>{`${lim.etq[k]} · click to filter this period\nBudgeted ${fmt(tot.per.b[k], 2)}\nActual ${fmt(a, 2)}\nRemaining ${fmt(r, 2)}\nCumulative Budgeted ${fmt(cumB[k], 2)}\nCumulative Act+Rem ${fmt(cumF[k], 2)}`}</title>
                    <rect x={k * CW} y={0} width={CW} height={AG} fill={k === perSel ? '#E0E3F5' : k === perDD ? '#FFF7D6' : 'transparent'}
                      stroke={k === perSel ? '#312E81' : 'none'} strokeWidth={k === perSel ? 1.5 : 0} />
                    {a > 0 && <rect x={x} y={yBar(a)} width={w} height={AG - PAD - yBar(a)} fill="#2B7F52" />}
                    {r > 0 && <rect x={x} y={yBar(a + r)} width={w} height={yBar(a) - yBar(a + r)} fill="#F59E52" />}
                  </g>
                );
              })}
              <path d={linea(cumB)} fill="none" stroke="#1F4E79" strokeWidth={2} />
              <path d={linea(cumF)} fill="none" stroke="#CD0000" strokeWidth={2} />
              {perDD >= 0 && (() => {
                const x = perDD * CW + ((m.fechaDatos - lim.t[perDD]) / (lim.t[perDD + 1] - lim.t[perDD])) * CW;
                return <line x1={x} x2={x} y1={0} y2={AG} stroke="#14212A" strokeDasharray="4 3" />;
              })()}
            </svg>
          </div>
          {/* Cabecera */}
          <div className="flex sticky top-0 z-[7] bg-[#ECECEC] border-b border-[#C3C3C3] text-[10.5px] font-semibold text-[#14212A]" style={{ height: 22 }}>
            <div className="sticky left-0 z-[8] flex bg-[#ECECEC] border-r border-[#C3C3C3]" style={{ width: ANCHO_IZQ }}>
              <div className="px-2 flex items-center" style={{ width: ANCHO_NOMBRE }}>{AGRUPAR.find(a => a[0] === aj.agrupar)![1]}</div>
              <div className="px-1 flex items-center" style={{ width: ANCHO_SERIE }}>Series</div>
              <div id="p6-cf-orden-tot" className={`px-1 flex items-center justify-end cursor-pointer hover:bg-white/70 ${ordenCol?.col === 'tot' ? 'text-[#312E81]' : ''}`} style={{ width: ANCHO_TOT }}
                onClick={() => clicOrden('tot')} title={`Sort by Total (${nombreSerieOrden}): highest first, lowest first, original order`}>Total{flechaOrden('tot')}</div>
              <div className="px-1 flex items-center justify-end" style={{ width: ANCHO_PEND }} title={`Executed not billable: actual cost of equipment purchases whose freight has not started and of installations in progress above the ${PI} % billed at their start`}>Not billable</div>
            </div>
            <div style={{ width: c0 * CW, minWidth: c0 * CW }} />
            {lim.etq.slice(c0, c1).map((e, j) => { const k = c0 + j; return (
              <div key={k} data-cf-periodo={k} onClick={() => clicOrden(k)} title={`Sort by ${e} (${nombreSerieOrden}${aj.acumulado ? ', cumulative' : ''}): highest first, lowest first, original order`}
                className={`flex items-center justify-center border-r border-[#D5DEE2] cursor-pointer hover:bg-white/70 ${perSel === k ? 'bg-[#312E81] text-white' : k === perDD ? 'bg-[#FFE9A8]' : ''} ${perSel != null && perSel !== k ? 'text-[#9AA6AD]' : ''} ${ordenCol?.col === k && perSel !== k ? 'text-[#312E81] bg-[#E0E3F5]' : ''}`} style={{ width: CW, minWidth: CW }}>{e}{flechaOrden(k)}</div>
            ); })}
            <div style={{ width: (nP - c1) * CW, minWidth: (nP - c1) * CW }} />
          </div>
          {/* Filas (solo las visibles; el resto, espaciadores de su misma altura) */}
          <div ref={cuerpoRef} style={{ height: filas.length * altoFila }}>
          <div style={{ height: f0 * altoFila }} />
          {filas.slice(f0, f1).map(fl => {
            const esNodo = fl.tipo === 'nodo';
            const n = esNodo ? fl.n : null;
            const datos = esNodo ? n! : datosAct(fl.i);
            const nivel = esNodo ? n!.nivel : fl.nivel;
            const key = esNodo ? `n${n!.key}` : `a${fl.i}`;
            const abierto = esNodo && abiertos.has(n!.key);
            const tieneHijos = esNodo && nivel >= 0 && (n!.hijos.size > 0 || n!.acts.length > 0);
            const fondo = !esNodo ? 'bg-white' : nivel < 0 ? 'bg-[#14212A] text-white' : nivel === 0 ? 'bg-[#DCE6F0]' : nivel === 1 ? 'bg-[#EEF3F8]' : 'bg-[#F7F9FB]';
            const etiqueta = esNodo ? n!.label : etqAct(fl.i);
            return (
              <div key={key} data-cf-fila={esNodo ? (nivel < 0 ? 'total' : 'grupo') : 'act'} className={`border-b border-[#E3E8EB] ${fondo}`} style={{ height: altoFila }}>
                {series.map(([s, l, , col], si) => {
                  const v = valores(datos, s);
                  const total = s === 'f' ? datos.tot.a + datos.tot.r : datos.tot[s as 'b' | 'a' | 'r'];
                  return (
                    <div key={s} className="flex text-[10.5px]" style={{ height: FILA }}>
                      <div className={`sticky left-0 z-[5] flex border-r border-[#D5DEE2] ${fondo}`} style={{ width: ANCHO_IZQ }}>
                        <div className="flex items-center overflow-hidden" style={{ width: ANCHO_NOMBRE, paddingLeft: 2 + Math.max(0, nivel) * 4 }}>
                          {si === 0 && (
                            <>
                              {tieneHijos ? (
                                <button className="w-4 h-4 flex items-center justify-center cursor-pointer shrink-0"
                                  onClick={() => setAbiertos(a => { const x = new Set(a); if (x.has(n!.key)) x.delete(n!.key); else x.add(n!.key); return x; })}>
                                  {abierto ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                                </button>
                              ) : <span className={esNodo ? "w-4 shrink-0" : "w-0.5 shrink-0"} />}
                              <span className={`truncate ${esNodo ? 'font-semibold' : ''}`} title={etiqueta}>{etiqueta}</span>
                              {!esNodo && aj.regla && fletesFam.has(fl.i) && <span className="ml-1 text-[9px] px-1 rounded bg-[#FFF2C2] text-[#8A6D00] shrink-0" title="Freight row: bills its own 20 % plus the purchase (.D) 60 % on the day the freight starts">80 %</span>}
                              {!esNodo && aj.regla && flujo?.instalaciones.has(fl.i) && <span className="ml-1 text-[9px] px-1 rounded bg-[#E3F1EA] text-[#2B7F52] shrink-0" title={`Equipment installation: ${PI} % billed on the start day, ${PF} % on the finish day`}>{PI}/{PF}</span>}
                              {!esNodo && aj.regla && aj.remCert && certPorAct.has(fl.i) && <span className="ml-1 text-[9px] px-1 rounded bg-[#E0E3F5] text-[#312E81] shrink-0" title="Certified so far in the Planillas (cumulative ÷ contract); the Remaining is what is not yet certified">cert {Math.round((certPorAct.get(fl.i) || 0) * 100)} %</span>}
                              {!esNodo && aj.regla && flujo?.familias.has(fl.i) && <span className="ml-1 text-[9px] px-1 rounded bg-[#EEF0F2] text-[#5A6A74] shrink-0" title="Purchase: billed in its freight (.E) row">→ freight</span>}
                            </>
                          )}
                        </div>
                        <div className="flex items-center gap-1 px-1" style={{ width: ANCHO_SERIE }}><span className="w-2 h-2 rounded-sm shrink-0" style={{ background: col }} />{l}</div>
                        <div className="flex items-center justify-end px-1 font-semibold" style={{ width: ANCHO_TOT }} title={fmt(total, 2)}>{fmt(total)}</div>
                        <div className="flex items-center justify-end px-1 text-[#8A6D00]" style={{ width: ANCHO_PEND }} title={datos.tot.p ? fmt(datos.tot.p, 2) : ''}>{si === 0 && Math.abs(datos.tot.p) >= 0.005 ? fmt(datos.tot.p) : ''}</div>
                      </div>
                      <div style={{ width: c0 * CW, minWidth: c0 * CW }} />
                      {Array.from(v.subarray(c0, c1), (x0, j) => { const k = c0 + j; const x = perSel == null || perSel === k ? x0 : 0; return (
                        <div key={k} className={`flex items-center justify-end px-1 border-r border-[#EEF0F2] ${perSel === k ? 'bg-[#E0E3F5]/70 font-semibold' : perSel != null ? 'bg-[#F4F5F7]/60' : k === perDD ? 'bg-[#FFF7D6]/60' : ''} ${nivel < 0 && esNodo ? 'text-white' : ''}`}
                          style={{ width: CW, minWidth: CW, color: nivel < 0 && esNodo ? undefined : Math.abs(x) >= 0.005 ? col : '#C3C3C3' }} title={`${lim.etq[k]} · ${l}: ${fmt(x, 2)}`}>
                          {Math.abs(x) >= 0.005 ? fmt(x) : ''}
                        </div>
                      ); })}
                    </div>
                  );
                })}
              </div>
            );
          })}
          </div>
        </div>
      </div>
    </div>
  );
};
