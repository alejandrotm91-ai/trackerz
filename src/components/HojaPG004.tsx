/**
 * Hoja «pg-004» de M₃: el programa de venta planificada (reformulado) del Master, como su pestaña pg-004
 * (exportación de Primavera): jerarquía Project › WBS › actividades con Start, Finish, Cant._Est, Precio,
 * «Plan a la fecha» (= columna G del Excel, =SUM(I:II): acumulado hasta la semana de corte) y la venta
 * planificada por semana, agrupable por mes o año. Las filas WBS suman sus actividades (en el Excel solo la
 * fila del proyecto trae valores). Datos: `HojaPG004` (`utils/pg004.ts`), leída al cargar el Master.
 */
import React from 'react';
import { CalendarDays, Check, ChevronDown, ChevronRight, Search, X } from 'lucide-react';
import type { HojaPG004 as Hoja, FilaPG004 } from '../utils/pg004';

type Escala = 'semanas' | 'meses' | 'anios';

const ALTO = 22;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const num = (v: number, dec = 0) => (Number.isFinite(v) ? v : 0).toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const normal = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** ISO → dd-mmm-aa; texto de P6 «dd-mm-aa A» → dd-mmm-aa A. */
function fecha(v: string): string {
  if (!v) return '';
  let m = v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}-${MESES[Number(m[2]) - 1]}-${m[1].slice(2)}`;
  m = v.match(/^(\d{1,2})-(\d{1,2})-(\d{2,4})\s*(A?)\s*\*?$/);
  if (m) return `${m[1].padStart(2, '0')}-${MESES[Number(m[2]) - 1] ?? m[2]}-${m[3].slice(-2)}${m[4] ? ' A' : ''}`;
  return v;
}

interface Periodo { clave: string; titulo: string; sub?: string; semanas: number[] }

const MESES_LARGO = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
/** «Sem. 25-oct → 31-oct» (las columnas de pg-004 son domingos). */
function etiquetaSemana(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const ini = new Date(Date.UTC(y, m - 1, d)), fin = new Date(Date.UTC(y, m - 1, d + 6));
  const dd = (x: Date) => `${String(x.getUTCDate()).padStart(2, '0')}-${MESES[x.getUTCMonth()]}`;
  return `Sem. ${dd(ini)} → ${dd(fin)}`;
}

/**
 * Semana hasta la que se acumula el plan de pg-004 que va a la columna «Planned» del cdo (decisión del 4-dic-2026):
 * la elige el usuario en un desplegable año › mes › semana; «Automático» = la última semana con avance del cdo.
 * Cada semana muestra el plan acumulado del proyecto hasta ella y su %.
 */
const SelectorCorte: React.FC<{
  semanas: string[];
  acumulado: number[];
  bac: number;
  elegida: number | null;
  auto: number | null;
  corteG: number;
  onElegir: (fecha: string | null) => void;
}> = ({ semanas, acumulado, bac, elegida, auto, corteG, onElegir }) => {
  const [abierto, setAbierto] = React.useState(false);
  const [desplegados, setDesplegados] = React.useState<Set<string>>(new Set());
  const [pos, setPos] = React.useState({ top: 0, left: 0 });
  const boton = React.useRef<HTMLButtonElement>(null);
  const menu = React.useRef<HTMLDivElement>(null);
  const efectiva = elegida ?? auto ?? corteG;
  // Año › mes › semanas, de lo más reciente a lo más antiguo
  const anios = React.useMemo(() => {
    const porAnio = new Map<string, Map<string, number[]>>();
    for (let w = semanas.length - 1; w >= 0; w--) {
      const a = semanas[w].slice(0, 4), m = semanas[w].slice(0, 7);
      if (!porAnio.has(a)) porAnio.set(a, new Map());
      const meses = porAnio.get(a)!;
      if (!meses.has(m)) meses.set(m, []);
      meses.get(m)!.push(w);
    }
    return [...porAnio.entries()];
  }, [semanas]);
  const abrir = () => {
    const r = boton.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 4, left: Math.max(8, Math.min(r.left, window.innerWidth - 398)) });
    // Se abre con el año y el mes de la semana en uso desplegados
    const f = semanas[efectiva] ?? '';
    setDesplegados(new Set(f ? [`a:${f.slice(0, 4)}`, `m:${f.slice(0, 7)}`] : []));
    setAbierto(true);
  };
  React.useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      if (menu.current?.contains(e.target as Node) || boton.current?.contains(e.target as Node)) return;
      setAbierto(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setAbierto(false); };
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', esc); };
  }, [abierto]);
  // Lleva a la vista la semana marcada al abrir
  React.useEffect(() => {
    if (!abierto) return;
    menu.current?.querySelector('[data-pg004-semana-actual]')?.scrollIntoView({ block: 'center' });
  }, [abierto]);
  const alternar = (k: string) => setDesplegados(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const elegir = (f: string | null) => { onElegir(f); setAbierto(false); };
  const pct = (w: number) => (bac ? (acumulado[w] / bac) * 100 : 0);
  const fila = 'w-full flex items-center gap-1.5 px-2 py-1 rounded-md text-left cursor-pointer';
  const opcion = (id: string, titulo: React.ReactNode, w: number | null, activa: boolean, f: string | null) => (
    <button id={id} type="button" onClick={() => elegir(f)}
      className={`${fila} ${activa ? 'bg-[#EEF0FB] text-[#312E81] font-semibold' : 'hover:bg-slate-50 text-slate-700'}`}>
      <span className="flex-1">{titulo}</span>
      {w != null && <span className="text-[10px] font-mono text-slate-500 whitespace-nowrap">{num(acumulado[w], 0)} · {num(pct(w), 2)} %</span>}
      {activa && <Check className="w-3.5 h-3.5 text-[#312E81]" />}
    </button>
  );
  return (
    <>
      <button ref={boton} id="m3-pg004-semana" type="button" onClick={() => (abierto ? setAbierto(false) : abrir())}
        title="Semana hasta la que se acumula el plan de pg-004 que va a la columna «Planned» del cdo"
        className="inline-flex items-center gap-1.5 border rounded-md px-2 py-0.5 font-semibold cursor-pointer whitespace-nowrap"
        style={elegida != null ? { backgroundColor: '#312E81', borderColor: '#1E1B4B', color: '#FFFFFF' } : { backgroundColor: '#FFFFFF', borderColor: '#C9CDEB', color: '#312E81' }}>
        <CalendarDays className="w-3.5 h-3.5" />
        <span>Planned al {fecha(semanas[efectiva])}{elegida == null ? ' (auto)' : ''}</span>
        <ChevronDown className="w-3 h-3 opacity-70" />
      </button>
      {abierto && (
        <div ref={menu} id="m3-pg004-semana-menu" className="fixed z-[80] w-[390px] max-h-[60vh] overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl p-1 text-xs"
          style={{ top: pos.top, left: pos.left }}>
          {opcion('m3-pg004-semana-auto', <>Automático <span className="font-normal text-slate-400">(última semana con avance{auto != null ? `: ${fecha(semanas[auto])}` : ''})</span></>, auto ?? corteG, elegida == null, null)}
          {opcion('m3-pg004-semana-g', <>Semana de corte de G <span className="font-normal text-slate-400">({fecha(semanas[corteG])})</span></>, corteG, elegida === corteG, semanas[corteG])}
          <div className="h-px bg-slate-100 my-1" />
          {anios.map(([anio, meses]) => (
            <div key={anio}>
              <button type="button" onClick={() => alternar(`a:${anio}`)} className={`${fila} hover:bg-slate-100 font-bold text-slate-800`}>
                {desplegados.has(`a:${anio}`) ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
                <span>{anio}</span>
                {semanas[efectiva]?.startsWith(anio) && <span className="w-1.5 h-1.5 rounded-full bg-[#312E81]" />}
              </button>
              {desplegados.has(`a:${anio}`) && [...meses.entries()].map(([mes, lista]) => (
                <div key={mes}>
                  <button type="button" data-pg004-mes={mes} onClick={() => alternar(`m:${mes}`)} className={`${fila} hover:bg-slate-100 font-semibold text-slate-700`} style={{ paddingLeft: 22 }}>
                    {desplegados.has(`m:${mes}`) ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
                    <span>{MESES_LARGO[Number(mes.slice(5, 7)) - 1]}</span>
                    <span className="text-[10px] font-normal text-slate-400">{lista.length} sem.</span>
                    {semanas[efectiva]?.startsWith(mes) && <span className="w-1.5 h-1.5 rounded-full bg-[#312E81]" />}
                  </button>
                  {desplegados.has(`m:${mes}`) && lista.map(w => {
                    const activa = w === efectiva;
                    return (
                      <button key={w} type="button" data-pg004-semana={semanas[w]} {...(activa ? { 'data-pg004-semana-actual': '' } : {})} onClick={() => elegir(semanas[w])}
                        className={`${fila} ${activa ? 'bg-[#EEF0FB] text-[#312E81] font-semibold' : 'hover:bg-slate-50 text-slate-700'}`} style={{ paddingLeft: 44 }}>
                        <span className="font-mono text-[11px] flex-1 whitespace-nowrap">{etiquetaSemana(semanas[w])}{w === corteG ? ' · G' : ''}</span>
                        <span className="text-[10px] font-mono text-slate-500 whitespace-nowrap">{num(acumulado[w], 0)} · {num(pct(w), 2)} %</span>
                        {activa && <Check className="w-3.5 h-3.5 text-[#312E81]" />}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </>
  );
};

export const HojaPG004: React.FC<{
  hoja: Hoja | null;
  /** Semana (índice) hasta la que se acumula el «Planned» del cdo: la elegida o, si no, la automática. */
  semanaAvance?: number | null;
  /** Semana automática: la última semana con avance del cdo. */
  semanaAuto?: number | null;
  /** Semana elegida por el usuario (índice) o null = automática. */
  semanaElegida?: number | null;
  onElegirSemana?: (fecha: string | null) => void;
}> = ({ hoja, semanaAvance, semanaAuto, semanaElegida, onElegirSemana }) => {
  const [escala, setEscala] = React.useState<Escala>(() => {
    try { const v = localStorage.getItem('m3.pg004.escala'); return v === 'semanas' || v === 'anios' ? v : 'meses'; } catch { return 'meses'; }
  });
  React.useEffect(() => { try { localStorage.setItem('m3.pg004.escala', escala); } catch { /* sin almacenamiento */ } }, [escala]);
  const anioCorte = hoja ? hoja.semanas[hoja.hasta]?.slice(0, 4) : '';
  const [anio, setAnio] = React.useState<string>('todos');
  const [buscar, setBuscar] = React.useState('');
  const [abiertos, setAbiertos] = React.useState<Set<number>>(() => new Set([0]));
  const scroller = React.useRef<HTMLDivElement>(null);
  const anchoPer = escala === 'semanas' ? 78 : escala === 'meses' ? 96 : 116;
  const ANCHO_FIJO = 150 + 300; // Activity ID + Activity Name (columnas fijas)
  const [vp, setVp] = React.useState({ top: 0, alto: 600 });

  // ── Jerarquía y sumas: cada fila con su padre, sus hijos y su venta semanal (las WBS suman sus actividades) ──
  const datos = React.useMemo(() => {
    if (!hoja) return null;
    const filas = hoja.filas;
    const padre = new Int32Array(filas.length).fill(-1);
    const hijos: number[][] = filas.map(() => []);
    const pila: number[] = [];
    filas.forEach((f, i) => {
      while (pila.length && filas[pila[pila.length - 1]].n >= f.n) pila.pop();
      if (pila.length) { padre[i] = pila[pila.length - 1]; hijos[padre[i]].push(i); }
      if (f.t !== 'a') pila.push(i);
    });
    const sem: Map<number, number>[] = filas.map(() => new Map());
    filas.forEach((f, i) => {
      if (f.t !== 'a') return;
      for (let k = 0; k < f.v.length; k += 2) {
        const w = f.v[k], x = f.v[k + 1];
        for (let j = i; j >= 0; j = padre[j]) sem[j].set(w, (sem[j].get(w) ?? 0) + x);
      }
    });
    const total = sem.map(m => { let s = 0; m.forEach(x => { s += x; }); return s; });
    const alCorte = sem.map(m => { let s = 0; m.forEach((x, w) => { if (w >= hoja.desde && w <= hoja.hasta) s += x; }); return s; });
    // Acumulado hasta la semana del «Planned» del cdo (la elegida o la última con avance; decisión del 4-dic-2026)
    const alAvance = semanaAvance == null ? null : sem.map(m => { let s = 0; m.forEach((x, w) => { if (w >= hoja.desde && w <= semanaAvance) s += x; }); return s; });
    // Plan acumulado del proyecto hasta cada semana (desde el inicio del rango de G), para el desplegable
    const raiz = filas.findIndex(f => f.t === 'p');
    const acumulado = new Array<number>(hoja.semanas.length).fill(0);
    {
      const porSem = new Array<number>(hoja.semanas.length).fill(0);
      const fuente = raiz >= 0 ? [sem[raiz]] : sem.filter((_, i) => padre[i] === -1);
      for (const m of fuente) m.forEach((x, w) => { porSem[w] += x; });
      let s = 0;
      for (let w = 0; w < porSem.length; w++) { if (w >= hoja.desde) s += porSem[w]; acumulado[w] = s; }
    }
    return { filas, padre, hijos, sem, total, alCorte, alAvance, acumulado };
  }, [hoja, semanaAvance]);

  // ── Períodos (columnas) según la escala y el año ──
  const anios = React.useMemo(() => (hoja ? [...new Set(hoja.semanas.map(s => s.slice(0, 4)))] : []), [hoja]);
  const periodos: Periodo[] = React.useMemo(() => {
    if (!hoja) return [];
    const out: Periodo[] = [];
    const porClave = new Map<string, Periodo>();
    hoja.semanas.forEach((s, w) => {
      if (anio !== 'todos' && s.slice(0, 4) !== anio) return;
      const [a, m, d] = s.split('-');
      const clave = escala === 'semanas' ? s : escala === 'meses' ? `${a}-${m}` : a;
      let p = porClave.get(clave);
      if (!p) {
        p = escala === 'semanas'
          ? { clave, titulo: `${d}-${MESES[Number(m) - 1]}`, sub: a.slice(2), semanas: [] }
          : escala === 'meses' ? { clave, titulo: MESES[Number(m) - 1], sub: a, semanas: [] } : { clave, titulo: a, semanas: [] };
        porClave.set(clave, p); out.push(p);
      }
      p.semanas.push(w);
    });
    return out;
  }, [hoja, escala, anio]);
  const periodoDeSemana = React.useMemo(() => {
    const m = new Map<number, number>();
    periodos.forEach((p, k) => p.semanas.forEach(w => m.set(w, k)));
    return m;
  }, [periodos]);
  const periodoCorte = hoja ? periodoDeSemana.get(hoja.hasta) : undefined;
  const periodoPlanned = semanaAvance != null && semanaAvance !== hoja?.hasta ? periodoDeSemana.get(semanaAvance) : undefined;

  // ── Búsqueda: actividades o WBS que contienen el texto, con sus ancestros ──
  const coincidencias = React.useMemo(() => {
    const q = normal(buscar.trim());
    if (!datos || !q) return null;
    const ver = new Set<number>();
    datos.filas.forEach((f, i) => {
      if (!normal(`${f.id} ${f.nom}`).includes(q)) return;
      for (let j = i; j >= 0; j = datos.padre[j]) ver.add(j);
    });
    return ver;
  }, [datos, buscar]);

  // ── Filas visibles (respetando lo plegado; buscando, todo lo que coincide desplegado) ──
  const visibles = React.useMemo(() => {
    if (!datos) return [] as number[];
    const out: number[] = [];
    const recorrer = (i: number) => {
      if (coincidencias && !coincidencias.has(i)) return;
      out.push(i);
      if (coincidencias || abiertos.has(i)) for (const h of datos.hijos[i]) recorrer(h);
    };
    datos.filas.forEach((_, i) => { if (datos.padre[i] === -1) recorrer(i); });
    return out;
  }, [datos, abiertos, coincidencias]);

  const nivelMax = React.useMemo(() => (datos ? Math.max(0, ...datos.filas.filter(f => f.t !== 'a').map(f => f.n)) : 0), [datos]);
  const abrirHasta = (nivel: number) => {
    if (!datos) return;
    const s = new Set<number>();
    datos.filas.forEach((f, i) => { if (f.t !== 'a' && f.n < nivel) s.add(i); });
    setAbiertos(s);
  };
  const alternar = (i: number) => setAbiertos(prev => { const s = new Set(prev); if (s.has(i)) s.delete(i); else s.add(i); return s; });

  React.useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const medir = () => setVp({ top: el.scrollTop, alto: el.clientHeight });
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hoja]);
  // Al cambiar de escala o de año, el período de corte a la vista
  React.useEffect(() => {
    const el = scroller.current;
    if (!el || periodoCorte == null) return;
    el.scrollLeft = Math.max(0, periodoCorte * anchoPer - (el.clientWidth - ANCHO_FIJO) / 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [escala, anio, hoja]);

  if (!hoja || !datos) {
    return (
      <div id="m3-pg004" className="flex-1 flex items-center justify-center bg-white text-sm text-slate-500 p-8 text-center">
        <div>
          <div className="font-bold text-slate-700 mb-1">Hoja pg-004 no disponible</div>
          Llega con el Master: carga el Excel del Master (con su pestaña «pg-004») y publícalo en la nube para que todos la vean.
        </div>
      </div>
    );
  }

  const COLS = [
    { k: 'id', t: 'Activity ID', w: 150 },
    { k: 'nom', t: 'Activity Name', w: 300 },
    { k: 'ini', t: 'Start', w: 78 },
    { k: 'fin', t: 'Finish', w: 78 },
    { k: 'e', t: 'Cant._Est', w: 100 },
    { k: 'f', t: 'Precio', w: 100 },
    { k: 'g', t: 'Plan a la fecha', w: 110 },
    { k: 'tot', t: 'Total', w: 110 },
  ];
  const anchoTabla = COLS.reduce((a, c) => a + c.w, 0) + periodos.length * anchoPer;
  const proyecto = datos.filas.findIndex(f => f.t === 'p');
  const bac = proyecto >= 0 ? (datos.filas[proyecto].f ?? datos.total[proyecto]) : datos.total.reduce((a, b) => a + b, 0);
  const planCorte = proyecto >= 0 ? datos.alCorte[proyecto] : 0;
  const planAvance = proyecto >= 0 && datos.alAvance ? datos.alAvance[proyecto] : null;
  const ini = Math.max(0, Math.floor(vp.top / ALTO) - 10);
  const fin = Math.min(visibles.length, Math.ceil((vp.top + vp.alto) / ALTO) + 10);

  const estiloFila = (f: FilaPG004): { fondo: string; texto: string; negrita: boolean } => {
    if (f.t === 'p') return { fondo: '#1F4E78', texto: '#FFFFFF', negrita: true };
    if (f.t === 'w') {
      const tonos = ['#1F4E78', '#2F6497', '#DCE6F1', '#E8EEF6', '#F1F5FA', '#F6F8FB', '#F9FAFC', '#FBFCFD', '#FCFDFE'];
      const fondo = tonos[Math.min(f.n, tonos.length - 1)];
      return { fondo, texto: f.n <= 1 ? '#FFFFFF' : '#1F2937', negrita: true };
    }
    return { fondo: '#FFFFFF', texto: '#334155', negrita: false };
  };

  return (
    <div id="m3-pg004" className="flex-1 min-h-0 flex flex-col bg-white">
      {/* Barra de la hoja */}
      <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 border-b border-slate-300 bg-[#f8fafc] text-xs shrink-0">
        <span className="font-bold text-[#1F4E78]">pg-004 · Venta planificada</span>
        <span className="text-slate-600" id="m3-pg004-resumen" title="Columna G del Excel (=SUM(I:II)) y G1 = G2 / F2">
          Plan a la fecha ({fecha(hoja.semanas[hoja.hasta])}): <b>{num(planCorte, 2)}</b> de <b>{num(bac, 2)}</b> ({num(bac ? (planCorte / bac) * 100 : 0, 2)} %)
        </span>
        {planAvance != null && semanaAvance != null && (
          <span id="m3-pg004-avance" className="text-[#312E81] bg-[#EEF0FB] border border-[#C9CDEB] rounded px-1.5" title="Lo que usa la columna «Planned» del cdo: el plan acumulado hasta la semana elegida en el desplegable (o, en automático, la última semana con avance de M₃)">
            Planned en cdo ({semanaElegida != null ? 'semana elegida' : 'última semana con avance'}, {fecha(hoja.semanas[semanaAvance])}): <b>{num(planAvance, 2)}</b> ({num(bac ? (planAvance / bac) * 100 : 0, 2)} %)
          </span>
        )}
        <span className="mx-1 text-slate-300">|</span>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
          <input id="m3-pg004-buscar" value={buscar} onChange={e => setBuscar(e.target.value)} placeholder="Activity ID o nombre…"
            className="pl-7 pr-6 py-1 w-56 border border-slate-300 rounded-md bg-white outline-none focus:border-[#1F4E78]" />
          {buscar && <button type="button" onClick={() => setBuscar('')} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"><X className="w-3.5 h-3.5" /></button>}
        </div>
        <div className="flex items-center gap-1">
          <span className="text-slate-500">Niveles</span>
          {Array.from({ length: nivelMax + 1 }, (_, n) => n + 1).map(n => (
            <button key={n} type="button" onClick={() => abrirHasta(n)} data-pg004-nivel={n}
              className="px-1.5 py-0.5 border border-slate-300 rounded bg-white hover:bg-slate-100 font-semibold text-slate-700">{n}</button>
          ))}
          <button type="button" id="m3-pg004-todo" onClick={() => abrirHasta(99)} className="px-1.5 py-0.5 border border-slate-300 rounded bg-white hover:bg-slate-100 font-semibold text-slate-700">Todo</button>
          {/* Junto a los niveles: semana del «Planned» del cdo */}
          {onElegirSemana && (
            <span className="ml-1">
              <SelectorCorte semanas={hoja.semanas} acumulado={datos.acumulado} bac={bac} elegida={semanaElegida ?? null} auto={semanaAuto ?? null}
                corteG={hoja.hasta} onElegir={onElegirSemana} />
            </span>
          )}
        </div>
        <div className="ml-auto flex items-center gap-1">
          {([['semanas', 'Semanas'], ['meses', 'Meses'], ['anios', 'Años']] as const).map(([k, t]) => (
            <button key={k} type="button" id={`m3-pg004-escala-${k}`} onClick={() => { setEscala(k); if (k === 'semanas' && anio === 'todos') setAnio(anioCorte); }}
              className={`px-2 py-0.5 rounded border font-semibold ${escala === k ? 'bg-[#1F4E78] text-white border-[#1F4E78]' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'}`}>{t}</button>
          ))}
          <select id="m3-pg004-anio" value={anio} onChange={e => setAnio(e.target.value)} className="ml-1 border border-slate-300 rounded px-1.5 py-0.5 bg-white font-semibold text-slate-700">
            <option value="todos">Todos los años</option>
            {anios.map(a => <option key={a} value={a}>{a}</option>)}
          </select>
        </div>
      </div>

      {/* Tabla (solo se dibujan las filas a la vista) */}
      <div ref={scroller} id="m3-pg004-tabla" className="flex-1 min-h-0 overflow-auto relative text-[11px] font-mono"
        onScroll={e => setVp({ top: e.currentTarget.scrollTop, alto: e.currentTarget.clientHeight })}>
        <div style={{ width: anchoTabla, minHeight: 34 + visibles.length * ALTO }} className="relative">
          {/* Cabecera */}
          <div className="sticky top-0 z-20 flex bg-[#1F4E78] text-white font-sans font-bold text-[10.5px]" style={{ height: 34, width: anchoTabla }}>
            {COLS.map((c, k) => (
              <div key={c.k} className={`shrink-0 px-1.5 flex items-center border-r border-[#3A6C99] ${k >= 4 ? 'justify-end text-right' : ''} ${k < 2 ? 'sticky z-30 bg-[#1F4E78]' : ''}`}
                style={{ width: c.w, left: k === 0 ? 0 : k === 1 ? COLS[0].w : undefined }}>{c.t}</div>
            ))}
            {periodos.map((p, k) => (
              <div key={p.clave} data-pg004-periodo={p.clave} className={`shrink-0 px-1.5 flex flex-col items-end justify-center border-r border-[#3A6C99] leading-tight ${k === periodoCorte ? 'bg-[#C00000]' : k === periodoPlanned ? 'bg-[#6D5BD0]' : ''}`}
                style={{ width: anchoPer }} title={k === periodoCorte ? 'Período de la semana de corte (fin de la columna G)' : k === periodoPlanned ? 'Período de la semana del «Planned» del cdo' : undefined}>
                <span>{p.titulo}</span>{p.sub && <span className="text-[9px] font-normal opacity-80">{p.sub}</span>}
              </div>
            ))}
          </div>
          {/* Filas */}
          <div style={{ height: ini * ALTO }} />
          {visibles.slice(ini, fin).map(i => {
            const f = datos.filas[i];
            const st = estiloFila(f);
            const tieneHijos = datos.hijos[i].length > 0;
            const abierto = coincidencias ? true : abiertos.has(i);
            const porPer = new Array<number>(periodos.length).fill(0);
            datos.sem[i].forEach((x, w) => { const k = periodoDeSemana.get(w); if (k != null) porPer[k] += x; });
            const celdaNum = (v: number | null, w: number, key: string, dec = 0) => (
              <div key={key} className="shrink-0 px-1.5 text-right truncate border-r border-slate-200/70" style={{ width: w }} title={v ? num(v, 2) : undefined}>{v ? num(v, dec) : ''}</div>
            );
            return (
              <div key={i} data-pg004-fila={f.id} className="flex border-b border-slate-200/70 hover:brightness-95"
                style={{ height: ALTO, background: st.fondo, color: st.texto, fontWeight: st.negrita ? 700 : 400, width: anchoTabla }}>
                <div className="shrink-0 sticky left-0 z-10 flex items-center gap-0.5 border-r border-slate-200/70 truncate" style={{ width: COLS[0].w, background: st.fondo, paddingLeft: 2 + Math.min(f.n, 10) * 6 }}>
                  {f.t !== 'a' ? (
                    <button type="button" onClick={() => alternar(i)} disabled={!tieneHijos || !!coincidencias} className="shrink-0 disabled:opacity-30">
                      {abierto ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                    </button>
                  ) : <span className="w-3 shrink-0" />}
                  <span className="truncate" title={f.id}>{f.id}</span>
                </div>
                <div className="shrink-0 sticky z-10 px-1.5 flex items-center truncate font-sans border-r border-slate-200/70" style={{ width: COLS[1].w, left: COLS[0].w, background: st.fondo }} title={f.nom}>
                  <span className="truncate">{f.nom}</span>
                </div>
                <div className="shrink-0 px-1.5 flex items-center truncate border-r border-slate-200/70" style={{ width: COLS[2].w }}>{fecha(f.ini)}</div>
                <div className="shrink-0 px-1.5 flex items-center truncate border-r border-slate-200/70" style={{ width: COLS[3].w }}>{fecha(f.fin)}</div>
                {celdaNum(f.e, COLS[4].w, 'e', 2)}
                {celdaNum(f.f, COLS[5].w, 'f', 2)}
                {celdaNum(datos.alCorte[i], COLS[6].w, 'g', 2)}
                {celdaNum(datos.total[i], COLS[7].w, 'tot', 2)}
                {porPer.map((v, k) => (
                  <div key={k} className={`shrink-0 px-1.5 text-right truncate border-r border-slate-200/70 ${k === periodoCorte ? 'bg-[#C00000]/[0.06]' : ''}`} style={{ width: anchoPer }} title={v ? num(v, 2) : undefined}>{v ? num(v) : ''}</div>
                ))}
              </div>
            );
          })}
          <div style={{ height: Math.max(0, visibles.length - fin) * ALTO }} />
        </div>
      </div>
    </div>
  );
};
