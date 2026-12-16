/**
 * Visor de T₃ en la pestaña Cronograma (decisión del 10-dic-2026, sustituye al Gantt del Master):
 * la jerarquía WBS del XER de T₃ guardado en la nube con Start / Finish y el Gantt, con el mismo aspecto que T₃
 * (colores de banda de la WBS, barras real / restante / crítica, barra resumen negra con triángulos, línea base,
 * fecha de datos y Must Finish By). Solo consulta: no cambia nada.
 */
import React from 'react';
import { ChevronDown, ChevronRight, Filter, RefreshCw, Search, X } from 'lucide-react';
import { DialogoFiltros } from './p6/filtrosP6';
import { FILTROS_DEF, ID_M3_ONLY, escribirFiltros, leerFiltros, pasaFiltro, type FiltroP6, type SeleccionFiltros } from '../utils/p6/filtrosP6';
import { crearFiltroVisor } from '../utils/p6/filtroVisor';
import { listaWbs } from '../utils/p6/edicion';
import { cargarVisorT3, esHitoT3, filtrarVisor, type ActT3, type NodoT3, type TramoT3, type VisorT3 } from '../utils/p6/visorT3';

const FILA = 22;
/** Alto de la cabecera (títulos de columna / años y meses). */
const ENC = 34;
const COLS = [
  { id: 'id', titulo: 'Activity ID', ancho: 120 },
  { id: 'nombre', titulo: 'Activity Name', ancho: 262 },
  { id: 'ini', titulo: 'Start', ancho: 78, der: true },
  { id: 'fin', titulo: 'Finish', ancho: 78, der: true },
] as const;
const ANCHO_IZQ = COLS.reduce((a, c) => a + c.ancho, 0);
/** Ancho de la etiqueta de banda (Activity ID + Activity Name). */
const ANCHO_ETQ = COLS[0].ancho + COLS[1].ancho;
const MESES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Colores [fondo, texto] de las bandas por nivel: los de la WBS de T₃ (Group & Sort por defecto). */
const BANDAS: [string, string][] = [['#1F7CC4', '#FFFFFF'], ['#7CF27C', '#14212A'], ['#FFFF66', '#14212A'], ['#2B2BD9', '#FFFFFF'], ['#9FE7FF', '#14212A'], ['#FFB8E1', '#14212A'], ['#D9C8FF', '#14212A'], ['#FFD8A8', '#14212A']];
const banda = (nivel: number) => (nivel < BANDAS.length ? BANDAS[nivel] : BANDAS[4 + ((nivel - 4) % 4)]);
const esOscuro = (hex: string) => {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map(k => parseInt(h.slice(k, k + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5;
};
const ESCALAS: [number, string][] = [[0.4, 'Years'], [1, 'Quarters'], [3, 'Months'], [8, 'Weeks']];
/** Hueco a la derecha del fin de cada barra para la etiqueta con su fecha de fin (px). */
const ETQ_FIN = 62;

/** dd-MMM-yy como T₃ (minutos «ingenuos» del XER, en UTC). */
const fCorta = (t: number | null | undefined) => {
  if (t == null || !isFinite(t)) return '';
  const d = new Date(t * 60000);
  return `${String(d.getUTCDate()).padStart(2, '0')}-${MESES[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`;
};
/** dd-mm-yy, como la etiqueta de fin de las barras de T₃. */
const fNum = (t: number | null | undefined) => {
  if (t == null || !isFinite(t)) return '';
  const d = new Date(t * 60000);
  return `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCFullYear()).slice(2)}`;
};
const hora = (t: number) => new Date(t * 60000).toISOString().slice(11, 16);
/** Tramos en píxeles: se juntan los huecos de menos de 3 px (fines de semana…). */
function tramosPx(t: TramoT3[], xDe: (min: number) => number): TramoT3[] {
  const r: TramoT3[] = [];
  for (const [a, b, roja] of t) {
    const xa = xDe(a), xb = xDe(b), u = r[r.length - 1];
    if (u && xa - u[1] < 3) { u[1] = Math.max(u[1], xb); u[2] = u[2] || roja; } else r.push([xa, xb, roja]);
  }
  return r;
}
const leerLS = <T,>(k: string, def: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : def; } catch { return def; } };

type Fila = { tipo: 'wbs'; nodo: NodoT3 } | { tipo: 'act'; a: ActT3; nivel: number };

export interface PropsVisorT3 {
  /** Activity ID de las partidas elegidas en las tarjetas de arriba (Estado / Tipología); null = sin filtro. */
  filtroIds?: Set<string> | null;
  /** Texto de lo elegido en las tarjetas, p. ej. «En Curso · Obra Civil». */
  etiquetaFiltro?: string;
  onQuitarFiltro?: () => void;
}

export const VisorGanttT3: React.FC<PropsVisorT3> = ({ filtroIds = null, etiquetaFiltro = '', onQuitarFiltro }) => {
  const [visor, setVisor] = React.useState<VisorT3 | null>(null);
  const [cargando, setCargando] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  /** Por defecto Months (3 px/día) desde la fecha de datos (decisión del 10-dic-2026). */
  const [pxFijo, setPxFijo] = React.useState<number>(() => leerLS('cronograma.t3.escala', 3));
  /** «Fit»: los meses se ajustan para que todo el proyecto quepa en el ancho visible (sin hueco a la derecha). */
  const [ajustar, setAjustar] = React.useState<boolean>(() => leerLS('cronograma.t3.fit', false));
  const [anchoVista, setAnchoVista] = React.useState(1200);
  const [verLB, setVerLB] = React.useState<boolean>(() => leerLS('cronograma.t3.lb', true));
  const [abiertos, setAbiertos] = React.useState<Set<string>>(new Set());
  const [busqueda, setBusqueda] = React.useState('');
  const [borrador, setBorrador] = React.useState('');
  const [scrollTop, setScrollTop] = React.useState(0);
  const [altoVista, setAltoVista] = React.useState(600);
  const scroller = React.useRef<HTMLDivElement>(null);
  const centrado = React.useRef(false);
  /** Al abrir y al pulsar una escala, la fecha de datos va al borde izquierdo del Gantt. */
  const anclar = React.useRef(true);

  React.useEffect(() => { try { localStorage.setItem('cronograma.t3.escala', JSON.stringify(pxFijo)); localStorage.setItem('cronograma.t3.fit', JSON.stringify(ajustar)); localStorage.setItem('cronograma.t3.lb', JSON.stringify(verLB)); } catch { /* sin almacenamiento */ } }, [pxFijo, ajustar, verLB]);

  const leer = React.useCallback((recargar = false) => {
    setCargando(true); setError(null);
    cargarVisorT3(recargar)
      .then(v => {
        setVisor(v);
        if (!v) setError('No hay un XER de T₃ guardado en la nube.');
        else setAbiertos(prev => (prev.size && recargar ? prev : new Set(v.raices.map(r => r.id))));
      })
      .catch(e => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setCargando(false));
  }, []);
  React.useEffect(() => { leer(false); }, [leer]);

  // Ventana «Filters» de T₃ (decisión del 11-dic-2026): los mismos filtros del usuario (`/api/prefs/p6_filtros`)
  // y predeterminados, con los mismos campos (Activity ID, SubC y demás campos de usuario, fechas, holguras…)
  const [filtrosP6, setFiltrosP6] = React.useState<FiltroP6[]>([]);
  const [selFiltros, setSelFiltros] = React.useState<SeleccionFiltros>(() => leerLS('cronograma.t3.filtros', { sel: [], modo: 'todas' } as SeleccionFiltros));
  const [verFiltros, setVerFiltros] = React.useState(false);
  React.useEffect(() => { leerFiltros().then(setFiltrosP6).catch(() => { /* sin filtros guardados */ }); }, []);
  React.useEffect(() => { try { localStorage.setItem('cronograma.t3.filtros', JSON.stringify(selFiltros)); } catch { /* sin almacenamiento */ } }, [selFiltros]);
  const fv = React.useMemo(() => (visor ? crearFiltroVisor(visor.m, visor.wbs, visor.lb) : null), [visor]);
  const wbsFiltros = React.useMemo(() => (verFiltros && visor ? listaWbs(visor.m) : undefined), [verFiltros, visor]);
  const filtroPorNombre = React.useCallback((n: string) => filtrosP6.find(f => f.nombre === n) ?? FILTROS_DEF.find(f => f.nombre === n) ?? null, [filtrosP6]);
  const filtrosAplicados = React.useMemo(() => selFiltros.sel.filter(n => n !== ID_M3_ONLY).map(filtroPorNombre).filter((f): f is FiltroP6 => !!f), [selFiltros, filtroPorNombre]);
  const pasaSeleccion = React.useCallback((fs: FiltroP6[], modo: SeleccionFiltros['modo'], i: number) => {
    if (!fs.length || !fv) return true;
    const valor = (c: string) => fv.valor(c, i);
    return modo === 'alguna' ? fs.some(f => pasaFiltro(f, valor, fv.tipo)) : fs.every(f => pasaFiltro(f, valor, fv.tipo));
  }, [fv]);
  const hayFiltros = filtrosAplicados.length > 0;

  // Búsqueda (solo con Enter): Activity ID o nombre, «contiene», varios separados por coma = cualquiera
  const terminos = React.useMemo(() => busqueda.split(',').map(s => s.trim().toLowerCase()).filter(Boolean), [busqueda]);
  const raices = React.useMemo(() => {
    if (!visor) return [] as NodoT3[];
    if (!terminos.length && !filtroIds && !hayFiltros) return visor.raices;
    return filtrarVisor(visor, a => (!filtroIds || filtroIds.has(a.cod))
      && (!terminos.length || terminos.some(q => a.cod.toLowerCase().includes(q) || a.nombre.toLowerCase().includes(q)))
      && (!hayFiltros || pasaSeleccion(filtrosAplicados, selFiltros.modo, a.i)));
  }, [visor, terminos, filtroIds, hayFiltros, pasaSeleccion, filtrosAplicados, selFiltros.modo]);
  const nVisibles = React.useMemo(() => raices.reduce((a, r) => a + r.n, 0), [raices]);
  // Cuántas de las partidas de las tarjetas están en T₃ (el Master puede tener rubros que aún no están)
  const enT3 = React.useMemo(() => {
    if (!visor || !filtroIds) return 0;
    let k = 0;
    const ver = (n: NodoT3) => { for (const a of n.tareas) if (filtroIds.has(a.cod)) k++; n.hijos.forEach(ver); };
    visor.raices.forEach(ver);
    return k;
  }, [visor, filtroIds]);
  // Al cambiar el filtro de las tarjetas, la jerarquía queda plegada (raíz y primer nivel), como en T₃
  React.useEffect(() => {
    if (visor) setAbiertos(new Set(visor.raices.map(r => r.id)));
  }, [filtroIds, visor, selFiltros]);
  const filtrando = terminos.length > 0;
  const nMax = React.useMemo(() => {
    let mx = 0;
    const ver = (n: NodoT3) => { mx = Math.max(mx, n.nivel); n.hijos.forEach(ver); };
    raices.forEach(ver);
    return mx;
  }, [raices]);

  // Filas visibles: primero las actividades propias del WBS y después los sub-WBS (como T₃); buscando, todo desplegado
  const filas = React.useMemo(() => {
    const out: Fila[] = [];
    const recorrer = (n: NodoT3) => {
      out.push({ tipo: 'wbs', nodo: n });
      if (!filtrando && !abiertos.has(n.id)) return;
      for (const a of n.tareas) out.push({ tipo: 'act', a, nivel: n.nivel + 1 });
      n.hijos.forEach(recorrer);
    };
    raices.forEach(recorrer);
    return out;
  }, [raices, abiertos, filtrando]);

  const ponerNivel = (k: number) => {
    const s = new Set<string>();
    const ver = (n: NodoT3) => { if (n.nivel < k) { s.add(n.id); n.hijos.forEach(ver); } };
    raices.forEach(ver);
    setAbiertos(s);
  };
  const alternar = (id: string) => setAbiertos(prev => { const s = new Set(prev); if (s.has(id)) s.delete(id); else s.add(id); return s; });

  // ── Escala del Gantt ──
  const rango = React.useMemo(() => {
    let ini = Infinity, fin = -Infinity;
    for (const r of visor?.raices ?? []) {
      if (r.ini != null && r.ini < ini) ini = r.ini;
      if (r.fin != null && r.fin > fin) fin = r.fin;
    }
    if (!isFinite(ini)) { ini = Date.UTC(2024, 0, 1) / 60000; fin = ini + 365 * 1440; }
    const d0 = new Date(ini * 60000);
    const desde = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), 1) / 60000;
    return { desde, fin };
  }, [visor]);
  // Ancho visible del Gantt (sin la tabla ni la barra de desplazamiento vertical)
  const anchoUtil = Math.max(300, anchoVista - ANCHO_IZQ);
  const px = ajustar ? Math.min(40, Math.max(0.05, (anchoUtil - ETQ_FIN) / Math.max(1, (rango.fin - rango.desde) / 1440))) : pxFijo;
  const setPx = (v: number) => { setAjustar(false); setPxFijo(v); };
  const xDe = (t: number) => ((t - rango.desde) / 1440) * px;
  // Hasta el fin del proyecto más el hueco de su etiqueta de fecha; nunca más estrecho que lo visible
  const anchoGantt = Math.max(anchoUtil, xDe(rango.fin) + ETQ_FIN);
  const hastaVis = rango.desde + (anchoGantt / px) * 1440;
  const meses = React.useMemo(() => {
    const out: { t: number; etq: string; anio: number; mes: number }[] = [];
    const d = new Date(rango.desde * 60000);
    let y = d.getUTCFullYear(), mo = d.getUTCMonth();
    for (;;) {
      const t = Date.UTC(y, mo, 1) / 60000;
      if (t > hastaVis) break;
      out.push({ t, etq: MESES[mo], anio: y, mes: mo });
      mo++; if (mo > 11) { mo = 0; y++; }
    }
    return out;
  }, [rango, hastaVis]);
  const bandaEscala = px >= 8 ? 8 : px >= 3 ? 3 : px >= 1 ? 1 : 0.4;

  // Al abrir y al cambiar de escala: que se vea la fecha de datos
  React.useEffect(() => {
    const el = scroller.current;
    if (!el || !visor) return;
    setAltoVista(el.clientHeight);
    const x = ANCHO_IZQ + xDe(visor.fechaDatos);
    if (anclar.current) { el.scrollLeft = Math.max(0, x - ANCHO_IZQ - 6); anclar.current = false; centrado.current = true; return; }
    if (!centrado.current || x < el.scrollLeft + ANCHO_IZQ + 40 || x > el.scrollLeft + el.clientWidth - 60) el.scrollLeft = Math.max(0, x - ANCHO_IZQ - (el.clientWidth - ANCHO_IZQ) / 2);
    centrado.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visor, px, ajustar]);
  React.useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const medir = () => { setAltoVista(el.clientHeight); setAnchoVista(el.clientWidth); };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [visor]);

  // Ancho de los meses a mano: arrastrar la cabecera de meses (izquierda estrecha, derecha ensancha)
  const empezarEscala = (e: React.MouseEvent) => {
    const x0 = e.clientX, p0 = px;
    const mover = (ev: MouseEvent) => setPx(Math.min(40, Math.max(0.05, p0 * Math.exp((ev.clientX - x0) / 200))));
    const soltar = () => { window.removeEventListener('mousemove', mover); window.removeEventListener('mouseup', soltar); };
    window.addEventListener('mousemove', mover);
    window.addEventListener('mouseup', soltar);
  };

  const desdeFila = Math.max(0, Math.floor(scrollTop / FILA) - 10);
  const hastaFila = Math.min(filas.length, Math.ceil((scrollTop + altoVista) / FILA) + 10);
  const raiz = raices[0];
  const dd = visor?.fechaDatos ?? null;

  return (
    <div id="gantt-card-container" className="bg-white border border-[#D5DEE2] rounded-xl shadow-sm overflow-hidden mb-4">
      {/* Barra */}
      <div id="gantt-controls-toolbar" className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-[#D5DEE2] bg-[#F5F8F9] text-[11px] text-[#14212A]">
        <div className="font-bold text-[13px] text-[#1E1B4B] mr-1">Cronograma · T<sub>3</sub> <span className="font-semibold text-[11px] text-[#5A6A74]">WBS</span></div>
        <button id="btn-gantt-t3-recargar" onClick={() => leer(true)} disabled={cargando} title="Volver a leer el cronograma de T₃ guardado en la nube"
          className="flex items-center gap-1 px-2 py-0.5 rounded border border-[#C9CDEB] bg-white hover:bg-[#EEF0FB] text-[#312E81] disabled:opacity-50 cursor-pointer">
          <RefreshCw className={`w-3 h-3 ${cargando ? 'animate-spin' : ''}`} /> {cargando ? 'Leyendo…' : 'Recargar'}
        </button>
        <div className="flex items-center gap-0.5 ml-2" id="gantt-t3-niveles">
          <span className="text-[#5A6A74] mr-1">Niveles</span>
          {Array.from({ length: Math.min(nMax, 6) }, (_, k) => k + 1).map(k => (
            <button key={k} data-gantt-t3-nivel={k} onClick={() => ponerNivel(k)} disabled={filtrando}
              className="w-6 py-0.5 rounded border border-[#D5DEE2] bg-white hover:bg-[#EEF0FB] disabled:opacity-40 cursor-pointer">{k}</button>
          ))}
          <button data-gantt-t3-nivel="todo" onClick={() => ponerNivel(99)} disabled={filtrando}
            className="px-1.5 py-0.5 rounded border border-[#D5DEE2] bg-white hover:bg-[#EEF0FB] disabled:opacity-40 cursor-pointer">Todo</button>
        </div>
        <div className="relative flex items-center ml-2">
          <Search className="w-3 h-3 absolute left-1.5 text-[#7A868D]" />
          <input id="gantt-t3-buscar" value={borrador} onChange={e => setBorrador(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') setBusqueda(borrador); else if (e.key === 'Escape') setBorrador(busqueda); }}
            placeholder="Activity ID o nombre + Enter"
            title="Buscar por Activity ID o nombre (contiene; varios separados por coma). Se aplica al pulsar Enter."
            className={`pl-5 pr-5 py-0.5 w-52 rounded border text-[11px] outline-none ${borrador !== busqueda ? 'border-amber-400 bg-amber-50' : busqueda ? 'border-[#312E81] bg-[#EEF0FB]' : 'border-[#D5DEE2] bg-white'}`} />
          {(busqueda || borrador) && (
            <button id="gantt-t3-buscar-quitar" onClick={() => { setBorrador(''); setBusqueda(''); }} className="absolute right-1 text-[#7A868D] hover:text-[#14212A] cursor-pointer"><X className="w-3 h-3" /></button>
          )}
        </div>
        {filtroIds && (
          <div id="gantt-t3-filtro-tarjetas" className="flex items-center gap-1.5 ml-2 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-400 text-[10.5px] text-[#14212A]"
            title="Filtro de las tarjetas Estado de Actividades / Tipología, enlazado por Activity ID">
            <span className="font-semibold">Tarjetas: {etiquetaFiltro}</span>
            <span className="text-[#5A6A74]">· {enT3.toLocaleString('es-ES')} de {filtroIds.size.toLocaleString('es-ES')} en T₃</span>
            {onQuitarFiltro && (
              <button id="gantt-t3-filtro-tarjetas-quitar" onClick={onQuitarFiltro} className="text-[#7A868D] hover:text-[#14212A] cursor-pointer" title="Quitar el filtro de las tarjetas"><X className="w-3 h-3" /></button>
            )}
          </div>
        )}
        <button id="gantt-t3-filtros" onClick={() => setVerFiltros(true)} disabled={!fv}
          title="Filters, como en T₃: los mismos filtros guardados y predeterminados, por Activity ID, Subcontractor (11.SubC) y demás campos de usuario, status, fechas, holguras…"
          className={`flex items-center gap-1 ml-2 px-2 py-0.5 rounded border cursor-pointer disabled:opacity-50 ${hayFiltros ? 'border-amber-400 bg-amber-100 text-[#14212A] font-semibold' : 'border-[#C9CDEB] bg-white hover:bg-[#EEF0FB] text-[#312E81]'}`}>
          <Filter className="w-3 h-3" /> Filters
        </button>
        {hayFiltros && (
          <div id="gantt-t3-filtros-activos" className="flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-400 text-[10.5px] text-[#14212A]"
            title={filtrosAplicados.map(f => f.nombre).join(selFiltros.modo === 'alguna' ? ' OR ' : ' AND ')}>
            <span className="font-semibold max-w-[260px] truncate">{filtrosAplicados.map(f => f.nombre).join(selFiltros.modo === 'alguna' ? ' · o · ' : ' · ')}</span>
            <span className="text-[#5A6A74]">· {nVisibles.toLocaleString('es-ES')} de {(visor?.nActividades ?? 0).toLocaleString('es-ES')}</span>
            <button id="gantt-t3-filtros-quitar" onClick={() => setSelFiltros({ sel: [], modo: 'todas' })} className="text-[#7A868D] hover:text-[#14212A] cursor-pointer" title="Quitar los filtros"><X className="w-3 h-3" /></button>
          </div>
        )}
        <label className="flex items-center gap-1 ml-2 cursor-pointer select-none">
          <input id="gantt-t3-lb" type="checkbox" checked={verLB} onChange={e => setVerLB(e.target.checked)} /> Baseline
        </label>
        <div className="ml-auto flex items-center gap-1 text-[#5A6A74]">
          Timescale
          <button data-gantt-t3-escala="Fit" onClick={() => { anclar.current = true; setAjustar(true); }} title="Todo el proyecto en el ancho visible"
            className={`px-2 py-0.5 rounded cursor-pointer ${ajustar ? 'bg-[#312E81] text-white' : 'hover:bg-white'}`}>Fit</button>
          {ESCALAS.map(([v, l]) => (
            <button key={l} data-gantt-t3-escala={l} onClick={() => { anclar.current = true; setPx(v); }}
              className={`px-2 py-0.5 rounded cursor-pointer ${!ajustar && px === v ? 'bg-[#312E81] text-white' : !ajustar && bandaEscala === v ? 'bg-[#EEF0FB] text-[#312E81] ring-1 ring-[#C9CDEB]' : 'hover:bg-white'}`}>{l}</button>
          ))}
        </div>
      </div>

      {!visor ? (
        <div className="h-40 flex items-center justify-center text-[12px] text-[#5A6A74]">
          {error ? <span className="text-[#B30000]">{error}</span> : 'Leyendo el cronograma de T₃…'}
        </div>
      ) : (
        <div ref={scroller} id="gantt-t3" onScroll={e => setScrollTop((e.target as HTMLDivElement).scrollTop)}
          className="overflow-auto bg-white relative" style={{ maxHeight: 'min(72vh, 760px)' }}>
          <div style={{ width: ANCHO_IZQ + anchoGantt, height: filas.length * FILA + ENC, position: 'relative' }}>
            {/* Encabezado */}
            <div className="sticky top-0 z-20 flex bg-[#F5F8F9] border-b border-[#D5DEE2] text-[10px] font-semibold text-[#5A6A74]" style={{ height: ENC }}>
              <div className="sticky left-0 z-30 flex items-end pb-1 bg-[#F5F8F9] border-r border-[#9AA6AD]" style={{ width: ANCHO_IZQ }}>
                {COLS.map(c => (
                  <div key={c.id} className={`shrink-0 px-1 pr-2 truncate ${'der' in c && c.der ? 'text-right' : ''} ${c.id === 'id' ? 'pl-2' : ''}`} style={{ width: c.ancho }}>{c.titulo}</div>
                ))}
              </div>
              <div id="gantt-t3-meses" className="relative cursor-ew-resize select-none" style={{ width: anchoGantt }} onMouseDown={empezarEscala}
                title={`Arrastrar a la izquierda / derecha para estrechar / ensanchar los meses (${Math.round(px * 30.4)} px por mes)`}>
                {meses.map(mo => (mo.mes === 0 || mo === meses[0]) && (
                  <div key={`a${mo.t}`} className="absolute top-1 text-[10px] font-bold text-[#14212A]" style={{ left: xDe(mo.t) + 2 }}>{mo.anio}</div>
                ))}
                {meses.map(mo => (
                  <div key={mo.t} className="absolute bottom-0 h-3.5 border-l border-[#D5DEE2] text-[9px] pl-0.5 text-[#5A6A74]" style={{ left: xDe(mo.t) }}>
                    {px * 30.4 >= 20 || (px * 91 >= 20 && mo.mes % 3 === 0) ? mo.etq : ''}
                  </div>
                ))}
              </div>
            </div>
            {/* Fecha de datos y Must Finish By */}
            {dd != null && <div id="gantt-t3-fecha-datos" className="absolute z-10 w-0.5 bg-[#CD0000]/70 pointer-events-none" style={{ left: ANCHO_IZQ + xDe(dd), top: ENC, height: filas.length * FILA }} title={`Data Date ${fCorta(dd)}`} />}
            {visor.finProyecto != null && (
              <div id="gantt-t3-mfb" className="absolute z-10 pointer-events-none border-l-2 border-dashed border-[#7C3AED]/80" style={{ left: ANCHO_IZQ + xDe(visor.finProyecto), top: ENC, height: filas.length * FILA }} title={`Must Finish By ${fCorta(visor.finProyecto)}`} />
            )}
            {/* Filas */}
            {filas.slice(desdeFila, hastaFila).map((fl, k) => {
              const top = ENC + (desdeFila + k) * FILA;
              if (fl.tipo === 'wbs') {
                const n = fl.nodo;
                const abierto = filtrando || abiertos.has(n.id);
                const [fondo, texto] = banda(n.nivel);
                const claro = !esOscuro(fondo);
                const x0 = n.ini != null ? ANCHO_IZQ + xDe(n.ini) : null, x1 = n.fin != null ? ANCHO_IZQ + xDe(n.fin) : null;
                const tri = (x: number) => <div className="absolute" style={{ left: x - 4, top: 9, borderLeft: '4px solid transparent', borderRight: '4px solid transparent', borderTop: '6px solid #14212A' }} />;
                return (
                  <div key={`w${n.id}`} data-gantt-t3-banda={n.codCompleto} className="absolute flex text-[11px] font-bold cursor-pointer bg-white border-b border-[#E6EAEC]"
                    style={{ top, height: FILA, width: ANCHO_IZQ + anchoGantt }} onClick={() => !filtrando && alternar(n.id)}>
                    <div className="sticky left-0 z-[5] flex items-center border-r border-[#9AA6AD]" style={{ width: ANCHO_IZQ, background: fondo, color: texto }}>
                      <div className="flex items-center gap-1 min-w-0 shrink-0 pr-1" style={{ paddingLeft: 4 + n.nivel * 4, width: ANCHO_ETQ }}>
                        {abierto ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
                        <span className="truncate" title={`${n.codCompleto} · ${n.nombre}`}><span className={claro ? 'opacity-70' : 'opacity-80'}>{n.codCompleto}</span>&nbsp; {n.nombre}</span>
                        <span className={`text-[9.5px] font-normal shrink-0 ${claro ? 'opacity-70' : 'opacity-80'}`}>({n.n})</span>
                        {n.criticas > 0 && <span className={`ml-auto shrink-0 text-[10px] font-semibold ${claro ? 'text-[#B30000]' : 'text-[#FFD2D2]'}`}>{n.criticas} critical</span>}
                      </div>
                      <div data-col="ini" className="px-1 shrink-0 truncate text-right" style={{ width: COLS[2].ancho }}>{fCorta(n.ini)}</div>
                      <div data-col="fin" className="px-1 shrink-0 truncate text-right" style={{ width: COLS[3].ancho }}>{fCorta(n.fin)}</div>
                    </div>
                    {x0 != null && x1 != null && (
                      <>
                        {verLB && n.lbIni != null && n.lbFin != null && (
                          <div className="absolute h-[3px] bg-[#E3B505]" style={{ left: ANCHO_IZQ + xDe(n.lbIni), width: Math.max(2, xDe(n.lbFin) - xDe(n.lbIni)), top: 17 }}
                            title={`Baseline: ${fCorta(n.lbIni)} → ${fCorta(n.lbFin)}`} />
                        )}
                        {/* Barra resumen (negra, con puntas); plegada, solo donde hay actividades */}
                        {abierto
                          ? <div className="absolute h-1 bg-[#14212A]" style={{ left: x0, width: Math.max(2, x1 - x0), top: 7 }} />
                          : tramosPx(n.tramos, xDe).map(([a, b]) => <div key={`t${a}`} className="absolute h-1 bg-[#14212A]" style={{ left: ANCHO_IZQ + a, width: Math.max(2, b - a), top: 7 }} />)}
                        {tri(x0)}{tri(x1)}
                        <div data-gantt-t3-fin className="absolute text-[10px] font-semibold text-[#14212A] whitespace-nowrap pointer-events-none" style={{ left: x1 + 7, top: 4 }}>{fNum(n.fin)}</div>
                        {!abierto && tramosPx(n.tReal, xDe).map(([a, b]) => (
                          <div key={`r${a}`} className="absolute h-2.5 bg-[#1F4FE0]" style={{ left: ANCHO_IZQ + a, width: Math.max(2, b - a), top: 6 }} />
                        ))}
                        {!abierto && tramosPx(n.tRest, xDe).map(([a, b, roja]) => (
                          <div key={`s${a}`} className={`absolute h-2.5 ${roja ? 'bg-[#E8211B]' : 'bg-[#2B7F52]'}`} style={{ left: ANCHO_IZQ + a, width: Math.max(2, b - a), top: 6 }} />
                        ))}
                      </>
                    )}
                  </div>
                );
              }
              const a = fl.a;
              const hito = esHitoT3(a.tipo);
              const lb = verLB ? a.lb : null;
              const yB = verLB ? 3 : 6;
              const tituloLB = lb ? ` · Baseline ${fCorta(lb[0])} → ${fCorta(lb[1])}` : '';
              const tfDias = a.tf == null ? null : Math.round(a.tf / a.hd);
              const titulo = `${a.cod} · ${a.nombre}\n${fCorta(a.ini)}${a.iniA ? ' A' : ''} → ${fCorta(a.fin)}${a.finA ? ' A' : ''}${tfDias != null ? ` · Total Float ${tfDias} d` : ''}${tituloLB}`;
              return (
                <div key={`a${a.cod}${desdeFila + k}`} data-gantt-t3-act={a.cod} className="absolute flex text-[11px] border-b border-[#F0F2F4] bg-white hover:bg-[#F7F9FA]"
                  style={{ top, height: FILA, width: ANCHO_IZQ + anchoGantt }}>
                  <div className="sticky left-0 z-[5] flex items-center border-r border-[#D5DEE2] bg-white" style={{ width: ANCHO_IZQ }}>
                    <div className="px-2 font-mono text-[10px] truncate shrink-0" style={{ width: COLS[0].ancho, paddingLeft: 4 }} title={a.cod}>{a.cod}</div>
                    <div className="px-1 truncate shrink-0" style={{ width: COLS[1].ancho }} title={a.nombre}>{a.nombre}</div>
                    <div data-col="ini" className="px-1 truncate shrink-0 text-right" style={{ width: COLS[2].ancho }}>{fCorta(a.ini)}{a.iniA ? ' A' : ''}</div>
                    <div data-col="fin" className="px-1 truncate shrink-0 text-right" style={{ width: COLS[3].ancho }}>{fCorta(a.fin)}{a.finA ? ' A' : ''}</div>
                  </div>
                  {lb && (hito ? (
                    <div className="absolute w-2 h-2 rotate-45 bg-[#E3B505] border border-[#9C7C00]" style={{ left: ANCHO_IZQ + xDe(a.tipo === 'TT_FinMile' ? lb[1] : lb[0]) - 4, top: 13 }} title={`Baseline ${fCorta(lb[1])}`} />
                  ) : (
                    <div className="absolute h-[5px] bg-[#E3B505] rounded-sm" style={{ left: ANCHO_IZQ + xDe(lb[0]), width: Math.max(2, xDe(lb[1]) - xDe(lb[0])), top: 15 }} title={`Baseline ${fCorta(lb[0])} → ${fCorta(lb[1])}`} />
                  ))}
                  {hito ? (
                    a.ini != null && <div className="absolute w-2.5 h-2.5 rotate-45" style={{ left: ANCHO_IZQ + xDe(a.ini) - 5, top: yB, background: a.estado === 'TK_Complete' ? '#2C67A6' : a.critica ? '#CD0000' : '#14212A' }} title={titulo} />
                  ) : (
                    <>
                      {a.iniA && a.ini != null && dd != null && (
                        <div className="absolute h-2.5 bg-[#2C67A6] rounded-sm" title={`Actual · ${titulo}`}
                          style={{ left: ANCHO_IZQ + xDe(a.ini), width: Math.max(2, xDe(a.estado === 'TK_Complete' ? a.fin ?? a.ini : dd) - xDe(a.ini)), top: yB }} />
                      )}
                      {a.estado !== 'TK_Complete' && (a.resto ?? a.ini) != null && a.fin != null && (
                        <div className={`absolute h-2.5 rounded-sm ${a.critica ? 'bg-[#CD0000]' : 'bg-[#2B7F52]'}`} title={`Remaining · ${titulo}`}
                          style={{ left: ANCHO_IZQ + xDe((a.resto ?? a.ini)!), width: Math.max(2, xDe(a.fin) - xDe((a.resto ?? a.ini)!)), top: yB }} />
                      )}
                    </>
                  )}
                  {a.fin != null && (hito ? a.ini != null : true) && (
                    <div data-gantt-t3-fin className="absolute text-[10px] text-[#14212A] whitespace-nowrap pointer-events-none"
                      style={{ left: ANCHO_IZQ + (hito ? xDe(a.ini!) + 8 : xDe(a.fin) + 5), top: yB - 2 }}>{fNum(hito ? a.ini : a.fin)}{(hito ? a.iniA : a.finA) ? ' A' : ''}</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {visor && (
        <div className="h-[18px] flex items-center gap-3 px-2 bg-[#F0F0F0] border-t border-[#D5DEE2] text-[10px] text-[#5A6A74] select-none">
          <span className="flex items-center gap-1"><span className="inline-block w-0.5 h-2.5 bg-[#CD0000]/70" /> Data Date <b className="font-semibold text-[#14212A]">{fCorta(visor.fechaDatos)} {hora(visor.fechaDatos)}</b></span>
          {visor.finProyecto != null && <span className="flex items-center gap-1"><span className="inline-block h-2.5 border-l-2 border-dashed border-[#7C3AED]" /> Must Finish By <b className="font-semibold text-[#14212A]">{fCorta(visor.finProyecto)}</b></span>}
          {raiz && <span>Finish <b className="font-semibold text-[#14212A]">{fCorta(raiz.fin)}</b></span>}
          {(filtrando || filtroIds) && <span className="text-[#312E81]">{filtrando ? 'Búsqueda' : 'Tarjetas'}: {raices.reduce((s, r) => s + r.n, 0).toLocaleString('es-ES')} actividades{raices.length === 0 ? ' — ninguna en T₃' : ''}</span>}
          <span className="ml-auto">Solo consulta · la jerarquía y las fechas del cronograma T₃ guardado</span>
        </div>
      )}
      {verFiltros && fv && visor && (
        <DialogoFiltros filtros={filtrosP6} seleccion={{ ...selFiltros, sel: selFiltros.sel.filter(n => n !== ID_M3_ONLY) }} sinM3Only
          campos={fv.campos} opcionesDe={fv.opciones} total={visor.nActividades} wbs={wbsFiltros}
          contar={sx => {
            const fs = sx.sel.map(filtroPorNombre).filter((f): f is FiltroP6 => !!f);
            let k = 0;
            const ver = (n: NodoT3) => { for (const a of n.tareas) if (pasaSeleccion(fs, sx.modo, a.i)) k++; n.hijos.forEach(ver); };
            visor.raices.forEach(ver);
            return k;
          }}
          onGuardarFiltros={async fs => { await escribirFiltros(fs); setFiltrosP6(fs); }}
          onAplicar={sx => setSelFiltros({ sel: sx.sel.filter(n => n !== ID_M3_ONLY), modo: sx.modo })}
          onCerrar={() => setVerFiltros(false)} />
      )}
    </div>
  );
};

export default VisorGanttT3;
