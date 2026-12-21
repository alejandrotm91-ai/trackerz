/**
 * Ventana «Window Analysis · MIP 3.4» de T₃ (decisión del 21-dic-2026; AACE RP 29R-03, Observational / Dynamic /
 * Contemporaneous Split). El usuario sube sus XER de actualización (no se guardan: se procesan en el navegador
 * de dos en dos) y, por cada período N → N+1, se arma el half-step H (N con solo el avance de N+1) y se separa
 * el movimiento del fin en avance (H − N) y revisiones (N+1 − H). Solo consulta: no cambia el cronograma.
 */
import React from 'react';
import { ChevronDown, ChevronRight, Download, FileUp, Play, Square, SplitSquareHorizontal, Trash2, X } from 'lucide-react';
import type { ModeloP6 } from '../../utils/p6/modelo';
import { codificarXer, decodificarXer, escribirXer, leerXer } from '../../utils/p6/xer';
import { CAMPOS_AGRUPACION, type CampoAgrupacion } from '../../utils/p6/vistaEjecucion';
import { faseDe } from '../../utils/p6/uso';
import {
  asigDeCadena, CLASES_REPARTO, claveVentana, escribirAsignaciones, leerAsigLocal, leerAsignaciones, parteDe, PARTES, ponerAsig, repartoVentana, sumarRepartos,
  type AsigVentana, type Asignaciones, type Parte, type Reparto,
} from '../../utils/p6/mipReparto';
import {
  analizarCadena, CASI_CRITICA_DEF, LIMITES_CASI_CRITICA, normalizarCasiCritica, textoCasiCritica, type CasiCritica, type ModoCasiCritica, huellaDe, huellaTexto, sha256, totalCadena, TIPOS_MOLESTIA, TIPOS_REVISION,
  type ActRetraso, type CadenaRetraso, type Concurrencia, type FilaAvance, type FuenteXer, type HuellaXer, type Revision, type Ventana,
} from '../../utils/p6/mip34';

const MES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fFecha = (t: number | null | undefined) => {
  if (t == null) return '';
  const d = new Date(t * 60000);
  return `${String(d.getUTCDate()).padStart(2, '0')}-${MES[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`;
};
const fFechaHora = (t: number | null | undefined) => {
  if (t == null) return '';
  const d = new Date(t * 60000);
  return `${fFecha(t)} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
};
/** Variación en días con signo (+ = retraso). */
const fVar = (x: number | null | undefined) => (x == null ? '' : x === 0 ? '0' : `${x > 0 ? '+' : '−'}${Math.abs(x)}`);
const colVar = (x: number | null | undefined) => (x == null || x === 0 ? 'text-[#14212A]' : x > 0 ? 'text-[#B30000]' : 'text-[#15803D]');
const ESTADO: Record<string, string> = { NotStart: 'Not Started', Active: 'In Progress', Complete: 'Completed' };
const est = (s: string) => ESTADO[s] ?? s;

interface Archivo {
  id: string;
  /** null = el cronograma abierto en T₃. */
  file: File | null;
  huella: HuellaXer | null;
  error?: string;
}

const CLAVE = 'p6.ventanas';
// ── Agrupación jerárquica de las pestañas de detalle (decisión del 21-dic-2026: por SCAP, de mayor a menor) ──
type CampoMip = Exclude<CampoAgrupacion, 'macro'> | 'fase' | 'floatPath';
const CAMPOS_MIP: { k: CampoMip; etq: string }[] = [
  ...CAMPOS_AGRUPACION.filter(c => c.k !== 'macro').map(c => ({ k: c.k as CampoMip, etq: c.etq })),
  { k: 'fase', etq: 'Phase' },
  { k: 'floatPath', etq: 'Float Path (N)' },
];
const etqCampo = (k: CampoMip) => CAMPOS_MIP.find(c => c.k === k)?.etq ?? k;
const FASE_TXT: Record<string, string> = { procura: 'Procurement', flete: 'Freight', montaje: 'Installation', construccion: 'Construction' };
const MAX_NIVELES = 4;
/** Valor de un campo de agrupación para una actividad de la ventana (Float Path = la ruta de N). */
const valorCampo = (w: Ventana, codigo: string, nombre: string, k: CampoMip): string =>
  k === 'fase' ? FASE_TXT[faseDe(nombre)] ?? ''
    : k === 'floatPath' ? (w.fp?.[codigo] ? String(w.fp[codigo][0]) : '')
      : w.clasif?.[codigo]?.[k] ?? '';
/** Celda «Float Path» de N: ruta y, en el tooltip, su orden. */
const textoFp = (w: Ventana, codigo: string) => { const r = w.fp?.[codigo]; return r ? `${r[0]}` : ''; };
/** Colores de las bandas por nivel (escala azul marino de T₃). */
const BANDA = [
  { bg: '#C9CDEB', fg: '#1E1B4B' },
  { bg: '#E3E5F6', fg: '#1E1B4B' },
  { bg: '#EEF0FB', fg: '#312E81' },
  { bg: '#F5F6FC', fg: '#312E81' },
];
interface Nodo<T> { key: string; campo: CampoMip; valor: string; vacio: boolean; nivel: number; items: T[]; hijos: Nodo<T>[]; peso: number }
/**
 * Árbol por los niveles elegidos: cada nodo agrupa los elementos con el mismo valor del campo; los hermanos se
 * ordenan por `peso` (mayor → menor con `desc`) y los «sin dato» van al final.
 */
function arbol<T>(items: T[], niveles: CampoMip[], val: (t: T, k: CampoMip) => string, peso: (ts: T[]) => number, desc: boolean, prefijo: string, nivel = 0): Nodo<T>[] {
  if (nivel >= niveles.length) return [];
  const k = niveles[nivel];
  const grupos = new Map<string, T[]>();
  for (const t of items) { const v = val(t, k); (grupos.get(v) ?? grupos.set(v, []).get(v)!).push(t); }
  const nodos = [...grupos].map(([v, ts]) => {
    const key = `${prefijo}|${k}:${v}`;
    return { key, campo: k, valor: v || `(no ${etqCampo(k)})`, vacio: !v, nivel, items: ts, hijos: arbol(ts, niveles, val, peso, desc, key, nivel + 1), peso: peso(ts) };
  });
  return nodos.sort((a, b) => Number(a.vacio) - Number(b.vacio) || (desc ? b.peso - a.peso : a.peso - b.peso) || a.valor.localeCompare(b.valor, undefined, { numeric: true }));
}

interface Ajustes { seguimiento: string; hitos: string; soloRuta: boolean; concurrencia: boolean; niveles: CampoMip[]; desc: boolean; casi: CasiCritica }
const AJ_DEF: Ajustes = { seguimiento: '', hitos: '', soloRuta: false, concurrencia: true, niveles: ['scap'], desc: true, casi: CASI_CRITICA_DEF };
/** Modos del umbral de casi crítica (fase 3): etiqueta, unidad del valor y paso. */
const MODOS_CASI: { k: ModoCasiCritica; unidad: string; paso: number; def: number; ayuda: string }[] = [
  { k: 'periodo', unidad: '× period', paso: 0.5, def: 1, ayuda: 'Multiple of the update period (work time between the data dates of N and N+1 in each activity\'s calendar). 1 = AACE 29R-03 §3.4.G, the default.' },
  { k: 'dias', unidad: 'work d', paso: 1, def: 10, ayuda: 'A fixed number of work days in each activity\'s calendar (0 = longest path only).' },
  { k: 'pct', unidad: '% of remaining', paso: 1, def: 5, ayuda: 'A percentage of the remaining duration from the data date to the tracked finish, in each activity\'s calendar.' },
];
const leerAjustes = (): Ajustes => {
  try {
    const a = { ...AJ_DEF, ...JSON.parse(localStorage.getItem(CLAVE) || '{}') } as Ajustes;
    if (!Array.isArray(a.niveles) || !a.niveles.every(k => CAMPOS_MIP.some(c => c.k === k))) a.niveles = [...AJ_DEF.niveles];
    a.niveles = a.niveles.slice(0, MAX_NIVELES);
    a.casi = normalizarCasiCritica(a.casi);
    return a;
  } catch { return { ...AJ_DEF, niveles: [...AJ_DEF.niveles] }; }
};

type Pestana = 'avance' | 'concurrencia' | 'revisiones' | 'molestias' | 'hitos' | 'chequeos';

/** Cadenas que mandan en la ventana: las de mayor retraso propio (> 0; varias si empatan). */
const cadenasQueMandan = (c: Concurrencia) => {
  const p1 = c.cadenas[0]?.propio ?? 0;
  return p1 > 0 ? c.cadenas.filter(x => Math.abs(x.propio - p1) < 0.05).map(x => x.k) : [];
};
/** Cadenas que retrasan el fin por sí solas (la que manda y las concurrentes). */
const cadenasQueRetrasan = (c: Concurrencia) => c.cadenas.filter(x => x.propio > 0).map(x => x.k);

/** Cifras del reparto (solo las que no son cero), con el color de cada clase. */
function RepartoCifras({ r, largo = false }: { r: Reparto | { D: number; ec: number; en: number; concurrente: number; ne: number; pendiente: number; sinExplicar: number }; largo?: boolean }) {
  if (!r.D) return <span className="text-[#5A6A74]">0</span>;
  const xs = CLASES_REPARTO.filter(c => r[c.k] > 0);
  return (
    <span className="whitespace-nowrap">
      {xs.map((c, j) => (
        <span key={c.k} data-mip-clase={c.k} style={{ color: c.color }} className="font-semibold" title={c.etq}>
          {j ? ' · ' : ''}{largo ? c.etq.replace(/ \(.*\)$/, '') : c.corto} {r[c.k]}{c.k === 'en' && r.concurrente > 0 ? (largo ? ` (concurrent ${r.concurrente})` : ` (${r.concurrente} conc.)`) : ''}
        </span>
      ))}
    </span>
  );
}
/** Barra apilada del reparto de una ventana (ancho proporcional a D). */
function RepartoBarra({ r, ancho = 280 }: { r: Reparto; ancho?: number }) {
  if (!r.D) return null;
  return (
    <span className="inline-flex h-[10px] rounded overflow-hidden align-middle border border-[#C9CDEB]" style={{ width: ancho }}>
      {CLASES_REPARTO.filter(c => r[c.k] > 0).map(c => <span key={c.k} style={{ width: `${(r[c.k] / r.D) * 100}%`, background: c.color }} title={`${c.etq}: ${r[c.k]} d`} />)}
    </span>
  );
}

export function DialogoVentanas({ m, visible, onIr, onCerrar }: {
  m: ModeloP6 | null;
  visible: boolean;
  /** Ir a la actividad en la tabla de T₃ (si está en el cronograma abierto). */
  onIr: (codigo: string) => void;
  onCerrar: () => void;
}) {
  const [archivos, setArchivos] = React.useState<Archivo[]>([]);
  const [aj, setAj] = React.useState<Ajustes>(leerAjustes);
  const [ventanas, setVentanas] = React.useState<Ventana[]>([]);
  const [usados, setUsados] = React.useState<HuellaXer[]>([]);
  const [ajUsados, setAjUsados] = React.useState<Ajustes | null>(null);
  const [progreso, setProgreso] = React.useState<{ k: number; n: number; texto: string } | null>(null);
  const [error, setError] = React.useState('');
  const [sel, setSel] = React.useState<number | null>(null);
  const [pestana, setPestana] = React.useState<Pestana>('avance');
  const [tiposAbiertos, setTiposAbiertos] = React.useState<Set<string>>(new Set());
  /** Bandas de agrupación plegadas (clave del nodo). */
  const [plegados, setPlegados] = React.useState<Set<string>>(new Set());
  /** Delay chains: solo estas cadenas (k) a la vista; null = todas. */
  const [verCadenas, setVerCadenas] = React.useState<number[] | null>(null);
  /** Fase 2: responsabilidad de cada cadena (por usuario, en el servidor). */
  const [asig, setAsig] = React.useState<Asignaciones>(leerAsigLocal);
  const [estadoAsig, setEstadoAsig] = React.useState<'' | 'saving' | 'saved' | 'error'>('');
  const asigSucio = React.useRef(false);
  React.useEffect(() => { leerAsignaciones().then(a => { if (!asigSucio.current) setAsig(a); }).catch(() => { /* queda la copia local */ }); }, []);
  React.useEffect(() => {
    if (!asigSucio.current) return;
    setEstadoAsig('saving');
    const t = setTimeout(() => {
      asigSucio.current = false;
      escribirAsignaciones(asig).then(() => setEstadoAsig('saved')).catch(() => { asigSucio.current = true; setEstadoAsig('error'); });
    }, 700);
    return () => clearTimeout(t);
  }, [asig]);
  const cambiarAsig = (w: Ventana, f: (av: AsigVentana | undefined) => AsigVentana) => {
    asigSucio.current = true;
    setAsig(prev => ({ ...prev, [claveVentana(w)]: f(prev[claveVentana(w)]) }));
  };
  /** Con «*» (− all) todo está plegado y las claves «+k» son las desplegadas a mano. */
  const abierto = (k: string) => (plegados.has('*') ? plegados.has(`+${k}`) : !plegados.has(k));
  const alternar = (k: string) => setPlegados(s => {
    const n = new Set(s), c = s.has('*') ? `+${k}` : k;
    if (n.has(c)) n.delete(c); else n.add(c);
    return n;
  });
  /** Ir a la pestaña Delay chains de la ventana k con la cadena que manda (o también las concurrentes), todo desplegado. */
  const irACadenas = (k: number, conConcurrentes: boolean) => {
    const c = ventanas[k]?.concurrencia;
    setSel(k);
    if (!c) return;
    setPestana('concurrencia');
    const lista = conConcurrentes ? cadenasQueRetrasan(c) : cadenasQueMandan(c);
    setVerCadenas(lista.length ? lista : null);
    setPlegados(new Set());
  };
  const elegir = (k: number) => { setSel(k); setVerCadenas(null); };
  const cancelar = React.useRef(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => { try { localStorage.setItem(CLAVE, JSON.stringify(aj)); } catch { /* sin almacenamiento */ } }, [aj]);

  const agregar = async (lista: FileList | null) => {
    if (!lista?.length) return;
    const nuevos: Archivo[] = Array.from(lista).map(f => ({ id: `${f.name}|${f.size}|${f.lastModified}`, file: f, huella: null }));
    setArchivos(prev => [...prev, ...nuevos.filter(n => !prev.some(p => p.id === n.id))]);
    for (const a of nuevos) {
      try {
        const bytes = new Uint8Array(await a.file!.arrayBuffer());
        const h = huellaTexto(a.file!.name, bytes.length, await sha256(bytes), decodificarXer(bytes));
        if (!h.nAct) throw new Error('No TASK table: not a P6 XER?');
        setArchivos(prev => prev.map(p => (p.id === a.id ? { ...p, huella: h } : p)));
      } catch (e) {
        setArchivos(prev => prev.map(p => (p.id === a.id ? { ...p, error: e instanceof Error ? e.message : String(e) } : p)));
      }
    }
  };
  const incluirActual = async (si: boolean) => {
    if (!si) { setArchivos(prev => prev.filter(a => a.file)); return; }
    if (!m) return;
    const bytes = codificarXer(escribirXer(m.xer));
    const h = huellaDe('(open T₃ schedule)', bytes.length, await sha256(bytes), m.xer);
    setArchivos(prev => [...prev.filter(a => a.file), { id: 'actual', file: null, huella: h }]);
  };
  const hayActual = archivos.some(a => !a.file);

  // Cadena: ordenada por fecha de datos; con dos de la misma fecha de datos solo entra la primera
  const cadena = React.useMemo(() => {
    const ok = archivos.filter(a => a.huella).sort((a, b) => a.huella!.fechaDatos - b.huella!.fechaDatos);
    const vistos = new Map<number, string>();
    return ok.map(a => {
      const dup = vistos.get(a.huella!.fechaDatos);
      if (!dup) vistos.set(a.huella!.fechaDatos, a.huella!.archivo);
      return { a, dup };
    });
  }, [archivos]);
  const enCadena = cadena.filter(c => !c.dup).map(c => c.a);
  const proyectos = new Set(enCadena.map(a => a.huella!.nombreProyecto));
  const leyendo = archivos.some(a => !a.huella && !a.error);

  const correr = async () => {
    setError(''); setVentanas([]); setSel(null); cancelar.current = false;
    const fuentes: FuenteXer[] = enCadena.map(a => ({
      huella: a.huella!,
      cargar: async () => (a.file ? leerXer(decodificarXer(new Uint8Array(await a.file.arrayBuffer()))) : m!.xer),
    }));
    const op = { seguimiento: aj.seguimiento.trim(), hitos: aj.hitos.split(/[,;\s]+/).map(s => s.trim()).filter(Boolean), concurrencia: aj.concurrencia, casiCritica: normalizarCasiCritica(aj.casi) };
    try {
      const v = await analizarCadena(fuentes, op, async (k, n, texto) => {
        setProgreso({ k, n, texto });
        await new Promise(r => setTimeout(r, 0));
      }, () => cancelar.current);
      setVentanas(v);
      setUsados(enCadena.map(a => a.huella!));
      setAjUsados({ ...aj });
      if (v.length) setSel(0);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setProgreso(null);
    }
  };

  const tot = React.useMemo(() => totalCadena(ventanas), [ventanas]);
  /** Umbral de casi crítica con el que se corrió el análisis (fase 3). */
  const casiUsada = ajUsados?.casi ?? CASI_CRITICA_DEF;
  /** Reparto del retraso por avance de cada ventana con las responsabilidades asignadas (fase 2). */
  const repartos = React.useMemo(() => ventanas.map(w => repartoVentana(w, asig)), [ventanas, asig]);
  const totRep = React.useMemo(() => sumarRepartos(repartos), [repartos]);
  const v = sel != null ? ventanas[sel] : null;
  const acumulados = React.useMemo(() => { let s = 0; return ventanas.map(w => (s = Math.round((s + (w.dTotal ?? 0)) * 10) / 10)); }, [ventanas]);

  // ── Excel ──
  const exportar = async () => {
    if (!ventanas.length) return;
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const NAVY = 'FF312E81';
    const fecha = (x: number | null | undefined) => (x == null ? null : new Date(x * 60000));
    const cabecera = (ws: import('exceljs').Worksheet, fila: number, cols: string[]) => {
      const r = ws.getRow(fila);
      r.values = cols;
      r.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      r.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: NAVY } }; c.alignment = { vertical: 'middle', wrapText: true }; });
      ws.autoFilter = { from: { row: fila, column: 1 }, to: { row: fila, column: cols.length } };
    };
    const rojoVerde = (c: import('exceljs').Cell, x: number | null | undefined) => { if (x) c.font = { color: { argb: x > 0 ? 'FFB30000' : 'FF15803D' } }; };
    const seg = ajUsados?.seguimiento || 'Project finish (latest early finish)';
    // Una columna por nivel de agrupación (p. ej. SCAP) para filtrar en Excel
    const nivelesX = aj.niveles;
    const etqNiv = nivelesX.map(etqCampo);
    const valNiv = (w: Ventana, codigo: string, nombre: string) => nivelesX.map(k => valorCampo(w, codigo, nombre, k) || null);
    const fpX = (w: Ventana, codigo: string | undefined) => (codigo && w.fp?.[codigo] ? w.fp[codigo][0] : null);
    const fpOrdX = (w: Ventana, codigo: string | undefined) => (codigo && w.fp?.[codigo] ? w.fp[codigo][1] : null);
    // Summary
    const ws = wb.addWorksheet('Summary', { views: [{ state: 'frozen', ySplit: 3, xSplit: 3 }] });
    ws.getCell('A1').value = `Window Analysis · AACE RP 29R-03 MIP 3.4 (Contemporaneous Split) · ${[...new Set(usados.map(h => h.nombreProyecto))].join(' / ')} · tracking: ${seg} · ${usados.length} updates · calendar days, + = delay`;
    ws.getCell('A1').font = { bold: true, color: { argb: NAVY } };
    ws.getCell('A2').value = `Progress = half-step H − N (N with only the progress of N+1, at the data date of N+1) · Revisions = N+1 − H (non-progress changes) · Progress + Revisions = Total · near-critical: ${textoCasiCritica(casiUsada)}, by logic only`;
    ws.getCell('A2').font = { italic: true, color: { argb: 'FF5A6A74' } };
    const colsS = ['Window', 'N data date', 'N+1 data date', 'Period (d)', 'Finish N', 'Finish H (half-step)', 'Finish N+1', 'Progress (d)', 'Revisions (d)', 'Total (d)', 'Cumulative (d)', 'Progress (work d)', 'Revisions (work d)', 'Revisions (n)', 'Revisions on LP / near-critical', 'Nuisances (n)', 'Starts', 'Finishes', 'Delay chains (n)', 'Chains delaying alone (n)', 'Explained by chains (d)', 'Concurrent (d)', 'Dominant chain only (d)', 'Float paths of N', 'Near-critical threshold', 'Checks', 'N file', 'N+1 file', 'Apportioned delay (d)', 'EC · Owner (d)', 'EN · concurrent or neutral (d)', 'of which concurrent Owner + Contractor (d)', 'NE · Contractor (d)', 'Pending · chains to assign (d)', 'Unexplained by the chains (d)', 'Window note'];
    cabecera(ws, 3, colsS);
    ventanas.forEach((w, k) => {
      const r = ws.addRow([w.n, fecha(w.a.fechaDatos), fecha(w.b.fechaDatos), w.diasPeriodo, fecha(w.finN), fecha(w.finH), fecha(w.finN1), w.dAvance, w.dRevision, w.dTotal, acumulados[k], w.dAvanceLab, w.dRevisionLab,
        w.revisiones.length, w.revisiones.filter(x => x.ruta).length, w.molestias.length, w.avance.inicios, w.avance.fines,
        w.concurrencia?.cadenas.length ?? null, w.concurrencia ? w.concurrencia.cadenas.filter(c => c.propio > 0).length : null, w.concurrencia?.explicado ?? null, w.concurrencia?.concurrentes ?? null, w.concurrencia?.solo ?? null,
        w.fpN ? `${w.fpN.rutas} paths · ${w.fpN.acts} activities · ${w.fpN.origen === 'XER' ? 'from the XER' : 'calculated by T3'}` : null,
        textoCasiCritica(casiUsada, w.diasPeriodo),
        w.avisos.join(' | ') || null, w.a.archivo, w.b.archivo,
        ...(repartos[k] ? [repartos[k]!.D, repartos[k]!.ec, repartos[k]!.en, repartos[k]!.concurrente, repartos[k]!.ne, repartos[k]!.pendiente, repartos[k]!.sinExplicar] : [null, null, null, null, null, null, null]),
        asig[claveVentana(w)]?.nota?.trim() || null]);
      [8, 9, 10, 11].forEach(c => rojoVerde(r.getCell(c), r.getCell(c).value as number));
    });
    const rt = ws.addRow(['Total', fecha(ventanas[0].a.fechaDatos), fecha(ventanas[ventanas.length - 1].b.fechaDatos), null, fecha(tot.finPrimero), null, fecha(tot.finUltimo), tot.avance, tot.revision, tot.total, tot.directo,
      null, null, null, null, null, null, null, null, null, tot.explicado, tot.concurrentes, tot.solo, null, null, null, null, null,
      ...(ventanas.some(w => w.concurrencia) ? [totRep.D, totRep.ec, totRep.en, totRep.concurrente, totRep.ne, totRep.pendiente, totRep.sinExplicar] : [])]);
    rt.font = { bold: true };
    rt.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE3E5F6' } }; });
    [2, 3, 5, 6, 7].forEach(c => { ws.getColumn(c).numFmt = 'dd-mmm-yy'; });
    [8, 9, 18, 12, 18, 18, 11, 11, 11, 11, 13, 12, 12, 11, 14, 11, 8, 8, 11, 12, 12, 11, 12, 60, 44, 28, 28, 12, 12, 14, 14, 12, 12, 12, 50].forEach((w, k) => { ws.getColumn(k + 1).width = w; });
    // Progress
    const wp = wb.addWorksheet('Progress', { views: [{ state: 'frozen', ySplit: 1, xSplit: 3 }] });
    cabecera(wp, 1, ['Window', 'N data date', 'Activity ID', 'Activity Name', 'Path in N', 'Longest path in H', 'Float Path (N)', 'Float Path order (N)', 'Status N', 'Status N+1', 'Start N', 'Finish N', 'Start H', 'Finish H', 'Start var. (d)', 'Finish var. (d)', 'TF N (d)', 'TF H (d)', 'Float to finish N (d)', 'Float to finish H (d)', ...etqNiv]);
    for (const w of ventanas) for (const f of w.filasAvance) {
      const r = wp.addRow([w.n, fecha(w.a.fechaDatos), f.codigo, f.nombre, f.ruta === 'LP' ? 'Longest path' : 'Near-critical', f.lpH ? 'Yes' : null, fpX(w, f.codigo), fpOrdX(w, f.codigo), est(f.estadoN), est(f.estadoN1), fecha(f.inicioN), fecha(f.finN), fecha(f.inicioH), fecha(f.finH), f.dInicio, f.dFin, f.tfN, f.tfH, f.hcN, f.hcH, ...valNiv(w, f.codigo, f.nombre)]);
      rojoVerde(r.getCell(13), f.dInicio); rojoVerde(r.getCell(14), f.dFin);
    }
    [2, 9, 10, 11, 12].forEach(c => { wp.getColumn(c).numFmt = 'dd-mmm-yy'; });
    [8, 11, 18, 50, 13, 10, 10, 10, 12, 12, 11, 11, 11, 11, 10, 10, 8, 8, ...etqNiv.map(() => 20)].forEach((w, k) => { wp.getColumn(k + 1).width = w; });
    // Concurrency (fase 1: cadenas de retraso y prueba but-for; sin responsables)
    if (ventanas.some(w => w.concurrencia)) {
      const wc = wb.addWorksheet('Concurrency', { views: [{ state: 'frozen', ySplit: 2, xSplit: 4 }] });
      wc.getCell('A1').value = 'Delay chains: critical / near-critical activities of N that did not progress as N planned by the data date of N+1, joined by logic · Own delay (but-for) = tracking finish with only this chain as it was and the others cured − tracking finish with all cured · Responsibility assigned by the analyst (Delay chains tab) after reviewing the project records';
      wc.getCell('A1').font = { italic: true, color: { argb: 'FF5A6A74' } };
      cabecera(wc, 2, ['Window', 'N+1 data date', 'Chain', 'Own delay (d)', 'Concurrent with chains', 'Responsibility', 'Reference', 'Notes', 'Activity ID', 'Activity Name', 'Path in N', 'Float Path (N)', 'Shortfall', 'Planned by (N)', 'Finish N', 'Finish H', 'Finish var. (d)', 'Subcontractor', ...etqNiv]);
      for (const w of ventanas) for (const c of w.concurrencia?.cadenas ?? []) for (const a of c.acts) {
        const as = asigDeCadena(asig[claveVentana(w)], c);
        const r = wc.addRow([w.n, fecha(w.b.fechaDatos), c.k, c.propio, c.concurre.join(', ') || null, as?.parte ? parteDe(as.parte).etq : c.propio > 0 ? 'To assign' : null, as?.ref?.trim() || null, as?.nota?.trim() || null, a.codigo, a.nombre, a.ruta === 'LP' ? 'Longest path' : 'Near-critical', fpX(w, a.codigo), a.deficit, fecha(a.desde), fecha(a.finN), fecha(a.finH), a.dFin, a.subc || null, ...valNiv(w, a.codigo, a.nombre)]);
        rojoVerde(r.getCell(4), c.propio); rojoVerde(r.getCell(17), a.dFin);
        if (c.concurre.length) r.getCell(5).font = { bold: true, color: { argb: 'FFB30000' } };
        if (as?.parte) r.getCell(6).font = { bold: true, color: { argb: 'FF' + parteDe(as.parte).color.slice(1) } };
      }
      [2, 14, 15, 16].forEach(c => { wc.getColumn(c).numFmt = 'dd-mmm-yy'; });
      [8, 11, 7, 10, 14, 16, 24, 30, 18, 50, 13, 10, 40, 12, 11, 11, 10, 18, ...etqNiv.map(() => 20)].forEach((w, k) => { wc.getColumn(k + 1).width = w; });
    }
    // Revisions
    const wr = wb.addWorksheet('Revisions', { views: [{ state: 'frozen', ySplit: 1, xSplit: 3 }] });
    cabecera(wr, 1, ['Window', 'N+1 data date', 'Type', 'Predecessor', 'Activity ID (successor)', 'Activity Name', 'Before (N)', 'After (N+1)', 'Path (H / N+1)', 'Float Path (N)', ...etqNiv]);
    const nombreTipo = new Map(TIPOS_REVISION.map(t => [t.id, t.nombre]));
    for (const w of ventanas) for (const x of w.revisiones) {
      const r = wr.addRow([w.n, fecha(w.b.fechaDatos), nombreTipo.get(x.tipo), x.pred || null, x.codigo, x.nombre, x.antes || null, x.despues || null, x.ruta === 'LP' ? 'Longest path' : x.ruta === 'NC' ? 'Near-critical' : null, fpX(w, x.codigo) ?? fpX(w, x.pred), ...valNiv(w, x.codigo, x.nombre).map((y, j) => y ?? (x.pred && nivelesX[j] !== 'fase' ? valorCampo(w, x.pred, '', nivelesX[j]) || null : null))]);
      if (x.ruta === 'LP') r.getCell(9).font = { bold: true, color: { argb: 'FFB30000' } };
    }
    wr.getColumn(2).numFmt = 'dd-mmm-yy';
    [8, 11, 34, 18, 18, 50, 24, 24, 14, 10, ...etqNiv.map(() => 20)].forEach((w, k) => { wr.getColumn(k + 1).width = w; });
    // Nuisances
    const wn = wb.addWorksheet('Nuisances', { views: [{ state: 'frozen', ySplit: 1 }] });
    cabecera(wn, 1, ['Window', 'N+1 data date', 'Type', 'Activity ID / option', 'Activity Name', 'Before (N)', 'After (N+1)']);
    const nombreMol = new Map(TIPOS_MOLESTIA.map(t => [t.id, t.nombre]));
    for (const w of ventanas) for (const x of w.molestias) wn.addRow([w.n, fecha(w.b.fechaDatos), nombreMol.get(x.tipo), x.codigo, x.nombre || null, x.antes, x.despues]);
    wn.getColumn(2).numFmt = 'dd-mmm-yy';
    [8, 11, 40, 22, 50, 30, 30].forEach((w, k) => { wn.getColumn(k + 1).width = w; });
    // Milestones
    if (ventanas.some(w => w.hitos.length)) {
      const wm = wb.addWorksheet('Milestones', { views: [{ state: 'frozen', ySplit: 1 }] });
      cabecera(wm, 1, ['Window', 'N+1 data date', 'Activity ID', 'Activity Name', 'Finish N', 'Finish H', 'Finish N+1', 'Progress (d)', 'Revisions (d)', 'Total (d)']);
      const dd = (a: number | null, b: number | null) => (a == null || b == null ? null : Math.round(((b - a) / 1440) * 10) / 10);
      for (const w of ventanas) for (const h of w.hitos) {
        const r = wm.addRow([w.n, fecha(w.b.fechaDatos), h.codigo, h.nombre, fecha(h.finN), fecha(h.finH), fecha(h.finN1), dd(h.finN, h.finH), dd(h.finH, h.finN1), dd(h.finN, h.finN1)]);
        [8, 9, 10].forEach(c => rojoVerde(r.getCell(c), r.getCell(c).value as number));
      }
      [2, 5, 6, 7].forEach(c => { wm.getColumn(c).numFmt = 'dd-mmm-yy'; });
      [8, 11, 18, 50, 11, 11, 11, 11, 11, 11].forEach((w, k) => { wm.getColumn(k + 1).width = w; });
    }
    // Files
    const wf = wb.addWorksheet('Files', { views: [{ state: 'frozen', ySplit: 1 }] });
    cabecera(wf, 1, ['#', 'File', 'Data date', 'Project', 'Project name', 'Exported', 'P6 version', 'Activities', 'Relationships', 'Must Finish By', 'Bytes', 'SHA-256', 'Retained logic', 'Progress override']);
    usados.forEach((h, k) => wf.addRow([k + 1, h.archivo, fecha(h.fechaDatos), h.proyecto, h.nombreProyecto, h.exportado, h.version, h.nAct, h.nRel, fecha(h.mustFinishBy), h.bytes, h.sha256, h.opciones.sched_retained_logic || null, h.opciones.sched_progress_override || null]));
    [3, 10].forEach(c => { wf.getColumn(c).numFmt = 'dd-mmm-yy hh:mm'; });
    [5, 36, 16, 10, 30, 12, 8, 10, 12, 16, 12, 68, 9, 9].forEach((w, k) => { wf.getColumn(k + 1).width = w; });
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a');
    const dd = (t: number) => new Date(t * 60000).toISOString().slice(0, 10);
    a.href = url; a.download = `T3_MIP34_windows_${dd(usados[0].fechaDatos)}_${dd(usados[usados.length - 1].fechaDatos)}.xlsx`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  // ── Gráfico: avance y revisiones por período (barras divergentes) y acumulado ──
  const grafico = () => {
    if (!ventanas.length) return null;
    const W = Math.max(520, ventanas.length * 26 + 70), H = 170, mt = 14, mb = 22, ml = 40;
    const vals = ventanas.flatMap(w => [w.dAvance ?? 0, w.dRevision ?? 0]).concat(acumulados, [0]);
    const max = Math.max(...vals, 1), min = Math.min(...vals, -1);
    const y = (x: number) => mt + ((max - x) / (max - min)) * (H - mt - mb);
    const paso = (W - ml - 10) / ventanas.length;
    const bw = Math.min(9, paso / 2.6);
    const linea = acumulados.map((a, k) => `${ml + paso * (k + 0.5)},${y(a)}`).join(' ');
    const ticks = [max, Math.round((max + min) / 2), min].filter((t, k, l) => l.indexOf(t) === k);
    return (
      <svg id="p6-mip-grafico" width={W} height={H} className="block">
        {ticks.map(t => <g key={t}><line x1={ml} x2={W - 6} y1={y(t)} y2={y(t)} stroke="#EEF0FB" /><text x={ml - 4} y={y(t) + 3} fontSize={9} textAnchor="end" fill="#5A6A74">{fVar(t)}</text></g>)}
        <line x1={ml} x2={W - 6} y1={y(0)} y2={y(0)} stroke="#8A8FC9" />
        {ventanas.map((w, k) => {
          const x0 = ml + paso * (k + 0.5);
          const barra = (val: number | null, dx: number, color: string, et: string) => (val ? (
            <rect x={x0 + dx} y={Math.min(y(0), y(val))} width={bw} height={Math.max(1, Math.abs(y(val) - y(0)))} fill={color}>
              <title>{`Window ${w.n} · ${fFecha(w.a.fechaDatos)} → ${fFecha(w.b.fechaDatos)} · ${et}: ${fVar(val)} d`}</title>
            </rect>) : null);
          return (
            <g key={k} data-mip-barra={w.n} onClick={() => elegir(k)} className="cursor-pointer">
              <rect x={ml + paso * k} y={mt} width={paso} height={H - mt - mb} fill={sel === k ? '#EEF0FB' : 'transparent'} />
              {barra(w.dAvance, -bw - 0.5, '#312E81', 'Progress')}
              {barra(w.dRevision, 0.5, '#F59E0B', 'Revisions')}
              {(ventanas.length <= 16 || k % Math.ceil(ventanas.length / 16) === 0) && <text x={x0} y={H - 8} fontSize={8.5} textAnchor="middle" fill="#5A6A74">{fFecha(w.b.fechaDatos).slice(0, 6)}</text>}
            </g>
          );
        })}
        <polyline points={linea} fill="none" stroke="#B30000" strokeWidth={1.5} />
        {acumulados.map((a, k) => <circle key={k} cx={ml + paso * (k + 0.5)} cy={y(a)} r={2.2} fill="#B30000"><title>{`Cumulative after window ${k + 1}: ${fVar(a)} d`}</title></circle>)}
      </svg>
    );
  };

  const th = 'px-1.5 py-1 text-left font-semibold text-[#5A6A74] bg-[#F5F8F9] sticky top-0 z-10 border-b border-[#D5DEE2] whitespace-nowrap';
  const td = 'px-1.5 py-[3px] border-b border-[#EEF2F3] whitespace-nowrap';
  const codigo = (c: string) => <button onClick={() => onIr(c)} className="text-[#312E81] font-semibold hover:underline cursor-pointer" title={`${c} · go to the activity in the open schedule`}>{c}</button>;
  const etiquetaRuta = (r: string) => (r === 'LP' ? <span className="px-1 rounded bg-[#FDE2E2] text-[#B30000] font-semibold">LP</span> : r === 'NC' ? <span className="px-1 rounded bg-[#FEF3C7] text-[#92400E]">near</span> : null);

  const valorDe = valorCampo;
  const celdaFp = (w: Ventana, codigo: string | undefined) => {
    const r = codigo ? w.fp?.[codigo] : undefined;
    return <td className={`${td} text-right ${r && r[0] === 1 ? 'text-[#B30000] font-semibold' : ''}`} data-mip-fp={r ? r[0] : undefined} title={r ? `Float Path ${r[0]} of N · order ${r[1]}` : 'Not in a float path of N'}>{codigo ? textoFp(w, codigo) : ''}</td>;
  };
  /** En relaciones, el de la sucesora o, si no tiene (p. ej. un hito), el de la predecesora. */
  const valorRev = (w: Ventana, r: Revision, k: CampoMip) => valorDe(w, r.codigo, r.nombre, k) || (r.pred && k !== 'fase' ? valorDe(w, r.pred, '', k) : '');
  const niveles = aj.niveles;
  const chevron = (abierto: boolean) => (abierto ? <ChevronDown className="w-3 h-3 inline -mt-0.5" /> : <ChevronRight className="w-3 h-3 inline -mt-0.5" />);
  const sangria = (nivel: number) => 6 + 12 * nivel;
  /** Bandas de agrupación (recursivas) y, en la última, lo que dibuje `hojas`. */
  function pintar<T>(nodos: Nodo<T>[], cols: number, extra: (nd: Nodo<T>) => React.ReactNode, hojas: (items: T[], nivel: number) => React.ReactNode, base = 0,
    resumen?: (items: T[]) => { span: number; celdas: React.ReactNode }): React.ReactNode {
    return nodos.map(nd => {
      const ab = abierto(nd.key), c = BANDA[nd.nivel % BANDA.length], r = resumen?.(nd.items);
      return (
        <React.Fragment key={nd.key}>
          <tr data-mip-grupo={nd.valor} data-mip-grupo-campo={nd.campo} data-mip-grupo-nivel={nd.nivel} onClick={() => alternar(nd.key)} className="cursor-pointer hover:brightness-95" style={{ background: c.bg, color: c.fg }}>
            <td colSpan={r ? r.span : cols} className={`${td} font-semibold`} style={{ paddingLeft: sangria(nd.nivel + base) }}>
              {chevron(ab)} <span className="font-normal opacity-70">{etqCampo(nd.campo)}:</span> <span className={nd.vacio ? 'italic font-normal' : ''}>{nd.valor}</span> · {nd.items.length}{extra(nd)}
            </td>
            {r?.celdas}
          </tr>
          {ab && (nd.hijos.length ? pintar(nd.hijos, cols, extra, hojas, base, resumen) : hojas(nd.items, nd.nivel + 1 + base))}
        </React.Fragment>
      );
    });
  }
  /** Resumen de una banda: inicio más temprano, fin más tardío, menor holgura y status agregado (como las bandas de T₃). */
  const minDe = (xs: (number | null | undefined)[]) => xs.reduce<number | null>((m, x) => (x != null && (m == null || x < m) ? x : m), null);
  const maxF = (xs: (number | null | undefined)[]) => xs.reduce<number | null>((m, x) => (x != null && (m == null || x > m) ? x : m), null);
  const difD = (a: number | null, b: number | null) => (a == null || b == null ? null : Math.round(((b - a) / 1440) * 10) / 10);
  const estadoBanda = (xs: string[]) => {
    const l = xs.filter(x => x === 'NotStart' || x === 'Active' || x === 'Complete');
    if (!l.length) return '';
    return l.every(x => x === 'Complete') ? 'Complete' : l.every(x => x === 'NotStart') ? 'NotStart' : 'Active';
  };
  const cuentaEstados = (xs: string[]) => {
    const n = (s: string) => xs.filter(x => x === s).length;
    return [['NotStart', n('NotStart')], ['Active', n('Active')], ['Complete', n('Complete')], ['(deleted)', n('(deleted)')]].filter(([, k]) => k).map(([s, k]) => `${k} ${est(s as string)}`).join(' · ');
  };
  const celdaTf = (x: number | null) => <td className={`${td} text-right font-semibold ${x != null && x <= 0 ? 'text-[#B30000]' : ''}`}>{x ?? ''}</td>;
  const celdaVar = (x: number | null, title: string) => <td className={`${td} text-right font-semibold ${colVar(x)}`} title={title}>{fVar(x)}</td>;
  const ordenNum = (a: number | null | undefined, b: number | null | undefined) => (aj.desc ? (b ?? -1e9) - (a ?? -1e9) : (a ?? 1e9) - (b ?? 1e9));
  const maxDe = (xs: (number | null | undefined)[]) => xs.reduce<number>((m, x) => (x != null && x > m ? x : m), -1e9);

  const controlesGrupo = () => (
    <div id="p6-mip-niveles" className="flex items-center gap-1 mb-1 text-[#5A6A74]" title="Group the rows of Progress, Delay chains and Revisions (inside each type) by these fields, in this order">
      <span className="whitespace-nowrap">Group by</span>
      {niveles.map((k, n) => (
        <span key={n} className="flex items-center">
          {n > 0 && <span className="mx-0.5">›</span>}
          <select id={`p6-mip-nivel-${n}`} value={k} onChange={e => { const v = [...niveles]; v[n] = e.target.value as CampoMip; setAj({ ...aj, niveles: v }); setPlegados(new Set()); }}
            className="h-[20px] border border-[#C9CDEB] rounded px-0.5 text-[#14212A] bg-white">
            {CAMPOS_MIP.map(c => <option key={c.k} value={c.k} disabled={c.k !== k && niveles.includes(c.k)}>{c.etq}</option>)}
          </select>
          <button data-mip-nivel-quitar={n} onClick={() => { setAj({ ...aj, niveles: niveles.filter((_, j) => j !== n) }); setPlegados(new Set()); }} className="px-0.5 hover:text-[#B30000] cursor-pointer" title="Remove this level">✕</button>
        </span>
      ))}
      {niveles.length < MAX_NIVELES && (
        <button id="p6-mip-nivel-mas" onClick={() => { const libre = CAMPOS_MIP.find(c => !niveles.includes(c.k)); if (libre) { setAj({ ...aj, niveles: [...niveles, libre.k] }); setPlegados(new Set()); } }}
          className="px-1.5 h-[20px] rounded border border-[#C9CDEB] text-[#312E81] hover:bg-[#EEF0FB] cursor-pointer whitespace-nowrap">+ level</button>
      )}
      <button id="p6-mip-orden" onClick={() => setAj({ ...aj, desc: !aj.desc })} className="ml-1 px-1.5 h-[20px] rounded border border-[#C9CDEB] text-[#312E81] hover:bg-[#EEF0FB] cursor-pointer whitespace-nowrap"
        title="Order of the groups and rows: by delay (Progress: finish variance; Delay chains: own delay; Revisions: changes on the longest path, then number of changes)">
        {aj.desc ? 'Largest first ▼' : 'Smallest first ▲'}
      </button>
      <button id="p6-mip-plegar" onClick={() => setPlegados(new Set(['*']))} className="whitespace-nowrap px-1.5 h-[20px] rounded border border-[#C9CDEB] hover:bg-[#EEF0FB] cursor-pointer" title="Collapse all groups">− all</button>
      <button id="p6-mip-abrir" onClick={() => setPlegados(new Set())} className="whitespace-nowrap px-1.5 h-[20px] rounded border border-[#C9CDEB] hover:bg-[#EEF0FB] cursor-pointer" title="Expand all groups">+ all</button>
    </div>
  );

  const concurrencia = (w: Ventana) => {
    const c = w.concurrencia!;
    const conRetraso = c.cadenas.filter(x => x.propio > 0);
    return (
      <div>
        <div id="p6-mip-conc-resumen" className="px-3 py-2 leading-relaxed text-[#14212A] border-b border-[#EEF2F3] bg-[#FAFBFD]">
          <b>{c.sospechosas}</b> critical / near-critical activities of N without the progress N planned by {fFecha(w.b.fechaDatos)} · <b>{c.cadenas.length}</b> delay chain{c.cadenas.length === 1 ? '' : 's'}
          {c.omitidas ? <span className="text-[#92400E]"> (+{c.omitidas} smaller not simulated)</span> : null}
          {' '}· {ajUsados?.seguimiento || 'project finish'}: H {fFecha(c.finH)}, with every chain as planned {fFecha(c.finSinRetrasos)} → <b className={colVar(c.explicado)}>explained {fVar(c.explicado)} d</b> of progress {fVar(w.dAvance)} d
          {' '}· <b className={c.concurrentes > 0 ? 'text-[#B30000]' : ''}>{c.concurrentes > 0 ? `concurrent ${c.concurrentes} d (${conRetraso.length} chains delay the finish on their own)` : conRetraso.length === 1 ? `no concurrency: only chain ${conRetraso[0].k} delays the finish on its own` : 'no chain delays the finish on its own'}</b>
          {c.dominante != null && c.concurrentes > 0 ? <> · chain {c.dominante} alone {fVar(c.solo)} d more</> : null}
          {conRetraso.length > 0 && (() => {
            const manda = cadenasQueMandan(c), todas = cadenasQueRetrasan(c);
            const igual = (a: number[]) => !!verCadenas && verCadenas.length === a.length && a.every(x => verCadenas.includes(x));
            const chip = (id: string, act: boolean, onClick: () => void, cont: React.ReactNode, tit: string, rojo = false) => (
              <button key={id} data-mip-ir-cadena={id} onClick={onClick} title={tit}
                className={`px-1.5 h-[20px] rounded border cursor-pointer whitespace-nowrap ${act ? 'bg-[#FEF3C7] border-[#F59E0B] text-[#92400E] font-semibold' : rojo ? 'border-[#F5B5B5] text-[#B30000] hover:bg-[#FDE2E2]' : 'border-[#C9CDEB] text-[#312E81] hover:bg-[#EEF0FB]'}`}>{cont}</button>
            );
            const ver = (a: number[] | null) => { setVerCadenas(a); setPlegados(new Set()); };
            return (
              <div id="p6-mip-conc-ir" className="flex flex-wrap items-center gap-1 mt-1">
                <span className="text-[#5A6A74] mr-1">Go to:</span>
                {manda.map(k => { const ch = c.cadenas.find(x => x.k === k)!; return chip(String(k), igual([k]), () => ver([k]), <>{manda.length > 1 ? 'Controlling (tie)' : 'Controlling'} · chain {k} · {fVar(ch.propio)} d</>, 'The chain that delays the finish the most on its own (but-for): it sets the delay of the window'); })}
                {todas.filter(k => !manda.includes(k)).map(k => { const ch = c.cadenas.find(x => x.k === k)!; return chip(String(k), igual([k]), () => ver([k]), <>Concurrent · chain {k} · {fVar(ch.propio)} d</>, 'Also delays the finish on its own in the same window', true); })}
                {todas.length > manda.length && chip('todas', igual(todas), () => ver(todas), <>Controlling + concurrent ({todas.length})</>, 'Every chain that delays the finish on its own, together', true)}
                {verCadenas && chip('quitar', false, () => setVerCadenas(null), <>All chains ✕</>, 'Show every chain of the window')}
              </div>
            );
          })()}
          {(() => {
            const r = repartoVentana(w, asig)!;
            const av = asig[claveVentana(w)];
            return (
              <div id="p6-mip-reparto" className="mt-1.5 pt-1.5 border-t border-[#E3E5F6]">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="text-[#312E81]">Apportionment of the progress delay</b>
                  {r.D > 0 ? (
                    <>
                      <span>{fVar(w.dAvance)} d:</span>
                      <RepartoBarra r={r} />
                      <RepartoCifras r={r} largo />
                      {r.sinAsignar > 0 && <span className="text-[#92400E]">· {r.sinAsignar} chain{r.sinAsignar === 1 ? '' : 's'} with own delay to assign</span>}
                    </>
                  ) : <span className="text-[#5A6A74]">no progress delay in this window ({fVar(w.dAvance)} d): nothing to apportion</span>}
                  <span id="p6-mip-asig-estado" className="ml-auto text-[10.5px] text-[#5A6A74]">{estadoAsig === 'saving' ? 'Saving…' : estadoAsig === 'saved' ? 'Saved' : estadoAsig === 'error' ? <span className="text-[#B30000]">Not saved (retry on next change)</span> : ''}</span>
                </div>
                <label className="flex items-center gap-1.5 mt-1">
                  <span className="text-[#5A6A74] whitespace-nowrap">Window note</span>
                  <input id="p6-mip-nota-ventana" value={av?.nota ?? ''} onChange={e => cambiarAsig(w, a => ({ cadenas: a?.cadenas ?? [], nota: e.target.value }))}
                    placeholder="Analyst's note for this window (records reviewed, conclusions…)" className="flex-1 h-[22px] border border-[#C9CDEB] rounded px-1.5" />
                </label>
              </div>
            );
          })()}
          <div className="text-[10.5px] text-[#5A6A74]">Own delay (but-for) = finish with only that chain as it was and the others as N planned − finish with all of them as planned. Assign each chain to a party after reviewing the project records (letters, RFIs, minutes); the progress delay of the window is apportioned with it, taking each party up to its largest own delay: days only the Owner reaches = excusable compensable (EC), Owner and Contractor = concurrent, excusable non-compensable (EN), a neutral event (third party, force majeure) = EN, only the Contractor = non-excusable (NE); days reached by an unassigned chain stay pending (AACE 29R-03 §4.1–4.2). Assignments are saved for your user.</div>
        </div>
        {(() => {
          interface ItemC { a: ActRetraso; c: CadenaRetraso }
          const items: ItemC[] = c.cadenas.filter(ch => !verCadenas || verCadenas.includes(ch.k)).flatMap(ch => ch.acts.map(a => ({ a, c: ch })));
          const filaAct = ({ a }: ItemC, nivel: number) => (
            <tr key={a.codigo} data-mip-cadena-act={a.codigo} className="hover:bg-[#F7F8FC]">
              <td className={td} style={{ paddingLeft: sangria(nivel) + 10 }}>{codigo(a.codigo)}</td>
              <td className={`${td} max-w-[420px] overflow-hidden text-ellipsis`} title={a.nombre}>{a.nombre}</td>
              <td className={td}>{etiquetaRuta(a.ruta)}</td>
              {celdaFp(w, a.codigo)}
              <td className={td}>{a.deficit}</td>
              <td className={`${td} text-right`}>{fFecha(a.desde)}</td>
              <td className={`${td} text-right`}>{fFecha(a.finN)}</td>
              <td className={`${td} text-right`}>{fFecha(a.finH)}</td>
              <td className={`${td} text-right font-semibold ${colVar(a.dFin)}`}>{fVar(a.dFin)}</td>
              <td className={td}>{w.clasif?.[a.codigo]?.scap ?? ''}</td>
              <td className={td}>{a.subc}</td>
            </tr>
          );
          // Resumen de banda: primera fecha prevista, fin más tardío en N y en H, su variación, SCAP y SubC (si son uno solo)
          const resumenC = (as: ActRetraso[], subc?: string) => {
            const fN = maxF(as.map(a => a.finN)), fH = maxF(as.map(a => a.finH));
            const uno = (xs: string[]) => { const u = [...new Set(xs.map(x => x || '(none)'))]; return u.length === 1 ? (u[0] === '(none)' ? '' : u[0]) : `${u.length} …`; };
            const scaps = as.map(a => w.clasif?.[a.codigo]?.scap ?? ''), subcs = as.map(a => a.subc);
            return <>
              <td className={`${td} text-right font-semibold`} title="Earliest date planned by N">{fFecha(minDe(as.map(a => a.desde)))}</td>
              <td className={`${td} text-right font-semibold`} title="Latest finish in N">{fFecha(fN)}</td>
              <td className={`${td} text-right font-semibold`} title="Latest finish in H">{fFecha(fH)}</td>
              {celdaVar(difD(fN, fH), 'Latest finish H − latest finish N (calendar days)')}
              <td className={`${td} font-semibold max-w-[180px] overflow-hidden text-ellipsis`} title={[...new Set(scaps.map(x => x || '(none)'))].join(' · ')}>{uno(scaps)}</td>
              <td className={`${td} font-semibold max-w-[220px] overflow-hidden text-ellipsis`} title={subc ?? [...new Set(subcs.map(x => x || '(none)'))].join(' · ')}>{subc ?? uno(subcs)}</td>
            </>;
          };
          // Fase 2: responsabilidad, referencia y notas de la cadena (debajo de su banda)
          const editorAsig = (ch: CadenaRetraso, nivel: number) => {
            const a = asigDeCadena(asig[claveVentana(w)], ch);
            const poner = (cambio: { parte?: Parte; ref?: string; nota?: string }) => cambiarAsig(w, av => ponerAsig(av, ch, cambio));
            const pa = parteDe(a?.parte ?? '');
            return (
              <tr data-mip-asig={ch.k} className="bg-white border-l-2 border-[#312E81]">
                <td colSpan={11} className={`${td} py-1`} style={{ paddingLeft: sangria(nivel) + 16 }}>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[#5A6A74]">Responsibility</span>
                    <select data-mip-resp={ch.k} value={a?.parte ?? ''} onChange={e => poner({ parte: e.target.value as Parte })}
                      className="h-[22px] border rounded px-1 font-semibold" style={{ color: pa.color, background: pa.fondo, borderColor: pa.k ? pa.color : ch.propio > 0 ? '#F59E0B' : '#C9CDEB' }}>
                      {PARTES.map(p => <option key={p.k} value={p.k} style={{ color: p.color, background: '#fff' }}>{p.etq}</option>)}
                    </select>
                    <input data-mip-ref={ch.k} value={a?.ref ?? ''} onChange={e => poner({ ref: e.target.value })} placeholder="Reference (letters, RFIs, minutes…)"
                      className="w-[260px] h-[22px] border border-[#C9CDEB] rounded px-1.5" />
                    <input data-mip-nota={ch.k} value={a?.nota ?? ''} onChange={e => poner({ nota: e.target.value })} placeholder="Notes"
                      className="flex-1 min-w-[160px] h-[22px] border border-[#C9CDEB] rounded px-1.5" />
                    {a?.fecha && <span className="text-[10px] text-[#5A6A74] whitespace-nowrap" title={a.fecha}>{fFecha(Math.round(Date.parse(a.fecha) / 60000))}</span>}
                  </div>
                </td>
              </tr>
            );
          };
          // Hojas: las cadenas (banda) con sus actividades, por retraso propio
          const hojas = (its: ItemC[], nivel: number, pref: string) => {
            const porCadena = new Map<number, ItemC[]>();
            for (const it of its) (porCadena.get(it.c.k) ?? porCadena.set(it.c.k, []).get(it.c.k)!).push(it);
            return [...porCadena.values()].sort((x, y) => ordenNum(x[0].c.propio, y[0].c.propio) || ordenNum(maxDe(x.map(i => i.a.dFin)), maxDe(y.map(i => i.a.dFin)))).map(l => {
              const ch = l[0].c, key = `${pref}|c${ch.k}`, ab = abierto(key);
              return (
                <React.Fragment key={key}>
                  <tr data-mip-cadena={ch.k} onClick={() => alternar(key)} className="cursor-pointer bg-white hover:bg-[#F7F8FC] border-l-2 border-[#312E81]">
                    <td colSpan={5} className={`${td} font-semibold text-[#312E81]`} style={{ paddingLeft: sangria(nivel) }}>
                      {chevron(ab)} Chain {ch.k} · {ch.acts.length} activit{ch.acts.length === 1 ? 'y' : 'ies'}{l.length < ch.acts.length ? ` (${l.length} here)` : ''} · since {fFecha(ch.desde)}
                      <span className={`ml-2 ${colVar(ch.propio)}`}>own delay {fVar(ch.propio)} d</span>
                      {ch.concurre.length ? <span className="ml-2 px-1 rounded bg-[#FDE2E2] text-[#B30000]">concurrent with chain{ch.concurre.length === 1 ? '' : 's'} {ch.concurre.join(', ')}</span> : null}
                      {(() => { const pa = parteDe(asigDeCadena(asig[claveVentana(w)], ch)?.parte ?? ''); return <span data-mip-parte={pa.k || 'none'} className="ml-2 px-1 rounded font-semibold" style={{ color: pa.color, background: pa.fondo }}>{pa.k ? pa.corto : ch.propio > 0 ? 'to assign' : 'unassigned'}</span>; })()}
                    </td>
                    {resumenC(l.map(i => i.a), ch.subc.join(' · '))}
                  </tr>
                  {editorAsig(ch, nivel)}
                  {ab && [...l].sort((x, y) => ordenNum(x.a.dFin, y.a.dFin)).map(it => filaAct(it, nivel))}
                </React.Fragment>
              );
            });
          };
          const nodos = arbol(items, niveles, (it, k) => valorDe(w, it.a.codigo, it.a.nombre, k), its => maxDe(its.map(i => i.c.propio)) * 1e4 + maxDe(its.map(i => i.a.dFin)), aj.desc, `cc${w.n}`);
          const extra = (nd: Nodo<ItemC>) => {
            const prop = maxDe(nd.items.map(i => i.c.propio)), nCad = new Set(nd.items.map(i => i.c.k)).size;
            return <><span className="ml-1 font-normal">activit{nd.items.length === 1 ? 'y' : 'ies'} in {nCad} chain{nCad === 1 ? '' : 's'}</span><span className={`ml-2 ${colVar(prop)}`}>own delay up to {fVar(prop)} d</span></>;
          };
          // Las hojas de cada nodo llevan la clave del nodo para plegar cada cadena por separado
          const pintarC = (ns: Nodo<ItemC>[]): React.ReactNode => ns.map(nd => {
            const ab = abierto(nd.key), col = BANDA[nd.nivel % BANDA.length];
            return (
              <React.Fragment key={nd.key}>
                <tr data-mip-grupo={nd.valor} data-mip-grupo-campo={nd.campo} data-mip-grupo-nivel={nd.nivel} onClick={() => alternar(nd.key)} className="cursor-pointer hover:brightness-95" style={{ background: col.bg, color: col.fg }}>
                  <td colSpan={5} className={`${td} font-semibold`} style={{ paddingLeft: sangria(nd.nivel) }}>
                    {chevron(ab)} <span className="font-normal opacity-70">{etqCampo(nd.campo)}:</span> <span className={nd.vacio ? 'italic font-normal' : ''}>{nd.valor}</span> · {nd.items.length}{extra(nd)}
                  </td>
                  {resumenC(nd.items.map(i => i.a))}
                </tr>
                {ab && (nd.hijos.length ? pintarC(nd.hijos) : hojas(nd.items, nd.nivel + 1, nd.key))}
              </React.Fragment>
            );
          });
          return (
            <table className="w-full border-collapse">
              <thead><tr>{['Activity ID', 'Activity Name', 'Path N', 'FP N', 'Shortfall', 'Planned by (N)', 'Finish N', 'Finish H', 'Finish var.', 'SCAP', 'Subcontractor'].map(x => <th key={x} className={th}>{x}</th>)}</tr></thead>
              <tbody>
                {niveles.length ? pintarC(nodos) : hojas(items, 0, `cc${w.n}`)}
                {!c.cadenas.length && <tr><td colSpan={11} className={`${td} text-[#5A6A74]`}>No critical or near-critical activity fell behind what N planned for the period.</td></tr>}
              </tbody>
            </table>
          );
        })()}
      </div>
    );
  };

  const detalle = () => {
    if (!v) return null;
    const revs = aj.soloRuta ? v.revisiones.filter(r => r.ruta) : v.revisiones;
    const pest: [Pestana, string][] = [
      ['avance', `Progress · critical & near-critical of N (${v.filasAvance.length})`],
      ...(v.concurrencia ? [['concurrencia', `Delay chains (${v.concurrencia.cadenas.length}${v.concurrencia.cadenas.filter(c => c.propio > 0).length > 1 ? ' · concurrent' : ''})`] as [Pestana, string]] : []),
      ['revisiones', `Revisions (${v.revisiones.length} · ${v.revisiones.filter(r => r.ruta === 'LP').length} on LP)`],
      ['molestias', `Nuisances (${v.molestias.length})`],
      ...(v.hitos.length ? [['hitos', `Milestones (${v.hitos.length})`] as [Pestana, string]] : []),
      ['chequeos', `Checks (${v.avisos.length})`],
    ];
    return (
      <div id="p6-mip-detalle" className="flex flex-col min-h-0 flex-1 border-t border-[#D5DEE2]">
        <div className="flex items-center gap-1 px-3 pt-2 border-b border-[#D5DEE2] bg-[#FAFBFD]">
          <b className="text-[#312E81] mr-2 whitespace-nowrap">Window {v.n} · {fFecha(v.a.fechaDatos)} → {fFecha(v.b.fechaDatos)}</b>
          {pest.map(([id, txt]) => (
            <button key={id} data-mip-pestana={id} onClick={() => setPestana(id)}
              className={`px-2.5 py-1 rounded-t border border-b-0 cursor-pointer whitespace-nowrap ${pestana === id ? 'bg-white border-[#D5DEE2] text-[#312E81] font-semibold' : 'border-transparent text-[#5A6A74] hover:text-[#312E81]'}`}>{txt}</button>
          ))}
        </div>
        {(pestana === 'avance' || pestana === 'concurrencia' || pestana === 'revisiones') && (
          <div className="flex items-center gap-4 px-3 pt-1 border-b border-[#EEF2F3] bg-white">
            {controlesGrupo()}
            {pestana === 'revisiones' && (
              <label className="mb-1 flex items-center gap-1 text-[#5A6A74]" title="Only the changes on activities of the longest path or near-critical in H or N+1">
                <input id="p6-mip-solo-ruta" type="checkbox" checked={aj.soloRuta} onChange={e => setAj({ ...aj, soloRuta: e.target.checked })} /> Only longest path / near-critical
              </label>
            )}
            <span id="p6-mip-casi-usado" className={`ml-auto mb-1 whitespace-nowrap ${casiUsada.modo === 'periodo' && casiUsada.valor === 1 ? 'text-[#5A6A74]' : 'text-[#92400E] font-semibold'}`}
              title="Near-critical threshold used in this analysis (on the float to the tracked finish, by logic only). Change it in «Near-critical ≤» and run again.">
              Near-critical: {textoCasiCritica(casiUsada, v.diasPeriodo)}
            </span>
          </div>
        )}
        <div className="flex-1 overflow-auto">
          {pestana === 'avance' && (() => {
            const filaAv = (f: FilaAvance, nivel: number) => (
              <tr key={f.codigo} data-mip-avance={f.codigo} className="hover:bg-[#F7F8FC]">
                <td className={td} style={{ paddingLeft: sangria(nivel) + (nivel ? 10 : 0) }}>{codigo(f.codigo)}</td>
                <td className={`${td} max-w-[420px] overflow-hidden text-ellipsis`} title={f.nombre}>{f.nombre}</td>
                <td className={td}>{etiquetaRuta(f.ruta)}</td>
                <td className={td}>{f.lpH ? etiquetaRuta('LP') : ''}</td>
                {celdaFp(v, f.codigo)}
                <td className={td}>{est(f.estadoN)} → {est(f.estadoN1)}</td>
                <td className={`${td} text-right`}>{fFecha(f.inicioN)}</td>
                <td className={`${td} text-right`}>{fFecha(f.inicioH)}</td>
                <td className={`${td} text-right ${colVar(f.dInicio)}`}>{fVar(f.dInicio)}</td>
                <td className={`${td} text-right`}>{fFecha(f.finN)}</td>
                <td className={`${td} text-right`}>{fFecha(f.finH)}</td>
                <td className={`${td} text-right font-semibold ${colVar(f.dFin)}`}>{fVar(f.dFin)}</td>
                <td className={`${td} text-right ${f.tfN != null && f.tfN <= 0 ? 'text-[#B30000]' : ''}`}>{f.tfN ?? ''}</td>
                <td className={`${td} text-right ${f.tfH != null && f.tfH <= 0 ? 'text-[#B30000]' : ''}`}>{f.tfH ?? ''}</td>
                <td className={`${td} text-right font-semibold ${f.hcN != null && f.hcN <= 0 ? 'text-[#B30000]' : ''}`} data-mip-hc={f.codigo}>{f.hcN ?? ''}</td>
                <td className={`${td} text-right ${f.hcH != null && f.hcH <= 0 ? 'text-[#B30000]' : ''}`}>{f.hcH ?? ''}</td>
              </tr>
            );
            const hojas = (items: FilaAvance[], nivel: number) => [...items].sort((a, b) => ordenNum(a.dFin, b.dFin) || (a.inicioN ?? 0) - (b.inicioN ?? 0)).map(f => filaAv(f, nivel));
            const nodos = arbol(v.filasAvance, niveles, (f, k) => valorDe(v, f.codigo, f.nombre, k), fs => maxDe(fs.map(f => f.dFin)), aj.desc, `av${v.n}`);
            const extra = (nd: Nodo<FilaAvance>) => {
              const peor = maxDe(nd.items.map(f => f.dFin)), lp = nd.items.filter(f => f.ruta === 'LP').length;
              return <>{peor > -1e9 && <span className={`ml-2 ${colVar(peor)}`}>worst finish var. {fVar(peor)} d</span>}{lp ? <span className="ml-2 text-[#B30000] font-normal">{lp} on longest path</span> : null}</>;
            };
            const resumenAv = (fs: FilaAvance[]) => {
              const iN = minDe(fs.map(f => f.inicioN)), iH = minDe(fs.map(f => f.inicioH)), fN = maxF(fs.map(f => f.finN)), fH = maxF(fs.map(f => f.finH));
              const eN = estadoBanda(fs.map(f => f.estadoN)), e1 = estadoBanda(fs.map(f => f.estadoN1));
              return {
                span: 5,
                celdas: <>
                  <td className={`${td} font-semibold`} data-mip-grupo-estado title={`N: ${cuentaEstados(fs.map(f => f.estadoN))}\nN+1: ${cuentaEstados(fs.map(f => f.estadoN1))}`}>{est(eN)} → {est(e1)}</td>
                  <td className={`${td} text-right font-semibold`} title="Earliest start in N">{fFecha(iN)}</td>
                  <td className={`${td} text-right font-semibold`} title="Earliest start in H">{fFecha(iH)}</td>
                  {celdaVar(difD(iN, iH), 'Earliest start H − earliest start N (calendar days)')}
                  <td className={`${td} text-right font-semibold`} title="Latest finish in N">{fFecha(fN)}</td>
                  <td className={`${td} text-right font-semibold`} title="Latest finish in H">{fFecha(fH)}</td>
                  {celdaVar(difD(fN, fH), 'Latest finish H − latest finish N (calendar days); the worst activity is in the label')}
                  {celdaTf(minDe(fs.map(f => f.tfN)))}
                  {celdaTf(minDe(fs.map(f => f.tfH)))}
                  {celdaTf(minDe(fs.map(f => f.hcN)))}
                  {celdaTf(minDe(fs.map(f => f.hcH)))}
                </>,
              };
            };
            return (
              <table className="w-full border-collapse">
                <thead><tr>{['Activity ID', 'Activity Name', 'Path N', 'LP in H', 'FP N', 'Status N → N+1', 'Start N', 'Start H', 'Start var.', 'Finish N', 'Finish H', 'Finish var.', 'TF N', 'TF H', 'Fl. to finish N', 'Fl. to finish H'].map(c => <th key={c} className={th} title={c.startsWith('Fl.') ? 'Float to the finish being tracked (project finish or tracking activity), by logic only: without the activities\' own constraints or Must Finish By (work days). This is what makes an activity critical (≤ 0) or near-critical (≤ the period).' : c.startsWith('TF') ? 'Total Float as in P6 (with constraints and Must Finish By)' : undefined}>{c}</th>)}</tr></thead>
                <tbody>{niveles.length ? pintar(nodos, 16, extra, hojas, 0, resumenAv) : hojas(v.filasAvance, 0)}</tbody>
              </table>
            );
          })()}
          {pestana === 'concurrencia' && v.concurrencia && concurrencia(v)}
          {pestana === 'revisiones' && (() => {
            const pesoRev = (rs: Revision[]) => rs.filter(r => r.ruta === 'LP').length * 1e6 + rs.filter(r => r.ruta === 'NC').length * 1e3 + rs.length;
            const filaRev = (r: Revision, k: number, nivel: number) => (
              <tr key={`${r.tipo}|${r.pred ?? ''}|${r.codigo}|${k}`} data-mip-revision={r.codigo} className="hover:bg-[#F7F8FC]">
                <td className={td} style={{ paddingLeft: sangria(nivel) + 10 }}>{r.tipo === 'calendario_dias' || r.tipo === 'must_finish_by' ? r.codigo : codigo(r.pred || r.codigo)}</td>
                <td className={td}>{r.pred ? <>→ {codigo(r.codigo)}</> : ''}</td>
                <td className={`${td} max-w-[420px] overflow-hidden text-ellipsis`} title={r.nombre}>{r.nombre}</td>
                <td className={td}>{r.antes}</td>
                <td className={td}>{r.despues}</td>
                <td className={td}>{etiquetaRuta(r.ruta)}</td>
                {celdaFp(v, v.fp?.[r.codigo] ? r.codigo : r.pred)}
              </tr>
            );
            const rango = (r: Revision) => (r.ruta === 'LP' ? 2 : r.ruta === 'NC' ? 1 : 0);
            const hojas = (rs: Revision[], nivel: number) => [...rs].sort((a, b) => (aj.desc ? rango(b) - rango(a) : rango(a) - rango(b))).map((r, k) => filaRev(r, k, nivel));
            const extra = (nd: Nodo<Revision>) => {
              const lp = nd.items.filter(r => r.ruta === 'LP').length, nc = nd.items.filter(r => r.ruta === 'NC').length;
              return <>{lp ? <span className="ml-2 text-[#B30000]">{lp} on longest path</span> : null}{nc ? <span className="ml-2 text-[#92400E] font-normal">{nc} near-critical</span> : null}</>;
            };
            const tipos = TIPOS_REVISION.map(t => ({ t, l: revs.filter(r => r.tipo === t.id) })).filter(x => x.l.length)
              .sort((a, b) => (aj.desc ? pesoRev(b.l) - pesoRev(a.l) : pesoRev(a.l) - pesoRev(b.l)));
            return (
              <table className="w-full border-collapse">
                <thead><tr>{['Activity ID / Predecessor', 'Successor', 'Activity Name', 'Before (N)', 'After (N+1)', 'Path', 'FP N'].map(c => <th key={c} className={th}>{c}</th>)}</tr></thead>
                <tbody>
                  {tipos.map(({ t, l }) => {
                    const ab = tiposAbiertos.has(t.id);
                    const enLp = l.filter(r => r.ruta === 'LP').length, nc = l.filter(r => r.ruta === 'NC').length;
                    const nodos = arbol(l, niveles, (r, k) => valorRev(v, r, k), pesoRev, aj.desc, `rv${v.n}|${t.id}`);
                    return (
                      <React.Fragment key={t.id}>
                        <tr data-mip-tipo={t.id} onClick={() => setTiposAbiertos(s => { const n = new Set(s); if (n.has(t.id)) n.delete(t.id); else n.add(t.id); return n; })}
                          className="cursor-pointer bg-[#312E81] text-white hover:bg-[#1E1B4B]">
                          <td colSpan={7} className={`${td} font-semibold`}>
                            {chevron(ab)} {t.nombre} · {l.length}
                            {enLp ? <span className="ml-2 text-[#FCA5A5]">{enLp} on longest path</span> : null}
                            {nc ? <span className="ml-2 text-[#FDE68A]">{nc} near-critical</span> : null}
                          </td>
                        </tr>
                        {ab && (niveles.length ? pintar(nodos, 7, extra, hojas, 1) : hojas(l, 1))}
                      </React.Fragment>
                    );
                  })}
                  {!revs.length && <tr><td colSpan={7} className={`${td} text-[#5A6A74]`}>No revisions{aj.soloRuta ? ' on the longest path or near-critical' : ''}.</td></tr>}
                </tbody>
              </table>
            );
          })()}
          {pestana === 'molestias' && (
            <table className="w-full border-collapse">
              <thead><tr>{['Type', 'Activity ID / option', 'Activity Name', 'Before (N)', 'After (N+1)'].map(c => <th key={c} className={th}>{c}</th>)}</tr></thead>
              <tbody>
                {v.molestias.map((x, k) => (
                  <tr key={k} data-mip-molestia={x.tipo} className="hover:bg-[#F7F8FC]">
                    <td className={td}>{TIPOS_MOLESTIA.find(t => t.id === x.tipo)?.nombre}</td>
                    <td className={td}>{x.tipo === 'opciones' ? x.codigo : codigo(x.codigo)}</td>
                    <td className={`${td} max-w-[420px] overflow-hidden text-ellipsis`} title={x.nombre}>{x.nombre}</td>
                    <td className={td}>{x.antes}</td>
                    <td className={td}>{x.despues}</td>
                  </tr>
                ))}
                {!v.molestias.length && <tr><td colSpan={5} className={`${td} text-[#5A6A74]`}>None.</td></tr>}
              </tbody>
            </table>
          )}
          {pestana === 'hitos' && (
            <table className="w-full border-collapse">
              <thead><tr>{['Activity ID', 'Activity Name', 'Finish N', 'Finish H', 'Finish N+1', 'Progress', 'Revisions', 'Total'].map(c => <th key={c} className={th}>{c}</th>)}</tr></thead>
              <tbody>
                {v.hitos.map(h => {
                  const d = (a: number | null, b: number | null) => (a == null || b == null ? null : Math.round(((b - a) / 1440) * 10) / 10);
                  return (
                    <tr key={h.codigo} data-mip-hito={h.codigo}>
                      <td className={td}>{codigo(h.codigo)}</td><td className={td}>{h.nombre}</td>
                      <td className={`${td} text-right`}>{fFecha(h.finN)}</td><td className={`${td} text-right`}>{fFecha(h.finH)}</td><td className={`${td} text-right`}>{fFecha(h.finN1)}</td>
                      {[d(h.finN, h.finH), d(h.finH, h.finN1), d(h.finN, h.finN1)].map((x, k) => <td key={k} className={`${td} text-right font-semibold ${colVar(x)}`}>{fVar(x)}</td>)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          {pestana === 'chequeos' && (
            <div className="p-3 leading-relaxed text-[#14212A] space-y-2">
              {v.avisos.length ? <ul className="list-disc pl-5 text-[#92400E]">{v.avisos.map((a, k) => <li key={k}>{a}</li>)}</ul> : <div className="text-[#15803D]">No warnings: progress slippage within the period, engine reproduces the stored dates of N and N+1, Retained Logic in both.</div>}
              <div className="text-[#5A6A74]">
                Progress applied to H: {v.avance.inicios} actual starts, {v.avance.fines} actual finishes, {v.avance.pct} higher % complete, {v.avance.restante} lower remaining durations.
                {' '}Longest path: N {v.lpN} · H {v.lpH} · N+1 {v.lpN1} activities.
                {' '}Engine check (activities with an early finish different from the XER): N {v.motorN.distintas}, N+1 {v.motorN1.distintas}.
              </div>
              <div className="text-[#5A6A74]">N: {v.a.archivo} · {v.a.proyecto} · SHA-256 {v.a.sha256.slice(0, 16)}… · N+1: {v.b.archivo} · {v.b.proyecto} · SHA-256 {v.b.sha256.slice(0, 16)}…</div>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className={`fixed inset-0 z-[70] bg-black/30 flex items-center justify-center p-3 ${visible ? '' : 'hidden'}`} onClick={onCerrar}>
      <div id="p6-mip" className="bg-white rounded-xl shadow-2xl w-full max-w-[1800px] h-[92vh] flex flex-col text-xs text-[#14212A]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-[#D5DEE2]">
          <SplitSquareHorizontal className="w-4 h-4 text-[#312E81]" />
          <b className="text-sm">Window Analysis · MIP 3.4</b>
          <span className="text-[#5A6A74] truncate" title="AACE RP 29R-03 Forensic Schedule Analysis, MIP 3.4 Observational / Dynamic / Contemporaneous Split (half-step / bifurcated windows)">
            AACE 29R-03 · each update period split into progress (half-step H − N) and revisions (N+1 − H) · calendar days, + = delay
          </span>
          <button id="p6-mip-exportar" onClick={exportar} disabled={!ventanas.length}
            className="ml-auto shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#C9CDEB] text-[#312E81] font-semibold hover:bg-[#EEF0FB] cursor-pointer disabled:opacity-40">
            <Download className="w-3.5 h-3.5" /> Export Excel
          </button>
          <button onClick={onCerrar} className="p-1 hover:bg-[#F5F8F9] rounded cursor-pointer" title="Close (the analysis stays until you leave T₃)"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex flex-1 min-h-0">
          {/* Actualizaciones */}
          <div className="w-[360px] shrink-0 flex flex-col border-r border-[#D5DEE2]">
            <div className="px-3 py-2 border-b border-[#D5DEE2] bg-[#FAFBFD] space-y-1.5">
              <div className="flex items-center gap-2">
                <input ref={inputRef} type="file" accept=".xer" multiple className="hidden" onChange={e => { agregar(e.target.files); e.target.value = ''; }} />
                <button id="p6-mip-archivos" onClick={() => inputRef.current?.click()}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#312E81] text-white font-semibold hover:bg-[#1E1B4B] cursor-pointer">
                  <FileUp className="w-3.5 h-3.5" /> Add XER files…
                </button>
                <button id="p6-mip-limpiar" onClick={() => { setArchivos([]); setVentanas([]); setSel(null); }} disabled={!archivos.length}
                  className="px-2 py-1 rounded border border-[#D5DEE2] text-[#5A6A74] hover:bg-[#F5F8F9] cursor-pointer disabled:opacity-40" title="Remove all files">Clear</button>
              </div>
              <label className="flex items-center gap-1.5 text-[#14212A]" title="Add the schedule open in T₃ (with its unsaved changes) as one more update of the chain, by its data date">
                <input id="p6-mip-actual" type="checkbox" checked={hayActual} disabled={!m} onChange={e => incluirActual(e.target.checked)} /> Include the open T₃ schedule
              </label>
              <div className="text-[10.5px] text-[#5A6A74] leading-snug">Files are read in this browser only, two at a time, and are not stored. Activities are matched by Activity ID.</div>
            </div>
            <div className="flex-1 overflow-auto">
              <table className="w-full border-collapse">
                <thead><tr><th className={th}>#</th><th className={th}>Data date</th><th className={th}>File</th><th className={`${th} text-right`}>Act.</th><th className={th} /></tr></thead>
                <tbody>
                  {cadena.map(({ a, dup }, k) => (
                    <tr key={a.id} data-mip-archivo={a.huella!.archivo} className={dup ? 'opacity-50' : ''}>
                      <td className={`${td} text-[#5A6A74]`}>{dup ? '' : cadena.slice(0, k + 1).filter(c => !c.dup).length}</td>
                      <td className={td}>{fFechaHora(a.huella!.fechaDatos)}</td>
                      <td className={`${td} max-w-[150px] overflow-hidden text-ellipsis`} title={`${a.huella!.archivo}\n${a.huella!.proyecto} · ${a.huella!.nombreProyecto}\nexported ${a.huella!.exportado} · P6 ${a.huella!.version}\nSHA-256 ${a.huella!.sha256}${dup ? `\nSame data date as ${dup}: not used` : ''}`}>
                        {a.file ? a.huella!.archivo : <i className="text-[#312E81]">open T₃ schedule</i>}
                        {dup && <span className="ml-1 text-[#B30000]">dup.</span>}
                      </td>
                      <td className={`${td} text-right`}>{a.huella!.nAct.toLocaleString('en-US')}</td>
                      <td className={td}><button onClick={() => setArchivos(prev => prev.filter(p => p.id !== a.id))} className="text-[#5A6A74] hover:text-[#B30000] cursor-pointer" title="Remove"><Trash2 className="w-3 h-3" /></button></td>
                    </tr>
                  ))}
                  {archivos.filter(a => !a.huella).map(a => (
                    <tr key={a.id}><td className={td} /><td colSpan={4} className={`${td} ${a.error ? 'text-[#B30000]' : 'text-[#5A6A74]'}`}>{a.file?.name}: {a.error || 'reading…'}</td></tr>
                  ))}
                  {!archivos.length && <tr><td colSpan={5} className="p-3 text-[#5A6A74] leading-relaxed">Add the XER of each update (e.g. the weekly cuts exported from Primavera). They are put in order by data date; each pair of consecutive updates is one window.</td></tr>}
                </tbody>
              </table>
            </div>
            <div className="px-3 py-2 border-t border-[#D5DEE2] bg-[#FAFBFD] space-y-1.5">
              <label className="flex items-center gap-1.5" title="Activity whose finish tracks the gain or loss of time (3.4.E.2). Empty = the project finish (latest early finish).">
                <span className="w-[92px] text-[#5A6A74]">Tracking activity</span>
                <input id="p6-mip-seguimiento" value={aj.seguimiento} onChange={e => setAj({ ...aj, seguimiento: e.target.value })} placeholder="Project finish"
                  className="flex-1 h-[22px] border border-[#C9CDEB] rounded px-1.5" />
              </label>
              <label className="flex items-center gap-1.5" title="Interim milestones also tracked (3.4.E.5), Activity IDs separated by commas">
                <span className="w-[92px] text-[#5A6A74]">Interim milestones</span>
                <input id="p6-mip-hitos" value={aj.hitos} onChange={e => setAj({ ...aj, hitos: e.target.value })} placeholder="e.g. 16.Fin, AC7"
                  className="flex-1 h-[22px] border border-[#C9CDEB] rounded px-1.5" />
              </label>
              <label className="flex items-center gap-1.5" title="Phase 1 of concurrency: per window, the chains of critical / near-critical activities that did not progress as planned and a but-for test of each one (one more scheduling per chain; ~0.5 s per window)">
                <input id="p6-mip-concurrencia" type="checkbox" checked={aj.concurrencia} onChange={e => setAj({ ...aj, concurrencia: e.target.checked })} /> Delay chains &amp; concurrency (but-for)
              </label>
              <div className="flex items-center gap-1.5" title={`Near-critical threshold on the float to the tracked finish (by logic only). ${MODOS_CASI.find(x => x.k === aj.casi.modo)!.ayuda} Applies to Progress, Delay chains and the LP / near marks of Revisions.`}>
                <span className="w-[92px] text-[#5A6A74]">Near-critical ≤</span>
                <input id="p6-mip-casi-valor" type="number" min={LIMITES_CASI_CRITICA[aj.casi.modo][0]} max={LIMITES_CASI_CRITICA[aj.casi.modo][1]} step={MODOS_CASI.find(x => x.k === aj.casi.modo)!.paso}
                  value={aj.casi.valor} onChange={e => setAj({ ...aj, casi: normalizarCasiCritica({ modo: aj.casi.modo, valor: e.target.value === '' ? 0 : Number(e.target.value) }) })}
                  className={`w-[58px] h-[22px] border rounded px-1.5 text-right ${aj.casi.modo === 'periodo' && aj.casi.valor === 1 ? 'border-[#C9CDEB]' : 'border-[#F59E0B] bg-[#FEF3C7]'}`} />
                <select id="p6-mip-casi-modo" value={aj.casi.modo} onChange={e => { const k = e.target.value as ModoCasiCritica; setAj({ ...aj, casi: { modo: k, valor: MODOS_CASI.find(x => x.k === k)!.def } }); }}
                  className="flex-1 h-[22px] border border-[#C9CDEB] rounded px-1 bg-white">
                  {MODOS_CASI.map(x => <option key={x.k} value={x.k}>{x.unidad}</option>)}
                </select>
                {!(aj.casi.modo === 'periodo' && aj.casi.valor === 1) && (
                  <button id="p6-mip-casi-def" onClick={() => setAj({ ...aj, casi: CASI_CRITICA_DEF })} className="text-[#5A6A74] hover:text-[#312E81] cursor-pointer" title="Back to the default: the period (AACE 29R-03 §3.4.G)">↺</button>
                )}
              </div>
              {proyectos.size > 1 && <div className="text-[#92400E]">The files have different project names ({[...proyectos].join(' / ')}).</div>}
              <div className="flex items-center gap-2">
                {progreso ? (
                  <>
                    <button id="p6-mip-cancelar" onClick={() => { cancelar.current = true; }} className="flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#B30000] text-[#B30000] font-semibold cursor-pointer"><Square className="w-3 h-3" /> Stop</button>
                    <div className="flex-1 min-w-0">
                      <div className="h-1.5 rounded bg-[#EEF0FB] overflow-hidden"><div className="h-full bg-[#312E81]" style={{ width: `${((progreso.k + 1) / progreso.n) * 100}%` }} /></div>
                      <div className="text-[10.5px] text-[#5A6A74] truncate">{progreso.k + 1}/{progreso.n} · {progreso.texto}</div>
                    </div>
                  </>
                ) : (
                  <button id="p6-mip-correr" onClick={correr} disabled={enCadena.length < 2 || leyendo}
                    className="flex items-center gap-1 px-3 py-1 rounded-lg bg-[#312E81] text-white font-semibold hover:bg-[#1E1B4B] cursor-pointer disabled:opacity-40">
                    <Play className="w-3.5 h-3.5" /> Run {Math.max(0, enCadena.length - 1)} window{enCadena.length - 1 === 1 ? '' : 's'}
                  </button>
                )}
              </div>
              {error && <div className="text-[#B30000]">{error}</div>}
            </div>
          </div>
          {/* Resultados */}
          <div className="flex-1 min-w-0 flex flex-col">
            {!ventanas.length ? (
              <div className="p-6 text-[#5A6A74] leading-relaxed max-w-[860px] space-y-2">
                <p><b className="text-[#312E81]">How it works (AACE RP 29R-03, MIP 3.4).</b> For each pair of consecutive updates N → N+1 a half-step H is built: a copy of N with only the progress reported in N+1 (actual starts, actual finishes, increased % complete, decreased remaining duration) scheduled at the data date of N+1. With the same CPM engine:</p>
                <ul className="list-disc pl-5">
                  <li><b>Progress</b> = finish of H − finish of N: time gained or lost by the work done (or not done) in the period.</li>
                  <li><b>Revisions</b> = finish of N+1 − finish of H: time gained or lost by non-progress changes (activities and relationships added or deleted, lags, constraints, durations, calendars…).</li>
                  <li>Progress + Revisions = the change between N and N+1, and the sum of all windows = the change between the first and the last update.</li>
                </ul>
                <p>Each window lists the critical and near-critical activities of N (longest path, or float to the tracked finish ≤ the near-critical threshold —by default the period, §3.4.G; set it in «Near-critical ≤»—, by logic only: an activity whose negative float comes from its own constraint does not count), every non-progress revision (marked when it is on the longest path or near-critical of H or N+1) and the «nuisances» the analyst must review case by case: actual dates changed after being reported, progress reversed, renamed activities, scheduling options changed.</p>
              </div>
            ) : (
              <>
                <div className="flex gap-3 px-3 py-2 border-b border-[#D5DEE2] items-stretch">
                  <div id="p6-mip-total" className={`grid ${ventanas.some(w => w.concurrencia) ? 'grid-cols-5' : 'grid-cols-3'} gap-2 shrink-0 content-start`}>
                    {([['Progress', tot.avance], ['Revisions', tot.revision], ['Total', tot.total]] as [string, number][]).map(([n, x]) => (
                      <div key={n} className="rounded-lg border border-[#C9CDEB] px-3 py-1.5 min-w-[92px]">
                        <div className="text-[10px] text-[#5A6A74]">{n}</div>
                        <div className={`text-lg font-bold leading-tight ${colVar(x)}`}>{fVar(x)} d</div>
                      </div>
                    ))}
                    {ventanas.some(w => w.concurrencia) && (
                      <div id="p6-mip-conc-total" className="rounded-lg border border-[#C9CDEB] px-3 py-1.5 min-w-[92px]" title={`Delay chains explain ${fVar(tot.explicado)} d of the progress variance; in ${tot.ventanasConcurrencia} window(s) two or more chains delay the finish on their own`}>
                        <div className="text-[10px] text-[#5A6A74]">Concurrent</div>
                        <div className={`text-lg font-bold leading-tight ${tot.concurrentes > 0 ? 'text-[#B30000]' : 'text-[#14212A]'}`}>{tot.concurrentes} d</div>
                        <div className="text-[10px] text-[#5A6A74]">{tot.ventanasConcurrencia} window{tot.ventanasConcurrencia === 1 ? '' : 's'}</div>
                      </div>
                    )}
                    {ventanas.some(w => w.concurrencia) && (
                      <div id="p6-mip-reparto-total" className="rounded-lg border border-[#C9CDEB] px-3 py-1.5 min-w-[150px]" title="Progress delay of the windows with delay, apportioned with the responsibility assigned to each chain (Delay chains tab)">
                        <div className="text-[10px] text-[#5A6A74]">Apportioned · {totRep.D} d</div>
                        <div className="leading-tight text-[11px]">
                          {CLASES_REPARTO.filter(c => c.k !== 'sinExplicar' || totRep.sinExplicar > 0).map(c => (
                            <div key={c.k} className="flex justify-between gap-2" style={{ color: c.color }}><span>{c.corto}</span><b>{totRep[c.k]} d</b></div>
                          ))}
                        </div>
                      </div>
                    )}
                    <div className={`${ventanas.some(w => w.concurrencia) ? 'col-span-5' : 'col-span-3'} text-[10.5px] text-[#5A6A74] leading-snug`}>
                      {ajUsados?.seguimiento || 'Project finish'}: {fFecha(tot.finPrimero)} ({fFecha(ventanas[0].a.fechaDatos)}) → {fFecha(tot.finUltimo)} ({fFecha(ventanas[ventanas.length - 1].b.fechaDatos)})
                      {tot.directo != null && Math.abs(tot.directo - tot.total) > 0.05 ? <span className="text-[#B30000]"> · sum ≠ direct difference ({fVar(tot.directo)})</span> : <span> · sum = direct difference ✓</span>}
                    </div>
                  </div>
                  <div className="flex-1 min-w-0 overflow-x-auto">
                    {grafico()}
                    <div className="flex gap-3 text-[10px] text-[#5A6A74]"><span><i className="inline-block w-2.5 h-2.5 bg-[#312E81] mr-1 align-middle" />Progress</span><span><i className="inline-block w-2.5 h-2.5 bg-[#F59E0B] mr-1 align-middle" />Revisions</span><span><i className="inline-block w-3 h-0.5 bg-[#B30000] mr-1 align-middle" />Cumulative</span><span>Click a window to see its detail</span></div>
                  </div>
                </div>
                <div id="p6-mip-ventanas" className={`overflow-auto ${v ? 'max-h-[32%]' : 'flex-1'}`}>
                  <table className="w-full border-collapse">
                    <thead><tr>{['Window', 'N data date', 'N+1 data date', 'Days', 'Finish N', 'Finish H', 'Finish N+1', 'Progress', 'Revisions', 'Total', 'Cumulative', 'Chains', 'Concurrent', 'Responsibility', 'Float paths N', 'Revisions (LP)', 'Nuisances', 'Checks'].map(c => <th key={c} className={`${th} ${c === 'Window' || c.includes('date') ? '' : 'text-right'}`}>{c}</th>)}</tr></thead>
                    <tbody>
                      {ventanas.map((w, k) => (
                        <tr key={k} data-mip-ventana={w.n} onClick={() => elegir(k)} className={`cursor-pointer ${sel === k ? 'bg-[#EEF0FB] font-semibold' : 'hover:bg-[#F7F8FC]'}`}>
                          <td className={td}>{w.n}</td>
                          <td className={td}>{fFecha(w.a.fechaDatos)}</td>
                          <td className={td}>{fFecha(w.b.fechaDatos)}</td>
                          <td className={`${td} text-right`}>{w.diasPeriodo}</td>
                          <td className={`${td} text-right`}>{fFecha(w.finN)}</td>
                          <td className={`${td} text-right`}>{fFecha(w.finH)}</td>
                          <td className={`${td} text-right`}>{fFecha(w.finN1)}</td>
                          <td className={`${td} text-right ${colVar(w.dAvance)}`} title={w.dAvanceLab != null ? `${fVar(w.dAvanceLab)} work days` : ''}>{fVar(w.dAvance)}</td>
                          <td className={`${td} text-right ${colVar(w.dRevision)}`} title={w.dRevisionLab != null ? `${fVar(w.dRevisionLab)} work days` : ''}>{fVar(w.dRevision)}</td>
                          <td className={`${td} text-right font-semibold ${colVar(w.dTotal)}`}>{fVar(w.dTotal)}</td>
                          <td className={`${td} text-right ${colVar(acumulados[k])}`}>{fVar(acumulados[k])}</td>
                          <td className={`${td} text-right`} data-mip-ir-control={w.n}
                            title={w.concurrencia ? `Explained by the chains: ${fVar(w.concurrencia.explicado)} d · ${w.concurrencia.cadenas.filter(c => c.propio > 0).length} delay the finish on their own${cadenasQueMandan(w.concurrencia).length ? '\nClick: go to the controlling chain' : ''}` : 'Not calculated'}
                            onClick={e => { if (w.concurrencia) { e.stopPropagation(); irACadenas(k, false); } }}>
                            {w.concurrencia ? <span className={cadenasQueMandan(w.concurrencia).length ? 'underline decoration-dotted cursor-pointer text-[#312E81]' : ''}>{w.concurrencia.cadenas.length}{w.concurrencia.cadenas.some(c => c.propio > 0) ? ` (${w.concurrencia.cadenas.filter(c => c.propio > 0).length})` : ''}</span> : '—'}
                          </td>
                          <td className={`${td} text-right ${w.concurrencia?.concurrentes ? 'text-[#B30000] font-semibold' : ''}`} data-mip-ir-concurrentes={w.n}
                            title={w.concurrencia?.concurrentes ? 'Click: go to the controlling chain and the chains concurrent with it' : ''}
                            onClick={e => { if (w.concurrencia?.concurrentes) { e.stopPropagation(); irACadenas(k, true); } }}>
                            {w.concurrencia ? (w.concurrencia.concurrentes ? <span className="underline decoration-dotted cursor-pointer">{w.concurrencia.concurrentes}</span> : '0') : '—'}
                          </td>
                          <td className={`${td} text-right`} data-mip-reparto-ventana={w.n}
                            title={repartos[k] ? (repartos[k]!.D ? `Apportionment of the progress delay (${fVar(w.dAvance)} d)${repartos[k]!.sinAsignar ? ` · ${repartos[k]!.sinAsignar} chain(s) to assign` : ''}\nClick: assign the chains` : 'No progress delay') : 'Not calculated'}
                            onClick={e => { if (w.concurrencia) { e.stopPropagation(); setSel(k); setPestana('concurrencia'); setVerCadenas(null); } }}>
                            {repartos[k] ? <span className="cursor-pointer"><RepartoCifras r={repartos[k]!} /></span> : '—'}
                          </td>
                          <td className={`${td} text-right`} data-mip-fp-ventana={w.n} title={w.fpN ? `${w.fpN.rutas} float paths of N with ${w.fpN.acts} activities, ${w.fpN.origen === 'XER' ? 'stored in the XER of N (P6 or the last F9)' : 'calculated by T₃ (the XER of N has none)'}` : ''}>{w.fpN ? `${w.fpN.rutas} · ${w.fpN.origen}` : '—'}</td>
                          <td className={`${td} text-right`}>{w.revisiones.length} ({w.revisiones.filter(r => r.ruta === 'LP').length})</td>
                          <td className={`${td} text-right`}>{w.molestias.length}</td>
                          <td className={`${td} text-right ${w.avisos.length ? 'text-[#92400E]' : 'text-[#15803D]'}`} title={w.avisos.join('\n')}>{w.avisos.length ? `⚠ ${w.avisos.length}` : '✓'}</td>
                        </tr>
                      ))}
                      <tr className="bg-[#E3E5F6] font-semibold" data-mip-total>
                        <td className={td}>Total</td><td className={td}>{fFecha(ventanas[0].a.fechaDatos)}</td><td className={td}>{fFecha(ventanas[ventanas.length - 1].b.fechaDatos)}</td><td className={td} />
                        <td className={`${td} text-right`}>{fFecha(tot.finPrimero)}</td><td className={td} /><td className={`${td} text-right`}>{fFecha(tot.finUltimo)}</td>
                        <td className={`${td} text-right ${colVar(tot.avance)}`}>{fVar(tot.avance)}</td><td className={`${td} text-right ${colVar(tot.revision)}`}>{fVar(tot.revision)}</td><td className={`${td} text-right ${colVar(tot.total)}`}>{fVar(tot.total)}</td>
                        <td className={td} /><td className={td} /><td className={`${td} text-right ${tot.concurrentes ? 'text-[#B30000]' : ''}`}>{ventanas.some(w => w.concurrencia) ? tot.concurrentes : ''}</td>
                        <td className={`${td} text-right`} data-mip-reparto-total>{ventanas.some(w => w.concurrencia) ? <RepartoCifras r={totRep} /> : ''}</td>
                        <td colSpan={4} className={td} />
                      </tr>
                    </tbody>
                  </table>
                </div>
                {detalle()}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
