/**
 * Cronograma P6: abre el XER de Primavera dentro de Trakciona, como un programa.
 * Tabla de actividades por WBS + Gantt, edición de fechas, avance, duraciones, restricciones y
 * relaciones, programación (F9) con el motor CPM, vista de recursos y exportación del XER.
 * Todos consultan; solo el administrador edita, programa y guarda.
 */
import React from 'react';
import { Timer, CalendarRange, ChevronDown, ChevronRight, Download, Upload, Save, Play, X, Search, Calendar, Layers, BarChart3, Plus, Trash2, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Network, ShoppingCart, Truck, Wrench, HardHat, Filter, Scissors, CalendarDays, Ship, FilterX, FilePlus2, ShieldAlert, FileSpreadsheet, FileText, CalendarClock, Route } from 'lucide-react';
import { leerXer, escribirXer, codificarXer, decodificarXer, celda } from '../../utils/p6/xer';
import { CAMPOS_AGRUPACION, NIVELES_POR_DEFECTO, SIN_MASTER, clasificacionXer, etiquetaUbicacion, ordenUbicacion, type Clasificacion, enAmbito, esConstruccion, valorCampo, RE_HITO_CONSTRUCCION, RE_HITO_EQUIPAMIENTO, ocultoEnEjecucion, A_HITOS_CONTRACTUALES, etiquetaCampo, type Ambito, indiceMaster, minutosDeFecha, rutaDe, nivelesConUbicacion, type CampoAgrupacion } from '../../utils/p6/vistaEjecucion';
import type { Actividad, PlanillaItem } from '../../types';
import { VistaCashflow } from './cashflowP6';
import { guardarLineaBase, leerLineaBase, guardarComparacion, leerComparacion, lineaBaseDeTexto, lineaBaseDeXer, lineaBasePlanificada, lineaBaseUdf, type LineaBase } from '../../utils/p6/lineaBase';
import { crearModelo, entradasCpm, lagSsDesdeInicioTemprano, type ModeloP6 } from '../../utils/p6/modelo';
import { predecesorasConductoras } from '../../utils/p6/conductoras';
import { holguraRelacion, type TipoRel } from '../../utils/p6/cpm';
import { aMinutos, aTexto } from '../../utils/p6/calendario';
import { COLS_PEGAR, NOMBRE_CLASE, leerValor, pegarEnCelda, valoresPortapapeles } from '../../utils/p6/pegarCeldas';
import { programarYEscribir, ponerFinObligatorio, editarActividad, agregarRelacion, editarRelacion, eliminarRelacion, ponerFechaDatos, crearActividad, eliminarActividad, crearWbs, editarWbs, eliminarWbs, moverWbs, subarbolWbs, udfsDeActividad, ponerUdf, cargarUnidadesMaster, crearAsignacionVenta, ponerCostoReal, listaWbs, moverActividadWbs, relacionesDeBucles, normalizarHitos, opcionesFloatPaths, ponerOpcionesFloatPaths, type OpcionesFloatPathsXer, type OpcionWbs, type Cambio, type EdicionActividad } from '../../utils/p6/edicion';
import { guardarXerEnNube, leerXerDeNube, type MetaXer } from '../../utils/p6/xerNube';
import { calcularUso, compacto, faseDe, periodosDeEscala, sumarTramo, type FaseUso, type LineaBaseFilas, type MedidaUso, type SerieUso } from '../../utils/p6/uso';
import { DialogoNivelacion } from './nivelacionP6';
import { DialogoRestante } from './restanteP6';
import { DialogoRemanente } from './remanenteP6';
import { DialogoCuatroSemanas } from './cuatroSemanasP6';
import { aplicarRestantes } from '../../utils/p6/duracionRestante';
import { MenuVistas, type AjustesVista } from './vistasP6';
import { useNombresVistas, type ClaveVista } from './nombresVistas';
import { DialogoCorte } from './corteP6';
import { calcularCorte } from '../../utils/p6/corte';
import { DialogoLlegadas } from './llegadasP6';
import { DialogoSoloMaster } from './soloMasterP6';
import { DialogoChequeo } from './chequeoP6';
import { compararAtributosMaster, aplicarAtributosMaster } from '../../utils/p6/atributosMaster';
import { useMasterVivo, FUENTE_LABEL } from '../../utils/masterLive';
import { DialogoCalendarios } from './calendariosP6';
import { DialogoFloatPaths } from './floatPathsP6';
import { detallesRelaciones } from '../../utils/p6/detallesRelaciones';
import { DialogoCuadrillas, useMatrizPersonal } from './cuadrillasP6';
import { estimarCuadrillas, POR_DEFECTO } from '../../utils/p6/cuadrillas';
import { CUADRILLA_DISCIPLINA, FACTOR_LOCAL, esPrecomEq, rendimientoDe, type Disciplina } from '../../utils/p6/rendimientos';
import { aplicarNivelacion } from '../../utils/p6/nivelacion';
import { ValorUdf } from './valorUdf';
import { DialogoFiltros, type CampoFiltro } from './filtrosP6';
import { FILTROS_DEF, ID_M3_ONLY, condicionesValidas, escribirFiltros, leerFiltros, pasaFiltro, type FiltroP6, type SeleccionFiltros, type TipoCampo, type ValorFiltro } from '../../utils/p6/filtrosP6';
import { actualizarValorGanado, udfEvId, udfPvId, valoresNumUdf, bacPorTarea, valoresGanados, valorGanadoPorTarea, indices, compararPlannedValue, aplicarPlannedValue, type ValorGanadoAct } from '../../utils/p6/valorGanado';
import { planAFechaPorId, type HojaPG004 } from '../../utils/pg004';
import { fisicoDesdeCosto, pctCosto, pctProgramado, textoPct } from '../../utils/p6/porcentajes';
import { textoDeNodo, valorExcel } from '../../utils/p6/excelTabla';
import { COLUMNAS_DEF, DialogoColumnas, NOMBRE_ESTADO, NOMBRE_RESTR, NOMBRE_TIPO, catalogoColumnas, valoresUdf, type ColumnaP6 } from './columnasP6';

const FILA = 22;
/** Alto de la cabecera de la tabla: franja «Group by» (como el «Layout:» de P6) + títulos de columna. */
const ENC = 50;
const ANCHO_IZQ = 870;
const MESES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/**
 * Filtro de estado (decisión del 3-dic-2026: varios status a la vez): «todas», «criticas», «longest», «soloMaster» o
 * `estados:<códigos>` con los status elegidos (p. ej. `estados:TK_Active,TK_Complete`). Los valores anteriores de una
 * sola opción («noiniciadas», «encurso», «terminadas», «pendientes»), que pueden venir de layouts guardados, se leen igual.
 */
type FiltroEstado = string;
/** Intervalo [inicio, fin, rojo (1/0)] en minutos. */
type Tramo = [number, number, number];
/** Une los intervalos que se tocan o se solapan (el rojo gana). */
function unirTramos(t: Tramo[]): Tramo[] {
  if (t.length < 2) return t.slice();
  const o = t.slice().sort((x, y) => x[0] - y[0]);
  const r: Tramo[] = [[...o[0]] as Tramo];
  for (let k = 1; k < o.length; k++) {
    const u = r[r.length - 1], c = o[k];
    if (c[0] <= u[1]) { u[1] = Math.max(u[1], c[1]); u[2] = u[2] || c[2]; } else r.push([...c] as Tramo);
  }
  return r;
}
/** Tramos en píxeles para la barra de una banda plegada: se juntan los huecos de menos de 3 px (fines de semana…). */
function tramosPx(t: Tramo[], xDe: (min: number) => number): Tramo[] {
  const r: Tramo[] = [];
  for (const [a, b, roja] of t) {
    const xa = xDe(a), xb = xDe(b), u = r[r.length - 1];
    if (u && xa - u[1] < 3) { u[1] = Math.max(u[1], xb); u[2] = u[2] || roja; } else r.push([xa, xb, roja]);
  }
  return r;
}
const STATUS_T3: [string, string][] = [['TK_NotStart', 'Not Started'], ['TK_Active', 'In Progress'], ['TK_Complete', 'Completed']];
const ESTADOS_LEGADO: Record<string, string[]> = { noiniciadas: ['TK_NotStart'], encurso: ['TK_Active'], terminadas: ['TK_Complete'], pendientes: ['TK_NotStart', 'TK_Active'] };
/** Status que deja pasar el filtro (null = no filtra por status). */
function estadosDeFiltro(f: FiltroEstado): Set<string> | null {
  if (f.startsWith('estados:')) return new Set(f.slice(8).split(',').filter(Boolean));
  return ESTADOS_LEGADO[f] ? new Set(ESTADOS_LEGADO[f]) : null;
}
/** Filtro a partir de los status marcados (ninguno = sin filtro; los tres marcados dejan pasar todo, pero se ven marcados). */
function filtroDeEstados(sel: Set<string>): FiltroEstado {
  const codigos = STATUS_T3.map(([k]) => k).filter(k => sel.has(k));
  return codigos.length === 0 ? 'todas' : `estados:${codigos.join(',')}`;
}
/** Atajo del cuadro Filter: Not Started + In Progress (las no terminadas). */
const FILTRO_PENDIENTES: FiltroEstado = filtroDeEstados(new Set(['TK_NotStart', 'TK_Active']));
/** Nombre de cada filtro (incluidos Critical y Longest Path, que van en sus botones de la barra lateral). */
const NOMBRE_FILTRO: Record<string, string> = { todas: 'All Activities', soloMaster: 'M₃ Only (not yet in T₃)', criticas: 'Critical (Total Float ≤ 0)', longest: 'Longest Path' };
const nombreFiltro = (f: FiltroEstado) => {
  const e = estadosDeFiltro(f);
  return e ? STATUS_T3.filter(([k]) => e.has(k)).map(([, n]) => n).join(' + ') : NOMBRE_FILTRO[f] ?? f;
};
const TIPOS_UDF: Record<string, string> = {
  FT_TEXT: 'Text', FT_START_DATE: 'Start Date', FT_END_DATE: 'Finish Date', FT_FLOAT_2_DECIMALS: 'Number',
  FT_INT: 'Integer', FT_MONEY: 'Cost', FT_STATICTYPE: 'Indicator',
};
const INDICADORES_UDF: Record<string, string> = { UDF_G0: 'Indicator 0 (UDF_G0)', UDF_G1: 'Indicator 1 (UDF_G1)', UDF_G2: 'Indicator 2 (UDF_G2)', UDF_G3: 'Indicator 3 (UDF_G3)', UDF_G4: 'Indicator 4 (UDF_G4)' };
const ESTADO_TXT: Record<string, string> = { TK_NotStart: 'Not Started', TK_Active: 'In Progress', TK_Complete: 'Completed' };
const RESTRICCIONES: [string, string][] = [
  ['', '<None>'],
  ['CS_MSOA', 'Start On or After'],
  ['CS_MSO', 'Start On'],
  ['CS_MEO', 'Finish On'],
  ['CS_MEOB', 'Finish On or Before'],
  ['CS_ALAP', 'As Late As Possible'],
];

/** Colores de los niveles del WBS, como las bandas de Primavera P6 (fondo, texto). */
const BANDAS_WBS: [string, string][] = [
  ['#1F7CC4', '#FFFFFF'], // proyecto: azul
  ['#7CF27C', '#14212A'], // nivel 1: verde
  ['#FFFF66', '#14212A'], // nivel 2: amarillo
  ['#2B2BD9', '#FFFFFF'], // nivel 3: azul intenso
  ['#9FE7FF', '#14212A'], // nivel 4: cian
  ['#FFB8E1', '#14212A'], // nivel 5: rosa
  ['#D9C8FF', '#14212A'], // nivel 6: lavanda
];
/** Condición de filtro sobre un campo de usuario de actividades. */
interface FiltroUdf { campo: string; op: 'igual' | 'distinto' | 'contiene' | 'vacio'; valor: string }
const OPS_UDF: [FiltroUdf['op'], string][] = [['igual', 'equals'], ['distinto', 'is not'], ['contiene', 'contains'], ['vacio', 'is empty']];

/** Opciones de Group & Sort. */
interface OpcionesGrupo {
  /** Oculta las bandas sin actividades (Hide if empty). */
  ocultarVacios: boolean;
  /** Fechas, variación y críticas en las bandas (Show Group Totals). */
  totales: boolean;
  /** Mostrar código e/o nombre en las bandas. */
  codigo: boolean;
  nombre: boolean;
  /** Ordenar las bandas alfabéticamente (vista WBS). */
  alfabetico: boolean;
}
const OPC_GRUPO_DEF: OpcionesGrupo = { ocultarVacios: true, totales: true, codigo: true, nombre: true, alfabetico: false };
/** Colores [fondo, texto] por nivel de banda, uno para cada vista. */
interface Paletas { wbs: [string, string][]; constr: [string, string][] }
const PALETAS_DEF: Paletas = { wbs: BANDAS_WBS_DEF(), constr: [['#FFE14D', '#14212A'], ...BANDAS_WBS_DEF().slice(1)] };
function BANDAS_WBS_DEF(): [string, string][] {
  return [['#1F7CC4', '#FFFFFF'], ['#7CF27C', '#14212A'], ['#FFFF66', '#14212A'], ['#2B2BD9', '#FFFFFF'], ['#9FE7FF', '#14212A'], ['#FFB8E1', '#14212A'], ['#D9C8FF', '#14212A'], ['#FFD8A8', '#14212A']];
}
/** ¿Fondo oscuro? (para elegir tonos legibles sobre la banda) */
const esOscuro = (hex: string) => {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map(k => parseInt(h.slice(k, k + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.5;
};

/** Nodo superior (el proyecto) de la vista constructiva. */
const RAIZ_CONSTRUCTIVA = 'g:__proyecto';
const bandaWbs = (nivel: number) => (nivel < BANDAS_WBS.length ? BANDAS_WBS[nivel] : BANDAS_WBS[4 + ((nivel - 4) % 3)]);

const esHitoFinTipo = (tipo: string) => tipo === 'TT_FinMile';
const fCorta = (t: number | null | undefined) => {
  if (t == null || !isFinite(t)) return '';
  const d = new Date(t * 60000);
  return `${String(d.getUTCDate()).padStart(2, '0')}-${MESES[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`;
};
// Días enteros (como P6): duraciones, holguras y variaciones de la tabla, bandas y relaciones
const dias = (h: number, hd: number) => (Math.round(h / hd) || 0).toLocaleString('en-US');
const dinero = (v: number) => Math.round(v).toLocaleString('en-US');

interface Vt {
  i: number; id: string; cod: string; nombre: string; wbs: string; estado: string; tipo: string;
  durO: number; durR: number; hd: number;
  ini: number | null; fin: number | null; iniA: boolean; finA: boolean;
  /** Inicio del trabajo restante (en curso) para el Gantt. */
  resto: number | null;
  tf: number | null; avance: number; cstr: string;
  /** Holgura libre en horas. */
  ff: number | null;
  /** En la ruta más larga (driving_path_flag de P6). */
  lp: boolean;
  /** Multiple Float Paths (float_path / float_path_order; 0 = en ninguna ruta). */
  fpath: number; fpord: number;
}
interface Nodo {
  id: string; padre: string; cod: string; codCompleto: string; nombre: string; seq: number;
  hijos: Nodo[]; tareas: Vt[]; nivel: number;
  ini: number | null; fin: number | null; n: number; criticas: number;
  /** Vista de ejecución: rubros del Master que aún no existen en el XER. */
  soloMaster?: Actividad[];
  /** Nº de rubros solo del Master en el nodo y sus hijos. */
  nSolo?: number;
  /** Vista de ejecución: grupo copiado de la WBS de P6 (hitos del proyecto); va siempre primero. */
  fijo?: boolean;
}
type Fila = { tipo: 'wbs'; nodo: Nodo; nivel: number } | { tipo: 'act'; vt: Vt; nivel: number } | { tipo: 'master'; a: Actividad; nivel: number };

export const CronogramaP6: React.FC<{ isAdmin: boolean; username?: string; actividadesMaster?: Actividad[]; hojasPlanilla?: PlanillaItem[]; hojaPG004?: HojaPG004 | null; onClose: () => void }> = ({ isAdmin, username, actividadesMaster, hojasPlanilla, hojaPG004, onClose }) => {
  const modelo = React.useRef<ModeloP6 | null>(null);
  const [version, setVersion] = React.useState(0);
  const [estadoCarga, setEstadoCarga] = React.useState<'cargando' | 'vacio' | 'listo' | 'error'>('cargando');
  const [meta, setMeta] = React.useState<MetaXer | null>(null);
  const [nombreArchivo, setNombreArchivo] = React.useState('');
  const [cambios, setCambios] = React.useState<Cambio[]>([]);
  const [sinGuardar, setSinGuardar] = React.useState(false);
  const [pendienteF9, setPendienteF9] = React.useState(false);
  const [aviso, setAviso] = React.useState('');
  const [ocupado, setOcupado] = React.useState('');
  // Panel del Export PDF A3 (tabla + Gantt): orientación, escala de tiempo (meses AAAA-MM) y barras de línea base
  const [pdfPanel, setPdfPanel] = React.useState<{ top: number; desde: string; hasta: string; horizontal: boolean; lb: boolean; rel: boolean; p6: boolean } | null>(null);
  const [sel, setSel] = React.useState<number | null>(null);
  // Selección de celdas de UNA columna para copiar y pegar como en Excel (decisión del 8-dic-2026): clic en una celda
  // y Mayús + clic en otra de la misma columna; `ancla` y `fin` son índices de TASK, el rango sigue el orden de la tabla
  const [selCeldas, setSelCeldas] = React.useState<{ col: string; ancla: number; fin: number } | null>(null);
  // Selección de dos actividades para «Predecessor» (decisión del 7-dic-2026): Ctrl/⌘ + clic añade la segunda;
  // la primera elegida es la predecesora de la segunda. Si `sel` no está en la lista, la selección es solo `sel`.
  const [selPar, setSelPar] = React.useState<number[]>([]);
  const seleccionadas = sel == null ? [] : selPar.includes(sel) ? selPar : [sel];
  const [wbsSel, setWbsSel] = React.useState<string | null>(null);
  const [creando, setCreando] = React.useState(false);
  const [abiertos, setAbiertos] = React.useState<Set<string>>(new Set());
  // Con un filtro activo todo se muestra desplegado salvo los WBS que el usuario contraiga.
  const [cerradosF, setCerradosF] = React.useState<Set<string>>(new Set());
  const [filtro, setFiltro] = React.useState('');
  const [filtroTmp, setFiltroTmp] = React.useState('');
  // Filtros por campos de usuario (User Defined): condiciones que se combinan con AND
  const [filtrosUdf, setFiltrosUdf] = React.useState<FiltroUdf[]>([]);
  const [filtroEstado, setFiltroEstado] = React.useState<FiltroEstado>('todas');
  // Ventana «Filters» como la de P6 (decisión del 8-dic-2026): filtros del usuario (servidor, `/api/prefs/p6_filtros`)
  // y predeterminados, marcados y combinados con «All selected filters» / «Any selected filter»
  const [filtrosP6, setFiltrosP6] = React.useState<FiltroP6[]>([]);
  const [selFiltros, setSelFiltros] = React.useState<SeleccionFiltros>({ sel: [], modo: 'todas' });
  const [verFiltros, setVerFiltros] = React.useState(false);
  React.useEffect(() => { leerFiltros().then(setFiltrosP6).catch(() => { /* sin filtros guardados */ }); }, []);
  const filtroPorNombre = React.useCallback((n: string) => filtrosP6.find(f => f.nombre === n) ?? FILTROS_DEF.find(f => f.nombre === n) ?? null, [filtrosP6]);
  const filtrosAplicados = React.useMemo(() => selFiltros.sel.filter(n => n !== ID_M3_ONLY).map(filtroPorNombre).filter((f): f is FiltroP6 => !!f), [selFiltros, filtroPorNombre]);
  const hayFiltrosP6 = filtrosAplicados.length > 0;
  // Campos que usan los filtros aplicados (para calcular solo lo necesario: unidades y costos de las asignaciones)
  const camposFiltroP6 = React.useMemo(() => [...new Set(filtrosAplicados.flatMap(f => condicionesValidas(f).map(c => c.campo)))].join('|'), [filtrosAplicados]);
  const estadosFiltro = React.useMemo(() => estadosDeFiltro(filtroEstado), [filtroEstado]);
  const [vista, setVista] = React.useState<'actividades' | 'wbs' | 'recursos'>('actividades');
  // Orden de las actividades dentro de cada grupo (clic en el encabezado Inicio / Fin)
  const [orden, setOrden] = React.useState<{ col: 'ini' | 'fin'; dir: 1 | -1 } | null>(null);
  const alternarOrden = (col: 'ini' | 'fin') => setOrden(o => (!o || o.col !== col ? { col, dir: 1 } : o.dir === 1 ? { col, dir: -1 } : null));
  const [px, setPx] = React.useState(1);
  const [verRelaciones, setVerRelaciones] = React.useState<boolean>(() => {
    try { return localStorage.getItem('p6.relaciones') === '1'; } catch { return false; }
  });
  React.useEffect(() => { try { localStorage.setItem('p6.relaciones', verRelaciones ? '1' : '0'); } catch { /* sin almacenamiento */ } }, [verRelaciones]);
  // Línea base
  const [verLB, setVerLB] = React.useState<boolean>(() => {
    try { return localStorage.getItem('p6.lineaBase') === '1'; } catch { return false; }
  });
  React.useEffect(() => { try { localStorage.setItem('p6.lineaBase', verLB ? '1' : '0'); } catch { /* sin almacenamiento */ } }, [verLB]);
  const [lbGuardada, setLbGuardada] = React.useState<LineaBase | null>(null);
  const [fuenteLB, setFuenteLB] = React.useState<'udf' | 'guardada' | 'planificada'>('udf');
  const lbFileRef = React.useRef<HTMLInputElement>(null);
  const [menuLB, setMenuLB] = React.useState(false);
  // Los menús de la barra lateral izquierda se dibujan fijos en pantalla: la barra tiene scroll
  // vertical y recortaría un menú posicionado dentro de ella (pasaba con Baseline).
  const [posMenu, setPosMenu] = React.useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const posJunto = (el: HTMLElement) => { const r = el.getBoundingClientRect(); return { top: Math.max(8, Math.min(r.top, window.innerHeight - 320)), left: r.right + 6 }; };
  const [menuFiltro, setMenuFiltro] = React.useState(false);
  React.useEffect(() => { leerLineaBase().then(lb => setLbGuardada(lb)); }, []);
  // Comparación: foto de Start / Finish de otro XER o del corte anterior (documento `p6_comparacion`)
  const [cmpGuardada, setCmpGuardada] = React.useState<LineaBase | null>(null);
  React.useEffect(() => { leerComparacion().then(c => setCmpGuardada(c)); }, []);
  const cmpFileRef = React.useRef<HTMLInputElement>(null);
  const [menuCmp, setMenuCmp] = React.useState(false);
  // Agrupación: WBS de P6 o vista de ejecución (clasificación del Master)
  const leerLS = <T,>(k: string, def: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : def; } catch { return def; } };
  const [agrupacion, setAgrupacion] = React.useState<'wbs' | 'ejecucion'>(() => leerLS('p6.agrupacion', 'wbs'));
  // Niveles de la Constructiva con la ubicación como un nivel más (decisión del 15-dic-2026); los de antes, en `p6.niveles`, sin ella
  const [niveles, setNiveles] = React.useState<CampoAgrupacion[]>(() => {
    const v2 = leerLS<CampoAgrupacion[] | null>('p6.niveles.v2', null);
    if (Array.isArray(v2) && v2.length) return v2;
    const v1 = leerLS<CampoAgrupacion[] | null>('p6.niveles', null);
    return Array.isArray(v1) && v1.length ? nivelesConUbicacion(v1) : NIVELES_POR_DEFECTO;
  });
  // Group & Sort (como en P6): opciones de presentación de las bandas y colores por nivel
  const [opcGrupo, setOpcGrupo] = React.useState<OpcionesGrupo>(() => ({ ...OPC_GRUPO_DEF, ...leerLS<Partial<OpcionesGrupo>>('p6.grupo', {}) }));
  const [paletas, setPaletas] = React.useState<Paletas>(() => ({ ...PALETAS_DEF, ...leerLS<Partial<Paletas>>('p6.paletas', {}) }));
  React.useEffect(() => { try { localStorage.setItem('p6.grupo', JSON.stringify(opcGrupo)); localStorage.setItem('p6.paletas', JSON.stringify(paletas)); } catch { /* sin almacenamiento */ } }, [opcGrupo, paletas]);
  const [verGrupo, setVerGrupo] = React.useState(false);
  // Columnas de la tabla (como «Columns» de P6)
  const [columnasSel, setColumnasSel] = React.useState<string[]>(() => leerLS('p6.columnas', COLUMNAS_DEF));
  React.useEffect(() => { try { localStorage.setItem('p6.columnas', JSON.stringify(columnasSel)); } catch { /* sin almacenamiento */ } }, [columnasSel]);
  // Anchos de columna ajustados a mano, como en Excel (arrastrar el borde derecho de la cabecera; doble clic = ancho original)
  const [anchosCol, setAnchosCol] = React.useState<Record<string, number>>(() => leerLS('p6.anchos', {} as Record<string, number>));
  React.useEffect(() => { try { localStorage.setItem('p6.anchos', JSON.stringify(anchosCol)); } catch { /* sin almacenamiento */ } }, [anchosCol]);
  const empezarAjuste = (e: React.MouseEvent, id: string, anchoActual: number) => {
    e.preventDefault(); e.stopPropagation();
    const x0 = e.clientX;
    const mover = (ev: MouseEvent) => {
      const nuevo = Math.round(Math.min(900, Math.max(28, anchoActual + ev.clientX - x0)));
      setAnchosCol(a => (a[id] === nuevo ? a : { ...a, [id]: nuevo }));
    };
    const soltar = () => {
      window.removeEventListener('mousemove', mover); window.removeEventListener('mouseup', soltar);
      document.body.style.cursor = ''; document.body.style.userSelect = '';
    };
    document.body.style.cursor = 'col-resize'; document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', mover); window.addEventListener('mouseup', soltar);
  };
  const [verColumnas, setVerColumnas] = React.useState(false);
  const [verNivel, setVerNivel] = React.useState(false);
  const [verRestante, setVerRestante] = React.useState(false);
  // Ventana «Remaining work» (botón junto a Schedule (F9), decisión del 9-dic-2026)
  const [verRemanente, setVerRemanente] = React.useState(false);
  const [verCuatroSem, setVerCuatroSem] = React.useState(false);
  const [verCorte, setVerCorte] = React.useState(false);
  const [verLlegadas, setVerLlegadas] = React.useState(false);
  // Partidas de M₃ (borrador / nube / Excel), para el Actual Cost del Cut y las Actual Units de «Units & attributes ← Master»
  const [pedirM3, setPedirM3] = React.useState(false);
  const m3 = useMasterVivo(actividadesMaster ?? [], undefined, verCorte || pedirM3);
  const [verSoloMaster, setVerSoloMaster] = React.useState(false);
  const [verChequeo, setVerChequeo] = React.useState(false);
  const [verCalendarios, setVerCalendarios] = React.useState(false);
  const [verFloatPaths, setVerFloatPaths] = React.useState(false);
  const [verUso, setVerUso] = React.useState(true); // el panel Activity Usage se abre por defecto
  const [usoCfg, setUsoCfg] = React.useState<CfgUso>(CFG_USO_DEF);
  // Layouts guardados por el usuario (vistasP6): la predeterminada se aplica una vez al abrir T₃
  const inicioVistas = React.useRef<{ aplicada: boolean; activa: string | null }>({ aplicada: false, activa: null });
  const usoRef = React.useRef<HTMLDivElement | null>(null);
  // Ámbito fijo en «todo»: el desplegable de ámbito se quitó el 7-dic-2026 (ni localStorage ni layouts lo cambian)
  const ambito = 'todo' as Ambito;
  // Nombres de las vistas que el usuario puede cambiar (solo el texto en pantalla)
  const nombresVista = useNombresVistas();
  const nv = nombresVista.nombre;
  React.useEffect(() => { try { localStorage.setItem('p6.agrupacion', JSON.stringify(agrupacion)); localStorage.setItem('p6.niveles.v2', JSON.stringify(niveles)); } catch { /* sin almacenamiento */ } }, [agrupacion, niveles]);
  // Filtros globales de la barra superior (tabla, Gantt y Activity Usage): fase por el nombre y ubicación
  const [fasesG, setFasesG] = React.useState<FaseUso[]>(() => leerLS('p6.fases', [] as FaseUso[]));
  const [ubicG, setUbicG] = React.useState<UbicFiltro[]>(() => leerLS('p6.ubicaciones', [] as UbicFiltro[]));
  // Filtro rápido por tipo (05.Tipo, por su número: 02.Obra Civil → «2»; decisión del 8-dic-2026)
  const [tiposG, setTiposG] = React.useState<string[]>(() => leerLS('p6.tipos', [] as string[]));
  React.useEffect(() => { try { localStorage.setItem('p6.fases', JSON.stringify(fasesG)); localStorage.setItem('p6.ubicaciones', JSON.stringify(ubicG)); localStorage.setItem('p6.tipos', JSON.stringify(tiposG)); } catch { /* sin almacenamiento */ } }, [fasesG, ubicG, tiposG]);
  const hayFiltroGlobal = fasesG.length > 0 || ubicG.length > 0 || tiposG.length > 0;
  const idxMaster = React.useMemo(() => indiceMaster(actividadesMaster), [actividadesMaster]);
  const hayMaster = idxMaster.size > 0;
  const [scrollTop, setScrollTop] = React.useState(0);
  const [altoVista, setAltoVista] = React.useState(600);
  const scroller = React.useRef<HTMLDivElement>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const editable = isAdmin;
  const refrescar = () => setVersion(v => v + 1);
  const mostrar = (txt: string) => { setAviso(txt); window.setTimeout(() => setAviso(a => (a === txt ? '' : a)), 4500); };

  const abrirTexto = React.useCallback((texto: string) => {
    const x = leerXer(texto);
    const m = crearModelo(x);
    modelo.current = m;
    // Abre el primer nivel del WBS
    const w = x.tablas.get('PROJWBS');
    const raiz = w?.filas.find(f => celda(w, f, 'proj_node_flag') === 'Y');
    setAbiertos(new Set(raiz ? [celda(w!, raiz, 'wbs_id')] : []));
    setSel(null);
    setCambios([]);
    setPendienteF9(false);
    setEstadoCarga('listo');
    refrescar();
  }, []);

  // Carga la versión guardada en la nube
  React.useEffect(() => {
    let cancelado = false;
    (async () => {
      try {
        const r = await leerXerDeNube();
        if (cancelado) return;
        if (!r) { setEstadoCarga('vacio'); return; }
        setMeta(r.meta);
        setNombreArchivo(r.meta.nombre);
        abrirTexto(r.texto);
      } catch (e: any) {
        if (!cancelado) { setEstadoCarga('error'); setAviso(e?.message || String(e)); }
      }
    })();
    return () => { cancelado = true; };
  }, [abrirTexto]);

  React.useEffect(() => {
    const medir = () => setAltoVista(scroller.current?.clientHeight || 600);
    medir();
    window.addEventListener('resize', medir);
    return () => window.removeEventListener('resize', medir);
  }, [estadoCarga, vista]);

  const m = modelo.current;
  const catalogo = React.useMemo(() => catalogoColumnas(m),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, estadoCarga]);
  const cols: ColumnaP6[] = React.useMemo(() => {
    const porId = new Map(catalogo.map(c => [c.id, c]));
    const v = columnasSel.map(id => porId.get(id)).filter((c): c is ColumnaP6 => !!c);
    const base = v.length ? v : COLUMNAS_DEF.map(id => porId.get(id)!).filter(Boolean);
    return base.map(c => (anchosCol[c.id] ? { ...c, ancho: anchosCol[c.id] } : c));
  }, [catalogo, columnasSel, anchosCol]);
  const anchoOriginal = (id: string) => catalogo.find(c => c.id === id)?.ancho;
  // Ancho de la parte de tabla (sustituye al ancho fijo)
  const ANCHO_IZQ = cols.reduce((a, c) => a + c.ancho, 0) + 2;
  // Unidades y costos de las asignaciones de recursos por actividad (Budgeted / Actual / Remaining);
  // los costos suman también los gastos del proyecto (PROJCOST), como el «Total Cost» de P6
  const unidadesRsrc = React.useMemo(() => {
    const out = new Map<string, { b: number; a: number; r: number; cb: number; ca: number; cr: number }>();
    const tr = m?.xer.tablas.get('TASKRSRC');
    if (!tr || !(cols.some(c => /^[qc](Bud|Act|Rem|AtC)$|^pctCost$|^avance$/.test(c.id)) || verFiltros || /(^|\|)([qc](Bud|Act|Rem|AtC)|pctCost)(\||$)/.test(camposFiltroP6))) return out;
    const de = (id: string) => out.get(id) ?? { b: 0, a: 0, r: 0, cb: 0, ca: 0, cr: 0 };
    const n = (t: typeof tr, f: string[], c: string) => Number(celda(t, f, c)) || 0;
    for (const f of tr.filas) {
      const id = celda(tr, f, 'task_id');
      const x = de(id);
      x.b += n(tr, f, 'target_qty');
      x.a += n(tr, f, 'act_reg_qty') + n(tr, f, 'act_ot_qty');
      x.r += n(tr, f, 'remain_qty');
      x.cb += n(tr, f, 'target_cost');
      x.ca += n(tr, f, 'act_reg_cost') + n(tr, f, 'act_ot_cost');
      x.cr += n(tr, f, 'remain_cost');
      out.set(id, x);
    }
    const pc = m?.xer.tablas.get('PROJCOST');
    for (const f of pc?.filas || []) {
      const id = celda(pc!, f, 'task_id');
      const x = de(id);
      x.cb += n(pc!, f, 'target_cost'); x.ca += n(pc!, f, 'act_cost'); x.cr += n(pc!, f, 'remain_cost');
      out.set(id, x);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, cols, version, verFiltros, camposFiltroP6]);
  /** Predecessor / Successor Details como los exporta P6; solo con la columna visible o un filtro que la use. */
  const detRel = React.useMemo(() => {
    if (!m || !(cols.some(c => c.id === 'predDet' || c.id === 'succDet') || verFiltros || /(^|\|)(pred|succ)Det(\||$)/.test(camposFiltroP6))) return null;
    return detallesRelaciones(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, cols, version, verFiltros, camposFiltroP6]);
  const udfVals = React.useMemo(() => valoresUdf(m, cols.map(c => c.id)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, cols, version]);
  // «Earned Value Cost Calc.» (valor ganado = Budgeted Total Cost × Performance % Complete, `valorGanado.ts`):
  // la columna se calcula en vivo y las bandas suman sus actividades; el campo del XER se pone al día en F9, Save y Export
  const evUdf = React.useMemo(() => udfEvId(m),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, estadoCarga]);
  const evVivo = React.useMemo(() => (m && evUdf && cols.some(c => c.id === `udf:${evUdf}`) ? valoresGanados(m) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, cols, version, evUdf]);

  // Earned Value (decisión del 3-dic-2026): PV («17.Planned Value»), EV en vivo y AC (Actual Total Cost) por actividad,
  // solo si hay alguna columna del grupo visible; SV / CV / SPI / CPI salen de ahí (`indices`; en las bandas, de los sumados)
  const vgVivo = React.useMemo(() => (m && cols.some(c => c.id.startsWith('ev')) ? valorGanadoPorTarea(m) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, cols, version]);

  const calBase = m ? (m.calendarios.values().next().value ?? null) : null;
  // ── Línea base por actividad (por ID de actividad) ──
  // Campos de usuario «21. blStartP6» / «20. blFinishP6» del XER (línea base de P6)
  const lbUdf = React.useMemo(() => (m ? lineaBaseUdf(m.xer) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, estadoCarga]);
  // Fuente efectiva: la elegida si existe; si no, la primera disponible
  const fuenteEf: 'udf' | 'guardada' | 'planificada' =
    fuenteLB === 'udf' && lbUdf ? 'udf' : fuenteLB === 'guardada' && lbGuardada ? 'guardada' : fuenteLB === 'planificada' ? 'planificada' : lbUdf ? 'udf' : lbGuardada ? 'guardada' : 'planificada';
  // La variación se calcula siempre; el botón solo muestra u oculta las barras
  const lbPorAct = React.useMemo(() => {
    if (!m) return null;
    const fuente = fuenteEf === 'udf' ? lbUdf!.act : fuenteEf === 'guardada' ? lbGuardada!.act : lineaBasePlanificada(m.xer);
    return m.task.filas.map(f => fuente[celda(m.task, f, 'task_code')] ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, fuenteEf, lbUdf, lbGuardada, version, estadoCarga]);
  // Schedule % Complete por fila de TASK con la línea base en uso (solo con la columna visible; `porcentajes.ts`)
  const pctSchedPorAct = React.useMemo(() => {
    if (!m || !lbPorAct || !cols.some(c => c.id === 'pctSched')) return null;
    return m.task.filas.map((f, i) => {
      const lb = lbPorAct[i];
      return lb ? pctProgramado(m.calendarios.get(celda(m.task, f, 'clndr_id')), lb[0], lb[1], m.fechaDatos) : null;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, lbPorAct, cols, version]);
  // Planned % Complete por task_id = «17.Planned Value» ÷ Budgeted Total Cost (solo con la columna visible)
  const pvBacPorTarea = React.useMemo(() => {
    if (!m || !cols.some(c => c.id === 'pctPlan')) return null;
    const pv = valoresNumUdf(m, udfPvId(m)), bac = bacPorTarea(m);
    const out = new Map<string, { pv: number; bac: number }>();
    for (const id of new Set([...pv.keys(), ...bac.keys()])) out.set(id, { pv: pv.get(id) ?? 0, bac: bac.get(id) ?? 0 });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, cols, version]);
  const cmpPorAct = React.useMemo(() => {
    if (!m || !cmpGuardada) return null;
    return m.task.filas.map(f => cmpGuardada.act[celda(m.task, f, 'task_code')] ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, cmpGuardada, version, estadoCarga]);
  /** Variación de fin (P6: fin de línea base − fin actual), en horas laborables; negativa = atraso. */
  const variacionFin = (lbFin: number | null | undefined, fin: number | null | undefined) => {
    if (lbFin == null || fin == null || !calBase) return null;
    return (lbFin >= fin ? calBase.entre(fin, lbFin) : -calBase.entre(lbFin, fin)) / 60;
  };
  /**
   * Variaciones con la comparación en DÍAS CALENDARIO, por fecha (decisión del 2-dic-2026, como la verificación del
   * usuario: Inicio = inicio cmp − inicio, Duración = dur cmp − dur, Fin = Inicio + Duración = fin cmp − fin).
   * Negativa = ahora va más tarde / dura más.
   */
  const difDias = (ref: number | null | undefined, act: number | null | undefined) =>
    ref == null || act == null ? null : Math.floor(ref / 1440) - Math.floor(act / 1440);
  const variacionesCmpFechas = (refIni: number | null | undefined, refFin: number | null | undefined, ini: number | null | undefined, fin: number | null | undefined) => {
    const vi = difDias(refIni, ini), vf = difDias(refFin, fin);
    return { ini: vi, fin: vf, dur: vi != null && vf != null ? vf - vi : null };
  };
  const variacionesCmp = (v: { i: number; ini: number | null; fin: number | null }) => {
    const ref = cmpPorAct?.[v.i];
    return ref ? variacionesCmpFechas(ref[0], ref[1], v.ini, v.fin) : null;
  };

  // ── Vista de actividades ──
  const vts = React.useMemo<Vt[]>(() => {
    if (!m) return [];
    const t = m.task;
    return t.filas.map((f, i) => {
      const g = (c: string) => celda(t, f, c);
      const cal = m.calendarios.get(g('clndr_id'));
      const estado = g('status_code');
      const as = aMinutos(g('act_start_date'));
      const af = aMinutos(g('act_end_date'));
      const es = aMinutos(g('early_start_date'));
      const ef = aMinutos(g('early_end_date'));
      const tf = g('total_float_hr_cnt');
      const ff = g('free_float_hr_cnt');
      return {
        i, id: g('task_id'), cod: g('task_code'), nombre: g('task_name'), wbs: g('wbs_id'), estado, tipo: g('task_type'),
        durO: Number(g('target_drtn_hr_cnt')) || 0, durR: Number(g('remain_drtn_hr_cnt')) || 0, hd: cal?.horasDia || 8,
        ini: estado !== 'TK_NotStart' && as != null ? as : es,
        fin: estado === 'TK_Complete' && af != null ? af : ef,
        iniA: estado !== 'TK_NotStart' && as != null, finA: estado === 'TK_Complete' && af != null,
        resto: estado === 'TK_Active' ? es : null,
        tf: tf === '' || estado === 'TK_Complete' ? null : Number(tf),
        ff: ff === '' || estado === 'TK_Complete' ? null : Number(ff),
        avance: Number(g('phys_complete_pct')) || 0, cstr: g('cstr_type'),
        lp: g('driving_path_flag') === 'Y',
        fpath: Number(g('float_path')) || 0, fpord: Number(g('float_path_order')) || 0,
      };
    });
  }, [m, version]);

  /**
   * Variación incremental con la comparación (decisión del 2-dic-2026): lo que añade cada actividad a la desviación
   * que hereda de su predecesora conductora (Driving, holgura de la relación ≤ 0 con las fechas actuales).
   * Incr. = Cmp. Finish Var. propia − Cmp. Finish Var. de la conductora (sea FS, SS, FF o SF, como la verificación del
   * usuario en Excel: L2 = K2, L3 = K3 − K2…); con varias conductoras, la que trae la mayor desviación (la más negativa).
   * Sin conductora (inicio de la cadena, terminadas): la propia Finish Var. Así, a lo largo de una cadena conductora
   * (p. ej. el Longest Path) los incrementales suman la Finish Var. de la última. (Con la Start Var. en las SS la suma no
   * cuadra y una SS desde una actividad en curso —inicio real fijo— cargaba todo el atraso a la sucesora.)
   */
  const calcIncrementalesCmp = () => {
    if (!m || !cmpPorAct) return null;
    const cond = predecesorasConductoras(m);
    const vars = vts.map(v => variacionesCmp(v));
    return vts.map((v, k) => {
      const propia = vars[k]?.fin;
      if (propia == null) return null;
      let mejor: { pred: number; tipo: string; heredada: number } | null = null;
      for (const c of cond[k]) {
        const vp = vars[c.pred];
        const h = vp?.fin;
        if (h == null) continue;
        if (!mejor || h < mejor.heredada) mejor = { pred: c.pred, tipo: c.tipo, heredada: h };
      }
      return {
        valor: propia - (mejor?.heredada ?? 0), propia, conductora: mejor ? { cod: vts[mejor.pred].cod, tipo: mejor.tipo, heredada: mejor.heredada } : null, nConductoras: cond[k].length,
        // Para las bandas: todas sus conductoras con su Finish Var.
        preds: cond[k].map(c => ({ pred: c.pred, fin: vars[c.pred]?.fin ?? null })),
      };
    });
  };
  const verIncCmp = columnasSel.includes('varIncCmp');
  const incCmp = React.useMemo(() => (verIncCmp ? calcIncrementalesCmp() : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [verIncCmp, m, vts, cmpPorAct]);

  const arbolWbs = React.useMemo(() => {
    const nodos = new Map<string, Nodo>();
    if (!m) return { raices: [] as Nodo[], nodos };
    const w = m.xer.tablas.get('PROJWBS');
    for (const f of w?.filas || []) {
      const g = (c: string) => celda(w!, f, c);
      nodos.set(g('wbs_id'), { id: g('wbs_id'), padre: g('parent_wbs_id'), cod: g('wbs_short_name'), codCompleto: g('wbs_short_name'), nombre: g('wbs_name'), seq: Number(g('seq_num')) || 0, hijos: [], tareas: [], nivel: 0, ini: null, fin: null, n: 0, criticas: 0 });
    }
    const raices: Nodo[] = [];
    for (const n of nodos.values()) {
      const p = nodos.get(n.padre);
      if (p) p.hijos.push(n); else raices.push(n);
    }
    for (const v of vts) nodos.get(v.wbs)?.tareas.push(v);
    raices.sort((a, b) => a.seq - b.seq);
    // Rubros del Master que aún no están en T₃: al WBS más profundo que coincida con su código de WBS
    // (el del Master sin su prefijo de proyecto, con el del XER delante). Se ven con el filtro «Master Only».
    if (idxMaster.size) {
      const porCodigo = new Map<string, Nodo>();
      const completar = (n: Nodo, padre?: Nodo) => { const c = padre ? `${padre.codCompleto}.${n.cod}` : n.cod; n.codCompleto = c; porCodigo.set(c, n); n.hijos.forEach(h => completar(h, n)); };
      raices.forEach(r => completar(r));
      const raizCod = raices[0]?.codCompleto ?? '';
      const codigos = new Set(vts.map(v => v.cod));
      for (const [id, a] of idxMaster) {
        if (codigos.has(id)) continue;
        const segs = String(a.wbs || a.wbsRaw || '').split('.').slice(1);
        let destino: Nodo | undefined;
        for (let k = segs.length; k >= 0 && !destino; k--) destino = porCodigo.get([raizCod, ...segs.slice(0, k)].join('.'));
        if (destino) (destino.soloMaster ??= []).push(a);
      }
    }
    raices.forEach(r => resumirNodo(r, 0, undefined, true));
    return { raices, nodos };
  }, [m, vts, idxMaster]);

  // Clasificación que trae el propio XER en sus campos de usuario (se actualiza al editarlos)
  const clasifXer = React.useMemo(() => (m ? clasificacionXer(m.xer) : new Map()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, version]);
  // Campo de clasificación de una actividad (XER y, si no, Master), para el panel de uso
  const campoActividad = React.useCallback((i: number, k: CampoAgrupacion) => {
    const c = m ? celda(m.task, m.task.filas[i], 'task_code') : '';
    return valorCampo(idxMaster.get(c), k, clasifXer.get(c));
  }, [m, idxMaster, clasifXer]);

  // Vista de ejecución: misma programación, agrupada con la clasificación del XER/Master
  const arbolEjec = React.useMemo(() => {
    const nodos = new Map<string, Nodo>();
    const raices: Nodo[] = [];
    if (!m || !hayMaster) return { raices, nodos, enMaster: 0, sinMaster: 0, soloMaster: 0, excluidas: 0, grupoDeAct: new Map<number, string>(), hitosUbicados: 0 };
    // Fuera de la vista de ejecución: el WBS «.D» del proyecto (actividades pendientes de confirmar
    // por el Ingeniero, con fechas provisionales) y todo lo que cuelga de él.
    const wbsExcluidos = new Set<string>();
    for (const raiz of arbolWbs.raices) {
      const d = raiz.hijos.find(h => h.cod.toUpperCase() === 'D');
      if (!d) continue;
      const pila = [d];
      while (pila.length) { const x = pila.pop()!; wbsExcluidos.add(x.id); pila.push(...x.hijos); }
    }
    let excluidas = 0;
    // Hitos del proyecto (WBS «.A» Eventos clave y «.B» Hitos contractuales, con sus sub-WBS):
    // en la vista de ejecución se muestran con la misma jerarquía que en la WBS de P6, al principio.
    const wbsEspejo = new Set<string>();
    let wbsContractuales: string | undefined;
    for (const raiz of arbolWbs.raices) {
      wbsContractuales ??= raiz.hijos.find(x => x.cod.toUpperCase() === 'B')?.id;
      for (const h of raiz.hijos.filter(x => ['A', 'B'].includes(x.cod.toUpperCase()))) {
        const pila = [h];
        while (pila.length) { const x = pila.pop()!; wbsEspejo.add(x.id); pila.push(...x.hijos); }
      }
    }
    const nodoEspejo = (wbsId: string): Nodo => {
      const id = `w:${wbsId}`;
      const ya = nodos.get(id);
      if (ya) return ya;
      const w = arbolWbs.nodos.get(wbsId)!;
      const padre = wbsEspejo.has(w.padre) ? nodoEspejo(w.padre) : undefined;
      // Sin el código del proyecto delante (p1126.B → B): el proyecto ya es el nivel superior
      const raizCod = arbolWbs.raices.find(r => w.codCompleto.startsWith(`${r.codCompleto}.`))?.codCompleto;
      const cod = raizCod ? w.codCompleto.slice(raizCod.length + 1) : w.codCompleto;
      const n: Nodo = { id, padre: padre?.id ?? '', cod: w.cod, codCompleto: cod, nombre: w.nombre, seq: w.seq, hijos: [], tareas: [], nivel: 0, ini: null, fin: null, n: 0, criticas: 0, fijo: true };
      nodos.set(id, n);
      if (padre) padre.hijos.push(n); else raices.push(n);
      return n;
    };
    // Niveles bajo el proyecto; la ubicación (02.Ubicacion → PTAR Merinos, EBAR Progreso, Guayacanes) es uno más
    // (decisión del 15-dic-2026: antes era siempre el primero), en su orden propio
    const rutaConstructiva = (a: Actividad, udf?: Clasificacion) =>
      niveles.map(k => (k === 'ubicacion' ? etiquetaUbicacion(valorCampo(a, 'ubicacion', udf)) : rutaDe(a, [k], udf)[0]));
    const nodoDe = (ruta: string[]): Nodo => {
      let padre: Nodo | undefined;
      for (let j = 0; j < ruta.length; j++) {
        const id = `g:${ruta.slice(0, j + 1).join('\u241f')}`;
        let n = nodos.get(id);
        if (!n) {
          n = { id, padre: padre?.id ?? '', cod: '', codCompleto: '', nombre: ruta[j], seq: niveles[j] === 'ubicacion' ? ordenUbicacion(ruta[j]) : 0, hijos: [], tareas: [], nivel: j, ini: null, fin: null, n: 0, criticas: 0 };
          nodos.set(id, n);
          if (padre) padre.hijos.push(n); else raices.push(n);
        }
        padre = n;
      }
      return padre!;
    };
    let enMaster = 0, sinMaster = 0;
    const codigos = new Set<string>();
    const grupoDeAct = new Map<number, string>();
    const hitosSinMaster: Vt[] = [];
    for (const v of vts) {
      codigos.add(v.cod);
      if (wbsExcluidos.has(v.wbs)) { excluidas++; continue; }
      if (ocultoEnEjecucion(v.cod)) continue;
      // Hitos que van a «.B» Hitos contractuales aunque estén en otro WBS del XER
      const wbsHito = wbsContractuales && A_HITOS_CONTRACTUALES.has(v.cod) ? wbsContractuales : wbsEspejo.has(v.wbs) ? v.wbs : undefined;
      if (wbsHito) { if (ambito === 'aereas') continue; const n = nodoEspejo(wbsHito); n.tareas.push(v); grupoDeAct.set(v.i, n.id); continue; }
      const a = idxMaster.get(v.cod);
      const udf = clasifXer.get(v.cod);
      // Las actividades del XER sin datos en el Master no tienen grupo propio; los hitos se ubican abajo
      if (!a) { sinMaster++; if (v.tipo === 'TT_Mile' || v.tipo === 'TT_FinMile') hitosSinMaster.push(v); continue; }
      if (!enAmbito(a, ambito, udf)) continue;
      enMaster++;
      const nodo = nodoDe(rutaConstructiva(a, udf));
      nodo.tareas.push(v);
      grupoDeAct.set(v.i, nodo.id);
    }
    // Hitos sin datos en el Master: se muestran en el grupo de las actividades con que se relacionan.
    // 1) Su ámbito (construcción / equipamiento) se decide con TODO el proyecto, no solo con lo visible:
    //    por el nombre del hito y, si no lo dice, por la mayoría de sus relacionadas.
    // 2) Si no es del ámbito elegido, no se muestra; si lo es, va al grupo más repetido entre sus
    //    relacionadas de ese mismo ámbito. Se repite para cadenas de hitos (hito → hito → actividad).
    let hitosUbicados = 0;
    if (hitosSinMaster.length) {
      const suc = new Map<number, number[]>(), pre = new Map<number, number[]>();
      for (const fr of m.pred.filas) {
        const s0 = m.porId.get(celda(m.pred, fr, 'task_id')), p0 = m.porId.get(celda(m.pred, fr, 'pred_task_id'));
        if (s0 === undefined || p0 === undefined) continue;
        (suc.get(p0) ?? suc.set(p0, []).get(p0)!).push(s0);
        (pre.get(s0) ?? pre.set(s0, []).get(s0)!).push(p0);
      }
      // Ámbito de cada actividad con datos (true = construcción), sin importar el ámbito elegido
      const esConstr = new Map<number, boolean>();
      for (const v of vts) {
        const a = idxMaster.get(v.cod);
        if (a) esConstr.set(v.i, esConstruccion(valorCampo(a, 'grupo', clasifXer.get(v.cod))));
      }
      const ambitoPorNombre = (nombre: string): boolean | undefined =>
        RE_HITO_EQUIPAMIENTO.test(nombre) ? false : RE_HITO_CONSTRUCCION.test(nombre) ? true : undefined;
      const mayoria = (vecinas: number[] | undefined): boolean | undefined => {
        let c = 0, e = 0;
        for (const j of vecinas ?? []) { const x = esConstr.get(j); if (x === true) c++; else if (x === false) e++; }
        return c + e === 0 ? undefined : c >= e;
      };
      // El grupo más repetido entre las vecinas ya ubicadas del mismo ámbito
      const grupoMasComun = (vecinas: number[] | undefined, constr: boolean | null) => {
        const cuenta = new Map<string, number>();
        // (los grupos copiados de la WBS de hitos no reciben otros hitos)
        for (const j of vecinas ?? []) {
          const g = grupoDeAct.get(j);
          if (g && !g.startsWith('w:') && (constr === null || esConstr.get(j) === constr)) cuenta.set(g, (cuenta.get(g) ?? 0) + 1);
        }
        let mejor: string | undefined, n = 0;
        for (const [g, c] of cuenta) if (c > n) { mejor = g; n = c; }
        return mejor;
      };
      let pendientes = hitosSinMaster;
      for (let vuelta = 0; vuelta < 8 && pendientes.length; vuelta++) {
        const quedan: Vt[] = [];
        for (const v of pendientes) {
          // Hito de inicio → con lo que arranca (sucesoras); hito de fin → con lo que cierra (predecesoras)
          const [prim, seg] = v.tipo === 'TT_FinMile' ? [pre.get(v.i), suc.get(v.i)] : [suc.get(v.i), pre.get(v.i)];
          let constr = esConstr.get(v.i);
          if (constr === undefined) constr = ambitoPorNombre(v.nombre) ?? mayoria(prim) ?? mayoria(seg);
          if (constr === undefined) { quedan.push(v); continue; }
          esConstr.set(v.i, constr);
          if (ambito === 'aereas') continue; // Obras Aéreas: solo sus SCAP, sin hitos sueltos
          if (ambito !== 'todo' && constr !== (ambito === 'construccion')) continue; // de otro ámbito: no se muestra
          // En la vista combinada, si no hay relacionadas de su ámbito, va con cualquiera de ellas
          const g = grupoMasComun(prim, constr) ?? grupoMasComun(seg, constr)
            ?? (ambito === 'todo' && vuelta >= 2 ? grupoMasComun(prim, null) ?? grupoMasComun(seg, null) : undefined);
          if (g) { grupoDeAct.set(v.i, g); nodos.get(g)!.tareas.push(v); hitosUbicados++; } else quedan.push(v);
        }
        if (quedan.length === pendientes.length) break;
        pendientes = quedan;
      }
    }
    let soloMaster = 0;
    for (const [id, a] of idxMaster) {
      if (codigos.has(id) || ocultoEnEjecucion(id) || !enAmbito(a, ambito)) continue;
      soloMaster++;
      const n = nodoDe(rutaConstructiva(a));
      (n.soloMaster ??= []).push(a);
    }
    const natural = (a: string, b: string) => a.localeCompare(b, 'es', { numeric: true });
    const orden = (a: Nodo, b: Nodo) => (a.fijo || b.fijo ? (a.fijo && b.fijo ? a.seq - b.seq || natural(a.cod, b.cod) : a.fijo ? -1 : 1)
      : a.nombre === SIN_MASTER ? 1 : b.nombre === SIN_MASTER ? -1 : (a.seq - b.seq) || natural(a.nombre, b.nombre));
    // Nivel superior: el proyecto (p. ej. «PTAR Merinos & EB Progreso»), con los totales de todo
    const raiz: Nodo = { id: RAIZ_CONSTRUCTIVA, padre: '', cod: '', codCompleto: '', nombre: arbolWbs.raices[0]?.nombre || 'Project', seq: 0, hijos: raices, tareas: [], nivel: 0, ini: null, fin: null, n: 0, criticas: 0 };
    raices.forEach(h => { h.padre = RAIZ_CONSTRUCTIVA; });
    nodos.set(RAIZ_CONSTRUCTIVA, raiz);
    resumirNodo(raiz, 0, undefined, false, orden);
    return { raices: [raiz], nodos, enMaster, sinMaster, soloMaster, excluidas, grupoDeAct, hitosUbicados };
  }, [m, vts, idxMaster, hayMaster, niveles, arbolWbs, ambito, clasifXer]);

  const enEjecucion = agrupacion === 'ejecucion' && hayMaster;
  /** Sangría del Activity ID: mínima en todas las vistas (los niveles ya los marcan las bandas) para ver el código entero. */
  const sangriaId = (_nivel: number) => 4;
  /** Sangría de la etiqueta de una banda (WBS o grupo): poca por nivel, para que el nombre se lea entero. */
  const sangriaBanda = (nivel: number) => 4 + nivel * 4;
  // Al entrar en la vista constructiva, el proyecto (nivel superior) se ve abierto
  React.useEffect(() => { if (enEjecucion) setAbiertos(prev => (prev.has(RAIZ_CONSTRUCTIVA) ? prev : new Set([...prev, RAIZ_CONSTRUCTIVA]))); }, [enEjecucion]);
  const arbol: { raices: Nodo[]; nodos: Map<string, Nodo> } = enEjecucion ? arbolEjec : arbolWbs;

  const condUdf = React.useMemo(() => filtrosUdf.filter(f => f.campo && (f.op === 'vacio' || f.valor.trim())), [filtrosUdf]);
  const hayFiltroUdf = condUdf.length > 0 || hayFiltrosP6;
  /** Texto de los filtros de la ventana Filters y de las condiciones antiguas (exportaciones, tooltip). */
  const textoFiltrosP6 = [hayFiltrosP6 && `filters ${filtrosAplicados.map(f => f.nombre).join(selFiltros.modo === 'alguna' ? ' OR ' : ' AND ')}`,
    condUdf.length > 0 && `${condUdf.length} User Defined condition${condUdf.length > 1 ? 's' : ''}`].filter(Boolean).join(' · ');
  /** Abre la ventana Filters; los filtros antiguos de un layout (status y condiciones User Defined) pasan a la ventana:
   *  el status a los filtros predeterminados y las condiciones a un filtro del usuario «Layout conditions». */
  const abrirFiltros = () => {
    setVista('actividades');
    const sel = selFiltros.sel.filter(n => n !== ID_M3_ONLY);
    let modo = selFiltros.modo;
    const est = estadosFiltro;
    if (est?.size) {
      const vacia = !sel.length;
      if (est.size === 2 && est.has('TK_NotStart') && est.has('TK_Active')) sel.push('Not Started + In Progress');
      else for (const [k, n] of STATUS_T3) if (est.has(k)) sel.push(n);
      if (vacia && est.size > 1 && sel.length > 1) modo = 'alguna';
      setFiltroEstado('todas');
    }
    if (filtroEstado === 'soloMaster') sel.splice(0, sel.length, ID_M3_ONLY);
    if (condUdf.length) {
      const usados = new Set([...filtrosP6, ...FILTROS_DEF].map(f => f.nombre.toLowerCase()));
      let nombre = 'Layout conditions', k = 2;
      while (usados.has(nombre.toLowerCase())) nombre = `Layout conditions (${k++})`;
      const OP: Record<FiltroUdf['op'], 'eq' | 'ne' | 'contiene' | 'vacio'> = { igual: 'eq', distinto: 'ne', contiene: 'contiene', vacio: 'vacio' };
      const nuevo: FiltroP6 = { nombre, modo: 'todas', conds: condUdf.map(c => ({ campo: `udf:${c.campo}`, op: OP[c.op], valor: c.valor })) };
      const lista = [...filtrosP6, nuevo];
      setFiltrosP6(lista);
      escribirFiltros(lista).catch(e => mostrar(`The filter «${nombre}» could not be saved: ${e instanceof Error ? e.message : String(e)}`));
      sel.push(nombre);
      setFiltrosUdf([]);
    }
    setSelFiltros({ sel: [...new Set(sel)], modo });
    setVerFiltros(true);
  };
  const camposFiltroUdf = filtrosUdf.map(f => f.campo).filter(Boolean).join('|');
  const udfFiltroVals = React.useMemo(() => valoresUdf(m, camposFiltroUdf ? camposFiltroUdf.split('|').map(c => `udf:${c}`) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, camposFiltroUdf, version]);
  // Campos de la ventana «Filters»: los del catálogo de columnas que se pueden leer de cada actividad
  // (sin los que solo se calculan con su columna visible: Schedule / Planned %, comparación y Earned Value)
  const tipoUdf = React.useMemo(() => {
    const r = new Map<string, string>();
    const t = m?.xer.tablas.get('UDFTYPE');
    for (const f of t?.filas || []) r.set(celda(t!, f, 'udf_type_id'), celda(t!, f, 'logical_data_type'));
    return r;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, version]);
  const camposFiltro = React.useMemo<CampoFiltro[]>(() => {
    const fuera = /^(pctSched|pctPlan|cmpIni|cmpFin|var(Ini|Dur|Fin|Inc)Cmp|ev[A-Z].*)$/;
    const fechas = new Set(['restrFecha', 'ini', 'fin', 'es', 'ef', 'ls', 'lf', 'as', 'af', 'ps', 'pf', 'bls', 'blf', 'expf']);
    return catalogo.filter(c => !fuera.test(c.id)).map(c => {
      let tipo: TipoCampo = fechas.has(c.id) ? 'fecha' : c.der ? 'numero' : 'texto';
      if (c.id.startsWith('udf:')) { const lt = tipoUdf.get(c.id.slice(4)) || ''; tipo = lt.includes('DATE') ? 'fecha' : lt === 'FT_TEXT' || lt === 'FT_STATICTYPE' ? 'texto' : 'numero'; }
      return { id: c.id, titulo: c.titulo, grupo: c.grupo, tipo };
    });
  }, [catalogo, tipoUdf]);
  const tipoCampoFiltro = React.useMemo(() => { const r = new Map(camposFiltro.map(c => [c.id, c.tipo])); return (id: string): TipoCampo => r.get(id) ?? 'texto'; }, [camposFiltro]);
  // Campos de usuario leídos a demanda (por campo), para filtrar y para los valores sugeridos del editor
  const udfDe = React.useMemo(() => {
    const cache = new Map<string, Map<string, string>>();
    return (id: string) => { let x = cache.get(id); if (!x) { x = valoresUdf(m, [`udf:${id}`]).get(id) ?? new Map(); cache.set(id, x); } return x; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, version]);
  /** Valor de un campo de la actividad para los filtros: texto como en la tabla, números (días enteros en duraciones y holguras) y fechas en minutos. */
  const valorFiltro = React.useCallback((campo: string, v: Vt): ValorFiltro => {
    if (!m) return null;
    const t = m.task, f = t.filas[v.i];
    const g = (k: string) => celda(t, f, k);
    const fecha = (k: string) => aMinutos(g(k));
    const nd = (h: number | null) => (h == null ? null : Math.round(h / v.hd) || 0);
    const u = () => unidadesRsrc.get(v.id);
    switch (campo) {
      case 'id': return v.cod;
      case 'nombre': return v.nombre;
      case 'tipo': return NOMBRE_TIPO[v.tipo] ?? v.tipo;
      case 'estado': return NOMBRE_ESTADO[v.estado] ?? v.estado;
      case 'calendario': return m.calendarios.get(g('clndr_id'))?.nombre ?? '';
      case 'wbs': return arbolWbs.nodos.get(v.wbs)?.codCompleto ?? '';
      case 'wbsNombre': return arbolWbs.nodos.get(v.wbs)?.nombre ?? '';
      case 'restr': return v.cstr ? NOMBRE_RESTR[v.cstr] ?? v.cstr : '';
      case 'restrFecha': return fecha('cstr_date');
      case 'lp': return v.lp ? 'Yes' : '';
      case 'critica': return v.tf != null && v.tf <= 0 ? 'Yes' : '';
      case 'predDet': return detRel?.pred[v.i] ?? '';
      case 'succDet': return detRel?.succ[v.i] ?? '';
      case 'ini': return v.ini;
      case 'fin': return v.fin;
      case 'es': return fecha('early_start_date');
      case 'ef': return fecha('early_end_date');
      case 'ls': return fecha('late_start_date');
      case 'lf': return fecha('late_end_date');
      case 'as': return fecha('act_start_date');
      case 'af': return fecha('act_end_date');
      case 'ps': return fecha('target_start_date');
      case 'pf': return fecha('target_end_date');
      case 'expf': return fecha('expect_end_date');
      case 'bls': return lbPorAct?.[v.i]?.[0] ?? null;
      case 'blf': return lbPorAct?.[v.i]?.[1] ?? null;
      case 'varFin': return nd(variacionFin(lbPorAct?.[v.i]?.[1], v.fin));
      case 'varIni': return nd(variacionFin(lbPorAct?.[v.i]?.[0], v.ini));
      case 'durO': return nd(v.durO);
      case 'durR': return nd(v.durR);
      case 'durA': case 'durC': {
        const ini = fecha('act_start_date'), cal = m.calendarios.get(g('clndr_id'));
        const real = ini != null && cal ? cal.entre(ini, v.estado === 'TK_Complete' ? fecha('act_end_date') ?? ini : Math.max(ini, m.fechaDatos)) / 60 : 0;
        if (campo === 'durA') return ini == null ? null : nd(real);
        return nd(real + (v.estado === 'TK_Complete' ? 0 : v.durR));
      }
      case 'tf': return nd(v.tf);
      case 'ff': return nd(v.ff);
      case 'fpath': return v.fpath || null;
      case 'fpord': return v.fpord || null;
      case 'avance': return v.avance;
      case 'pctCost': { const x = u(); return x ? pctCosto(x.ca, x.cb) : null; }
      case 'qBud': return u()?.b ?? null;
      case 'qAct': return u()?.a ?? null;
      case 'qRem': return u()?.r ?? null;
      case 'qAtC': { const x = u(); return x ? x.a + x.r : null; }
      case 'cBud': return u()?.cb ?? null;
      case 'cAct': return u()?.ca ?? null;
      case 'cRem': return u()?.cr ?? null;
      case 'cAtC': { const x = u(); return x ? x.ca + x.cr : null; }
      case 'uP': return g('target_work_qty') === '' ? null : Number(g('target_work_qty')) || 0;
      case 'uA': return g('act_work_qty') === '' ? null : Number(g('act_work_qty')) || 0;
      case 'uR': return g('remain_work_qty') === '' ? null : Number(g('remain_work_qty')) || 0;
    }
    if (campo.startsWith('udf:')) {
      const val = udfDe(campo.slice(4)).get(v.id) ?? '';
      const tp = tipoCampoFiltro(campo);
      if (tp === 'fecha') return val ? aMinutos(val) : null;
      if (tp === 'numero') return val === '' ? null : Number(val) || 0;
      return val;
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, version, arbolWbs, unidadesRsrc, lbPorAct, udfDe, tipoCampoFiltro, detRel]);
  /** ¿Pasa la actividad una selección de la ventana Filters? */
  const pasaSeleccion = React.useCallback((s: SeleccionFiltros, v: Vt) => {
    const fs = s.sel.filter(n => n !== ID_M3_ONLY).map(filtroPorNombre).filter((f): f is FiltroP6 => !!f);
    if (!fs.length) return true;
    const valor = (c: string) => valorFiltro(c, v);
    return s.modo === 'alguna' ? fs.some(f => pasaFiltro(f, valor, tipoCampoFiltro)) : fs.every(f => pasaFiltro(f, valor, tipoCampoFiltro));
  }, [filtroPorNombre, valorFiltro, tipoCampoFiltro]);
  /** Valores existentes de un campo de texto (más repetidos primero), para el editor de filtros. */
  const opcionesFiltro = React.useCallback((campo: string): [string, number][] => {
    if (tipoCampoFiltro(campo) !== 'texto') return [];
    const n = new Map<string, number>();
    for (const v of vts) { const x = valorFiltro(campo, v); if (x != null && x !== '') n.set(String(x), (n.get(String(x)) ?? 0) + 1); }
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es', { numeric: true })).slice(0, 300);
  }, [vts, valorFiltro, tipoCampoFiltro]);
  const pasaUdfAntiguo = React.useCallback((v: Vt) => condUdf.every(f => {
    const val = (udfFiltroVals.get(f.campo)?.get(v.id) ?? '').trim().toLowerCase();
    const q = f.valor.trim().toLowerCase();
    switch (f.op) {
      case 'igual': return val === q || (/^\d{4}-\d{2}-\d{2}/.test(val) && val.startsWith(q));
      case 'distinto': return val !== q;
      case 'contiene': return val.includes(q);
      case 'vacio': return val === '' || val === '0';
    }
    return true;
  }), [condUdf, udfFiltroVals]);
  // Condiciones «User Defined» antiguas (layouts guardados antes de la ventana Filters) y filtros de la ventana Filters
  const pasaUdf = React.useCallback((v: Vt) => pasaUdfAntiguo(v) && (!hayFiltrosP6 || pasaSeleccion(selFiltros, v)), [pasaUdfAntiguo, hayFiltrosP6, pasaSeleccion, selFiltros]);
  /** Ubicación de cada actividad (Merinos / Progreso / Guayacanes):
   *  1) su clasificación (XER o Master; «Hito», vacío o «0» no cuentan);
   *  2) si no tiene, el WBS MÁS ALTO bajo el proyecto que nombra una ubicación (p. ej. «16 Construccion de la
   *     EB Progreso» manda sobre «Linea de Impulsion Los Merinos (predio EB-Progreso)»); el nodo del proyecto
   *     («PTAR Merinos & EB Progreso») no cuenta;
   *  3) si tampoco, la más repetida entre sus relacionadas (hitos sueltos, en cadena), como los ubica la Constructiva. */
  const ubicDeAct = React.useMemo(() => {
    const r = new Map<number, UbicFiltro | ''>();
    if (!ubicG.length && !verNivel && !verRestante && !verRemanente) return r; // también para las ventanas Level, Rem. Dur. y Remaining work (filtro por ubicación)
    const raices = new Set(arbolWbs.raices.map(n => n.id));
    const porWbs = new Map<string, UbicFiltro | ''>();
    const deWbs = (id: string): UbicFiltro | '' => {
      if (porWbs.has(id)) return porWbs.get(id)!;
      const n = arbolWbs.nodos.get(id);
      let u: UbicFiltro | '' = '';
      if (n && !raices.has(id)) u = (n.padre ? deWbs(n.padre) : '') || claveUbicacion(n.nombre);
      porWbs.set(id, u);
      return u;
    };
    const sinUbic: number[] = [];
    for (const v of vts) {
      const u = claveUbicacion(valorCampo(idxMaster.get(v.cod), 'ubicacion', clasifXer.get(v.cod))) || deWbs(v.wbs);
      r.set(v.i, u);
      if (!u) sinUbic.push(v.i);
    }
    // Sin dato propio: la ubicación dominante (≥ 90 %, al menos 5 actividades) del WBS más cercano que la tenga
    // (p. ej. los hitos 12.4.1.x van con el capítulo 12, todo Merinos, aunque se enlacen con hitos del 16)
    if (sinUbic.length) {
      const cuentaWbs = new Map<string, Map<UbicFiltro, number>>();
      for (const v of vts) {
        const u = r.get(v.i);
        if (!u) continue;
        for (let id: string | undefined = v.wbs; id && !raices.has(id); id = arbolWbs.nodos.get(id)?.padre) {
          const c = cuentaWbs.get(id) ?? cuentaWbs.set(id, new Map()).get(id)!;
          c.set(u, (c.get(u) ?? 0) + 1);
        }
      }
      const dominante = new Map<string, UbicFiltro | ''>();
      const domDe = (id: string): UbicFiltro | '' => {
        if (dominante.has(id)) return dominante.get(id)!;
        let res: UbicFiltro | '' = '';
        const c = cuentaWbs.get(id);
        if (c) {
          let tot = 0, mejor: UbicFiltro | '' = '', n = 0;
          for (const [u, k] of c) { tot += k; if (k > n) { mejor = u; n = k; } }
          if (tot >= 5 && n / tot >= 0.9) res = mejor;
        }
        dominante.set(id, res);
        return res;
      };
      const quedan: number[] = [];
      for (const i of sinUbic) {
        let u: UbicFiltro | '' = '';
        for (let id: string | undefined = vts[i]?.wbs; id && !raices.has(id) && !u; id = arbolWbs.nodos.get(id)?.padre) u = domDe(id);
        if (u) r.set(i, u); else quedan.push(i);
      }
      sinUbic.length = 0; sinUbic.push(...quedan);
    }
    if (sinUbic.length && m) {
      const vecinas = new Map<number, number[]>();
      for (const fr of m.pred.filas) {
        const s0 = m.porId.get(celda(m.pred, fr, 'task_id')), p0 = m.porId.get(celda(m.pred, fr, 'pred_task_id'));
        if (s0 === undefined || p0 === undefined) continue;
        (vecinas.get(p0) ?? vecinas.set(p0, []).get(p0)!).push(s0);
        (vecinas.get(s0) ?? vecinas.set(s0, []).get(s0)!).push(p0);
      }
      let pendientes = sinUbic;
      for (let vuelta = 0; vuelta < 8 && pendientes.length; vuelta++) {
        const quedan: number[] = [];
        for (const i of pendientes) {
          const cuenta = new Map<UbicFiltro, number>();
          for (const j of vecinas.get(i) ?? []) { const u = r.get(j); if (u) cuenta.set(u, (cuenta.get(u) ?? 0) + 1); }
          let mejor: UbicFiltro | '' = '', n = 0;
          for (const [u, c] of cuenta) if (c > n) { mejor = u; n = c; }
          if (mejor) r.set(i, mejor); else quedan.push(i);
        }
        if (quedan.length === pendientes.length) break;
        pendientes = quedan;
      }
    }
    return r;
  }, [ubicG.length > 0 || verNivel || verRestante || verRemanente, vts, idxMaster, clasifXer, arbolWbs, m]);
  const ubicNivel = React.useCallback((i: number) => ubicDeAct.get(i) ?? '', [ubicDeAct]);
  const fasesSet = React.useMemo(() => new Set(fasesG), [fasesG]);
  const ubicSet = React.useMemo(() => new Set(ubicG), [ubicG]);
  const tiposSet = React.useMemo(() => new Set(tiposG), [tiposG]);
  /** Tipos presentes en el cronograma (por su número), con sus nombres y nº de actividades, para los botones. */
  const tiposDisp = React.useMemo(() => {
    const r = new Map<string, { nombres: Map<string, number>; n: number }>();
    for (const v of vts) {
      const t = valorCampo(idxMaster.get(v.cod), 'tipo', clasifXer.get(v.cod)), k = claveTipo(t);
      if (!k) continue;
      const e = r.get(k) ?? r.set(k, { nombres: new Map(), n: 0 }).get(k)!;
      e.n++; e.nombres.set(t, (e.nombres.get(t) ?? 0) + 1);
    }
    return [...r].sort((a, b) => Number(a[0]) - Number(b[0]));
  }, [vts, idxMaster, clasifXer]);
  const faseCache = React.useMemo(() => new Map<number, FaseUso>(), [m, version]);
  const pasaGlobal = React.useCallback((v: Vt) => {
    if (fasesSet.size) {
      let f = faseCache.get(v.i);
      if (!f) { f = faseDe(v.nombre); faseCache.set(v.i, f); }
      if (!fasesSet.has(f)) return false;
    }
    if (ubicSet.size) { const u = ubicDeAct.get(v.i); if (!u || !ubicSet.has(u)) return false; }
    if (tiposSet.size && !tiposSet.has(claveTipo(valorCampo(idxMaster.get(v.cod), 'tipo', clasifXer.get(v.cod))))) return false;
    return true;
  }, [fasesSet, ubicSet, tiposSet, faseCache, ubicDeAct, idxMaster, clasifXer]);
  /** Filtros globales para la vista Resources (cashflow), por índice de fila de TASK. */
  const incluirCashflow = React.useCallback((i: number) => !hayFiltroGlobal || (!!vts[i] && pasaGlobal(vts[i])), [hayFiltroGlobal, vts, pasaGlobal]);
  /** Lo mismo para los rubros solo del Master (sin programación en el XER). */
  const pasaGlobalMaster = React.useCallback((a: Actividad) => {
    if (fasesSet.size && !fasesSet.has(faseDe(a.descripcion))) return false;
    if (ubicSet.size) { const u = claveUbicacion(valorCampo(a, 'ubicacion')); if (!u || !ubicSet.has(u)) return false; }
    if (tiposSet.size && !tiposSet.has(claveTipo(valorCampo(a, 'tipo')))) return false;
    return true;
  }, [fasesSet, ubicSet, tiposSet]);
  const pasa = React.useCallback((v: Vt) => {
    if (hayFiltroGlobal && !pasaGlobal(v)) return false;
    if (hayFiltroUdf && !pasaUdf(v)) return false;
    if (estadosFiltro && !estadosFiltro.has(v.estado)) return false;
    if (filtroEstado === 'criticas' && !(v.tf != null && v.tf <= 0)) return false;
    if (filtroEstado === 'longest' && !v.lp) return false;
    if (filtroEstado === 'soloMaster') return false; // solo los rubros del Master que aún no están en P6
    if (filtro) {
      const q = filtro.toLowerCase();
      if (!v.cod.toLowerCase().includes(q) && !v.nombre.toLowerCase().includes(q)) return false;
    }
    return true;
  }, [filtro, filtroEstado, estadosFiltro, hayFiltroUdf, pasaUdf, hayFiltroGlobal, pasaGlobal]);
  // Filtros de la tabla para el 4-Week Look-ahead (null si no hay ninguno; «M₃ Only» no aplica: son rubros sin programación)
  const filtroTabla4s = React.useMemo(() => {
    const hay = !!filtro || (filtroEstado !== 'todas' && filtroEstado !== 'soloMaster') || !!estadosFiltro || hayFiltroUdf || hayFiltroGlobal;
    return hay ? (i: number) => !!vts[i] && pasa(vts[i]) : null;
  }, [filtro, filtroEstado, estadosFiltro, hayFiltroUdf, hayFiltroGlobal, pasa, vts]);

  const filas = React.useMemo<Fila[]>(() => {
    const out: Fila[] = [];
    // En la vista de ejecución el orden por fecha se aplica también a los grupos de todos los niveles
    // (por el inicio o fin de cada grupo); en la WBS de P6 los WBS conservan su orden.
    const natural = (a: string, b: string) => a.localeCompare(b, 'es', { numeric: true });
    const filtrando = !!filtro || filtroEstado !== 'todas' || hayFiltroUdf || hayFiltroGlobal;
    // Fecha del grupo para ordenar = la que muestra la banda (decisión del 7-dic-2026): con filtros, solo sus
    // actividades que pasan (como `resumenWbs`); antes se ordenaba por la del grupo entero y, con un filtro de
    // ubicación o fase, p. ej. FOG (16-dic-26) quedaba después de PTAR Biologica (04-ene-27)
    const fechasG = new Map<string, { ini: number | null; fin: number | null }>();
    const fechaGrupo = (n: Nodo): { ini: number | null; fin: number | null } => {
      if (!filtrando) return { ini: n.ini, fin: n.fin };
      const c = fechasG.get(n.id);
      if (c) return c;
      let ini: number | null = null, fin: number | null = null;
      const sumar = (i2: number | null | undefined, f2: number | null | undefined) => {
        if (i2 != null && (ini == null || i2 < ini)) ini = i2;
        if (f2 != null && (fin == null || f2 > fin)) fin = f2;
      };
      for (const h of n.hijos) { const g = fechaGrupo(h); sumar(g.ini, g.fin); }
      if (filtroEstado === 'soloMaster') for (const a of n.soloMaster ?? []) if (pasaGlobalMaster(a)) sumar(minutosDeFecha(a.start ?? a.blStart), minutosDeFecha(a.finish ?? a.blFinish));
      for (const v of n.tareas) if (pasa(v)) sumar(v.ini, v.fin);
      const r = { ini, fin };
      fechasG.set(n.id, r);
      return r;
    };
    const ordenarGrupos = (lista: Nodo[]) => (!orden || !enEjecucion ? (!enEjecucion && opcGrupo.alfabetico
      ? [...lista].sort((a, b) => natural(opcGrupo.codigo ? a.codCompleto : a.nombre, opcGrupo.codigo ? b.codCompleto : b.nombre))
      : lista) : [...lista].sort((a, b) => {
      if (a.fijo || b.fijo) return a.fijo && b.fijo ? 0 : a.fijo ? -1 : 1; // los hitos del proyecto, siempre arriba
      if (a.nombre === SIN_MASTER || b.nombre === SIN_MASTER) return a.nombre === SIN_MASTER ? 1 : -1;
      // como `totalBanda`: sin fecha con los filtros (p. ej. solo rubros M₃ only), la del grupo entero
      const x = fechaGrupo(a)[orden.col] ?? a[orden.col], y = fechaGrupo(b)[orden.col] ?? b[orden.col];
      if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
      return (x - y) * orden.dir || a.nombre.localeCompare(b.nombre, 'es', { numeric: true });
    }));
    // Rubros M₃ only (sin programación ni holgura): nunca son críticos ni de la ruta más larga.
    const verSoloMaster = (enEjecucion || filtroEstado === 'soloMaster') && filtroEstado !== 'criticas' && filtroEstado !== 'longest';
    const contiene = new Map<string, boolean>();
    const tiene = (n: Nodo): boolean => {
      if (contiene.has(n.id)) return contiene.get(n.id)!;
      const q = filtro.toLowerCase();
      const r = n.tareas.some(pasa) || n.hijos.some(tiene)
        || (!hayFiltroUdf && verSoloMaster && !!n.soloMaster?.some(a => pasaGlobalMaster(a) && (String(a.activityId).toLowerCase().includes(q) || a.descripcion.toLowerCase().includes(q))));
      contiene.set(n.id, r);
      return r;
    };
    const recorrer = (n: Nodo) => {
      if (filtrando && !tiene(n)) return;
      // Hide if empty: bandas sin actividades (ni rubros solo del Master)
      if (opcGrupo.ocultarVacios && !filtrando && n.n === 0 && (!n.nSolo || !enEjecucion) && n.nivel > 0) return;
      out.push({ tipo: 'wbs', nodo: n, nivel: n.nivel });
      if (filtrando ? cerradosF.has(n.id) : !abiertos.has(n.id)) return;
      // Primero las actividades propias del WBS y después los sub-WBS.
      const tareas = orden ? [...n.tareas].sort((a, b) => {
        const x = a[orden.col], y = b[orden.col];
        if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1; // sin fecha, al final
        return (x - y) * orden.dir || a.cod.localeCompare(b.cod, 'es', { numeric: true });
      }) : n.tareas;
      for (const v of tareas) if (!filtrando || pasa(v)) out.push({ tipo: 'act', vt: v, nivel: n.nivel + 1 });
      // Rubros del Master que todavía no están en Primavera (sin programación): se muestran
      // también con filtros de estado; la búsqueda por texto sí los filtra.
      if (n.soloMaster && !hayFiltroUdf && verSoloMaster) {
        const q = filtro.toLowerCase();
        const fechaM = (a: Actividad) => minutosDeFecha(orden?.col === 'fin' ? a.finish ?? a.blFinish : a.start ?? a.blStart);
        const solo = orden ? [...n.soloMaster].sort((a, b) => {
          const x = fechaM(a), y = fechaM(b);
          if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
          return (x - y) * orden.dir;
        }) : n.soloMaster;
        for (const a of solo) if (pasaGlobalMaster(a) && (!q || String(a.activityId).toLowerCase().includes(q) || a.descripcion.toLowerCase().includes(q))) out.push({ tipo: 'master', a, nivel: n.nivel + 1 });
      }
      ordenarGrupos(n.hijos).forEach(recorrer);
    };
    ordenarGrupos(arbol.raices).forEach(recorrer);
    return out;
  }, [arbol, abiertos, cerradosF, filtro, filtroEstado, pasa, pasaGlobalMaster, hayFiltroGlobal, orden, enEjecucion, opcGrupo]);

  /** Actividades de la selección de celdas, en el orden de la tabla. */
  const celdasSel = React.useMemo(() => {
    const r: Vt[] = [];
    if (!selCeldas) return r;
    let a = -1, b = -1;
    filas.forEach((fl, k) => { if (fl.tipo === 'act') { if (fl.vt.i === selCeldas.ancla) a = k; if (fl.vt.i === selCeldas.fin) b = k; } });
    if (a < 0) return r;
    if (b < 0) b = a;
    for (let k = Math.min(a, b); k <= Math.max(a, b); k++) { const fl = filas[k]; if (fl.tipo === 'act') r.push(fl.vt); }
    return r;
  }, [selCeldas, filas]);
  const celdasSelSet = React.useMemo(() => new Set(celdasSel.map(v => v.i)), [celdasSel]);

  // ── Escala del Gantt ──
  const rango = React.useMemo(() => {
    let ini = Infinity, fin = -Infinity;
    for (const v of vts) {
      if (v.ini != null && v.ini < ini) ini = v.ini;
      if (v.fin != null && v.fin > fin) fin = v.fin;
    }
    if (!isFinite(ini)) { ini = Date.UTC(2024, 0, 1) / 60000; fin = ini + 365 * 1440; }
    const d0 = new Date(ini * 60000);
    const desde = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), 1) / 60000;
    const hasta = fin + 200 * 1440; // margen para las etiquetas de las barras resumen
    return { desde, hasta };
  }, [vts]);
  const xDe = (t: number) => ((t - rango.desde) / 1440) * px;
  // Desplaza el Gantt para que se vea una fecha (deja un margen a la izquierda)
  const verFecha = React.useCallback((t: number | null | undefined) => {
    const el = scroller.current;
    if (!el || t == null) return;
    const x = ANCHO_IZQ + ((t - rango.desde) / 1440) * px;
    if (x < el.scrollLeft + ANCHO_IZQ + 40 || x > el.scrollLeft + el.clientWidth - 60) el.scrollLeft = Math.max(0, x - ANCHO_IZQ - 120);
  }, [rango, px]);
  // Botón «Data Date»: Gantt por meses con la fecha de datos en su borde izquierdo (solo los meses siguientes a la vista)
  const anclarFechaDatos = React.useRef(false);
  const ponerFechaDatosIzq = React.useCallback(() => {
    const el = scroller.current, mm = modelo.current;
    if (!el || !mm) return;
    el.scrollLeft = Math.max(0, ((mm.fechaDatos - rango.desde) / 1440) * px - 6);
  }, [rango, px]);
  const ganttDesdeFechaDatos = () => {
    // Meses comprimidos para que quepa de la fecha de datos al fin de la última barra (actividades que pasan los filtros)
    const el = scroller.current, mm = modelo.current;
    let nuevo = 3;
    if (el && mm) {
      let fin = -Infinity;
      for (const v of vts) if (v.fin != null && v.fin > fin && pasa(v)) fin = v.fin;
      const dias = (fin - mm.fechaDatos) / 1440;
      const visible = el.clientWidth - ANCHO_IZQ - 6 - 40; // margen a la izquierda (6 px) y a la derecha para ver el final
      if (dias > 0 && visible > 100) nuevo = Math.round(Math.min(40, Math.max(0.15, visible / dias)) * 1000) / 1000;
    }
    if (px === nuevo) { ponerFechaDatosIzq(); return; }
    anclarFechaDatos.current = true;
    setPx(nuevo);
  };
  // Ancho de los meses arrastrando la cabecera del Gantt (izquierda = más estrechos, derecha = más anchos);
  // la fecha bajo el cursor queda fija y no se vuelve a la fecha de datos
  const pxManual = React.useRef<number | null>(null);
  const scrollTrasEscala = React.useRef<number | null>(null);
  const empezarEscala = (e: React.MouseEvent) => {
    const el = scroller.current;
    if (e.button !== 0 || !el) return;
    e.preventDefault();
    const px0 = px, x0 = e.clientX;
    const vx = e.clientX - el.getBoundingClientRect().left;
    const dias = (el.scrollLeft + vx - ANCHO_IZQ) / px0;
    const mover = (ev: MouseEvent) => {
      const nuevo = Math.round(Math.min(40, Math.max(0.15, px0 * Math.exp((ev.clientX - x0) / 200))) * 1000) / 1000;
      pxManual.current = nuevo;
      scrollTrasEscala.current = Math.max(0, ANCHO_IZQ + dias * nuevo - vx);
      setPx(nuevo);
    };
    const soltar = () => {
      window.removeEventListener('mousemove', mover); window.removeEventListener('mouseup', soltar);
      document.body.style.cursor = ''; document.body.style.userSelect = '';
    };
    document.body.style.cursor = 'ew-resize'; document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', mover); window.addEventListener('mouseup', soltar);
  };
  React.useLayoutEffect(() => {
    if (scrollTrasEscala.current != null && scroller.current) { scroller.current.scrollLeft = scrollTrasEscala.current; scrollTrasEscala.current = null; }
  }, [px]);
  // Al abrir (y al cambiar la escala), mostrar la zona de la fecha de datos
  React.useEffect(() => {
    if (pxManual.current === px) return; // escala ajustada arrastrando los meses: no mover la vista
    if (estadoCarga === 'listo' && vista === 'actividades' && modelo.current) {
      const id = window.setTimeout(() => {
        if (anclarFechaDatos.current) { anclarFechaDatos.current = false; ponerFechaDatosIzq(); }
        else verFecha(modelo.current!.fechaDatos - 60 * 1440);
      }, 50);
      return () => window.clearTimeout(id);
    }
  }, [estadoCarga, vista, px, verFecha, ponerFechaDatosIzq]);
  const anchoGantt = Math.max(400, xDe(rango.hasta));
  // Botón de escala que corresponde a la anchura actual (los períodos de Activity Usage siguen los mismos umbrales)
  const bandaEscala = px >= 8 ? 8 : px >= 3 ? 3 : px >= 1 ? 1 : 0.4;
  const meses = React.useMemo(() => {
    const out: { t: number; etq: string; anio: number; mes: number }[] = [];
    const d = new Date(rango.desde * 60000);
    let y = d.getUTCFullYear(), mo = d.getUTCMonth();
    for (;;) {
      const t = Date.UTC(y, mo, 1) / 60000;
      if (t > rango.hasta) break;
      out.push({ t, etq: MESES[mo], anio: y, mes: mo });
      mo++; if (mo > 11) { mo = 0; y++; }
    }
    return out;
  }, [rango]);

  // ── Acciones ──
  const marcarCambio = (log: Cambio[]) => {
    setCambios([...log]);
    setSinGuardar(true);
    setPendienteF9(true);
    refrescar();
  };
  const programar = React.useCallback(() => {
    const mm = modelo.current;
    if (!mm || !editable) return;
    const t0 = performance.now();
    const r = programarYEscribir(mm);
    actualizarValorGanado(mm);
    setPendienteF9(false);
    setSinGuardar(true);
    refrescar();
    const mfb = mm.finProyecto;
    const atraso = mfb != null ? Math.floor(mfb / 1440) - Math.floor(r.finTemprano / 1440) : null;
    mostrar(`Scheduled in ${Math.round(performance.now() - t0)} ms · project finish ${fCorta(r.finTemprano)}${mfb != null ? ` · Must Finish By ${fCorta(mfb)} (${atraso! >= 0 ? `${atraso} d ahead` : `${-atraso!} d late`})` : ''} · ${r.criticas.toLocaleString('en-US')} critical activities · ${r.rutaLarga.toLocaleString('en-US')} on the longest path${r.floatPaths != null ? ` · ${r.floatPaths} float paths` : ''}${r.hitos.length ? ` · ${r.hitos.length} milestone${r.hitos.length > 1 ? 's' : ''} fixed as in P6 (${r.hitos.slice(0, 5).join(', ')}${r.hitos.length > 5 ? '…' : ''})` : ''}${r.ciclos.length ? ` · ${r.ciclos.length} in logic loops` : ''}`);
    // Bucles de lógica (decisión del 7-dic-2026): como el «Circular relationship» de P6, con sus relaciones;
    // mientras existan, las fechas de sus actividades y de lo que cuelga de ellas no son fiables
    if (r.bucles.length) {
      const enBucle = r.bucles.reduce((s, b) => s + b.length, 0);
      const rels = relacionesDeBucles(mm, r.bucles);
      window.alert(`Circular relationships: ${r.bucles.length} logic loop(s).\n\n${rels.map((l, k) => `Loop ${k + 1}:\n  ${l.join('\n  ')}`).join('\n\n')}\n\n`
        + `The dates of these ${enBucle} activities and of the ${Math.max(0, r.ciclos.length - enBucle)} that follow them are not reliable. `
        + 'Remove one relationship of each loop (Relationships tab) and press F9 again.');
    }
  }, [editable]);

  React.useEffect(() => {
    // F9 / botón Schedule: primero pregunta a qué corte (fecha de datos) se programa (decisión del 2-dic-2026)
    const tecla = (e: KeyboardEvent) => { if (e.key === 'F9') { e.preventDefault(); if (editable && modelo.current) setDlgF9(true); } };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [editable]);
  const [dlgF9, setDlgF9] = React.useState(false);
  /** Programa al corte elegido: si la fecha de datos cambia, se pone (cambio sin guardar) y luego F9. */
  const programarAlCorte = (fecha: string, mfb: string | null, fp: OpcionesFloatPathsXer) => {
    const mm = modelo.current;
    if (!mm || !editable) return;
    setDlgF9(false);
    const log = [...cambios];
    // Multiple Float Paths (decisión del 10-dic-2026): opciones en SCHEDOPTIONS y las últimas en localStorage
    try { localStorage.setItem('p6.floatPaths', JSON.stringify({ activo: fp.activo, modo: fp.modo, max: fp.max })); } catch { /* sin almacenamiento */ }
    ponerOpcionesFloatPaths(mm, fp, log);
    if (fecha !== aTexto(mm.fechaDatos).slice(0, 16)) ponerFechaDatos(mm, fecha, log);
    if ((mfb ?? '') !== (mm.finProyecto != null ? aTexto(mm.finProyecto).slice(0, 16) : '')) ponerFinObligatorio(mm, mfb, log);
    if (log.length !== cambios.length) marcarCambio(log);
    programar();
  };

  // Contenido de cada celda de una actividad según su columna
  /** Texto, color y tooltip de una columna Earned Value para unos PV / EV / AC (actividad o banda). */
  const celdaVg = (id: string, x: ValorGanadoAct, banda = false, claro = true): { txt: string; clase: string; title: string } => {
    const mon = (n: number) => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const ix = indices(x);
    const base = `PV ${mon(x.pv)} · EV ${mon(x.ev)} · AC ${mon(x.ac)}`;
    const rojo = banda && !claro ? 'text-[#FFD2D2]' : 'text-[#B30000]', verde = banda && !claro ? 'text-[#C8F5D2]' : 'text-[#0F7A3A]';
    switch (id) {
      case 'evPV': return { txt: mon(x.pv), clase: '', title: 'Planned Value = «17.Planned Value» (pg-004 «Plan a la fecha»)' };
      case 'evEV': return { txt: mon(x.ev), clase: '', title: 'Earned Value = Budgeted Total Cost × Performance % Complete' };
      case 'evAC': return { txt: mon(x.ac), clase: '', title: 'Actual Cost = Actual Total Cost' };
      case 'evSV': return { txt: mon(ix.sv), clase: ix.sv < -0.005 ? rojo : '', title: `SV = EV − PV · ${base}` };
      case 'evCV': return { txt: mon(ix.cv), clase: ix.cv < -0.005 ? rojo : '', title: `CV = EV − AC · ${base}` };
      default: {
        const k = id === 'evSPI' ? ix.spi : ix.cpi;
        return {
          txt: k == null ? '' : k.toFixed(2),
          clase: k == null ? '' : k < 0.995 ? rojo : k >= 1.005 ? verde : '',
          title: `${id === 'evSPI' ? 'SPI = EV ÷ PV' : 'CPI = EV ÷ AC'}${k == null ? ` (${id === 'evSPI' ? 'PV' : 'AC'} = 0)` : ` = ${k.toFixed(4)}`} · ${base}`,
        };
      }
    }
  };
  /** Columnas cuyo total muestra la banda (la etiqueta ocupa las columnas iniciales sin total). */
  const conTotalBanda = (id: string) => ['ini', 'fin', 'es', 'ef', 'bls', 'blf', 'varFin', 'cmpIni', 'cmpFin', 'varIniCmp', 'varFinCmp', 'varDurCmp', 'varIncCmp', 'durO', 'tf', 'qBud', 'qAct', 'qRem', 'qAtC', 'cBud', 'cAct', 'cRem', 'cAtC', `udf:${evUdf}`, 'evPV', 'evEV', 'evAC', 'evSV', 'evCV', 'evSPI', 'evCPI', 'avance', 'pctCost', 'pctSched', 'pctPlan'].includes(id);
  /** Total de una banda en una columna (pantalla y Export Excel de la tabla). */
  const totalBanda = (id: string, n: Nodo, claro: boolean): React.ReactNode => {
    const rs = resumenWbs.get(n.id);
    const vfDe = (x: Nodo) => { const r2 = resumenWbs.get(x.id); return variacionFin(r2?.lbFin, r2?.fin ?? x.fin); };
    return ((id: string): React.ReactNode => {
      if (!opcGrupo.totales) return '';
      switch (id) {
        case 'ini': case 'es': return fCorta(rs?.ini ?? n.ini);
        case 'fin': case 'ef': return fCorta(rs?.fin ?? n.fin);
        case 'bls': return fCorta(rs?.lbIni);
        case 'blf': return fCorta(rs?.lbFin);
        case 'cmpIni': return fCorta(rs?.cmpIni);
        case 'cmpFin': return fCorta(rs?.cmpFin);
        case 'varIniCmp': case 'varFinCmp': case 'varDurCmp': {
          // La banda compara su inicio más temprano / fin más tardío con los de la comparación
          const rv = variacionesCmpFechas(rs?.cmpIni, rs?.cmpFin, rs?.ini ?? n.ini, rs?.fin ?? n.fin);
          const vc = id === 'varIniCmp' ? rv.ini : id === 'varFinCmp' ? rv.fin : rv.dur;
          if (vc == null) return '';
          // Negativa en rojo (como la Total Float de la banda); positiva o cero, con el color del texto de la banda
          return <span className={vc < 0 ? (claro ? 'text-[#B30000]' : 'text-[#FFD2D2]') : undefined}>{`${vc > 0 ? '+' : ''}${vc}`}</span>;
        }
        case 'varIncCmp': {
          const vf = variacionesCmpFechas(rs?.cmpIni, rs?.cmpFin, rs?.ini ?? n.ini, rs?.fin ?? n.fin).fin;
          if (vf == null || !heredadaBanda.has(n.id)) return '';
          const her = heredadaBanda.get(n.id);
          const vc = vf - (her ?? 0);
          return <span title={`Band Finish Var. (${vf}) − largest delay entering from driving predecessors outside the band (${her ?? 'none → 0'})`} className={vc < 0 ? (claro ? 'text-[#B30000]' : 'text-[#FFD2D2]') : undefined}>{`${vc > 0 ? '+' : ''}${vc}`}</span>;
        }
        case 'varFin': {
          // En el proyecto de la vista constructiva: la variación más negativa de sus grupos
          const vf = n.id === RAIZ_CONSTRUCTIVA
            ? n.hijos.map(vfDe).filter((x): x is number => x != null).reduce<number | null>((a, b) => (a == null || b < a ? b : a), null)
            : vfDe(n);
          return vf == null ? '' : dias(vf, 8);
        }
        case 'tf': {
          // La holgura más negativa de sus actividades (en el proyecto, la de sus grupos)
          if (rs?.tf == null) return '';
          return <span className={rs.tf <= 0 ? (claro ? 'text-[#B30000]' : 'text-[#FFD2D2]') : undefined}>{dias(rs.tf, rs.hdTf)}</span>;
        }
        case 'qBud': case 'qAct': case 'qRem': case 'qAtC': {
          if (!rs?.hayQ) return '';
          const q = id === 'qBud' ? rs.qb : id === 'qAct' ? rs.qa : id === 'qRem' ? rs.qr : rs.qa + rs.qr;
          return q.toLocaleString('en-US', { maximumFractionDigits: Math.abs(q) >= 1000 ? 0 : 2 });
        }
        case 'cBud': case 'cAct': case 'cRem': case 'cAtC': {
          if (!rs?.hayQ) return '';
          const c2 = id === 'cBud' ? rs.cb : id === 'cAct' ? rs.ca : id === 'cRem' ? rs.cr : rs.ca + rs.cr;
          return c2.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        }
        case 'pctCost': return rs?.hayQ ? textoPct(pctCosto(rs.ca, rs.cb)) : '';
        case 'pctSched': return rs?.hayS && rs.sD > 0 ? textoPct(rs.sT / rs.sD * 100) : '';
        case 'pctPlan': return rs?.hayP && Math.abs(rs.pBac) > 0.005 ? textoPct(rs.pPv / rs.pBac * 100) : '';
        case 'avance': return rs && rs.wc > 0.005 ? textoPct(rs.fc / rs.wc) : rs && rs.wd > 0 ? textoPct(rs.fd / rs.wd) : '';
        case 'evPV': case 'evEV': case 'evAC': case 'evSV': case 'evCV': case 'evSPI': case 'evCPI': {
          // Earned Value de la banda: PV / EV / AC sumados de sus actividades que pasan los filtros; índices de los sumados
          if (!rs?.hayVg) return '';
          const r = celdaVg(id, rs.vg, true, claro);
          return <span className={r.clase} title={r.title}>{r.txt}</span>;
        }
        default:
          // Valor ganado del grupo: suma de sus actividades que pasan los filtros
          if (evUdf && id === `udf:${evUdf}` && rs?.hayEv) return rs.ev.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          return '';
      }
    })(id);
  };
  const celdaAct = (c: ColumnaP6, v: Vt, nivel: number, critica: boolean, lbDatos: [number | null, number | null] | null, varFin: number | null): React.ReactNode => {
    const t = m!.task, f = t.filas[v.i];
    const g = (k: string) => celda(t, f, k);
    const fecha = (k: string) => fCorta(aMinutos(g(k)));
    const num = (k: string) => (g(k) === '' ? '' : (Number(g(k)) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }));
    let txt: React.ReactNode = '';
    let clase = '';
    let title: string | undefined;
    switch (c.id) {
      case 'id': return <div key={c.id} className="px-2 font-mono text-[10px] truncate shrink-0" style={{ width: c.ancho, paddingLeft: sangriaId(nivel) }} title={v.cod}>{v.cod}</div>;
      case 'nombre': txt = v.nombre; title = v.nombre; break;
      case 'tipo': txt = NOMBRE_TIPO[v.tipo] ?? v.tipo; break;
      case 'estado': txt = NOMBRE_ESTADO[v.estado] ?? v.estado; break;
      case 'calendario': txt = m!.calendarios.get(g('clndr_id'))?.nombre ?? ''; break;
      case 'wbs': txt = arbolWbs.nodos.get(v.wbs)?.codCompleto ?? ''; break;
      case 'wbsNombre': txt = arbolWbs.nodos.get(v.wbs)?.nombre ?? ''; title = String(txt); break;
      case 'restr': txt = v.cstr ? NOMBRE_RESTR[v.cstr] ?? v.cstr : ''; break;
      case 'restrFecha': txt = fecha('cstr_date'); break;
      case 'lp': txt = v.lp ? 'Yes' : ''; clase = v.lp ? 'text-red-600 font-semibold' : ''; break;
      case 'critica': txt = v.tf != null && v.tf <= 0 ? 'Yes' : ''; clase = 'text-red-600'; break;
      case 'predDet': txt = detRel?.pred[v.i] ?? ''; title = txt ? `Predecessors: ${txt}` : undefined; break;
      case 'succDet': txt = detRel?.succ[v.i] ?? ''; title = txt ? `Successors: ${txt}` : undefined; break;
      case 'ini': txt = <>{fCorta(v.ini)}{v.iniA ? ' A' : ''}</>; break;
      case 'fin': txt = <>{fCorta(v.fin)}{v.finA ? ' A' : ''}</>; break;
      case 'es': txt = fecha('early_start_date'); break;
      case 'ef': txt = fecha('early_end_date'); break;
      case 'ls': txt = fecha('late_start_date'); break;
      case 'lf': txt = fecha('late_end_date'); break;
      case 'as': txt = fecha('act_start_date'); break;
      case 'af': txt = fecha('act_end_date'); break;
      case 'ps': txt = fecha('target_start_date'); break;
      case 'pf': txt = fecha('target_end_date'); break;
      case 'bls': txt = fCorta(lbDatos?.[0]); break;
      case 'blf': txt = fCorta(lbDatos?.[1]); break;
      case 'expf': txt = fecha('expect_end_date'); break;
      case 'durO': txt = dias(v.durO, v.hd); break;
      case 'durR': txt = dias(v.durR, v.hd); break;
      case 'durA': {
        const ini = aMinutos(g('act_start_date')), fin = aMinutos(g('act_end_date'));
        const cal = m!.calendarios.get(g('clndr_id'));
        txt = ini != null && cal ? dias(cal.entre(ini, v.estado === 'TK_Complete' && fin != null ? fin : Math.max(ini, m!.fechaDatos)) / 60, v.hd) : '';
        break;
      }
      case 'durC': {
        const ini = aMinutos(g('act_start_date'));
        const cal = m!.calendarios.get(g('clndr_id'));
        const real = ini != null && cal ? cal.entre(ini, v.estado === 'TK_Complete' ? aMinutos(g('act_end_date')) ?? ini : Math.max(ini, m!.fechaDatos)) / 60 : 0;
        txt = dias(real + (v.estado === 'TK_Complete' ? 0 : v.durR), v.hd);
        break;
      }
      case 'tf': txt = v.tf == null ? '' : dias(v.tf, v.hd); clase = critica ? 'text-red-600 font-semibold' : ''; break;
      case 'ff': txt = v.ff == null ? '' : dias(v.ff, v.hd); break;
      case 'fpath': txt = v.fpath ? String(v.fpath) : ''; if (v.fpath === 1) clase = 'text-red-600 font-semibold'; break;
      case 'fpord': txt = v.fpord ? String(v.fpord) : ''; break;
      case 'avance': txt = v.avance ? textoPct(v.avance) : ''; break;
      case 'pctCost': {
        const u = unidadesRsrc.get(v.id);
        const p = u ? pctCosto(u.ca, u.cb) : null;
        txt = textoPct(p);
        if (u) title = `Cost % Complete = Actual Total Cost ${u.ca.toLocaleString('en-US', { maximumFractionDigits: 2 })} ÷ Budgeted Total Cost ${u.cb.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
        break;
      }
      case 'pctSched': {
        const r = pctSchedPorAct?.[v.i];
        txt = textoPct(r?.pct);
        title = r ? `Schedule % Complete: baseline ${fCorta(lbDatos?.[0])} → ${fCorta(lbDatos?.[1])} at the Data Date ${fCorta(m!.fechaDatos)}` : 'No baseline';
        break;
      }
      case 'pctPlan': {
        const x = pvBacPorTarea?.get(v.id);
        txt = x && Math.abs(x.bac) > 0.005 ? textoPct(x.pv / x.bac * 100) : '';
        title = x ? `Planned % Complete = Planned Value ${x.pv.toLocaleString('en-US', { maximumFractionDigits: 2 })} ÷ Budgeted Total Cost ${x.bac.toLocaleString('en-US', { maximumFractionDigits: 2 })}` : 'No Planned Value / Budgeted Cost';
        break;
      }
      case 'varFin': txt = varFin == null ? '' : dias(varFin, v.hd); clase = varFin != null && varFin < 0 ? 'text-red-600' : varFin ? 'text-[#2B7F52]' : ''; title = lbDatos ? `Baseline ${fCorta(lbDatos[0])} → ${fCorta(lbDatos[1])}` : 'No baseline'; break;
      case 'varIni': { const vi = variacionFin(lbDatos?.[0], v.ini); txt = vi == null ? '' : dias(vi, v.hd); clase = vi != null && vi < 0 ? 'text-red-600' : vi ? 'text-[#2B7F52]' : ''; break; }
      case 'cmpIni': txt = fCorta(cmpPorAct?.[v.i]?.[0]); break;
      case 'cmpFin': txt = fCorta(cmpPorAct?.[v.i]?.[1]); break;
      case 'varDurCmp': {
        const r = variacionesCmp(v);
        txt = r?.dur == null ? '' : `${r.dur > 0 ? '+' : ''}${r.dur}`;
        clase = r?.dur != null && r.dur < 0 ? 'text-red-600' : r?.dur ? 'text-[#2B7F52]' : '';
        title = r?.dur != null ? `Duration ${r.dur < 0 ? 'longer' : r.dur > 0 ? 'shorter' : 'equal'} than in the comparison (calendar days) · Finish Var. (${r.fin}) = Start Var. (${r.ini}) + Dur. Var. (${r.dur})` : 'No comparison loaded (Compare button)';
        break;
      }
      case 'varIncCmp': {
        const r = incCmp?.[v.i];
        txt = r == null ? '' : `${r.valor > 0 ? '+' : ''}${r.valor}`;
        clase = r != null && r.valor < 0 ? 'text-red-600' : r?.valor ? 'text-[#2B7F52]' : '';
        title = !cmpGuardada ? 'No comparison loaded (Compare button)' : r == null ? '' : r.conductora
          ? `Incremental = own Finish Var. (${r.propia}) − Finish Var. of the driving predecessor ${r.conductora.cod} (${r.conductora.tipo}: ${r.conductora.heredada})${r.nConductoras > 1 ? ` · ${r.nConductoras} driving predecessors: the one with the largest delay` : ''}`
          : `No driving predecessor${v.estado === 'TK_Complete' ? ' (completed)' : ''}: Incremental = own Finish Var. (${r.propia})`;
        break;
      }
      case 'varIniCmp': case 'varFinCmp': {
        const k = c.id === 'varIniCmp' ? 0 : 1;
        const ref = cmpPorAct?.[v.i]?.[k];
        const vc = difDias(ref, k === 0 ? v.ini : v.fin);
        txt = vc == null ? '' : `${vc > 0 ? '+' : ''}${vc}`;
        clase = vc != null && vc < 0 ? 'text-red-600' : vc ? 'text-[#2B7F52]' : '';
        title = cmpGuardada ? `Comparison «${cmpGuardada.nombre}»: ${fCorta(ref)} → now ${fCorta(k === 0 ? v.ini : v.fin)}${vc ? ` (${vc > 0 ? 'earlier' : 'later'})` : ''}` : 'No comparison loaded (Compare button)';
        break;
      }
      case 'qBud': case 'qAct': case 'qRem': case 'qAtC': {
        const u = unidadesRsrc.get(v.id);
        const val = !u ? null : c.id === 'qBud' ? u.b : c.id === 'qAct' ? u.a : c.id === 'qRem' ? u.r : u.a + u.r;
        txt = val == null ? '' : val.toLocaleString('en-US', { maximumFractionDigits: 2 });
        break;
      }
      case 'cBud': case 'cAct': case 'cRem': case 'cAtC': {
        const u = unidadesRsrc.get(v.id);
        const val = !u ? null : c.id === 'cBud' ? u.cb : c.id === 'cAct' ? u.ca : c.id === 'cRem' ? u.cr : u.ca + u.cr;
        txt = val == null ? '' : val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        break;
      }
      case 'evPV': case 'evEV': case 'evAC': case 'evSV': case 'evCV': case 'evSPI': case 'evCPI': {
        const x = vgVivo?.get(v.id);
        if (!x) break;
        const r = celdaVg(c.id, x);
        txt = r.txt; clase = r.clase; title = r.title;
        break;
      }
      case 'uP': txt = num('target_work_qty'); break;
      case 'uA': txt = num('act_work_qty'); break;
      case 'uR': txt = num('remain_work_qty'); break;
      default:
        if (evVivo && c.id === `udf:${evUdf}`) {
          const ev = evVivo.get(v.id);
          txt = ev == null ? '' : ev.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
          title = 'Earned Value = Budgeted Total Cost × Performance % Complete';
        } else if (c.id.startsWith('udf:')) {
          const val = udfVals.get(c.id.slice(4))?.get(v.id) ?? '';
          txt = /^\d{4}-\d{2}-\d{2}/.test(val) ? fCorta(aMinutos(val)) : val && c.der ? (Number(val) || 0).toLocaleString('en-US', { maximumFractionDigits: 2 }) : val;
          title = val;
        }
    }
    // Celdas que se pueden copiar y pegar (duraciones, fechas, Physical %): clic / Mayús + clic, Ctrl+C / Ctrl+V
    const pegable = c.id in COLS_PEGAR;
    const marcada = pegable && selCeldas?.col === c.id && celdasSelSet.has(v.i);
    return <div key={c.id} data-celda={pegable ? c.id : undefined} data-celda-sel={marcada ? '1' : undefined}
      className={`px-1 truncate shrink-0 ${c.der ? 'text-right' : ''} ${clase} ${marcada ? 'bg-[#D6E2FA] outline outline-1 outline-[#3C64C8] -outline-offset-1' : ''}`} style={{ width: c.ancho }} title={title}>{txt}</div>;
  };

  /** Texto de una celda copiada (como se ve, sin separador de miles en las duraciones). */
  const textoCopia = (col: string, v: Vt): string => {
    const g = (k: string) => celda(m!.task, m!.task.filas[v.i], k);
    switch (col) {
      case 'durO': return String(Math.round(v.durO / v.hd) || 0);
      case 'durR': return String(Math.round(v.durR / v.hd) || 0);
      case 'ini': return `${fCorta(v.ini)}${v.iniA ? ' A' : ''}`;
      case 'fin': return `${fCorta(v.fin)}${v.finA ? ' A' : ''}`;
      case 'as': return fCorta(aMinutos(g('act_start_date')));
      case 'af': return fCorta(aMinutos(g('act_end_date')));
      case 'avance': return v.avance ? String(Math.round(v.avance * 100) / 100) : '0';
    }
    return '';
  };
  /**
   * Pega en la selección de celdas (solo el admin): un valor llena todas las celdas elegidas; varios se pegan desde la
   * primera hacia abajo (o en mosaico si la selección es múltiplo de lo copiado), como Excel. Solo valores de la clase
   * de la columna (`COLS_PEGAR`): si alguno no lo es, no se cambia nada. Luego F9.
   */
  const pegarCeldas = (texto: string) => {
    const mm = modelo.current;
    if (!mm || !selCeldas || !celdasSel.length) return;
    const col = selCeldas.col, clase = COLS_PEGAR[col];
    const titulo = cols.find(c => c.id === col)?.titulo ?? col;
    if (!editable) { mostrar('Only the admin can paste values in the table.'); return; }
    const vals = valoresPortapapeles(texto);
    if (!vals.length) return;
    const leidos = vals.map(x => leerValor(clase, x));
    const malo = leidos.findIndex(x => x == null);
    if (malo >= 0) {
      window.alert(`«${vals[malo].trim()}» is not a ${NOMBRE_CLASE[clase]}: it can't be pasted in «${titulo}». Nothing was changed.`);
      return;
    }
    let destino: Vt[];
    if (leidos.length === 1 || (celdasSel.length > 1 && celdasSel.length % leidos.length === 0)) destino = celdasSel;
    else {
      const acts = filas.flatMap(fl => (fl.tipo === 'act' ? [fl.vt] : []));
      const k0 = acts.findIndex(v => v.i === celdasSel[0].i);
      destino = acts.slice(k0, k0 + leidos.length);
    }
    const l = [...cambios];
    const errores: string[] = [];
    let n = 0;
    destino.forEach((v, k) => {
      const antes = l.length;
      const err = pegarEnCelda(mm, v.i, col, leidos[k % leidos.length]!, l);
      if (err) errores.push(`${v.cod}: ${err}`);
      else if (l.length > antes) n++;
    });
    if (n) { marcarCambio(l); programar(); }
    setSelCeldas({ col, ancla: destino[0].i, fin: destino[destino.length - 1].i });
    mostrar(`Pasted in «${titulo}»: ${n} of ${destino.length} cell(s) changed${n ? ' · rescheduled (F9) · Save to keep' : ''}${errores.length ? ` · ${errores.length} not pasted` : ''}`);
    if (errores.length) window.alert(`Not pasted in ${errores.length} cell(s) of «${titulo}»:\n\n${errores.slice(0, 25).join('\n')}${errores.length > 25 ? `\n… and ${errores.length - 25} more` : ''}`);
  };
  const pegarRef = React.useRef(pegarCeldas);
  pegarRef.current = pegarCeldas;
  const copiarRef = React.useRef<() => string>(() => '');
  copiarRef.current = () => celdasSel.map(v => textoCopia(selCeldas!.col, v)).join('\n');
  React.useEffect(() => {
    if (!selCeldas) return;
    const enCampo = () => { const a = document.activeElement; return a instanceof HTMLElement && !!a.closest('input, textarea, select, [contenteditable="true"]'); };
    const copiar = (e: ClipboardEvent) => {
      if (enCampo() || window.getSelection()?.toString()) return;
      e.clipboardData?.setData('text/plain', copiarRef.current());
      e.preventDefault();
    };
    const pegar = (e: ClipboardEvent) => {
      if (enCampo()) return;
      e.preventDefault();
      pegarRef.current(e.clipboardData?.getData('text/plain') ?? '');
    };
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape' && !enCampo()) setSelCeldas(null); };
    document.addEventListener('copy', copiar);
    document.addEventListener('paste', pegar);
    window.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('copy', copiar); document.removeEventListener('paste', pegar); window.removeEventListener('keydown', tecla); };
  }, [selCeldas]);

  const proyecto = m ? celda(m.xer.tablas.get('PROJECT')!, m.xer.tablas.get('PROJECT')!.filas[0], 'proj_short_name') : '';

  const exportar = () => {
    if (!m) return;
    normalizarHitos(m);
    actualizarValorGanado(m);
    const bytes = codificarXer(escribirXer(m.xer));
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${proyecto || 'cronograma'}_trakciona_${new Date().toISOString().slice(0, 10)}.xer`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const guardar = async (msgOk = 'Schedule saved to the cloud.') => {
    if (!m || !editable) return;
    setOcupado('Saving to the cloud…');
    try {
      normalizarHitos(m);
      actualizarValorGanado(m);
      const nueva = await guardarXerEnNube(escribirXer(m.xer), {
        nombre: nombreArchivo || `${proyecto}.xer`,
        proyecto,
        fechaDatos: aTexto(m.fechaDatos),
        actividades: m.task.filas.length,
        guardadoPor: username || 'admin',
        cambios: (meta?.cambios || 0) + cambios.length,
      }, pct => setOcupado(`Saving to the cloud… ${pct} %`));
      setMeta(nueva);
      setCambios([]);
      setSinGuardar(false);
      mostrar(msgOk);
    } catch (e: any) {
      const txt = `Could not save: ${e?.message || e}. The changes are still here (not saved): press «Save» again.`;
      setAviso(txt);
      window.alert(txt);
    } finally {
      setOcupado('');
    }
  };

  const cargarArchivo = async (file: File) => {
    setOcupado('Reading the XER…');
    try {
      const texto = decodificarXer(new Uint8Array(await file.arrayBuffer()));
      if (!texto.startsWith('ERMHDR')) throw new Error('The file does not look like a Trakciona T₃ XER.');
      setNombreArchivo(file.name);
      abrirTexto(texto);
      setSinGuardar(true);
      mostrar(`${file.name} opened. Click «Save» to publish it to the cloud.`);
    } catch (e: any) {
      mostrar(`Could not open: ${e?.message || e}`);
    } finally {
      setOcupado('');
    }
  };

  // Cerrar o recargar la pestaña del navegador con cambios sin guardar: el navegador pide confirmación
  React.useEffect(() => {
    if (!sinGuardar || !editable) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [sinGuardar, editable]);

  const cerrar = () => {
    if (sinGuardar && editable && !window.confirm('There are unsaved changes. Close anyway?')) return;
    onClose();
  };

  // ── Línea base: fijar con la programación actual o desde otro XER ──
  const guardarLB = async (lb: LineaBase, msg: string) => {
    if (lbGuardada && !window.confirm(`A baseline already exists («${lbGuardada.nombre}», ${new Date(lbGuardada.creadaEn).toLocaleDateString('en-US')}). Replace it?`)) return;
    setOcupado('Saving the baseline…');
    try {
      await guardarLineaBase(lb);
      setLbGuardada(lb);
      setFuenteLB('guardada');
      setVerLB(true);
      mostrar(msg);
    } catch (e) {
      mostrar(`Could not save the baseline: ${e instanceof Error ? e.message : String(e)}`);
    } finally { setOcupado(''); }
  };
  const fijarLineaBase = () => {
    if (!m) return;
    if (pendienteF9 && !window.confirm('There are unscheduled changes (F9). Set the baseline with the current dates anyway?')) return;
    const nombre = `Schedule as of ${fCorta(m.fechaDatos)}`;
    void guardarLB(lineaBaseDeXer(m.xer, nombre, username || 'admin', 'programacion'), `Baseline set: ${nombre}.`);
  };
  const cargarLineaBase = async (file: File) => {
    if (!m) return;
    try {
      const lb = lineaBaseDeTexto(decodificarXer(new Uint8Array(await file.arrayBuffer())), file.name.replace(/\.xer$/i, ''), username || 'admin');
      const codigos = new Set(m.task.filas.map(f => celda(m.task, f, 'task_code')));
      const comunes = Object.keys(lb.act).filter(c => codigos.has(c)).length;
      if (!comunes) { mostrar('That XER has no activities with the same IDs as this schedule.'); return; }
      await guardarLB(lb, `Baseline loaded from ${file.name}: ${comunes.toLocaleString('en-US')} of ${codigos.size.toLocaleString('en-US')} activities with the same ID.`);
    } catch (e) {
      mostrar(`Could not read the baseline XER: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  // ── Comparación: guardar las fechas Start / Finish de un XER (o de la programación actual) para comparar ──
  const guardarCmp = async (c: LineaBase, msg: string, preguntar = true) => {
    if (preguntar && cmpGuardada && !window.confirm(`A comparison already exists («${cmpGuardada.nombre}», ${new Date(cmpGuardada.creadaEn).toLocaleDateString('en-US')}). Replace it?`)) return;
    setOcupado('Saving the comparison…');
    try {
      await guardarComparacion(c);
      setCmpGuardada(c);
      mostrar(msg);
    } catch (e) {
      mostrar(`Could not save the comparison: ${e instanceof Error ? e.message : String(e)}`);
    } finally { setOcupado(''); }
  };
  const fijarComparacion = () => {
    if (!m) return;
    if (pendienteF9 && !window.confirm('There are unscheduled changes (F9). Save the current dates as the comparison anyway?')) return;
    const nombre = `${nombreArchivo || proyecto} · Data Date ${fCorta(m.fechaDatos)}`;
    void guardarCmp(lineaBaseDeXer(m.xer, nombre, username || 'admin', 'programacion'), `Comparison set with the current schedule: ${nombre}.`);
  };
  const cargarComparacion = async (file: File) => {
    if (!m) return;
    try {
      const c = lineaBaseDeTexto(decodificarXer(new Uint8Array(await file.arrayBuffer())), file.name.replace(/\.xer$/i, ''), username || 'admin');
      c.nombre = `${c.nombre}${c.fechaDatos ? ` · Data Date ${fCorta(aMinutos(c.fechaDatos))}` : ''}`;
      const codigos = new Set(m.task.filas.map(f => celda(m.task, f, 'task_code')));
      const comunes = Object.keys(c.act).filter(x => codigos.has(x)).length;
      if (!comunes) { mostrar('That XER has no activities with the same IDs as this schedule.'); return; }
      await guardarCmp(c, `Comparison loaded from ${file.name}: ${comunes.toLocaleString('en-US')} of ${codigos.size.toLocaleString('en-US')} activities with the same ID.`);
    } catch (e) {
      mostrar(`Could not read the comparison XER: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  /** «Analysis»: la tabla con Start / Finish actuales, los de la comparación y sus variaciones (inicio, duración, fin). */
  const COLS_ANALISIS = ['id', 'nombre', 'ini', 'fin', 'cmpIni', 'cmpFin', 'varIniCmp', 'varDurCmp', 'varFinCmp', 'varIncCmp'];
  const analisisCmp = () => setColumnasSel(COLS_ANALISIS);
  /** Export Excel de la comparación: actividades que pasan los filtros, con las columnas Cmp (se irá ajustando). */
  const exportarCmp = async () => {
    if (!m || !cmpGuardada) return;
    setOcupado('Exporting the comparison…');
    try {
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Compare', { views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }] });
      const cab = ['Activity ID', 'Activity Name', 'WBS', 'Status', 'Start', 'Cmp. Start', 'Cmp. Start Var. (d)', 'Finish', 'Cmp. Finish', 'Cmp. Finish Var. (d)', 'Cmp. Dur. Var. (d)', 'Cmp. Incr. Var. (d)', 'Driving predecessor', 'Driving rel.'];
      ws.columns = [16, 55, 22, 12, 12, 12, 12, 12, 12, 12, 12, 12, 16, 8].map(w => ({ width: w }));
      const inc = incCmp ?? calcIncrementalesCmp();
      const h = ws.addRow(cab);
      h.font = { bold: true, size: 9, color: { argb: 'FFFFFFFF' } };
      h.height = 28;
      h.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } }; c.alignment = { vertical: 'middle', wrapText: true }; });
      const fecha = (x: number | null | undefined) => (x == null ? null : new Date(x * 60000));
            const ESTADO: Record<string, string> = { TK_NotStart: 'Not Started', TK_Active: 'In Progress', TK_Complete: 'Completed' };
      let n = 0;
      for (const v of vts) {
        if (!pasa(v)) continue;
        const ref = cmpPorAct?.[v.i];
        const r = variacionesCmp(v);
        const fila = ws.addRow([v.cod, v.nombre, arbolWbs.nodos.get(v.wbs)?.codCompleto ?? v.wbs, ESTADO[v.estado] ?? v.estado, fecha(v.ini), fecha(ref?.[0]), r?.ini ?? null, fecha(v.fin), fecha(ref?.[1]), r?.fin ?? null, r?.dur ?? null, inc?.[v.i]?.valor ?? null, inc?.[v.i]?.conductora?.cod ?? '', inc?.[v.i]?.conductora?.tipo ?? '']);
        fila.font = { size: 9 };
        for (const k of [5, 6, 8, 9]) fila.getCell(k).numFmt = 'dd-mmm-yy';
        for (const k of [7, 10, 11, 12]) {
          const c = fila.getCell(k);
          c.numFmt = '+0;-0;0';
          if (typeof c.value === 'number' && c.value !== 0) c.font = { size: 9, color: { argb: c.value < 0 ? 'FFDC2626' : 'FF2B7F52' } };
        }
        n++;
      }
      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cab.length } };
      const buf = await wb.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const a = document.createElement('a');
      a.href = url; a.download = `T3_compare_${new Date().toISOString().slice(0, 10)}.xlsx`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      mostrar(`Comparison exported: ${n.toLocaleString('en-US')} activities (current filters).`);
    } catch (e) {
      mostrar(`Could not export: ${e instanceof Error ? e.message : String(e)}`);
    } finally { setOcupado(''); }
  };

  /**
   * Export Excel de la tabla tal como se ve (decisión del 3-dic-2026; `excelTabla.ts`): las mismas filas que la tabla
   * (bandas desplegadas o plegadas, actividades, rubros M₃ only; filtros, ámbito y orden) y las mismas columnas, en su
   * orden, con el texto de la pantalla (fechas, números y % como valores de Excel), colores de las bandas, esquema
   * de Excel por nivel (+/−), cabecera y columnas hasta Activity Name inmovilizadas y autofiltro. Sin el Gantt.
   */
  const exportarTabla = async () => {
    if (!m) return;
    setOcupado('Exporting the table…');
    try {
      const ExcelJS = (await import('exceljs')).default;
      const wb = new ExcelJS.Workbook();
      const nCol = cols.length;
      const iNombre = cols.findIndex(c => c.id === 'nombre');
      const ws = wb.addWorksheet('T3', {
        views: [{ state: 'frozen', xSplit: iNombre >= 0 ? iNombre + 1 : 1, ySplit: 2 }],
        properties: { outlineProperties: { summaryBelow: false, summaryRight: false } },
      });
      ws.columns = cols.map(c => ({ width: Math.max(6, Math.round(c.ancho / 6.2)) }));
      const argb = (hex: string) => `FF${hex.replace('#', '').slice(0, 6).toUpperCase()}`;
      // Fila 1: qué se exporta (proyecto, agrupación, ámbito, filtros, fecha de datos)
      const filtros = [
        filtro && `search «${filtro}»`,
        filtroEstado !== 'todas' && `status ${nombreFiltro(filtroEstado)}`,
        hayFiltroUdf && textoFiltrosP6,
        fasesG.length && `phase ${fasesG.join(', ')}`,
        ubicG.length && `location ${ubicG.join(', ')}`,
        tiposG.length && `type ${tiposG.map(nombreTipo).join(', ')}`,
      ].filter(Boolean);
      const t1 = ws.addRow([`${proyecto} · ${nv(agrupacion)}${enEjecucion ? ` · ${nv(ambito)}` : ''} · Data Date ${fCorta(m.fechaDatos)}${filtros.length ? ` · Filters: ${filtros.join(' · ')}` : ''} · exported ${new Date().toLocaleString('en-GB')}`]);
      t1.font = { bold: true, size: 10, color: { argb: 'FF312E81' } };
      if (nCol > 1) ws.mergeCells(1, 1, 1, nCol);
      const h = ws.addRow(cols.map(c => c.titulo));
      h.height = 30;
      h.eachCell((c, k) => {
        c.font = { bold: true, size: 9, color: { argb: 'FF5A6A74' } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F8F9' } };
        c.alignment = { vertical: 'middle', wrapText: true, horizontal: cols[k - 1]?.der ? 'right' : 'left' };
        c.border = { bottom: { style: 'thin', color: { argb: 'FFD5DEE2' } } };
      });
      const poner = (fila: import('exceljs').Row, k: number, nodo: React.ReactNode, base: { bold?: boolean; color?: string; italic?: boolean }) => {
        const c = cols[k];
        const { texto, color, cursiva } = textoDeNodo(nodo);
        const cel = fila.getCell(k + 1);
        if (c.der) { const x = valorExcel(texto); cel.value = x.v; if (x.fmt) cel.numFmt = x.fmt; cel.alignment = { horizontal: 'right' }; }
        else cel.value = texto || null;
        cel.font = { size: 9, bold: base.bold, italic: base.italic || cursiva, color: { argb: argb(color ?? base.color ?? '14212A') } };
      };
      let nAct = 0, nBandas = 0;
      for (const fl of filas) {
        const fila = ws.addRow([]);
        fila.outlineLevel = Math.min(7, fl.nivel);
        if (fl.tipo === 'wbs') {
          const n = fl.nodo;
          const [fondo, texto] = (enEjecucion ? paletas.constr : paletas.wbs)[fl.nivel] ?? bandaWbs(fl.nivel);
          const claro = !esOscuro(fondo);
          let k = 0;
          while (k < nCol - 1 && !conTotalBanda(cols[k].id)) k++;
          if (k === 0) k = Math.min(2, nCol);
          const etq = `${opcGrupo.codigo && n.codCompleto ? `${n.codCompleto}  ` : ''}${opcGrupo.nombre || !n.codCompleto ? n.nombre : ''} (${filtroEstado === 'soloMaster' ? `${n.nSolo ?? 0} M₃ only` : nBanda(n)})${opcGrupo.totales && critBanda(n) > 0 && filtroEstado !== 'soloMaster' ? ` · ${critBanda(n)} critical` : ''}`;
          for (let x = 1; x <= nCol; x++) fila.getCell(x).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(fondo) } };
          const c0 = fila.getCell(1);
          c0.value = etq.trim();
          c0.font = { size: 9, bold: true, color: { argb: argb(texto) } };
          if (k > 1) ws.mergeCells(fila.number, 1, fila.number, k);
          for (let x = k; x < nCol; x++) poner(fila, x, totalBanda(cols[x].id, n, claro), { bold: true, color: texto });
          nBandas++;
        } else if (fl.tipo === 'master') {
          const a = fl.a;
          const ini = minutosDeFecha(a.start ?? a.blStart), fin = minutosDeFecha(a.finish ?? a.blFinish);
          cols.forEach((c, k) => {
            const txt = c.id === 'id' ? String(a.activityId ?? '') : c.id === 'nombre' ? `${a.descripcion} (M₃ only · not in T₃)`
              : c.id === 'ini' || c.id === 'es' ? fCorta(ini) : c.id === 'fin' || c.id === 'ef' ? fCorta(fin) : '';
            poner(fila, k, txt, { italic: true, color: '7A868D' });
          });
        } else {
          const v = fl.vt;
          const lbDatos = lbPorAct?.[v.i] ?? null;
          const varFin = variacionFin(lbDatos?.[1], v.fin);
          const critica = enRojo(v);
          cols.forEach((c, k) => poner(fila, k, celdaAct(c, v, fl.nivel, critica, lbDatos, varFin), {}));
          nAct++;
        }
      }
      ws.autoFilter = { from: { row: 2, column: 1 }, to: { row: 2, column: nCol } };
      const buf = await wb.xlsx.writeBuffer();
      const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const a = document.createElement('a');
      a.href = url; a.download = `T3_${proyecto || 'schedule'}_table_${new Date().toISOString().slice(0, 10)}.xlsx`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      mostrar(`Table exported as shown: ${nBandas.toLocaleString('en-US')} bands, ${nAct.toLocaleString('en-US')} activities, ${nCol} columns.`);
    } catch (e) {
      mostrar(`Could not export: ${e instanceof Error ? e.message : String(e)}`);
    } finally { setOcupado(''); }
  };

  /** Rango de fechas (minutos) de las filas de la tabla: barras, resúmenes y línea base. */
  const rangoFilas = () => {
    let a = Infinity, b = -Infinity;
    const ver = (x: number | null | undefined) => { if (x != null) { if (x < a) a = x; if (x > b) b = x; } };
    for (const fl of filas) {
      if (fl.tipo === 'wbs') { const r = resumenWbs.get(fl.nodo.id); if (r) { ver(r.ini); ver(r.fin); ver(r.restFin); if (verLB) { ver(r.lbIni); ver(r.lbFin); } } }
      else if (fl.tipo === 'act') { ver(fl.vt.ini); ver(fl.vt.fin); const lb = verLB ? lbPorAct?.[fl.vt.i] : null; if (lb) { ver(lb[0]); ver(lb[1]); } }
      else { ver(minutosDeFecha(fl.a.start ?? fl.a.blStart)); ver(minutosDeFecha(fl.a.finish ?? fl.a.blFinish)); }
    }
    if (m) ver(m.fechaDatos);
    return isFinite(a) ? { a, b } : null;
  };
  const mesTexto = (t: number) => new Date(t * 60000).toISOString().slice(0, 7);
  const abrirPdf = (e: React.MouseEvent) => {
    if (pdfPanel) { setPdfPanel(null); return; }
    const r = rangoFilas();
    const top = Math.min(window.innerHeight - 260, (e.currentTarget as HTMLElement).getBoundingClientRect().top);
    // Por defecto: del mes de la primera fecha a 3 meses después de la última (deja sitio a las etiquetas de las barras)
    const hasta = r ? new Date(r.b * 60000) : new Date();
    hasta.setUTCMonth(hasta.getUTCMonth() + 3);
    setPdfPanel({ top, desde: r ? mesTexto(r.a) : mesTexto(Date.now() / 60000), hasta: hasta.toISOString().slice(0, 7), horizontal: true, lb: verLB, rel: true, p6: true });
  };

  /**
   * Export PDF A3 (decisión del 4-dic-2026; `utils/p6/pdfGantt.ts`): la tabla como se ve —mismas filas y columnas,
   * mismo texto que la pantalla— y el Gantt en vectores, paginado en A3 con cabecera y escala en cada página.
   */
  const exportarPdf = async () => {
    if (!m || !pdfPanel) return;
    const [ya, ma] = pdfPanel.desde.split('-').map(Number), [yb, mb] = pdfPanel.hasta.split('-').map(Number);
    if (!ya || !yb) { mostrar('Choose the timescale months.'); return; }
    const desde = Date.UTC(ya, ma - 1, 1) / 60000, hasta = Date.UTC(yb, mb, 1) / 60000;
    if (hasta <= desde) { mostrar('The timescale «To» must be after «From».'); return; }
    setOcupado('Exporting the PDF…');
    try {
      const { generarPdfGantt } = await import('../../utils/p6/pdfGantt');
      type FilaPdf = import('../../utils/p6/pdfGantt').FilaPdf;
      const nCol = cols.length;
      const filasPdf: FilaPdf[] = [];
      const filaPdfDe = new Map<number, number>(); // actividad → fila del PDF (relaciones)
      let nAct = 0, nBandas = 0;
      for (const fl of filas) {
        if (fl.tipo === 'wbs') {
          const n = fl.nodo;
          const [fondo, texto] = (enEjecucion ? paletas.constr : paletas.wbs)[fl.nivel] ?? bandaWbs(fl.nivel);
          const claro = !esOscuro(fondo);
          let k = 0;
          while (k < nCol - 1 && !conTotalBanda(cols[k].id)) k++;
          if (k === 0) k = Math.min(2, nCol);
          const rs = resumenWbs.get(n.id);
          const abierta = filtrando ? !cerradosF.has(n.id) : abiertos.has(n.id);
          filasPdf.push({
            tipo: 'banda', nivel: fl.nivel, fondo, texto, desdeCol: k, sangria: sangriaBanda(fl.nivel), abierta,
            etiqueta: `${opcGrupo.codigo && n.codCompleto ? `${n.codCompleto}  ` : ''}${opcGrupo.nombre || !n.codCompleto ? n.nombre : ''} (${filtroEstado === 'soloMaster' ? `${n.nSolo ?? 0} M₃ only` : nBanda(n)})`.trim(),
            criticas: opcGrupo.totales && critBanda(n) > 0 && filtroEstado !== 'soloMaster' ? `${critBanda(n)} critical` : '',
            colorCriticas: claro ? '#B30000' : '#FFD2D2',
            celdas: cols.slice(k).map(c => textoDeNodo(totalBanda(c.id, n, claro))),
            resumen: rs ? { ini: rs.ini, fin: rs.fin, realIni: rs.realIni, realFin: rs.realFin, restIni: rs.restIni, restFin: rs.restFin, roja: rs.roja, lbIni: rs.lbIni, lbFin: rs.lbFin, tramos: rs.tramos } : null,
            etqBarra: rs?.fin != null ? `${fNum(rs.fin)}, ${n.codCompleto ? `${n.codCompleto}  ` : ''}${n.nombre}` : '',
          });
          nBandas++;
        } else if (fl.tipo === 'master') {
          const a = fl.a;
          const ini = minutosDeFecha(a.start ?? a.blStart), fin = minutosDeFecha(a.finish ?? a.blFinish);
          filasPdf.push({
            tipo: 'master', nivel: fl.nivel, etq: String(a.descripcion ?? ''), ini, fin,
            celdas: cols.map(c => ({ texto: c.id === 'id' ? String(a.activityId ?? '') : c.id === 'nombre' ? `${a.descripcion} (M₃ only · not in T₃)` : c.id === 'ini' || c.id === 'es' ? fCorta(ini) : c.id === 'fin' || c.id === 'ef' ? fCorta(fin) : '', color: null, cursiva: true })),
          });
        } else {
          const v = fl.vt;
          const lbDatos = lbPorAct?.[v.i] ?? null;
          const varFin = variacionFin(lbDatos?.[1], v.fin);
          const critica = enRojo(v);
          filaPdfDe.set(v.i, filasPdf.length);
          filasPdf.push({
            tipo: 'act', nivel: fl.nivel, etq: v.nombre, celdas: cols.map(c => textoDeNodo(celdaAct(c, v, fl.nivel, critica, lbDatos, varFin))),
            hito: v.tipo === 'TT_Mile' || v.tipo === 'TT_FinMile', hitoFin: esHitoFinTipo(v.tipo), completa: v.estado === 'TK_Complete',
            iniA: !!v.iniA, ini: v.ini ?? null, fin: v.fin ?? null, resto: v.resto ?? null, critica,
            lb: lbDatos && lbDatos[0] != null && lbDatos[1] != null ? [lbDatos[0], lbDatos[1]] : null,
          });
          nAct++;
        }
      }
      // Relaciones entre actividades de la tabla (rojas si unen dos críticas)
      const relaciones: import('../../utils/p6/pdfGantt').RelPdf[] = [];
      if (pdfPanel.rel) for (const [i, de] of filaPdfDe) for (const r of relsGantt.succs[i]) {
        const a = filaPdfDe.get(r.s);
        if (a !== undefined) relaciones.push({ de, a, tipo: r.tipo, critica: enRojo(vts[i]) && enRojo(vts[r.s]) });
      }
      const pw = m.xer.tablas.get('PROJWBS');
      const raizW = pw?.filas.find(f => celda(pw, f, 'proj_node_flag') === 'Y');
      const nombreProy = raizW ? celda(pw!, raizW, 'wbs_name') : '';
      const filtros = [
        filtro && `search «${filtro}»`,
        filtroEstado !== 'todas' && `status ${nombreFiltro(filtroEstado)}`,
        hayFiltroUdf && textoFiltrosP6,
        fasesG.length && `phase ${fasesG.join(', ')}`,
        ubicG.length && `location ${ubicG.join(', ')}`,
        tiposG.length && `type ${tiposG.map(nombreTipo).join(', ')}`,
      ].filter(Boolean);
      const paginas = generarPdfGantt({
        titulo: nombreProy || proyecto || 'T₃ Schedule',
        subtitulo: `${proyecto ? `${proyecto} · ` : ''}Layout: ${nv(agrupacion)}${enEjecucion ? ` · ${nv(ambito)}` : ''} · Filter: ${filtros.length ? filtros.join(' · ') : 'All Activities'} · ${nBandas.toLocaleString('en-US')} bands, ${nAct.toLocaleString('en-US')} activities`,
        cols: cols.map(c => ({ titulo: c.titulo, ancho: c.ancho, der: !!c.der })),
        filas: filasPdf, desde, hasta, fechaDatos: m.fechaDatos, finProyecto: m.finProyecto ?? null,
        lineaBase: pdfPanel.lb, horizontal: pdfPanel.horizontal, relaciones: pdfPanel.rel ? relaciones : null, coloresP6: pdfPanel.p6,
        archivo: `T3_${proyecto || 'schedule'}_A3_${new Date().toISOString().slice(0, 10)}.pdf`,
      });
      setPdfPanel(null);
      mostrar(`PDF A3 exported as shown: ${nBandas.toLocaleString('en-US')} bands, ${nAct.toLocaleString('en-US')} activities, ${nCol} columns, ${paginas} page${paginas > 1 ? 's' : ''}.`);
    } catch (e) {
      mostrar(`Could not export the PDF: ${e instanceof Error ? e.message : String(e)}`);
    } finally { setOcupado(''); }
  };

  /**
   * «Physical % ← Cost %» (decisión del 3-dic-2026; `fisicoDesdeCosto`): el Physical % Complete de las actividades
   * iniciadas pasa a ser su Cost % Complete, el % con el que se calcula el Earned Value (tipo Physical). Ámbito: las
   * actividades de la tabla que pasan los filtros actuales (desplegadas o no). Cambios sin guardar → F9 / Save.
   */
  const fisicoDeCosto = () => {
    const mm = modelo.current;
    if (!mm || !editable) return;
    const incl = new Set<number>();
    const juntar = (n: Nodo) => { for (const v of n.tareas) if (!filtrando || pasa(v)) incl.add(v.i); n.hijos.forEach(juntar); };
    arbol.raices.forEach(juntar);
    const r = fisicoDesdeCosto(mm, i => incl.has(i));
    const nf = (x: number) => x.toLocaleString('en-US');
    const mon = (x: number) => x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const ambitoTxt = filtrando ? `${nf(incl.size)} activities that pass the current filters` : `all ${nf(incl.size)} activities of the table`;
    if (!r.cambios.length) { mostrar(`Physical % Complete already equals Cost % Complete in ${ambitoTxt} (${nf(r.iguales)} started activities with cost). Nothing to change.`); return; }
    const dEv = r.cambios.reduce((a, c) => a + c.deltaEv, 0);
    const suben = r.cambios.filter(c => c.despues > c.antes).length;
    const ej = [...r.cambios].sort((a, b) => Math.abs(b.despues - b.antes) - Math.abs(a.despues - a.antes)).slice(0, 8)
      .map(c => `   ${c.cod}: ${c.antes.toFixed(2)}% → ${c.despues.toFixed(2)}%`).join('\n');
    if (!window.confirm(`Physical % Complete ← Actual Total Cost ÷ At Completion Total Cost (Actual + Remaining)\n\n`
      + `Scope: ${ambitoTxt}, started (In Progress / Completed), with cost.\n\n`
      + `• ${nf(r.cambios.length)} activities change (${nf(suben)} up, ${nf(r.cambios.length - suben)} down)\n`
      + `• ${nf(r.iguales)} already match\n`
      + (r.sinIniciar ? `• ${nf(r.sinIniciar)} Not Started with actual cost are not touched (start them with Cut)\n` : '')
      + (r.sinCostoReal.length ? `• ${nf(r.sinCostoReal.length)} with progress but no Actual Cost are not touched (load it with Cut › Actual Cost): ${r.sinCostoReal.slice(0, 6).join(', ')}${r.sinCostoReal.length > 6 ? '…' : ''}\n` : '')
      + (r.noFisicas ? `• ${nf(r.noFisicas)} are of % type Duration or Units: their Physical % changes but their Earned Value does not\n` : '')
      + `• Earned Value: ${dEv >= 0 ? '+' : ''}${mon(dEv)}\n\nLargest changes:\n${ej}\n\n`
      + `They stay as unsaved changes: Schedule (F9) and Save.`)) return;
    const log = [...cambios];
    for (const c of r.cambios) editarActividad(mm, c.i, { avance: c.despues }, log);
    actualizarValorGanado(mm);
    marcarCambio(log);
    mostrar(`Physical % ← Cost %: ${nf(r.cambios.length)} activities updated · Earned Value ${dEv >= 0 ? '+' : ''}${mon(dEv)}. Unsaved changes (F9 / Save).`);
  };

  // Budgeted Units desde la cantidad del Master (enlazando por Activity ID; sin los «p6»)
  /**
   * Cantidad del Master para «Units ← Master». En los «p6», como en Control de Ejecución: SUMAR.SI por
   * la columna A (WBS) = suma de la Cantidad (columna F) de las filas cuya columna A es ese Activity ID
   * (`hijosP6`); si no tiene filas, su propia Cantidad. El resto, su Cantidad.
   */
  const cantidadParaUnits = (id: string, a: Actividad): number | null => {
    if (/p6/i.test(id) && a.hijosP6?.length) {
      // Tuberías aéreas (SCAP exactamente «Tub.Aerea», no sus soportes): solo las filas en metros (columna E = «m»)
      const soloMetros = valorCampo(a, 'scap', clasifXer.get(id)).trim().toLowerCase() === 'tub.aerea';
      return a.hijosP6.reduce((t, h) => t + ((!soloMetros || String(h.unidad ?? '').trim().toLowerCase() === 'm') && Number.isFinite(h.cantidadCdo) ? h.cantidadCdo : 0), 0);
    }
    return a.cantidadCdo ?? null;
  };
  /**
   * Actual Units desde M₃ (decisión del 8-dic-2026): «Cant. Acum.» = suma de las cantidades semanales de la partida;
   * en los «p6» con rubros, la suma de la Cant. Acum. de sus rubros (columna A = ese Activity ID; su propia fila no
   * suma), con la misma regla de Tub.Aerea que las Budgeted (solo los rubros en «m»). Sin la partida en M₃, 0.
   */
  const realDeM3 = (): Map<string, number> | undefined => {
    if (!m3.items.length) return undefined;
    const acum = (q?: Record<string, number>) => Object.values(q || {}).reduce((t, v) => t + (Number(v) || 0), 0);
    const propio = new Map<string, number>();
    const rubros = new Map<string, { q: number; u: string }[]>();
    for (const it of m3.items) {
      if (it.esItemHoja === false) continue;
      const q = acum(it.cantidadesSemanales);
      const padre = String(it.parentActivityId || '').trim().toLowerCase();
      if (padre) { const l = rubros.get(padre); const r = { q, u: String(it.unidad ?? '').trim().toLowerCase() }; if (l) l.push(r); else rubros.set(padre, [r]); }
      else if (it.activityId) { const k = String(it.activityId).trim().toLowerCase(); propio.set(k, (propio.get(k) || 0) + q); }
    }
    const real = new Map<string, number>();
    for (const [id, a] of idxMaster) {
      const k = id.trim().toLowerCase();
      if (/p6/i.test(id) && a.hijosP6?.length) {
        const soloMetros = valorCampo(a, 'scap', clasifXer.get(id)).trim().toLowerCase() === 'tub.aerea';
        real.set(id, (rubros.get(k) || []).reduce((t, r) => t + (!soloMetros || r.u === 'm' ? r.q : 0), 0));
      } else real.set(id, propio.get(k) || 0);
    }
    return real;
  };
  // Si M₃ aún no está cargado, se carga y el botón sigue solo al terminar
  const unidadesPendiente = React.useRef<'no' | 'esperando' | 'cargando' | 'listo'>('no');
  const cargarUnidades = () => {
    if (!m) return;
    if (!m3.items.length && actividadesMaster?.length && unidadesPendiente.current === 'no') {
      unidadesPendiente.current = 'esperando';
      setPedirM3(true);
      mostrar('Loading M₃ quantities (Cant. Acum.) for the Actual Units…');
      return;
    }
    unidadesPendiente.current = 'no';
    const cantidad = new Map<string, number | null>();
    for (const [id, a] of idxMaster) cantidad.set(id, cantidadParaUnits(id, a));
    const real = realDeM3();
    const prev = cargarUnidadesMaster(m, cantidad, false, [], real);
    // Atributos: campos de usuario de T₃ que se llaman igual que las columnas del Master (ver atributosMaster.ts)
    const atr = compararAtributosMaster(m, actividadesMaster ?? []);
    // Planned Value: «17.Planned Value» ← «Plan a la fecha» de pg-004 (columna G) por Activity ID
    const pv = compararPlannedValue(m, planAFechaPorId(hojaPG004));
    const pvCambian = pv?.cambios.length ?? 0;
    if (!prev.cambian && !atr.cambios.length && !pvCambian) { mostrar(`Budgeted / Actual Units, attributes${pv ? ' and Planned Value' : ''} already match the Master (${prev.iguales.toLocaleString('en-US')} activities). Nothing to load.`); return; }
    const est = (k: string) => (prev.porEstado[k] ?? 0).toLocaleString('en-US');
    const n = (x: number) => x.toLocaleString('en-US');
    const lineasAtr = atr.porCampo.filter(c => c.cambian || c.soloT3).map(c => `   ${c.etiqueta}: ${n(c.cambian)} change${c.cambian === 1 ? '' : 's'}${c.soloT3 ? ` (${n(c.soloT3)} only in T₃, kept)` : ''}`);
    if (!window.confirm(`Load from the Master (by Activity ID)?\n\n`
      + `UNITS — BUDGETED («Cantidad») AND ACTUAL (M₃ «Cant. Acum.»)\n`
      + (prev.cambian
        ? `• ${n(prev.cambian)} activities will change (Not Started ${est('TK_NotStart')} · In Progress ${est('TK_Active')} · Completed ${est('TK_Complete')})\n`
          + `• ${n(prev.iguales)} already match\n`
          + `• Every activity in the Master is overwritten by Activity ID, «p6» included (${n(prev.conP6)}: sum of the «Cantidad» of the rows whose column A is that ID, as in Control de Ejecución; SCAP Tub.Aerea: only rows in «m»)\n`
          + `• ${n(prev.aCero)} have no «Cantidad» in the Master and will get 0 Budgeted Units\n`
          + `• ${n(prev.sinMaster)} not in the Master (not changed) · ${n(prev.sinAsignacion)} without resource assignment\n`
          + (real
            ? `ACTUAL UNITS (M₃ «Cant. Acum.», ${FUENTE_LABEL[m3.fuente ?? 'excel']}; «p6»: sum of their rows, same rule)\n• ${n(prev.realCambian)} In Progress / Completed activities will change${prev.sinIniciarConReal ? ` · ${n(prev.sinIniciarConReal)} Not Started with quantity in M₃ are not touched (start them with Cut)` : ''}\n`
            : `ACTUAL UNITS: M₃ could not be loaded, not changed\n`)
          + `Remaining Units: Not Started = Budgeted; In Progress = Budgeted − Actual, or Budgeted × (1 − Physical %) when there are no actual units (${n(prev.enCursoRem)} in progress adjusted); Completed unchanged. Costs are not changed.\n`
        : `• Already match (${n(prev.iguales)} activities)\n`)
      + `\nATTRIBUTES (User Defined fields with the same name as the Master columns)\n`
      + (atr.cambios.length
        ? `• ${n(atr.cambios.length)} values will change in ${n(new Set(atr.cambios.map(c => c.i)).size)} activities:\n${lineasAtr.join('\n')}\n`
          + `• Empty in the Master: the T₃ value is kept`
        : `• Already match`)
      + `\n\nPLANNED VALUE («17.Planned Value» ← pg-004 «Plan a la fecha», column G)\n`
      + (!hojaPG004
        ? '• The Master loaded has no pg-004 sheet (load and publish the Master): not changed'
        : !pv
          ? '• The XER has no «17.Planned Value» field: not changed'
          : `• ${n(pv.enPg)} activities in pg-004 · total ${pv.total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\n`
            + (pvCambian ? `• ${n(pvCambian)} values will change (${n(pv.aCero)} not in pg-004 → 0) · ${n(pv.iguales)} already match` : '• Already match')))) return;
    const log = [...cambios];
    const res = prev.cambian ? cargarUnidadesMaster(m, cantidad, true, log, real) : prev;
    const errores = aplicarAtributosMaster(m, atr.cambios, log);
    if (pv && pvCambian) errores.push(...aplicarPlannedValue(m, pv.cambios, log));
    // El EV y la «Schedule Variance Calc.» (EV − PV) se ponen al día con el nuevo PV
    if (pvCambian) actualizarValorGanado(m, log);
    marcarCambio(log);
    mostrar(`Loaded from the Master: Units in ${n(prev.cambian ? res.cambian : 0)} activities${prev.cambian && res.aCero ? ` (${n(res.aCero)} with 0 Budgeted)` : ''}${prev.cambian && res.realCambian ? ` (Actual Units in ${n(res.realCambian)})` : ''} · ${n(atr.cambios.length - errores.length)} attribute values${pvCambian ? ` · Planned Value in ${n(pvCambian)} activities` : ''}${errores.length ? ` (${errores.length} with problems: ${errores.slice(0, 2).join('; ')})` : ''}. Press «Save» to keep them.`);
  };

  // «Units & attributes ← Master» esperando a M₃: sigue cuando llegan sus partidas (o cuando termina de cargar sin ellas)
  React.useEffect(() => {
    const st = unidadesPendiente.current;
    if (st === 'no') return;
    if (m3.cargando) { unidadesPendiente.current = 'cargando'; return; }
    if (m3.items.length || st === 'cargando') { unidadesPendiente.current = 'listo'; cargarUnidades(); }
  });

  // El botón Filter se resalta solo con los filtros de su menú (Critical y Longest tienen sus botones)
  const filtroMenuActivo = (filtroEstado !== 'todas' && filtroEstado !== 'criticas' && filtroEstado !== 'longest') || hayFiltroUdf;
  const filtrando = !!filtro || filtroEstado !== 'todas' || hayFiltroUdf || hayFiltroGlobal;
  // Todo filtro que se toque empieza plegado (decisión del 8-dic-2026; antes solo Critical y Longest): solo la raíz
  // y el primer nivel (como Ctrl −); el usuario despliega lo que necesite a mano o con Ctrl +
  const arbolRef = React.useRef(arbol);
  arbolRef.current = arbol;
  const filtrandoRef = React.useRef(filtrando);
  filtrandoRef.current = filtrando;
  const hayArbol = arbol.nodos.size > 0;
  React.useEffect(() => {
    if (filtrandoRef.current) {
      const a = arbolRef.current, raices = new Set(a.raices.map(r => r.id));
      setCerradosF(new Set([...a.nodos.keys()].filter(id => !raices.has(id))));
    } else setCerradosF(new Set());
  }, [filtro, filtroEstado, condUdf, selFiltros, fasesG, ubicG, tiposG, agrupacion, hayArbol]);
  const alternarEn = (set: React.Dispatch<React.SetStateAction<Set<string>>>) => (id: string) =>
    set(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const alternar = (id: string) => (filtrando ? alternarEn(setCerradosF) : alternarEn(setAbiertos))(id);
  const expandirTodo = (abrir: boolean) => {
    if (filtrando) {
      const raices = new Set(arbol.raices.map(r => r.id));
      setCerradosF(abrir ? new Set() : new Set([...arbol.nodos.keys()].filter(id => !raices.has(id))));
    } else setAbiertos(abrir ? new Set(arbol.nodos.keys()) : new Set(arbol.raices.map(r => r.id)));
  };
  // Atajos: Ctrl + expande todo, Ctrl − colapsa todo (en la vista de actividades; reemplaza el zoom del navegador)
  const expandirRef = React.useRef(expandirTodo);
  expandirRef.current = expandirTodo;
  React.useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || vista !== 'actividades') return;
      const mas = e.key === '+' || e.key === '=' || e.code === 'NumpadAdd';
      const menos = e.key === '-' || e.key === '_' || e.code === 'NumpadSubtract';
      if (!mas && !menos) return;
      e.preventDefault();
      expandirRef.current(mas);
    };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [vista]);

  /** Despliega un WBS y sus padres (con y sin filtro). */
  const abrirRama = (id: string) => {
    const cadena: string[] = [];
    let w: string | undefined = id;
    while (w && arbolWbs.nodos.has(w)) { cadena.push(w); w = arbolWbs.nodos.get(w)!.padre; }
    setAbiertos(prev => new Set([...prev, ...cadena]));
    setCerradosF(prev => { const n = new Set(prev); cadena.forEach(c => n.delete(c)); return n; });
  };

  // «Ir a» una actividad (desde sus relaciones): la selecciona, abre su grupo y la deja a la vista.
  const [irPendiente, setIrPendiente] = React.useState<number | null>(null);
  const irAActividad = (i: number) => {
    const v = vts[i];
    if (!v) return;
    // Si el filtro la oculta, se quita el filtro
    if ((filtro || filtroEstado !== 'todas' || hayFiltroUdf || hayFiltroGlobal) && !pasa(v)) {
      setFiltro(''); setFiltroTmp(''); setFiltroEstado('todas'); setFiltrosUdf([]); setSelFiltros(s => ({ ...s, sel: [] }));
      mostrar(`Filter cleared to show ${v.cod}.`);
    }
    let grupo: string | undefined = v.wbs;
    if (enEjecucion) {
      grupo = arbolEjec.grupoDeAct.get(i);
      if (!grupo) { setAgrupacion('wbs'); grupo = v.wbs; mostrar(`${v.cod} is not in the Construction view (no Master data, WBS «.D» or outside the scope): showing it in the T₃ WBS.`); }
    }
    const arb = enEjecucion && arbolEjec.grupoDeAct.has(i) ? arbolEjec : arbolWbs;
    const cadena: string[] = [];
    for (let w: string | undefined = grupo; w && arb.nodos.has(w); w = arb.nodos.get(w)!.padre) cadena.push(w);
    setAbiertos(prev => new Set([...prev, ...cadena]));
    setCerradosF(prev => { const n = new Set(prev); cadena.forEach(c => n.delete(c)); return n; });
    setSel(i);
    setIrPendiente(i);
  };

  // ── Filas visibles (virtualización) ──
  const desdeFila = Math.max(0, Math.floor(scrollTop / FILA) - 10);
  const hastaFila = Math.min(filas.length, Math.ceil((scrollTop + altoVista) / FILA) + 10);
  const xDatos = m ? xDe(m.fechaDatos) : 0;

  // ── Relaciones para el Gantt ──
  const relsGantt = React.useMemo(() => {
    const preds: { p: number; tipo: string }[][] = vts.map(() => []);
    const succs: { s: number; tipo: string }[][] = vts.map(() => []);
    if (!m) return { preds, succs };
    const pt = m.pred;
    for (const f of pt.filas) {
      const a = m.porId.get(celda(pt, f, 'pred_task_id'));
      const b = m.porId.get(celda(pt, f, 'task_id'));
      if (a === undefined || b === undefined) continue;
      const tipo = celda(pt, f, 'pred_type').replace('PR_', '') || 'FS';
      preds[b].push({ p: a, tipo });
      succs[a].push({ s: b, tipo });
    }
    return { preds, succs };
  }, [m, vts]);
  const filaDeActividad = React.useMemo(() => {
    const mapa = new Map<number, number>();
    filas.forEach((fl, k) => { if (fl.tipo === 'act') mapa.set(fl.vt.i, k); });
    return mapa;
  }, [filas]);
  // Tras «Ir a», cuando ya está la fila, centrarla en la tabla
  React.useEffect(() => {
    if (irPendiente == null) return;
    const k = filaDeActividad.get(irPendiente);
    const sc = scroller.current;
    if (k === undefined || !sc) return;
    sc.scrollTop = Math.max(0, ENC + k * FILA - sc.clientHeight / 2);
    const v = vts[irPendiente];
    if (v) verFecha(v.resto ?? v.ini);
    setIrPendiente(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [irPendiente, filaDeActividad]);
  const enRojo = React.useCallback((v: Vt) => (filtroEstado === 'longest' ? v.lp && v.estado !== 'TK_Complete' : v.tf != null && v.tf <= 0), [filtroEstado]);
  // Resumen de cada WBS para su barra (solo las actividades que pasan el filtro)
  const resumenWbs = React.useMemo(() => {
    type R = { ini: number | null; fin: number | null; realIni: number | null; realFin: number | null; restIni: number | null; restFin: number | null; roja: boolean; lbIni: number | null; lbFin: number | null; cmpIni: number | null; cmpFin: number | null; qb: number; qa: number; qr: number; cb: number; ca: number; cr: number; hayQ: boolean; tf: number | null; hdTf: number; ev: number; hayEv: boolean; vg: ValorGanadoAct; hayVg: boolean; sT: number; sD: number; hayS: boolean; pPv: number; pBac: number; hayP: boolean; fc: number; wc: number; fd: number; wd: number;
      /** Nº de actividades y de críticas de la banda que pasan los filtros (etiqueta «(n) · n critical»). */
      nAct: number; nCrit: number;
      /** Tramos con trabajo (decisión del 4-dic-2026): la barra de la banda plegada deja ver los huecos entre sus actividades. */
      tramos: Tramo[]; tReal: Tramo[]; tRest: Tramo[] };
    const out = new Map<string, R>();
    if (!m) return out;
    const filtrandoR = !!filtro || filtroEstado !== 'todas' || hayFiltroUdf || hayFiltroGlobal;
    const mn = (a: number | null, b: number | null) => (a == null ? b : b == null ? a : Math.min(a, b));
    const mx = (a: number | null, b: number | null) => (a == null ? b : b == null ? a : Math.max(a, b));
    const ver = (n: Nodo): R => {
      const r: R = { ini: null, fin: null, realIni: null, realFin: null, restIni: null, restFin: null, roja: false, lbIni: null, lbFin: null, cmpIni: null, cmpFin: null, qb: 0, qa: 0, qr: 0, cb: 0, ca: 0, cr: 0, hayQ: false, tf: null, hdTf: 8, ev: 0, hayEv: false, vg: { pv: 0, ev: 0, ac: 0 }, hayVg: false, sT: 0, sD: 0, hayS: false, pPv: 0, pBac: 0, hayP: false, fc: 0, wc: 0, fd: 0, wd: 0, nAct: 0, nCrit: 0, tramos: [], tReal: [], tRest: [] };
      const juntar = (o: R) => {
        r.tramos.push(...o.tramos); r.tReal.push(...o.tReal); r.tRest.push(...o.tRest);
        r.ini = mn(r.ini, o.ini); r.fin = mx(r.fin, o.fin);
        r.realIni = mn(r.realIni, o.realIni); r.realFin = mx(r.realFin, o.realFin);
        r.restIni = mn(r.restIni, o.restIni); r.restFin = mx(r.restFin, o.restFin);
        r.roja ||= o.roja;
        r.lbIni = mn(r.lbIni, o.lbIni); r.lbFin = mx(r.lbFin, o.lbFin);
        r.cmpIni = mn(r.cmpIni, o.cmpIni); r.cmpFin = mx(r.cmpFin, o.cmpFin);
        r.qb += o.qb; r.qa += o.qa; r.qr += o.qr; r.cb += o.cb; r.ca += o.ca; r.cr += o.cr; r.hayQ ||= o.hayQ;
        r.ev += o.ev; r.hayEv ||= o.hayEv;
        r.vg.pv += o.vg.pv; r.vg.ev += o.vg.ev; r.vg.ac += o.vg.ac; r.hayVg ||= o.hayVg;
        r.sT += o.sT; r.sD += o.sD; r.hayS ||= o.hayS; r.pPv += o.pPv; r.pBac += o.pBac; r.hayP ||= o.hayP; r.fc += o.fc; r.wc += o.wc; r.fd += o.fd; r.wd += o.wd; r.nAct += o.nAct; r.nCrit += o.nCrit;
        if (o.tf != null && (r.tf == null || o.tf < r.tf)) { r.tf = o.tf; r.hdTf = o.hdTf; }
      };
      for (const h of n.hijos) juntar(ver(h));
      // Con el filtro «Solo en Master», el grupo resume las fechas del Master de esos rubros
      if (filtroEstado === 'soloMaster') for (const a of n.soloMaster ?? []) {
        if (!pasaGlobalMaster(a)) continue;
        r.ini = mn(r.ini, minutosDeFecha(a.start ?? a.blStart)); r.fin = mx(r.fin, minutosDeFecha(a.finish ?? a.blFinish));
      }
      for (const v of n.tareas) {
        if (filtrandoR && !pasa(v)) continue;
        r.nAct++; if (v.tf != null && v.tf <= 0) r.nCrit++;
        r.ini = mn(r.ini, v.ini); r.fin = mx(r.fin, v.fin);
        // Total Float del grupo: la menor (más negativa) de sus actividades no terminadas, como «BL Finish Var.»
        if (v.tf != null && v.estado !== 'TK_Complete' && (r.tf == null || v.tf < r.tf)) { r.tf = v.tf; r.hdTf = v.hd; }
        const lb = lbPorAct?.[v.i];
        if (lb) { r.lbIni = mn(r.lbIni, lb[0]); r.lbFin = mx(r.lbFin, lb[1]); }
        const cp = cmpPorAct?.[v.i];
        if (cp) { r.cmpIni = mn(r.cmpIni, cp[0]); r.cmpFin = mx(r.cmpFin, cp[1]); }
        // Subtotales de unidades (asignaciones de recursos)
        const q = unidadesRsrc.get(v.id);
        if (q) { r.qb += q.b; r.qa += q.a; r.qr += q.r; r.cb += q.cb; r.ca += q.ca; r.cr += q.cr; r.hayQ = true; }
        const ev = evVivo?.get(v.id);
        if (ev != null) { r.ev += ev; r.hayEv = true; }
        const vg = vgVivo?.get(v.id);
        if (vg) { r.vg.pv += vg.pv; r.vg.ev += vg.ev; r.vg.ac += vg.ac; r.hayVg = true; }
        // Schedule % (Σ transcurrido ÷ Σ duración de línea base) y Physical % ponderado por Budgeted Cost (o duración)
        const ps = pctSchedPorAct?.[v.i];
        if (ps) { r.sT += ps.trans; r.sD += ps.dur; r.hayS = true; }
        const pb = pvBacPorTarea?.get(v.id);
        if (pb) { r.pPv += pb.pv; r.pBac += pb.bac; r.hayP = true; }
        if (q && Math.abs(q.cb) > 0.005) { r.fc += q.cb * v.avance; r.wc += q.cb; }
        else if (v.durO > 0) { r.fd += v.durO * v.avance; r.wd += v.durO; }
        // Tramos de la barra resumen: hitos como punto; las LOE no (cubrirían los huecos)
        if (v.ini != null && v.fin != null && v.tipo !== 'TT_LOE' && v.tipo !== 'TT_WBS') r.tramos.push([v.ini, v.fin, 0]);
        // Las barras de trabajo resumen solo tareas (no hitos ni LOE), como P6
        if (v.tipo === 'TT_Mile' || v.tipo === 'TT_FinMile' || v.tipo === 'TT_LOE' || v.tipo === 'TT_WBS') continue;
        if (v.iniA && v.ini != null) {
          const fr = v.estado === 'TK_Complete' ? v.fin : m.fechaDatos;
          r.realIni = mn(r.realIni, v.ini);
          r.realFin = mx(r.realFin, fr);
          if (fr != null) r.tReal.push([v.ini, Math.max(v.ini, fr), 0]);
        }
        if (v.estado !== 'TK_Complete') {
          r.restIni = mn(r.restIni, v.resto ?? v.ini);
          r.restFin = mx(r.restFin, v.fin);
          if (enRojo(v)) r.roja = true;
          const ri = v.resto ?? v.ini;
          if (ri != null && v.fin != null) r.tRest.push([Math.min(ri, v.fin), v.fin, enRojo(v) ? 1 : 0]);
        }
      }
      r.tramos = unirTramos(r.tramos); r.tReal = unirTramos(r.tReal); r.tRest = unirTramos(r.tRest);
      out.set(n.id, r);
      return r;
    };
    arbol.raices.forEach(ver);
    return out;
  }, [m, arbol, filtro, filtroEstado, pasa, pasaGlobalMaster, hayFiltroGlobal, enRojo, lbPorAct, cmpPorAct, unidadesRsrc, evVivo, vgVivo, pctSchedPorAct, pvBacPorTarea]);
  /** Nº de actividades y de críticas de una banda: solo las que pasan los filtros (decisión del 8-dic-2026). */
  const nBanda = (n: Nodo) => resumenWbs.get(n.id)?.nAct ?? n.n;
  const critBanda = (n: Nodo) => resumenWbs.get(n.id)?.nCrit ?? n.criticas;
  /**
   * «Cmp. Incr. Var.» de las bandas (decisión del 2-dic-2026): lo que añade el grupo a la desviación que le entra =
   * Cmp. Finish Var. de la banda (su fin más tardío contra el de la comparación, como las otras columnas) − la mayor
   * desviación (Finish Var. más negativa) de las predecesoras conductoras de FUERA del grupo que conducen a alguna de sus
   * actividades (0 si no le entra ninguna). Mismas actividades que el resto de la banda (las que pasan los filtros).
   */
  const heredadaBanda = React.useMemo(() => {
    const out = new Map<string, number | null>();
    if (!incCmp) return out;
    const filtrandoR = !!filtro || filtroEstado !== 'todas' || hayFiltroUdf || hayFiltroGlobal;
    const ver = (n: Nodo): number[] => {
      const idx: number[] = [];
      for (const h of n.hijos) idx.push(...ver(h));
      for (const v of n.tareas) if (!filtrandoR || pasa(v)) idx.push(v.i);
      const dentro = new Set(idx);
      let her: number | null = null;
      for (const i of idx) for (const c of incCmp[i]?.preds ?? []) {
        if (dentro.has(c.pred) || c.fin == null) continue;
        if (her == null || c.fin < her) her = c.fin;
      }
      out.set(n.id, her);
      return idx;
    };
    arbol.raices.forEach(ver);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incCmp, arbol, filtro, filtroEstado, pasa, hayFiltroUdf, hayFiltroGlobal]);
  const barrasLB = verLB ? lbPorAct : null;

  const lineasRelacion = React.useMemo(() => {
    if (!verRelaciones || vista !== 'actividades') return [] as { d: string; critica: boolean; k: string }[];
    const out: { d: string; critica: boolean; k: string }[] = [];
    const yDe = (fila: number) => fila * FILA + 11;
    const xIni = (v: Vt) => xDe(v.ini ?? v.fin ?? 0);
    const xFin = (v: Vt) => xDe(v.fin ?? v.ini ?? 0);
    const linea = (a: number, b: number, tipo: string) => {
      const fa = filaDeActividad.get(a), fb = filaDeActividad.get(b);
      if (fa === undefined || fb === undefined) return;
      const va = vts[a], vb = vts[b];
      if ((va.ini == null && va.fin == null) || (vb.ini == null && vb.fin == null)) return;
      const desdeInicio = tipo === 'SS' || tipo === 'SF';
      const haciaFin = tipo === 'FF' || tipo === 'SF';
      const x1 = desdeInicio ? xIni(va) : xFin(va);
      const x2 = haciaFin ? xFin(vb) : xIni(vb);
      const y1 = yDe(fa), y2 = yDe(fb);
      const sube = y2 < y1 ? -1 : 1;
      let d: string;
      if (haciaFin) {
        // Entra por el final: rodea por la derecha
        const xr = Math.max(x1, x2) + 6;
        d = `M${x1},${y1} H${xr} V${y2} H${x2 + 1}`;
      } else {
        const xs = desdeInicio ? x1 - 5 : x1 + 5;
        if (x2 - 6 >= xs) d = `M${x1},${y1} H${xs} V${y2} H${x2 - 1}`;
        else d = `M${x1},${y1} H${xs} V${y2 - sube * 6} H${x2 - 6} V${y2} H${x2 - 1}`;
      }
      const ca = enRojo(va), cb = enRojo(vb);
      out.push({ d, critica: ca && cb, k: `${a}-${b}-${tipo}` });
    };
    for (let k = desdeFila; k < hastaFila; k++) {
      const fl = filas[k];
      if (!fl || fl.tipo !== 'act') continue;
      const i = fl.vt.i;
      for (const r of relsGantt.preds[i]) linea(r.p, i, r.tipo);
      // Sucesoras fuera de la ventana (las de dentro se dibujan desde su propia fila)
      for (const r of relsGantt.succs[i]) {
        const fs = filaDeActividad.get(r.s);
        if (fs !== undefined && (fs < desdeFila || fs >= hastaFila)) linea(i, r.s, r.tipo);
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verRelaciones, enRojo, vista, desdeFila, hastaFila, filas, filaDeActividad, relsGantt, vts, px, rango]);

  return (
    <div className="fixed inset-0 z-[120] bg-[#EEF2F3] flex flex-col text-[#14212A]" id="cronograma-p6">
      {/* Barra superior */}
      <div className="bg-[#1E1B4B] text-white px-4 py-2.5 flex items-center gap-3 flex-wrap shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="w-4 h-4 text-indigo-200 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-bold leading-tight truncate">T<sub className="text-[0.75em]">3</sub> Schedule {proyecto && <span className="text-indigo-200 font-normal">· {proyecto}</span>}</div>
            <div className="text-[10.5px] text-indigo-200 truncate">
              {nombreArchivo || 'No file'}{meta && ` · saved ${new Date(meta.guardadoEn).toLocaleString('en-US', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })} by ${meta.guardadoPor}`}
            </div>
          </div>
        </div>
        {m && (
          <div className="flex items-center gap-1.5">
            {/* Filtros globales: fase (solo iconos) y ubicación; valen para la tabla, el Gantt y Activity Usage */}
            <div className="flex items-center gap-0.5 bg-white/10 rounded-lg p-0.5" title="Phase filter (name starts with compr / flete / inst / the rest); several = any of them">
              {FASES_GLOBALES.map(([k, etq, Icono, on, tt]) => {
                const activo = fasesG.includes(k);
                return (
                  <button key={k} id={`p6-fase-${k}`} title={`${etq}: ${tt}${activo ? ' (on)' : ''}`} aria-pressed={activo}
                    onClick={() => { setVista('actividades'); setFasesG(fs => (fs.includes(k) ? fs.filter(x => x !== k) : [...fs, k])); }}
                    className={`p-1.5 rounded-md cursor-pointer ${activo ? `${on} text-white shadow-sm` : 'text-indigo-100 hover:bg-white/20'}`}>
                    <Icono className="w-4 h-4" />
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-0.5 bg-white/10 rounded-lg p-0.5" title="Location filter; several = any of them">
              {UBICACIONES_FILTRO.map(([k, etq]) => {
                const activo = ubicG.includes(k);
                return (
                  <button key={k} id={`p6-ubic-${k}`} title={`Only ${etq}${activo ? ' (on)' : ''}`} aria-pressed={activo}
                    onClick={() => { setVista('actividades'); setUbicG(us => (us.includes(k) ? us.filter(x => x !== k) : [...us, k])); }}
                    className={`px-1.5 py-1 rounded-md text-[10px] font-semibold leading-none cursor-pointer ${activo ? 'bg-white text-[#1E1B4B] shadow-sm' : 'text-indigo-100 hover:bg-white/20'}`}>
                    {etq}
                  </button>
                );
              })}
            </div>
            {tiposDisp.length > 0 && (
              <div className="flex items-center gap-0.5 bg-white/10 rounded-lg p-0.5" title="Type filter (05.Tipo); several = any of them">
                {tiposDisp.map(([k, { nombres, n }]) => {
                  const activo = tiposG.includes(k);
                  const lista = [...nombres].sort((a, b) => b[1] - a[1]).map(([t, c]) => `${t} (${c.toLocaleString('en-US')})`).join('\n');
                  return (
                    <button key={k} id={`p6-tipo-${k}`} data-tipo-filtro={k} title={`Only type ${k}: ${n.toLocaleString('en-US')} activities${activo ? ' (on)' : ''}\n${lista}`} aria-pressed={activo}
                      onClick={() => { setVista('actividades'); setTiposG(ts => (ts.includes(k) ? ts.filter(x => x !== k) : [...ts, k])); }}
                      className={`px-1.5 py-1 rounded-md text-[10px] font-semibold leading-none cursor-pointer ${activo ? 'bg-white text-[#1E1B4B] shadow-sm' : 'text-indigo-100 hover:bg-white/20'}`}>
                      {nombreTipo(k)}
                    </button>
                  );
                })}
              </div>
            )}
            {(() => {
              const hay = !!filtro || filtroEstado !== 'todas' || filtrosUdf.length > 0 || selFiltros.sel.length > 0 || fasesG.length > 0 || ubicG.length > 0 || tiposG.length > 0 || ambito !== 'todo';
              return (
                <button id="p6-quitar-filtros" disabled={!hay} title="Clear all filters: search, Filters (status, User Defined…), phase, location, type and scope"
                  onClick={() => { setFiltro(''); setFiltroTmp(''); setFiltroEstado('todas'); setFiltrosUdf([]); setSelFiltros(s => ({ ...s, sel: [] })); setFasesG([]); setUbicG([]); setTiposG([]); mostrar('All filters cleared.'); }}
                  className={`px-2 py-1 rounded-lg text-[10px] font-semibold flex items-center gap-1 ${hay ? 'bg-amber-400 text-[#1E1B4B] hover:bg-amber-300 cursor-pointer' : 'text-indigo-200/60 cursor-default'}`}>
                  <FilterX className="w-3.5 h-3.5" /> Clear filters
                </button>
              );
            })()}
          </div>
        )}
        <div className="ml-auto flex items-center gap-1.5">
          {m && (
            <button id="p6-remanente" onClick={() => setVerRemanente(true)} title="Remaining work with the current logic: Remaining Units and the personnel (or crews) required per month, by SCAP or any other field"
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${verRemanente ? 'bg-white text-[#312E81]' : 'bg-white/15 hover:bg-white/25'}`}>
              <BarChart3 className="w-3.5 h-3.5" /> Remaining work
            </button>
          )}
          {m && (
            <button id="p6-4semanas" onClick={() => setVerCuatroSem(true)} title="4-Week Look-ahead: the work to be executed from the Data Date to DD + 4 weeks, with each activity's planned quantity and sales per week"
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${verCuatroSem ? 'bg-white text-[#312E81]' : 'bg-white/15 hover:bg-white/25'}`}>
              <CalendarRange className="w-3.5 h-3.5" /> 4-Week
            </button>
          )}
          {editable && m && (
            <button id="p6-programar" onClick={() => setDlgF9(true)} title="Schedule the project (F9): choose the Data Date of the cut first"
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${pendienteF9 ? 'bg-amber-400 text-[#1E1B4B] animate-pulse' : 'bg-white/15 hover:bg-white/25'}`}>
              <Play className="w-3.5 h-3.5" /> Schedule (F9)
            </button>
          )}
          {editable && (
            <>
              <input ref={fileRef} type="file" accept=".xer" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) cargarArchivo(f); e.target.value = ''; }} />
            </>
          )}
          {editable && m && (
            <button onClick={() => guardar()} disabled={!sinGuardar || !!ocupado}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 ${sinGuardar ? 'bg-emerald-500 hover:bg-emerald-600' : 'bg-white/15'}`}>
              <Save className="w-3.5 h-3.5" /> Save{cambios.length ? ` (${cambios.length})` : ''}
            </button>
          )}
          <button onClick={cerrar} className="p-1.5 rounded-lg hover:bg-white/15 cursor-pointer" title="Close"><X className="w-4 h-4" /></button>
        </div>
      </div>

      {/* Avisos */}
      {(aviso || ocupado || pendienteF9) && (
        <div className={`px-4 py-1.5 text-[11.5px] shrink-0 ${ocupado ? 'bg-indigo-50 text-indigo-900' : pendienteF9 ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-900'}`}>
          {ocupado || aviso || 'There are unscheduled changes: press «Schedule (F9)» to recalculate the dates.'}
        </div>
      )}

      {estadoCarga === 'cargando' && <div className="flex-1 flex items-center justify-center text-sm text-[#5A6A74]">Loading the schedule…</div>}
      {estadoCarga === 'error' && <div className="flex-1 flex items-center justify-center text-sm text-red-700">The schedule could not be loaded.</div>}
      {estadoCarga === 'vacio' && (
        <div className="flex-1 flex items-center justify-center">
          <div className="bg-white border border-[#D5DEE2] rounded-2xl p-8 text-center max-w-md space-y-3">
            <Layers className="w-8 h-8 mx-auto text-[#312E81]" />
            <h3 className="font-bold">There is no T<sub className="text-[0.75em]">3</sub> schedule yet</h3>
            <p className="text-xs text-[#5A6A74]">
              {editable ? 'Export the project from Trakciona T₃ as XER and import it here.' : 'The administrator has not loaded the Trakciona T₃ XER yet.'}
            </p>
            {editable && (
              <button onClick={() => fileRef.current?.click()} className="px-4 py-2 rounded-xl bg-[#312E81] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" /> Import XER
              </button>
            )}
          </div>
        </div>
      )}

      {verNivel && m && (
        <DialogoNivelacion m={m} clasif={clasifXer} master={idxMaster} editable={editable} version={version} lineaBase={lbPorAct} ubicacion={ubicNivel}
          onIr={i => { setVerNivel(false); setVista('actividades'); irAActividad(i); }}
          onCerrar={() => setVerNivel(false)}
          onAplicar={(prop, resumen) => {
            const mm = modelo.current;
            if (!mm || !editable) return;
            const log = [...cambios];
            const rechazadas = aplicarNivelacion(mm, prop, log);
            marcarCambio(log);
            programar();
            setVerNivel(false);
            mostrar(`New crew logic applied (${resumen}) and rescheduled. Review it and press Save to keep it.`);
            if (rechazadas.length) window.alert(`${rechazadas.length} relationship(s) of the leveling were not added:\n\n${rechazadas.join('\n')}`);
          }} />
      )}
      {verRemanente && m && (
        <DialogoRemanente m={m} clasif={clasifXer} master={idxMaster} version={version} ubicacion={ubicNivel}
          onIr={i => { setVerRemanente(false); setVista('actividades'); irAActividad(i); }}
          onCerrar={() => setVerRemanente(false)} />
      )}
      {verCuatroSem && m && (
        <DialogoCuatroSemanas m={m} clasif={clasifXer} master={idxMaster} version={version} filtroTabla={filtroTabla4s} nombreVista={nv}
          onIr={i => { setVerCuatroSem(false); setVista('actividades'); irAActividad(i); }}
          onCerrar={() => setVerCuatroSem(false)} />
      )}
      {verRestante && m && (
        <DialogoRestante m={m} clasif={clasifXer} master={idxMaster} editable={editable} version={version} ubicacion={ubicNivel}
          onIr={i => { setVerRestante(false); setVista('actividades'); irAActividad(i); }}
          onCerrar={() => setVerRestante(false)}
          onAplicar={filasR => {
            const mm = modelo.current;
            if (!mm || !editable) return;
            const log = [...cambios];
            const n = aplicarRestantes(mm, filasR, log);
            marcarCambio(log);
            programar();
            setVerRestante(false);
            mostrar(`Remaining Duration by productivity: ${n.toLocaleString('en-US')} activities updated and rescheduled. Review them and press Save to keep them.`);
          }} />
      )}
      {verCalendarios && m && <DialogoCalendarios m={m} onCerrar={() => setVerCalendarios(false)} />}
      {verFloatPaths && m && <DialogoFloatPaths m={m} version={version} onIr={i => { setVerFloatPaths(false); setVista('actividades'); irAActividad(i); }} onCerrar={() => setVerFloatPaths(false)} />}
      {verSoloMaster && m && (
        <DialogoSoloMaster m={m} master={actividadesMaster ?? []} editable={editable} version={version} onCerrar={() => setVerSoloMaster(false)}
          onAplicar={filasSM => {
            const mm = modelo.current;
            if (!mm || !editable) return;
            const log = [...cambios];
            let creadas = 0; const errores: string[] = [];
            for (const f of filasSM) {
              if (!f.wbsId) continue;
              const r = crearActividad(mm, { wbsId: f.wbsId, codigo: f.cod, nombre: f.nombre, tipo: 'TT_Task', durHoras: f.durH, usuario: username }, log);
              if (typeof r === 'string') { errores.push(`${f.cod}: ${r}`); continue; }
              if (f.inicioReal) editarActividad(mm, r, { inicioReal: f.inicioReal }, log);
              if (f.finReal) editarActividad(mm, r, { finReal: f.finReal, avance: 100 }, log);
              const e = crearAsignacionVenta(mm, r, { costoPresup: f.venta, costoReal: f.ventaEx, cantPresup: f.cantReal, cantReal: f.cantReal }, log);
              if (e) errores.push(`${f.cod}: ${e}`);
              for (const u of f.udfs) ponerUdf(mm, r, u.id, u.valor, log);
              creadas++;
            }
            marcarCambio(log);
            programar();
            setVerSoloMaster(false);
            // Se guardan en la nube enseguida (decisión del 28-nov-2026: antes quedaban como cambios sin guardar y,
            // si no se pulsaba Save, al volver a T₃ aparecían otra vez como M₃ Only)
            if (creadas) void guardar(`M₃ Only: ${creadas} activities created, rescheduled and saved to the cloud${errores.length ? ` (${errores.length} with problems: ${errores.slice(0, 3).join('; ')})` : ''}.`);
            else mostrar(`M₃ Only: no activities created${errores.length ? ` (${errores.slice(0, 3).join('; ')})` : ''}.`);
          }} />
      )}
      {verChequeo && m && (
        <DialogoChequeo m={m} editable={editable} version={version} master={actividadesMaster ?? []}
          onAplicarFechas={cambiosF => {
            const mm = modelo.current;
            if (!mm || !editable) return;
            const log = [...cambios];
            for (const c of cambiosF) {
              // Primero el fin (si el inicio nuevo pasa del fin viejo) y luego el inicio
              if (c.fin) editarActividad(mm, c.i, { finReal: c.fin }, log);
              if (c.inicio) editarActividad(mm, c.i, { inicioReal: c.inicio }, log);
            }
            marcarCambio(log);
            programar();
            setVerChequeo(false);
            mostrar(`Checks: ${cambiosF.length} activities with Actual Start / Finish from M₃ progress · rescheduled (F9) · Save to keep`);
          }}
          onIr={i => { setVerChequeo(false); setVista('actividades'); irAActividad(i); }} onCerrar={() => setVerChequeo(false)}
          onAplicar={cambiosCh => {
            const mm = modelo.current;
            if (!mm || !editable) return;
            const log = [...cambios];
            for (const c of cambiosCh) editarActividad(mm, c.i, c.campo === 'durOriginal' ? { durOriginal: c.nuevoH } : { durRestante: c.nuevoH }, log);
            marcarCambio(log);
            programar();
            setVerChequeo(false);
            mostrar(`Equipment checks: ${cambiosCh.length} durations changed and rescheduled. Review them and press Save to keep them.`);
          }} />
      )}
      {verLlegadas && m && (
        <DialogoLlegadas m={m} editable={editable} version={version}
          onIr={i => { setVerLlegadas(false); setVista('actividades'); irAActividad(i); }} onCerrar={() => setVerLlegadas(false)}
          onAplicar={(cambiosLl, partidas) => {
            const mm = modelo.current;
            if (!mm || !editable) return;
            const log = [...cambios];
            for (const c of cambiosLl) editarActividad(mm, c.i, c.campo === 'durOriginal' ? { durOriginal: c.nuevoH } : { durRestante: c.nuevoH }, log);
            marcarCambio(log);
            programar();
            setVerLlegadas(false);
            mostrar(`Arrivals: ${cambiosLl.length} durations changed in ${partidas} items and rescheduled. Review them and press Save to keep them.`);
          }} />
      )}
      {dlgF9 && m && editable && (
        <DialogoProgramar actual={aTexto(m.fechaDatos).slice(0, 16)} mfb={m.finProyecto != null ? aTexto(m.finProyecto).slice(0, 16) : null}
          finTemprano={(() => { const pj = m.xer.tablas.get('PROJECT')!; return celda(pj, pj.filas[0], 'scd_end_date').slice(0, 16) || null; })()}
          sugerida={(() => { try { return calcularCorte(m, actividadesMaster ?? [], clasifXer).fechaDatosSugerida; } catch { return null; } })()}
          pendientes={pendienteF9} onProgramar={programarAlCorte} onCerrar={() => setDlgF9(false)}
          fp={(() => {
            const x = opcionesFloatPaths(m);
            // Primera vez: 10 rutas (decisión del 10-dic-2026); luego lo último que eligió el usuario
            let guardado: Partial<OpcionesFloatPathsXer> | null = null;
            try { guardado = JSON.parse(localStorage.getItem('p6.floatPaths') || 'null'); } catch { /* sin almacenamiento */ }
            return { activo: guardado?.activo ?? true, modo: guardado?.modo ?? x.modo, max: guardado?.max ?? 10, final: x.final };
          })()}
          codigoDe={id => { const i = m.porId.get(id); return i === undefined ? '' : celda(m.task, m.task.filas[i], 'task_code'); }}
          idDe={cod => { const c = cod.trim().toLowerCase(); const i = m.task.filas.findIndex(f => celda(m.task, f, 'task_code').toLowerCase() === c); return i < 0 ? null : celda(m.task, m.task.filas[i], 'task_id'); }} />
      )}
      {verCorte && m && (
        <DialogoCorte m={m} master={actividadesMaster ?? []} clasif={clasifXer} editable={editable} version={version}
          itemsM3={m3.items} fuenteM3={m3.fuente ? FUENTE_LABEL[m3.fuente] : ''} cargandoM3={m3.cargando}
          onAplicarCostos={filasC => {
            const mm = modelo.current;
            if (!mm || !editable) return;
            const log = [...cambios];
            let n = 0; const errores: string[] = [];
            for (const f of filasC) { const e = ponerCostoReal(mm, f.i, f.avanceM3, log); if (e) errores.push(`${f.cod}: ${e}`); else n++; }
            marcarCambio(log);
            setVerCorte(false);
            mostrar(`Actual Cost updated from M₃ in ${n} activities${errores.length ? ` (${errores.length} with problems)` : ''}. Review and press Save.`);
          }}
          onBorrarActividades={filasB => {
            const mm = modelo.current;
            if (!mm || !editable || !filasB.length) return;
            const total = filasB.reduce((a, f) => a + f.actualT3, 0);
            const nRel = filasB.reduce((a, f) => a + f.relaciones, 0);
            const lista = filasB.slice(0, 12).map(f => `  ${f.cod} · ${f.nombre}`).join('\n') + (filasB.length > 12 ? `\n  … and ${filasB.length - 12} more` : '');
            if (!window.confirm(`Delete ${filasB.length} activit${filasB.length === 1 ? 'y' : 'ies'} of T₃ that are not in M₃ (Actual Cost ${total.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})?\n\n${lista}\n\nTheir ${nRel} relationships, resource assignments, codes and user defined fields will also be removed. Unsaved changes: review and press Save.`)) return;
            const log = [...cambios];
            // De la última a la primera: borrar una fila desplaza las de después; se comprueba el código por si cambió el índice
            const t = mm.task;
            const indices = filasB.map(f => (celda(t, t.filas[f.i] ?? [], 'task_code') === f.cod ? f.i : t.filas.findIndex(fl => celda(t, fl, 'task_code') === f.cod)))
              .filter(i => i >= 0).sort((a, b) => b - a);
            for (const i of indices) eliminarActividad(mm, i, log);
            setSel(null);
            marcarCambio(log);
            mostrar(`${indices.length} activities not in M₃ deleted (Actual Cost ${total.toLocaleString('en-US', { maximumFractionDigits: 0 })}). Press «Schedule (F9)» and Save.`);
          }}
          proyecto={celda(m.xer.tablas.get('PROJECT')!, m.xer.tablas.get('PROJECT')!.filas[0], 'proj_short_name')}
          onIr={i => { setVerCorte(false); setVista('actividades'); irAActividad(i); }} onCerrar={() => setVerCorte(false)}
          onAplicar={(filas, fechaDatos) => {
            const mm = modelo.current;
            if (!mm || !editable) return;
            const log = [...cambios];
            // El corte no mueve la fecha de datos: usa la Current Data Date (decisión del 8-dic-2026)
            let ini = 0, fin = 0, rem = 0;
            for (const f of filas) {
              if (f.i === undefined) continue;
              if (f.accion === 'iniciar' && f.inicioReal) {
                editarActividad(mm, f.i, { inicioReal: f.inicioReal, ...(f.restanteH != null ? { durRestante: f.restanteH } : {}) }, log); ini++;
                if (f.finReal) { editarActividad(mm, f.i, { finReal: f.finReal, ...(f.avance != null ? { avance: f.avance } : {}) }, log); fin++; }
              } else if (f.accion === 'restante' && f.restanteH != null) {
                editarActividad(mm, f.i, { durRestante: f.restanteH }, log); rem++;
              } else if ((f.accion === 'cerrar' || f.accion === 'estancada') && f.finReal) {
                editarActividad(mm, f.i, { finReal: f.finReal, ...(f.avance != null ? { avance: f.avance } : {}) }, log); fin++;
              }
            }
            marcarCambio(log);
            programar();
            setVerCorte(false);
            mostrar(`Progress cut applied: Data Date ${fechaDatos}, ${ini} started, ${fin} finished${rem ? `, ${rem} remaining durations adjusted` : ''}, rescheduled. Review it, press Save and export the XER to Primavera.`);
          }} />
      )}
      {verFiltros && m && (
        <DialogoFiltros filtros={filtrosP6} seleccion={{ ...selFiltros, sel: filtroEstado === 'soloMaster' ? [ID_M3_ONLY] : selFiltros.sel.filter(n => n !== ID_M3_ONLY) }}
          campos={camposFiltro} opcionesDe={opcionesFiltro} total={vts.length}
          contar={sx => (sx.sel.includes(ID_M3_ONLY) ? 0 : vts.reduce((a, v) => a + (pasaSeleccion(sx, v) ? 1 : 0), 0))}
          onGuardarFiltros={async fs => { await escribirFiltros(fs); setFiltrosP6(fs); }}
          onAplicar={sx => {
            const m3 = sx.sel.includes(ID_M3_ONLY);
            setSelFiltros({ sel: sx.sel.filter(n => n !== ID_M3_ONLY), modo: sx.modo });
            setFiltroEstado(fe => (m3 ? 'soloMaster' : fe === 'criticas' || fe === 'longest' ? fe : 'todas'));
            setFiltrosUdf([]);
          }}
          onCerrar={() => setVerFiltros(false)} />
      )}
      {verColumnas && m && (
        <DialogoColumnas catalogo={catalogo} elegidas={cols.map(c => c.id)} onAplicar={ids => setColumnasSel(ids)} onCerrar={() => setVerColumnas(false)} />
      )}
      {verGrupo && m && (
        <DialogoGrupo
          agrupacion={enEjecucion ? 'ejecucion' : 'wbs'} hayMaster={hayMaster} nombreVista={nv}
          niveles={niveles} opciones={opcGrupo} paletas={paletas}
          nombreRaiz={arbolWbs.raices[0]?.codCompleto || 'Project'}
          info={enEjecucion ? [
            `${arbolEjec.enMaster.toLocaleString('en-US')} activities linked by Activity ID`,
            arbolEjec.sinMaster ? `${arbolEjec.sinMaster.toLocaleString('en-US')} XER activities without Master data (${arbolEjec.hitosUbicados.toLocaleString('en-US')} milestones placed with their related activities; the rest hidden)` : '',
            arbolEjec.soloMaster ? `${arbolEjec.soloMaster.toLocaleString('en-US')} Master-only items (not yet in T₃)` : '',
            arbolEjec.excluidas ? `${arbolEjec.excluidas.toLocaleString('en-US')} activities from WBS «Pending confirmation» (.D) excluded` : '',
          ].filter(Boolean) : []}
          onAplicar={(agr, nvs, op, pals) => {
            // Cambiar de agrupación desde Group & Sort (decisión del 15-dic-2026): como al aplicar un layout
            if (agr !== (enEjecucion ? 'ejecucion' : 'wbs')) {
              setAgrupacion(agr);
              setAbiertos(new Set([RAIZ_CONSTRUCTIVA, ...arbolWbs.raices.map(x => x.id)]));
            }
            setNiveles(nvs); setPaletas(pals);
            setOpcGrupo(op);
          }}
          onCerrar={() => setVerGrupo(false)} />
      )}
      {estadoCarga === 'listo' && m && (
        <>
        <div className="flex-1 flex min-h-0">
          {/* Barra lateral vertical (como la de P6): vistas y rutas */}
          <div className="w-[46px] shrink-0 bg-[#ECECEC] border-r border-[#C3C3C3] flex flex-col items-center py-2 gap-1 overflow-y-auto">
            {(['actividades', 'wbs', 'recursos'] as const).map(v => {
              const etq = v === 'actividades' ? 'Activities' : v === 'wbs' ? 'WBS' : 'Cashflow';
              return (
                <button key={v} onClick={() => setVista(v)} title={etq}
                  className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border ${vista === v ? 'bg-white border-[#8A8FC9] text-[#312E81] shadow-sm' : 'border-transparent text-[#4A4A4A] hover:bg-white/70'}`}>
                  {v === 'actividades' ? <IconoBarras /> : v === 'wbs' ? <IconoWbsLateral /> : <IconoRecursos />}
                  <span className="text-[8.5px] leading-none">{v === 'actividades' ? 'Activities' : etq}</span>
                </button>
              );
            })}
            <div className="w-7 h-px bg-[#C3C3C3] my-1" />
            <button onClick={() => { setVista('actividades'); setVerUso(v => !v); }} title="Activity Usage: budgeted, actual and remaining units or cost per period"
              className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border ${verUso ? 'bg-white border-[#8A8FC9] text-[#312E81] shadow-sm' : 'border-transparent text-[#4A4A4A] hover:bg-white/70'}`}>
              <svg width="22" height="16" viewBox="0 0 22 16"><rect x="1" y="1" width="20" height="14" fill="#FFFFFF" stroke="#5A6A74" /><path d="M1 6 H21 M1 10.5 H21 M8 1 V15 M14.5 1 V15" stroke="#9AA6AD" strokeWidth="1" /><rect x="9" y="7" width="4.5" height="2.5" fill="#2B7F52" /><rect x="15.5" y="11.5" width="4.5" height="2.5" fill="#CD0000" /></svg>
              <span className="text-[8.5px] leading-none">Usage</span>
            </button>
            {([['criticas', 'Critical Path', 'Critical', 'Only critical activities (Total Float ≤ 0)'], ['longest', 'Longest Path', 'Longest', 'Only the longest path: the chain of activities that drives the project finish']] as const).map(([k, etq, corto, tt]) => (
              <button key={k} onClick={() => { setVista('actividades'); setFiltroEstado(f => (f === k ? 'todas' : k)); setVerRelaciones(true); }} title={`${etq}: ${tt}`}
                className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border ${filtroEstado === k && vista === 'actividades' ? 'bg-[#CD0000] border-[#CD0000] text-white shadow-sm' : 'border-transparent text-[#B30000] hover:bg-white/70'}`}>
                {k === 'criticas' ? <IconoCritica activo={filtroEstado === k && vista === 'actividades'} /> : <IconoLongest activo={filtroEstado === k && vista === 'actividades'} />}
                <span className="text-[8.5px] leading-none">{corto}</span>
              </button>
            ))}
            <div className="w-7 h-px bg-[#C3C3C3] my-1" />
            <button onClick={() => { setVista('actividades'); setVerRelaciones(v => !v); }} title="Relationships: show or hide the relationship lines in the Gantt chart"
              className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border ${verRelaciones ? 'bg-white border-[#8A8FC9] text-[#312E81] shadow-sm' : 'border-transparent text-[#4A4A4A] hover:bg-white/70'}`}>
              <svg width="22" height="16" viewBox="0 0 22 16"><rect x="1" y="2" width="8" height="4" rx="1" fill="#2E9E3A" stroke="#1C6B25" /><rect x="13" y="10" width="8" height="4" rx="1" fill="#2E9E3A" stroke="#1C6B25" /><path d="M9 4 H11 V12 H12.5" fill="none" stroke="#14212A" strokeWidth="1.2" /><path d="M11 10 L13 12 L11 14" fill="#14212A" /></svg>
              <span className="text-[8.5px] leading-none">Relations</span>
            </button>
            <div className="relative">
              <button id="p6-baseline" onClick={e => { setVista('actividades'); if (menuLB) setMenuLB(false); else { setPosMenu(posJunto(e.currentTarget)); setVerLB(true); setMenuLB(true); } }} title="Baseline: show it and choose which one to use"
                className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border ${verLB ? 'bg-[#FFF3C4] border-[#C99F00] text-[#7A5B00] shadow-sm' : 'border-transparent text-[#4A4A4A] hover:bg-white/70'}`}>
                <svg width="22" height="16" viewBox="0 0 22 16"><rect x="2" y="3" width="16" height="5" rx="1.5" fill="#2E9E3A" stroke="#1C6B25" /><rect x="2" y="10" width="13" height="3" rx="1" fill="#E3B505" stroke="#9C7C00" /></svg>
                <span className="text-[8.5px] leading-none">Baseline</span>
              </button>
              {menuLB && (
                <>
                  <div className="fixed inset-0 z-[60]" onClick={() => setMenuLB(false)} />
                  <div style={{ top: posMenu.top, left: posMenu.left, maxHeight: `calc(100vh - ${posMenu.top + 8}px)` }} className="fixed z-[61] w-[330px] overflow-y-auto bg-white border border-[#B5B5B5] rounded-lg shadow-xl text-[11.5px] text-[#14212A]">
                    <div className="flex items-center justify-between px-3 py-1.5 bg-[#F0F0F0] border-b border-[#D5D5D5] rounded-t-lg">
                      <b>Baseline</b>
                      <button onClick={() => setMenuLB(false)} className="p-0.5 hover:bg-white rounded cursor-pointer"><X className="w-3.5 h-3.5" /></button>
                    </div>
                    <div className="p-3 flex flex-col gap-2">
                      <label className="flex items-center gap-2 cursor-pointer font-semibold">
                        <input type="checkbox" checked={verLB} onChange={e => setVerLB(e.target.checked)} /> Show baseline bars in the Gantt chart
                      </label>
                      <div className="text-[10.5px] text-[#5A6A74] mt-1">Baseline to use (also for the «BL Finish Var.» column):</div>
                      {([
                        ['udf', lbUdf ? `T₃ baseline (blStartP6 / blFinishP6)` : '', lbUdf?.provisionales ? `${lbUdf.provisionales.toLocaleString('en-US')} activities with finish 30-Apr-27 have no baseline` : ''],
                        ['guardada', lbGuardada ? `Saved: ${lbGuardada.nombre}` : '', lbGuardada ? `set on ${new Date(lbGuardada.creadaEn).toLocaleDateString('en-US')} by ${lbGuardada.creadaPor}` : ''],
                        ['planificada', 'XER planned dates', 'planned start and finish of each activity'],
                      ] as const).filter(([, etq]) => etq).map(([k, etq, det]) => (
                        <label key={k} className={`flex items-start gap-2 px-2 py-1.5 rounded border cursor-pointer ${fuenteEf === k ? 'border-[#C99F00] bg-[#FFF8DC]' : 'border-transparent hover:bg-[#F5F8F9]'}`}>
                          <input type="radio" name="fuenteLB" className="mt-0.5" checked={fuenteEf === k} onChange={() => { setFuenteLB(k); setVerLB(true); }} />
                          <span><span className="font-semibold">{etq}</span>{det && <span className="block text-[10px] text-[#5A6A74]">{det}</span>}</span>
                        </label>
                      ))}
                      {editable && (
                        <div className="flex items-center gap-2 pt-2 mt-1 border-t border-[#ECECEC]">
                          <button onClick={() => { setMenuLB(false); fijarLineaBase(); }} className="px-2 py-1 border border-[#D5DEE2] rounded hover:bg-[#F5F8F9] cursor-pointer" title="Save the current schedule as the baseline">Set Current</button>
                          <button onClick={() => { setMenuLB(false); lbFileRef.current?.click(); }} className="px-2 py-1 border border-[#D5DEE2] rounded hover:bg-[#F5F8F9] cursor-pointer flex items-center gap-1" title="Use another XER (e.g. the contract schedule) as the baseline">
                            <Upload className="w-3.5 h-3.5" /> From Another XER
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
              <input ref={lbFileRef} type="file" accept=".xer" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) cargarLineaBase(f); e.target.value = ''; }} />
            </div>
            {/* Compare: fechas Start / Finish de otro XER (o del corte anterior) para medir desviaciones */}
            <div>
              <button id="p6-comparar" onClick={e => { setVista('actividades'); if (menuCmp) setMenuCmp(false); else { setPosMenu(posJunto(e.currentTarget)); setMenuCmp(true); } }}
                title={cmpGuardada ? `Compare with «${cmpGuardada.nombre}»` : 'Compare: save the Start / Finish dates of an XER to measure the variances of the current schedule'}
                className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border ${menuCmp ? 'bg-white border-[#8A8FC9] text-[#312E81] shadow-sm' : cmpGuardada ? 'border-transparent text-[#312E81] hover:bg-white/70' : 'border-transparent text-[#4A4A4A] hover:bg-white/70'}`}>
                <svg width="22" height="16" viewBox="0 0 22 16"><rect x="2" y="3" width="12" height="3.5" fill="#9AA6AD" /><rect x="6" y="9.5" width="13" height="3.5" fill="#312E81" /><path d="M14 4.8 H17 V11" fill="none" stroke="#CD0000" strokeWidth="1.2" /></svg>
                <span className="text-[8.5px] leading-none">Compare</span>
              </button>
              {menuCmp && (
                <>
                  <div className="fixed inset-0 z-[60]" onClick={() => setMenuCmp(false)} />
                  <div id="p6-comparar-menu" style={{ top: posMenu.top, left: posMenu.left, maxHeight: `calc(100vh - ${posMenu.top + 8}px)` }} className="fixed z-[61] w-[360px] overflow-y-auto bg-white border border-[#B5B5B5] rounded-lg shadow-xl text-[11.5px] text-[#14212A]">
                    <div className="flex items-center justify-between px-3 py-1.5 bg-[#F0F0F0] border-b border-[#D5D5D5] rounded-t-lg">
                      <b>Compare dates</b>
                      <button onClick={() => setMenuCmp(false)} className="p-0.5 hover:bg-white rounded cursor-pointer"><X className="w-3.5 h-3.5" /></button>
                    </div>
                    <div className="p-3 flex flex-col gap-2">
                      {cmpGuardada ? (
                        <div className="px-2 py-1.5 rounded border border-[#B9BEEA] bg-[#EEF0FB]">
                          <div className="font-semibold text-[#312E81]">{cmpGuardada.nombre}</div>
                          <div className="text-[10.5px] text-[#5A6A74]">{Object.keys(cmpGuardada.act).length.toLocaleString('en-US')} activities · saved on {new Date(cmpGuardada.creadaEn).toLocaleDateString('en-US')} by {cmpGuardada.creadaPor}</div>
                        </div>
                      ) : <div className="text-[#5A6A74]">No comparison saved yet.</div>}
                      <div className="text-[10.5px] text-[#5A6A74]">«Cmp. Start Var.» / «Cmp. Finish Var.» = compared date − current date, in calendar days: negative (red) = the activity is now later, positive (green) = earlier. «Cmp. Dur. Var.» = Finish Var. − Start Var.: negative = it lasts longer now (the finish variance is the start variance plus the duration variance). «Cmp. Incr. Var.» = Finish Var. − Finish Var. of its driving predecessor (with several, the one with the largest delay): what each activity adds; along a driving chain (e.g. the Longest Path) the incrementals add up to the Finish Var. of the last one.</div>
                      <div className="flex items-center gap-2">
                        <button id="p6-comparar-analisis" disabled={!cmpGuardada} onClick={() => { analisisCmp(); setMenuCmp(false); }}
                          title="Show Start / Finish (current and compared) and the Start, Finish and Duration variances in the table (your Layouts keep the other column sets)"
                          className="px-2 py-1 border border-[#D5DEE2] rounded hover:bg-[#F5F8F9] cursor-pointer disabled:opacity-50 font-semibold">Analysis</button>
                        <button id="p6-comparar-exportar" disabled={!cmpGuardada} onClick={() => { setMenuCmp(false); void exportarCmp(); }}
                          title="Excel with the activities that pass the current filters and the Cmp columns"
                          className="px-2 py-1 border border-[#D5DEE2] rounded hover:bg-[#F5F8F9] cursor-pointer disabled:opacity-50 flex items-center gap-1"><Download className="w-3.5 h-3.5" /> Export</button>
                      </div>
                      {editable && (
                        <div className="flex items-center gap-2 pt-2 mt-1 border-t border-[#ECECEC]">
                          <button onClick={() => { setMenuCmp(false); fijarComparacion(); }} className="px-2 py-1 border border-[#D5DEE2] rounded hover:bg-[#F5F8F9] cursor-pointer" title="Save the Start / Finish of the current schedule (e.g. before working on the cut)">Set Current</button>
                          <button onClick={() => { setMenuCmp(false); cmpFileRef.current?.click(); }} className="px-2 py-1 border border-[#D5DEE2] rounded hover:bg-[#F5F8F9] cursor-pointer flex items-center gap-1" title="Save the Start / Finish of another XER (e.g. the previous cut or the one exported from Primavera)">
                            <Upload className="w-3.5 h-3.5" /> From Another XER
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
              <input ref={cmpFileRef} type="file" accept=".xer" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) cargarComparacion(f); e.target.value = ''; }} />
            </div>
            {/* Expand / Collapse se quitaron de la barra el 7-dic-2026 a pedido del usuario: quedan Ctrl/⌘ + «+» / «−» */}
            <div className="w-7 h-px bg-[#C3C3C3] my-1" />
            <div>
              <button id="p6-filtro" onClick={abrirFiltros} title={`Filters${filtroMenuActivo ? `: ${[filtroEstado !== 'todas' && filtroEstado !== 'criticas' && filtroEstado !== 'longest' ? nombreFiltro(filtroEstado) : '', textoFiltrosP6].filter(Boolean).join(' · ')}` : ' (All Activities)'}`} aria-pressed={filtroMenuActivo}
                className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border ${filtroMenuActivo || verFiltros ? 'bg-white border-[#8A8FC9] text-[#312E81] shadow-sm' : 'border-transparent text-[#4A4A4A] hover:bg-white/70'}`}>
                <Filter className={`w-[18px] h-[18px] ${filtroMenuActivo ? 'fill-[#312E81]/25' : ''}`} />
                <span className="text-[8.5px] leading-none">Filters</span>
              </button>
            </div>
            <button onClick={() => { setVista('actividades'); setVerGrupo(true); }} title="Group & Sort: bands, colors and grouping levels"
              className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border ${verGrupo ? 'bg-white border-[#8A8FC9] text-[#312E81] shadow-sm' : 'border-transparent text-[#4A4A4A] hover:bg-white/70'}`}>
              <svg width="22" height="16" viewBox="0 0 22 16"><rect x="1" y="1" width="14" height="3.5" fill="#1F7CC4" /><rect x="4" y="6" width="11" height="3.5" fill="#7CF27C" stroke="#4FA94F" strokeWidth="0.5" /><rect x="7" y="11" width="8" height="3.5" fill="#FFFF66" stroke="#C9C94A" strokeWidth="0.5" /><path d="M18 2 V14 M16 12 L18 14.5 L20 12" fill="none" stroke="#3A3A3A" strokeWidth="1.2" /></svg>
              <span className="text-[8.5px] leading-none">Group</span>
            </button>
            <button onClick={() => { setVista('actividades'); setVerColumnas(true); }} title="Columns: choose and order the table columns"
              className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border ${verColumnas ? 'bg-white border-[#8A8FC9] text-[#312E81] shadow-sm' : 'border-transparent text-[#4A4A4A] hover:bg-white/70'}`}>
              <svg width="22" height="16" viewBox="0 0 22 16"><rect x="1" y="1" width="20" height="14" fill="#FFFFFF" stroke="#5A6A74" /><rect x="1" y="1" width="20" height="3.5" fill="#9AA6AD" /><path d="M7 1 V15 M13 1 V15" stroke="#5A6A74" strokeWidth="1" /></svg>
              <span className="text-[8.5px] leading-none">Columns</span>
            </button>
            {(() => {
              // «Predecessor» (decisión del 7-dic-2026): con dos actividades seleccionadas (clic en la primera y
              // Ctrl/⌘ + clic en la segunda) une la primera como predecesora FS de la segunda y reprograma (F9)
              const par = seleccionadas.length === 2 ? seleccionadas : null;
              const cod = (i: number) => (m ? celda(m.task, m.task.filas[i], 'task_code') : '');
              const activo = !!par && editable && !!m;
              const titulo = !editable ? 'Predecessor: only the admin can link activities'
                : par ? `Predecessor: link ${cod(par[0])} → ${cod(par[1])} (FS, lag 0) and reschedule (F9)`
                : 'Predecessor: select the predecessor, then Ctrl/⌘ + click the successor';
              return (
                <button id="p6-predecesora" disabled={!activo} title={titulo} onClick={() => {
                  const mm = modelo.current;
                  if (!par || !mm || !editable) return;
                  const log = [...cambios];
                  const err = agregarRelacion(mm, cod(par[0]), par[1], 'FS', 0, log);
                  if (err) { window.alert(err); return; }
                  marcarCambio(log);
                  setTimeout(() => { programar(); mostrar(`Linked ${cod(par[0])} → ${cod(par[1])} (FS) · rescheduled — press Save to keep it`); }, 0);
                  setSelPar([par[1]]); setSel(par[1]);
                }}
                  className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 border ${activo ? 'cursor-pointer border-[#8A8FC9] bg-white text-[#312E81] shadow-sm hover:bg-[#EEF0FB]' : 'cursor-default border-transparent text-[#A0A8AE] opacity-60'}`}>
                  <svg width="22" height="16" viewBox="0 0 22 16"><rect x="1" y="2" width="8" height="4" fill={activo ? '#2B7F52' : '#B8C0C5'} /><rect x="13" y="10" width="8" height="4" fill={activo ? '#2B7F52' : '#B8C0C5'} /><path d="M9 4 H11 V12 H12.5" fill="none" stroke={activo ? '#312E81' : '#8A959C'} strokeWidth="1.2" /><path d="M11.5 10.3 L13.2 12 L11.5 13.7" fill="none" stroke={activo ? '#312E81' : '#8A959C'} strokeWidth="1.2" /></svg>
                  <span className="text-[7.5px] leading-none tracking-tighter whitespace-nowrap">Predecessor</span>
                </button>
              );
            })()}
          </div>
          <div className="flex-1 flex flex-col min-h-0 min-w-0">
          {/* Herramientas (solo en la vista de actividades) */}
          <div className={`px-4 py-2 bg-white border-b border-[#D5DEE2] flex items-center gap-2 flex-wrap shrink-0 text-xs ${vista === 'actividades' ? '' : 'hidden'}`}>
            {vista === 'actividades' && (
              <>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 text-[#5A6A74]" />
                  <input value={filtroTmp} onChange={e => setFiltroTmp(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') setFiltro(filtroTmp.trim()); }}
                    placeholder="Find Activity ID or Name (Enter)" className="pl-7 pr-2 py-1.5 border border-[#D5DEE2] rounded-lg w-56 outline-none focus:border-[#312E81]" />
                </div>
                {filtro && <button onClick={() => { setFiltro(''); setFiltroTmp(''); }} className="text-[#5A6A74] hover:text-red-600 cursor-pointer">Clear search ✕</button>}
                {editable && hayMaster && (
                  <button onClick={cargarUnidades} className="px-2 py-1.5 border border-[#D5DEE2] rounded-lg hover:bg-[#F5F8F9] cursor-pointer flex items-center gap-1"
                    title="Load from the Master, linked by Activity ID: the Budgeted Units of each activity's material resource («Venta») from the «Cantidad» column (overwrites every activity in the Master, «p6» included; no «Cantidad» = 0) and its Actual Units from the M₃ «Cant. Acum.» (executed quantity, In Progress and Completed only; «p6»: sum of their rows) and the attributes — the User Defined fields with the same name as the Master columns: 01.Grupos, 02.Ubicacion, 03.Proceso, 04.Partidas, 05.Tipo, 06.CAP, 07.SCAP, 08.Unit, 10.Componente, 11.SubC, 29. Resp, 30.Unidad (UND), 32. Variacion (id.Orig), 36.P.Ac (empty in the Master = kept) — and «17.Planned Value» from the pg-004 sheet («Plan a la fecha», column G; not in pg-004 = 0), the base of the Earned Value columns (PV, EV, AC, SV, CV, SPI, CPI)">
                    <Download className="w-3.5 h-3.5" /> Units &amp; attributes ← Master
                  </button>
                )}
                {editable && (
                  <button id="p6-fisico-costo" onClick={fisicoDeCosto} className="px-2 py-1.5 border border-[#D5DEE2] rounded-lg hover:bg-[#F5F8F9] cursor-pointer flex items-center gap-1"
                    title="Physical % Complete ← Cost % Complete: set the Physical % of the started activities of the table (current filters) to Actual Total Cost ÷ At Completion Total Cost (Actual + Remaining) — the % used for the Earned Value. Asks before applying; unsaved changes (F9 / Save)">
                    % Physical ← Cost
                  </button>
                )}
                <button id="p6-gantt-fecha-datos" onClick={ganttDesdeFechaDatos} className="px-2 py-1.5 border border-[#D5DEE2] rounded-lg hover:bg-[#F5F8F9] cursor-pointer flex items-center gap-1"
                  title="Gantt from the Data Date: the Data Date at the left edge and the months compressed so the end of the last bar (filtered activities) fits on screen (scroll left to see earlier ones)">
                  <CalendarClock className="w-3.5 h-3.5" /> Data Date →
                </button>
                <div className="ml-auto flex items-center gap-1 text-[#5A6A74]">
                  Timescale
                  {[[0.4, 'Years'], [1, 'Quarters'], [3, 'Months'], [8, 'Weeks']].map(([v, l]) => (
                    <button key={String(v)} onClick={() => setPx(v as number)}
                      title={px === v ? undefined : `${l} · drag the months of the Gantt header to adjust their width`}
                      className={`px-2 py-1 rounded cursor-pointer ${px === v ? 'bg-[#312E81] text-white' : bandaEscala === v ? 'bg-[#EEF0FB] text-[#312E81] ring-1 ring-[#C9CDEB]' : 'hover:bg-[#F5F8F9]'}`}>{l}</button>
                  ))}
                </div>
              </>
            )}
          </div>

          {vista === 'actividades' ? (
            <>
              {/* Tabla + Gantt (virtualizada) */}
              <div ref={scroller} onScroll={e => {
                const el = e.target as HTMLDivElement;
                setScrollTop(el.scrollTop);
                // Desplazamiento horizontal sincronizado con el panel Activity Usage
                if (usoRef.current && Math.abs(usoRef.current.scrollLeft - el.scrollLeft) > 1) usoRef.current.scrollLeft = el.scrollLeft;
              }} className="flex-1 overflow-auto bg-white relative">
                <div style={{ width: ANCHO_IZQ + anchoGantt, height: filas.length * FILA + ENC, position: 'relative' }}>
                  {/* Encabezado */}
                  <div className="sticky top-0 z-20 flex bg-[#F5F8F9] border-b border-[#D5DEE2] text-[10px] font-semibold text-[#5A6A74]" style={{ height: ENC }}>
                    <div className="sticky left-0 z-30 bg-[#F5F8F9] flex flex-col border-r border-[#D5DEE2]" style={{ width: ANCHO_IZQ }}>
                      {/* Barra «Layout:» encima de Activity ID, a lo ancho de la tabla (como en P6) */}
                      <div id="p6-franja-layout" className="flex items-center px-0.5 border-b border-[#D5DEE2] bg-[#ECEFF1] font-normal text-[10.5px] text-[#14212A] shrink-0" style={{ height: 18 }}>
                            <MenuVistas comoBarra inicio={inicioVistas} mostrar={mostrar} esAdmin={editable} nombreVista={nv}
                              actual={(): AjustesVista => ({ agrupacion, niveles, nivelesV2: true, ambito, opcGrupo, paletas, columnas: columnasSel, anchos: anchosCol, orden, filtroEstado, filtrosUdf, filtros: selFiltros, px, verUso, verRelaciones, verLB, uso: usoCfg, fases: fasesG, ubicaciones: ubicG, tipos: tiposG })}
                              onAplicar={a => {
                                if (a.agrupacion === 'wbs' || a.agrupacion === 'ejecucion') {
                                  setAgrupacion(a.agrupacion);
                                  setAbiertos(new Set([RAIZ_CONSTRUCTIVA, ...arbolWbs.raices.map(x => x.id)]));
                                }
                                if (Array.isArray(a.niveles) && a.niveles.length) setNiveles(a.nivelesV2 ? a.niveles as CampoAgrupacion[] : nivelesConUbicacion(a.niveles));
                                if (a.opcGrupo && typeof a.opcGrupo === 'object') setOpcGrupo({ ...OPC_GRUPO_DEF, ...(a.opcGrupo as Partial<OpcionesGrupo>) });
                                if (a.paletas && typeof a.paletas === 'object') setPaletas({ ...PALETAS_DEF, ...(a.paletas as Partial<Paletas>) });
                                if (Array.isArray(a.columnas) && a.columnas.length) setColumnasSel(a.columnas);
                                if (a.anchos && typeof a.anchos === 'object') setAnchosCol(a.anchos);
                                if (a.orden !== undefined) setOrden(a.orden);
                                if (typeof a.filtroEstado === 'string' && (a.filtroEstado in NOMBRE_FILTRO || estadosDeFiltro(a.filtroEstado))) setFiltroEstado(a.filtroEstado);
                                if (Array.isArray(a.filtrosUdf)) setFiltrosUdf(a.filtrosUdf as FiltroUdf[]);
                                // Filtros de la ventana Filters (los layouts antiguos no los traen: sin filtros)
                                setSelFiltros(a.filtros && Array.isArray(a.filtros.sel) ? { sel: a.filtros.sel.filter(x => typeof x === 'string'), modo: a.filtros.modo === 'alguna' ? 'alguna' : 'todas' } : { sel: [], modo: 'todas' });
                                if (typeof a.px === 'number' && a.px > 0) setPx(a.px);
                                if (typeof a.verUso === 'boolean') setVerUso(a.verUso);
                                if (typeof a.verRelaciones === 'boolean') setVerRelaciones(a.verRelaciones);
                                if (typeof a.verLB === 'boolean') setVerLB(a.verLB);
                                if (a.uso && typeof a.uso === 'object') setUsoCfg({ ...CFG_USO_DEF, ...(a.uso as Partial<CfgUso>) });
                                // Fase y ubicación (los layouts antiguos traían la fase dentro del panel Usage)
                                const fasesL = Array.isArray(a.fases) ? a.fases : Array.isArray(a.uso?.fases) ? a.uso!.fases : [];
                                setFasesG(fasesL.filter((x): x is FaseUso => FASES_GLOBALES.some(([k]) => k === x)));
                                setUbicG(Array.isArray(a.ubicaciones) ? a.ubicaciones.filter((x): x is UbicFiltro => UBICACIONES_FILTRO.some(([k]) => k === x)) : []);
                                setTiposG(Array.isArray(a.tipos) ? a.tipos.filter((x): x is string => typeof x === 'string') : []);
                              }} />
                      </div>
                      <div className="flex items-end pb-1 flex-1 min-h-0">
                      {cols.map(c => (
                        <div key={c.id} className="relative shrink-0 self-stretch flex items-end" style={{ width: c.ancho }}>
                          {(c.id === 'ini' || c.id === 'fin') ? (
                            <button onClick={() => alternarOrden(c.id as 'ini' | 'fin')} title="Sort the activities of each group (ascending → descending → original)"
                              className={`w-full text-right px-1 pr-2 cursor-pointer hover:text-[#312E81] truncate ${orden?.col === c.id ? 'text-[#312E81]' : ''}`}>
                              {c.titulo}{orden?.col === c.id ? (orden.dir === 1 ? ' ▲' : ' ▼') : ' ↕'}
                            </button>
                          ) : (
                            <div className={`w-full px-1 pr-2 leading-tight overflow-hidden ${c.der ? 'text-right' : ''} ${c.id === 'id' ? 'pl-2' : ''}`} title={c.titulo}>{c.titulo}</div>
                          )}
                          {/* Borde para ajustar el ancho (arrastrar; doble clic = ancho original) */}
                          <div data-ajuste-col={c.id} onMouseDown={e => empezarAjuste(e, c.id, c.ancho)}
                            onDoubleClick={() => setAnchosCol(a => { const n = { ...a }; delete n[c.id]; return n; })}
                            title={`Drag to resize · double-click: original width (${anchoOriginal(c.id) ?? c.ancho} px)`}
                            className="absolute top-0 -right-[3px] w-[7px] h-full cursor-col-resize z-10 group">
                            <div className="mx-auto w-px h-full bg-[#D5DEE2] group-hover:bg-[#312E81] group-hover:w-[2px]" />
                          </div>
                        </div>
                      ))}
                      </div>
                    </div>
                    <div id="p6-escala-meses" className="relative cursor-ew-resize select-none" style={{ width: anchoGantt }} onMouseDown={empezarEscala}
                      title={`Drag left / right to narrow / widen the months (${Math.round(px * 30.4)} px per month)`}>
                      {meses.map(mo => (mo.mes === 0 || mo === meses[0]) && (
                        <div key={`a${mo.t}`} className="absolute top-0.5 text-[10px] font-bold text-[#14212A]" style={{ left: xDe(mo.t) + 2 }}>{mo.anio}</div>
                      ))}
                      {meses.map(mo => (
                        <div key={mo.t} className="absolute bottom-0 h-3.5 border-l border-[#D5DEE2] text-[9px] pl-0.5 text-[#5A6A74]" style={{ left: xDe(mo.t) }}>
                          {px * 30.4 >= 20 || (px * 91 >= 20 && mo.mes % 3 === 0) ? mo.etq : ''}
                        </div>
                      ))}
                    </div>
                  </div>
                  {/* Líneas de relación (solo las de las filas visibles) */}
                  {verRelaciones && lineasRelacion.length > 0 && (
                    <svg className="absolute pointer-events-none" style={{ left: ANCHO_IZQ, top: ENC, width: anchoGantt, height: filas.length * FILA, overflow: 'visible', zIndex: 4 }}>
                      <defs>
                        <marker id="p6-flecha" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#5A6A74" /></marker>
                        <marker id="p6-flecha-r" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L6,3 L0,6 z" fill="#CD0000" /></marker>
                      </defs>
                      {lineasRelacion.map(l => (
                        <path key={l.k} d={l.d} fill="none" stroke={l.critica ? '#CD0000' : '#7A868D'} strokeWidth={l.critica ? 1.1 : 0.9}
                          markerEnd={`url(#${l.critica ? 'p6-flecha-r' : 'p6-flecha'})`} />
                      ))}
                    </svg>
                  )}
                  {/* Línea de fecha de datos */}
                  <div className="absolute z-10 w-0.5 bg-[#CD0000]/70 pointer-events-none" style={{ left: ANCHO_IZQ + xDatos, top: ENC, height: filas.length * FILA }} title="Data Date" />
                  {m.finProyecto != null && (
                    <div id="p6-linea-mfb" className="absolute z-10 pointer-events-none border-l-2 border-dashed border-[#7C3AED]/80" style={{ left: ANCHO_IZQ + xDe(m.finProyecto), top: ENC, height: filas.length * FILA }} title={`Must Finish By ${fCorta(m.finProyecto)}`} />
                  )}
                  {/* Filas */}
                  {filas.slice(desdeFila, hastaFila).map((fl, k) => {
                    const idx = desdeFila + k;
                    const top = ENC + idx * FILA;
                    if (fl.tipo === 'wbs') {
                      const n = fl.nodo;
                      const abierto = filtrando ? !cerradosF.has(n.id) : abiertos.has(n.id);
                      // Colores de la banda según Group & Sort (cada vista con su paleta)
                      const paleta = enEjecucion ? paletas.constr : paletas.wbs;
                      const [fondo, texto] = paleta[fl.nivel] ?? bandaWbs(fl.nivel);
                      const claro = !esOscuro(fondo);
                      return (
                        <div key={`w${n.id}`} className="absolute flex text-[11px] font-bold cursor-pointer bg-white border-b border-[#E6EAEC]" style={{ top, height: FILA, width: ANCHO_IZQ + anchoGantt, outline: wbsSel === n.id && !enEjecucion ? '2px solid #CD0000' : undefined, outlineOffset: -2 }} onClick={() => { alternar(n.id); setWbsSel(n.id); }}>
                          <div className="sticky left-0 z-[5] flex items-center border-r border-[#9AA6AD]" style={{ width: ANCHO_IZQ, background: fondo, color: texto }}>
                            {(() => {
                              // La etiqueta ocupa las columnas iniciales sin total; el resto muestra el total de la banda
                              const conTotal = conTotalBanda;
                              let k = 0;
                              while (k < cols.length - 1 && !conTotal(cols[k].id)) k++;
                              if (k === 0) k = Math.min(2, cols.length);
                              const anchoEtq = cols.slice(0, k).reduce((a, c) => a + c.ancho, 0);
                              const total = (id: string) => totalBanda(id, n, claro);
                              return (
                                <>
                                  <div className="flex items-center gap-1 min-w-0 shrink-0 pr-1" style={{ paddingLeft: sangriaBanda(fl.nivel), width: anchoEtq }}>
                                    {abierto ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
                                    <span className="truncate" title={`${n.codCompleto} · ${n.nombre}`}>{opcGrupo.codigo && n.codCompleto && <><span className={claro ? 'opacity-70' : 'opacity-80'}>{n.codCompleto}</span>&nbsp; </>}{(opcGrupo.nombre || !n.codCompleto) && n.nombre}</span>
                                    <span className={`text-[9.5px] font-normal shrink-0 ${claro ? 'opacity-70' : 'opacity-80'}`}>({filtroEstado === 'soloMaster' ? `${n.nSolo ?? 0} M₃ only` : nBanda(n)})</span>
                                    {opcGrupo.totales && critBanda(n) > 0 && filtroEstado !== 'soloMaster' && (
                                      <span className={`ml-auto shrink-0 text-[10px] font-semibold ${claro ? 'text-[#B30000]' : 'text-[#FFD2D2]'}`}>{critBanda(n)} critical</span>
                                    )}
                                  </div>
                                  {cols.slice(k).map(c => (
                                    <div key={c.id} className={`px-1 shrink-0 truncate ${c.der ? 'text-right' : ''}`} style={{ width: c.ancho }}
                                      title={c.id === 'varFin' && n.id === RAIZ_CONSTRUCTIVA ? 'The most negative finish variance of its groups' : c.id === 'tf' ? 'Total Float of the group: the lowest of its activities not completed' : undefined}>{total(c.id)}</div>
                                  ))}
                                </>
                              );
                            })()}
                          </div>
                          {(() => {
                            const rs = resumenWbs.get(n.id);
                            if (!rs || rs.ini == null || rs.fin == null) return null;
                            const x0 = ANCHO_IZQ + xDe(rs.ini), x1 = ANCHO_IZQ + xDe(rs.fin);
                            const tri = (x: number) => <div className="absolute" style={{ left: x - 4, top: 9, borderLeft: '4px solid transparent', borderRight: '4px solid transparent', borderTop: '6px solid #14212A' }} />;
                            const xFinBarra = Math.max(x1, rs.restFin != null ? ANCHO_IZQ + xDe(rs.restFin) : x1);
                            return (
                              <>
                                {barrasLB && rs.lbIni != null && rs.lbFin != null && (
                                  <div className="absolute h-[3px] bg-[#E3B505]" style={{ left: ANCHO_IZQ + xDe(rs.lbIni), width: Math.max(2, xDe(rs.lbFin) - xDe(rs.lbIni)), top: 17 }}
                                    title={`Baseline: ${fCorta(rs.lbIni)} → ${fCorta(rs.lbFin)}`} />
                                )}
                                {/* Barra resumen del WBS (negra, con puntas); plegada, solo donde hay actividades: deja ver los huecos */}
                                {abierto
                                  ? <div className="absolute h-1 bg-[#14212A]" style={{ left: x0, width: Math.max(2, x1 - x0), top: 7 }} />
                                  : tramosPx(rs.tramos, xDe).map(([a, b]) => <div key={`t${a}`} data-tramo-banda className="absolute h-1 bg-[#14212A]" style={{ left: ANCHO_IZQ + a, width: Math.max(2, b - a), top: 7 }} />)}
                                {tri(x0)}{tri(x1)}
                                {/* Contraído: trabajo real (azul) y restante (rojo si es crítico o del longest path), por tramos */}
                                {!abierto && tramosPx(rs.tReal, xDe).map(([a, b]) => (
                                  <div key={`r${a}`} className="absolute h-2.5 bg-[#1F4FE0]" style={{ left: ANCHO_IZQ + a, width: Math.max(2, b - a), top: 6 }} />
                                ))}
                                {!abierto && tramosPx(rs.tRest, xDe).map(([a, b, roja]) => (
                                  <div key={`s${a}`} className={`absolute h-2.5 ${roja ? 'bg-[#E8211B]' : 'bg-[#2B7F52]'}`} style={{ left: ANCHO_IZQ + a, width: Math.max(2, b - a), top: 6 }} />
                                ))}
                                {!abierto && (
                                  <div className="absolute whitespace-nowrap text-[10.5px] font-normal text-[#14212A] pointer-events-none" style={{ left: xFinBarra + 8, top: 3 }}>
                                    {fNum(rs.fin)}, {n.codCompleto ? <>{n.codCompleto}&nbsp;&nbsp;</> : null}{n.nombre}
                                  </div>
                                )}
                              </>
                            );
                          })()}
                        </div>
                      );
                    }
                    if (fl.tipo === 'master') {
                      // Rubro del Master que aún no existe en Primavera: solo informativo
                      const a = fl.a;
                      const ini = minutosDeFecha(a.start ?? a.blStart), fin = minutosDeFecha(a.finish ?? a.blFinish);
                      return (
                        <div key={`m${a.activityId}`} className="absolute flex text-[11px] border-b border-[#F0F2F4] bg-[#FAFAF7] text-[#7A868D] italic"
                          style={{ top, height: FILA, width: ANCHO_IZQ + anchoGantt }} title="Item created in the Master that does not exist in the Trakciona T₃ XER yet">
                          <div className="sticky left-0 z-[5] flex items-center border-r border-[#D5DEE2] bg-[#FAFAF7]" style={{ width: ANCHO_IZQ }}>
                            {cols.map(c => {
                              const base = `px-1 truncate shrink-0 ${c.der ? 'text-right' : ''}`;
                              if (c.id === 'id') return <div key={c.id} className="px-2 font-mono text-[10px] truncate not-italic shrink-0" style={{ width: c.ancho, paddingLeft: sangriaId(fl.nivel) }} title={String(a.activityId ?? '')}>{a.activityId}</div>;
                              if (c.id === 'nombre') return (
                                <div key={c.id} className={`${base} flex items-center gap-1`} style={{ width: c.ancho }} title={a.descripcion}>
                                  <span className="truncate">{a.descripcion}</span>
                                  <span className="shrink-0 px-1 rounded bg-[#FFF3C4] text-[#7A5B00] text-[9.5px] font-semibold not-italic">M₃ only · not in T₃</span>
                                </div>
                              );
                              const txt = c.id === 'ini' || c.id === 'es' ? fCorta(ini) : c.id === 'fin' || c.id === 'ef' ? fCorta(fin) : '';
                              return <div key={c.id} className={base} style={{ width: c.ancho }}>{txt}</div>;
                            })}
                          </div>
                          {ini != null && fin != null && (
                            <div className="absolute h-2.5 rounded-sm border border-dashed border-[#9AA6AD] bg-[#E6EAEC]/60" style={{ left: ANCHO_IZQ + xDe(ini), width: Math.max(4, xDe(fin) - xDe(ini)), top: 6 }} />
                          )}
                        </div>
                      );
                    }
                    const v = fl.vt;
                    const critica = enRojo(v);
                    const esHito = v.tipo === 'TT_Mile' || v.tipo === 'TT_FinMile';
                    const ordenSel = seleccionadas.length > 1 ? seleccionadas.indexOf(v.i) : -1;
                    const seleccionada = sel === v.i || ordenSel >= 0;
                    const lbDatos = lbPorAct?.[v.i] ?? null;
                    const lb = verLB ? lbDatos : null;
                    const yB = verLB ? 3 : 6; // con línea base, la barra actual sube para dejarle sitio
                    const varFin = variacionFin(lbDatos?.[1], v.fin);
                    const tituloLB = lb ? ` · Baseline ${fCorta(lb[0])} → ${fCorta(lb[1])}${varFin != null ? ` (finish variance ${varFin > 0 ? '+' : ''}${dias(varFin, v.hd)} d)` : ''}` : '';
                    return (
                      <div key={`a${v.i}`} data-sel-orden={ordenSel >= 0 ? ordenSel + 1 : undefined} onMouseDown={e => { if (e.shiftKey) e.preventDefault(); }} onClick={e => {
                        // Celda copiable / pegable: clic la elige, Mayús + clic extiende el rango en la misma columna
                        const celdaEl = (e.target as HTMLElement).closest('[data-celda]') as HTMLElement | null;
                        if (celdaEl && !(e.ctrlKey || e.metaKey)) {
                          const col = celdaEl.dataset.celda!;
                          if (e.shiftKey && selCeldas?.col === col) { setSelCeldas({ ...selCeldas, fin: v.i }); return; }
                          setSelCeldas({ col, ancla: v.i, fin: v.i });
                        } else if (!e.shiftKey) setSelCeldas(null);
                        if (e.ctrlKey || e.metaKey) {
                          // Ctrl/⌘ + clic: añade (o quita) la actividad; como mucho dos, en el orden en que se eligen
                          const yaEsta = seleccionadas.includes(v.i);
                          const nuevas = yaEsta ? seleccionadas.filter(x => x !== v.i) : [...seleccionadas, v.i].slice(-2);
                          setSelPar(nuevas);
                          setSel(yaEsta ? (nuevas[nuevas.length - 1] ?? null) : v.i);
                          return;
                        }
                        setSelPar([v.i]); setSel(v.i); verFecha(v.resto ?? v.ini);
                      }}
                        className={`absolute flex text-[11px] cursor-pointer border-b border-[#F0F2F4] ${seleccionada ? 'bg-[#FFF7D6]' : 'bg-white hover:bg-[#F7F9FA]'}`}
                        style={{ top, height: FILA, width: ANCHO_IZQ + anchoGantt, outline: ordenSel >= 0 ? `1px solid ${ordenSel === 0 ? '#312E81' : '#2B7F52'}` : undefined, outlineOffset: -1 }}
                        title={ordenSel === 0 ? 'Predecessor (1st selected) — Ctrl/⌘ + click another activity, then «Predecessor»' : ordenSel === 1 ? 'Successor (2nd selected)' : undefined}>
                        <div className={`sticky left-0 z-[5] flex items-center border-r border-[#D5DEE2] ${seleccionada ? 'bg-[#FFF7D6]' : 'bg-white'}`} style={{ width: ANCHO_IZQ }}>
                          {cols.map(c => celdaAct(c, v, fl.nivel, critica, lbDatos, varFin))}
                          {ordenSel >= 0 && <span className={`absolute left-0 top-0 bottom-0 w-[3px] ${ordenSel === 0 ? 'bg-[#312E81]' : 'bg-[#2B7F52]'}`} title={ordenSel === 0 ? 'Predecessor (1st selected)' : 'Successor (2nd selected)'} />}
                        </div>
                        {/* Barras */}
                        {lb && lb[0] != null && lb[1] != null && (esHito ? (
                          <div className="absolute w-2 h-2 rotate-45 bg-[#E3B505] border border-[#9C7C00]" style={{ left: ANCHO_IZQ + xDe(esHitoFinTipo(v.tipo) ? lb[1] : lb[0]) - 4, top: 13 }} title={`Baseline ${fCorta(lb[1])}`} />
                        ) : (
                          <div className="absolute h-[5px] bg-[#E3B505] rounded-sm" style={{ left: ANCHO_IZQ + xDe(lb[0]), width: Math.max(2, xDe(lb[1]) - xDe(lb[0])), top: 15 }}
                            title={`Baseline ${fCorta(lb[0])} → ${fCorta(lb[1])}`} />
                        ))}
                        {esHito ? (
                          v.ini != null && <div className="absolute w-2.5 h-2.5 rotate-45" style={{ left: ANCHO_IZQ + xDe(v.ini) - 5, top: yB, background: v.estado === 'TK_Complete' ? '#2C67A6' : critica ? '#CD0000' : '#14212A' }} title={`${v.cod} · ${fCorta(v.ini)}${tituloLB}`} />
                        ) : (
                          <>
                            {v.iniA && v.ini != null && (
                              <div className="absolute h-2.5 bg-[#2C67A6] rounded-sm" title={`Actual${tituloLB}`}
                                style={{ left: ANCHO_IZQ + xDe(v.ini), width: Math.max(2, xDe(v.estado === 'TK_Complete' ? v.fin ?? v.ini : m.fechaDatos) - xDe(v.ini)), top: yB }} />
                            )}
                            {v.estado !== 'TK_Complete' && (v.resto ?? v.ini) != null && v.fin != null && (
                              <div className={`absolute h-2.5 rounded-sm ${critica ? 'bg-[#CD0000]' : 'bg-[#2B7F52]'}`} title={`Remaining${tituloLB}`}
                                style={{ left: ANCHO_IZQ + xDe((v.resto ?? v.ini)!), width: Math.max(2, xDe(v.fin) - xDe((v.resto ?? v.ini)!)), top: yB }} />
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
              {verUso && m && (
                <PanelUso m={m} filas={filas} ancho={ANCHO_IZQ} anchoGantt={anchoGantt} xDe={xDe} xDatos={xDatos}
                  desde={rango.desde} hasta={rango.hasta} px={px} version={version} pasa={pasa} filtrando={filtrando}
                  colorBanda={nivel => (enEjecucion ? paletas.constr : paletas.wbs)[nivel] ?? bandaWbs(nivel)}
                  usoRef={usoRef} onCerrar={() => setVerUso(false)}
                  campoAct={campoActividad}
                  masterDe={i => idxMaster.get(celda(m.task, m.task.filas[i], 'task_code'))}
                  cfg={usoCfg} setCfg={setUsoCfg}
                  lineaBase={lbPorAct} nombreLB={fuenteEf === 'udf' ? 'T₃ baseline (blStartP6 / blFinishP6)' : fuenteEf === 'guardada' ? `saved baseline${lbGuardada ? ` «${lbGuardada.nombre}»` : ''}` : 'XER planned dates'}
                  onScrollX={x => { const el = scroller.current; if (el && Math.abs(el.scrollLeft - x) > 1) el.scrollLeft = x; }} />
              )}
              {/* Fecha de datos: solo el dato, discreto, al pie (se cambia al programar con Schedule (F9)) */}
              {m && (
                <div id="p6-fecha-datos" className="h-[15px] shrink-0 flex items-center gap-1.5 px-2 bg-[#F0F0F0] border-t border-[#D5DEE2] text-[10px] leading-none text-[#5A6A74] select-none"
                  title={editable ? 'Data Date · change it when scheduling: Schedule (F9)' : 'Data Date'}>
                  <span className="inline-block w-0.5 h-2.5 bg-[#CD0000]/70" />
                  Data Date <b className="font-semibold text-[#14212A]">{fCorta(m.fechaDatos)} {aTexto(m.fechaDatos).slice(11, 16)}</b>
                  {m.finProyecto != null && (() => {
                    const pj = m.xer.tablas.get('PROJECT')!;
                    const fin = aMinutos(celda(pj, pj.filas[0], 'scd_end_date'));
                    const d = fin != null ? Math.floor(m.finProyecto / 1440) - Math.floor(fin / 1440) : null;
                    return (
                      <span id="p6-pie-mfb" className="flex items-center gap-1.5 ml-2" title="Must Finish By (contractual finish): Total Float is measured against it. Change it in Schedule (F9).">
                        <span className="inline-block h-2.5 border-l-2 border-dashed border-[#7C3AED]" />
                        Must Finish By <b className="font-semibold text-[#14212A]">{fCorta(m.finProyecto)}</b>
                        {fin != null && <>· Finish <b className="font-semibold text-[#14212A]">{fCorta(fin)}</b> <b className={d! < 0 ? 'text-[#B30000]' : 'text-[#2B7F52]'}>({d! < 0 ? `${-d!} d late` : `${d} d ahead`})</b></>}
                      </span>
                    );
                  })()}
                </div>
              )}
              {sel != null && sel < vts.length && (
                <PanelActividad m={m} i={sel} editable={editable} cambios={cambios} version={version} onCambio={marcarCambio} onCerrar={() => setSel(null)} onProgramar={() => setTimeout(programar, 0)}
                  onIr={irAActividad}
                  onNavegar={dir => {
                    // ▲▼ como en P6: pasa a la actividad anterior/siguiente de la tabla y la deja a la vista
                    const k0 = filaDeActividad.get(sel);
                    if (k0 === undefined) return;
                    for (let k = k0 + dir; k >= 0 && k < filas.length; k += dir) {
                      const fl = filas[k];
                      if (fl.tipo !== 'act') continue;
                      setSel(fl.vt.i);
                      const sc = scroller.current;
                      if (sc) {
                        const y = ENC + k * FILA;
                        if (y < sc.scrollTop + ENC) sc.scrollTop = y - ENC;
                        else if (y + FILA > sc.scrollTop + sc.clientHeight) sc.scrollTop = y + FILA - sc.clientHeight;
                      }
                      break;
                    }
                  }}
                  onEliminar={() => {
                    const t = m.task, f = t.filas[sel];
                    const cod = celda(t, f, 'task_code');
                    const id = celda(t, f, 'task_id');
                    const nRel = m.pred.filas.filter(fr => celda(m.pred, fr, 'task_id') === id || celda(m.pred, fr, 'pred_task_id') === id).length;
                    if (!window.confirm(`Delete activity ${cod} · ${celda(t, f, 'task_name')}?\n\nIts ${nRel} relationships, resource assignments, codes and user defined fields will also be removed.`)) return;
                    const log = [...cambios];
                    eliminarActividad(m, sel, log);
                    setSel(null);
                    marcarCambio(log);
                    mostrar(`Activity ${cod} deleted. Press «Schedule (F9)» to recalculate.`);
                  }} />
              )}
              {creando && (
                <NuevaActividadDialog m={m} nodos={arbolWbs.nodos} wbsInicial={(wbsSel && arbolWbs.nodos.has(wbsSel) ? wbsSel : null) ?? (sel != null ? vts[sel]?.wbs : null) ?? arbolWbs.raices[0]?.id ?? ''}
                  codigoBase={sel != null ? vts[sel]?.cod : ''}
                  onCancelar={() => setCreando(false)}
                  onCrear={(datos) => {
                    const log = [...cambios];
                    const r = crearActividad(m, { ...datos, usuario: username }, log);
                    if (typeof r === 'string') return r;
                    for (const rel of datos.relaciones) {
                      const err = rel.rol === 'pred'
                        ? agregarRelacion(m, rel.codigo, r, rel.tipo, 0, log)
                        : (() => { const otra = m.task.filas.findIndex(fr => celda(m.task, fr, 'task_code').toLowerCase() === rel.codigo.toLowerCase()); return otra < 0 ? `${rel.codigo} does not exist` : agregarRelacion(m, datos.codigo, otra, rel.tipo, 0, log); })();
                      if (err) mostrar(`Activity created, but not the relationship with ${rel.codigo}: ${err}`);
                    }
                    // Abrir el WBS donde quedó
                    abrirRama(datos.wbsId);
                    setCreando(false);
                    marcarCambio(log);
                    setSel(r);
                    mostrar(`Activity ${datos.codigo} added. Press «Schedule (F9)» to calculate its dates.`);
                    return null;
                  }} />
              )}
            </>
          ) : vista === 'wbs' ? (
            <VistaWbs m={m} raices={arbolWbs.raices} nodos={arbolWbs.nodos} editable={editable} cambios={cambios} version={version}
              onCambio={marcarCambio} mostrar={mostrar}
              onVerActividades={id => {
                abrirRama(id);
                setWbsSel(id);
                setAgrupacion('wbs');
                setVista('actividades');
              }} />
          ) : (
            <VistaCashflow m={m} version={version} lineaBase={lbPorAct} nombreLB={fuenteEf === 'udf' ? 'T₃ baseline (blStartP6 / blFinishP6)' : fuenteEf === 'guardada' ? `saved baseline${lbGuardada ? ` «${lbGuardada.nombre}»` : ''}` : 'XER planned dates'}
              campo={campoActividad} incluir={incluirCashflow} hayFiltroGlobal={hayFiltroGlobal} hojasPlanilla={hojasPlanilla} editable={editable} master={actividadesMaster} />
          )}
          </div>
          {/* Barra lateral derecha: añadir actividad, importar y exportar el XER, y nivelar cuadrillas */}
          <div className="w-[46px] shrink-0 bg-[#ECECEC] border-l border-[#C3C3C3] flex flex-col items-center py-2 gap-1">
            {editable && (
              <>
                <button id="p6-add-activity" onClick={() => { setVista('actividades'); setCreando(true); }} title="Add Activity: add an activity to the selected WBS"
                  className="w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border border-transparent text-[#312E81] hover:bg-white hover:border-[#8A8FC9]">
                  <Plus className="w-5 h-5" />
                  <span className="text-[8.5px] leading-none text-[#4A4A4A]">Add</span>
                </button>
                <div className="w-7 h-px bg-[#C3C3C3] my-1" />
              </>
            )}
            {editable && (
              <button onClick={() => fileRef.current?.click()} title="Import XER: open an XER exported from Trakciona T₃"
                className="w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border border-transparent text-[#312E81] hover:bg-white hover:border-[#8A8FC9]">
                <Upload className="w-5 h-5" />
                <span className="text-[8.5px] leading-none text-[#4A4A4A]">Import</span>
              </button>
            )}
            <button onClick={exportar} title="Export XER: download the XER to import it into Trakciona T₃"
              className="w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border border-transparent text-[#312E81] hover:bg-white hover:border-[#8A8FC9]">
              <Download className="w-5 h-5" />
              <span className="text-[8.5px] leading-none text-[#4A4A4A]">Export</span>
            </button>
            <button id="p6-exportar-excel" onClick={() => { setVista('actividades'); void exportarTabla(); }} title="Export Excel: the table as you see it —same rows (expanded / collapsed bands, filters, order) and same columns—, without the Gantt bars"
              className="w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border border-transparent text-[#2B7F52] hover:bg-white hover:border-[#8A8FC9]">
              <FileSpreadsheet className="w-5 h-5" />
              <span className="text-[8.5px] leading-none text-[#4A4A4A]">Excel</span>
            </button>
            <button id="p6-exportar-pdf" onClick={e => { setVista('actividades'); abrirPdf(e); }} title="Export PDF A3: the table as you see it (same rows and columns) and the Gantt chart, paginated"
              className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border ${pdfPanel ? 'bg-white border-[#8A8FC9] shadow-sm' : 'border-transparent hover:bg-white hover:border-[#8A8FC9]'} text-[#B30000]`}>
              <FileText className="w-5 h-5" />
              <span className="text-[8.5px] leading-none text-[#4A4A4A]">PDF</span>
            </button>
            {pdfPanel && (
              <div id="p6-pdf-panel" className="fixed z-50 w-[250px] bg-white border border-[#C9CDEB] rounded-md shadow-xl p-3 text-[11px] text-[#14212A]" style={{ right: 60, top: pdfPanel.top }}>
                <div className="flex items-center mb-2">
                  <b className="text-[12px] text-[#312E81]">Export PDF · A3</b>
                  <button onClick={() => setPdfPanel(null)} className="ml-auto text-[#7A868D] hover:text-[#14212A] cursor-pointer" title="Close"><X className="w-3.5 h-3.5" /></button>
                </div>
                <div className="text-[10px] text-[#5A6A74] mb-2">The table as you see it (rows, bands, filters, columns) and the Gantt chart.</div>
                <div className="text-[9.5px] font-semibold tracking-wide text-[#7A868D] uppercase mb-1">Orientation</div>
                <div className="flex gap-1 mb-2">
                  {([[true, 'Landscape'], [false, 'Portrait']] as const).map(([h, t]) => (
                    <button key={t} id={`p6-pdf-${h ? 'horizontal' : 'vertical'}`} onClick={() => setPdfPanel(p => p && { ...p, horizontal: h })}
                      className={`flex-1 py-1 rounded border cursor-pointer ${pdfPanel.horizontal === h ? 'bg-[#EEF0FB] border-[#312E81] text-[#312E81] font-semibold' : 'border-[#D5DEE2] hover:bg-[#F5F8F9]'}`}>{t}</button>
                  ))}
                </div>
                <div className="text-[9.5px] font-semibold tracking-wide text-[#7A868D] uppercase mb-1">Timescale</div>
                <div className="flex items-center gap-1 mb-2">
                  <input id="p6-pdf-desde" type="month" value={pdfPanel.desde} onChange={e => setPdfPanel(p => p && { ...p, desde: e.target.value })} className="flex-1 min-w-0 border border-[#D5DEE2] rounded px-1 py-0.5 text-[11px]" />
                  <span className="text-[#7A868D]">→</span>
                  <input id="p6-pdf-hasta" type="month" value={pdfPanel.hasta} onChange={e => setPdfPanel(p => p && { ...p, hasta: e.target.value })} className="flex-1 min-w-0 border border-[#D5DEE2] rounded px-1 py-0.5 text-[11px]" />
                </div>
                <label className="flex items-center gap-1.5 mb-1 cursor-pointer">
                  <input id="p6-pdf-lb" type="checkbox" checked={pdfPanel.lb} onChange={e => setPdfPanel(p => p && { ...p, lb: e.target.checked })} />
                  Baseline bars
                </label>
                <label className="flex items-center gap-1.5 mb-1 cursor-pointer">
                  <input id="p6-pdf-rel" type="checkbox" checked={pdfPanel.rel} onChange={e => setPdfPanel(p => p && { ...p, rel: e.target.checked })} />
                  Relationship lines
                </label>
                <label className="flex items-center gap-1.5 mb-3 cursor-pointer" title="Band colors of the Primavera P6 print (blue / green / yellow by level); unchecked: the Group & Sort colors of the screen">
                  <input id="p6-pdf-colores" type="checkbox" checked={pdfPanel.p6} onChange={e => setPdfPanel(p => p && { ...p, p6: e.target.checked })} />
                  P6 print band colors
                </label>
                <button id="p6-pdf-exportar" onClick={() => void exportarPdf()} disabled={!!ocupado}
                  className="w-full py-1.5 rounded bg-[#312E81] text-white font-semibold hover:bg-[#1E1B4B] cursor-pointer disabled:opacity-50">Export PDF</button>
              </div>
            )}
            <div className="w-7 h-px bg-[#C3C3C3] my-1" />
            <button onClick={() => { setVista('actividades'); setVerNivel(true); }} title="Level Crews: rebuild the crew logic of a set of activities (subcontractor / SCAP / phase) to level the monthly workload"
              className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border ${verNivel ? 'bg-white border-[#8A8FC9] text-[#312E81] shadow-sm' : 'border-transparent text-[#4A4A4A] hover:bg-white/70'}`}>
              <svg width="22" height="16" viewBox="0 0 22 16"><rect x="1" y="9" width="4" height="6" fill="#B8C0C6" /><rect x="6" y="3" width="4" height="12" fill="#B8C0C6" /><rect x="11" y="7" width="4" height="8" fill="#B8C0C6" /><rect x="16" y="1" width="4" height="14" fill="#B8C0C6" /><path d="M1 6.5 H21" stroke="#312E81" strokeWidth="1.6" strokeDasharray="2 1.2" /></svg>
              <span className="text-[8.5px] leading-none">Level</span>
            </button>
            <button id="p6-duracion-restante" onClick={() => { setVista('actividades'); setVerRestante(true); }} title="Remaining Duration by productivity: for the In Progress activities you select (subcontractor / SCAP / phase / location), productivity = Budgeted Units ÷ Original Duration and Remaining Duration = Remaining Units ÷ productivity"
              className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border ${verRestante ? 'bg-white border-[#8A8FC9] text-[#312E81] shadow-sm' : 'border-transparent text-[#312E81] hover:bg-white hover:border-[#8A8FC9]'}`}>
              <Timer className="w-5 h-5" />
              <span className="text-[8.5px] leading-none text-[#4A4A4A]">Rem. Dur.</span>
            </button>
            <button id="p6-corte" onClick={() => { setVista('actividades'); setVerCorte(true); }} title="Progress Cut: start and finish activities from the Master weekly execution (NotStarted / DEF_100) and move the Data Date"
              className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border ${verCorte ? 'bg-white border-[#8A8FC9] text-[#312E81] shadow-sm' : 'border-transparent text-[#312E81] hover:bg-white hover:border-[#8A8FC9]'}`}>
              <Scissors className="w-5 h-5" />
              <span className="text-[8.5px] leading-none text-[#4A4A4A]">Cut</span>
            </button>
            <button id="p6-llegadas" onClick={() => { setVista('actividades'); setVerLlegadas(true); }} title="Arrivals: weekly equipment import matrix (arrival on site) against the freight activities (.E); proposes the procurement / freight durations"
              className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border ${verLlegadas ? 'bg-white border-[#8A8FC9] text-[#312E81] shadow-sm' : 'border-transparent text-[#312E81] hover:bg-white hover:border-[#8A8FC9]'}`}>
              <Ship className="w-5 h-5" />
              <span className="text-[8.5px] leading-none text-[#4A4A4A]">Arrivals</span>
            </button>
            <button id="p6-solo-master" onClick={() => { setVista('actividades'); setVerSoloMaster(true); }} title="M₃ Only: create in T₃ the M₃ items that are not in the XER yet (in their WBS, with the Venta Ex as Actual Cost)"
              className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border ${verSoloMaster ? 'bg-white border-[#8A8FC9] text-[#312E81] shadow-sm' : 'border-transparent text-[#312E81] hover:bg-white hover:border-[#8A8FC9]'}`}>
              <FilePlus2 className="w-5 h-5" />
              <span className="text-[8.5px] leading-none text-[#4A4A4A] text-center">M₃ Only</span>
            </button>
            <button id="p6-chequeos" onClick={() => { setVista('actividades'); setVerChequeo(true); }} title="Checks: incoherences of the equipment families .D / .E / .F (remaining too short for its %, installation shorter than its HH, out of sequence, remaining work waiting, D → E → F order)"
              className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border ${verChequeo ? 'bg-white border-[#8A8FC9] text-[#312E81] shadow-sm' : 'border-transparent text-[#312E81] hover:bg-white hover:border-[#8A8FC9]'}`}>
              <ShieldAlert className="w-5 h-5" />
              <span className="text-[8.5px] leading-none text-[#4A4A4A]">Checks</span>
            </button>
            <button id="p6-calendarios" onClick={() => setVerCalendarios(true)} title="Calendars: the project calendars (work week, holidays and how many activities use each)"
              className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border ${verCalendarios ? 'bg-white border-[#8A8FC9] text-[#312E81] shadow-sm' : 'border-transparent text-[#312E81] hover:bg-white hover:border-[#8A8FC9]'}`}>
              <CalendarDays className="w-5 h-5" />
              <span className="text-[8.5px] leading-none text-[#4A4A4A]">Calendar</span>
            </button>
            <button id="p6-float-paths-btn" onClick={() => setVerFloatPaths(true)} title="Float Paths: the multiple float paths of the last Schedule (F9), each one in its chain order with its Gantt"
              className={`w-[38px] py-1 rounded flex flex-col items-center gap-0.5 cursor-pointer border ${verFloatPaths ? 'bg-white border-[#8A8FC9] text-[#312E81] shadow-sm' : 'border-transparent text-[#312E81] hover:bg-white hover:border-[#8A8FC9]'}`}>
              <Route className="w-5 h-5" />
              <span className="text-[8.5px] leading-none text-[#4A4A4A] text-center">Float Paths</span>
            </button>
          </div>
        </div>
        </>
      )}
    </div>
  );
};

/** Calcula nivel, código completo, orden y totales (fechas, nº de actividades, críticas) de un nodo y sus hijos. */
function resumirNodo(n: Nodo, nivel: number, padre: Nodo | undefined, esWbs: boolean, ordenHijos?: (a: Nodo, b: Nodo) => number) {
  const natural = (a: string, b: string) => a.localeCompare(b, 'es', { numeric: true });
  n.nivel = nivel;
  if (esWbs) n.codCompleto = padre ? `${padre.codCompleto}.${n.cod}` : n.cod;
  n.hijos.sort(ordenHijos ?? ((a, b) => a.seq - b.seq || natural(a.cod, b.cod)));
  n.tareas.sort((a, b) => (a.ini ?? 0) - (b.ini ?? 0) || natural(a.cod, b.cod));
  n.soloMaster?.sort((a, b) => natural(String(a.activityId), String(b.activityId)));
  let ini: number | null = null, fin: number | null = null, cnt = 0, crit = 0;
  const sumar = (i2: number | null, f2: number | null, c: number, k: number) => {
    if (i2 != null && (ini == null || i2 < ini)) ini = i2;
    if (f2 != null && (fin == null || f2 > fin)) fin = f2;
    cnt += c; crit += k;
  };
  let solo = n.soloMaster?.length ?? 0;
  for (const h of n.hijos) { resumirNodo(h, nivel + 1, n, esWbs, ordenHijos); sumar(h.ini, h.fin, h.n, h.criticas); solo += h.nSolo ?? 0; }
  n.nSolo = solo;
  for (const v of n.tareas) sumar(v.ini, v.fin, 1, v.tf != null && v.tf <= 0 ? 1 : 0);
  n.ini = ini; n.fin = fin; n.n = cnt; n.criticas = crit;
}

/** Ventana WBS (como la de P6): crear, renombrar, mover y eliminar nodos del WBS. */
const VistaWbs: React.FC<{
  m: ModeloP6; raices: Nodo[]; nodos: Map<string, Nodo>; editable: boolean; cambios: Cambio[]; version: number;
  onCambio: (log: Cambio[]) => void; mostrar: (t: string) => void; onVerActividades: (id: string) => void;
}> = ({ m, raices, nodos, editable, cambios, version, onCambio, mostrar, onVerActividades }) => {
  const [abiertosW, setAbiertosW] = React.useState<Set<string>>(() => new Set(raices.map(r => r.id)));
  const [selW, setSelW] = React.useState<string | null>(null);
  const [nuevo, setNuevo] = React.useState<{ modo: 'hijo' | 'hermano'; corto: string; nombre: string } | null>(null);
  const nodoSel = selW ? nodos.get(selW) : undefined;
  const esRaiz = !!nodoSel && raices.some(r => r.id === nodoSel.id);
  const alternarW = (id: string) => setAbiertosW(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  // El seleccionado siempre visible: tras crearlo o moverlo se abren sus padres.
  React.useEffect(() => {
    if (!selW) return;
    setAbiertosW(prev => {
      let w: string | undefined = nodos.get(selW)?.padre;
      const n = new Set(prev); let cambia = false;
      while (w && nodos.has(w)) { if (!n.has(w)) { n.add(w); cambia = true; } w = nodos.get(w)!.padre; }
      return cambia ? n : prev;
    });
  }, [selW, nodos]);

  // Filas visibles con lo necesario para dibujar las guías punteadas del árbol.
  const filasW: { n: Nodo; guias: boolean[]; ultimo: boolean }[] = [];
  const recorrer = (n: Nodo, guias: boolean[], ultimo: boolean) => {
    filasW.push({ n, guias, ultimo });
    if (!abiertosW.has(n.id)) return;
    const sig = n.nivel === 0 ? [] : [...guias, !ultimo];
    n.hijos.forEach((h, k) => recorrer(h, sig, k === n.hijos.length - 1));
  };
  raices.forEach((r, k) => recorrer(r, [], k === raices.length - 1));

  // Inicio real («A») si alguna actividad empezó; fin real solo si todas terminaron.
  const reales = React.useMemo(() => {
    const out = new Map<string, { iniA: boolean; finA: boolean }>();
    const ver = (n: Nodo): { iniA: boolean; finA: boolean; total: number } => {
      let iniA = n.tareas.some(t => t.iniA), finA = n.tareas.every(t => t.finA), total = n.tareas.length;
      for (const h of n.hijos) { const x = ver(h); iniA ||= x.iniA; if (x.total) finA &&= x.finA; total += x.total; }
      const res = { iniA, finA: finA && total > 0 };
      out.set(n.id, res);
      return { ...res, total };
    };
    raices.forEach(ver);
    return out;
  }, [raices]);

  const accion = (fn: (log: Cambio[]) => string | null, ok?: string) => {
    const log = [...cambios];
    const err = fn(log);
    if (err) { mostrar(err); return false; }
    onCambio(log);
    if (ok) mostrar(ok);
    return true;
  };
  const sugerirCodigo = (padreId: string) => {
    const hs = nodos.get(padreId)?.hijos || [];
    const nums = hs.map(h => Number(h.cod)).filter(x => Number.isFinite(x));
    let c = String(nums.length ? Math.max(...nums) + 1 : hs.length + 1);
    while (hs.some(h => h.cod.toLowerCase() === c.toLowerCase())) c = `${c}A`;
    return c;
  };
  const padreNuevo = () => (nuevo?.modo === 'hijo' || esRaiz ? nodoSel?.id : nodoSel?.padre) || '';
  const btn = 'px-2 py-1.5 border border-[#D5DEE2] rounded-lg hover:bg-[#F5F8F9] cursor-pointer flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      <div className="px-4 py-2 border-b border-[#D5DEE2] flex items-center gap-1.5 flex-wrap text-xs">
        {editable ? (
          <>
            <button className={btn} disabled={!nodoSel} onClick={() => nodoSel && setNuevo({ modo: 'hijo', corto: sugerirCodigo(nodoSel.id), nombre: '' })} title="Add a WBS under the selected one"><Plus className="w-3.5 h-3.5" /> Add Child</button>
            <button className={btn} disabled={!nodoSel || esRaiz} onClick={() => nodoSel && setNuevo({ modo: 'hermano', corto: sugerirCodigo(nodoSel.padre), nombre: '' })} title="Add a WBS at the same level, below the selected one"><Plus className="w-3.5 h-3.5" /> Add Sibling</button>
            <span className="w-px h-5 bg-[#D5DEE2] mx-1" />
            {([['arriba', ArrowUp, 'Move Up'], ['abajo', ArrowDown, 'Move Down'], ['izquierda', ArrowLeft, 'Move Left (outdent)'], ['derecha', ArrowRight, 'Move Right (indent under the previous WBS)']] as const).map(([a, Ic, tt]) => (
              <button key={a} className={btn} disabled={!nodoSel || esRaiz} title={tt}
                onClick={() => nodoSel && accion(log => moverWbs(m, nodoSel.id, a, log))}>
                <Ic className="w-3.5 h-3.5" />
              </button>
            ))}
            <span className="w-px h-5 bg-[#D5DEE2] mx-1" />
            <button className={`${btn} text-red-700`} disabled={!nodoSel || esRaiz} onClick={() => {
              if (!nodoSel) return;
              const ids = subarbolWbs(m, nodoSel.id);
              if (!window.confirm(`Delete WBS ${nodoSel.codCompleto} · ${nodoSel.nombre}${ids.size > 1 ? ` and its ${ids.size - 1} child WBS` : ''}?\n\nIts ${nodoSel.n} activities are not deleted: they move to the parent WBS.`)) return;
              const padre = nodoSel.padre;
              if (accion(log => eliminarWbs(m, nodoSel.id, log), `WBS ${nodoSel.codCompleto} deleted; its activities moved to the parent WBS.`)) setSelW(padre);
            }}><Trash2 className="w-3.5 h-3.5" /> Delete</button>
          </>
        ) : <span className="text-[#5A6A74]">Only the administrator can modify the WBS.</span>}
        {nodoSel && (
          <button className={`${btn} ml-auto`} onClick={() => onVerActividades(nodoSel.id)} title="Go to the activities of this WBS"><Layers className="w-3.5 h-3.5" /> View Activities</button>
        )}
      </div>
      {/* Edición del seleccionado o alta de uno nuevo */}
      {editable && (nuevo || nodoSel) && (
        <div className="px-4 py-2 border-b border-[#D5DEE2] bg-[#F5F8F9] flex items-center gap-2 flex-wrap text-xs">
          {nuevo ? (
            <form className="flex items-center gap-2 flex-wrap" onSubmit={e => {
              e.preventDefault();
              const padre = padreNuevo();
              let creado = '';
              const ok = accion(log => {
                const r = crearWbs(m, padre, nuevo.corto, nuevo.nombre, log, nuevo.modo === 'hermano' ? nodoSel?.id : undefined);
                if (/^\d+$/.test(r)) { creado = r; return null; }
                return r;
              }, 'WBS added.');
              if (ok) { setNuevo(null); setAbiertosW(prev => new Set([...prev, padre])); setSelW(creado || null); }
            }}>
              <b>New WBS {nuevo.modo === 'hijo' ? `under ${nodoSel?.codCompleto}` : `at the level of ${nodoSel?.codCompleto}`}</b>
              <input value={nuevo.corto} onChange={e => setNuevo({ ...nuevo, corto: e.target.value })} placeholder="Code" className="border border-[#D5DEE2] rounded px-2 py-1 w-24" autoFocus required />
              <input value={nuevo.nombre} onChange={e => setNuevo({ ...nuevo, nombre: e.target.value })} placeholder="WBS Name" className="border border-[#D5DEE2] rounded px-2 py-1 w-80" required />
              <button type="submit" className="px-3 py-1 rounded bg-[#312E81] text-white font-bold cursor-pointer">Add</button>
              <button type="button" onClick={() => setNuevo(null)} className="px-2 py-1 rounded hover:bg-white cursor-pointer">Cancel</button>
            </form>
          ) : nodoSel && !esRaiz ? (
            <div className="flex items-center gap-2 flex-wrap" key={`${nodoSel.id}-${version}`}>
              <b>Selected:</b>
              <label className="flex items-center gap-1">Code
                <input defaultValue={nodoSel.cod} className="border border-[#D5DEE2] rounded px-2 py-1 w-24"
                  onBlur={e => e.target.value !== nodoSel.cod && accion(log => editarWbs(m, nodoSel.id, { corto: e.target.value }, log))}
                  onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
              </label>
              <label className="flex items-center gap-1">Name
                <input defaultValue={nodoSel.nombre} className="border border-[#D5DEE2] rounded px-2 py-1 w-96"
                  onBlur={e => e.target.value !== nodoSel.nombre && accion(log => editarWbs(m, nodoSel.id, { nombre: e.target.value }, log))}
                  onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
              </label>
              <span className="text-[#5A6A74]">{nodoSel.n} activities</span>
            </div>
          ) : <span className="text-[#5A6A74]">The project node cannot be edited here. Select a WBS to modify it.</span>}
        </div>
      )}
      <div className="flex-1 overflow-auto">
        <table className="w-full text-[12px] border-collapse text-[#1A1A1A] select-none">
          <thead className="sticky top-0 z-10 bg-[#F0F0F0] text-[11.5px] font-normal">
            <tr className="text-left">
              <th className="px-2 py-1 font-normal border border-[#C8C8C8] w-[340px]">WBS Code</th>
              <th className="px-2 font-normal border border-[#C8C8C8]">WBS Name</th>
              <th className="px-2 font-normal border border-[#C8C8C8] text-right w-28">Total Activities</th>
              <th className="px-2 font-normal border border-[#C8C8C8] w-28">Start</th>
              <th className="px-2 font-normal border border-[#C8C8C8] w-28">Actual Finish</th>
            </tr>
          </thead>
          <tbody>
            {filasW.map(({ n, guias, ultimo }) => {
              const elegido = selW === n.id;
              const abierto = abiertosW.has(n.id) && n.hijos.length > 0;
              const re = reales.get(n.id);
              const linea = elegido ? '#FFFFFF' : '#6E6E6E';
              const vert = (top: string, bottom: string) => <span className="absolute" style={{ left: 8, top, bottom, borderLeft: `1px dotted ${linea}` }} />;
              const horiz = <span className="absolute" style={{ left: 8, right: 0, top: '50%', borderTop: `1px dotted ${linea}` }} />;
              return (
                <tr key={n.id} onClick={() => setSelW(n.id)} onDoubleClick={() => alternarW(n.id)}
                  className={`cursor-pointer ${elegido ? 'bg-[#0A64C8] text-white' : 'hover:bg-[#EAF2FB]'}`}>
                  <td className="p-0 border-r border-[#E2E2E2]">
                    <div className="flex items-stretch h-[21px] pr-2" style={{ paddingLeft: 4 }}>
                      {/* Guías de los niveles superiores */}
                      {guias.map((g, k) => <span key={k} className="relative w-4 shrink-0">{g && vert('0', '0')}</span>)}
                      {/* Conector hacia el padre */}
                      {n.nivel > 0 && <span className="relative w-4 shrink-0">{vert('0', ultimo ? '50%' : '0')}{horiz}</span>}
                      {/* Caja +/− (o tramo horizontal si no tiene hijos) */}
                      <span className="relative w-4 shrink-0 flex items-center justify-center">
                        {abierto && vert('50%', '0')}
                        {n.hijos.length ? (
                          <button onClick={e => { e.stopPropagation(); alternarW(n.id); }} title={abierto ? 'Collapse' : 'Expand'}
                            className="relative z-[1] w-[11px] h-[11px] border border-[#8C8C8C] bg-white text-[#1A1A1A] flex items-center justify-center leading-none text-[10px] font-bold cursor-pointer">
                            {abierto ? '−' : '+'}
                          </button>
                        ) : n.nivel > 0 ? <span className="absolute" style={{ left: 0, right: 0, top: '50%', borderTop: `1px dotted ${linea}` }} /> : null}
                      </span>
                      <span className="flex items-center gap-1.5 pl-1 whitespace-nowrap">
                        <IconoWbs />
                        <span className={elegido ? 'outline outline-1 outline-[#F7A000] px-0.5' : 'px-0.5'}>{n.codCompleto}</span>
                      </span>
                    </div>
                  </td>
                  <td className="px-2 truncate max-w-[560px] border-r border-[#E2E2E2]" title={n.nombre}>{n.nombre}</td>
                  <td className="px-2 text-right border-r border-[#E2E2E2]">{n.n}</td>
                  <td className="px-2 whitespace-nowrap border-r border-[#E2E2E2]">{fNum(n.ini)}{re?.iniA && n.ini != null ? ' A' : ''}</td>
                  <td className="px-2 whitespace-nowrap">{re?.finA ? fNum(n.fin) : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/** Panel inferior «Activity Usage» (como el Usage Spreadsheet de P6): valores por período de cada fila. */
/** Configuración del panel Activity Usage (vive en el componente principal para guardarla en los Layouts). */
export interface CfgUso { medida: MedidaUso; vistaRec: 'personnel' | 'crews'; series: SerieUso[]; acumulado: boolean; alto: number }
export const CFG_USO_DEF: CfgUso = { medida: 'cost', vistaRec: 'personnel', series: ['b', 'a', 'r'], acumulado: false, alto: 280 };

/** Filtro global de fase (barra superior): misma regla que Procura / Flete / Montaje / Construcción del Gantt del Master. */
const FASES_GLOBALES = [
  ['procura', 'Procurement', ShoppingCart, 'bg-blue-600', 'activities whose name starts with "compr"'],
  ['flete', 'Freight', Truck, 'bg-purple-600', 'activities whose name starts with "flete"'],
  ['montaje', 'Installation', Wrench, 'bg-amber-600', 'activities whose name starts with "inst"'],
  ['construccion', 'Construction', HardHat, 'bg-emerald-600', 'all other activities (not Procurement, Freight or Installation)'],
] as const;
/** Filtro global de ubicación (02.Ubicacion). */
type UbicFiltro = 'progreso' | 'merinos' | 'guayacanes';
const UBICACIONES_FILTRO: [UbicFiltro, string][] = [['progreso', 'Progreso'], ['merinos', 'Merinos'], ['guayacanes', 'Guayacanes']];
/** Filtro rápido por tipo (05.Tipo): la clave es su número (02.Obra Civil → «2», 07.Tuberia_Patio → «7»); «Hito», vacío o «0» sin número = sin tipo. */
const claveTipo = (t: string): string => { const r = /^\s*(\d+)\s*\./.exec(t); return r ? String(Number(r[1])) : ''; };
const TIPO_CORTO: Record<string, string> = { '0': 'Study', '1': 'Prelim.', '2': 'Civil', '3': 'Mech.', '4': 'Elec.', '5': 'I&C', '6': 'HVAC', '7': 'Piping', '8': 'Type 8', '9': 'Arch.', '10': 'PMA', '11': 'Commiss.' };
const nombreTipo = (k: string) => TIPO_CORTO[k] ?? `Type ${k}`;
const claveUbicacion = (t: string): UbicFiltro | '' => (/merinos/i.test(t) ? 'merinos' : /progreso/i.test(t) ? 'progreso' : /guayacanes/i.test(t) ? 'guayacanes' : '');

const leerLocal = <T,>(k: string, def: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : def; } catch { return def; } };

const PanelUso: React.FC<{
  m: ModeloP6; filas: Fila[]; ancho: number; anchoGantt: number; xDe: (t: number) => number; xDatos: number;
  desde: number; hasta: number; px: number; version: number; pasa: (v: Vt) => boolean; filtrando: boolean;
  colorBanda: (nivel: number) => [string, string]; usoRef: React.RefObject<HTMLDivElement | null>; onScrollX: (x: number) => void; onCerrar: () => void;
  campoAct: (i: number, k: CampoAgrupacion) => string;
  masterDe: (i: number) => Actividad | undefined;
  /** Línea base en uso (la del botón Baseline) por fila de TASK: fechas del Budgeted. */
  lineaBase: LineaBaseFilas; nombreLB: string;
  /** Configuración del panel (controlada desde el principal para guardarla en los Layouts). */
  cfg: CfgUso; setCfg: React.Dispatch<React.SetStateAction<CfgUso>>;
}> = ({ m, filas, ancho, anchoGantt, xDe, xDatos, desde, hasta, px, version, pasa, filtrando, colorBanda, usoRef, onScrollX, onCerrar, campoAct, masterDe, lineaBase, nombreLB, cfg, setCfg }) => {
  const medida = cfg.medida;
  const setMedida = (x: MedidaUso) => setCfg(c => ({ ...c, medida: x }));
  // Resources: personal (cuadrillas × personas por cuadrilla de su SubC) o número de cuadrillas
  const vistaRec = cfg.vistaRec;
  const setVistaRec = (x: 'personnel' | 'crews') => setCfg(c => ({ ...c, vistaRec: x }));
  const [tamManual, setTamManual] = React.useState<Record<string, number>>(() => leerLocal('p6.cuadrillas', {}));
  const [tamDefecto, setTamDefecto] = React.useState<number>(() => leerLocal('p6.cuadrillaDefecto', POR_DEFECTO));
  React.useEffect(() => { try { localStorage.setItem('p6.cuadrillas', JSON.stringify(tamManual)); localStorage.setItem('p6.cuadrillaDefecto', JSON.stringify(tamDefecto)); } catch { /* sin almacenamiento */ } }, [tamManual, tamDefecto]);
  const [verTam, setVerTam] = React.useState(false);
  // Instalación de equipos (04.Precom_Eq): personas desde horas-hombre (rendimientos × cantidad del Master)
  const [tamDisc, setTamDisc] = React.useState<Record<Disciplina, number>>(() => ({ ...CUADRILLA_DISCIPLINA, ...leerLocal('p6.cuadrillaDisc', {}) }));
  const [factorLocal, setFactorLocal] = React.useState<number>(() => leerLocal('p6.factorLocal', FACTOR_LOCAL));
  React.useEffect(() => { try { localStorage.setItem('p6.cuadrillaDisc', JSON.stringify(tamDisc)); localStorage.setItem('p6.factorLocal', JSON.stringify(factorLocal)); } catch { /* sin almacenamiento */ } }, [tamDisc, factorLocal]);
  const hhAct = React.useMemo(() => {
    const out = new Map<number, { H: number; disc: Disciplina }>();
    if (medida !== 'resources') return out;
    m.task.filas.forEach((f, i) => {
      if (!esPrecomEq(campoAct(i, 'grupo'))) return;
      const a = masterDe(i);
      const cant = Number(a?.cantidadCdo) || 0;
      if (!a || cant <= 0) return;
      const rd = rendimientoDe({ componente: campoAct(i, 'componente'), scap: campoAct(i, 'scap'), unit: campoAct(i, 'unit'), descripcion: a.descripcion || celda(m.task, f, 'task_name'), unidad: a.unidad });
      out.set(i, { H: cant * rd.hh[1] * factorLocal, disc: rd.disciplina });
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [medida, m, campoAct, masterDe, factorLocal, version]);
  const matriz = useMatrizPersonal(medida === 'resources');
  // Ocupan cuadrilla en obra: Installation y Construction (no compra, flete ni ingeniería)
  const incluirRec = React.useCallback((i: number) => {
    const f = faseDe(celda(m.task, m.task.filas[i], 'task_name'));
    return (f === 'montaje' || f === 'construccion') && !/ingenier/i.test(campoAct(i, 'grupo'));
  }, [m, campoAct]);
  const subcDe = React.useCallback((i: number) => campoAct(i, 'subcontratista'), [campoAct]);
  const SEMANAS = 8;
  const estCuad = React.useMemo(() => (medida === 'resources' && matriz.registros ? estimarCuadrillas(m, subcDe, incluirRec, matriz.registros, SEMANAS) : new Map()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [medida, matriz.registros, m, subcDe, incluirRec, version]);
  const usadosSubc = React.useMemo(() => {
    const out = new Map<string, number>();
    if (medida !== 'resources') return out;
    m.task.filas.forEach((f, i) => {
      if (celda(m.task, f, 'status_code') === 'TK_Complete' || !incluirRec(i) || hhAct.has(i)) return;
      const tt = celda(m.task, f, 'task_type');
      if (tt === 'TT_Mile' || tt === 'TT_FinMile' || tt === 'TT_LOE' || tt === 'TT_WBS') return;
      const s2 = subcDe(i); out.set(s2, (out.get(s2) ?? 0) + 1);
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [medida, m, incluirRec, subcDe, version, hhAct]);
  const personasDe = React.useCallback((i: number) => {
    if (vistaRec === 'crews') return 1;
    const s2 = subcDe(i);
    return tamManual[s2] ?? estCuad.get(s2)?.estimado ?? tamDefecto;
  }, [vistaRec, subcDe, tamManual, estCuad, tamDefecto]);
  // Siempre Budgeted, Actual y Remaining, en ese orden (aunque el ajuste o un layout guardado traiga otro)
  const series = (['b', 'a', 'r'] as SerieUso[]).filter(k => cfg.series.includes(k));
  const setSeries = (f: SerieUso[] | ((s: SerieUso[]) => SerieUso[])) => setCfg(c => ({ ...c, series: typeof f === 'function' ? f(c.series) : f }));
  const acumulado = cfg.acumulado;
  const setAcumulado = (x: boolean) => setCfg(c => ({ ...c, acumulado: x }));
  const alto = cfg.alto;
  const setAlto = (x: number) => setCfg(c => ({ ...c, alto: x }));
  const [scrollTop, setScrollTop] = React.useState(0);
  const periodos = React.useMemo(() => periodosDeEscala(desde, hasta, px), [desde, hasta, px]);
  const lim = React.useMemo(() => periodos.map(p => p.t), [periodos]);
  const uso = React.useMemo(() => calcularUso(m, lim, medida, medida === 'resources' ? {
    incluir: i => incluirRec(i) || hhAct.has(i), personas: personasDe,
    hh: i => hhAct.get(i)?.H ?? null, porCuadrilla: i => tamDisc[hhAct.get(i)?.disc ?? 'Mecánica'], cuadrillas: vistaRec === 'crews',
  } : undefined, lineaBase),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, lim, medida, version, incluirRec, personasDe, hhAct, tamDisc, vistaRec, lineaBase]);
  const nPer = Math.max(0, lim.length - 1);
  // Totales de una banda: suma de sus actividades (las que pasan el filtro si lo hay)
  const totalNodo = React.useMemo(() => {
    const cache = new Map<string, Record<SerieUso, Float64Array>>();
    const calc = (n: Nodo): Record<SerieUso, Float64Array> => {
      const ya = cache.get(n.id);
      if (ya) return ya;
      const r = { b: new Float64Array(nPer), a: new Float64Array(nPer), r: new Float64Array(nPer) };
      for (const v of n.tareas) {
        if (filtrando && !pasa(v)) continue;
        const u = uso.get(v.i);
        if (!u) continue;
        sumarTramo(r.b, u.b); sumarTramo(r.a, u.a); sumarTramo(r.r, u.r);
      }
      for (const h of n.hijos) { const x = calc(h); for (const k of ['b', 'a', 'r'] as SerieUso[]) for (let j = 0; j < nPer; j++) r[k][j] += x[k][j]; }
      cache.set(n.id, r);
      return r;
    };
    return calc;
  }, [uso, nPer, filtrando, pasa]);
  const serieDeAct = (i: number, k: SerieUso): Float64Array => {
    const acc = new Float64Array(nPer);
    sumarTramo(acc, uso.get(i)?.[k]);
    return acc;
  };
  const NOMBRE_SERIE: Record<SerieUso, string> = { b: 'Budgeted Total', a: 'Actual Total', r: 'Remaining Total' };
  const SUB = 15;
  const altoFila = Math.max(22, series.length * SUB + 4);
  const desdeF = Math.max(0, Math.floor(scrollTop / altoFila) - 5);
  const hastaF = Math.min(filas.length, Math.ceil((scrollTop + alto) / altoFila) + 5);
  // Arrastrar el borde superior para cambiar la altura
  const arrastrar = (e: React.MouseEvent) => {
    const y0 = e.clientY, h0 = alto;
    const mover = (ev: MouseEvent) => setAlto(Math.max(120, Math.min(640, h0 + (y0 - ev.clientY))));
    const soltar = () => { window.removeEventListener('mousemove', mover); window.removeEventListener('mouseup', soltar); };
    window.addEventListener('mousemove', mover); window.addEventListener('mouseup', soltar);
  };
  // Valor exacto (miles con coma, 2 decimales): en las bandas resumen se muestra así si cabe en la celda;
  // en las actividades (y cuando no cabe) va abreviado (1.1K) y el exacto en el tooltip.
  const exacto = (v: number) => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const celdas = (vals: Float64Array, y: number, k: string, resumen = false) => {
    let acum = 0;
    const out: React.ReactNode[] = [];
    for (let j = 0; j < nPer; j++) {
      acum += vals[j];
      const v = acumulado ? acum : vals[j];
      if (Math.abs(v) < 0.005) continue;
      const x0 = xDe(lim[j]), x1 = xDe(lim[j + 1]);
      const ancho0 = Math.max(0, x1 - x0);
      const txt = exacto(v);
      // ~5.6 px por carácter con la letra de 10.5 px, más el margen derecho
      const cabe = resumen && txt.length * 5.6 + 6 <= ancho0;
      out.push(<div key={`${k}-${j}`} title={txt} className="absolute text-right pr-1 overflow-hidden whitespace-nowrap" style={{ left: ancho + x0, width: ancho0, top: y, height: SUB, lineHeight: `${SUB}px` }}>{cabe ? txt : compacto(v)}</div>);
    }
    return out;
  };
  return (
    <div className="shrink-0 bg-white border-t-2 border-[#9A9A9A] flex flex-col relative" style={{ height: alto }}>
      {verTam && (
        <DialogoCuadrillas est={estCuad} usados={usadosSubc} manual={tamManual} defecto={tamDefecto} origen={matriz.origen} semanas={SEMANAS}
          tamDisc={tamDisc} factor={factorLocal} equipos={(() => {
            const out = new Map<Disciplina, { n: number; hh: number }>();
            for (const [i, x] of hhAct) {
              const pct = Math.min(1, (Number(celda(m.task, m.task.filas[i], 'phys_complete_pct')) || 0) / 100);
              if (celda(m.task, m.task.filas[i], 'status_code') === 'TK_Complete') continue;
              const v = out.get(x.disc) ?? { n: 0, hh: 0 }; v.n++; v.hh += x.H * (1 - pct); out.set(x.disc, v);
            }
            return out;
          })()}
          onAplicar={(mm, d, td, fl) => { setTamManual(mm); setTamDefecto(d); setTamDisc(td); setFactorLocal(fl); }} onCerrar={() => setVerTam(false)} />
      )}
      <div onMouseDown={arrastrar} className="absolute -top-1.5 left-0 right-0 h-2 cursor-ns-resize z-30" title="Drag to resize" />
      <div className="flex items-center gap-3 px-3 py-1 bg-[#ECECEC] border-b border-[#C3C3C3] text-[11px] shrink-0">
        <b>Activity Usage</b>
        <div className="inline-flex border border-[#B5B5B5] rounded overflow-hidden">
          {(['units', 'cost', 'resources'] as const).map(x => (
            <button key={x} onClick={() => setMedida(x)} className={`px-2 py-0.5 cursor-pointer ${medida === x ? 'bg-[#312E81] text-white font-bold' : 'bg-white'}`}
              title={x === 'resources' ? 'Crews and personnel: each Installation / Construction activity in progress is one crew' : undefined}>{x === 'units' ? 'Units' : x === 'cost' ? 'Cost' : 'Resources'}</button>
          ))}
        </div>
        {medida === 'resources' && (
          <>
            <div className="inline-flex border border-[#B5B5B5] rounded overflow-hidden">
              {(['personnel', 'crews'] as const).map(x => (
                <button key={x} onClick={() => setVistaRec(x)} className={`px-2 py-0.5 cursor-pointer ${vistaRec === x ? 'bg-[#2B7F52] text-white font-bold' : 'bg-white'}`}>{x === 'personnel' ? 'Personnel' : 'Crews'}</button>
              ))}
            </div>
            <button onClick={() => setVerTam(true)} className="px-2 py-0.5 border border-[#B5B5B5] rounded bg-white hover:bg-[#F5F8F9] cursor-pointer"
              title="Persons per crew for each subcontractor (estimated from the personnel matrix; editable)">
              Crew size{matriz.cargando ? ' (loading staff…)' : Object.keys(tamManual).length ? ` · ${Object.keys(tamManual).length} edited` : ''}
            </button>
          </>
        )}
        {(['b', 'a', 'r'] as SerieUso[]).map(k => (
          <label key={k} className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={series.includes(k)} onChange={e => setSeries(sx => (e.target.checked ? (['b', 'a', 'r'] as SerieUso[]).filter(z => sx.includes(z) || z === k) : sx.filter(z => z !== k)))} />
            <span title={k === 'b' ? `Spread over the baseline dates in use: ${nombreLB} (activities without baseline: their planned dates)` : undefined}>{NOMBRE_SERIE[k]}</span>
          </label>
        ))}
        <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={acumulado} onChange={e => setAcumulado(e.target.checked)} /> Cumulative</label>
        <span className="text-[#5A6A74] truncate min-w-0" title="Spread over the working time of each activity's calendar · periods follow the Gantt timescale">Spread over each activity&apos;s working calendar</span>
        <button onClick={onCerrar} className="ml-auto p-0.5 hover:bg-white rounded cursor-pointer" title="Close"><X className="w-3.5 h-3.5" /></button>
      </div>
      <div ref={usoRef} className="flex-1 overflow-auto relative" onScroll={e => { const el = e.target as HTMLDivElement; setScrollTop(el.scrollTop); onScrollX(el.scrollLeft); }}>
        <div style={{ width: ancho + anchoGantt, height: filas.length * altoFila + 22, position: 'relative' }}>
          {/* Encabezado de períodos */}
          <div className="sticky top-0 z-20 flex bg-[#F5F8F9] border-b border-[#D5DEE2] text-[10px] font-semibold text-[#5A6A74]" style={{ height: 22 }}>
            <div className="sticky left-0 z-30 bg-[#F5F8F9] border-r border-[#D5DEE2] px-2 flex items-center" style={{ width: ancho }}>{medida === 'units' ? 'Units' : medida === 'cost' ? 'Cost' : vistaRec === 'crews' ? 'Crews (activities in progress)' : 'Personnel (persons/day)'}</div>
            <div className="relative" style={{ width: anchoGantt }}>
              {periodos.slice(0, -1).map((p, j) => (
                <div key={p.t} className="absolute top-0 bottom-0 border-l border-[#D5DEE2] pl-1 flex items-center overflow-hidden whitespace-nowrap" style={{ left: xDe(p.t), width: xDe(lim[j + 1]) - xDe(p.t) }}>{p.etq}</div>
              ))}
            </div>
          </div>
          <div className="absolute z-10 w-0.5 bg-[#CD0000]/60 pointer-events-none" style={{ left: ancho + xDatos, top: 22, height: filas.length * altoFila }} />
          {filas.slice(desdeF, hastaF).map((fl, k) => {
            const idx = desdeF + k;
            const top = 22 + idx * altoFila;
            let etq: React.ReactNode, fondo = '#FFFFFF', texto = '#14212A', datos: Record<SerieUso, Float64Array> | null = null;
            if (fl.tipo === 'wbs') {
              [fondo, texto] = colorBanda(fl.nivel);
              etq = <span className="font-bold truncate">{fl.nodo.codCompleto ? `${fl.nodo.codCompleto}  ` : ''}{fl.nodo.nombre}</span>;
              datos = totalNodo(fl.nodo);
            } else if (fl.tipo === 'act') {
              etq = <span className="truncate"><span className="font-mono text-[10px] mr-2">{fl.vt.cod}</span>{fl.vt.nombre}</span>;
              datos = { b: serieDeAct(fl.vt.i, 'b'), a: serieDeAct(fl.vt.i, 'a'), r: serieDeAct(fl.vt.i, 'r') };
            } else {
              etq = <span className="truncate italic text-[#7A868D]"><span className="font-mono text-[10px] mr-2">{fl.a.activityId}</span>{fl.a.descripcion}</span>;
            }
            return (
              <div key={idx} className="absolute border-b border-[#E6EAEC] text-[10.5px]" style={{ top, height: altoFila, width: ancho + anchoGantt, background: fl.tipo === 'wbs' ? `${fondo}33` : undefined }}>
                <div className="sticky left-0 z-[5] h-full flex border-r border-[#D5DEE2]" style={{ width: ancho, background: fondo, color: texto }}>
                  <div className="flex-1 min-w-0 flex items-start pt-0.5 overflow-hidden" style={{ paddingLeft: 4 + fl.nivel * 10 }}>{etq}</div>
                  {datos && (
                    <div className="w-[104px] shrink-0 border-l border-black/10">
                      {series.map(sr => <div key={sr} className="px-1 whitespace-nowrap" style={{ height: SUB, lineHeight: `${SUB}px` }}>{NOMBRE_SERIE[sr]}</div>)}
                    </div>
                  )}
                </div>
                {datos && series.map((sr, j) => celdas(datos![sr], 2 + j * SUB, sr, fl.tipo === 'wbs'))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/** Sección con título de la ventana Group & Sort. */
const Seccion: React.FC<{ titulo: string; children: React.ReactNode }> = ({ titulo, children }) => (
  <div className="border border-[#C3C3C3] bg-white">
    <div className="px-2 py-1 font-bold bg-[#E8E8E8] border-b border-[#C3C3C3]">{titulo}</div>
    <div className="p-2">{children}</div>
  </div>
);

/**
 * Ventana «Group & Sort» al estilo de P6: agrupación (T₃ WBS o por campos —la vista Constructiva—), opciones de bandas,
 * niveles de agrupación y colores. Decisión del 15-dic-2026: desde la WBS se puede pasar a agrupar por campos (01.Grupos,
 * 05.Tipo…) aquí mismo, sin depender de un layout.
 */
const DialogoGrupo: React.FC<{
  agrupacion: 'wbs' | 'ejecucion'; hayMaster: boolean; nombreVista: (k: ClaveVista) => string;
  niveles: CampoAgrupacion[]; opciones: OpcionesGrupo; paletas: Paletas; nombreRaiz: string; info: string[];
  onAplicar: (agrupacion: 'wbs' | 'ejecucion', niveles: CampoAgrupacion[], opciones: OpcionesGrupo, paletas: Paletas) => void; onCerrar: () => void;
}> = ({ agrupacion, hayMaster, nombreVista, niveles, opciones, paletas, nombreRaiz, info, onAplicar, onCerrar }) => {
  const [agr, setAgr] = React.useState<'wbs' | 'ejecucion'>(agrupacion);
  const constructiva = agr === 'ejecucion';
  const [nv, setNv] = React.useState<CampoAgrupacion[]>(niveles);
  const [op, setOp] = React.useState<OpcionesGrupo>(opciones);
  const [pals, setPals] = React.useState<Paletas>(paletas);
  const pal = constructiva ? pals.constr : pals.wbs;
  const setPal = (f: (p: [string, string][]) => [string, string][]) => setPals(x => (constructiva ? { ...x, constr: f(x.constr) } : { ...x, wbs: f(x.wbs) }));
  // Filas de la tabla Group By
  const filas: { etq: React.ReactNode; k?: CampoAgrupacion; j?: number }[] = constructiva
    ? [{ etq: 'Project' }, ...nv.map((k, j) => ({ etq: k === 'ubicacion' ? 'Location (02.Ubicacion)' : etiquetaCampo(k), k, j }))]
    : [{ etq: `Project (${nombreRaiz})` }, ...Array.from({ length: 7 }, (_, j) => ({ etq: `WBS level ${j + 1}` }))];
  const color = (i: number) => pal[i] ?? bandaWbs(i);
  const ponerColor = (i: number, c: 0 | 1, v: string) => setPal(p => { const q = [...p]; while (q.length <= i) q.push(bandaWbs(q.length)); q[i] = c === 0 ? [v, q[i][1]] : [q[i][0], v]; return q; });
  const def = constructiva ? PALETAS_DEF.constr : PALETAS_DEF.wbs;
  const casilla = (k: keyof OpcionesGrupo, etq: string, sangria = false) => (
    <label className={`flex items-center gap-2 cursor-pointer ${sangria ? 'pl-6' : ''}`}>
      <input type="checkbox" checked={op[k]} onChange={e => setOp({ ...op, [k]: e.target.checked })} /> {etq}
    </label>
  );
  const botonP6 = 'w-full px-3 py-1.5 border border-[#B5B5B5] bg-[#F5F5F5] hover:bg-white rounded-sm flex items-center gap-2 cursor-pointer';
  return (
    <div className="fixed inset-0 z-[90] bg-black/30 flex items-center justify-center p-4" onClick={onCerrar}>
      <div className="w-[860px] max-w-full max-h-[90vh] overflow-auto bg-[#F0F0F0] border border-[#9A9A9A] shadow-2xl text-[11.5px] text-[#1A1A1A]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-3 py-1.5 bg-white border-b border-[#C3C3C3]">
          <b>Group and Sort · {nombreVista(agr)}</b>
          <button onClick={onCerrar} className="p-1 hover:bg-[#F0F0F0] rounded cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex gap-3 p-3">
          <div className="flex-1 flex flex-col gap-3 min-w-0">
            <Seccion titulo="Display Options">
              <div className="flex flex-col gap-1.5">
                {casilla('totales', 'Show Group Totals (dates, BL finish variance and critical count on each band)')}
              </div>
            </Seccion>
            <Seccion titulo="Group By">
              <div id="p6-grupo-agrupacion" className="flex items-center gap-3 mb-2">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input id="p6-grupo-wbs" type="radio" checked={!constructiva} onChange={() => setAgr('wbs')} /> {nombreVista('wbs')} (WBS hierarchy)
                </label>
                <label className={`flex items-center gap-1.5 ${hayMaster ? 'cursor-pointer' : 'opacity-50'}`} title={hayMaster ? 'Group by activity fields (01.Grupos, 05.Tipo, 07.SCAP…)' : 'Needs the Master (M₃) loaded'}>
                  <input id="p6-grupo-campos" type="radio" disabled={!hayMaster} checked={constructiva} onChange={() => setAgr('ejecucion')} /> {nombreVista('ejecucion')} (by fields)
                </label>
              </div>
              <table className="w-full border-collapse">
                <thead><tr className="text-left text-[10.5px] text-[#3A3A3A] bg-[#F5F5F5]">
                  <th className="px-2 py-1 border border-[#D5D5D5]">Group By</th>
                  <th className="px-2 border border-[#D5D5D5] w-[220px]">Font &amp; Color</th>
                  {constructiva && <th className="px-2 border border-[#D5D5D5] w-[90px]"></th>}
                </tr></thead>
                <tbody>
                  {filas.map((f, i) => {
                    const [bg, tx] = color(i);
                    return (
                      <tr key={i}>
                        <td className="px-2 py-1 border border-[#D5D5D5]">
                          {f.k != null && f.j != null ? (
                            <select value={f.k} onChange={e => { const k = e.target.value as CampoAgrupacion; setNv(v => v.map((x, y) => (y === f.j ? k : x))); }} className="border border-[#B5B5B5] px-1 py-0.5 bg-white">
                              {CAMPOS_AGRUPACION.filter(c => c.k === f.k || !nv.includes(c.k)).map(c => <option key={c.k} value={c.k}>{c.etq}</option>)}
                            </select>
                          ) : <span className="text-[#5A5A5A]">{f.etq}</span>}
                        </td>
                        <td className="px-2 py-1 border border-[#D5D5D5]">
                          <div className="flex items-center gap-1.5">
                            <span className="flex-1 px-2 py-0.5 font-bold truncate" style={{ background: bg, color: tx }}>{typeof f.etq === 'string' ? f.etq : 'Band'}</span>
                            <label title="Background color" className="cursor-pointer"><input type="color" value={bg} onChange={e => ponerColor(i, 0, e.target.value)} className="w-6 h-5 p-0 border-0 cursor-pointer" /></label>
                            <label title="Text color" className="cursor-pointer flex items-center"><span className="text-[10px] font-bold mr-0.5">A</span><input type="color" value={tx} onChange={e => ponerColor(i, 1, e.target.value)} className="w-6 h-5 p-0 border-0 cursor-pointer" /></label>
                          </div>
                        </td>
                        {constructiva && (
                          <td className="px-1 border border-[#D5D5D5] text-center whitespace-nowrap">
                            {f.j != null && <>
                              <button disabled={f.j === 0} title="Move up" onClick={() => setNv(v => { const c = [...v]; [c[f.j! - 1], c[f.j!]] = [c[f.j!], c[f.j! - 1]]; return c; })} className="px-1 disabled:opacity-30 cursor-pointer"><ArrowUp className="w-3.5 h-3.5 inline" /></button>
                              <button disabled={f.j === nv.length - 1} title="Move down" onClick={() => setNv(v => { const c = [...v]; [c[f.j!], c[f.j! + 1]] = [c[f.j! + 1], c[f.j!]]; return c; })} className="px-1 disabled:opacity-30 cursor-pointer"><ArrowDown className="w-3.5 h-3.5 inline" /></button>
                              <button disabled={nv.length <= 1} title="Remove level" onClick={() => setNv(v => v.filter((_, y) => y !== f.j))} className="px-1 text-red-600 disabled:opacity-30 cursor-pointer"><X className="w-3.5 h-3.5 inline" /></button>
                            </>}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {constructiva && nv.length < 7 && (
                <select id="p6-grupo-nivel-mas" value="" onChange={e => { const k = e.target.value as CampoAgrupacion; if (k) setNv(v => [...v, k]); }} className="mt-2 border border-[#B5B5B5] px-1 py-0.5 bg-white cursor-pointer">
                  <option value="">+ Add grouping level</option>
                  {CAMPOS_AGRUPACION.filter(c => !nv.includes(c.k)).map(c => <option key={c.k} value={c.k}>{c.etq}</option>)}
                </select>
              )}
              {!constructiva && hayMaster && (
                <select id="p6-grupo-por-campo" value="" title="Regroup the activities by a field instead of the WBS"
                  onChange={e => { const k = e.target.value as CampoAgrupacion; if (k) { setAgr('ejecucion'); setNv(k === 'ubicacion' ? [k] : ['ubicacion', k]); } }} className="mt-2 border border-[#B5B5B5] px-1 py-0.5 bg-white cursor-pointer">
                  <option value="">+ Group by field instead of WBS…</option>
                  {CAMPOS_AGRUPACION.map(c => <option key={c.k} value={c.k}>{c.etq}</option>)}
                </select>
              )}
            </Seccion>
            <Seccion titulo="Group By Options">
              <div className="flex flex-col gap-1.5">
                {casilla('ocultarVacios', 'Hide if empty (bands without activities)')}
                {!constructiva && casilla('alfabetico', 'Sort bands alphabetically')}
                <div className="text-[#5A5A5A] mt-1">Show:</div>
                {casilla('codigo', 'ID / Code', true)}
                {casilla('nombre', 'Name / Description', true)}
              </div>
            </Seccion>
            {!!info.length && <div className="text-[10.5px] text-[#5A6A74] leading-snug">{info.join(' · ')}</div>}
          </div>
          <div className="w-[120px] shrink-0 flex flex-col gap-1.5">
            <button className={botonP6} onClick={() => { onAplicar(agr, nv, op, pals); onCerrar(); }}><span className="text-emerald-600 font-bold">✓</span> OK</button>
            <button className={botonP6} onClick={onCerrar}><span className="text-red-600 font-bold">⊘</span> Cancel</button>
            <div className="h-2" />
            <button className={botonP6} onClick={() => onAplicar(agr, nv, op, pals)}><span className="text-[#312E81] font-bold">↻</span> Apply</button>
            <button className={botonP6} onClick={() => { setOp(OPC_GRUPO_DEF); setPal(() => def); if (constructiva) setNv(NIVELES_POR_DEFECTO); }}><span className="text-emerald-700 font-bold">▶</span> Default</button>
          </div>
        </div>
      </div>
    </div>
  );
};

/** Cajas y filas del panel de actividad al estilo de P6. */
const Caja: React.FC<{ titulo: string; children: React.ReactNode; className?: string }> = ({ titulo, children, className }) => (
  <div className={`border border-[#C3C3C3] bg-[#F4F4F4] ${className ?? ''}`}>
    <div className="px-2 py-[3px] text-[11px] text-[#1A1A1A] border-b border-[#C3C3C3] bg-[#EAEAEA]">{titulo}</div>
    <div className="px-3 py-1.5 grid gap-[5px]">{children}</div>
  </div>
);
const Fila: React.FC<{ etq: React.ReactNode; children: React.ReactNode }> = ({ etq, children }) => (
  <div className="grid grid-cols-[112px_1fr] items-center gap-2 text-[11px] text-[#1A1A1A]"><span>{etq}</span>{children}</div>
);

/**
 * Campo de fecha que NO aplica el cambio mientras se navega por el calendario (las flechas de mes
 * cambian el valor): se aplica al salir del campo o con Enter. Escape lo deshace. Mientras hay una
 * fecha sin aplicar, el campo se ve en amarillo.
 */
/**
 * Ventana de «Schedule (F9)» (decisión del 2-dic-2026): como el «Schedule» de P6, pregunta la fecha de datos (el corte)
 * a la que se programa; propone la actual y, si el Master tiene ejecución más reciente, la del corte (sábado 16:00 de la
 * última semana con ejecución). Enter programa, Esc cancela.
 */
const DialogoProgramar: React.FC<{
  actual: string; sugerida: string | null; pendientes: boolean;
  /** «Must Finish By» actual (PROJECT.plan_end_date) y fin temprano del último cálculo. */
  mfb: string | null; finTemprano: string | null;
  onProgramar: (fecha: string, mfb: string | null, fp: OpcionesFloatPathsXer) => void; onCerrar: () => void;
  /** Opciones de «Multiple Float Paths» y conversión Activity ID ↔ task_id de la actividad final. */
  fp: OpcionesFloatPathsXer; codigoDe: (taskId: string) => string; idDe: (codigo: string) => string | null;
}> = ({ actual, sugerida, pendientes, mfb, finTemprano, onProgramar, onCerrar, fp, codigoDe, idDe }) => {
  const [fpOn, setFpOn] = React.useState(fp.activo);
  const [fpModo, setFpModo] = React.useState(fp.modo);
  const [fpMax, setFpMax] = React.useState(String(fp.max));
  const [fpFin, setFpFin] = React.useState(fp.final ? codigoDe(fp.final) : '');
  const fpFinId = fpFin.trim() ? idDe(fpFin) : '';
  const fpN = Math.round(Number(fpMax));
  const fpOk = !fpOn || (fpN >= 1 && fpN <= 1000 && fpFinId !== null);
  const fpFinal: OpcionesFloatPathsXer = { activo: fpOn, modo: fpModo, max: fpN >= 1 ? Math.min(1000, fpN) : fp.max, final: fpFinId ?? '' };
  const [v, setV] = React.useState(actual.replace(' ', 'T'));
  const fecha = v.replace('T', ' ').slice(0, 16);
  const [conMfb, setConMfb] = React.useState(!!mfb);
  const [vMfb, setVMfb] = React.useState((mfb ?? finTemprano ?? actual).replace(' ', 'T'));
  const mfbFinal = conMfb && vMfb.length >= 16 ? vMfb.replace('T', ' ').slice(0, 16) : null;
  const dias = (a: string, b: string) => Math.round((Date.parse(`${a.slice(0, 10)}T00:00:00Z`) - Date.parse(`${b.slice(0, 10)}T00:00:00Z`)) / 86400000);
  const listo = fecha.length === 16 && (!conMfb || !!mfbFinal) && fpOk;
  const atras = fecha < actual;
  const fmt = (x: string) => `${fCorta(aMinutos(x))} ${x.slice(11, 16)}`;
  return (
    <div className="fixed inset-0 z-[80] bg-black/30 flex items-center justify-center p-4" onClick={onCerrar}>
      <div id="p6-dialogo-f9" className="w-[420px] max-w-full bg-[#F0F0F0] border border-[#9A9A9A] shadow-2xl text-[11.5px] text-[#1A1A1A]" onClick={e => e.stopPropagation()}
        onKeyDown={e => { if (e.key === 'Enter' && listo) { e.preventDefault(); onProgramar(fecha, mfbFinal, fpFinal); } if (e.key === 'Escape') onCerrar(); }}>
        <div className="flex items-center gap-2 px-3 py-1.5 bg-[#E1E1E1] border-b border-[#B5B5B5] font-semibold">
          <Play className="w-3.5 h-3.5" /> Schedule
          <button onClick={onCerrar} className="ml-auto p-0.5 hover:bg-white rounded cursor-pointer" title="Cancel (Esc)"><X className="w-3.5 h-3.5" /></button>
        </div>
        <div className="p-3 flex flex-col gap-2">
          <div className="text-[#3A3A3A]">To which cut do you want to update the schedule?</div>
          <label className="flex items-center gap-2">
            <span className="w-[110px]">Current Data Date</span>
            <input id="p6-f9-fecha" type="datetime-local" autoFocus value={v} onChange={e => setV(e.target.value)}
              className="h-[24px] flex-1 border border-[#A9A9A9] bg-white px-1.5 outline-none focus:border-[#3C7DE0]" />
          </label>
          <div className="flex flex-wrap gap-1.5 pl-[118px]">
            <button onClick={() => setV(actual.replace(' ', 'T'))} className="px-2 py-0.5 border border-[#B5B5B5] bg-white hover:bg-[#F7F7F7] cursor-pointer" title="Keep the current Data Date">Current · {fmt(actual)}</button>
            {sugerida && sugerida !== actual && (
              <button id="p6-f9-sugerida" onClick={() => setV(sugerida.replace(' ', 'T'))} className="px-2 py-0.5 border border-[#B5B5B5] bg-white hover:bg-[#F7F7F7] cursor-pointer"
                title="Saturday 16:00 of the last week with execution in the Master (as in Cut)">Last cut (Master) · {fmt(sugerida)}</button>
            )}
          </div>
          {atras && <div className="text-[#B45309]">Earlier than the current Data Date ({fmt(actual)}): actual dates after it will stay as they are.</div>}
          {pendientes && <div className="text-[#5A6A74]">There are unscheduled changes: they will be recalculated too.</div>}
          <div className="mt-1 pt-2 border-t border-[#D0D0D0] flex flex-col gap-1.5">
            <label className="flex items-center gap-2">
              <span className="w-[110px] flex items-center gap-1.5">
                <input id="p6-f9-mfb-con" type="checkbox" checked={conMfb} onChange={e => setConMfb(e.target.checked)} /> Must Finish By
              </span>
              <input id="p6-f9-mfb" type="datetime-local" disabled={!conMfb} value={vMfb} onChange={e => setVMfb(e.target.value)}
                className="h-[24px] flex-1 border border-[#A9A9A9] bg-white px-1.5 outline-none focus:border-[#3C7DE0] disabled:bg-[#F3F3F3] disabled:text-[#9A9A9A]" />
            </label>
            <div className="pl-[118px] text-[10.5px] text-[#5A6A74] leading-snug">
              Contractual finish date (P6 «Must Finish By», saved in the XER). Total Float is measured against it instead of the schedule's own finish: sequences that do not make it get negative float, and the Longest Path (the chain that drives the finish) gets Must Finish By − finish. Activities with their own constraints can be even more negative. Unchecked = float against the latest early finish.
              {finTemprano && <> Current early finish: <b>{fmt(finTemprano)}</b>{mfbFinal && <span className={dias(mfbFinal, finTemprano) < 0 ? 'text-[#B30000] font-semibold' : 'text-[#2B7F52] font-semibold'}> ({dias(mfbFinal, finTemprano) < 0 ? `${-dias(mfbFinal, finTemprano)} d late` : `${dias(mfbFinal, finTemprano)} d ahead`})</span>}.</>}
            </div>
          </div>
          <div id="p6-f9-fp" className="mt-1 pt-2 border-t border-[#D0D0D0] flex flex-col gap-1.5">
            <label className="flex items-center gap-1.5">
              <input id="p6-f9-fp-con" type="checkbox" checked={fpOn} onChange={e => setFpOn(e.target.checked)} /> Calculate multiple float paths
            </label>
            <div className={`pl-[22px] flex flex-col gap-1.5 ${fpOn ? '' : 'opacity-50 pointer-events-none'}`}>
              <div className="flex items-center gap-3">
                <span className="w-[88px]">Define by</span>
                <label className="flex items-center gap-1"><input id="p6-f9-fp-total" type="radio" checked={fpModo === 'total'} onChange={() => setFpModo('total')} /> Total Float</label>
                <label className="flex items-center gap-1"><input id="p6-f9-fp-libre" type="radio" checked={fpModo === 'libre'} onChange={() => setFpModo('libre')} /> Free Float</label>
              </div>
              <label className="flex items-center gap-2">
                <span className="w-[88px]">Number of paths</span>
                <input id="p6-f9-fp-n" type="number" min={1} max={1000} value={fpMax} onChange={e => setFpMax(e.target.value)}
                  className={`h-[22px] w-[64px] border bg-white px-1.5 outline-none focus:border-[#3C7DE0] ${fpN >= 1 && fpN <= 1000 ? 'border-[#A9A9A9]' : 'border-[#B30000]'}`} />
              </label>
              <label className="flex items-center gap-2">
                <span className="w-[88px]">Ending activity</span>
                <input id="p6-f9-fp-final" value={fpFin} onChange={e => setFpFin(e.target.value)} placeholder="Project finish"
                  className={`h-[22px] flex-1 border bg-white px-1.5 outline-none focus:border-[#3C7DE0] ${fpFinId === null ? 'border-[#B30000]' : 'border-[#A9A9A9]'}`} />
              </label>
              {fpFinId === null && <div className="text-[#B30000] text-[10.5px]">Activity ID not found.</div>}
              <div className="text-[10.5px] text-[#5A6A74] leading-snug">
                As P6 «Multiple Float Paths» (Float Path / Float Path Order columns). Path 1 runs back from the ending activity (blank = the one that finishes the project) through the most critical relationship; path 2, 3… start at the next most critical activity not yet in a path and join the earlier ones. Total Float: relationship total float; Free Float: relationship free float (driving).
              </div>
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2 px-3 py-2 border-t border-[#C8C8C8]">
          <button onClick={onCerrar} className="px-3 py-1 border border-[#A9A9A9] bg-white hover:bg-[#F7F7F7] cursor-pointer">Cancel</button>
          <button id="p6-f9-programar" disabled={!listo} onClick={() => onProgramar(fecha, mfbFinal, fpFinal)}
            className="px-3 py-1 bg-[#312E81] text-white font-semibold hover:bg-[#3F3A9E] cursor-pointer disabled:opacity-50">Schedule</button>
        </div>
      </div>
    </div>
  );
};

const CampoFecha: React.FC<{ valor: string; disabled?: boolean; className?: string; permitirVacio?: boolean; onConfirmar: (v: string) => void }> = ({ valor, disabled, className, permitirVacio, onConfirmar }) => {
  const [v, setV] = React.useState(valor);
  React.useEffect(() => { setV(valor); }, [valor]);
  const pendiente = v !== valor;
  const confirmar = () => {
    if (v === valor) return;
    if (!v && !permitirVacio) { setV(valor); return; }
    onConfirmar(v);
  };
  return (
    <input type="date" value={v} disabled={disabled} onChange={e => setV(e.target.value)} onBlur={confirmar}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); confirmar(); } if (e.key === 'Escape') setV(valor); }}
      title={pendiente ? 'Press Enter or leave the field to apply the date (Esc to undo)' : undefined}
      className={`${className ?? ''} ${pendiente ? '!border-[#E3A008] !bg-[#FFF8E1] !text-[#14212A]' : ''}`} />
  );
};

/** Iconos de la barra lateral (al estilo de P6). */
const IconoBarras = () => (
  <svg width="22" height="16" viewBox="0 0 22 16"><rect x="1" y="2" width="14" height="4" rx="1.5" fill="#2E9E3A" stroke="#1C6B25" /><rect x="6" y="9" width="15" height="4" rx="1.5" fill="#2E9E3A" stroke="#1C6B25" /></svg>
);
const IconoWbsLateral = () => (
  <svg width="22" height="16" viewBox="0 0 22 16"><rect x="2" y="1" width="11" height="8" fill="#2B5FD9" stroke="#1B3E91" /><rect x="8" y="6" width="11" height="8" fill="#3D7CF0" stroke="#1B3E91" /></svg>
);
const IconoRecursos = () => (
  <svg width="22" height="16" viewBox="0 0 22 16"><circle cx="8" cy="5" r="3.2" fill="#E8A33D" stroke="#9A6516" /><path d="M2 15 C2 10 14 10 14 15 Z" fill="#2E9E3A" stroke="#1C6B25" /><rect x="14" y="7" width="6" height="8" fill="#9FB8D9" stroke="#4A6A94" /></svg>
);
const IconoCritica: React.FC<{ activo: boolean }> = ({ activo }) => (
  <svg width="22" height="16" viewBox="0 0 22 16"><rect x="1" y="2" width="10" height="4" rx="1" fill={activo ? '#FFFFFF' : '#CD0000'} /><rect x="9" y="10" width="12" height="4" rx="1" fill={activo ? '#FFFFFF' : '#CD0000'} /><path d="M11 4 H13 V12 H9" fill="none" stroke={activo ? '#FFFFFF' : '#CD0000'} strokeWidth="1.2" /></svg>
);
const IconoLongest: React.FC<{ activo: boolean }> = ({ activo }) => (
  <svg width="22" height="16" viewBox="0 0 22 16"><path d="M2 8 H20" stroke={activo ? '#FFFFFF' : '#CD0000'} strokeWidth="3" strokeLinecap="round" /><path d="M16 4 L20 8 L16 12" fill="none" stroke={activo ? '#FFFFFF' : '#CD0000'} strokeWidth="2" /><circle cx="3" cy="8" r="2" fill={activo ? '#FFFFFF' : '#CD0000'} /></svg>
);

/** Icono de nodo WBS como el de P6 (dos carpetas azules superpuestas). */
const IconoWbs = () => (
  <svg width="16" height="14" viewBox="0 0 16 14" className="shrink-0">
    <rect x="0.5" y="0.5" width="10" height="8" fill="#2B5FD9" stroke="#1B3E91" />
    <rect x="5.5" y="5.5" width="10" height="8" fill="#3D7CF0" stroke="#1B3E91" />
  </svg>
);

/** Fecha corta numérica como en P6: 25-05-22. */
const fNum = (t: number | null | undefined) => {
  if (t == null || !isFinite(t)) return '';
  const d = new Date(t * 60000);
  return `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCFullYear()).slice(2)}`;
};

/** Siguiente ID libre a partir de otro (13.1.5 → 13.1.6; ABC → ABC.1). */
function siguienteCodigo(base: string, existe: (c: string) => boolean): string {
  if (!base) return '';
  const m = /^(.*?)(\d+)$/.exec(base);
  let c = m ? `${m[1]}${Number(m[2]) + 1}` : `${base}.1`;
  for (let k = 0; k < 500 && existe(c); k++) {
    const mm = /^(.*?)(\d+)$/.exec(c);
    c = mm ? `${mm[1]}${Number(mm[2]) + 1}` : `${c}.1`;
  }
  return c;
}

/** Diálogo para crear una actividad. */
const NuevaActividadDialog: React.FC<{
  m: ModeloP6; nodos: Map<string, Nodo>; wbsInicial: string; codigoBase: string;
  onCancelar: () => void;
  onCrear: (d: { wbsId: string; codigo: string; nombre: string; tipo: string; durHoras: number; relaciones: { rol: 'pred' | 'succ'; codigo: string; tipo: string }[] }) => string | null;
}> = ({ m, nodos, wbsInicial, codigoBase, onCancelar, onCrear }) => {
  const t = m.task;
  const codigos = React.useMemo(() => new Set(t.filas.map(f => celda(t, f, 'task_code').toLowerCase())), [t]);
  const [wbsId, setWbsId] = React.useState(wbsInicial);
  const [codigo, setCodigo] = React.useState(() => siguienteCodigo(codigoBase, c => codigos.has(c.toLowerCase())));
  const [nombre, setNombre] = React.useState('');
  const [tipo, setTipo] = React.useState('TT_Task');
  const [diasDur, setDiasDur] = React.useState('5');
  const [pred, setPred] = React.useState(codigoBase || '');
  const [succ, setSucc] = React.useState('');
  const [error, setError] = React.useState('');
  const opciones = React.useMemo(() => [...nodos.values()].sort((a, b) => a.codCompleto.localeCompare(b.codCompleto, 'es', { numeric: true })), [nodos]);
  const hd = 8;
  const inp = 'border border-[#D5DEE2] rounded-lg px-2 py-1.5 text-xs w-full';
  return (
    <div className="fixed inset-0 z-[130] bg-slate-900/40 flex items-center justify-center p-4" onMouseDown={onCancelar}>
      <form onMouseDown={e => e.stopPropagation()} onSubmit={e => {
        e.preventDefault();
        const rels: { rol: 'pred' | 'succ'; codigo: string; tipo: string }[] = [];
        if (pred.trim()) rels.push({ rol: 'pred', codigo: pred.trim(), tipo: 'FS' });
        if (succ.trim()) rels.push({ rol: 'succ', codigo: succ.trim(), tipo: 'FS' });
        const err = onCrear({ wbsId, codigo: codigo.trim(), nombre: nombre.trim(), tipo, durHoras: (Number(diasDur) || 0) * hd, relaciones: rels });
        if (err) setError(err);
      }} className="bg-white rounded-2xl shadow-2xl w-full max-w-lg p-5 space-y-3 text-xs">
        <div className="flex items-center gap-2"><Plus className="w-4 h-4 text-[#312E81]" /><h3 className="text-sm font-bold">Add Activity</h3></div>
        <label className="block space-y-1"><span className="text-[#5A6A74]">WBS</span>
          <select value={wbsId} onChange={e => setWbsId(e.target.value)} className={inp}>
            {opciones.map(n => <option key={n.id} value={n.id}>{n.codCompleto} · {n.nombre}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-3 gap-2">
          <label className="block space-y-1 col-span-1"><span className="text-[#5A6A74]">Activity ID</span>
            <input value={codigo} onChange={e => setCodigo(e.target.value)} className={inp} autoFocus required />
          </label>
          <label className="block space-y-1 col-span-2"><span className="text-[#5A6A74]">Activity Name</span>
            <input value={nombre} onChange={e => setNombre(e.target.value)} className={inp} required />
          </label>
          <label className="block space-y-1"><span className="text-[#5A6A74]">Activity Type</span>
            <select value={tipo} onChange={e => setTipo(e.target.value)} className={inp}>
              <option value="TT_Task">Task Dependent</option>
              <option value="TT_Mile">Start Milestone</option>
              <option value="TT_FinMile">Finish Milestone</option>
            </select>
          </label>
          <label className="block space-y-1"><span className="text-[#5A6A74]">Original Duration (d)</span>
            <input type="number" min="0" step="0.5" value={tipo === 'TT_Task' ? diasDur : '0'} disabled={tipo !== 'TT_Task'} onChange={e => setDiasDur(e.target.value)} className={inp} />
          </label>
          <div />
          <label className="block space-y-1 col-span-3 sm:col-span-1"><span className="text-[#5A6A74]">Predecessor (FS, optional)</span>
            <input value={pred} onChange={e => setPred(e.target.value)} placeholder="ID" className={inp} />
          </label>
          <label className="block space-y-1 col-span-3 sm:col-span-1"><span className="text-[#5A6A74]">Successor (FS, optional)</span>
            <input value={succ} onChange={e => setSucc(e.target.value)} placeholder="ID" className={inp} />
          </label>
        </div>
        <p className="text-[11px] text-[#5A6A74]">It is added as «Not Started» with the calendar of its WBS. Dates are calculated when you press «Schedule (F9)». Relationships can be adjusted later in its tab.</p>
        {error && <p className="text-[11.5px] text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onCancelar} className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 cursor-pointer">Cancel</button>
          <button type="submit" className="px-3 py-1.5 rounded-lg bg-[#312E81] text-white font-bold cursor-pointer">Add Activity</button>
        </div>
      </form>
    </div>
  );
};

/**
 * Selector del WBS de la actividad (pestaña General; decisiones del 4 y 5-dic-2026): muestra el WBS actual con su
 * código dentro del proyecto (p. ej. «3.6») y, al admin, un árbol plegable con el código jerárquico de cada WBS
 * (se abre con los capítulos y la rama del WBS actual desplegada; ▸/▾ o ←/→ pliegan y despliegan, «+ all» / «− all»)
 * y búsqueda por código o nombre (lista plana con los ancestros de cada coincidencia). Se dibuja con posición fija
 * junto al campo (el panel tiene scroll y la recortaría).
 */
const SelectorWbs: React.FC<{ opciones: OpcionWbs[]; actual: string; editable: boolean; onElegir: (id: string) => void; clase: string }> = ({ opciones, actual, editable, onElegir, clase }) => {
  const [abierto, setAbierto] = React.useState(false);
  const [busca, setBusca] = React.useState('');
  const [pos, setPos] = React.useState<{ left: number; top?: number; bottom?: number; width: number }>({ left: 0, width: 460 });
  const [act, setAct] = React.useState(0);
  const [desplegados, setDesplegados] = React.useState<Set<string>>(new Set());
  const boton = React.useRef<HTMLButtonElement>(null);
  const lista = React.useRef<HTMLDivElement>(null);
  const caja = React.useRef<HTMLDivElement>(null);
  const porId = React.useMemo(() => new Map(opciones.map(o => [o.id, o])), [opciones]);
  const op = porId.get(actual);
  const texto = op ? `${op.rel} · ${op.nombre}` : '—';
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const ancestros = React.useCallback((id: string) => {
    const out: string[] = [];
    for (let p = porId.get(id)?.padre; p; p = porId.get(p)?.padre) out.push(p);
    return out;
  }, [porId]);
  const q = norm(busca.trim());
  const visibles = React.useMemo(() => {
    if (q) {
      // Coincidencias por código (completo o del proyecto) o nombre, con sus ancestros para ver dónde están
      const si = new Set<string>();
      for (const o of opciones) if (norm(o.rel).startsWith(q) || norm(o.codigo).startsWith(q) || norm(o.nombre).includes(q)) { si.add(o.id); ancestros(o.id).forEach(a => si.add(a)); }
      return opciones.filter(o => si.has(o.id));
    }
    // Árbol: solo lo que tiene todos sus ancestros desplegados (la lista viene en orden de árbol)
    const out: OpcionWbs[] = [];
    let cortar = Infinity;
    for (const o of opciones) {
      if (o.nivel > cortar) continue;
      cortar = Infinity;
      out.push(o);
      if (o.hijos && !desplegados.has(o.id)) cortar = o.nivel;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opciones, q, desplegados, ancestros]);
  const coincide = (o: OpcionWbs) => !!q && (norm(o.rel).startsWith(q) || norm(o.codigo).startsWith(q) || norm(o.nombre).includes(q));
  React.useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node) && !boton.current?.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, [abierto]);
  React.useEffect(() => { // al abrir, la lista se sitúa en el WBS actual
    if (!abierto) return;
    requestAnimationFrame(() => lista.current?.querySelector(`[data-wbs-opcion="${actual}"]`)?.scrollIntoView({ block: 'center' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto]);
  const abrir = () => {
    const r = boton.current!.getBoundingClientRect();
    const width = Math.max(r.width, 480);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    setPos(r.top > window.innerHeight - r.bottom ? { left, bottom: window.innerHeight - r.top + 2, width } : { left, top: r.bottom + 2, width });
    setBusca('');
    // Raíz y rama del WBS actual desplegadas: se ven los capítulos (1, 2, 3…) y dónde está la actividad
    const d = new Set<string>(opciones.filter(o => o.nivel === 0).map(o => o.id));
    ancestros(actual).forEach(a => d.add(a));
    setDesplegados(d);
    // Fila activa = el WBS actual en la lista que se verá
    let k = 0, cortar = Infinity, n = 0;
    for (const o of opciones) {
      if (o.nivel > cortar) continue;
      cortar = Infinity;
      if (o.id === actual) k = n;
      n++;
      if (o.hijos && !d.has(o.id)) cortar = o.nivel;
    }
    setAct(k);
    setAbierto(true);
  };
  const alternar = (id: string, abrirlo?: boolean) => setDesplegados(prev => {
    const n = new Set(prev);
    if (abrirlo ?? !n.has(id)) n.add(id); else n.delete(id);
    return n;
  });
  const elegir = (id: string) => { setAbierto(false); if (id !== actual) onElegir(id); };
  const verFila = (k: number) => requestAnimationFrame(() => lista.current?.children[k]?.scrollIntoView({ block: 'nearest' }));
  return (
    <>
      <button ref={boton} id="p6-act-wbs" type="button" disabled={!editable} onClick={() => (abierto ? setAbierto(false) : abrir())}
        title={editable ? `${op ? `${op.codigo} · ${op.nombre}` : '—'}\nClick to move the activity to another WBS` : texto}
        className={`${clase} !flex items-center gap-1 text-left ${editable ? 'cursor-pointer hover:border-[#3C7DE0]' : ''}`}>
        <span className="truncate flex-1">{op ? <><b className="font-mono font-semibold">{op.rel}</b> · {op.nombre}</> : '—'}</span>{editable && <span className="text-[9px] text-[#5A6A74]">▾</span>}
      </button>
      {abierto && (
        <div ref={caja} id="p6-act-wbs-menu" className="fixed z-[80] bg-white border border-[#A9A9A9] shadow-xl rounded-sm flex flex-col text-[11px]"
          style={{ left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width, maxHeight: 420 }}>
          <div className="flex items-center gap-1 m-1.5">
            <input autoFocus value={busca} placeholder="Find WBS by code (e.g. 3.6) or name…" id="p6-act-wbs-buscar"
              onChange={e => { setBusca(e.target.value); setAct(0); }}
              onKeyDown={e => {
                const o = visibles[act];
                if (e.key === 'Escape') setAbierto(false);
                else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  const k = Math.min(visibles.length - 1, Math.max(0, act + (e.key === 'ArrowDown' ? 1 : -1)));
                  setAct(k); verFila(k);
                } else if (!q && o && e.key === 'ArrowRight' && o.hijos) { e.preventDefault(); alternar(o.id, true); }
                else if (!q && o && e.key === 'ArrowLeft') {
                  e.preventDefault();
                  if (o.hijos && desplegados.has(o.id)) alternar(o.id, false);
                  else { const k = visibles.findIndex(v => v.id === o.padre); if (k >= 0) { setAct(k); verFila(k); } }
                } else if (e.key === 'Enter' && o) elegir(o.id);
              }}
              className="flex-1 h-[24px] border border-[#A9A9A9] px-1.5 outline-none focus:border-[#3C7DE0]" />
            {!q && <>
              <button type="button" id="p6-act-wbs-abrir" title="Expand all" onClick={() => setDesplegados(new Set(opciones.filter(o => o.hijos).map(o => o.id)))}
                className="h-[24px] px-1.5 border border-[#C3C3C3] bg-[#F4F4F4] hover:bg-white cursor-pointer">+ all</button>
              <button type="button" id="p6-act-wbs-plegar" title="Collapse to chapters" onClick={() => { setDesplegados(new Set(opciones.filter(o => o.nivel === 0).map(o => o.id))); setAct(0); }}
                className="h-[24px] px-1.5 border border-[#C3C3C3] bg-[#F4F4F4] hover:bg-white cursor-pointer">− all</button>
            </>}
          </div>
          <div ref={lista} className="overflow-auto flex-1 border-t border-[#E0E0E0]">
            {visibles.map((o, k) => {
              const abiertoNodo = !!q || desplegados.has(o.id);
              return (
                <div key={o.id} data-wbs-opcion={o.id} data-wbs-codigo={o.rel} onMouseDown={e => { e.preventDefault(); elegir(o.id); }} onMouseEnter={() => setAct(k)}
                  title={`${o.codigo} · ${o.nombre}${o.hijos ? ` · ${o.hijos} child WBS` : ''}`}
                  className={`flex items-center gap-1.5 h-[21px] pr-2 cursor-pointer border-b border-[#F2F2F2] ${k === act ? 'bg-[#EEF0FB]' : ''} ${o.id === actual ? 'font-bold text-[#312E81]' : q && !coincide(o) ? 'text-[#8A949B]' : 'text-[#1A1A1A]'} ${o.nivel === 1 && !q ? 'bg-[#F7F8FC]' : ''}`}
                  style={{ paddingLeft: 4 + o.nivel * 12 }}>
                  {o.hijos && !q
                    ? <span data-wbs-alternar={o.id} onMouseDown={e => { e.preventDefault(); e.stopPropagation(); alternar(o.id); }}
                        className="w-3 shrink-0 text-center text-[9px] text-[#5A6A74] hover:text-[#312E81]">{abiertoNodo ? '▾' : '▸'}</span>
                    : <span className="w-3 shrink-0" />}
                  <span className={`font-mono text-[10.5px] shrink-0 ${o.nivel <= 1 ? 'font-semibold' : ''}`}>{o.rel}</span>
                  <span className="truncate">{o.nombre}</span>
                  {o.id === actual && <span className="ml-auto text-[9.5px] shrink-0">current</span>}
                </div>
              );
            })}
            {!visibles.length && <div className="px-2 py-2 text-[#5A6A74]">No WBS matches.</div>}
          </div>
          <div className="px-2 py-1 border-t border-[#E0E0E0] text-[10px] text-[#5A6A74]">{q ? `${visibles.filter(coincide).length} matches` : `${visibles.length} shown of ${opciones.length} WBS`} · ↑/↓ · ←/→ collapse/expand · Enter choose · Esc · unsaved until «Save»</div>
        </div>
      )}
    </>
  );
};

/** Panel inferior con los detalles de la actividad (como el de P6). */
const PanelActividad: React.FC<{
  m: ModeloP6; i: number; editable: boolean; cambios: Cambio[]; version: number;
  onCambio: (log: Cambio[]) => void; onCerrar: () => void; onEliminar: () => void; onNavegar: (dir: 1 | -1) => void;
  onIr: (i: number) => void; onProgramar?: () => void;
}> = ({ m, i, editable, cambios, version, onCambio, onCerrar, onEliminar, onNavegar, onIr, onProgramar }) => {
  const [pest, setPest] = React.useState<'general' | 'estado' | 'recursos' | 'relaciones' | 'notas' | 'cambios' | 'udf'>('estado');
  const [udfBusca, setUdfBusca] = React.useState('');
  const [udfSoloConValor, setUdfSoloConValor] = React.useState(false);
  const [nuevoCod, setNuevoCod] = React.useState('');
  const [nuevoTipo, setNuevoTipo] = React.useState('FS');
  const [nuevoLag, setNuevoLag] = React.useState('0');
  const [nuevoRol, setNuevoRol] = React.useState<'pred' | 'succ'>('pred');
  const t = m.task;
  const f = t.filas[i];
  const g = (c: string) => celda(t, f, c);
  const cal = m.calendarios.get(g('clndr_id'));
  const hd = cal?.horasDia || 8;
  const estado = g('status_code');
  // Hitos (decisión del 10-dic-2026): el de inicio solo tiene «Started» y el de fin solo «Finished», como P6
  const hitoIni = g('task_type') === 'TT_Mile', hitoFin = g('task_type') === 'TT_FinMile';
  const log = () => [...cambios];
  const editar = (e: EdicionActividad) => { const l = log(); editarActividad(m, i, e, l); onCambio(l); };
  const fechaInput = (s: string) => s.slice(0, 10);

  const rels = React.useMemo(() => {
    const p = m.pred;
    const id = g('task_id');
    const out: { fila: number; otra: number; tipo: string; lag: number; rol: 'pred' | 'succ' }[] = [];
    p.filas.forEach((fr, k) => {
      const a = celda(p, fr, 'pred_task_id'), b = celda(p, fr, 'task_id');
      if (b === id) { const o = m.porId.get(a); if (o !== undefined) out.push({ fila: k, otra: o, tipo: celda(p, fr, 'pred_type').replace('PR_', ''), lag: Number(celda(p, fr, 'lag_hr_cnt')) || 0, rol: 'pred' }); }
      if (a === id) { const o = m.porId.get(b); if (o !== undefined) out.push({ fila: k, otra: o, tipo: celda(p, fr, 'pred_type').replace('PR_', ''), lag: Number(celda(p, fr, 'lag_hr_cnt')) || 0, rol: 'succ' }); }
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, i, version]);

  // Relaciones conductoras («Driving» de P6) y holgura de cada relación, con las fechas que muestra el cronograma
  const holgurasRel = React.useMemo(() => {
    const out = new Map<number, number | null>(); // fila de TASKPRED → holgura en horas (≤ 0 = conductora)
    if (pest !== 'relaciones' || !rels.length) return out;
    const { acts } = entradasCpm(m);
    const ssTemprano = lagSsDesdeInicioTemprano(m);
    const fecha = (k: number, c: string) => aMinutos(celda(t, t.filas[k], c)) ?? undefined;
    const usar = new Set<number>([i, ...rels.map(x => x.otra)]);
    for (const k of usar) {
      const a = acts[k];
      if (a.estado === 'Terminada') { a.ES = fecha(k, 'act_start_date') ?? fecha(k, 'early_start_date'); a.EF = fecha(k, 'act_end_date') ?? fecha(k, 'early_end_date'); }
      else { a.ES = fecha(k, 'early_start_date'); a.EF = fecha(k, 'early_end_date'); }
      // Base de los SS/SF como en el motor (P6: «SS lag from Early Start» en actividades en curso)
      if (a.estado === 'EnCurso' && ssTemprano && a.inicioReal != null) { a.inicioSS = a.ES; a.lagConsumido = a.cal.entre(a.inicioReal, Math.max(a.inicioReal, m.fechaDatos)); }
    }
    for (const x of rels) {
      const rel = { pred: x.rol === 'pred' ? x.otra : i, succ: x.rol === 'pred' ? i : x.otra, tipo: x.tipo as TipoRel, lag: x.lag * 60 };
      const h = holguraRelacion(acts, rel);
      out.set(x.fila, h == null ? null : h / 60);
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, i, version, pest, rels]);

  const asignaciones = React.useMemo(() => {
    const tr = m.xer.tablas.get('TASKRSRC');
    const rs = m.xer.tablas.get('RSRC');
    const nombres = new Map((rs?.filas || []).map(fr => [celda(rs!, fr, 'rsrc_id'), celda(rs!, fr, 'rsrc_name')]));
    return (tr?.filas || []).filter(fr => celda(tr!, fr, 'task_id') === g('task_id')).map(fr => {
      const n = (c: string) => Number(celda(tr!, fr, c)) || 0;
      return { recurso: nombres.get(celda(tr!, fr, 'rsrc_id')) || celda(tr!, fr, 'rsrc_id'), qP: n('target_qty'), qR: n('act_reg_qty'), qF: n('remain_qty'), cP: n('target_cost'), cR: n('act_reg_cost'), cF: n('remain_cost') };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, i, version]);

  const Campo: React.FC<{ etq: string; children: React.ReactNode }> = ({ etq, children }) => (
    <label className="flex flex-col gap-0.5 text-[10.5px] text-[#5A6A74]"><span>{etq}</span>{children}</label>
  );
  const inp = 'border border-[#D5DEE2] rounded px-1.5 py-1 text-[11.5px] text-[#14212A] bg-white disabled:bg-[#F5F8F9] disabled:text-[#5A6A74]';

  // Valores al estilo de la pestaña «Status» de P6
  const num = (c: string) => Number(g(c)) || 0;
  // Panel de la actividad: duraciones y holguras en días enteros, como P6
  const d = (h: number) => (Math.round(h / hd) || 0).toLocaleString('en-US');
  const dEnt = (h: number) => Math.round(h / hd) || 0;
  const actIni = aMinutos(g('act_start_date')), actFin = aMinutos(g('act_end_date'));
  const durReal = actIni != null && cal ? cal.entre(actIni, estado === 'TK_Complete' && actFin != null ? actFin : Math.max(actIni, m.fechaDatos)) / 60 : 0;
  const durRest = estado === 'TK_Complete' ? 0 : num('remain_drtn_hr_cnt');
  const proyecto = (() => { const pj = m.xer.tablas.get('PROJECT'); return pj?.filas[0] ? celda(pj, pj.filas[0], 'proj_short_name') : ''; })();
  const memos = React.useMemo(() => {
    const tm = m.xer.tablas.get('TASKMEMO');
    const mt = m.xer.tablas.get('MEMOTYPE');
    const tipos = new Map((mt?.filas || []).map(fr => [celda(mt!, fr, 'memo_type_id'), celda(mt!, fr, 'memo_type')]));
    const limpiar = (h: string) => h.replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\x7f\x7f/g, '\n').trim();
    return (tm?.filas || []).filter(fr => celda(tm!, fr, 'task_id') === g('task_id')).map(fr => ({ tipo: tipos.get(celda(tm!, fr, 'memo_type_id')) || 'Note', texto: limpiar(celda(tm!, fr, 'task_memo')) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, i, version]);
  const opcionesWbs = React.useMemo(() => listaWbs(m),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, version]);
  const udfs = React.useMemo(() => udfsDeActividad(m, i),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, i, version]);
  const fechaPorDefecto = (campoTemprano: string, hora: string) => {
    // Al marcar «Comenzada/Terminada», P6 propone la fecha temprana (sin pasar de la fecha de datos)
    const t0 = aMinutos(g(campoTemprano));
    const v = t0 != null && t0 <= m.fechaDatos ? t0 : m.fechaDatos;
    return `${aTexto(v).slice(0, 10)} ${hora}`;
  };

  /**
   * Fin previsto editable en «Status» sin marcar «Finished» (decisión del 2-dic-2026): la fecha que se ve es el fin
   * temprano; al cambiarla, la duración restante (en curso) o la original (sin iniciar) pasa a ser el tiempo laborable
   * desde el inicio restante (en curso: no antes de la fecha de datos) hasta el fin de la jornada de ese día, en el
   * calendario de la actividad, y se reprograma (F9). La lógica puede moverla después si sus predecesoras empujan.
   */
  const cambiarFinPrevisto = (v: string) => {
    if (!cal) return;
    const fin = cal.aFin(aMinutos(`${v} 23:59`) ?? m.fechaDatos);
    const es = aMinutos(g('early_start_date'));
    const inicio = cal.aInicio(estado === 'TK_Active' ? Math.max(m.fechaDatos, es ?? m.fechaDatos) : es ?? m.fechaDatos);
    if (fin < inicio) { window.alert(`The forecast finish cannot be before the ${estado === 'TK_Active' ? 'remaining start / Data Date' : 'start'} (${fNum(inicio)}).`); return; }
    const h = Math.round(cal.entre(inicio, fin) / 60 * 100) / 100;
    editar(estado === 'TK_Active' ? { durRestante: h } : { durOriginal: h });
    onProgramar?.();
  };

  // Estilo P6: cajas grises con título y campos blancos
  const caja = 'h-[22px] w-full border border-[#A9A9A9] bg-white px-1.5 text-[11px] text-[#1A1A1A] outline-none focus:border-[#3C7DE0] disabled:bg-[#F3F3F3] disabled:text-[#6B6B6B]';
  const soloLectura = 'h-[22px] w-full border border-[#BDBDBD] bg-[#EFEFEF] px-1.5 text-[11px] text-[#1A1A1A] flex items-center truncate';
  const tabsP6: [typeof pest, string][] = [['general', 'General'], ['estado', 'Status'], ['recursos', `Resources (${asignaciones.length})`], ['relaciones', `Relationships (${rels.length})`], ['notas', `Notebook (${memos.length})`], ['cambios', `Changes (${cambios.length})`], ['udf', `User Defined (${udfs.filter(u => u.valor !== '').length})`]];

  return (
    <div className="h-[318px] shrink-0 bg-[#F0F0F0] border-t-2 border-[#9A9A9A] flex flex-col">
      {/* Pestañas como en P6 */}
      <div className="flex items-end gap-0 px-1 pt-1 border-b border-[#B5B5B5] bg-[#E1E1E1] text-[11px]">
        {tabsP6.map(([k, etq]) => (
          <button key={k} onClick={() => setPest(k)}
            className={`px-2.5 py-[3px] border border-b-0 -mb-px cursor-pointer ${pest === k ? 'bg-[#F0F0F0] border-[#B5B5B5] text-[#1A1A1A] font-semibold' : 'bg-[#E1E1E1] border-transparent text-[#3A3A3A] hover:bg-[#EBEBEB]'}`}>{etq}</button>
        ))}
        <div className="ml-auto flex items-center gap-1 pb-0.5">
          {editable && (
            <button onClick={onEliminar} className="px-2 py-0.5 rounded text-red-700 hover:bg-red-50 flex items-center gap-1 cursor-pointer" title="Delete this activity">
              <Trash2 className="w-3.5 h-3.5" /> Delete
            </button>
          )}
          <button onClick={onCerrar} className="p-1 hover:bg-white rounded cursor-pointer" title="Close"><X className="w-3.5 h-3.5" /></button>
        </div>
      </div>
      {/* Cabecera: actividad, nombre y proyecto */}
      <div className="flex items-center gap-3 px-2 py-1.5 text-[11px] text-[#1A1A1A]" key={`cab-${i}-${version}`}>
        <div className="flex flex-col border border-[#A9A9A9] bg-[#F7F7F7]">
          <button onClick={() => onNavegar(-1)} title="Previous activity" className="px-3 leading-[10px] text-[9px] hover:bg-white cursor-pointer">▲</button>
          <button onClick={() => onNavegar(1)} title="Next activity" className="px-3 leading-[10px] text-[9px] hover:bg-white cursor-pointer border-t border-[#D0D0D0]">▼</button>
        </div>
        <span>Activity</span>
        <div className={`${soloLectura} !w-[230px] font-mono`}>{g('task_code')}</div>
        <input className={`${caja} !w-auto flex-1 min-w-[200px]`} disabled={!editable} defaultValue={g('task_name')} title="Activity name"
          onBlur={e => e.target.value !== g('task_name') && editar({ nombre: e.target.value })}
          onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
        <span className="ml-4">Project</span>
        <div className={`${soloLectura} !w-[260px]`}>{proyecto}</div>
      </div>
      <div className="flex-1 overflow-auto px-2 pb-2">
        {pest === 'estado' && (
          <div className="grid grid-cols-[minmax(260px,1fr)_minmax(560px,2.2fr)_minmax(260px,1fr)] gap-2 h-full" key={`${i}-${version}`}>
            <div className="flex flex-col gap-2">
              <Caja titulo={`Duration (days of ${hd} h)`}>
                <Fila etq="Original">
                  <input type="number" step="1" min="0" className={`${caja} text-right`} disabled={!editable || estado === 'TK_Complete'} defaultValue={dEnt(num('target_drtn_hr_cnt'))}
                    onBlur={e => { const n = Number(e.target.value); if (n !== dEnt(num('target_drtn_hr_cnt'))) editar({ durOriginal: n * hd }); }} />
                </Fila>
                <Fila etq="Actual"><div className={`${soloLectura} justify-end`}>{d(durReal)}</div></Fila>
                <Fila etq="Remaining">
                  <input type="number" step="1" min="0" className={`${caja} text-right`} disabled={!editable || estado === 'TK_Complete'} defaultValue={dEnt(durRest)}
                    onBlur={e => { const n = Number(e.target.value); if (n !== dEnt(durRest)) editar({ durRestante: n * hd }); }} />
                </Fila>
                <Fila etq="At Complete"><div className={`${soloLectura} justify-end`}>{d(durReal + durRest)}</div></Fila>
              </Caja>
              <Caja titulo="Float (days)">
                <Fila etq="Total Float"><div className={`${soloLectura} justify-end`}>{g('total_float_hr_cnt') === '' || estado === 'TK_Complete' ? '' : d(num('total_float_hr_cnt'))}</div></Fila>
                <Fila etq="Free Float"><div className={`${soloLectura} justify-end`}>{g('free_float_hr_cnt') === '' || estado === 'TK_Complete' ? '' : d(num('free_float_hr_cnt'))}</div></Fila>
              </Caja>
            </div>
            <div className="flex flex-col gap-2">
              <Caja titulo={`Status · ${ESTADO_TXT[estado] || estado}`}>
                <div className="grid grid-cols-2 gap-x-6 gap-y-[5px]">
                  <Fila etq={<label className="flex items-center gap-1.5 cursor-pointer" title={hitoFin ? 'Finish milestone: as in P6 it only has an actual finish (check «Finished»)' : hitoIni ? 'Start milestone: as in P6, the actual start completes it' : undefined}><input type="checkbox" disabled={!editable || hitoFin} checked={!!g('act_start_date')}
                    onChange={e => editar({ inicioReal: e.target.checked ? fechaPorDefecto('early_start_date', '08:00') : null, ...(e.target.checked ? {} : { finReal: null }) })} /> Started</label>}>
                    <CampoFecha className={caja} disabled={!editable || !g('act_start_date') || hitoFin} valor={fechaInput(g('act_start_date'))}
                      onConfirmar={v => editar({ inicioReal: `${v} 08:00` })} />
                  </Fila>
                  <Fila etq="Physical %">
                    <input type="number" min="0" max="100" step="1" className={`${caja} text-right`} disabled={!editable} defaultValue={Math.round(num('phys_complete_pct') * 10) / 10}
                      onBlur={e => { const v = Number(e.target.value); if (v !== num('phys_complete_pct')) editar({ avance: v }); }} />
                  </Fila>
                  <Fila etq={<label className="flex items-center gap-1.5 cursor-pointer" title={hitoIni ? 'Start milestone: as in P6 it only has an actual start (check «Started»)' : hitoFin ? 'Finish milestone: as in P6, the actual finish completes it' : undefined}><input type="checkbox" disabled={!editable || hitoIni || (!hitoFin && !g('act_start_date'))} checked={!!g('act_end_date')}
                    onChange={e => editar({ finReal: e.target.checked ? fechaPorDefecto('early_end_date', '16:00') : null })} /> Finished</label>}>
                    {g('act_end_date')
                      ? <CampoFecha className={caja} disabled={!editable || hitoIni} valor={fechaInput(g('act_end_date'))}
                          onConfirmar={v => editar({ finReal: `${v} 16:00` })} />
                      : <div title={editable ? 'Forecast finish (Early Finish). Change it to set the Remaining Duration (Original if Not Started) so the activity finishes that day; the schedule is recalculated (F9). Check «Finished» to record an actual finish.' : 'Forecast finish (Early Finish)'}>
                          <CampoFecha className={`${caja} !text-[#1F5FBF] italic`} disabled={!editable} valor={fechaInput(g('early_end_date'))}
                            onConfirmar={cambiarFinPrevisto} />
                        </div>}
                  </Fila>
                  <Fila etq="Suspend"><div className={soloLectura}>{fNum(aMinutos(g('suspend_date')))}</div></Fila>
                  <Fila etq="Exp Finish"><div className={soloLectura}>{fNum(aMinutos(g('expect_end_date')))}</div></Fila>
                  <Fila etq="Resume"><div className={soloLectura}>{fNum(aMinutos(g('resume_date')))}</div></Fila>
                </div>
              </Caja>
              <Caja titulo="Constraints">
                <div className="grid grid-cols-2 gap-x-6 gap-y-[5px]">
                  <Fila etq="Primary">
                    <select className={caja} disabled={!editable} defaultValue={g('cstr_type')}
                      onChange={e => editar({ restriccion: e.target.value ? { tipo: e.target.value, fecha: g('cstr_date') || aTexto(m.fechaDatos) } : null })}>
                      {RESTRICCIONES.map(([v, l]) => <option key={v} value={v}>{v ? l : '< None >'}</option>)}
                    </select>
                  </Fila>
                  <Fila etq="Secondary">
                    <select className={caja} disabled defaultValue={g('cstr_type2')}>
                      <option value="">{'< None >'}</option>
                      {RESTRICCIONES.filter(([v]) => v).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      {g('cstr_type2') && !RESTRICCIONES.some(([v]) => v === g('cstr_type2')) && <option value={g('cstr_type2')}>{g('cstr_type2')}</option>}
                    </select>
                  </Fila>
                  <Fila etq="Date">
                    <CampoFecha className={caja} disabled={!editable || !g('cstr_type') || g('cstr_type') === 'CS_ALAP'} valor={fechaInput(g('cstr_date'))}
                      onConfirmar={v => editar({ restriccion: { tipo: g('cstr_type'), fecha: `${v} ${g('cstr_type').startsWith('CS_ME') ? '16:00' : '08:00'}` } })} />
                  </Fila>
                  <Fila etq="Date"><div className={soloLectura}>{fNum(aMinutos(g('cstr_date2')))}</div></Fila>
                </div>
              </Caja>
            </div>
            <Caja titulo="Labor Units (h)" className="self-start">
              {[['Budgeted', num('target_work_qty')], ['Actual', num('act_work_qty')], ['Remaining', num('remain_work_qty')], ['At Complete', num('act_work_qty') + num('remain_work_qty')]].map(([etq, v]) => (
                <Fila key={etq as string} etq={etq}><div className={`${soloLectura} justify-end`}>{(v as number).toLocaleString('en-US', { maximumFractionDigits: 2 })}</div></Fila>
              ))}
            </Caja>
          </div>
        )}
        {pest === 'general' && (
          <div className="grid grid-cols-3 gap-2" key={`g-${i}-${version}`}>
            <Caja titulo="Activity">
              <Fila etq="Activity Type">{<div className={soloLectura}>{({ TT_Task: 'Task Dependent', TT_Rsrc: 'Resource Dependent', TT_Mile: 'Start Milestone', TT_FinMile: 'Finish Milestone', TT_LOE: 'Level of Effort', TT_WBS: 'WBS Summary' } as Record<string, string>)[g('task_type')] || g('task_type')}</div>}</Fila>
              <Fila etq="Duration Type"><div className={soloLectura}>{({ DT_FixedDUR2: 'Fixed Duration and Units', DT_FixedDrtn: 'Fixed Duration and Units/Time', DT_FixedQty: 'Fixed Units', DT_FixedRate: 'Fixed Units/Time' } as Record<string, string>)[g('duration_type')] || g('duration_type')}</div></Fila>
              <Fila etq="% Complete Type"><div className={soloLectura}>{({ CP_Phys: 'Physical', CP_Drtn: 'Duration', CP_Units: 'Units' } as Record<string, string>)[g('complete_pct_type')] || g('complete_pct_type')}</div></Fila>
              <Fila etq="Calendar"><div className={soloLectura} title={cal?.nombre}>{cal?.nombre || '—'}</div></Fila>
            </Caja>
            <Caja titulo="WBS">
              <Fila etq="WBS"><SelectorWbs opciones={opcionesWbs} actual={g('wbs_id')} editable={editable} clase={editable ? caja : soloLectura}
                onElegir={id => { const l = log(); const err = moverActividadWbs(m, i, id, l); if (err) window.alert(err); else onCambio(l); }} /></Fila>
              <Fila etq="Critical"><div className={soloLectura}>{g('driving_path_flag') === 'Y' ? 'On the Longest Path' : (g('total_float_hr_cnt') !== '' && num('total_float_hr_cnt') <= 0 && estado !== 'TK_Complete') ? 'Critical (Total Float ≤ 0)' : 'Not critical'}</div></Fila>
              <Fila etq="Added"><div className={soloLectura}>{fNum(aMinutos(g('create_date')))}{g('create_user') ? ` · ${g('create_user')}` : ''}</div></Fila>
              <Fila etq="Last Modified"><div className={soloLectura}>{fNum(aMinutos(g('update_date')))}{g('update_user') ? ` · ${g('update_user')}` : ''}</div></Fila>
            </Caja>
            <Caja titulo="Dates">
              <Fila etq="Early Start / Finish"><div className={soloLectura}>{fNum(aMinutos(g('early_start_date')))} → {fNum(aMinutos(g('early_end_date')))}</div></Fila>
              <Fila etq="Late Start / Finish"><div className={soloLectura}>{fNum(aMinutos(g('late_start_date')))} → {fNum(aMinutos(g('late_end_date')))}</div></Fila>
              <Fila etq="Planned"><div className={soloLectura}>{fNum(aMinutos(g('target_start_date')))} → {fNum(aMinutos(g('target_end_date')))}</div></Fila>
              <Fila etq="Actual"><div className={soloLectura}>{fNum(actIni)}{actFin != null ? ` → ${fNum(actFin)}` : ''}</div></Fila>
            </Caja>
          </div>
        )}
        {pest === 'udf' && (
          <div className="flex flex-col gap-1.5 text-[11px]" key={`udf-${i}-${version}`}>
            <div className="flex items-center gap-3">
              <input value={udfBusca} onChange={e => setUdfBusca(e.target.value)} placeholder="Find field…" className={`${caja} !w-56`} />
              <label className="flex items-center gap-1.5 cursor-pointer"><input type="checkbox" checked={udfSoloConValor} onChange={e => setUdfSoloConValor(e.target.checked)} /> With value only</label>
              <span className="text-[#5A6A74]">{udfs.length} activity user defined fields{editable ? ' · saved when you leave the field' : ''}</span>
            </div>
            <table className="w-full border-collapse bg-white border border-[#C3C3C3]">
              <thead className="bg-[#EAEAEA] text-[10.5px] text-[#3A3A3A] text-left sticky top-0">
                <tr><th className="px-2 py-1 border-b border-[#C3C3C3] w-[38%]">Field</th><th className="px-2 border-b border-[#C3C3C3] w-[14%]">Type</th><th className="px-2 border-b border-[#C3C3C3]">Value</th></tr>
              </thead>
              <tbody>
                {udfs.filter(u => (!udfSoloConValor || u.valor !== '') && (!udfBusca || u.etiqueta.toLowerCase().includes(udfBusca.toLowerCase()))).map(u => {
                  const guardar = (nuevo: string) => {
                    if (nuevo === u.valor) return;
                    const l = log();
                    const err = ponerUdf(m, i, u.id, nuevo, l);
                    if (err) window.alert(err); else onCambio(l);
                  };
                  // Todas las casillas con el mismo ancho, el de la columna Value (decisión del 9-dic-2026)
                  const esFecha = u.tipo === 'FT_START_DATE' || u.tipo === 'FT_END_DATE';
                  const esNum = u.tipo === 'FT_FLOAT_2_DECIMALS' || u.tipo === 'FT_INT' || u.tipo === 'FT_MONEY';
                  return (
                    <tr key={u.id} className="border-t border-[#ECECEC] hover:bg-[#F7F9FA]">
                      <td className="px-2 py-0.5">{u.etiqueta}</td>
                      <td className="px-2 text-[#5A6A74]">{TIPOS_UDF[u.tipo] || u.tipo}</td>
                      <td className="px-2 py-0.5">
                        {u.tipo === 'FT_STATICTYPE' ? (
                          <select className={caja} disabled={!editable} defaultValue={u.valor} onChange={e => guardar(e.target.value)}>
                            <option value="">—</option>
                            {Object.entries(INDICADORES_UDF).map(([k, etq]) => <option key={k} value={k}>{etq}</option>)}
                          </select>
                        ) : esFecha ? (
                          <CampoFecha className={caja} disabled={!editable} valor={u.valor.slice(0, 10)} permitirVacio
                            onConfirmar={v => guardar(v ? `${v} ${u.tipo === 'FT_END_DATE' ? '16:00' : '08:00'}` : '')} />
                        ) : (
                          <input className={`${caja} ${esNum ? 'text-right' : ''}`} disabled={!editable} defaultValue={u.valor} inputMode={esNum ? 'decimal' : undefined}
                            onBlur={e => guardar(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!udfs.length && <tr><td colSpan={3} className="text-center text-[#5A6A74] py-4">This XER has no activity user defined fields.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
        {pest === 'notas' && (
          <div className="grid gap-2 text-[11.5px]">
            {memos.map((mm, k) => (
              <Caja key={k} titulo={mm.tipo}><div className="whitespace-pre-wrap text-[#1A1A1A]">{mm.texto || '(empty)'}</div></Caja>
            ))}
            {!memos.length && <div className="text-center text-[#5A6A74] py-6">This activity has no notebook topics in the XER.</div>}
          </div>
        )}
        {pest === 'relaciones' && (
          <div className="grid md:grid-cols-2 gap-4 text-[11.5px]">
            {(['pred', 'succ'] as const).map(rol => (
              <div key={rol}>
                <div className="font-bold text-[#312E81] mb-1">{rol === 'pred' ? 'Predecessors' : 'Successors'}</div>
                <table className="w-full">
                  <thead><tr className="text-[10px] text-[#5A6A74] text-left"><th>Activity ID</th><th>Activity Name</th><th>Type</th><th>Lag (d)</th>
                    {rol === 'pred' && <th className="pr-2 whitespace-nowrap" title="Finish of the predecessor: actual finish (A) if completed, otherwise early finish">Pred. Finish</th>}
                    <th className="text-center" title="Driving: the relationship that sets the successor's date">Driving</th>
                    <th className="text-right pr-2" title="Relationship free float: how many days the predecessor could slip without moving the successor">Rel. Float (d)</th><th></th></tr></thead>
                  <tbody>
                    {rels.filter(r => r.rol === rol).map(r => {
                      const h = holgurasRel.get(r.fila);
                      const conduce = h != null && h <= 0.01;
                      return (
                      <tr key={`${r.fila}-${version}`} className={`border-t border-[#F0F2F4] ${conduce ? 'bg-[#FDECEC]' : ''}`}>
                        <td className="font-mono text-[10px] pr-2 whitespace-nowrap">
                          <button onClick={() => onIr(r.otra)} title={`Go to ${celda(t, t.filas[r.otra], 'task_code')}`}
                            className="inline-flex items-center justify-center w-4 h-4 mr-1 rounded border border-[#C9CDEB] text-[#312E81] hover:bg-[#312E81] hover:text-white cursor-pointer align-middle">
                            <ArrowRight className="w-2.5 h-2.5" />
                          </button>
                          {celda(t, t.filas[r.otra], 'task_code')}
                        </td>
                        <td className="truncate max-w-[220px] pr-2" title={celda(t, t.filas[r.otra], 'task_name')}>{celda(t, t.filas[r.otra], 'task_name')}</td>
                        <td>
                          <select disabled={!editable} defaultValue={r.tipo} className="border border-[#D5DEE2] rounded px-1 text-[11px]"
                            onChange={e => { const l = log(); editarRelacion(m, r.fila, e.target.value, r.lag, l); onCambio(l); }}>
                            {['FS', 'SS', 'FF', 'SF'].map(x => <option key={x}>{x}</option>)}
                          </select>
                        </td>
                        <td>
                          <input type="number" step="0.5" disabled={!editable} defaultValue={r.lag / hd} className="w-16 border border-[#D5DEE2] rounded px-1 text-[11px]"
                            onBlur={e => { const v = Number(e.target.value) * hd; if (v !== r.lag) { const l = log(); editarRelacion(m, r.fila, r.tipo, v, l); onCambio(l); } }} />
                        </td>
                        {rol === 'pred' && (() => {
                          // Fin de la predecesora (decisión del 7-dic-2026): real con « A» si terminó, si no el temprano
                          const fo = t.filas[r.otra];
                          const real = aMinutos(celda(t, fo, 'act_end_date')), temprano = aMinutos(celda(t, fo, 'early_end_date'));
                          const v = real ?? temprano;
                          return <td data-rel-fin-pred className="pr-2 whitespace-nowrap font-mono text-[10.5px]" title={real != null ? 'Actual finish' : 'Early finish'}>{v == null ? '—' : `${fCorta(v)}${real != null ? ' A' : ''}`}</td>;
                        })()}
                        <td className="text-center">{conduce ? <span className="inline-flex items-center gap-1 px-1.5 rounded bg-[#CD0000] text-white text-[10px] font-bold" title="This relationship drives the date">✓ Yes</span> : h == null ? <span className="text-[#9AA6AD]" title="Not applicable (completed activity, LOE or relationship without effect)">—</span> : ''}</td>
                        <td className={`text-right pr-2 ${conduce ? 'text-[#CD0000] font-bold' : ''}`}>{h == null ? '' : dias(Math.max(0, h), hd)}</td>
                        <td>{editable && <button className="text-red-600 hover:underline cursor-pointer" onClick={() => { const l = log(); eliminarRelacion(m, r.fila, l); onCambio(l); }}>Remove</button>}</td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ))}
            {editable && (
              <div className="md:col-span-2 flex items-center gap-2 flex-wrap bg-[#F5F8F9] rounded-lg p-2">
                <span className="font-semibold">Assign</span>
                <select value={nuevoRol} onChange={e => setNuevoRol(e.target.value as any)} className="border border-[#D5DEE2] rounded px-1 py-0.5">
                  <option value="pred">predecessor</option><option value="succ">successor</option>
                </select>
                <input value={nuevoCod} onChange={e => setNuevoCod(e.target.value)} placeholder="Activity ID" className="border border-[#D5DEE2] rounded px-1.5 py-0.5 w-40" />
                <select value={nuevoTipo} onChange={e => setNuevoTipo(e.target.value)} className="border border-[#D5DEE2] rounded px-1 py-0.5">
                  {['FS', 'SS', 'FF', 'SF'].map(x => <option key={x}>{x}</option>)}
                </select>
                <input type="number" step="0.5" value={nuevoLag} onChange={e => setNuevoLag(e.target.value)} className="border border-[#D5DEE2] rounded px-1.5 py-0.5 w-20" title="Lag in days" />
                <span className="text-[#5A6A74]">days</span>
                <button className="px-2.5 py-1 rounded bg-[#312E81] text-white font-bold cursor-pointer" onClick={() => {
                  const l = log();
                  let err: string | null;
                  if (nuevoRol === 'pred') err = agregarRelacion(m, nuevoCod, i, nuevoTipo, Number(nuevoLag) * hd, l);
                  else {
                    const otra = t.filas.findIndex(fr => celda(t, fr, 'task_code').toLowerCase() === nuevoCod.trim().toLowerCase());
                    err = otra < 0 ? `Activity ${nuevoCod} does not exist.` : agregarRelacion(m, g('task_code'), otra, nuevoTipo, Number(nuevoLag) * hd, l);
                  }
                  if (err) window.alert(err); else { setNuevoCod(''); onCambio(l); }
                }}>Assign</button>
              </div>
            )}
          </div>
        )}
        {pest === 'recursos' && (
          <table className="w-full text-[11.5px]">
            <thead><tr className="text-[10px] text-[#5A6A74] text-right"><th className="text-left">Resource</th><th>Budgeted Units</th><th>Actual Units</th><th>Remaining Units</th><th>Budgeted Cost</th><th>Actual Cost</th><th>Remaining Cost</th></tr></thead>
            <tbody>
              {asignaciones.map((a, k) => (
                <tr key={k} className="border-t border-[#F0F2F4] text-right">
                  <td className="text-left font-semibold">{a.recurso}</td>
                  <td>{a.qP.toLocaleString('en-US', { maximumFractionDigits: 2 })}</td><td>{a.qR.toLocaleString('en-US', { maximumFractionDigits: 2 })}</td><td>{a.qF.toLocaleString('en-US', { maximumFractionDigits: 2 })}</td>
                  <td>{dinero(a.cP)}</td><td className="text-[#2B7F52]">{dinero(a.cR)}</td><td>{dinero(a.cF)}</td>
                </tr>
              ))}
              {!asignaciones.length && <tr><td colSpan={7} className="text-center text-[#5A6A74] py-4">No resources assigned.</td></tr>}
            </tbody>
          </table>
        )}
        {pest === 'cambios' && (
          <table className="w-full text-[11px]">
            <thead><tr className="text-[10px] text-[#5A6A74] text-left"><th>Activity</th><th>Field</th><th>Before</th><th>After</th></tr></thead>
            <tbody>
              {[...cambios].reverse().map((c, k) => (
                <tr key={k} className="border-t border-[#F0F2F4]"><td className="font-mono">{c.actividad}</td><td>{c.campo}</td><td className="text-[#5A6A74]">{c.antes}</td><td className="font-semibold">{c.despues}</td></tr>
              ))}
              {!cambios.length && <tr><td colSpan={4} className="text-center text-[#5A6A74] py-4">No changes since the last save.</td></tr>}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

