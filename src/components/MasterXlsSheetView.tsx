/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  FileSpreadsheet,
  Minimize2,
  Download,
  Upload,
  Cloud,
  Plus,
  Trash2,
  Search,
  Layers,
  ListTree,
  Table as TableIcon,
  ChevronsUpDown,
  ChevronsDownUp,
  ChevronRight,
  ChevronDown,
  SlidersHorizontal,
  Tag,
  Check,
  Save,
  ArrowRight,
  ArrowLeft,
  Eye,
  EyeOff,
  Calculator,
  Filter,
  X,
  CheckCircle2,
  HardDrive,
  Pencil,
  Copy,
  ClipboardPaste,
  ChevronUp,
  TrendingUp,
  FilterX,
  GripVertical,
  StickyNote,
  RefreshCw,
} from 'lucide-react';
import { MasterCdoItem, MasterCdoWeek, MasterCdoTotals } from '../types/masterCdo';
import { SelectorSemana, semanasDeSeleccion } from './SelectorSemana';
import { HojaR } from './HojaR';
import { HojaPG004 as VistaPG004 } from './HojaPG004';
import { apiFetch } from '../utils/api';
import { planAFechaPorId, plannedPorPartida, ultimaSemanaConAvance, semanaPG004Hasta, type HojaPG004 } from '../utils/pg004';
import { BotonFiltroColumna, ColumnaFiltrable, FiltroCol, construirPredicado, filtroActivo, resumenFiltro } from './FiltroColumnaM3';
import { Actividad } from '../types';
import { NotaCampoPopup, type PartidaNota } from './NotaCampoM3';
import { borrarNota, claveNota, crearNota, leerNotas, marcarAtendida, usuarioActual, type NotaCampo, type NotaNueva } from '../utils/notasCampo';
import {
  MasterHierarchyMode,
  MasterHierarchyNode,
  getHierarchyRowStyles,
  extractWeekYear,
  calculateMasterTableSummary,
  getVisibleHierarchyNodes,
  getMatchingLeafNodes
} from '../utils/masterCdoHierarchy';

interface MasterXlsSheetViewProps {
  isOpen: boolean;
  onBack?: () => void;
  nodes: MasterHierarchyNode[];
  nodeMap?: Map<string, MasterHierarchyNode>;
  rootKeys?: string[];
  semanas: MasterCdoWeek[];
  items: MasterCdoItem[];
  actividades: Actividad[];
  /** Hoja pg-004 del Master (pestaña «pg-004»). */
  hojaPG004?: HojaPG004 | null;
  totals: MasterCdoTotals;
  viewMode: 'qty' | 'econ' | 'dual';
  setViewMode: (mode: 'qty' | 'econ' | 'dual') => void;
  hierarchyMode: MasterHierarchyMode;
  setHierarchyMode: (mode: MasterHierarchyMode) => void;
  hierarchyLevel: string;
  onHierarchyLevelChange: (lvl: string) => void;
  expandedKeys: Set<string>;
  toggleNodeExpand: (key: string) => void;
  /** Reemplaza los niveles desplegados: al filtrar se despliegan los niveles con coincidencias salvo las p6. */
  setExpandedKeys?: (s: Set<string>) => void;
  /** Despliega estos niveles (sin plegar los demás): lo usa el buscador Ctrl+F. */
  expandNodeKeys?: (keys: string[]) => void;
  expandAllNodes: () => void;
  collapseAllNodes: () => void;
  searchTerm: string;
  setSearchTerm: (s: string) => void;
  filterSubc: string;
  setFilterSubc: (s: string) => void;
  subcontratistasList: string[];
  filterAvance: 'all' | 'con_avance' | 'sin_avance' | 'saldo_pendiente';
  setFilterAvance: (a: any) => void;
  onOpenAttributesModal: (item: MasterCdoItem, activityId: string) => void;
  onAddWeek: () => void;
  onRemoveWeek: (weekId: string, label: string) => void;
  onSaveCloud: () => void;
  isSavingCloud: boolean;
  hasUnsavedCloudChanges: boolean;
  onExportExcel: () => void;
  onLoadExcel?: () => void;
  onUpdateItemQuantity: (itemId: string, weekId: string, qty: number) => void;
  onUpdateItemProperty: (itemId: string, field: 'precio' | 'step' | 'cantPres', val: number) => void;
  onUpdateItemStringProperty?: (itemId: string, field: string, val: string) => void;
  // Year filter props
  availableYears: string[];
  selectedYear: string;
  setSelectedYear: (yr: string) => void;
  latestYear: string;
  displayedWeeks: MasterCdoWeek[];
  showAttributeCols?: boolean;
  setShowAttributeCols?: (val: boolean) => void;
  onOpenWbsEditor?: () => void;
  onSaveLocal?: () => void;
}

const attrDe = (n: MasterHierarchyNode, k: 'macro' | 'grupo' | 'tipo' | 'partidas' | 'cap' | 'scap' | 'unit' | 'componente' | 'ubicacion' | 'proceso' | 'resp') =>
  String((n as any)[k] || (n.itemRef as any)?.[k] || '');
/** Columnas fijas de la hoja M₃ que se pueden filtrar; las semanales (cantidad y venta) se añaden en el componente. */
/** Columnas de «Todas las columnas» del buscador Ctrl+F. */
const COLUMNAS_TODAS = ['wbs', 'idOrig', 'activityId', 'descripcion'];
const COLUMNAS_FILTRO: ColumnaFiltrable[] = [
  { key: 'wbs', titulo: 'WBS / Jerarquía', tipo: 'texto', valor: n => n.wbs || n.itemRef?.wbs || '' },
  { key: 'idOrig', titulo: 'id.Orig', tipo: 'texto', valor: n => n.idOrig || n.itemRef?.idOrig || '' },
  { key: 'activityId', titulo: 'Activity ID', tipo: 'texto', valor: n => n.activityId || n.itemRef?.activityId || '' },
  { key: 'descripcion', titulo: 'Descripción Partida', tipo: 'texto', valor: n => n.descripcion || '' },
  { key: 'macro', titulo: 'Macro', tipo: 'texto', valor: n => attrDe(n, 'macro') },
  { key: 'grupo', titulo: 'Grupo', tipo: 'texto', valor: n => attrDe(n, 'grupo') },
  { key: 'tipo', titulo: 'Tipo', tipo: 'texto', valor: n => attrDe(n, 'tipo') },
  { key: 'partidas', titulo: 'Partidas', tipo: 'texto', valor: n => attrDe(n, 'partidas') },
  { key: 'cap', titulo: 'CAP', tipo: 'texto', valor: n => attrDe(n, 'cap') },
  { key: 'scap', titulo: 'SCAP', tipo: 'texto', valor: n => attrDe(n, 'scap') },
  { key: 'unit', titulo: 'Unit', tipo: 'texto', valor: n => attrDe(n, 'unit') },
  { key: 'componente', titulo: 'Componente', tipo: 'texto', valor: n => attrDe(n, 'componente') },
  { key: 'ubicacion', titulo: 'Ubicación', tipo: 'texto', valor: n => attrDe(n, 'ubicacion') },
  { key: 'proceso', titulo: 'Proceso', tipo: 'texto', valor: n => attrDe(n, 'proceso') },
  { key: 'resp', titulo: 'Resp', tipo: 'texto', valor: n => attrDe(n, 'resp') },
  { key: 'unidad', titulo: 'UND', tipo: 'texto', valor: n => n.unidad || '' },
  { key: 'cantPres', titulo: 'Cant. Presup.', tipo: 'numero', valor: n => n.cantidadPresupuesto },
  { key: 'precio', titulo: 'Precio', tipo: 'numero', valor: n => n.precio },
  { key: 'step', titulo: 'Step', tipo: 'numero', valor: n => n.step },
  { key: 'venta', titulo: 'Venta', tipo: 'numero', valor: n => n.venta },
  { key: 'subcontratista', titulo: 'Subcontratista', tipo: 'texto', valor: n => n.subcontratista || '' },
  { key: 'cantAcum', titulo: 'Cant. Acum.', tipo: 'numero', valor: n => n.cantAcum },
  { key: 'avanceEcon', titulo: 'Avance', tipo: 'numero', valor: n => n.avanceEcon },
  { key: 'saldoEcon', titulo: 'Saldo', tipo: 'numero', valor: n => n.saldoEcon },
  { key: 'pctAvance', titulo: '% Av.', tipo: 'numero', valor: n => n.pctAvance },
];

export function MasterXlsSheetView({
  isOpen,
  onBack,
  nodes,
  nodeMap,
  rootKeys,
  semanas,
  items,
  actividades,
  hojaPG004,
  totals,
  viewMode,
  setViewMode,
  hierarchyMode,
  setHierarchyMode,
  hierarchyLevel,
  onHierarchyLevelChange,
  expandedKeys,
  toggleNodeExpand,
  expandNodeKeys,
  expandAllNodes,
  collapseAllNodes,
  setExpandedKeys,
  searchTerm,
  setSearchTerm,
  filterSubc,
  setFilterSubc,
  subcontratistasList,
  filterAvance,
  setFilterAvance,
  onOpenAttributesModal,
  onAddWeek,
  onRemoveWeek,
  onSaveCloud,
  isSavingCloud,
  hasUnsavedCloudChanges,
  onExportExcel,
  onLoadExcel,
  onUpdateItemQuantity,
  onUpdateItemProperty,
  onUpdateItemStringProperty,
  availableYears,
  selectedYear,
  setSelectedYear,
  latestYear,
  displayedWeeks,
  showAttributeCols: propShowAttributeCols,
  setShowAttributeCols: propSetShowAttributeCols,
  onOpenWbsEditor,
  onSaveLocal
}: MasterXlsSheetViewProps) {
  // XLS View-specific layout states
  // Siempre en modo compacto (se quitó el botón de densidad)
  const density: 'compact' | 'normal' = 'compact';
  // Semana a avanzar: 'all' = las del año elegido; si no, solo esa semana
  const [semanaSel, setSemanaSel] = useState<string>('all');
  // Pestañas de hoja abajo a la izquierda, como en el Excel: «cdo» (la cuadrícula) y «r.» (resumen)
  const [hoja, setHoja] = useState<'cdo' | 'r' | 'pg004'>('cdo');
  // Solo semanas del año elegido: si la elegida no es de ese año, se vuelve a todas
  useEffect(() => {
    if (semanaSel !== 'all' && semanasDeSeleccion(displayedWeeks, semanaSel).length === 0) setSemanaSel('all');
  }, [displayedWeeks, semanaSel]);
  const weeksShown = useMemo(() => {
    if (semanaSel === 'all') return displayedWeeks;
    const w = semanasDeSeleccion(displayedWeeks, semanaSel);
    return w.length ? w : displayedWeeks;
  }, [semanaSel, displayedWeeks]);
  const [internalShowAttributeCols, setInternalShowAttributeCols] = useState<boolean>(false);
  const showAttributeCols = propShowAttributeCols !== undefined ? propShowAttributeCols : internalShowAttributeCols;
  const setShowAttributeCols = propSetShowAttributeCols || setInternalShowAttributeCols;
  // Vista «Avanza»: solo Cant. Presup., Subcontratista, Cant. Acum., Avance, Saldo y % Av. (más las semanas)
  const [avanza, setAvanza] = useState<boolean>(false);
  const [activeCell, setActiveCell] = useState<{
    nodeKey: string;
    field: string;
    weekId?: string;
  } | null>(null);

  // Excel Formula Bar States
  const [formulaBarValue, setFormulaBarValue] = useState<string>('');
  const [initialFormulaBarValue, setInitialFormulaBarValue] = useState<string>('');
  const [isFormulaBarFocused, setIsFormulaBarFocused] = useState<boolean>(false);
  const [isFormulaBarExpanded, setIsFormulaBarExpanded] = useState<boolean>(false);
  const formulaBarInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  // Excel Clipboard and Marquee
  const [copiedCell, setCopiedCell] = useState<{
    nodeKey: string;
    field: string;
    weekId?: string;
    val: string | number;
  } | null>(null);

  // User notification toasts for copy & paste
  const [copyToast, setCopyToast] = useState<{ message: string; type: 'copy' | 'paste' | 'info' } | null>(null);
  const toastTimeoutRef = useRef<any>(null);

  const showToast = useCallback((message: string, type: 'copy' | 'paste' | 'info' = 'info') => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setCopyToast({ message, type });
    toastTimeoutRef.current = setTimeout(() => {
      setCopyToast(null);
    }, 2500);
  }, []);

  // Filtros por columna tipo Excel (texto y número), sobre las partidas
  const [filtrosCol, setFiltrosCol] = useState<Record<string, FiltroCol>>({});
  /** Filtro del buscador Ctrl+F en «Todas las columnas» (WBS, id.Orig, Activity ID o descripción; decisión del 3-dic-2026). */
  const [filtroTodas, setFiltroTodas] = useState<FiltroCol | null>(null);
  const [filtroAbierto, setFiltroAbierto] = useState<string | null>(null);
  const ponerFiltro = useCallback((key: string, f: FiltroCol | null) => {
    setFiltrosCol(prev => { const n = { ...prev }; if (f) n[key] = f; else delete n[key]; return n; });
  }, []);
  const hojasTodas = useMemo(() => (nodeMap ? Array.from(nodeMap.values()) : nodes).filter(n => n.esHoja), [nodeMap, nodes]);
  // Una partida pasa si pasa ella o si pasa su actividad p6 (el grupo con Activity ID del que cuelga):
  // así, p. ej., «Activity ID contiene p6» muestra las actividades p6 con sus rubros.
  // Columnas semanales filtrables (numéricas): cantidad «wq_<semana>» y venta «wv_<semana>» de las semanas visibles
  // «Planned» (decisión del 3-dic-2026) = «Plan a la fecha» de pg-004 (su columna G) por Activity ID; los rubros de las p6
  // se reparten el G de su p6 por Venta (`plannedPorPartida`). Los niveles suman sus partidas (con filtros, solo las que pasan).
  // Acumulado hasta la última semana con avance del cdo, no hasta la semana de corte de G (decisión del 4-dic-2026):
  // p. ej. avance hasta Sem 25-Oct-2026 → plan de pg-004 sumado hasta su columna del 25-oct, aunque G llegue al 22-nov.
  // La semana la puede elegir el usuario en la hoja pg-004 (decisión del 4-dic-2026; desplegable año › mes › semana):
  // se guarda por usuario (`/api/prefs/m3_pg004_corte`, copia en localStorage `m3.pg004.corte`); sin elegir, automática.
  const corteAvance = useMemo(() => ultimaSemanaConAvance(items || [], semanas || []), [items, semanas]);
  const semanaAutoPG = useMemo(() => semanaPG004Hasta(hojaPG004, corteAvance), [hojaPG004, corteAvance]);
  const [cortePG, setCortePG] = useState<string | null>(() => { try { return localStorage.getItem('m3.pg004.corte') || null; } catch { return null; } });
  useEffect(() => {
    let vivo = true;
    apiFetch('/api/prefs/m3_pg004_corte', { cache: 'no-store' }, [404]).then(async res => {
      if (!vivo || res.status === 404) return;
      const d = await res.json().catch(() => null);
      const f = d && typeof d.semana === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.semana) ? d.semana : null;
      setCortePG(f);
      try { if (f) localStorage.setItem('m3.pg004.corte', f); else localStorage.removeItem('m3.pg004.corte'); } catch { /* sin almacenamiento */ }
    }).catch(() => { /* sin conexión: la copia local */ });
    return () => { vivo = false; };
  }, []);
  const elegirCortePG = useCallback((f: string | null) => {
    setCortePG(f);
    try { if (f) localStorage.setItem('m3.pg004.corte', f); else localStorage.removeItem('m3.pg004.corte'); } catch { /* sin almacenamiento */ }
    apiFetch('/api/prefs/m3_pg004_corte', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ semana: f }) }).catch(() => { /* se reintenta al volver a elegir */ });
  }, []);
  // Semana elegida (si el Master cargado la tiene) o la automática
  const semanaElegidaPG = cortePG && hojaPG004 ? (() => { const k = hojaPG004.semanas.indexOf(cortePG); return k >= 0 ? k : null; })() : null;
  const semanaPlanned = semanaElegidaPG ?? semanaAutoPG;
  const fechaPlanned = hojaPG004 ? hojaPG004.semanas[semanaPlanned ?? hojaPG004.hasta] : undefined;
  const textoFechaPlanned = fechaPlanned ? new Date(`${fechaPlanned}T00:00:00Z`).toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: '2-digit', timeZone: 'UTC' }).replace(/\./g, '') : '';
  const planPG = useMemo(() => planAFechaPorId(hojaPG004, semanaPlanned), [hojaPG004, semanaPlanned]);
  // El reparto solo depende de los Activity ID y de la Venta: al editar una cantidad semanal sirve el anterior
  const repartoRef = useRef<{ items: MasterCdoItem[]; plan: Map<string, number>; res: Map<string, number> } | null>(null);
  const plannedItem = useMemo(() => {
    const p = repartoRef.current, ahora = items || [];
    const igual = p && p.plan === planPG && p.items.length === ahora.length && ahora.every((b, i) => {
      const a = p.items[i];
      return a === b || (a.id === b.id && a.activityId === b.activityId && a.parentActivityId === b.parentActivityId && a.venta === b.venta);
    });
    const res = igual ? p.res : plannedPorPartida(ahora, planPG);
    repartoRef.current = { items: ahora, plan: planPG, res };
    return res;
  }, [items, planPG]);
  const plannedNodoTodo = useMemo(() => {
    const m = new Map<string, number>();
    if (!nodeMap || !plannedItem.size) return m;
    for (const n of nodeMap.values()) {
      if (!n.esHoja || !n.itemRef) continue;
      const v = plannedItem.get(n.itemRef.id);
      if (v == null) continue;
      for (let k: string | null = n.key; k; k = nodeMap.get(k)?.parentKey ?? null) m.set(k, (m.get(k) ?? 0) + v);
    }
    return m;
  }, [nodeMap, plannedItem]);
  const columnasFiltro = useMemo<ColumnaFiltrable[]>(() => [
    ...COLUMNAS_FILTRO.flatMap(c => c.key === 'cantAcum'
      ? [{ key: 'planned', titulo: 'Planned', tipo: 'numero' as const, valor: (n: MasterHierarchyNode) => plannedNodoTodo.get(n.key) ?? 0 }, c]
      : [c]),
    ...weeksShown.flatMap(w => [
      { key: `wq_${w.id}`, titulo: `Cant. ${w.label}`, tipo: 'numero' as const, valor: (n: MasterHierarchyNode) => Number(n.cantidadesSemanales?.[w.id]) || 0 },
      { key: `wv_${w.id}`, titulo: `Venta ${w.label}`, tipo: 'numero' as const, valor: (n: MasterHierarchyNode) => Number(n.avanceEconSemanales?.[w.id]) || 0 },
    ]),
  ], [weeksShown, plannedNodoTodo]);
  const columnaPorKey = useMemo(() => new Map(columnasFiltro.map(c => [c.key, c])), [columnasFiltro]);
  // Las columnas semanales se evalúan solo sobre la propia partida (el valor de una p6 es la suma de sus rubros).
  // Status de la actividad = columna «p6» de la pestaña cdo del Master (Completed / In Progress / Not Started / p6),
  // por Activity ID (también el de los rubros de las p6); las partidas de M₃ no lo traen.
  const SIN_STATUS = '(sin status)';
  /** Status elegidos (varios a la vez, decisión del 3-dic-2026); vacío = todos. */
  const [filterStatus, setFilterStatus] = useState<string[]>([]);
  const [menuStatus, setMenuStatus] = useState(false);
  const statusPorId = useMemo(() => {
    const r = new Map<string, string>();
    for (const a of actividades || []) {
      if (a.activityId) r.set(String(a.activityId).trim(), String(a.status || '').trim());
      for (const h of a.hijosP6 || []) if (h.activityId) r.set(String(h.activityId).trim(), String(h.status || '').trim());
    }
    return r;
  }, [actividades]);
  const statusDe = (n: MasterHierarchyNode) => statusPorId.get(String(n.activityId || '').trim()) || SIN_STATUS;
  const opcionesStatus = useMemo(() => {
    const c = new Map<string, number>();
    for (const n of hojasTodas) c.set(statusDe(n), (c.get(statusDe(n)) || 0) + 1);
    const orden = ['Not Started', 'In Progress', 'Completed', 'p6'];
    return [...c].sort(([a], [b]) => {
      const ia = orden.indexOf(a), ib = orden.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hojasTodas, statusPorId]);
  // ── Notas de campo (decisión del 3-dic-2026): clic en la descripción de una partida → ventanita para anotar status y
  // cantidad; quedan en el servidor para todos y el analista las exporta (botón «Notas de campo»).
  const [notas, setNotas] = useState<NotaCampo[]>([]);
  const [usuario, setUsuario] = useState<{ username: string; role: string } | null>(null);
  const [notaAbierta, setNotaAbierta] = useState<{ partida: PartidaNota; x: number; y: number } | null>(null);
  const [soloNotas, setSoloNotas] = useState(false);
  const [menuNotas, setMenuNotas] = useState(false);
  const recargarNotas = useCallback(() => { leerNotas().then(setNotas).catch(() => { /* sin conexión: se reintenta al guardar */ }); }, []);
  useEffect(() => { if (!isOpen) return; recargarNotas(); usuarioActual().then(setUsuario); }, [isOpen, recargarNotas]);
  const notasPorClave = useMemo(() => {
    const m = new Map<string, NotaCampo[]>();
    for (const n of notas) { const l = m.get(n.clave); if (l) l.push(n); else m.set(n.clave, [n]); }
    for (const l of m.values()) l.sort((a, b) => b.creadaEn.localeCompare(a.creadaEn));
    return m;
  }, [notas]);
  const pendientes = notas.filter(n => !n.atendida).length;
  const abrirNota = (node: MasterHierarchyNode, e: React.MouseEvent) => {
    setNotaAbierta({
      x: e.clientX, y: e.clientY,
      partida: {
        clave: claveNota(node), activityId: String(node.activityId || node.itemRef?.activityId || ''), idOrig: String(node.idOrig || node.itemRef?.idOrig || ''),
        wbs: String(node.wbs || node.itemRef?.wbs || ''), descripcion: String(node.descripcion || ''), unidad: String(node.unidad || ''),
        cantPresup: Number.isFinite(node.cantidadPresupuesto) ? node.cantidadPresupuesto : null, cantAcum: Number.isFinite(node.cantAcum) ? node.cantAcum : null,
        statusP6: statusDe(node) === SIN_STATUS ? '' : statusDe(node),
      },
    });
  };
  const guardarNota = async (n: NotaNueva) => { const nueva = await crearNota(n); setNotas(l => [nueva, ...l]); };
  const quitarNota = async (id: string) => { await borrarNota(id); setNotas(l => l.filter(x => x.id !== id)); };
  const atenderNota = async (id: string, v: boolean) => { const x = await marcarAtendida(id, v); setNotas(l => l.map(y => (y.id === id ? x : y))); };
  const exportarNotas = async (soloPendientes: boolean) => {
    setMenuNotas(false);
    const lista = notas.filter(n => !soloPendientes || !n.atendida).sort((a, b) => a.creadaEn.localeCompare(b.creadaEn));
    if (!lista.length) { window.alert(soloPendientes ? 'No hay notas de campo pendientes.' : 'No hay notas de campo.'); return; }
    // Datos actuales de M₃ de cada partida (cantidad acumulada, % Av., SubC, status)
    const porClave = new Map<string, MasterHierarchyNode>();
    for (const n of nodeMap ? nodeMap.values() : nodes) if (n.esHoja || n.activityId) { const k = claveNota(n); if (!porClave.has(k)) porClave.set(k, n); }
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Notas de campo', { views: [{ state: 'frozen', ySplit: 1 }] });
    const cab = ['Fecha', 'Autor', 'Activity ID', 'id.Orig', 'WBS', 'Descripción', 'UND', 'Status (campo)', 'Cantidad (campo)', 'Comentario', 'Cant. Presup. M₃', 'Cant. Acum. M₃', '% Av. M₃', 'Status p6', 'Subcontratista', 'Atendida', 'Atendida por', 'Atendida el'];
    ws.addRow(cab);
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } }; c.alignment = { vertical: 'middle', wrapText: true }; });
    for (const n of lista) {
      const nd = porClave.get(n.clave);
      const r = ws.addRow([new Date(n.creadaEn), n.autor, n.activityId, n.idOrig, n.wbs, n.descripcion, n.unidad, n.estado, n.cantidad, n.comentario,
        nd?.cantidadPresupuesto ?? null, nd?.cantAcum ?? null, nd ? (nd.pctAvance ?? 0) / 100 : null, nd ? (statusDe(nd) === SIN_STATUS ? '' : statusDe(nd)) : '',
        nd?.subcontratista || '', n.atendida ? 'Sí' : 'No', n.atendidaPor, n.atendidaEn ? new Date(n.atendidaEn) : null]);
      r.getCell(1).numFmt = 'dd-mmm-yy hh:mm'; r.getCell(18).numFmt = 'dd-mmm-yy hh:mm';
      for (const k of [9, 11, 12]) r.getCell(k).numFmt = '#,##0.00';
      r.getCell(13).numFmt = '0.0%';
      r.getCell(8).font = { bold: true, color: { argb: n.estado === 'Completed' ? 'FF047857' : n.estado === 'No se ejecutará' ? 'FF475569' : 'FFB45309' } };
    }
    [16, 10, 14, 12, 20, 50, 7, 13, 12, 40, 13, 13, 9, 12, 16, 9, 12, 16].forEach((w, k) => { ws.getColumn(k + 1).width = w; });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cab.length } };
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a');
    a.href = url; a.download = `M3_notas_campo_${soloPendientes ? 'pendientes_' : ''}${new Date().toISOString().slice(0, 10)}.xlsx`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const predicadoHoja = useMemo(() => {
    const esSemana = (k: string) => k.startsWith('wq_') || k.startsWith('wv_');
    const pColumnas = construirPredicado(filtrosCol, columnasFiltro.filter(c => !esSemana(c.key)), hojasTodas);
    // «Todas las columnas»: pasa si la condición se cumple en alguna de WBS, id.Orig, Activity ID o descripción
    const pTodasL = filtroTodas && filtroActivo(filtroTodas)
      ? COLUMNAS_TODAS.map(k => columnasFiltro.find(c => c.key === k)!).map(c => construirPredicado({ [c.key]: filtroTodas }, [c], hojasTodas)!).filter(Boolean)
      : [];
    const pTodas = pTodasL.length ? (n: MasterHierarchyNode) => pTodasL.some(p => p(n)) : undefined;
    const pFijas = pColumnas && pTodas ? (n: MasterHierarchyNode) => pColumnas(n) && pTodas(n) : pColumnas ?? pTodas;
    const pSemana = construirPredicado(filtrosCol, columnasFiltro.filter(c => esSemana(c.key)), hojasTodas);
    // Status: la propia partida o, en los rubros, su actividad p6
    const stSel = new Set(filterStatus);
    const pStatus = !stSel.size ? undefined : (n: MasterHierarchyNode) => {
      if (stSel.has(statusDe(n))) return true;
      const padre = n.parentKey ? nodeMap?.get(n.parentKey) : undefined;
      return !!(padre && !padre.esHoja && padre.activityId && stSel.has(statusDe(padre)));
    };
    // Solo partidas con notas de campo pendientes (la propia o la de su actividad p6)
    const pNotas = !soloNotas ? undefined : (n: MasterHierarchyNode) => {
      const pend = (x: MasterHierarchyNode) => (notasPorClave.get(claveNota(x)) ?? []).some(y => !y.atendida);
      if (pend(n)) return true;
      const padre = n.parentKey ? nodeMap?.get(n.parentKey) : undefined;
      return !!(padre && !padre.esHoja && padre.activityId && pend(padre));
    };
    if (!pFijas && !pSemana && !pStatus && !pNotas) return undefined;
    return (n: MasterHierarchyNode) => {
      if (pNotas && !pNotas(n)) return false;
      if (pStatus && !pStatus(n)) return false;
      if (pSemana && !pSemana(n)) return false;
      if (!pFijas || pFijas(n)) return true;
      const padre = n.parentKey ? nodeMap?.get(n.parentKey) : undefined;
      return !!(padre && !padre.esHoja && padre.activityId && pFijas(padre));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtrosCol, filtroTodas, hojasTodas, nodeMap, columnasFiltro, filterStatus, statusPorId, soloNotas, notasPorClave]);
  const filtrosActivos = Object.entries(filtrosCol).filter(([k, f]) => columnaPorKey.has(k) && filtroActivo(f));
  // Al aplicar o cambiar un filtro (decisión del 2-dic-2026): se despliegan los niveles con coincidencias, pero las
  // actividades p6 quedan plegadas (sus rubros se ven al desplegarlas); «Colapsar todo», los niveles y las flechas
  // funcionan también con filtros. Al quitar todos los filtros vuelve lo desplegado de antes.
  // Texto escrito en «Filtrar partida / WBS» sin aplicar: se aplica con Enter; sigue a searchTerm si cambia desde fuera (p. ej. «Quitar filtros»)
  const [borradorBusqueda, setBorradorBusqueda] = useState(searchTerm);
  useEffect(() => { setBorradorBusqueda(searchTerm); }, [searchTerm]);
  const hayFiltroHoja = !!searchTerm.trim() || filterSubc !== 'all' || filterAvance !== 'all' || !!predicadoHoja;
  const firmaFiltro = hayFiltroHoja ? JSON.stringify([searchTerm.trim(), filterSubc, filterAvance, filterStatus, filtrosActivos]) : '';
  const desplegadoSinFiltro = useRef<Set<string> | null>(null);
  const refsFiltro = useRef({ nodeMap, rootKeys, expandedKeys, predicadoHoja });
  refsFiltro.current = { nodeMap, rootKeys, expandedKeys, predicadoHoja };
  useEffect(() => {
    if (!setExpandedKeys) return;
    const { nodeMap: nm, rootKeys: rk, expandedKeys: ek, predicadoHoja: ph } = refsFiltro.current;
    if (!firmaFiltro) {
      if (desplegadoSinFiltro.current) { setExpandedKeys(desplegadoSinFiltro.current); desplegadoSinFiltro.current = null; }
      return;
    }
    if (!nm || !rk) return;
    if (!desplegadoSinFiltro.current) desplegadoSinFiltro.current = new Set(ek);
    const todos = new Set<string>();
    for (const n of nm.values()) if (!n.esHoja) todos.add(n.key);
    const conCoincidencias = getVisibleHierarchyNodes(nm, rk, todos, filterSubc, filterAvance, searchTerm, { predicadoHoja: ph });
    const esP6 = (n: MasterHierarchyNode) => /p6/i.test(String(n.activityId || n.itemRef?.activityId || ''));
    setExpandedKeys(new Set(conCoincidencias.filter(n => !n.esHoja && !esP6(n)).map(n => n.key)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firmaFiltro, !!nodeMap]);
  const cabeceraFiltro = (key: string, contenido: React.ReactNode, alinear: 'izq' | 'der' | 'centro' = 'izq') => {
    const col = columnaPorKey.get(key)!;
    return (
      <div className={`flex items-center gap-1 ${alinear === 'der' ? 'justify-end' : alinear === 'centro' ? 'justify-center' : 'justify-between'}`}>
        <span className="truncate shrink-0">{contenido}</span>
        <BotonFiltroColumna columna={col} filtro={filtrosCol[key]} abierto={filtroAbierto === key}
          onAbrir={a => setFiltroAbierto(a ? key : null)} onAplicar={f => ponerFiltro(key, f)} />
        {asaAjuste(key)}
      </div>
    );
  };

  // Computes visible nodes across the full tree hierarchy,
  // working seamlessly whether the tree was collapsed or expanded.
  const filteredNodes = useMemo(() => {
    if (nodeMap && rootKeys) {
      return getVisibleHierarchyNodes(
        nodeMap,
        rootKeys,
        expandedKeys,
        filterSubc,
        filterAvance,
        searchTerm,
        { predicadoHoja, respetarPlegado: !!setExpandedKeys }
      );
    }
    
    // Fallback if nodeMap is not provided
    let result = nodes;
    if (predicadoHoja) result = result.filter(n => !n.esHoja || predicadoHoja(n));
    return result;
  }, [nodeMap, rootKeys, expandedKeys, filterSubc, filterAvance, searchTerm, predicadoHoja, nodes]);

  // High performance infinite scrolling in XLS view
  const [renderLimit, setRenderLimit] = useState<number>(100);

  // Reset limit when filters or expansion changes
  useEffect(() => {
    setRenderLimit(100);
  }, [searchTerm, filterSubc, filterAvance, hierarchyMode, filteredNodes.length, expandedKeys, predicadoHoja]);

  // Subtotales de los niveles con filtros (decisión del 3-dic-2026): cada capítulo, subcapítulo, paquete o actividad p6
  // suma SOLO sus partidas que pasan los filtros (las mismas que la fila Σ), no todas las que cuelgan de él.
  const hojasQuePasan = useMemo(
    () => (nodeMap && rootKeys ? getMatchingLeafNodes(nodeMap, rootKeys, filterSubc, filterAvance, searchTerm, { predicadoHoja }) : nodes.filter(n => n.esHoja)),
    [nodeMap, rootKeys, filterSubc, filterAvance, searchTerm, predicadoHoja, nodes]);
  const subtotalesFiltrados = useMemo(() => {
    if (!hayFiltroHoja || !nodeMap) return null;
    const hojas = hojasQuePasan;
    type Sub = { cantidadPresupuesto: number; venta: number; cantAcum: number; avanceEcon: number; planned: number; totalLeavesCount: number; cantidadesSemanales: Record<string, number>; avanceEconSemanales: Record<string, number> };
    const m = new Map<string, Sub>();
    for (const h of hojas) {
      for (let k = h.parentKey; k; k = nodeMap.get(k)?.parentKey ?? null) {
        let x = m.get(k);
        if (!x) { x = { cantidadPresupuesto: 0, venta: 0, cantAcum: 0, avanceEcon: 0, planned: 0, totalLeavesCount: 0, cantidadesSemanales: {}, avanceEconSemanales: {} }; m.set(k, x); }
        x.cantidadPresupuesto += h.cantidadPresupuesto || 0; x.venta += h.venta || 0; x.cantAcum += h.cantAcum || 0; x.avanceEcon += h.avanceEcon || 0; x.planned += (h.itemRef && plannedItem.get(h.itemRef.id)) || 0; x.totalLeavesCount++;
        for (const [w, v] of Object.entries(h.cantidadesSemanales || {})) x.cantidadesSemanales[w] = (x.cantidadesSemanales[w] || 0) + (Number(v) || 0);
        for (const [w, v] of Object.entries(h.avanceEconSemanales || {})) x.avanceEconSemanales[w] = (x.avanceEconSemanales[w] || 0) + (Number(v) || 0);
      }
    }
    return m;
  }, [hayFiltroHoja, nodeMap, hojasQuePasan, plannedItem]);

  const paginatedNodes = useMemo(() => {
    const vista = filteredNodes.slice(0, renderLimit);
    if (!subtotalesFiltrados) return vista;
    return vista.map(n => {
      if (n.esHoja) return n;
      const x = subtotalesFiltrados.get(n.key);
      if (!x) return n;
      return { ...n, ...x, saldoEcon: Math.max(0, x.venta - x.avanceEcon), pctAvance: x.venta > 0 ? Number(((x.avanceEcon / x.venta) * 100).toFixed(2)) : 0 };
    });
  }, [filteredNodes, renderLimit, subtotalesFiltrados]);

  // ── Ancho de columnas como en Excel (todas menos # y las semanales): se arrastra el borde derecho de la
  // cabecera; doble clic vuelve al ancho original. Se aplica con una regla CSS por posición de columna (nth-child,
  // leída de la cabecera) y recalcula la posición de las columnas fijas de la izquierda. Por usuario en localStorage.
  const [anchosCol, setAnchosCol] = useState<Record<string, number>>(() => {
    try { return JSON.parse(localStorage.getItem('m3.anchos') || '{}'); } catch { return {}; }
  });
  useEffect(() => { try { localStorage.setItem('m3.anchos', JSON.stringify(anchosCol)); } catch { /* sin almacenamiento */ } }, [anchosCol]);
  const tablaRef = useRef<HTMLTableElement>(null);
  const [posCol, setPosCol] = useState<Record<string, number>>({});
  React.useLayoutEffect(() => {
    const t = tablaRef.current;
    if (!t) return;
    const r: Record<string, number> = {};
    t.querySelectorAll('thead th [data-ajuste-col]').forEach(h => {
      const th = h.closest('th') as HTMLTableCellElement | null;
      if (th) r[h.getAttribute('data-ajuste-col')!] = th.cellIndex + 1;
    });
    setPosCol(prev => (JSON.stringify(prev) === JSON.stringify(r) ? prev : r));
  });
  const empezarAjuste = (key: string, e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    const th = (e.currentTarget as HTMLElement).closest('th');
    const x0 = e.clientX, w0 = th ? th.getBoundingClientRect().width : 100;
    const mover = (ev: MouseEvent) => setAnchosCol(a => ({ ...a, [key]: Math.round(Math.min(900, Math.max(36, w0 + ev.clientX - x0))) }));
    const soltar = () => { window.removeEventListener('mousemove', mover); window.removeEventListener('mouseup', soltar); document.body.style.cursor = ''; };
    window.addEventListener('mousemove', mover); window.addEventListener('mouseup', soltar);
    document.body.style.cursor = 'col-resize';
  };
  const asaAjuste = (key: string) => (
    <span data-ajuste-col={key} onMouseDown={e => empezarAjuste(key, e)} onClick={e => e.stopPropagation()}
      onDoubleClick={e => { e.stopPropagation(); setAnchosCol(a => { const n = { ...a }; delete n[key]; return n; }); }}
      title="Arrastrar para cambiar el ancho · doble clic: ancho original"
      className="absolute top-0 right-0 h-full w-[6px] cursor-col-resize z-10 hover:bg-indigo-400/60 active:bg-indigo-500/70" />
  );
  const cssAnchos = useMemo(() => {
    const reglas: string[] = [];
    for (const [k, w] of Object.entries(anchosCol)) {
      const i = posCol[k];
      if (!i) continue;
      reglas.push(`#m3-tabla>thead>tr>th:nth-child(${i}),#m3-tabla>tbody>tr>td:nth-child(${i}){width:${w}px!important;min-width:${w}px!important;max-width:${w}px!important;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}`);
    }
    // Columnas fijas de la izquierda: # (40) · WBS · id.Orig · Activity ID · Descripción
    if (['wbs', 'idOrig', 'activityId'].some(k => anchosCol[k])) {
      const w = (k: string, d: number) => anchosCol[k] ?? d;
      const lefts: [string, number][] = [['idOrig', 40 + w('wbs', 130)], ['activityId', 40 + w('wbs', 130) + w('idOrig', 85)], ['descripcion', 40 + w('wbs', 130) + w('idOrig', 85) + w('activityId', 90)]];
      for (const [k, l] of lefts) if (posCol[k]) reglas.push(`#m3-tabla>thead>tr>th:nth-child(${posCol[k]}),#m3-tabla>tbody>tr>td:nth-child(${posCol[k]}){left:${l}px!important}`);
    }
    return reglas.join('\n');
  }, [anchosCol, posCol]);

  // ── Buscador tipo Ctrl+F: busca en WBS, id.Orig, Activity ID y descripción de todo el árbol (también lo
  // plegado y lo que aún no se ha dibujado), respetando los filtros; despliega los niveles y lleva a la fila.
  const [buscador, setBuscador] = useState(false);
  const [textoBuscar, setTextoBuscar] = useState('');
  const [posBuscar, setPosBuscar] = useState(0);
  const [halladoKey, setHalladoKey] = useState<string | null>(null);
  /** Columna donde buscar: «todas» (WBS, id.Orig, Activity ID y descripción) o la clave de una columna. */
  const [colBuscar, setColBuscar] = useState<string>('todas');
  // Condiciones del buscador (decisión del 3-dic-2026): «contiene» o «empieza por» y, opcional, un segundo término con Y / O.
  // Valen para buscar (n de N) y para «Filtrar»; en columnas numéricas se busca el texto y se filtra «es igual a».
  const [opBuscar, setOpBuscar] = useState<'contains' | 'starts_with'>('contains');
  const [segundo, setSegundo] = useState<{ logic: 'and' | 'or'; op: 'contains' | 'starts_with'; val: string } | null>(null);
  // Recuadro movible: se arrastra por el asa; doble clic en el asa lo devuelve a su sitio (por usuario, localStorage)
  const [posBuscador, setPosBuscador] = useState<{ x: number; y: number } | null>(() => {
    try { const v = JSON.parse(localStorage.getItem('m3.buscadorPos') || 'null'); return v && Number.isFinite(v.x) && Number.isFinite(v.y) ? v : null; } catch { return null; }
  });
  useEffect(() => { try { if (posBuscador) localStorage.setItem('m3.buscadorPos', JSON.stringify(posBuscador)); else localStorage.removeItem('m3.buscadorPos'); } catch { /* sin almacenamiento */ } }, [posBuscador]);
  const cajaBuscador = useRef<HTMLDivElement>(null);
  const arrastrarBuscador = (e: React.MouseEvent) => {
    const el = cajaBuscador.current; if (!el) return;
    e.preventDefault();
    const r = el.getBoundingClientRect(); const dx = e.clientX - r.left, dy = e.clientY - r.top;
    const mover = (ev: MouseEvent) => setPosBuscador({
      x: Math.max(0, Math.min(ev.clientX - dx, window.innerWidth - r.width)),
      y: Math.max(0, Math.min(ev.clientY - dy, window.innerHeight - r.height)),
    });
    const soltar = () => { window.removeEventListener('mousemove', mover); window.removeEventListener('mouseup', soltar); };
    window.addEventListener('mousemove', mover); window.addEventListener('mouseup', soltar);
  };
  const entradaBuscar = useRef<HTMLInputElement>(null);
  const scrollPendiente = useRef(false);
  const normBuscar = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const hallados = useMemo<MasterHierarchyNode[]>(() => {
    const q = normBuscar(textoBuscar);
    if (!q || !nodeMap || !rootKeys) return [];
    const q2 = segundo ? normBuscar(segundo.val) : '';
    const prueba = (t: string, op: string, x: string) => (op === 'starts_with' ? t.startsWith(x) : t.includes(x));
    const cumple = (v: unknown) => {
      if (v == null || v === '') return false;
      const t = normBuscar(String(v));
      const a = prueba(t, opBuscar, q);
      if (!segundo || !q2) return a;
      const b = prueba(t, segundo.op, q2);
      return segundo.logic === 'and' ? a && b : a || b;
    };
    const todos = new Set<string>();
    for (const n of nodeMap.values()) if (!n.esHoja) todos.add(n.key);
    const orden = getVisibleHierarchyNodes(nodeMap, rootKeys, todos, filterSubc, filterAvance, searchTerm, { predicadoHoja });
    const col = colBuscar === 'todas' ? null : columnaPorKey.get(colBuscar);
    return orden.filter(n => {
      if (col) return col.tipo === 'numero' ? (() => { const v = col.valor(n); return v != null && v !== '' && normBuscar(String(v)).includes(q); })() : cumple(col.valor(n));
      const it = n.itemRef as { wbs?: string; idOrig?: string; activityId?: string } | undefined;
      return [n.wbs || it?.wbs, n.idOrig || it?.idOrig, n.activityId || it?.activityId, n.descripcion].some(cumple);
    });
  }, [textoBuscar, colBuscar, opBuscar, segundo, columnaPorKey, nodeMap, rootKeys, filterSubc, filterAvance, searchTerm, predicadoHoja]);
  // Top 20 de la columna elegida (decisión del 2-dic-2026): los valores más repetidos en las partidas que contienen
  // lo escrito, con cuántas partidas tienen cada uno; elegir uno lo busca, el embudo lo filtra (es igual a).
  const [sugAbiertas, setSugAbiertas] = useState(false);
  const [sugSel, setSugSel] = useState(-1);
  const sugerencias = useMemo<{ valor: string; n: number; col: string }[]>(() => {
    if (!buscador) return [];
    const q = normBuscar(textoBuscar);
    const cuenta = new Map<string, { valor: string; n: number; col: string }>();
    const cols = colBuscar === 'todas' ? ['wbs', 'idOrig', 'activityId', 'descripcion'] : [colBuscar];
    for (const k of cols) {
      const col = columnaPorKey.get(k);
      if (!col) continue;
      for (const n of hojasTodas) {
        const v = col.valor(n);
        if (v == null || v === '') continue;
        const txt = String(v).trim();
        if (q && !(opBuscar === 'starts_with' ? normBuscar(txt).startsWith(q) : normBuscar(txt).includes(q))) continue;
        const id = `${k}|${txt}`;
        const e = cuenta.get(id);
        if (e) e.n++; else cuenta.set(id, { valor: txt, n: 1, col: k });
      }
    }
    return [...cuenta.values()].sort((a, b) => b.n - a.n || a.valor.localeCompare(b.valor, 'es', { numeric: true })).slice(0, 20);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buscador, textoBuscar, colBuscar, opBuscar, columnaPorKey, hojasTodas]);
  useEffect(() => { setSugSel(-1); }, [textoBuscar, colBuscar]);
  /** Buscar + filtrar: lo escrito pasa a filtro (en «Todas las columnas», a la búsqueda de la barra). */
  const filtrarBuscador = (texto: string, col: string, exacto = false) => {
    const t = texto.trim();
    if (!t) return;
    const c = col === 'todas' ? null : columnaPorKey.get(col);
    if (c?.tipo === 'numero') ponerFiltro(col, { op1: 'eq', val1: t, logic: 'and', op2: '', val2: '' });
    else {
      const dos = !exacto && segundo && segundo.val.trim() ? segundo : null;
      const f: FiltroCol = { op1: exacto ? 'equals' : opBuscar, val1: t, logic: dos?.logic ?? 'and', op2: dos?.op ?? '', val2: dos?.val.trim() ?? '' };
      if (col === 'todas') setFiltroTodas(f); else ponerFiltro(col, f);
    }
    setSugAbiertas(false);
  };
  const filtroDelBuscador = colBuscar === 'todas' ? (filtroTodas ? 'todas' : '') : (filtroActivo(filtrosCol[colBuscar]) ? colBuscar : '');
  const textoCondicion = (op: string) => (op === 'starts_with' ? 'empieza por' : 'contiene');
  const resumenBuscador = () => `${textoCondicion(opBuscar)} «${textoBuscar.trim()}»${segundo && segundo.val.trim() ? ` ${segundo.logic === 'and' ? 'Y' : 'O'} ${textoCondicion(segundo.op)} «${segundo.val.trim()}»` : ''}`;
  const irAHallado = useCallback((i: number) => {
    if (!hallados.length || !nodeMap) return;
    const k = ((i % hallados.length) + hallados.length) % hallados.length;
    const n = hallados[k];
    const ancestros: string[] = [];
    for (let p = n.parentKey; p; p = nodeMap.get(p)?.parentKey ?? null) if (!expandedKeys.has(p)) ancestros.push(p);
    if (ancestros.length) {
      if (expandNodeKeys) expandNodeKeys(ancestros); else ancestros.forEach(a => toggleNodeExpand(a));
    }
    setPosBuscar(k);
    setHalladoKey(n.key);
    setActiveCell({ nodeKey: n.key, field: 'view' });
    scrollPendiente.current = true;
  }, [hallados, nodeMap, expandedKeys, expandNodeKeys, toggleNodeExpand]);
  // Al cambiar el texto, al primer resultado
  useEffect(() => {
    if (!buscador) return;
    if (hallados.length) irAHallado(0); else setHalladoKey(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textoBuscar, colBuscar, opBuscar, segundo]);
  // Que la fila hallada esté dibujada (scroll infinito) y a la vista
  useEffect(() => {
    if (!halladoKey || !scrollPendiente.current) return;
    const idx = filteredNodes.findIndex(n => n.key === halladoKey);
    if (idx < 0) return;
    if (idx >= renderLimit) { setRenderLimit(idx + 50); return; }
    const el = document.querySelector(`[data-node-key="${CSS.escape(halladoKey)}"]`);
    if (el) { el.scrollIntoView({ block: 'center' }); scrollPendiente.current = false; }
  }, [halladoKey, filteredNodes, renderLimit, paginatedNodes]);
  const abrirBuscador = useCallback(() => {
    setBuscador(true);
    setTimeout(() => { entradaBuscar.current?.focus(); entradaBuscar.current?.select(); }, 0);
  }, []);
  const cerrarBuscador = () => { setBuscador(false); setHalladoKey(null); };
  // Ctrl+F / ⌘F abre el buscador de la hoja (en lugar del del navegador, que no ve lo plegado); F3 = siguiente
  useEffect(() => {
    if (!isOpen || hoja !== 'cdo') return;
    const tecla = (e: KeyboardEvent) => {
      // MasterTab sigue montado (oculto) tras visitarlo: solo con la hoja a la vista y sin T₃ abierto encima,
      // si no se comería los atajos de T₃ y de las demás pestañas (decisión del 16-dic-2026)
      if (!tablaRef.current?.getClientRects().length || document.getElementById('cronograma-p6')) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') { e.preventDefault(); e.stopPropagation(); abrirBuscador(); }
      // Ctrl/⌘ + «+» despliega todo y Ctrl/⌘ + «−» lo pliega (en lugar del zoom del navegador), como «Expandir / Colapsar todo»
      else if ((e.ctrlKey || e.metaKey) && !e.altKey && ['+', '=', 'Add'].includes(e.key) || ((e.ctrlKey || e.metaKey) && e.code === 'NumpadAdd')) { e.preventDefault(); e.stopPropagation(); expandAllNodes(); }
      else if ((e.ctrlKey || e.metaKey) && !e.altKey && ['-', '_', 'Subtract'].includes(e.key) || ((e.ctrlKey || e.metaKey) && e.code === 'NumpadSubtract')) { e.preventDefault(); e.stopPropagation(); collapseAllNodes(); }
      else if (e.key === 'F3' && buscador) { e.preventDefault(); irAHallado(posBuscar + (e.shiftKey ? -1 : 1)); }
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [isOpen, hoja, buscador, abrirBuscador, irAHallado, posBuscar, expandAllNodes, collapseAllNodes]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
    if (scrollHeight - scrollTop <= clientHeight + 500) {
      if (renderLimit < filteredNodes.length) {
        setRenderLimit(prev => Math.min(prev + 100, filteredNodes.length));
      }
    }
  };

  // General summary totals for the first row of table (Venta $, Avance Económico $, Semanales)
  // Calculates real totals across all matching leaves in the dataset
  const sumaPlanned = (hojas: MasterHierarchyNode[]) => hojas.reduce((a, h) => a + ((h.itemRef && plannedItem.get(h.itemRef.id)) || 0), 0);
  // Cant. Presup. y Cant. Acum. se suman en todos los niveles aunque mezclen unidades (decisión del 16-dic-2026)
  const sumaCantidades = (hojas: MasterHierarchyNode[]) => hojas.reduce((a, h) => {
    a.totalCantPres += Number(h.cantidadPresupuesto) || 0; a.totalCantAcum += Number(h.cantAcum) || 0; return a;
  }, { totalCantPres: 0, totalCantAcum: 0 });
  const summaryTotals = useMemo(
    () => ({ ...calculateMasterTableSummary(hojasQuePasan, semanas), totalPlanned: sumaPlanned(hojasQuePasan), ...sumaCantidades(hojasQuePasan) }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hojasQuePasan, semanas, plannedItem]);

  // In-cell editing
  const [editingCell, setEditingCell] = useState<{
    itemId: string;
    field: string;
    weekId?: string;
    nodeKey: string;
  } | null>(null);
  const [editValue, setEditValue] = useState<string>('');
  const editInputRef = useRef<HTMLInputElement>(null);
  const isSwitchingCellRef = useRef<boolean>(false);

  // Focus input automatically
  useEffect(() => {
    if (editingCell && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [editingCell]);

  // Commit current editing cell without clearing editingCell
  const commitCurrentEdit = () => {
    if (!editingCell) return;

    const { itemId, field, weekId } = editingCell;
    const isNumberField = ['qty', 'precio', 'step', 'cantPres'].includes(field);
    const cleanNum = isNumberField ? (parseFloat(editValue.replace(/[$,]/g, '').trim()) || 0) : 0;
    
    const curItem = items.find(it => it.id === itemId);
    if (field === 'qty' && weekId) {
      const prevQty = curItem?.cantidadesSemanales?.[weekId] || 0;
      if (cleanNum !== prevQty) {
        onUpdateItemQuantity(itemId, weekId, cleanNum);
      }
    } else if (['precio', 'step', 'cantPres'].includes(field)) {
      const prevVal = Number((curItem as any)?.[field]) || 0;
      if (cleanNum !== prevVal) {
        onUpdateItemProperty(itemId, field as any, cleanNum);
      }
    } else if (onUpdateItemStringProperty) {
      const prevStr = String((curItem as any)?.[field] ?? '').trim();
      const newStr = editValue.trim();
      if (newStr !== prevStr) {
        onUpdateItemStringProperty(itemId, field, newStr);
      }
    }
  };

  // Generalized value committer for Formula Bar, Paste, and In-cell
  const commitValueToCell = useCallback((nodeKey: string, field: string, valueStr: string, weekId?: string) => {
    const node = nodes.find(n => n.key === nodeKey);
    if (!node || !node.esHoja || !node.itemRef) return false;

    const itemId = node.itemRef.id;
    const isNumberField = ['qty', 'precio', 'step', 'cantPres'].includes(field);
    const cleanNum = isNumberField ? (parseFloat(valueStr.replace(/[$,]/g, '').trim()) || 0) : 0;

    const curItem = items.find(it => it.id === itemId);
    if (field === 'qty' && weekId) {
      const prevQty = curItem?.cantidadesSemanales?.[weekId] || 0;
      if (cleanNum !== prevQty) {
        onUpdateItemQuantity(itemId, weekId, cleanNum);
      }
      return true;
    } else if (['precio', 'step', 'cantPres'].includes(field)) {
      const prevVal = Number((curItem as any)?.[field]) || 0;
      if (cleanNum !== prevVal) {
        onUpdateItemProperty(itemId, field as any, cleanNum);
      }
      return true;
    } else if (onUpdateItemStringProperty) {
      const prevStr = String((curItem as any)?.[field] ?? '').trim();
      const newStr = valueStr.trim();
      if (newStr !== prevStr) {
        onUpdateItemStringProperty(itemId, field, newStr);
      }
      return true;
    }
    return false;
  }, [nodes, items, onUpdateItemQuantity, onUpdateItemProperty, onUpdateItemStringProperty]);

  // Extracts the raw unformatted string value of any cell
  const getCellRawValue = useCallback((nodeKey: string, field: string, weekId?: string): string => {
    const node = nodes.find(n => n.key === nodeKey);
    if (!node) return '';
    if (field === 'qty' && weekId) {
      const q = node.cantidadesSemanales?.[weekId];
      return q !== undefined && q !== null ? String(q) : '0';
    }
    const item = node.itemRef;
    if (field === 'cantPres') {
      const val = node.cantidadPresupuesto ?? item?.cantidadPresupuesto ?? (item as any)?.cantPres;
      return val !== undefined && val !== null ? String(val) : '0';
    }
    if (field === 'precio') {
      const val = node.precio ?? item?.precio;
      return val !== undefined && val !== null ? String(val) : '0';
    }
    if (field === 'step') {
      const val = node.step ?? item?.step;
      return val !== undefined && val !== null ? String(val) : '0';
    }
    if (field === 'wbs') return String(node.wbs || '');
    if (field === 'idOrig') return String(node.idOrig || item?.idOrig || '');
    if (field === 'activityId') return String(node.activityId || item?.activityId || '');
    if (field === 'descripcion') return String(node.descripcion || '');
    if (field === 'venta') return String(node.venta ?? 0);
    if (field === 'subcontratista') return String(node.subcontratista || '');
    if (field === 'cantAcum') return String(node.cantAcum ?? 0);
    if (field === 'avanceEcon') return String(node.avanceEcon ?? 0);
    if (field === 'saldoEcon') return String(node.saldoEcon ?? 0);
    if (field === 'pctAvance') return String(node.pctAvance !== undefined ? node.pctAvance.toFixed(1) : '0');
    if (field === 'planned') return String(plannedNodoTodo.get(nodeKey) ?? 0);

    return String((node.itemRef as any)?.[field] ?? (node as any)[field] ?? '');
  }, [nodes, plannedNodoTodo]);

  // Select cell: sets selection, populates Formula Bar, but does NOT enter in-cell edit
  const selectCell = useCallback((nodeKey: string, field: string, weekId?: string) => {
    setActiveCell({ nodeKey, field, weekId });
    const raw = getCellRawValue(nodeKey, field, weekId);
    setFormulaBarValue(raw);
    setInitialFormulaBarValue(raw);
    if (editingCell) {
      commitCurrentEdit();
      setEditingCell(null);
    }
  }, [getCellRawValue, editingCell]);

  const startCellEdit = (
    nodeKey: string,
    itemId: string,
    field: string,
    currentVal: number | string,
    weekId?: string
  ) => {
    setActiveCell({ nodeKey, field, weekId });
    setEditingCell({ itemId, field, weekId, nodeKey });
    setEditValue(currentVal === 0 ? '' : (currentVal == null ? '' : String(currentVal)));
  };

  // Synchronize formulaBarValue when activeCell or underlying item changes
  useEffect(() => {
    if (!activeCell) {
      setFormulaBarValue('');
      setInitialFormulaBarValue('');
      return;
    }
    const raw = getCellRawValue(activeCell.nodeKey, activeCell.field, activeCell.weekId);
    setFormulaBarValue(raw);
    setInitialFormulaBarValue(raw);
  }, [activeCell, getCellRawValue]);

  // List of fields in horizontal order for ArrowLeft / ArrowRight / Tab navigation
  const getAvailableFields = useCallback(() => {
    const base = ['wbs', 'idOrig', 'activityId', 'descripcion'];
    const attrs = showAttributeCols
      ? ['macro', 'grupo', 'tipo', 'partidas', 'cap', 'scap', 'unit', 'componente', 'ubicacion', 'proceso', 'resp']
      : [];
    const metrics = avanza
      ? ['cantPres', 'subcontratista', 'pctAvance', 'planned', 'cantAcum', 'avanceEcon', 'saldoEcon']
      : ['cantPres', 'precio', 'step', 'venta', 'subcontratista', 'pctAvance', 'planned', 'cantAcum', 'avanceEcon', 'saldoEcon'];
    const weeks = !showAttributeCols ? weeksShown.map(w => `week_${w.id}`) : [];
    return [...base, ...attrs, ...metrics, ...weeks];
  }, [showAttributeCols, weeksShown, avanza]);

  // Smooth keyboard navigation across the entire grid
  const navigateActiveCell = useCallback((direction: 'down' | 'up' | 'right' | 'left') => {
    if (!activeCell) {
      const first = paginatedNodes[0];
      if (first) selectCell(first.key, 'wbs');
      return;
    }

    const allFields = getAvailableFields();
    const curFieldKey = activeCell.field === 'qty' && activeCell.weekId ? `week_${activeCell.weekId}` : activeCell.field;
    const curFieldIdx = allFields.indexOf(curFieldKey);

    const curRowIdx = paginatedNodes.findIndex(n => n.key === activeCell.nodeKey);
    if (curRowIdx === -1) return;

    if (direction === 'down') {
      if (curRowIdx < paginatedNodes.length - 1) {
        const nextNode = paginatedNodes[curRowIdx + 1];
        selectCell(nextNode.key, activeCell.field, activeCell.weekId);
      }
    } else if (direction === 'up') {
      if (curRowIdx > 0) {
        const prevNode = paginatedNodes[curRowIdx - 1];
        selectCell(prevNode.key, activeCell.field, activeCell.weekId);
      }
    } else if (direction === 'right') {
      if (curFieldIdx >= 0 && curFieldIdx < allFields.length - 1) {
        const nextFieldKey = allFields[curFieldIdx + 1];
        if (nextFieldKey.startsWith('week_')) {
          const weekId = nextFieldKey.replace('week_', '');
          selectCell(activeCell.nodeKey, 'qty', weekId);
        } else {
          selectCell(activeCell.nodeKey, nextFieldKey);
        }
      }
    } else if (direction === 'left') {
      if (curFieldIdx > 0) {
        const prevFieldKey = allFields[curFieldIdx - 1];
        if (prevFieldKey.startsWith('week_')) {
          const weekId = prevFieldKey.replace('week_', '');
          selectCell(activeCell.nodeKey, 'qty', weekId);
        } else {
          selectCell(activeCell.nodeKey, prevFieldKey);
        }
      }
    }
  }, [activeCell, paginatedNodes, getAvailableFields, selectCell]);

  // Is the currently active cell editable?
  const isCellEditable = useMemo(() => {
    if (!activeCell) return false;
    const node = nodes.find(n => n.key === activeCell.nodeKey);
    if (!node || !node.esHoja || !node.itemRef) return false;
    const editableFields = [
      'macro', 'grupo', 'tipo', 'partidas', 'cap', 'scap', 'unit',
      'componente', 'ubicacion', 'proceso', 'resp', 'cantPres', 'precio', 'step', 'qty'
    ];
    return editableFields.includes(activeCell.field);
  }, [activeCell, nodes]);

  const isFormulaBarDirty = formulaBarValue !== initialFormulaBarValue;

  const handleCancelFormulaBar = useCallback(() => {
    setFormulaBarValue(initialFormulaBarValue);
    formulaBarInputRef.current?.blur();
  }, [initialFormulaBarValue]);

  const handleCommitFormulaBar = useCallback((navigateDirection?: 'down' | 'right') => {
    if (!activeCell) return;
    const success = commitValueToCell(activeCell.nodeKey, activeCell.field, formulaBarValue, activeCell.weekId);
    if (success) {
      setInitialFormulaBarValue(formulaBarValue);
      showToast(`Guardado: "${formulaBarValue}"`, 'info');
    }
    if (navigateDirection === 'down') {
      navigateActiveCell('down');
    } else if (navigateDirection === 'right') {
      navigateActiveCell('right');
    }
  }, [activeCell, formulaBarValue, commitValueToCell, showToast, navigateActiveCell]);

  // Excel Copy Cell Action
  const handleCopyCell = useCallback(() => {
    if (!activeCell) return;
    const rawVal = getCellRawValue(activeCell.nodeKey, activeCell.field, activeCell.weekId);
    setCopiedCell({
      nodeKey: activeCell.nodeKey,
      field: activeCell.field,
      weekId: activeCell.weekId,
      val: rawVal,
    });

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(String(rawVal)).catch(() => {});
    }
    showToast(`Copiado: "${rawVal}" (Ctrl+V para pegar en otra celda)`, 'copy');
  }, [activeCell, getCellRawValue, showToast]);

  // Excel Paste Cell Action
  const handlePasteCell = useCallback(async (textOverride?: string) => {
    if (!activeCell) return;
    const node = nodes.find(n => n.key === activeCell.nodeKey);
    if (!node || !node.esHoja || !node.itemRef) {
      showToast('Esta celda es de solo lectura (no se puede editar)', 'info');
      return;
    }

    const editableFields = [
      'macro', 'grupo', 'tipo', 'partidas', 'cap', 'scap', 'unit',
      'componente', 'ubicacion', 'proceso', 'resp', 'cantPres', 'precio', 'step', 'qty'
    ];
    if (!editableFields.includes(activeCell.field)) {
      showToast('La columna seleccionada es de solo lectura', 'info');
      return;
    }

    let textToPaste = textOverride;
    if (textToPaste === undefined) {
      if (copiedCell && copiedCell.val !== undefined) {
        textToPaste = String(copiedCell.val);
      } else if (navigator.clipboard && navigator.clipboard.readText) {
        try {
          textToPaste = await navigator.clipboard.readText();
        } catch {
          textToPaste = '';
        }
      }
    }

    if (textToPaste === undefined || textToPaste === null || textToPaste === '') {
      showToast('No hay datos copiados para pegar', 'info');
      return;
    }

    const cleanPaste = textToPaste.trim();
    const success = commitValueToCell(activeCell.nodeKey, activeCell.field, cleanPaste, activeCell.weekId);
    if (success) {
      setFormulaBarValue(cleanPaste);
      setInitialFormulaBarValue(cleanPaste);
      showToast(`Pegado en celda: "${cleanPaste}"`, 'paste');
    }
  }, [activeCell, nodes, copiedCell, commitValueToCell, showToast]);

  // Global Excel Keyboard Shortcuts & Navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!isOpen) return;

      const isInputFocused =
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA';

      // When user is typing inside an input/textarea
      if (isInputFocused) {
        if (e.key === 'Escape') {
          if (editingCell) {
            setEditingCell(null);
          } else {
            handleCancelFormulaBar();
          }
        }
        return;
      }

      // When grid has selection focus (Excel mode)
      if (e.key === 'Escape') {
        if (copiedCell) {
          setCopiedCell(null); // Clear copy marching ants
        }
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'c' || e.key === 'C')) {
        e.preventDefault();
        handleCopyCell();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V')) {
        e.preventDefault();
        handlePasteCell();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === 'x' || e.key === 'X')) {
        e.preventDefault();
        handleCopyCell();
        if (isCellEditable && activeCell) {
          commitValueToCell(activeCell.nodeKey, activeCell.field, '', activeCell.weekId);
          setFormulaBarValue('');
          setInitialFormulaBarValue('');
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (isCellEditable && activeCell) {
          e.preventDefault();
          commitValueToCell(activeCell.nodeKey, activeCell.field, '', activeCell.weekId);
          setFormulaBarValue('');
          setInitialFormulaBarValue('');
          showToast('Contenido borrado', 'info');
        }
      } else if (e.key === 'F2') {
        e.preventDefault();
        formulaBarInputRef.current?.focus();
        formulaBarInputRef.current?.select();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        navigateActiveCell(e.shiftKey ? 'up' : 'down');
      } else if (e.key === 'Tab') {
        e.preventDefault();
        navigateActiveCell(e.shiftKey ? 'left' : 'right');
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        navigateActiveCell('down');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        navigateActiveCell('up');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        navigateActiveCell('right');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        navigateActiveCell('left');
      } else if (
        isCellEditable &&
        e.key.length === 1 &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey
      ) {
        // Alphanumeric typing on selected cell redirects to Formula Bar like Excel
        setFormulaBarValue(e.key);
        formulaBarInputRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    isOpen,
    editingCell,
    copiedCell,
    activeCell,
    isCellEditable,
    handleCopyCell,
    handlePasteCell,
    navigateActiveCell,
    commitValueToCell,
    handleCancelFormulaBar,
    showToast
  ]);

  // Intercept native browser paste on grid
  useEffect(() => {
    const handleNativePaste = (e: ClipboardEvent) => {
      if (!isOpen) return;
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      const text = e.clipboardData?.getData('text');
      if (text !== undefined && activeCell) {
        e.preventDefault();
        handlePasteCell(text);
      }
    };

    window.addEventListener('paste', handleNativePaste);
    return () => window.removeEventListener('paste', handleNativePaste);
  }, [isOpen, activeCell, handlePasteCell]);

  // Commit editing and navigate to next/prev cell (in-cell)
  const commitEditAndNavigate = (direction?: 'down' | 'up' | 'right' | 'left') => {
    if (!editingCell) return;
    commitCurrentEdit();
    setEditingCell(null);
    if (direction) {
      navigateActiveCell(direction);
    }
  };

  const handleKeyDownInCell = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitEditAndNavigate(e.shiftKey ? 'up' : 'down');
    } else if (e.key === 'Tab') {
      e.preventDefault();
      commitEditAndNavigate(e.shiftKey ? 'left' : 'right');
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setEditingCell(null);
    }
  };

  // Selected item information for the Formula Bar
  const selectedNode = useMemo(() => {
    if (!activeCell) return nodes[0] || null;
    return nodes.find(n => n.key === activeCell.nodeKey) || null;
  }, [activeCell, nodes]);

  const selectedWeek = useMemo(() => {
    if (!activeCell?.weekId) return null;
    return semanas.find(s => s.id === activeCell.weekId) || null;
  }, [activeCell, semanas]);

  const activeFieldLabel = useMemo(() => {
    if (!activeCell) return 'FX';
    if (activeCell.weekId) {
      const sem = semanas.find(s => s.id === activeCell.weekId);
      return sem?.label || activeCell.weekId;
    }
    const fieldMap: Record<string, string> = {
      row: 'FILA',
      wbs: 'WBS',
      idOrig: 'ID.ORIG',
      activityId: 'ACT.ID',
      descripcion: 'DESCRIPCIÓN',
      macro: 'MACRO',
      grupo: 'GRUPO',
      tipo: 'TIPO',
      partidas: 'PARTIDAS',
      cap: 'CAP',
      scap: 'SCAP',
      unit: 'UNIT',
      componente: 'COMPONENTE',
      ubicacion: 'UBICACIÓN',
      proceso: 'PROCESO',
      resp: 'RESPONSABLE',
      cantPres: 'CANT.PRES',
      precio: 'PRECIO',
      step: 'STEP',
      venta: 'VENTA',
      subcontratista: 'SUBCONTRATISTA',
      planned: 'PLANNED',
      cantAcum: 'CANT.ACUM',
      avanceEcon: 'AVANCE ',
      saldoEcon: 'SALDO ',
      pctAvance: '% AVANCE',
      qty: 'CANT.SEMANAL'
    };
    return fieldMap[activeCell.field] || activeCell.field.toUpperCase();
  }, [activeCell, semanas]);

  const activeCellValue = useMemo(() => {
    if (!activeCell || !selectedNode) return '';
    const field = activeCell.field;
    if (field === 'qty' && activeCell.weekId) {
      return selectedNode.cantidadesSemanales?.[activeCell.weekId] ?? 0;
    }
    const item = selectedNode.itemRef;
    if (field === 'wbs') return selectedNode.wbs;
    if (field === 'idOrig') return selectedNode.idOrig || item?.idOrig || '';
    if (field === 'activityId') return selectedNode.activityId || item?.activityId || '';
    if (field === 'descripcion') return selectedNode.descripcion;
    if (field === 'cantPres') return selectedNode.cantidadPresupuesto;
    if (field === 'precio') return `${selectedNode.precio}`;
    if (field === 'step') return selectedNode.step;
    if (field === 'venta') return `${selectedNode.venta.toLocaleString('es-ES')}`;
    if (field === 'subcontratista') return selectedNode.subcontratista || '';
    if (field === 'cantAcum') return selectedNode.cantAcum;
    if (field === 'avanceEcon') return `${selectedNode.avanceEcon.toLocaleString('es-ES')}`;
    if (field === 'saldoEcon') return `${selectedNode.saldoEcon.toLocaleString('es-ES')}`;
    if (field === 'pctAvance') return `${selectedNode.pctAvance.toFixed(1)}%`;
    if (field === 'planned') return (plannedNodoTodo.get(selectedNode.key) ?? 0).toLocaleString('es-ES');
    return (selectedNode as any)[field] ?? (item as any)?.[field] ?? '';
  }, [activeCell, selectedNode]);

  if (!isOpen) return null;

  return (
    <div
      id="master-xls-sheet-overlay"
      className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex flex-col h-screen w-screen overflow-hidden select-none animate-in fade-in duration-100"
    >
      <div className="flex flex-col h-full w-full bg-[#f8fafc] text-slate-800 shadow-2xl">
        {/* 1. EXCEL TOP HEADER (Dark Green Ribbon) */}
        <div className="bg-[#F5F8F9] text-[#14212A] px-4 py-2 flex flex-wrap items-center justify-between gap-3 border-b border-[#D5DEE2] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="hidden">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-[11px] font-['Barlow_Condensed'] font-semibold tracking-wider uppercase text-[#14212A]">
                  Master CDO — Hoja Excel
                </h2>
                <span className="text-[10px] font-medium px-1.5 py-0.2 rounded bg-white text-[#5A6A74] border border-[#D5DEE2]">
                  Pantalla Completa
                </span>
                {hasUnsavedCloudChanges && (
                  <span className="flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-400 text-amber-950">
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-950 animate-pulse" />
                    Cambios sin sincronizar
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#5A6A74] font-mono">
                Vista de alta productividad para avanzar cantidades físicas, calibrar precios y editar atributos de Activity ID.
              </p>
            </div>
          </div>

          {/* Quick Metrics in Header */}
          <div className="hidden lg:flex items-center gap-4 text-xs font-mono">
            <div className="bg-white border border-[#D5DEE2] rounded-lg px-2.5 py-1">
              <span className="text-[10px] text-[#5A6A74] uppercase block font-sans">Presupuesto</span>
              <span className="font-bold text-[#14212A]">{totals.totalVentaPresupuesto.toLocaleString('es-ES', { maximumFractionDigits: 0 })}</span>
            </div>
            <div className="bg-white border border-[#D5DEE2] rounded-lg px-2.5 py-1">
              <span className="text-[10px] text-[#5A6A74] uppercase block font-sans">Avance Econ.</span>
              <span className="font-bold text-green-700">{totals.totalAvanceEconomico.toLocaleString('es-ES', { maximumFractionDigits: 0 })}</span>
            </div>
            <div className="bg-white border border-[#D5DEE2] rounded-lg px-2.5 py-1">
              <span className="text-[10px] text-[#5A6A74] uppercase block font-sans">% Avance</span>
              <span className="font-bold text-[#CD0000]">{totals.pctAvanceEconomico.toFixed(1)}%</span>
            </div>
          </div>

          {/* Header Action Buttons */}
          <div className="flex items-center gap-2">
            {hasUnsavedCloudChanges ? (
              <button
                type="button"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-bold text-xs shadow-xs transition-all cursor-pointer"
                title="Borrador Protegido (Guardado Local)"
              >
                <HardDrive className="w-3.5 h-3.5" />
                <span>Borrador: Protegido</span>
              </button>
            ) : (
              <button
                type="button"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 font-bold text-xs shadow-xs transition-all cursor-pointer"
                title="Nube al día"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Nube al día</span>
              </button>
            )}

            <button
              type="button"
              onClick={onSaveLocal}
              className="flex items-center justify-center w-8 h-8 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold text-xs shadow-xs transition-all cursor-pointer"
              title="Guardar localmente"
            >
              <Save className="w-4 h-4" />
            </button>
            
            <button
              type="button"
              onClick={onSaveCloud}
              disabled={isSavingCloud}
              className={`flex items-center justify-center w-8 h-8 rounded-xl font-bold text-xs shadow-xs transition-all cursor-pointer border ${
                hasUnsavedCloudChanges
                  ? 'bg-amber-400 hover:bg-amber-300 text-amber-950 border-amber-500'
                  : 'bg-slate-800 hover:bg-slate-700 text-white border-slate-900'
              }`}
              title="Sincronizar con la nube (Cloudflare)"
            >
              <Cloud className={`w-4 h-4 ${isSavingCloud ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={onLoadExcel}
              className="flex items-center justify-center w-8 h-8 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold text-xs shadow-xs transition-all cursor-pointer"
              title="Cargar el master"
            >
              <Upload className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onExportExcel}
              className="flex items-center justify-center w-8 h-8 rounded-xl bg-slate-50 border border-slate-200 text-slate-600 hover:bg-slate-100 font-bold text-xs shadow-xs transition-all cursor-pointer"
              title="Descargar archivo Excel"
            >
              <Download className="w-4 h-4" />
            </button>

            <div className="w-px h-6 bg-[#D5DEE2] mx-1"></div>

            <button
              type="button"
              onClick={onOpenWbsEditor}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-bold text-xs shadow-xs transition-all cursor-pointer"
              title="Editor WBS"
            >
              <ListTree className="w-3.5 h-3.5" />
              <span>WBS</span>
            </button>

            <button
              type="button"
              onClick={onBack}
              className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-800 font-black text-xs shadow-md transition-all cursor-pointer border border-slate-200"
              title="Volver a la pestaña Resumen"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-indigo-700" />
              <span>Volver</span>
            </button>
          </div>
        </div>

        {/* 2. EXCEL COMMAND TOOLBAR (Ribbon Controls) */}
        <div className="bg-white border-b border-slate-200 px-4 py-2 flex items-start gap-3 text-xs shrink-0 shadow-2xs">
        <div className="flex flex-col gap-1.5 min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {/* View Mode (Q / $ / Dual) */}
            <div className="inline-flex bg-[#F5F8F9] rounded-lg p-0.5 border border-[#D5DEE2] text-xs font-bold text-[#5A6A74] shadow-xs">
              <button
                type="button"
                onClick={() => setViewMode('qty')}
                className={`px-3 py-1 rounded-md transition-all flex items-center gap-1 cursor-pointer select-none ${
                  viewMode === 'qty'
                    ? 'bg-[#CD0000] text-white shadow-xs font-bold'
                    : 'text-[#5A6A74] hover:text-[#14212A] hover:bg-[#EEF2F3]'
                }`}
                title="Mostrar cantidades físicas de obra"
              >
                Q
              </button>
              <button
                type="button"
                onClick={() => setViewMode('econ')}
                className={`px-3 py-1 rounded-md transition-all flex items-center gap-1 cursor-pointer select-none ${
                  viewMode === 'econ'
                    ? 'bg-[#CD0000] text-white shadow-xs font-bold'
                    : 'text-[#5A6A74] hover:text-[#14212A] hover:bg-[#EEF2F3]'
                }`}
                title="Mostrar avance económico / Venta (V = Valor)"
              >
                V
              </button>
              <button
                type="button"
                onClick={() => setViewMode('dual')}
                className={`px-3 py-1 rounded-md transition-all flex items-center gap-1 cursor-pointer select-none ${
                  viewMode === 'dual'
                    ? 'bg-[#CD0000] text-white shadow-xs font-bold'
                    : 'text-[#5A6A74] hover:text-[#14212A] hover:bg-[#EEF2F3]'
                }`}
                title="Dual: Cantidad física (Q) y valor económico (V)"
              >
                Q & V
              </button>
            </div>

            {/* Hierarchy Levels */}
            {hierarchyMode !== 'flat' && (
              <div className="flex items-center gap-1">
                <select
                  value={hierarchyLevel}
                  onChange={e => onHierarchyLevelChange(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-1 text-xs font-bold text-slate-700 outline-none"
                >
                  <option value="0">0. Colapsado</option>
                  <option value="1">1. Capítulos</option>
                  <option value="2">2. Subcapítulos</option>
                  <option value="3">3. Paquetes</option>
                  <option value="all">Todos los Niveles</option>
                </select>
                <button
                  type="button"
                  onClick={expandAllNodes}
                  className="p-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
                  title="Expandir Todo"
                >
                  <ChevronsUpDown className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={collapseAllNodes}
                  className="p-1 text-slate-500 hover:text-slate-800 hover:bg-slate-100 rounded-lg"
                  title="Colapsar Todo"
                >
                  <ChevronsDownUp className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Year Selector Tabs (hidden when in attribute view) */}
            {!showAttributeCols && availableYears.length > 0 && (
              <div className="flex items-center gap-1 bg-slate-100 rounded-xl p-0.5 border border-slate-200">
                  <span className="text-[10px] uppercase font-black text-slate-500 px-1.5">Año:</span>
                  {availableYears.map(yr => {
                    const currentCalendarYear = String(new Date().getFullYear());
                    const isCurrent = yr === currentCalendarYear;
                    const isLatest = yr === latestYear;
                    const isSelected = (selectedYear === 'latest' && isLatest) || selectedYear === yr;
                    return (
                      <button
                        key={yr}
                        id={`btn-year-tab-${yr}`}
                        type="button"
                        onClick={() => setSelectedYear(yr)}
                        className={`px-2 py-0.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-700 text-white shadow-2xs font-black'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                        }`}
                        title={`Mostrar semanas del año ${yr}${isCurrent ? ' (Año en curso)' : ''}`}
                      >
                        {yr} {isCurrent ? (
                          <span className="text-[9px] opacity-90 font-normal ml-0.5">• Actual</span>
                        ) : (
                          isLatest && <span className="text-[9px] opacity-85 font-normal ml-0.5">• Último</span>
                        )}
                      </button>
                    );
                  })}
                  {availableYears.length > 1 && (
                    <button
                      id="btn-year-tab-all"
                      type="button"
                      onClick={() => setSelectedYear('all')}
                      className={`px-2 py-0.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        selectedYear === 'all'
                          ? 'bg-emerald-700 text-white shadow-2xs font-black'
                          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                      }`}
                      title="Mostrar todas las semanas de todos los años"
                    >
                      Todos ({semanas.length})
                    </button>
                  )}
                </div>
            )}

            {/* Add week button */}
            <button
              type="button"
              onClick={onAddWeek}
              className="flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-black text-xs transition-colors cursor-pointer"
              title="Añadir una nueva semana de corte"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ Semana</span>
            </button>
          </div>
          {/* Filtros, debajo del selector Q / V / Q&V */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              {/* Filtra solo al pulsar Enter (decisión del 9-dic-2026): escribir no recalcula la hoja; Esc vuelve a lo aplicado */}
              <input
                id="m3-filtro-partida"
                type="text"
                value={borradorBusqueda}
                onChange={e => setBorradorBusqueda(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') { e.preventDefault(); setSearchTerm(borradorBusqueda.trim()); }
                  else if (e.key === 'Escape') { e.preventDefault(); setBorradorBusqueda(searchTerm); }
                }}
                placeholder="Filtrar partida / WBS (Enter)..."
                title="Escribe y pulsa Enter para filtrar; Esc deshace lo escrito"
                className={`pl-8 ${searchTerm ? 'pr-6' : 'pr-3'} py-1 border rounded-xl text-xs outline-none focus:ring-2 focus:ring-emerald-500/20 w-44 ${borradorBusqueda.trim() !== searchTerm.trim() ? 'bg-amber-50 border-amber-300' : 'bg-slate-50 border-slate-200'}`}
              />
              {searchTerm && (
                <button id="m3-filtro-partida-quitar" type="button" title="Quitar este filtro" onClick={() => { setSearchTerm(''); setBorradorBusqueda(''); }}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs leading-none cursor-pointer">✕</button>
              )}
            </div>
            {(() => {
              const hay = !!searchTerm || filterSubc !== 'all' || filterAvance !== 'all' || filterStatus.length > 0 || filtrosActivos.length > 0 || soloNotas || !!filtroTodas;
              return (
                <>
                <button id="m3-buscar" type="button" onClick={abrirBuscador} title="Buscar en la hoja (Ctrl+F): WBS, id.Orig, Activity ID o descripción, también en lo plegado"
                  className="px-2.5 py-1.5 rounded-lg border border-[#D5DEE2] bg-white text-[#14212A] hover:bg-[#F5F8F9] text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0">
                  <Search className="w-3.5 h-3.5" />Buscar
                </button>
                <button id="m3-quitar-filtros" type="button" disabled={!hay}
                  onClick={() => { setSearchTerm(''); setFilterSubc('all'); setFilterAvance('all'); setFilterStatus([]); setFiltrosCol({}); setSoloNotas(false); setFiltroTodas(null); }}
                  title="Quitar todos los filtros: búsqueda, SubC, status, avance y filtros de columna"
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-bold ${hay ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100 cursor-pointer' : 'bg-white border-slate-200 text-slate-300 cursor-default'}`}>
                  <FilterX className="w-3.5 h-3.5" /> Quitar filtros
                </button>
                <div className="relative shrink-0">
                  <button id="m3-notas" type="button" onClick={() => setMenuNotas(v => !v)}
                    title="Notas de campo: clic en la descripción de una partida para anotar su status y cantidad. Aquí: ver solo las partidas con notas y exportarlas."
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1 cursor-pointer ${soloNotas ? 'bg-amber-400 border-amber-500 text-[#1E1B4B]' : pendientes ? 'bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100' : 'bg-white border-[#D5DEE2] text-[#14212A] hover:bg-[#F5F8F9]'}`}>
                    <StickyNote className="w-3.5 h-3.5" /> Notas de campo{pendientes ? ` (${pendientes})` : ''}
                  </button>
                  {menuNotas && (
                    <div id="m3-notas-menu" className="absolute z-[70] left-0 top-full mt-1 w-[260px] bg-white border border-[#D5DEE2] rounded-xl shadow-xl p-1.5 text-[11.5px]" onMouseLeave={() => setMenuNotas(false)}>
                      <div className="px-2 py-1 text-[10.5px] text-[#5A6A74]">{notas.length} notas · {pendientes} pendientes. Para anotar: clic en la descripción de la partida.</div>
                      <label className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-[#F5F8F9] cursor-pointer">
                        <input id="m3-notas-solo" type="checkbox" checked={soloNotas} onChange={e => setSoloNotas(e.target.checked)} /> Ver solo partidas con notas pendientes
                      </label>
                      <button id="m3-notas-exportar-pend" onClick={() => exportarNotas(true)} className="w-full text-left px-2 py-1.5 rounded hover:bg-[#F5F8F9] cursor-pointer flex items-center gap-2"><Download className="w-3.5 h-3.5" /> Exportar pendientes ({pendientes})</button>
                      <button id="m3-notas-exportar" onClick={() => exportarNotas(false)} className="w-full text-left px-2 py-1.5 rounded hover:bg-[#F5F8F9] cursor-pointer flex items-center gap-2"><Download className="w-3.5 h-3.5" /> Exportar todas ({notas.length})</button>
                      <button onClick={() => { recargarNotas(); setMenuNotas(false); }} className="w-full text-left px-2 py-1.5 rounded hover:bg-[#F5F8F9] cursor-pointer flex items-center gap-2"><RefreshCw className="w-3.5 h-3.5" /> Actualizar</button>
                    </div>
                  )}
                </div>
                </>
              );
            })()}

            {filtroTodas && (
              <span id="m3-filtro-todas" className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 text-[11px] font-bold">
                <span>Todas las columnas: {resumenFiltro(filtroTodas, 'texto')}</span>
                <button type="button" onClick={() => setFiltroTodas(null)} className="text-indigo-400 hover:text-indigo-800 p-0.5 rounded cursor-pointer" title="Quitar filtro"><X className="w-3 h-3" /></button>
              </span>
            )}
            {/* Filtros de columna activos */}
            {filtrosActivos.map(([k, f]) => {
              const col = columnaPorKey.get(k)!;
              return (
                <span key={k} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 text-[11px] font-bold">
                  <span>{col.titulo}: {resumenFiltro(f, col.tipo)}</span>
                  <button type="button" onClick={() => ponerFiltro(k, null)}
                    className="text-indigo-400 hover:text-indigo-800 p-0.5 rounded cursor-pointer" title={`Quitar filtro de ${col.titulo}`}>
                    <X className="w-3 h-3" />
                  </button>
                </span>
              );
            })}

          </div>
        </div>
        {/* A la derecha, bajo WBS / Volver: Avanza y Atributos arriba; SubC y avance debajo */}
        <div className="ml-auto shrink-0 flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-2">
                {/* Vista Avanza: solo las columnas para avanzar */}
                <button
                  id="btn-xls-avanza"
                  type="button"
                  onClick={() => { const v = !avanza; setAvanza(v); if (v && showAttributeCols) setShowAttributeCols(false); }}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-xl border text-xs font-bold transition-all cursor-pointer select-none ${
                    avanza
                      ? 'bg-emerald-700 border-emerald-800 text-white shadow-sm font-black ring-2 ring-emerald-400/40'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50 hover:border-slate-400'
                  }`}
                  title="Avanza: muestra solo Cant. Presup., Subcontratista, Cant. Acum., Avance, Saldo y % Av. (y las semanas)"
                >
                  <TrendingUp className={`w-3.5 h-3.5 ${avanza ? 'text-white' : 'text-emerald-700'}`} />
                  <span>Avanza</span>
                </button>
                {/* Semana a avanzar: una semana, un mes completo o todas (desplegable por año › mes › semana) */}
                {!showAttributeCols && semanas.length > 0 && (
                  <SelectorSemana semanas={displayedWeeks} valor={semanaSel} onCambiar={setSemanaSel} />
                )}

                {/* Toggle Attribute View (Unit, Componente, Macro, Grupo, Tipo, CAP, SCAP) - hides execution weeks */}
                <button
                  id="btn-xls-toggle-attributes"
                  type="button"
                  onClick={() => { const v = !showAttributeCols; setShowAttributeCols(v); if (v) setAvanza(false); }}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-xl border text-xs font-bold transition-all cursor-pointer select-none ${
                    showAttributeCols
                      ? 'bg-indigo-600 border-indigo-700 text-white shadow-sm font-black ring-2 ring-indigo-400/40'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50 hover:border-slate-400'
                  }`}
                  title="Visión de Atributos: incluye Unit, Componente, Macro, Grupo, etc. y oculta las semanas de ejecución para facilitar la edición"
                >
                  <SlidersHorizontal className={`w-3.5 h-3.5 ${showAttributeCols ? 'text-white' : 'text-indigo-600'}`} />
                  <span>Atributos</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded font-black ${
                    showAttributeCols ? 'bg-white/25 text-white' : 'bg-indigo-100 text-indigo-800'
                  }`}>
                    {showAttributeCols ? 'Semanas Ocultas' : 'Normal'}
                  </span>
                </button>
          </div>
          <div className="flex items-center gap-2">
                {/* Subcontractor Filter */}
                {subcontratistasList.length > 0 && (
                  <select
                    value={filterSubc}
                    onChange={e => setFilterSubc(e.target.value)}
                    className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-1 text-xs font-semibold text-slate-700 outline-none"
                  >
                    <option value="all">👷 Todos SubC</option>
                    {subcontratistasList.map(s => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                )}
                {/* Status de la actividad (columna «p6» de la pestaña cdo) */}
                {opcionesStatus.length > 0 && (
                  <div className="relative">
                    <button id="m3-status" type="button" onClick={() => setMenuStatus(v => !v)}
                      title="Status de la actividad: columna «p6» de la pestaña cdo del Master (en los rubros de una p6, el suyo o el de su p6). Se pueden elegir varios."
                      className={`border rounded-xl px-2 py-1 text-xs font-semibold outline-none flex items-center gap-1 cursor-pointer max-w-[220px] ${filterStatus.length > 0 ? 'bg-amber-50 border-amber-300 text-amber-800' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                      <span className="truncate">🏷️ {filterStatus.length ? filterStatus.join(' + ') : 'Todos status'}</span><ChevronDown className="w-3 h-3 shrink-0" />
                    </button>
                    {menuStatus && (
                      <>
                        <div className="fixed inset-0 z-[65]" onClick={() => setMenuStatus(false)} />
                        <div id="m3-status-menu" className="absolute right-0 top-full mt-1 z-[66] w-[220px] bg-white border border-slate-200 rounded-xl shadow-xl p-1.5 text-xs">
                          <label className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-slate-50 cursor-pointer font-semibold">
                            <input type="checkbox" checked={filterStatus.length === 0} onChange={() => setFilterStatus([])} /> Todos status
                          </label>
                          <div className="border-t border-slate-100 my-1" />
                          {opcionesStatus.map(([st, n]) => (
                            <label key={st} className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-slate-50 cursor-pointer">
                              <input type="checkbox" data-status-m3={st} checked={filterStatus.includes(st)}
                                onChange={() => setFilterStatus(l => {
                                  const x = l.includes(st) ? l.filter(y => y !== st) : [...l, st];
                                  return opcionesStatus.map(([k]) => k).filter(k => x.includes(k));
                                })} />
                              <span className="flex-1">{st}</span><span className="text-slate-400 tabular-nums">{n.toLocaleString('es-EC')}</span>
                            </label>
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                )}
                {/* Avance Filter */}
                <select
                  value={filterAvance}
                  onChange={e => setFilterAvance(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-xl px-2 py-1 text-xs font-semibold text-slate-700 outline-none"
                >
                  <option value="all">📊 Todas</option>
                  <option value="con_avance">✅ Con avance</option>
                  <option value="sin_avance">⏳ Sin avance</option>
                  <option value="saldo_pendiente">📉 Con saldo</option>
                </select>
          </div>
        </div>
        </div>

        {hoja === 'r' ? (
          <HojaR items={items} semanas={semanas} actividades={actividades} />
        ) : hoja === 'pg004' ? (
          <VistaPG004 hoja={hojaPG004 ?? null} semanaAvance={semanaPlanned} semanaAuto={semanaAutoPG} semanaElegida={semanaElegidaPG} onElegirSemana={elegirCortePG} />
        ) : (<>
        {/* 3. EXCEL FORMULA BAR (Authentic Excel Formula Input & Copy/Paste Controls) */}
        <div className="bg-[#f8fafc] border-b border-slate-300 px-3 py-1 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0 font-sans shadow-2xs">
          <div className="flex items-center gap-1.5 flex-1 min-w-0">
            {/* Name Box (Cuadro de nombres) */}
            <div className="flex items-center gap-1 bg-white border border-slate-300 rounded px-2 py-0.5 text-slate-800 font-mono font-bold text-[11px] min-w-[120px] max-w-[160px] justify-between shadow-inner shrink-0" title="Celda seleccionada">
              <span className="truncate text-emerald-800">
                {activeCell
                  ? `${selectedNode?.wbs || 'A1'}:${activeFieldLabel}`
                  : 'A1'}
              </span>
              <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
            </div>

            {/* Formula Bar Cancel & Enter Buttons */}
            <div className="flex items-center border border-slate-300 rounded bg-slate-100 divide-x divide-slate-300 shrink-0">
              <button
                type="button"
                onClick={handleCancelFormulaBar}
                disabled={!isFormulaBarDirty}
                className={`p-1 transition-colors ${
                  isFormulaBarDirty
                    ? 'text-rose-600 hover:bg-rose-50 cursor-pointer font-bold'
                    : 'text-slate-300 cursor-not-allowed'
                }`}
                title="Cancelar cambios (Esc)"
              >
                <X className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleCommitFormulaBar('down')}
                disabled={!isFormulaBarDirty && !isCellEditable}
                className={`p-1 transition-colors ${
                  isFormulaBarDirty
                    ? 'text-emerald-700 hover:bg-emerald-50 cursor-pointer font-bold'
                    : 'text-slate-400 hover:bg-slate-200 cursor-pointer'
                }`}
                title="Aceptar y guardar valor en la celda (Enter)"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* fx icon */}
            <span className="font-serif italic font-black text-slate-500 text-sm px-1 shrink-0 select-none">fx</span>

            {/* Formula Input Box */}
            <div className="flex-1 flex items-center bg-white border border-slate-300 rounded shadow-inner min-w-[200px] focus-within:border-emerald-600 focus-within:ring-1 focus-within:ring-emerald-600 transition-all">
              <input
                ref={formulaBarInputRef as any}
                type="text"
                value={formulaBarValue}
                onChange={(e) => {
                  if (isCellEditable) {
                    setFormulaBarValue(e.target.value);
                  }
                }}
                onFocus={() => setIsFormulaBarFocused(true)}
                onBlur={() => {
                  setIsFormulaBarFocused(false);
                  if (isFormulaBarDirty && isCellEditable) {
                    handleCommitFormulaBar();
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleCommitFormulaBar(e.shiftKey ? undefined : 'down');
                  } else if (e.key === 'Tab') {
                    e.preventDefault();
                    handleCommitFormulaBar('right');
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    handleCancelFormulaBar();
                  }
                }}
                disabled={!activeCell || !isCellEditable}
                placeholder={
                  !activeCell
                    ? 'Selecciona una celda de la cuadrícula'
                    : isCellEditable
                    ? 'Escribe un valor o fórmula aquí...'
                    : `[Solo Lectura] ${activeCellValue}`
                }
                className={`w-full px-2.5 py-1 text-xs font-mono font-medium outline-none bg-transparent ${
                  !isCellEditable ? 'text-slate-500 italic bg-slate-50/50' : 'text-slate-900'
                }`}
              />

              {isFormulaBarDirty && (
                <span className="text-[10px] font-bold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded mr-1 shrink-0">
                  Modificado
                </span>
              )}
            </div>

            {/* Excel Copy & Paste Buttons */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleCopyCell}
                disabled={!activeCell}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs border border-slate-300 shadow-2xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                title="Copiar celda (Ctrl+C)"
              >
                <Copy className="w-3.5 h-3.5 text-slate-600" />
                <span className="hidden sm:inline">Copiar</span>
              </button>

              <button
                type="button"
                onClick={() => handlePasteCell()}
                disabled={!activeCell || !isCellEditable}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-white hover:bg-emerald-50 text-emerald-800 font-semibold text-xs border border-emerald-300 shadow-2xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                title="Pegar en la celda activa (Ctrl+V)"
              >
                <ClipboardPaste className="w-3.5 h-3.5 text-emerald-600" />
                <span className="hidden sm:inline">Pegar</span>
              </button>
            </div>
          </div>

          {/* Quick Edit Attributes Modal Button */}
          {selectedNode?.esHoja && selectedNode.itemRef && (
            <button
              type="button"
              onClick={() => onOpenAttributesModal(selectedNode.itemRef!, selectedNode.activityId || selectedNode.itemRef!.id)}
              className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer shrink-0"
              title="Abrir modal para editar todos los atributos del Activity ID seleccionado"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Atributos ({selectedNode.activityId || 'Partida'})</span>
              <span className="md:hidden">Atributos</span>
            </button>
          )}
        </div>

        {/* 4. SPREADSHEET TABLE GRID (Excel High-Density Matrix) */}
        {notaAbierta && (
          <NotaCampoPopup key={notaAbierta.partida.clave} partida={notaAbierta.partida} x={notaAbierta.x} y={notaAbierta.y}
            notas={notasPorClave.get(notaAbierta.partida.clave) ?? []} usuario={usuario}
            onGuardar={guardarNota} onBorrar={quitarNota} onAtendida={atenderNota} onCerrar={() => setNotaAbierta(null)} />
        )}
        {buscador && hoja === 'cdo' && (
          <div id="m3-buscador" ref={cajaBuscador} style={posBuscador ? { left: posBuscador.x, top: posBuscador.y } : undefined}
            className={`fixed z-[60] ${posBuscador ? '' : 'right-6 top-[150px]'} bg-white border border-[#D5DEE2] shadow-lg rounded-xl pl-1 pr-2.5 py-2 flex flex-col gap-1.5 text-[11px] font-sans`}>
          <div className="flex items-center gap-1.5">
            <span id="m3-buscador-asa" onMouseDown={arrastrarBuscador} onDoubleClick={() => setPosBuscador(null)}
              title="Arrastra para mover el buscador · doble clic: volver a su sitio"
              className="self-stretch flex items-center px-0.5 rounded cursor-move text-slate-300 hover:text-slate-500 hover:bg-slate-100 select-none"><GripVertical className="w-3.5 h-3.5" /></span>
            <Search className="w-3.5 h-3.5 text-slate-400" />
            <select id="m3-buscador-columna" value={colBuscar} onChange={e => { setColBuscar(e.target.value); entradaBuscar.current?.focus(); }}
              title="Columna donde buscar" className="px-1.5 py-1 border border-slate-300 rounded-md bg-white text-[11px] max-w-[150px] cursor-pointer">
              <option value="todas">Todas las columnas</option>
              {COLUMNAS_FILTRO.map(c => <option key={c.key} value={c.key}>{c.titulo}</option>)}
            </select>
            {columnaPorKey.get(colBuscar)?.tipo !== 'numero' && (
              <select id="m3-buscador-op" value={opBuscar} onChange={e => { setOpBuscar(e.target.value as 'contains' | 'starts_with'); entradaBuscar.current?.focus(); }}
                title="Condición" className="px-1 py-1 border border-slate-300 rounded-md bg-white text-[11px] cursor-pointer">
                <option value="contains">contiene</option>
                <option value="starts_with">empieza por</option>
              </select>
            )}
            <div className="relative">
              <input ref={entradaBuscar} id="m3-buscador-texto" value={textoBuscar} autoComplete="off"
                onChange={e => { setTextoBuscar(e.target.value); setSugAbiertas(true); }}
                onFocus={() => setSugAbiertas(true)}
                onBlur={() => setTimeout(() => setSugAbiertas(false), 150)}
                placeholder={colBuscar === 'todas' ? 'Buscar partida, WBS, id.Orig, descripción…' : `Buscar en ${columnaPorKey.get(colBuscar)?.titulo ?? 'la columna'}…`}
                onKeyDown={e => {
                  e.stopPropagation();
                  const lista = sugAbiertas && sugerencias.length > 0;
                  if (e.key === 'ArrowDown' && lista) { e.preventDefault(); setSugSel(i => Math.min(sugerencias.length - 1, i + 1)); }
                  else if (e.key === 'ArrowUp' && lista && sugSel >= 0) { e.preventDefault(); setSugSel(i => i - 1); }
                  else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); const sg = lista && sugSel >= 0 ? sugerencias[sugSel] : null; filtrarBuscador(sg ? sg.valor : textoBuscar, sg ? (colBuscar === 'todas' ? sg.col : colBuscar) : colBuscar, !!sg); }
                  else if (e.key === 'Enter' && lista && sugSel >= 0) { e.preventDefault(); setTextoBuscar(sugerencias[sugSel].valor); setSugAbiertas(false); }
                  else if (e.key === 'Enter') { e.preventDefault(); setSugAbiertas(false); irAHallado(posBuscar + (e.shiftKey ? -1 : 1)); }
                  else if (e.key === 'Escape') { e.preventDefault(); if (lista) setSugAbiertas(false); else cerrarBuscador(); }
                }}
                className="w-64 px-2 py-1 border border-slate-300 rounded-md outline-none focus:border-indigo-500 text-[12px]" />
              {sugAbiertas && sugerencias.length > 0 && (
                <div id="m3-buscador-sugerencias" className="absolute left-0 top-full mt-1 w-[340px] max-h-[360px] overflow-y-auto bg-white border border-[#D5DEE2] rounded-lg shadow-xl py-1 z-[61]"
                  onMouseDown={e => e.preventDefault()}>
                  <div className="px-2.5 pb-1 text-[10px] text-slate-400 border-b border-slate-100">
                    Top {sugerencias.length} {colBuscar === 'todas' ? 'valores' : `en ${columnaPorKey.get(colBuscar)?.titulo}`}{textoBuscar ? ` que ${opBuscar === 'starts_with' ? 'empiezan por' : 'contienen'} «${textoBuscar}»` : ''} · nº de partidas · clic = buscar, embudo = filtrar
                  </div>
                  {sugerencias.map((sg, k) => (
                    <div key={`${sg.col}|${sg.valor}`} data-sugerencia={sg.valor}
                      className={`flex items-center gap-1.5 px-2.5 py-1 cursor-pointer ${k === sugSel ? 'bg-indigo-50' : 'hover:bg-slate-50'}`}
                      onMouseEnter={() => setSugSel(k)}
                      onClick={() => { setTextoBuscar(sg.valor); setSugAbiertas(false); entradaBuscar.current?.focus(); }}>
                      <span className="flex-1 truncate text-[11.5px] text-slate-800" title={sg.valor}>{sg.valor}</span>
                      {colBuscar === 'todas' && <span className="text-[9.5px] text-slate-400">{columnaPorKey.get(sg.col)?.titulo}</span>}
                      <span className="text-[10px] tabular-nums text-slate-500 min-w-[28px] text-right">{sg.n.toLocaleString('es-ES')}</span>
                      <button type="button" title={`Filtrar: ${columnaPorKey.get(colBuscar === 'todas' ? sg.col : colBuscar)?.titulo} es igual a «${sg.valor}»`}
                        onClick={e => { e.stopPropagation(); setTextoBuscar(sg.valor); filtrarBuscador(sg.valor, colBuscar === 'todas' ? sg.col : colBuscar, true); }}
                        className="p-0.5 rounded hover:bg-indigo-100 text-slate-500 hover:text-indigo-700 cursor-pointer"><Filter className="w-3 h-3" /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <span id="m3-buscador-cuenta" className={`min-w-[74px] text-center tabular-nums ${textoBuscar && !hallados.length ? 'text-rose-600 font-semibold' : 'text-slate-500'}`}>
              {!textoBuscar ? '' : hallados.length ? `${posBuscar + 1} de ${hallados.length}` : 'Sin resultados'}
            </span>
            <button type="button" title="Anterior (Shift+Enter)" disabled={!hallados.length} onClick={() => irAHallado(posBuscar - 1)}
              className="p-1 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer"><ChevronUp className="w-4 h-4" /></button>
            <button type="button" title="Siguiente (Enter)" disabled={!hallados.length} onClick={() => irAHallado(posBuscar + 1)}
              className="p-1 rounded hover:bg-slate-100 disabled:opacity-40 cursor-pointer"><ChevronDown className="w-4 h-4" /></button>
            <button id="m3-buscador-filtrar" type="button" disabled={!textoBuscar.trim()}
              title={columnaPorKey.get(colBuscar)?.tipo === 'numero' ? `Filtrar: ${columnaPorKey.get(colBuscar)?.titulo} es igual a «${textoBuscar}» · Ctrl+Enter` : `Filtrar: ${colBuscar === 'todas' ? 'WBS, id.Orig, Activity ID o descripción' : columnaPorKey.get(colBuscar)?.titulo} ${resumenBuscador()} · Ctrl+Enter`}
              onClick={() => filtrarBuscador(textoBuscar, colBuscar)}
              className="flex items-center gap-1 px-2 py-1 rounded-md border border-indigo-200 bg-indigo-50 text-indigo-700 font-semibold hover:bg-indigo-100 disabled:opacity-40 cursor-pointer">
              <Filter className="w-3.5 h-3.5" /> Filtrar
            </button>
            {filtroDelBuscador && (
              <button id="m3-buscador-quitar" type="button" title={colBuscar === 'todas' ? 'Quitar el filtro de todas las columnas' : `Quitar el filtro de ${columnaPorKey.get(colBuscar)?.titulo}`}
                onClick={() => (colBuscar === 'todas' ? setFiltroTodas(null) : ponerFiltro(colBuscar, null))}
                className="px-1.5 py-1 rounded-md border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 cursor-pointer text-[10.5px]">✕ filtro</button>
            )}
            <button type="button" title="Cerrar (Esc)" onClick={cerrarBuscador} className="p-1 rounded hover:bg-slate-100 cursor-pointer"><X className="w-4 h-4" /></button>
            {textoBuscar && !hallados.length && (filtrosActivos.length > 0 || searchTerm || filterSubc !== 'all' || filterAvance !== 'all' || filterStatus.length > 0 || filtroTodas) && (
              <span className="text-[10px] text-amber-700">hay filtros activos</span>
            )}
          </div>
          {columnaPorKey.get(colBuscar)?.tipo !== 'numero' && (segundo ? (
            <div id="m3-buscador-segundo" className="flex items-center gap-1.5 pl-[42px]">
              <select id="m3-buscador-logica" value={segundo.logic} onChange={e => setSegundo(x => x && { ...x, logic: e.target.value as 'and' | 'or' })}
                className="px-1 py-1 border border-slate-300 rounded-md bg-white text-[11px] font-bold cursor-pointer" title="Y: se cumplen las dos · O: basta una">
                <option value="and">Y</option><option value="or">O</option>
              </select>
              <select id="m3-buscador-op2" value={segundo.op} onChange={e => setSegundo(x => x && { ...x, op: e.target.value as 'contains' | 'starts_with' })}
                className="px-1 py-1 border border-slate-300 rounded-md bg-white text-[11px] cursor-pointer">
                <option value="contains">contiene</option>
                <option value="starts_with">empieza por</option>
              </select>
              <input id="m3-buscador-texto2" value={segundo.val} autoComplete="off" onChange={e => setSegundo(x => x && { ...x, val: e.target.value })}
                onKeyDown={e => {
                  e.stopPropagation();
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); filtrarBuscador(textoBuscar, colBuscar); }
                  else if (e.key === 'Enter') { e.preventDefault(); irAHallado(posBuscar + (e.shiftKey ? -1 : 1)); }
                  else if (e.key === 'Escape') { e.preventDefault(); cerrarBuscador(); }
                }}
                placeholder="segundo término…" className="w-52 px-2 py-1 border border-slate-300 rounded-md outline-none focus:border-indigo-500 text-[12px]" />
              <button type="button" onClick={() => setSegundo(null)} title="Quitar el segundo término" className="p-1 rounded hover:bg-slate-100 cursor-pointer text-slate-400"><X className="w-3.5 h-3.5" /></button>
            </div>
          ) : (
            <div className="pl-[42px]">
              <button id="m3-buscador-mas" type="button" onClick={() => setSegundo({ logic: 'and', op: 'contains', val: '' })}
                className="text-[10.5px] text-indigo-600 hover:underline cursor-pointer" title="Añadir otra condición (Y / O)">+ Y / O otra condición</button>
            </div>
          ))}
          </div>
        )}
        <div className="flex-1 overflow-auto relative bg-white" onScroll={handleScroll}>
          <style>{`#m3-tabla>thead>tr>th:not(.sticky){position:relative}${cssAnchos}`}</style>
          <table id="m3-tabla" ref={tablaRef} className="w-full border-collapse text-left text-xs font-mono">
            {/* Table Header Row */}
            <thead className="sticky top-0 z-30 bg-[#e2e8f0] text-slate-700 font-bold text-[11px] border-b-2 border-slate-300 select-none shadow-2xs font-sans">
              <tr>
                {/* Excel Row Index Header */}
                <th className="py-1.5 px-2 text-center w-10 sticky left-0 z-40 bg-[#cbd5e1] border-r border-b border-slate-300 font-mono text-[10px] text-slate-600">
                  #
                </th>

                {/* Col B: WBS */}
                <th className="py-1.5 px-2.5 sticky left-10 z-40 bg-[#e2e8f0] border-r border-b border-slate-300 min-w-[130px]">
                  {cabeceraFiltro('wbs', 'WBS / Jerarquía')}
                </th>

                {/* Col C: id.Orig */}
                <th className="py-1.5 px-2 sticky left-[170px] z-40 bg-[#e2e8f0] border-r border-b border-slate-300 min-w-[85px]">
                  {cabeceraFiltro('idOrig', 'id.Orig')}
                </th>

                {/* Col D: Activity ID */}
                <th className="py-1.5 px-2 sticky left-[255px] z-40 bg-[#e2e8f0] border-r border-b border-slate-300 min-w-[90px]">
                  {cabeceraFiltro('activityId', 'Activity ID')}
                </th>

                {/* Col E: Descripción */}
                <th className="py-1.5 px-3 sticky left-[345px] z-40 bg-[#e2e8f0] border-r border-b border-slate-300 min-w-[240px] max-w-[340px]">
                  {cabeceraFiltro('descripcion', 'Descripción Partida')}
                </th>

                {/* Optional Attribute Columns (Macro, Grupo, Tipo, Partidas, CAP, SCAP, Unit, Componente, Ubicación, Proceso, Resp, Editar) */}
                {showAttributeCols && (
                  <>
                    <th className="py-1.5 px-2 border-r border-b border-slate-300 min-w-[95px] bg-blue-50 text-blue-900">
                      {cabeceraFiltro('macro', 'Macro', 'centro')}
                    </th>
                    <th className="py-1.5 px-2 border-r border-b border-slate-300 min-w-[95px] bg-indigo-50 text-indigo-900">
                      {cabeceraFiltro('grupo', 'Grupo', 'centro')}
                    </th>
                    <th className="py-1.5 px-2 border-r border-b border-slate-300 min-w-[90px] bg-purple-50 text-purple-900">
                      {cabeceraFiltro('tipo', 'Tipo', 'centro')}
                    </th>
                    <th className="py-1.5 px-2 border-r border-b border-slate-300 min-w-[95px] bg-slate-50 text-slate-900">
                      {cabeceraFiltro('partidas', 'Partidas', 'centro')}
                    </th>
                    <th className="py-1.5 px-2 border-r border-b border-slate-300 min-w-[70px] bg-amber-50 text-amber-900 text-center">
                      {cabeceraFiltro('cap', 'CAP', 'centro')}
                    </th>
                    <th className="py-1.5 px-2 border-r border-b border-slate-300 min-w-[80px] bg-emerald-50 text-emerald-900 text-center">
                      {cabeceraFiltro('scap', 'SCAP', 'centro')}
                    </th>
                    <th className="py-1.5 px-2 border-r border-b border-slate-300 min-w-[85px] bg-teal-50 text-teal-900 text-center font-black">
                      {cabeceraFiltro('unit', 'Unit', 'centro')}
                    </th>
                    <th className="py-1.5 px-2 border-r border-b border-slate-300 min-w-[110px] bg-cyan-50 text-cyan-900 font-black">
                      {cabeceraFiltro('componente', 'Componente', 'centro')}
                    </th>
                    <th className="py-1.5 px-2 border-r border-b border-slate-300 min-w-[85px] bg-slate-100 text-slate-800">
                      {cabeceraFiltro('ubicacion', 'Ubicación', 'centro')}
                    </th>
                    <th className="py-1.5 px-2 border-r border-b border-slate-300 min-w-[85px] bg-slate-100 text-slate-800">
                      {cabeceraFiltro('proceso', 'Proceso', 'centro')}
                    </th>
                    <th className="py-1.5 px-2 border-r border-b border-slate-300 min-w-[85px] bg-slate-100 text-slate-800">
                      {cabeceraFiltro('resp', 'Resp', 'centro')}
                    </th>
                    <th className="py-1.5 px-2 border-r border-b border-slate-300 min-w-[80px] bg-indigo-100/90 text-indigo-950 text-center">
                      Editar
                    </th>
                  </>
                )}

                {/* Standard Data Columns */}
                {!avanza && (
                <th className="py-1.5 px-2 border-r border-b border-slate-300 text-center min-w-[64px]">
                  {cabeceraFiltro('unidad', 'UND', 'centro')}
                </th>
                )}
                <th className="py-1.5 px-2.5 border-r border-b border-slate-300 text-right min-w-[120px] whitespace-nowrap">
                  {cabeceraFiltro('cantPres', 'Cant. Presup.', 'der')}
                </th>
                {!avanza && (<>
                <th className="py-1.5 px-2 border-r border-b border-slate-300 text-right min-w-[75px]">
                  {cabeceraFiltro('precio', 'Precio', 'der')}
                </th>
                <th className="py-1.5 px-1.5 border-r border-b border-slate-300 text-center min-w-[60px]">
                  {cabeceraFiltro('step', 'Step', 'centro')}
                </th>
                <th className="py-1.5 px-2.5 border-r border-b border-slate-300 text-right min-w-[90px]">
                  {cabeceraFiltro('venta', 'Venta', 'der')}
                </th>
                </>)}
                <th className="py-1.5 px-2 border-r border-b border-slate-300 min-w-[95px]">
                  {cabeceraFiltro('subcontratista', 'Subcontratista', 'izq')}
                </th>
                <th className="py-1.5 px-1.5 border-r border-b border-slate-300 text-center min-w-[64px]">
                  {cabeceraFiltro('pctAvance', '% Av.', 'centro')}
                </th>
                <th className="py-1.5 px-2.5 border-r border-b border-slate-300 text-right min-w-[95px] bg-[#EEF0FB] text-[#312E81]"
                  title={hojaPG004 ? `Planned = venta planificada de la hoja pg-004 acumulada hasta ${semanaElegidaPG != null ? 'la semana elegida en la hoja pg-004' : 'la última semana con avance del cdo (automático; se puede elegir otra en la hoja pg-004)'} (${textoFechaPlanned}${semanaPlanned == null ? ', sin avance: la semana de corte de G' : ''}), por Activity ID; los rubros de una p6 se reparten el de su p6 según su Venta` : 'Planned: el Master cargado no trae la hoja pg-004 (cargar y publicar el Master)'}>
                  {cabeceraFiltro('planned', 'Planned', 'der')}
                  {hojaPG004 && textoFechaPlanned && <div id="m3-planned-corte" className="text-[9px] font-normal leading-none text-[#5B63B7] text-right mt-0.5">al {textoFechaPlanned}</div>}
                </th>
                <th className="py-1.5 px-2.5 border-r border-b border-slate-300 text-right min-w-[85px] bg-indigo-50/70 text-indigo-900">
                  {cabeceraFiltro('cantAcum', 'Cant. Acum.', 'der')}
                </th>
                <th className="py-1.5 px-2.5 border-r border-b border-slate-300 text-right min-w-[95px] bg-indigo-50/70 text-indigo-900">
                  {cabeceraFiltro('avanceEcon', 'Avance', 'der')}
                </th>
                <th className="py-1.5 px-2.5 border-r border-b border-slate-300 text-right min-w-[85px] text-slate-600">
                  {cabeceraFiltro('saldoEcon', 'Saldo', 'der')}
                </th>

                {/* DYNAMIC WEEKLY COLUMNS (Hidden when in attribute view) */}
                {!showAttributeCols && weeksShown.map(sem => (
                  <React.Fragment key={sem.id}>
                  <th
                    className={`py-1.5 px-2 border-b border-slate-300 text-center group bg-[#f1f5f9] hover:bg-emerald-50 transition-colors min-w-[95px] ${
                      viewMode === 'dual' ? 'border-r border-r-slate-200' : 'border-r'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-black text-slate-800 truncate" title={sem.label}>
                        {sem.label}
                      </span>
                      <span className="flex items-center gap-0.5 shrink-0">
                      <BotonFiltroColumna columna={columnaPorKey.get(`${viewMode === 'econ' ? 'wv' : 'wq'}_${sem.id}`)!}
                        filtro={filtrosCol[`${viewMode === 'econ' ? 'wv' : 'wq'}_${sem.id}`]} abierto={filtroAbierto === `${viewMode === 'econ' ? 'wv' : 'wq'}_${sem.id}`}
                        onAbrir={a => setFiltroAbierto(a ? `${viewMode === 'econ' ? 'wv' : 'wq'}_${sem.id}` : null)}
                        onAplicar={f => ponerFiltro(`${viewMode === 'econ' ? 'wv' : 'wq'}_${sem.id}`, f)} />
                      {weeksShown.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onRemoveWeek(sem.id, sem.label)}
                          className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-rose-600 p-0.5 rounded transition-opacity cursor-pointer"
                          title="Eliminar semana"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                      </span>
                    </div>
                    <div className="text-[9px] text-slate-400 font-normal lowercase tracking-normal flex justify-around mt-0.5">
                      {viewMode === 'qty' && <span>Cant. Obra</span>}
                      {viewMode === 'econ' && <span>Avance</span>}
                      {viewMode === 'dual' && <span>Cant.</span>}
                    </div>
                  </th>
                  {viewMode === 'dual' && (
                    <th className="py-1.5 px-2 border-r border-b border-slate-300 text-center bg-[#eef2ff] min-w-[95px]">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-black text-indigo-900 truncate" title={sem.label}>{sem.label}</span>
                        <BotonFiltroColumna columna={columnaPorKey.get(`wv_${sem.id}`)!} filtro={filtrosCol[`wv_${sem.id}`]} abierto={filtroAbierto === `wv_${sem.id}`}
                          onAbrir={a => setFiltroAbierto(a ? `wv_${sem.id}` : null)} onAplicar={f => ponerFiltro(`wv_${sem.id}`, f)} />
                      </div>
                      <div className="text-[9px] text-indigo-400 font-normal lowercase tracking-normal mt-0.5">Venta</div>
                    </th>
                  )}
                  </React.Fragment>
                ))}
              </tr>
            </thead>

            {/* Table Body Grid */}
            <tbody className="divide-y divide-slate-200">
              {filteredNodes.length === 0 ? (
                <tr>
                  <td colSpan={5 + (avanza ? 7 : 11) + (showAttributeCols ? 12 : weeksShown.length * (viewMode === 'dual' ? 2 : 1))} className="py-16 text-center text-slate-400 font-sans">
                    <FileSpreadsheet className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <p className="font-bold text-slate-600 text-sm">No hay partidas que coincidan con los filtros.</p>
                  </td>
                </tr>
              ) : (
                <>
                  {/* Fila adicional de Totales Generales (Primera fila solicitada) */}
                  <tr
                    id="row-xls-table-totals"
                    className="bg-indigo-50/95 hover:bg-indigo-100/80 border-b-2 border-indigo-400 text-slate-900 font-bold transition-colors select-text shadow-2xs"
                  >
                    {/* Excel Row Index Header */}
                    <td className="py-1 px-1 text-center sticky left-0 z-20 bg-indigo-100/95 border-r border-indigo-300 font-mono text-[10px] text-indigo-700 font-black select-none">
                      Σ
                    </td>

                    {/* Col B: WBS / Jerarquía */}
                    <td className="py-1 px-2 sticky left-10 z-20 bg-indigo-100/95 border-r border-indigo-300">
                      <div className="flex items-center gap-1.5 font-sans">
                        <Calculator className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                        <span className="font-mono text-[9.5px] px-1.5 py-0.5 rounded bg-indigo-700 text-white font-black uppercase">
                          TOTAL
                        </span>
                      </div>
                    </td>

                    {/* Col C: id.Orig */}
                    <td className="py-1 px-2 sticky left-[170px] z-20 bg-indigo-100/95 border-r border-indigo-300 font-mono text-[10.5px] text-center text-indigo-400">
                      —
                    </td>

                    {/* Col D: Activity ID */}
                    <td className="py-1 px-2 sticky left-[255px] z-20 bg-indigo-100/95 border-r border-indigo-300 font-mono text-[10.5px]">
                      <span className="px-1.5 py-0.5 rounded bg-white/90 border border-indigo-200 text-indigo-800 text-[10px] font-bold">
                        {summaryTotals.count} {summaryTotals.count === 1 ? 'partida' : 'partidas'}
                      </span>
                    </td>

                    {/* Col E: Descripción */}
                    <td className="py-1 px-2.5 sticky left-[345px] z-20 bg-indigo-100/95 border-r border-indigo-300 font-sans max-w-[340px]">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[8.5px] px-1 py-0.2 rounded border uppercase font-black bg-indigo-600 text-white border-indigo-700 shrink-0">
                          CONSOLIDADO
                        </span>
                        <span className="truncate text-xs font-black text-indigo-950" title="Total General Consolidado de Partidas">
                          Total Económico y Semanal
                        </span>
                      </div>
                    </td>

                    {/* Attribute Columns if showAttributeCols (12 cols) */}
                    {showAttributeCols && (
                      <>
                        <td className="py-1 px-2 border-r border-indigo-200 text-center text-slate-400 font-sans text-[11px] bg-indigo-50/95">—</td>
                        <td className="py-1 px-2 border-r border-indigo-200 text-center text-slate-400 font-sans text-[11px] bg-indigo-50/95">—</td>
                        <td className="py-1 px-2 border-r border-indigo-200 text-center text-slate-400 font-sans text-[11px] bg-indigo-50/95">—</td>
                        <td className="py-1 px-2 border-r border-indigo-200 text-center text-slate-400 font-sans text-[11px] bg-indigo-50/95">—</td>
                        <td className="py-1 px-2 border-r border-indigo-200 text-center text-slate-400 font-sans text-[11px] bg-indigo-50/95">—</td>
                        <td className="py-1 px-2 border-r border-indigo-200 text-center text-slate-400 font-sans text-[11px] bg-indigo-50/95">—</td>
                        <td className="py-1 px-2 border-r border-indigo-200 text-center text-slate-400 font-sans text-[11px] bg-indigo-50/95">—</td>
                        <td className="py-1 px-2 border-r border-indigo-200 text-center text-slate-400 font-sans text-[11px] bg-indigo-50/95">—</td>
                        <td className="py-1 px-2 border-r border-indigo-200 text-center text-slate-400 font-sans text-[11px] bg-indigo-50/95">—</td>
                        <td className="py-1 px-2 border-r border-indigo-200 text-center text-slate-400 font-sans text-[11px] bg-indigo-50/95">—</td>
                        <td className="py-1 px-2 border-r border-indigo-200 text-center text-slate-400 font-sans text-[11px] bg-indigo-50/95">—</td>
                        <td className="py-1 px-2 border-r border-indigo-200 text-center text-slate-400 font-sans text-[11px] bg-indigo-50/95">—</td>
                      </>
                    )}

                    {!avanza && (<>
                    {/* Col E: UND */}
                    <td className="py-1 px-2 text-center border-r border-indigo-200 text-slate-400 text-[10px] font-sans bg-indigo-50/95">—</td>
                    </>)}

                    {/* Col F: Cant. Presupuesto */}
                    <td className="py-1 px-2 text-right border-r border-indigo-200 font-black text-slate-800 bg-indigo-50/95" title="Suma de Cant. Presup. de las partidas (puede mezclar unidades)">
                      {summaryTotals.totalCantPres ? summaryTotals.totalCantPres.toLocaleString('es-ES', { maximumFractionDigits: 3 }) : '—'}
                    </td>

                    {!avanza && (<>
                    {/* Col G: Precio */}
                    <td className="py-1 px-2 text-right border-r border-indigo-200 text-slate-400 bg-indigo-50/95">—</td>

                    {/* Col H: Step */}
                    <td className="py-1 px-1.5 text-center border-r border-indigo-200 text-slate-400 bg-indigo-50/95">—</td>

                    {/* Col I: Venta ($) - TOTALIZADO */}
                    <td
                      className="py-1 px-2 text-right border-r border-indigo-200 font-black text-slate-950 bg-emerald-100/90 border-b-2 border-b-emerald-600 text-[11.5px] shadow-2xs"
                      title={`Total Venta Contratada: ${summaryTotals.totalVentaPresupuesto.toLocaleString('es-ES', { maximumFractionDigits: 2 })}`}
                    >
                      {summaryTotals.totalVentaPresupuesto.toLocaleString('es-ES', { maximumFractionDigits: 0 })}
                    </td>
                    </>)}

                    {/* Col J: Subcontratista */}
                    <td className="py-1 px-2 border-r border-indigo-200 text-center text-slate-400 text-[10px] font-sans bg-indigo-50/95">—</td>

                    {/* Col N: % Avance */}
                    <td className="py-1 px-1.5 text-center border-r border-indigo-200 font-sans bg-indigo-50/95">
                      <span
                        className="inline-block px-1.5 py-0.2 rounded text-[9.5px] font-black bg-indigo-600 text-white"
                        title={`Porcentaje de Avance Económico Total: ${summaryTotals.pctAvanceEconomico.toFixed(2)}%`}
                      >
                        {summaryTotals.pctAvanceEconomico.toFixed(1)}%
                      </span>
                    </td>

                    {/* Planned (pg-004) - TOTALIZADO */}
                    <td
                      className="py-1 px-2 text-right border-r border-indigo-200 font-black text-[#1E1B4B] bg-[#E3E5F6] border-b-2 border-b-[#312E81] text-[11.5px] shadow-2xs"
                      title={`Total Planned (pg-004, plan a la fecha): ${summaryTotals.totalPlanned.toLocaleString('es-ES', { maximumFractionDigits: 2 })}`}
                    >
                      {hojaPG004 ? summaryTotals.totalPlanned.toLocaleString('es-ES', { maximumFractionDigits: 0 }) : '—'}
                    </td>

                    {/* Col K: Cant. Acum. */}
                    <td
                      className="py-1 px-2 text-right border-r border-indigo-200 font-black text-slate-800 bg-indigo-50/95"
                      title="Suma de Cant. Acum. de las partidas (puede mezclar unidades)"
                    >
                      {summaryTotals.totalCantAcum ? summaryTotals.totalCantAcum.toLocaleString('es-ES', { maximumFractionDigits: 3 }) : '—'}
                    </td>

                    {/* Col L: Avance Econ. ($) - TOTALIZADO */}
                    <td
                      className="py-1 px-2 text-right border-r border-indigo-200 font-black text-indigo-950 bg-indigo-200/90 border-b-2 border-b-indigo-700 text-[11.5px] shadow-2xs"
                      title={`Total Avance Económico Acumulado: ${summaryTotals.totalAvanceEconomico.toLocaleString('es-ES', { maximumFractionDigits: 2 })}`}
                    >
                      {summaryTotals.totalAvanceEconomico.toLocaleString('es-ES', { maximumFractionDigits: 0 })}
                    </td>

                    {/* Col M: Saldo ($) */}
                    <td
                      className="py-1 px-2 text-right border-r border-indigo-200 font-black text-slate-800 bg-indigo-50/95"
                      title={`Total Saldo Económico Pendiente: ${summaryTotals.totalSaldoEconomico.toLocaleString('es-ES', { maximumFractionDigits: 2 })}`}
                    >
                      {summaryTotals.totalSaldoEconomico.toLocaleString('es-ES', { maximumFractionDigits: 0 })}
                    </td>

                    {/* Dynamic Weekly Columns: VALORES ECONÓMICOS SEMANALES TOTALIZADOS */}
                    {!showAttributeCols && weeksShown.map(sem => {
                      const wEcon = summaryTotals.weeklyEconomicTotals[sem.id] || 0;
                      const wQty = summaryTotals.weeklyQtyTotals[sem.id] || 0;

                      return (
                        <React.Fragment key={`xls-total-week-${sem.id}`}>
                        <td
                          className={`py-1 px-2 text-right border-r border-indigo-200 transition-colors ${
                            viewMode === 'qty'
                              ? 'bg-emerald-100/60'
                              : viewMode === 'econ'
                              ? 'bg-indigo-100/70'
                              : 'bg-indigo-50/80'
                          }`}
                          title={`Total Semana ${sem.label}:\n• Avance Económico: ${wEcon.toLocaleString('es-ES', { maximumFractionDigits: 2 })}\n• Cantidad Física (Q): ${wQty.toLocaleString('es-ES', { maximumFractionDigits: 2 })}`}
                        >
                          {viewMode === 'econ' && (
                            <span className="text-[11px] font-black text-indigo-950">
                              {wEcon > 0 ? `${wEcon.toLocaleString('es-ES', { maximumFractionDigits: 0 })}` : '0'}
                            </span>
                          )}
                          {viewMode === 'qty' && (
                            <div className="flex flex-col items-end leading-tight">
                              <span className="text-[11px] font-black text-indigo-950">
                                {wEcon > 0 ? `${wEcon.toLocaleString('es-ES', { maximumFractionDigits: 0 })}` : '0'}
                              </span>
                              {wQty > 0 && (
                                <span className="text-[8.5px] font-bold text-emerald-800 font-sans">
                                  ({wQty.toLocaleString('es-ES', { maximumFractionDigits: 1 })} Q)
                                </span>
                              )}
                            </div>
                          )}
                          {viewMode === 'dual' && (
                            <span className="text-emerald-800 font-black text-[11px]">
                              {wQty > 0 ? wQty.toLocaleString('es-ES', { maximumFractionDigits: 1 }) : '0'}
                            </span>
                          )}
                        </td>
                        {viewMode === 'dual' && (
                          <td className="py-1 px-2 text-right border-r border-indigo-200 bg-indigo-100/70"
                            title={`Venta semana ${sem.label}: ${wEcon.toLocaleString('es-ES', { maximumFractionDigits: 2 })}`}>
                            <span className="text-[11px] font-black text-indigo-950">
                              {wEcon > 0 ? wEcon.toLocaleString('es-ES', { maximumFractionDigits: 0 }) : '0'}
                            </span>
                          </td>
                        )}
                        </React.Fragment>
                      );
                    })}
                  </tr>

                  {/* XLS Rows */}
                  {paginatedNodes.map((node, localIdx) => {
                  const rowIdx = localIdx;
                  const isLeaf = node.esHoja;
                  const item = node.itemRef;
                  const isExpanded = expandedKeys.has(node.key);
                  const styles = getHierarchyRowStyles(node.nivel, isLeaf);
                  const cantPres = node.cantidadPresupuesto;
                  const precio = node.precio;
                  const step = node.step;
                  const venta = node.venta;
                  const cantAcum = node.cantAcum;
                  const avanceEcon = node.avanceEcon;
                  const saldoEcon = node.saldoEcon;
                  const pctAvance = node.pctAvance;

                  // P6 highlighting condition: Activity ID contains 'p6' (case-insensitive)
                  const actIdStr = String(node.activityId || item?.activityId || '').trim();
                  const isP6 = actIdStr.toLowerCase().includes('p6');

                  const isRowActive = activeCell?.nodeKey === node.key;
                  const rowPaddingCls = density === 'compact' ? 'py-1' : 'py-2';

                  const renderEditableAttrCell = (
                    field: string,
                    val: string,
                    titlePrefix: string,
                    maxWidthCls = 'max-w-[100px]'
                  ) => {
                    const isEditing = isLeaf && item && editingCell?.itemId === item.id && editingCell?.field === field;
                    const isActive = activeCell?.nodeKey === node.key && activeCell?.field === field;
                    const isCopied = copiedCell?.nodeKey === node.key && copiedCell?.field === field;

                    return (
                      <td
                        key={field}
                        className={`${rowPaddingCls} px-2 border-r text-[10.5px] truncate ${maxWidthCls} cursor-pointer transition-colors relative ${
                          isEditing
                            ? 'bg-white ring-2 ring-[#107c41] ring-inset z-30 p-0'
                            : isCopied
                            ? 'bg-emerald-50 ring-2 ring-emerald-500 outline-2 outline-dashed outline-emerald-600 font-bold text-slate-950 z-25 animate-pulse'
                            : isActive
                            ? 'bg-emerald-100/90 ring-2 ring-[#107c41] ring-inset font-bold text-slate-950 z-20 shadow-xs'
                            : isP6
                            ? 'bg-[#ffedd5] border-orange-200 text-orange-950 hover:bg-[#fed7aa]/80'
                            : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                        onClick={(e) => {
                          e.stopPropagation();
                          selectCell(node.key, field);
                        }}
                        onDoubleClick={isLeaf && item ? (e) => {
                          e.stopPropagation();
                          startCellEdit(node.key, item.id, field, val || '');
                        } : undefined}
                        title={val ? `${titlePrefix}: ${val} (Clic para seleccionar, Ctrl+C / Ctrl+V, doble clic para editar)` : `Clic para seleccionar ${titlePrefix}`}
                      >
                        {isEditing ? (
                          <input
                            ref={editInputRef}
                            type="text"
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onBlur={() => {
                              if (isSwitchingCellRef.current) return;
                              commitEditAndNavigate();
                            }}
                            onKeyDown={handleKeyDownInCell}
                            className="w-full h-full text-[10.5px] px-1.5 py-0.5 outline-none font-bold text-slate-900 bg-white"
                          />
                        ) : (
                          <>
                            {val || (isLeaf ? <span className="text-slate-300 italic">—</span> : '—')}
                            {isActive && (
                              <span className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-[#107c41] pointer-events-none z-30" />
                            )}
                          </>
                        )}
                      </td>
                    );
                  };

                  return (
                    <tr
                      key={node.key}
                      data-node-key={node.key}
                      onClick={() => setActiveCell({ nodeKey: node.key, field: 'view' })}
                      className={`border-b ${isP6 ? 'border-orange-200 bg-[#ffedd5] hover:bg-[#fed7aa]/80 text-orange-950' : `border-slate-200 ${styles.rowBg} ${styles.hoverBg}`} transition-colors ${
                        halladoKey === node.key ? 'outline outline-2 outline-amber-500 -outline-offset-2 bg-amber-100/80' : isRowActive ? 'ring-1 ring-emerald-500 ring-inset bg-emerald-50/40' : ''
                      } ${!isLeaf ? 'cursor-pointer select-none font-bold' : ''}`}
                    >
                      {/* Excel Row Index Header */}
                      <td
                        onClick={(e) => { e.stopPropagation(); setActiveCell({ nodeKey: node.key, field: 'row' }); }}
                        className={`${rowPaddingCls} px-1 text-center sticky left-0 z-20 ${
                          activeCell?.nodeKey === node.key && activeCell?.field === 'row'
                            ? 'bg-emerald-100 text-[#107c41] ring-2 ring-[#107c41] ring-inset font-bold'
                            : isP6 ? 'bg-[#ffedd5] text-orange-950 border-orange-200 font-bold' : 'bg-[#f8fafc] text-slate-400 border-slate-300'
                        } border-r font-mono text-[10px] select-none cursor-pointer`}
                      >
                        {rowIdx + 1}
                      </td>

                      {/* Col B: WBS / Jerarquía */}
                      <td
                        onClick={(e) => { e.stopPropagation(); setActiveCell({ nodeKey: node.key, field: 'wbs' }); }}
                        className={`${rowPaddingCls} px-2 sticky left-10 z-20 ${
                          activeCell?.nodeKey === node.key && activeCell?.field === 'wbs'
                            ? 'bg-emerald-50 ring-2 ring-[#107c41] ring-inset'
                            : isP6 ? 'bg-[#ffedd5] border-orange-200' : 'bg-inherit border-slate-300'
                        } border-r cursor-pointer`}
                      >
                        <div
                          className="flex items-center gap-0.5"
                          style={{ paddingLeft: `${Math.min(node.depth, 8) * 3}px` }}
                        >
                          {!isLeaf ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleNodeExpand(node.key);
                              }}
                              className="w-3.5 h-3.5 flex items-center justify-center rounded hover:bg-black/10 text-slate-700 transition-colors shrink-0"
                            >
                              {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                            </button>
                          ) : (
                            <span className="w-3.5 h-3.5 flex items-center justify-center shrink-0">
                              <span className={`w-1 h-1 rounded-full ${isP6 ? 'bg-orange-600' : 'bg-slate-400'}`} />
                            </span>
                          )}
                          <span
                            className={`font-mono text-[9.5px] px-1 py-0.2 rounded border truncate font-extrabold ${isP6 ? 'bg-orange-200/90 text-orange-950 border-orange-300' : styles.wbsCls}`}
                            title={node.wbs}
                          >
                            {node.wbs || '—'}
                          </span>
                        </div>
                      </td>

                      {/* Col C: id.Orig */}
                      <td
                        onClick={(e) => { e.stopPropagation(); setActiveCell({ nodeKey: node.key, field: 'idOrig' }); }}
                        className={`${rowPaddingCls} px-2 sticky left-[170px] z-20 ${
                          activeCell?.nodeKey === node.key && activeCell?.field === 'idOrig'
                            ? 'bg-emerald-50 ring-2 ring-[#107c41] ring-inset'
                            : isP6 ? 'bg-[#ffedd5] border-orange-200 text-orange-950' : 'bg-inherit border-slate-300'
                        } border-r font-mono text-[10.5px] cursor-pointer`}
                      >
                        {isLeaf || item ? (
                          <span
                            className="font-semibold text-slate-700 truncate block select-text"
                            title={node.idOrig || item?.idOrig || ''}
                          >
                            {node.idOrig || item?.idOrig || '—'}
                          </span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* Col D: Activity ID */}
                      <td
                        onClick={(e) => { e.stopPropagation(); setActiveCell({ nodeKey: node.key, field: 'activityId' }); }}
                        className={`${rowPaddingCls} px-2 sticky left-[255px] z-20 ${
                          activeCell?.nodeKey === node.key && activeCell?.field === 'activityId'
                            ? 'bg-emerald-50 ring-2 ring-[#107c41] ring-inset'
                            : isP6 ? 'bg-[#ffedd5] border-orange-200' : 'bg-inherit border-slate-300'
                        } border-r font-mono text-[10.5px] cursor-pointer`}
                      >
                        {item ? (
                          <div className="flex items-center justify-between gap-1 group">
                            <span
                              className={`font-bold ${isP6 ? 'text-orange-950 font-black' : 'text-indigo-700'} hover:underline cursor-pointer truncate select-text`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenAttributesModal(item, node.activityId || item.id);
                              }}
                              title="Clic para editar atributos de este Activity ID (Macros, Grupos, Tipo, CAP, SCAP...)"
                            >
                              {node.activityId || item.activityId || '—'}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenAttributesModal(item, node.activityId || item.id);
                              }}
                              className="opacity-0 group-hover:opacity-100 text-slate-400 hover:text-indigo-600 p-0.5 rounded cursor-pointer transition-opacity"
                              title="Editar atributos de este Activity ID"
                            >
                              <SlidersHorizontal className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      {/* Col E: Descripción */}
                      <td
                        onClick={(e) => { e.stopPropagation(); setActiveCell({ nodeKey: node.key, field: 'descripcion' }); if (isLeaf || item) abrirNota(node, e); }}
                        className={`${rowPaddingCls} px-2.5 sticky left-[345px] z-20 ${
                          activeCell?.nodeKey === node.key && activeCell?.field === 'descripcion'
                            ? 'bg-emerald-50 ring-2 ring-[#107c41] ring-inset'
                            : isP6 ? 'bg-[#ffedd5] border-orange-200 text-orange-950' : 'bg-inherit border-slate-300'
                        } border-r font-sans max-w-[340px] cursor-pointer`}
                      >
                        <div className="flex items-center gap-1.5">
                          {!isLeaf && (
                            <span className={`text-[8.5px] px-1 py-0.2 rounded border uppercase font-black shrink-0 ${item ? 'bg-orange-200/90 text-orange-950 border-orange-300' : styles.levelBadgeBg}`}>
                              {item ? 'Actividad P6' : styles.levelName}
                            </span>
                          )}
                          <span className={`truncate text-xs ${isP6 ? 'font-semibold text-orange-950' : styles.textCls}`} title={node.descripcion}>
                            {node.descripcion}
                          </span>
                          {(isLeaf || item) && (() => {
                            const ns = notasPorClave.get(claveNota(node));
                            if (!ns?.length) return null;
                            const pend = ns.filter(x => !x.atendida).length;
                            return (
                              <span data-nota-campo={pend ? 'pendiente' : 'atendida'} title={`${ns.length} nota(s) de campo${pend ? `, ${pend} pendiente(s)` : ', todas atendidas'} · última: ${ns[0].estado}${ns[0].cantidad != null ? ` ${ns[0].cantidad} ${ns[0].unidad}` : ''} (${ns[0].autor})`}
                                className={`ml-auto shrink-0 inline-flex items-center gap-0.5 px-1 rounded text-[9px] font-bold ${pend ? 'bg-amber-200 text-amber-900' : 'bg-slate-100 text-slate-400'}`}>
                                <StickyNote className="w-2.5 h-2.5" />{pend || ns.length}
                              </span>
                            );
                          })()}
                          {!isLeaf && (
                            <span className="ml-auto text-[9px] px-1 rounded bg-white/80 border border-slate-200 text-slate-500 font-bold shrink-0">
                              {node.totalLeavesCount}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Optional Attribute Columns */}
                      {showAttributeCols && (
                        <>
                          {renderEditableAttrCell('macro', node.macro || '', 'Macro')}
                          {renderEditableAttrCell('grupo', node.grupo || '', 'Grupo')}
                          {renderEditableAttrCell('tipo', node.tipo || '', 'Tipo')}
                          {renderEditableAttrCell('partidas', node.partidas || '', 'Partidas', 'max-w-[120px]')}
                          {renderEditableAttrCell('cap', node.cap || '', 'CAP')}
                          {renderEditableAttrCell('scap', node.scap || '', 'SCAP')}
                          {renderEditableAttrCell('unit', node.unit || '', 'Unit')}
                          {renderEditableAttrCell('componente', node.componente || '', 'Componente')}
                          {renderEditableAttrCell('ubicacion', node.ubicacion || '', 'Ubicación')}
                          {renderEditableAttrCell('proceso', node.proceso || '', 'Proceso')}
                          {renderEditableAttrCell('resp', node.resp || '', 'Responsable')}

                          {/* Col Acción Editar */}
                          <td className={`${rowPaddingCls} px-1.5 border-r ${isP6 ? 'bg-[#ffedd5] border-orange-200' : 'border-slate-300'} text-center`}>
                            {isLeaf && item ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenAttributesModal(item, node.activityId || item.id);
                                }}
                                className="px-2 py-0.5 rounded-lg bg-indigo-50 hover:bg-indigo-600 hover:text-white text-indigo-700 font-bold text-[10px] border border-indigo-200 transition-colors inline-flex items-center gap-1 cursor-pointer"
                                title="Editar atributos de este Activity ID"
                              >
                                <SlidersHorizontal className="w-2.5 h-2.5" />
                                <span>Editar</span>
                              </button>
                            ) : (
                              <span className="text-slate-300 text-[10px]">—</span>
                            )}
                          </td>
                        </>
                      )}

                      {!avanza && (<>
                      {/* Col E: UND */}
                      <td
                        onClick={(e) => { e.stopPropagation(); setActiveCell({ nodeKey: node.key, field: 'unidad' }); }}
                        className={`${rowPaddingCls} px-2 border-r text-center text-[10px] uppercase cursor-pointer relative transition-colors ${
                          activeCell?.nodeKey === node.key && activeCell?.field === 'unidad'
                            ? 'bg-emerald-100/90 ring-2 ring-[#107c41] ring-inset font-bold text-slate-950 z-20 shadow-xs'
                            : isP6 ? 'bg-[#ffedd5] border-orange-200 text-orange-900' : 'border-slate-300 text-slate-500 hover:bg-slate-100'
                        }`}
                      >
                        {node.unidad || (isLeaf ? 'UND' : '—')}
                        {activeCell?.nodeKey === node.key && activeCell?.field === 'unidad' && (
                          <span className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-[#107c41] pointer-events-none z-30" />
                        )}
                      </td>
                      </>)}

                      {/* Col F: Cant. Presupuesto */}
                      <td
                        onClick={(e) => {
                          e.stopPropagation();
                          selectCell(node.key, 'cantPres');
                        }}
                        onDoubleClick={
                          isLeaf && item
                            ? (e) => {
                                e.stopPropagation();
                                startCellEdit(node.key, item.id, 'cantPres', cantPres);
                              }
                            : undefined
                        }
                        className={`${rowPaddingCls} px-2.5 border-r text-right relative transition-colors ${
                          isLeaf && item && editingCell?.itemId === item.id && editingCell?.field === 'cantPres'
                            ? 'bg-white ring-2 ring-[#107c41] ring-inset z-30 p-0'
                            : copiedCell?.nodeKey === node.key && copiedCell?.field === 'cantPres'
                            ? 'bg-emerald-50 ring-2 ring-emerald-500 outline-2 outline-dashed outline-emerald-600 font-bold text-slate-950 z-25 animate-pulse'
                            : activeCell?.nodeKey === node.key && activeCell?.field === 'cantPres'
                            ? 'bg-emerald-100/90 ring-2 ring-[#107c41] ring-inset font-bold text-slate-950 z-20 shadow-xs'
                            : isP6
                            ? 'bg-[#ffedd5] border-orange-200 text-orange-950 font-semibold hover:bg-[#fed7aa]/80'
                            : `border-slate-300 ${isLeaf ? 'cursor-pointer hover:bg-slate-100' : 'font-black bg-black/5'}`
                        }`}
                        title="Clic para seleccionar (Ctrl+C / Ctrl+V) • Doble clic para editar"
                      >
                        {isLeaf && item && editingCell?.itemId === item.id && editingCell?.field === 'cantPres' ? (
                          <input
                            ref={editInputRef}
                            type="text"
                            value={editValue}
                            onChange={e => setEditValue(e.target.value)}
                            onBlur={() => {
                              if (isSwitchingCellRef.current) return;
                              commitEditAndNavigate();
                            }}
                            onKeyDown={handleKeyDownInCell}
                            className="w-full text-right bg-white border border-emerald-600 rounded px-1 py-0.2 text-xs font-mono font-bold outline-none"
                          />
                        ) : (
                          <>
                            {/* Subtotal en todos los niveles, aunque mezcle unidades (decisión del 16-dic-2026) */}
                            {isLeaf || cantPres ? cantPres.toLocaleString('es-ES', { maximumFractionDigits: 3 }) : ''}
                            {activeCell?.nodeKey === node.key && activeCell?.field === 'cantPres' && (
                              <span className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-[#107c41] pointer-events-none z-30" />
                            )}
                          </>
                        )}
                      </td>

                      {!avanza && (<>
                      {/* Col G: Precio */}
                      <td
                        onClick={(e) => {
                          e.stopPropagation();
                          selectCell(node.key, 'precio');
                        }}
                        onDoubleClick={
                          isLeaf && item
                            ? (e) => {
                                e.stopPropagation();
                                startCellEdit(node.key, item.id, 'precio', precio);
                              }
                            : undefined
                        }
                        className={`${rowPaddingCls} px-2 border-r text-right relative transition-colors ${
                          isLeaf && item && editingCell?.itemId === item.id && editingCell?.field === 'precio'
                            ? 'bg-white ring-2 ring-[#107c41] ring-inset z-30 p-0'
                            : copiedCell?.nodeKey === node.key && copiedCell?.field === 'precio'
                            ? 'bg-emerald-50 ring-2 ring-emerald-500 outline-2 outline-dashed outline-emerald-600 font-bold text-slate-950 z-25 animate-pulse'
                            : activeCell?.nodeKey === node.key && activeCell?.field === 'precio'
                            ? 'bg-emerald-100/90 ring-2 ring-[#107c41] ring-inset font-bold text-slate-950 z-20 shadow-xs'
                            : isP6
                            ? 'bg-[#ffedd5] border-orange-200 text-orange-950 hover:bg-[#fed7aa]/80'
                            : `border-slate-300 ${isLeaf ? 'cursor-pointer hover:bg-slate-100' : 'text-slate-400 bg-black/5'}`
                        }`}
                        title="Clic para seleccionar (Ctrl+C / Ctrl+V) • Doble clic para editar"
                      >
                        {isLeaf && item && editingCell?.itemId === item.id && editingCell?.field === 'precio' ? (
                          <input
                            ref={editInputRef}
                            type="text"
                            value={editValue}
                            onChange={e => setEditValue(e.target.value)}
                            onBlur={() => {
                              if (isSwitchingCellRef.current) return;
                              commitEditAndNavigate();
                            }}
                            onKeyDown={handleKeyDownInCell}
                            className="w-full text-right bg-white border border-emerald-600 rounded px-1 py-0.2 text-xs font-mono font-bold outline-none"
                          />
                        ) : (
                          <>
                            {isLeaf ? `${precio.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—'}
                            {activeCell?.nodeKey === node.key && activeCell?.field === 'precio' && (
                              <span className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-[#107c41] pointer-events-none z-30" />
                            )}
                          </>
                        )}
                      </td>

                      {/* Col H: Step */}
                      <td
                        onClick={(e) => {
                          e.stopPropagation();
                          selectCell(node.key, 'step');
                        }}
                        onDoubleClick={
                          isLeaf && item
                            ? (e) => {
                                e.stopPropagation();
                                startCellEdit(node.key, item.id, 'step', step);
                              }
                            : undefined
                        }
                        className={`${rowPaddingCls} px-1.5 border-r text-center relative transition-colors ${
                          isLeaf && item && editingCell?.itemId === item.id && editingCell?.field === 'step'
                            ? 'bg-white ring-2 ring-[#107c41] ring-inset z-30 p-0'
                            : copiedCell?.nodeKey === node.key && copiedCell?.field === 'step'
                            ? 'bg-emerald-50 ring-2 ring-emerald-500 outline-2 outline-dashed outline-emerald-600 font-bold text-slate-950 z-25 animate-pulse'
                            : activeCell?.nodeKey === node.key && activeCell?.field === 'step'
                            ? 'bg-emerald-100/90 ring-2 ring-[#107c41] ring-inset font-bold text-slate-950 z-20 shadow-xs'
                            : isP6
                            ? 'bg-[#ffedd5] border-orange-200 text-orange-950 hover:bg-[#fed7aa]/80'
                            : `border-slate-300 ${isLeaf ? 'cursor-pointer hover:bg-slate-100' : 'text-slate-400 bg-black/5'}`
                        }`}
                        title="Clic para seleccionar (Ctrl+C / Ctrl+V) • Doble clic para editar"
                      >
                        {isLeaf && item && editingCell?.itemId === item.id && editingCell?.field === 'step' ? (
                          <input
                            ref={editInputRef}
                            type="text"
                            value={editValue}
                            onChange={e => setEditValue(e.target.value)}
                            onBlur={() => {
                              if (isSwitchingCellRef.current) return;
                              commitEditAndNavigate();
                            }}
                            onKeyDown={handleKeyDownInCell}
                            className="w-full text-center bg-white border border-emerald-600 rounded px-1 py-0.2 text-xs font-mono font-bold outline-none"
                          />
                        ) : (
                          <>
                            {isLeaf ? step.toLocaleString('es-ES', { maximumFractionDigits: 2 }) : '—'}
                            {activeCell?.nodeKey === node.key && activeCell?.field === 'step' && (
                              <span className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-[#107c41] pointer-events-none z-30" />
                            )}
                          </>
                        )}
                      </td>

                      {/* Col I: Venta */}
                      <td
                        onClick={(e) => { e.stopPropagation(); selectCell(node.key, 'venta'); }}
                        className={`${rowPaddingCls} px-2.5 border-r text-right font-bold relative transition-colors cursor-pointer ${
                          activeCell?.nodeKey === node.key && activeCell?.field === 'venta'
                            ? 'bg-emerald-100/90 ring-2 ring-[#107c41] ring-inset font-bold text-slate-950 z-20 shadow-xs'
                            : isP6 ? 'bg-[#ffedd5] border-orange-200 text-orange-950' : 'border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {venta.toLocaleString('es-ES', { maximumFractionDigits: 0 })}
                        {activeCell?.nodeKey === node.key && activeCell?.field === 'venta' && (
                          <span className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-[#107c41] pointer-events-none z-30" />
                        )}
                      </td>
                      </>)}

                      {/* Col J: Subcontratista */}
                      <td
                        onClick={(e) => { e.stopPropagation(); selectCell(node.key, 'subcontratista'); }}
                        className={`${rowPaddingCls} px-2 border-r text-[11px] truncate max-w-[105px] relative transition-colors cursor-pointer ${
                          activeCell?.nodeKey === node.key && activeCell?.field === 'subcontratista'
                            ? 'bg-emerald-100/90 ring-2 ring-[#107c41] ring-inset font-bold text-slate-950 z-20 shadow-xs'
                            : isP6 ? 'bg-[#ffedd5] border-orange-200 text-orange-950' : 'border-slate-300 text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {/* Los niveles de la jerarquía no muestran SubC; las partidas y las actividades p6 sí */}
                        {isLeaf || isP6 ? (node.subcontratista || (isLeaf ? '—' : '')) : ''}
                        {activeCell?.nodeKey === node.key && activeCell?.field === 'subcontratista' && (
                          <span className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-[#107c41] pointer-events-none z-30" />
                        )}
                      </td>

                      {/* Col N: % Avance */}
                      <td
                        onClick={(e) => { e.stopPropagation(); selectCell(node.key, 'pctAvance'); }}
                        className={`${rowPaddingCls} px-1.5 border-r text-center font-sans font-bold text-[10px] relative transition-colors cursor-pointer ${
                          activeCell?.nodeKey === node.key && activeCell?.field === 'pctAvance'
                            ? 'bg-emerald-100/90 ring-2 ring-[#107c41] ring-inset font-bold text-slate-950 z-20 shadow-xs'
                            : isP6 ? 'bg-[#ffedd5] border-orange-200 text-orange-950 font-bold' : 'border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        <span
                          className={`inline-block px-1 py-0.2 rounded ${
                            pctAvance >= 100
                              ? 'bg-emerald-100 text-emerald-800'
                              : pctAvance > 0
                              ? (isP6 ? 'bg-orange-200 text-orange-950 font-extrabold border border-orange-300' : 'bg-indigo-100 text-indigo-800')
                              : (isP6 ? 'bg-orange-200/50 text-orange-800' : 'bg-slate-100 text-slate-400')
                          }`}
                        >
                          {pctAvance.toFixed(1)}%
                        </span>
                        {activeCell?.nodeKey === node.key && activeCell?.field === 'pctAvance' && (
                          <span className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-[#107c41] pointer-events-none z-30" />
                        )}
                      </td>

                      {/* Planned (pg-004 «Plan a la fecha») */}
                      {(() => {
                        const pl = isLeaf ? plannedNodoTodo.get(node.key) : ((node as any).planned ?? plannedNodoTodo.get(node.key));
                        const rubroP6 = isLeaf && !!item?.parentActivityId;
                        return (
                          <td
                            onClick={(e) => { e.stopPropagation(); selectCell(node.key, 'planned'); }}
                            title={pl != null ? `Planned: ${pl.toLocaleString('es-ES', { maximumFractionDigits: 2 })}${rubroP6 ? ' (parte del «Plan a la fecha» de su p6, según su Venta)' : ''}` : 'Sin «Plan a la fecha» en pg-004'}
                            className={`${rowPaddingCls} px-2.5 border-r text-right font-black relative transition-colors cursor-pointer ${
                              activeCell?.nodeKey === node.key && activeCell?.field === 'planned'
                                ? 'bg-emerald-100/90 ring-2 ring-[#107c41] ring-inset font-bold text-slate-950 z-20 shadow-xs'
                                : isP6 ? 'bg-[#ffedd5] border-orange-200 text-orange-950 font-black' : 'border-slate-300 text-[#312E81] bg-[#EEF0FB]/40 hover:bg-[#EEF0FB]'
                            } ${rubroP6 ? 'italic font-semibold' : ''}`}
                          >
                            {pl != null && Math.abs(pl) >= 0.5 ? pl.toLocaleString('es-ES', { maximumFractionDigits: 0 }) : '—'}
                            {activeCell?.nodeKey === node.key && activeCell?.field === 'planned' && (
                              <span className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-[#107c41] pointer-events-none z-30" />
                            )}
                          </td>
                        );
                      })()}

                      {/* Col K: Cant. Acumulada */}
                      <td
                        onClick={(e) => { e.stopPropagation(); selectCell(node.key, 'cantAcum'); }}
                        className={`${rowPaddingCls} px-2.5 border-r text-right font-black relative transition-colors cursor-pointer ${
                          activeCell?.nodeKey === node.key && activeCell?.field === 'cantAcum'
                            ? 'bg-emerald-100/90 ring-2 ring-[#107c41] ring-inset font-bold text-slate-950 z-20 shadow-xs'
                            : isP6 ? 'bg-[#ffedd5] border-orange-200 text-orange-950 font-black' : 'border-slate-300 text-indigo-900 bg-indigo-50/30 hover:bg-indigo-50/60'
                        }`}
                      >
                        {/* Niveles y actividades p6: suma de la Cant. Acum. de sus partidas (decisión del 16-dic-2026) */}
                        {cantAcum > 0 ? cantAcum.toLocaleString('es-ES', { maximumFractionDigits: 3 }) : '—'}
                        {activeCell?.nodeKey === node.key && activeCell?.field === 'cantAcum' && (
                          <span className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-[#107c41] pointer-events-none z-30" />
                        )}
                      </td>

                      {/* Col L: Avance Económico */}
                      <td
                        onClick={(e) => { e.stopPropagation(); selectCell(node.key, 'avanceEcon'); }}
                        className={`${rowPaddingCls} px-2.5 border-r text-right font-black relative transition-colors cursor-pointer ${
                          activeCell?.nodeKey === node.key && activeCell?.field === 'avanceEcon'
                            ? 'bg-emerald-100/90 ring-2 ring-[#107c41] ring-inset font-bold text-slate-950 z-20 shadow-xs'
                            : isP6 ? 'bg-[#ffedd5] border-orange-200 text-orange-950 font-black' : 'border-slate-300 text-indigo-950 bg-indigo-50/30 hover:bg-indigo-50/60'
                        }`}
                      >
                        {avanceEcon > 0 ? `${avanceEcon.toLocaleString('es-ES', { maximumFractionDigits: 0 })}` : '—'}
                        {activeCell?.nodeKey === node.key && activeCell?.field === 'avanceEcon' && (
                          <span className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-[#107c41] pointer-events-none z-30" />
                        )}
                      </td>

                      {/* Col M: Saldo */}
                      <td
                        onClick={(e) => { e.stopPropagation(); selectCell(node.key, 'saldoEcon'); }}
                        className={`${rowPaddingCls} px-2.5 border-r text-right font-medium relative transition-colors cursor-pointer ${
                          activeCell?.nodeKey === node.key && activeCell?.field === 'saldoEcon'
                            ? 'bg-emerald-100/90 ring-2 ring-[#107c41] ring-inset font-bold text-slate-950 z-20 shadow-xs'
                            : isP6 ? 'bg-[#ffedd5] border-orange-200 text-orange-950' : 'border-slate-300 text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {saldoEcon.toLocaleString('es-ES', { maximumFractionDigits: 0 })}
                        {activeCell?.nodeKey === node.key && activeCell?.field === 'saldoEcon' && (
                          <span className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-[#107c41] pointer-events-none z-30" />
                        )}
                      </td>

                      {/* DYNAMIC WEEKLY CELLS (Hidden when in attribute view) */}
                      {!showAttributeCols && weeksShown.map(sem => {
                        const qVal = node.cantidadesSemanales?.[sem.id] || 0;
                        const vVal = node.avanceEconSemanales?.[sem.id] || 0;
                        const isEditingThis =
                          isLeaf &&
                          item &&
                          editingCell?.itemId === item.id &&
                          editingCell?.field === 'qty' &&
                          editingCell?.weekId === sem.id;
                        const isWeeklyCellActive =
                          activeCell?.nodeKey === node.key &&
                          activeCell?.field === 'qty' &&
                          activeCell?.weekId === sem.id;
                        const isWeeklyCellCopied =
                          copiedCell?.nodeKey === node.key &&
                          copiedCell?.field === 'qty' &&
                          copiedCell?.weekId === sem.id;

                        return (
                          <React.Fragment key={sem.id}>
                          <td
                            onClick={(e) => {
                              e.stopPropagation();
                              selectCell(node.key, 'qty', sem.id);
                            }}
                            onDoubleClick={
                              isLeaf && item
                                ? (e) => {
                                    e.stopPropagation();
                                    startCellEdit(node.key, item.id, 'qty', qVal, sem.id);
                                  }
                                : undefined
                            }
                            className={`${rowPaddingCls} px-2 border-r ${isP6 ? 'border-orange-200' : 'border-slate-300'} text-right transition-colors relative ${
                              isEditingThis
                                ? 'bg-white ring-2 ring-[#107c41] ring-inset z-30 p-0.5'
                                : isWeeklyCellCopied
                                ? 'bg-emerald-50 ring-2 ring-emerald-500 outline-2 outline-dashed outline-emerald-600 font-bold text-slate-950 z-25 animate-pulse'
                                : isWeeklyCellActive
                                ? 'bg-emerald-100/90 ring-2 ring-[#107c41] ring-inset font-bold text-slate-950 z-20 shadow-xs'
                                : !isLeaf
                                ? 'bg-black/5 font-bold'
                                : qVal > 0
                                ? (isP6 ? 'bg-[#fed7aa] hover:bg-orange-300 cursor-pointer font-bold text-orange-950' : 'bg-emerald-50/70 hover:bg-emerald-100/80 cursor-pointer font-bold')
                                : (isP6 ? 'bg-[#ffedd5] hover:bg-[#fed7aa]/80 cursor-pointer text-orange-900' : 'hover:bg-slate-100 cursor-pointer')
                            }`}
                            title={
                              isLeaf
                                ? `Clic para seleccionar (Ctrl+C / Ctrl+V) • Doble clic para editar • [Enter] fila sig. • [Tab] sem. sig.`
                                : undefined
                            }
                          >
                            {isEditingThis ? (
                              <input
                                ref={editInputRef}
                                type="text"
                                value={editValue}
                                onChange={e => setEditValue(e.target.value)}
                                onBlur={() => {
                                  if (isSwitchingCellRef.current) return;
                                  commitEditAndNavigate();
                                }}
                                onKeyDown={handleKeyDownInCell}
                                placeholder="0"
                                className="w-full text-right bg-white border-2 border-emerald-600 rounded px-1.5 py-0.5 text-xs font-mono font-black text-slate-900 shadow-sm outline-none"
                              />
                            ) : (
                              <>
                                {viewMode === 'qty' ? (
                                  <span className={qVal > 0 ? (isP6 ? 'text-orange-950 font-black' : 'text-emerald-800 font-bold') : (isP6 ? 'text-orange-300' : 'text-slate-300')}>
                                    {qVal > 0 ? qVal.toLocaleString('es-ES', { maximumFractionDigits: 3 }) : '—'}
                                  </span>
                                ) : viewMode === 'econ' ? (
                                  <span className={vVal > 0 ? (isP6 ? 'text-orange-950 font-black' : 'text-indigo-900 font-bold') : (isP6 ? 'text-orange-300' : 'text-slate-300')}>
                                    {vVal > 0 ? `${vVal.toLocaleString('es-ES', { maximumFractionDigits: 0 })}` : '—'}
                                  </span>
                                ) : (
                                  <span className={qVal > 0 ? (isP6 ? 'text-orange-950 font-black' : 'text-emerald-800 font-bold') : (isP6 ? 'text-orange-300' : 'text-slate-300')}>
                                    {qVal > 0 ? qVal.toLocaleString('es-ES', { maximumFractionDigits: 3 }) : '—'}
                                  </span>
                                )}
                                {isWeeklyCellActive && (
                                  <span className="absolute bottom-0 right-0 w-1.5 h-1.5 bg-[#107c41] pointer-events-none z-30" />
                                )}
                              </>
                            )}
                          </td>
                          {viewMode === 'dual' && (
                            <td
                              className={`${rowPaddingCls} px-2 border-r text-right ${
                                isP6 ? 'border-orange-200 bg-[#ffedd5]' : !isLeaf ? 'border-slate-300 bg-black/5 font-bold' : 'border-slate-300 bg-indigo-50/30'
                              }`}
                              title={`Venta semana ${sem.label}: ${vVal.toLocaleString('es-ES', { maximumFractionDigits: 2 })}`}
                            >
                              <span className={vVal > 0 ? (isP6 ? 'text-orange-950 font-black' : 'text-indigo-900 font-bold') : (isP6 ? 'text-orange-300' : 'text-slate-300')}>
                                {vVal > 0 ? vVal.toLocaleString('es-ES', { maximumFractionDigits: 0 }) : '—'}
                              </span>
                            </td>
                          )}
                          </React.Fragment>
                        );
                      })}
                    </tr>
                  );
                })}
                </>
              )}
            </tbody>
          </table>
        </div>

        </>)}

        {/* 4.5. EXCEL SLICING BAR */}
        <div className="bg-slate-50 border-t border-slate-300 pr-4 flex flex-wrap items-center gap-3 text-xs shrink-0 select-none font-sans">
          {/* Pestañas de hoja (esquina inferior izquierda, como en el Excel) */}
          <div className="flex items-end self-stretch -mt-px">
            {([['r', 'r.'], ['cdo', 'cdo'], ['pg004', 'pg-004']] as const).map(([k, t]) => (
              <button key={k} type="button" id={`m3-hoja-${k}`} onClick={() => setHoja(k)}
                className={`px-4 py-1.5 text-xs font-bold border-r border-slate-300 cursor-pointer ${
                  hoja === k ? 'bg-white text-emerald-800 border-b-2 border-b-emerald-700 shadow-[inset_0_1px_0_#fff]' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                }`}>
                {t}
              </button>
            ))}
          </div>
          {hoja === 'cdo' && <div className="flex items-center gap-2 text-slate-600">
            <span className="font-semibold text-slate-800">
              Mostrando {Math.min(renderLimit, filteredNodes.length)} de {filteredNodes.length} filas
            </span>
            <span className="text-slate-300">|</span>
            <span className="text-slate-500 font-medium text-[11px]">
              {expandedKeys.size === 0
                ? '⚡ Por defecto todo está colapsado para máxima velocidad. Haz clic en ▶ en cualquier capítulo para desplegar partidas.'
                : `${expandedKeys.size} niveles desplegados.`}
            </span>
          </div>}
          {hoja === 'r' && <span className="text-slate-500 text-[11px]">Resumen «r.» del Master: se recalcula con el avance cargado en M₃.</span>}
          {hoja === 'pg004' && <span className="text-slate-500 text-[11px]">Hoja «pg-004» del Master (venta planificada reformulada): se actualiza al cargar y publicar el Master.</span>}
        </div>

        {/* 5. EXCEL STATUS BAR */}
        <div className="bg-[#F5F8F9] text-[#14212A] px-4 py-1.5 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0 select-none border-t border-[#D5DEE2] font-sans">
          <div className="flex items-center gap-3">
            <span className="font-mono text-[10px] font-bold uppercase px-1.5 py-0.5 bg-white text-[#5A6A74] rounded border border-[#D5DEE2]">
              LISTO
            </span>
            <span className="text-[11px] text-[#5A6A74] hidden sm:inline">
              ⚡ Teclas rápidas: <strong>[Enter]</strong> siguiente fila • <strong>[Tab]</strong> siguiente semana • <strong>[Esc]</strong> salir del modo XLS
            </span>
          </div>

          <div className="flex items-center gap-4 text-xs font-mono text-[#5A6A74]">
            <span>FILAS VISIBLES: <strong>{filteredNodes.length}</strong></span>
            <span>SUMA AVANCE: <strong>{totals.totalAvanceEconomico.toLocaleString('es-ES', { maximumFractionDigits: 0 })}</strong></span>
            <span>% AVANCE PROMEDIO: <strong>{totals.pctAvanceEconomico.toFixed(1)}%</strong></span>
          </div>
        </div>

        {/* 6. FLOATING EXCEL CLIPBOARD TOAST */}
        {copyToast && (
          <div className="fixed bottom-12 right-6 z-50 flex items-center gap-2.5 bg-slate-900/95 text-white px-4 py-2.5 rounded-xl shadow-2xl border border-slate-700 text-xs font-sans backdrop-blur-md animate-in fade-in slide-in-from-bottom-3 duration-200">
            {copyToast.type === 'copy' ? (
              <div className="w-5 h-5 rounded-full bg-emerald-500/20 flex items-center justify-center shrink-0">
                <Copy className="w-3.5 h-3.5 text-emerald-400" />
              </div>
            ) : (
              <div className="w-5 h-5 rounded-full bg-emerald-500/20 flex items-center justify-center shrink-0">
                <ClipboardPaste className="w-3.5 h-3.5 text-emerald-400" />
              </div>
            )}
            <span className="font-semibold text-slate-100">{copyToast.message}</span>
          </div>
        )}
      </div>
    </div>
  );
}
