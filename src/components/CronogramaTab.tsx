/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, ChevronDown, Download, Filter, Sparkles, Brain, Send, AlertCircle, RefreshCw, FileSpreadsheet, Copy, FileText, Check, Calendar, ChevronsUpDown, ChevronsDownUp, Layers, Terminal, ShoppingCart, Truck, Wrench, HardHat, ArrowUp, ArrowDown, ArrowUpDown } from 'lucide-react';
import { GanttMetricas } from './GanttMetricas';
import { GanttPorContratar } from './GanttPorContratar';
import { GanttTipologia } from './GanttTipologia';
import { ControlSemanalTabla } from './ControlSemanalTabla';
import { AnalisisProyectoCard } from './AnalisisProyectoCard';
import { isIgnoredFinishDate } from '../utils/helpers';
import { exportGanttToPdfA3 } from '../utils/exportGanttPdf';
import { compareWbs, parseWbsAndDescription, DEFAULT_CHAPTER_DESCRIPTIONS, hasDirectoOrDSegment } from '../utils/masterCdoHierarchy';
import { LEVEL_STYLES } from '../utils/nivelesJerarquia';
const VisorGanttT3 = React.lazy(() => import('./VisorGanttT3'));
import { hojasTarjetas, filtrarEstadoHolgura, filtrarTipo, etiquetaTarjetas } from '../utils/filtroTarjetasGantt';

interface CronogramaTabProps {
  actividades: any[];
  dataPlanificadoPG004?: any;
  statsCronograma: any;
  kpiSelected: string | null;
  setKpiSelected: (v: string | null) => void;
  kpiExp: Set<string>;
  setKpiExp: (v: Set<string>) => void;
  ganttStatus: string;
  setGanttStatus: (v: string) => void;
  ganttFloat: string;
  setGanttFloat: (v: string) => void;
  ganttPAc?: string;
  setGanttPAc?: (v: string) => void;
  ganttTipo: string;
  setGanttTipo: (v: string) => void;
  ganttExp: Set<string>;
  setGanttExp: (v: Set<string>) => void;
  ganttMetricsOpen: boolean;
  setGanttMetricsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  ganttTipoOpen: boolean;
  setGanttTipoOpen: React.Dispatch<React.SetStateAction<boolean>>;
  ganttZoom: string;
  setGanttZoom: (v: string) => void;
  ganttSearch: string;
  setGanttSearch: (v: string) => void;
  partidaSeleccionada: string | null;
  setPartidaSeleccionada: (v: string | null) => void;
  tarjetasPartidasExpandidas: boolean;
  setTarjetasPartidasExpandidas: (v: boolean) => void;
  tarjetasTipologiasExpandidas: boolean;
  setTarjetasTipologiasExpandidas: (v: boolean) => void;
  filteredActividades: any[];
  filterLevel: string;
  setFilterLevel: (v: string) => void;
  filterTipologia: string;
  setFilterTipologia: (v: string) => void;
  filterResp: Set<string>;
  setFilterResp: (v: any) => void;
  expandedItems: Set<string>;
  setExpandedItems: (v: Set<string>) => void;
  tipologiaSeleccionada: string | null;
  setTipologiaSeleccionada: (v: string | null) => void;
  procesosExpandidos: Set<string>;
  setProcesosExpandidos: (v: Set<string>) => void;
  capsExpandidos: Set<string>;
  setCapsExpandidos: (v: Set<string>) => void;
  scapsExpandidos: Set<string>;
  setScapsExpandidos: (v: Set<string>) => void;
  unitsExpandidos: Set<string>;
  setUnitsExpandidos: (v: Set<string>) => void;

  isRespFilterActive: boolean;
  matchesRespFilter: (item: any) => boolean;
  calcularAvance: (item: any) => number;
  calcularValoresReales: (item: any) => any;
  toggleExpand: (id: string) => void;
  exportarCronograma: () => void;
  searchTerm: string;

  filterTipologiaRetraso: string;
  setFilterTipologiaRetraso: React.Dispatch<React.SetStateAction<string>>;
  expandedRESPs: Set<string>;
  setExpandedRESPs: (resps: Set<string> | ((prev: Set<string>) => Set<string>)) => void;
  expandedTipos: Set<string>;
  setExpandedTipos: (tipos: Set<string> | ((prev: Set<string>) => Set<string>)) => void;
  expandedSCAPs: Set<string>;
  setExpandedSCAPs: (scaps: Set<string> | ((prev: Set<string>) => Set<string>)) => void;
  expandedSubPartidas: Set<string>;
  setExpandedSubPartidas: (subpartidas: Set<string> | ((prev: Set<string>) => Set<string>)) => void;
  baseVenta: string;
  isGanttAIPanelOpen?: boolean;
  setIsGanttAIPanelOpen?: (val: boolean) => void;
  fechaCorteState: Date;
  setFechaCorteState: (d: Date) => void;
  isLoggedIn: boolean;
}

export const CronogramaTab: React.FC<CronogramaTabProps> = ({
  actividades: rawActividades,
  dataPlanificadoPG004,
  statsCronograma,
  kpiSelected,
  setKpiSelected,
  kpiExp,
  setKpiExp,
  ganttStatus,
  setGanttStatus,
  ganttFloat,
  setGanttFloat,
  ganttPAc: propsGanttPAc,
  setGanttPAc: propsSetGanttPAc,
  ganttTipo,
  setGanttTipo,
  ganttExp,
  setGanttExp,
  ganttMetricsOpen,
  setGanttMetricsOpen,
  ganttTipoOpen,
  setGanttTipoOpen,
  ganttZoom,
  setGanttZoom,
  ganttSearch,
  setGanttSearch,
  partidaSeleccionada,
  setPartidaSeleccionada,
  tarjetasPartidasExpandidas,
  setTarjetasPartidasExpandidas,
  tarjetasTipologiasExpandidas,
  setTarjetasTipologiasExpandidas,
  filteredActividades,
  filterLevel,
  setFilterLevel,
  filterTipologia,
  setFilterTipologia,
  filterResp,
  setFilterResp,
  expandedItems,
  setExpandedItems,
  tipologiaSeleccionada,
  setTipologiaSeleccionada,
  procesosExpandidos,
  setProcesosExpandidos,
  capsExpandidos,
  setCapsExpandidos,
  scapsExpandidos,
  setScapsExpandidos,
  unitsExpandidos,
  setUnitsExpandidos,

  isRespFilterActive,
  matchesRespFilter,
  calcularAvance,
  calcularValoresReales,
  toggleExpand,
  exportarCronograma,
  searchTerm,

  filterTipologiaRetraso,
  setFilterTipologiaRetraso,
  expandedRESPs,
  setExpandedRESPs,
  expandedTipos,
  setExpandedTipos,
  expandedSCAPs,
  setExpandedSCAPs,
  expandedSubPartidas,
  setExpandedSubPartidas,
  baseVenta,
  isGanttAIPanelOpen = false,
  setIsGanttAIPanelOpen,
  fechaCorteState,
  setFechaCorteState,
  isLoggedIn,
}) => {
  // Helper para verificar si una actividad pertenece a la partida D
  const isPartidaD = React.useCallback((a: any): boolean => {
    if (!a) return false;
    const rawWbs = String(a.wbs || a.wbsRaw || '');
    if (hasDirectoOrDSegment(rawWbs)) return true;
    const clean = rawWbs.trim().toLowerCase();
    if (clean.startsWith('p.d') || (clean.startsWith('p0') && clean.includes('.d'))) return true;
    const parts = clean.split('.');
    if (parts.length >= 2 && parts[1] === 'd') return true;
    if (parts.length === 1 && parts[0] === 'd') return true;

    const partidasStr = String(a.partidas || a.partida || '').trim().toLowerCase();
    if (partidasStr === 'd' || partidasStr.startsWith('d.') || partidasStr.startsWith('partida d') || partidasStr === 'partidas directas / adicionales') return true;

    const capStr = String(a.cap || '').trim().toLowerCase();
    if (capStr === 'd' || capStr.startsWith('d.') || capStr.startsWith('partida d')) return true;

    return false;
  }, []);

  // Actualizar fechas baseline para actividades que al no estar en la partida D tienen BL inicio y BL Fin 30-abr-27:
  // Para esas actividades se actualizan las fechas baseline a las que tengamos en inicio y fin
  const actividades = React.useMemo(() => {
    if (!rawActividades || !Array.isArray(rawActividades)) return [];

    const toValidDate = (d: any): Date | null => {
      if (!d) return null;
      if (d instanceof Date && !isNaN(d.getTime())) return d;
      if (typeof d === 'string' || typeof d === 'number') {
        const pd = new Date(d);
        if (!isNaN(pd.getTime())) return pd;
      }
      return null;
    };

    return rawActividades.map(a => {
      const safeStart = toValidDate(a.start);
      const safeFinish = toValidDate(a.finish);
      let newBlStart = toValidDate(a.blStart);
      let newBlFinish = toValidDate(a.blFinish);

      if (!isPartidaD(a)) {
        const blStartIs30Abr = isIgnoredFinishDate(a.blStart);
        const blFinishIs30Abr = isIgnoredFinishDate(a.blFinish);
        if (blStartIs30Abr || blFinishIs30Abr) {
          if (blStartIs30Abr) newBlStart = safeStart || newBlStart;
          if (blFinishIs30Abr) newBlFinish = safeFinish || newBlFinish;
        }
      }

      return {
        ...a,
        start: safeStart || a.start,
        finish: safeFinish || a.finish,
        blStart: newBlStart || a.blStart,
        blFinish: newBlFinish || a.blFinish
      };
    });
  }, [rawActividades, isPartidaD]);

  const { globalMinFloat: globalMinFloatM3, hasNegativeGlobalFloat: hasNegativeGlobalFloatM3 } = React.useMemo(() => {
    const validFloats = actividades
      .filter(a => a.esItemHoja && a.totalFloat !== null && a.totalFloat !== undefined && !isNaN(Number(a.totalFloat)))
      .map(a => Number(a.totalFloat));
    const minVal = validFloats.length > 0 ? Math.min(...validFloats) : 0;
    return { globalMinFloat: minVal, hasNegativeGlobalFloat: minVal < 0 };
  }, [actividades]);
  const globalMinFloat = globalMinFloatM3, hasNegativeGlobalFloat = hasNegativeGlobalFloatM3;

  const ganttBodyRef = useRef<HTMLDivElement>(null);
  const ganttBarRef = useRef<HTMLDivElement>(null);

  const isDraggingRef = useRef(false);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const scrollLeftRef = useRef(0);
  const scrollTopRef = useRef(0);
  const [dragActive, setDragActive] = React.useState(false);

  // Optimization: Defer mounting heavy bottom table to allow Gantt chart to paint immediately
  const [renderBottomControl, setRenderBottomControl] = React.useState(false);
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setRenderBottomControl(true);
    }, 120);
    return () => clearTimeout(timer);
  }, []);

  const handleGanttMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, select, [role="button"]')) {
      return;
    }
    if (e.button !== 0) return;
    const el = ganttBarRef.current;
    if (!el) return;

    isDraggingRef.current = true;
    setDragActive(true);

    startXRef.current = e.pageX - el.offsetLeft;
    startYRef.current = e.pageY - el.offsetTop;
    scrollLeftRef.current = el.scrollLeft;
    scrollTopRef.current = el.scrollTop;
  };

  const handleGanttMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current) return;
    const el = ganttBarRef.current;
    if (!el) return;

    e.preventDefault();
    const x = e.pageX - el.offsetLeft;
    const y = e.pageY - el.offsetTop;
    const walkX = (x - startXRef.current);
    const walkY = (y - startYRef.current);

    el.scrollLeft = scrollLeftRef.current - walkX;
    el.scrollTop = scrollTopRef.current - walkY;
  };

  const handleGanttMouseUpOrLeave = () => {
    if (isDraggingRef.current) {
      isDraggingRef.current = false;
      setDragActive(false);
    }
  };

  const [showAllKpi, setShowAllKpi] = React.useState(false);
  const [collapsedMonths, setCollapsedMonths] = React.useState<Record<string, boolean>>({});
  const [collapsedYears, setCollapsedYears] = React.useState<Record<string, boolean>>({});
  const [selectedRoots, setSelectedRoots] = React.useState<Set<string>>(new Set());
  const [multiSelEnabled, setMultiSelEnabled] = React.useState(false);
  const [appliedSelectedRoots, setAppliedSelectedRoots] = React.useState<Set<string>>(new Set());
  const [ganttHierarchyLevel, setGanttHierarchyLevel] = React.useState<string>('all');
  const [ganttHierarchyMode, setGanttHierarchyMode] = React.useState<'wbs' | 'tipo_subc_scap_unit'>('wbs');

  const [internalGanttPAc, setInternalGanttPAc] = React.useState<string>('all');
  const ganttPAc = propsGanttPAc ?? internalGanttPAc;
  const setGanttPAc = propsSetGanttPAc ?? setInternalGanttPAc;
  const [isGanttPAcDropdownOpen, setIsGanttPAcDropdownOpen] = React.useState<boolean>(false);
  const pacDropdownRef = React.useRef<HTMLDivElement>(null);
  const [isPythonMenuOpen, setIsPythonMenuOpen] = React.useState<boolean>(false);
  const pythonMenuRef = React.useRef<HTMLDivElement>(null);

  // Filtros de Tipo en Gantt: Procura, Flete, Montaje, Construcción
  const [isGanttProcuraFilter, setIsGanttProcuraFilter] = React.useState<boolean>(false);
  const [isGanttFleteFilter, setIsGanttFleteFilter] = React.useState<boolean>(false);
  const [isGanttMontajeFilter, setIsGanttMontajeFilter] = React.useState<boolean>(false);
  const [isGanttConstruccionFilter, setIsGanttConstruccionFilter] = React.useState<boolean>(false);

  // Estados de ordenamiento por fecha en el Gantt: 'start' (Inicio) o 'finish' (Fin)
  const [ganttSortField, setGanttSortField] = React.useState<'start' | 'finish' | null>(null);
  const [ganttSortOrder, setGanttSortOrder] = React.useState<'asc' | 'desc'>('asc');

  const handleToggleDateSort = (field: 'start' | 'finish') => {
    if (ganttSortField !== field) {
      setGanttSortField(field);
      setGanttSortOrder('asc'); // Primero earliest a latest
    } else if (ganttSortOrder === 'asc') {
      setGanttSortOrder('desc'); // Luego latest a earliest
    } else {
      setGanttSortField(null); // Quitar orden
      setGanttSortOrder('asc');
    }
  };

  const ganttPAcDisponibles = React.useMemo(() => {
    if (!actividades) return [];
    const set = new Set<string>();
    actividades.forEach(a => {
      if (a.esItemHoja) {
        const val = (a.pAc || '').trim();
        if (val) set.add(val);
        else set.add('(Sin P.Ac)');
      }
    });
    return Array.from(set).sort((a, b) => {
      if (a === '(Sin P.Ac)') return 1;
      if (b === '(Sin P.Ac)') return -1;
      return a.localeCompare(b);
    });
  }, [actividades]);

  const [searchFieldType, setSearchFieldType] = React.useState<'descripcion' | 'cap' | 'scap' | 'subcontratista' | 'pac'>('descripcion');
  const [isSearchPopupOpen, setIsSearchPopupOpen] = React.useState(false);
  const [popupCoords, setPopupCoords] = React.useState<{ top: number; left: number; width: number }>({ top: 0, left: 0, width: 0 });
  const searchRef = React.useRef<HTMLDivElement>(null);
  const blStartFilterRef = React.useRef<HTMLDivElement>(null);
  const blFinishFilterRef = React.useRef<HTMLDivElement>(null);
  const smartFilterRef = React.useRef<HTMLDivElement>(null);

  // --- Estados de Filtro Inteligente de Fechas ---
  const [isSmartFilterOpen, setIsSmartFilterOpen] = React.useState(false);
  const [smartFilterActive, setSmartFilterActive] = React.useState(false);
  const [smartFilterStart, setSmartFilterStart] = React.useState<string>('2026-07-15');
  const [smartFilterEnd, setSmartFilterEnd] = React.useState<string>('2026-07-31');

  // --- Estados de Filtro Tipo Excel para BL Inicio ---
  const [blStartFilterActive, setBlStartFilterActive] = React.useState(false);
  const [blStartSelectedDays, setBlStartSelectedDays] = React.useState<Set<string>>(new Set());
  const [isBlStartFilterOpen, setIsBlStartFilterOpen] = React.useState(false);
  const [tempBlStartSelectedDays, setTempBlStartSelectedDays] = React.useState<Set<string>>(new Set());
  const [tempBlStartFilterActive, setTempBlStartFilterActive] = React.useState(false);
  const [blStartExpandedYears, setBlStartExpandedYears] = React.useState<Set<number>>(new Set());
  const [blStartExpandedMonths, setBlStartExpandedMonths] = React.useState<Set<string>>(new Set()); // Formato: "YYYY-MM"

  // --- Estados de Filtro Tipo Excel para BL Fin ---
  const [blFinishFilterActive, setBlFinishFilterActive] = React.useState(false);
  const [blFinishSelectedDays, setBlFinishSelectedDays] = React.useState<Set<string>>(new Set());
  const [isBlFinishFilterOpen, setIsBlFinishFilterOpen] = React.useState(false);
  const [tempBlFinishSelectedDays, setTempBlFinishSelectedDays] = React.useState<Set<string>>(new Set());
  const [tempBlFinishFilterActive, setTempBlFinishFilterActive] = React.useState(false);
  const [blFinishExpandedYears, setBlFinishExpandedYears] = React.useState<Set<number>>(new Set());
  const [blFinishExpandedMonths, setBlFinishExpandedMonths] = React.useState<Set<string>>(new Set()); // Formato: "YYYY-MM"

  // Árboles de fechas memoizados para BL Inicio y BL Fin (solo de ítems hojas)
  const blStartTreeData = React.useMemo(() => {
    const dates = actividades
      .filter(a => a.esItemHoja && a.blStart instanceof Date && !isNaN(a.blStart.getTime()))
      .map(a => a.blStart as Date);
    
    const hasNull = actividades.some(a => a.esItemHoja && (!a.blStart || !(a.blStart instanceof Date) || isNaN(a.blStart.getTime())));

    const tree: Record<number, Record<number, number[]>> = {};
    dates.forEach(d => {
      const yr = d.getFullYear();
      const m = d.getMonth();
      const dy = d.getDate();
      if (!tree[yr]) tree[yr] = {};
      if (!tree[yr][m]) tree[yr][m] = [];
      if (!tree[yr][m].includes(dy)) {
        tree[yr][m].push(dy);
      }
    });

    Object.keys(tree).forEach(yr => {
      const year = Number(yr);
      Object.keys(tree[year]).forEach(m => {
        const month = Number(m);
        tree[year][month].sort((a, b) => a - b);
      });
    });

    return { tree, hasNull };
  }, [actividades]);

  const blFinishTreeData = React.useMemo(() => {
    const dates = actividades
      .filter(a => a.esItemHoja && a.blFinish instanceof Date && !isNaN(a.blFinish.getTime()))
      .map(a => a.blFinish as Date);
    
    const hasNull = actividades.some(a => a.esItemHoja && (!a.blFinish || !(a.blFinish instanceof Date) || isNaN(a.blFinish.getTime())));

    const tree: Record<number, Record<number, number[]>> = {};
    dates.forEach(d => {
      const yr = d.getFullYear();
      const m = d.getMonth();
      const dy = d.getDate();
      if (!tree[yr]) tree[yr] = {};
      if (!tree[yr][m]) tree[yr][m] = [];
      if (!tree[yr][m].includes(dy)) {
        tree[yr][m].push(dy);
      }
    });

    Object.keys(tree).forEach(yr => {
      const year = Number(yr);
      Object.keys(tree[year]).forEach(m => {
        const month = Number(m);
        tree[year][month].sort((a, b) => a - b);
      });
    });

    return { tree, hasNull };
  }, [actividades]);

  // Funciones auxiliares para obtener todas las llaves (keys) posibles de fechas
  const getAllBlStartKeys = React.useCallback(() => {
    const keys = new Set<string>();
    const { tree, hasNull } = blStartTreeData;
    if (hasNull) keys.add("null");
    Object.keys(tree).forEach(yr => {
      const year = Number(yr);
      Object.keys(tree[year]).forEach(m => {
        const month = Number(m);
        tree[year][month].forEach(day => {
          const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          keys.add(key);
        });
      });
    });
    return keys;
  }, [blStartTreeData]);

  const getAllBlFinishKeys = React.useCallback(() => {
    const keys = new Set<string>();
    const { tree, hasNull } = blFinishTreeData;
    if (hasNull) keys.add("null");
    Object.keys(tree).forEach(yr => {
      const year = Number(yr);
      Object.keys(tree[year]).forEach(m => {
        const month = Number(m);
        tree[year][month].forEach(day => {
          const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          keys.add(key);
        });
      });
    });
    return keys;
  }, [blFinishTreeData]);

  // Funciones auxiliares para obtener llaves por año o por mes
  const getBlStartKeysForYear = React.useCallback((year: number) => {
    const keys = new Set<string>();
    const months = blStartTreeData.tree[year] || {};
    Object.keys(months).forEach(m => {
      const month = Number(m);
      months[month].forEach(day => {
        keys.add(`${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
      });
    });
    return keys;
  }, [blStartTreeData]);

  const getBlStartKeysForMonth = React.useCallback((year: number, month: number) => {
    const keys = new Set<string>();
    const days = (blStartTreeData.tree[year] && blStartTreeData.tree[year][month]) || [];
    days.forEach(day => {
      keys.add(`${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
    });
    return keys;
  }, [blStartTreeData]);

  const getBlFinishKeysForYear = React.useCallback((year: number) => {
    const keys = new Set<string>();
    const months = blFinishTreeData.tree[year] || {};
    Object.keys(months).forEach(m => {
      const month = Number(m);
      months[month].forEach(day => {
        keys.add(`${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
      });
    });
    return keys;
  }, [blFinishTreeData]);

  const getBlFinishKeysForMonth = React.useCallback((year: number, month: number) => {
    const keys = new Set<string>();
    const days = (blFinishTreeData.tree[year] && blFinishTreeData.tree[year][month]) || [];
    days.forEach(day => {
      keys.add(`${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`);
    });
    return keys;
  }, [blFinishTreeData]);


  // Filter activities for metrics cards based on appliedSelectedRoots
  const filteredActividadesForStats = React.useMemo(() => {
    let list = actividades;

    // 1. WBS roots filter
    if (appliedSelectedRoots && appliedSelectedRoots.size > 0) {
      const norm = (wbs: string) => wbs.replace(/^p\d{4}\./, 'p.');
      list = list.filter(a => {
        const nwbs = norm(a.wbs || '');
        return Array.from(appliedSelectedRoots).some(root => {
          return nwbs === root || nwbs.startsWith(root + '.');
        });
      });
    }

    // 2. Filtro inteligente (smartFilterActive)
    if (smartFilterActive) {
      const sTime = new Date(smartFilterStart + 'T00:00:00');
      const eTime = new Date(smartFilterEnd + 'T23:59:59');
      const sTimeMs = sTime.getTime();
      const eTimeMs = eTime.getTime();
      const validPeriod = !isNaN(sTimeMs) && !isNaN(eTimeMs);

      if (validPeriod) {
        list = list.filter(a => {
          const hasStart = a.blStart instanceof Date && !isNaN(a.blStart.getTime());
          const hasFinish = a.blFinish instanceof Date && !isNaN(a.blFinish.getTime());
          
          if (hasStart && hasFinish) {
            const startVal = a.blStart.getTime();
            const finishVal = a.blFinish.getTime();
            return (startVal <= eTimeMs) && (finishVal >= sTimeMs);
          }
          
          if (a.esItemHoja) {
            return false;
          }
          return true;
        });
      }
    }

    // 3. Filtro Procura / Flete / Montaje / Construcción
    if (isGanttMontajeFilter || isGanttProcuraFilter || isGanttFleteFilter || isGanttConstruccionFilter) {
      list = list.filter(a => {
        if (!a.esItemHoja) return true;
        const cleanName = (a.descripcion || (a as any).activityName || '').trim().replace(/^["'«\s\-\.]*/, '');
        const isM = /^inst/i.test(cleanName);
        const isP = /^compr/i.test(cleanName);
        const isF = /^flete/i.test(cleanName);
        const isC = !isM && !isP && !isF;

        const matchesMontaje = isGanttMontajeFilter && isM;
        const matchesProcura = isGanttProcuraFilter && isP;
        const matchesFlete = isGanttFleteFilter && isF;
        const matchesConstruccion = isGanttConstruccionFilter && isC;

        return matchesMontaje || matchesProcura || matchesFlete || matchesConstruccion;
      });
    }

    return list;
  }, [actividades, appliedSelectedRoots, smartFilterActive, smartFilterStart, smartFilterEnd, isGanttMontajeFilter, isGanttProcuraFilter, isGanttFleteFilter, isGanttConstruccionFilter]);
  
  // Estados para reporte de equipos a demanda
  const [eqReportOpen, setEqReportOpen] = React.useState(false);
  const [eqAiOpen, setEqAiOpen] = React.useState(false);
  const [eqAiMessages, setEqAiMessages] = React.useState<{ role: 'user' | 'assistant' | 'system'; content: string }[]>([
    {
      role: 'assistant',
      content: '👋 **¡Hola! Soy tu Asistente de Inteligencia.**\n\nPuedo ayudarte a analizar los equipos industriales de este reporte para identificar frentes de riesgo y optimizar la programación.'
    }
  ]);
  const [eqAiInput, setEqAiInput] = React.useState('');
  const [eqAiSuggestionsOpen, setEqAiSuggestionsOpen] = React.useState(false);
  const [eqAiLoading, setEqAiLoading] = React.useState(false);
  const [eqAiError, setEqAiError] = React.useState<string | null>(null);
  const [ganttPorContratarOpen, setGanttPorContratarOpen] = React.useState(true);
  const [eqSearchQuery, setEqSearchQuery] = React.useState('');
  const [eqSubCFilter, setEqSubCFilter] = React.useState('all');
  const [eqTipoFilter, setEqTipoFilter] = React.useState('all');
  const [copiedAlert, setCopiedAlert] = React.useState(false);
  const [copiedGantt, setCopiedGantt] = React.useState(false);
  const [isExportingGanttPdf, setIsExportingGanttPdf] = React.useState(false);

  const handleExportGanttPdf = async () => {
    try {
      setIsExportingGanttPdf(true);
      setIsSmartFilterOpen(false);
      setIsBlStartFilterOpen(false);
      setIsBlFinishFilterOpen(false);
      setIsGanttPAcDropdownOpen(false);
      setIsPythonMenuOpen(false);
      await exportGanttToPdfA3('gantt-card-container');
    } catch (err) {
      console.error('Error al exportar GANTT a PDF:', err);
    } finally {
      setIsExportingGanttPdf(false);
    }
  };
  const [reportTab, setReportTab] = React.useState<'table' | 'text'>('table');
  const [expandedReportWbs, setExpandedReportWbs] = React.useState<Record<string, boolean>>({});
  const [expandedReportScap, setExpandedReportScap] = React.useState<Record<string, boolean>>({});
  const [expandedReportSubc, setExpandedReportSubc] = React.useState<Record<string, boolean>>({});
  const [collapsedGroups, setCollapsedGroups] = React.useState<Record<string, boolean>>({
    'Por Contratar': true,
    'Contratados': true
  });

  const updatePopupCoords = () => {
    if (searchRef.current) {
      const rect = searchRef.current.getBoundingClientRect();
      setPopupCoords({
        top: rect.bottom,
        left: rect.left,
        width: rect.width
      });
    }
  };

  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
        const portalEl = document.getElementById('gantt-smart-search-portal');
        if (portalEl && portalEl.contains(event.target as Node)) {
          return;
        }
        setIsSearchPopupOpen(false);
      }

      if (blStartFilterRef.current && !blStartFilterRef.current.contains(event.target as Node)) {
        setIsBlStartFilterOpen(false);
      }

      if (blFinishFilterRef.current && !blFinishFilterRef.current.contains(event.target as Node)) {
        setIsBlFinishFilterOpen(false);
      }

      if (smartFilterRef.current && !smartFilterRef.current.contains(event.target as Node)) {
        setIsSmartFilterOpen(false);
      }

      if (pythonMenuRef.current && !pythonMenuRef.current.contains(event.target as Node)) {
        setIsPythonMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  React.useEffect(() => {
    if (isSearchPopupOpen) {
      updatePopupCoords();
      window.addEventListener('resize', updatePopupCoords);
      window.addEventListener('scroll', updatePopupCoords, true);
    }
    return () => {
      window.removeEventListener('resize', updatePopupCoords);
      window.removeEventListener('scroll', updatePopupCoords, true);
    };
  }, [isSearchPopupOpen]);

  // Tarjetas «Estado de Actividades» y «Tipología» → visor de T₃ (decisión del 10-dic-2026):
  // las partidas que cuenta la tarjeta elegida, enlazadas por Activity ID (= task_code del XER)
  const idsTarjetas = React.useMemo(() => {
    const hay = [ganttStatus, ganttFloat, ganttTipo].some(v => v && v !== 'all');
    if (!hay) return null;
    const lista = filtrarTipo(filtrarEstadoHolgura(hojasTarjetas(filteredActividadesForStats), ganttStatus, ganttFloat), ganttTipo);
    const ids = new Set<string>();
    for (const a of lista) { const id = String(a.activityId ?? '').trim(); if (id) ids.add(id); }
    return ids;
  }, [filteredActividadesForStats, ganttStatus, ganttFloat, ganttTipo]);
  const etiquetaFiltroTarjetas = etiquetaTarjetas(ganttStatus, ganttFloat, ganttTipo);

  const getUniqueValues = (field: 'cap' | 'scap' | 'subcontratista' | 'pac') => {
    const valuesSet = new Set<string>();
    
    // Filtramos las actividades según la tipología seleccionada antes de extraer los valores únicos
    let filteredList = actividades;
    if (tipologiaSeleccionada) {
      filteredList = actividades.filter(a => a.tipo === tipologiaSeleccionada);
    } else if (filterTipologia && filterTipologia !== 'all') {
      filteredList = actividades.filter(a => a.tipo === filterTipologia);
    }

    if (ganttTipo && ganttTipo !== 'all') {
      const allowedTipos = ganttTipo.split(',');
      filteredList = filteredList.filter(a => allowedTipos.includes(a.tipo));
    }

    filteredList.forEach(a => {
      let val = '';
      if (field === 'cap') val = a.cap;
      else if (field === 'scap') val = a.scap;
      else if (field === 'subcontratista') val = a.subcontratista || a.subC;
      else if (field === 'pac') val = a.pAc;

      if (val && typeof val === 'string' && val.trim() !== '') {
        valuesSet.add(val.trim());
      }
    });
    return Array.from(valuesSet).sort((a, b) => a.localeCompare(b));
  };

  // Gemini state hooks
  const [isAnalyzing, setIsAnalyzing] = React.useState(false);
  const [analysisResult, setAnalysisResult] = React.useState<string | null>(null);
  const [aiError, setAiError] = React.useState<string | null>(null);
  const [customQuestion, setCustomQuestion] = React.useState('');

  React.useEffect(() => {
    if (isGanttAIPanelOpen && !analysisResult && !isAnalyzing) {
      runGeminiAnalysis();
    }
  }, [isGanttAIPanelOpen]);

  const runGeminiAnalysis = async (specificPrompt?: string) => {
    setIsAnalyzing(true);
    setAiError(null);
    try {
      const statsPayload = {
        total: actividades.length,
        completed: actividades.filter(a => a.p6 === 'Completed' || a.status === 'Completed').length,
        started: actividades.filter(a => a.p6 === 'In Progress' || a.status === 'In Progress').length,
        notStarted: actividades.filter(a => a.p6 === 'Not Started' || a.status === 'Not Started').length,
        delayed: actividades.filter(a => a.estaAtrasadoCronograma || a.retraso > 0).length,
        pctCompleted: Math.round((actividades.filter(a => a.p6 === 'Completed').length / (actividades.length || 1)) * 100),
      };

      // Select representatives - especially delayed WBS items
      const delayed = actividades.filter(a => a.estaAtrasadoCronograma || a.totalFloat < 0);
      const sample = (delayed.length > 0 ? delayed : actividades)
        .slice(0, 45)
        .map(a => ({
          wbs: a.wbs,
          descripcion: a.descripcion,
          duracion: a.duracion,
          p6: a.p6 || a.status || 'Not Started',
          totalFloat: a.totalFloat,
          diasAtrasoMaximo: a.diasAtrasoMaximo || 0,
        }));

      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          stats: statsPayload,
          sampleActivities: sample,
          customPrompt: specificPrompt || null
        })
      });

      const data = await res.json();
      if (!res.ok) {
        if (data.error === 'API_KEY_MISSING') {
          setAiError(data.message);
        } else {
          setAiError(data.message || 'Error al comunicarse con el servidor AI.');
        }
      } else {
        setAnalysisResult(data.analysis);
      }
    } catch (err: any) {
      console.error(err);
      setAiError(err.message || 'Hubo un problema al procesar la solicitud con la IA.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const parseBoldAndItalic = (str: string) => {
    const parts: React.ReactNode[] = [];
    let currentStr = str;
    let key = 0;
    
    while (currentStr.includes('**')) {
      const startIndex = currentStr.indexOf('**');
      const endIndex = currentStr.indexOf('**', startIndex + 2);
      if (endIndex === -1) break;
      
      // Text before bold
      if (startIndex > 0) {
        parts.push(<span key={key++}>{currentStr.substring(0, startIndex)}</span>);
      }
      // Bold text
      parts.push(
        <strong key={key++} className="font-extrabold text-indigo-200">
          {currentStr.substring(startIndex + 2, endIndex)}
        </strong>
      );
      currentStr = currentStr.substring(endIndex + 2);
    }
    
    if (currentStr) {
      parts.push(<span key={key++}>{currentStr}</span>);
    }
    
    return parts.length > 0 ? parts : str;
  };

  const renderMarkdown = (text: string | null) => {
    if (!text) return null;
    
    const lines = text.split('\n');
    return lines.map((line, idx) => {
      // Headers
      if (line.startsWith('### ')) {
        return <h4 key={idx} className="text-xs font-bold text-indigo-300 mt-4 mb-2 border-b border-indigo-950/40 pb-1 flex items-center gap-1.5"><Sparkles className="w-3.5 h-3.5 text-indigo-400" /> {line.replace('### ', '')}</h4>;
      }
      if (line.startsWith('## ')) {
        return <h3 key={idx} className="text-sm font-black text-white mt-5 mb-2.5 flex items-center gap-2 border-b border-indigo-500/30 pb-1"><Brain className="w-4 h-4 text-indigo-400" /> {line.replace('## ', '')}</h3>;
      }
      if (line.startsWith('# ')) {
        return <h2 key={idx} className="text-base font-black text-indigo-100 mt-6 mb-3 tracking-tight">{line.replace('# ', '')}</h2>;
      }
      
      // Unordered lists
      if (line.startsWith('- ') || line.startsWith('* ')) {
        const content = line.substring(2);
        return (
          <li key={idx} className="ml-4 list-disc text-slate-300 text-xs mb-1.5 leading-relaxed">
            {parseBoldAndItalic(content)}
          </li>
        );
      }

      // Ordered lists
      const orderedMatch = line.match(/^(\d+)\.\s(.*)/);
      if (orderedMatch) {
        const num = orderedMatch[1];
        const content = orderedMatch[2];
        return (
          <div key={idx} className="flex gap-2 ml-2 mb-2 text-xs leading-relaxed text-slate-300">
            <span className="font-extrabold text-indigo-400 font-mono">{num}.</span>
            <span className="flex-1">{parseBoldAndItalic(content)}</span>
          </div>
        );
      }
      
      // Empty lines
      if (!line.trim()) return <div key={idx} className="h-2" />;
      
      // Simple paragraph
      return <p key={idx} className="text-xs text-slate-300 leading-relaxed mb-2">{parseBoldAndItalic(line)}</p>;
    });
  };

  React.useEffect(() => {
    setShowAllKpi(false);
  }, [kpiSelected]);

  const { maps, minNivel } = React.useMemo(() => {
    const nonLeaves = actividades.filter(a => !a.esItemHoja);
    const subPartidasByParentWbs = new Map<string, any[]>();
    const leavesByParentWbs = new Map<string, any[]>();

    const cleanWbs = (w: string) => (w || '').replace(/^p\d*\.?/, '');

    // 1. Map clean-to-original for fast closest parent finding
    const nonLeavesCleaned = nonLeaves.map(p => ({
      original: p,
      clean: cleanWbs(p.wbs)
    }));

    // 2. Group sub-partidas by closest parent WBS using cleaned values to prevent prefix mismatches
    nonLeaves.forEach(a => {
      const childClean = cleanWbs(a.wbs);
      if (!childClean) return;

      let bestParent: any = null;
      let bestParentCleanLength = -1;

      nonLeavesCleaned.forEach(parentObj => {
        const parentClean = parentObj.clean;
        // The parent must be strictly shorter than the child to be a parent,
        // and the child must start with the parent's clean path followed by a dot.
        if (parentClean.length < childClean.length && childClean.startsWith(parentClean + '.')) {
          if (parentClean.length > bestParentCleanLength) {
            bestParentCleanLength = parentClean.length;
            bestParent = parentObj.original;
          }
        }
      });

      if (bestParent) {
        const pWbs = bestParent.wbs;
        if (!subPartidasByParentWbs.has(pWbs)) {
          subPartidasByParentWbs.set(pWbs, []);
        }
        subPartidasByParentWbs.get(pWbs)!.push(a);
      }
    });

    // 3. Find closest parent for each leaf activity
    actividades.forEach(a => {
      if (a.esItemHoja) {
        const leafClean = cleanWbs(a.wbs);
        if (!leafClean) return;

        let bestParent: any = null;
        let bestParentCleanLength = -1;

        nonLeavesCleaned.forEach(parentObj => {
          const parentClean = parentObj.clean;
          const isParent = leafClean === parentClean || leafClean.startsWith(parentClean + '.');
          if (isParent) {
            if (parentClean.length > bestParentCleanLength) {
              bestParentCleanLength = parentClean.length;
              bestParent = parentObj.original;
            }
          }
        });

        if (bestParent) {
          const pWbs = bestParent.wbs;
          if (!leavesByParentWbs.has(pWbs)) {
            leavesByParentWbs.set(pWbs, []);
          }
          leavesByParentWbs.get(pWbs)!.push(a);
        }
      }
    });

    const calculatedMinNivel = nonLeaves.length > 0 ? Math.min(...nonLeaves.map(a => a.nivel)) : 1;

    return {
      maps: {
        subPartidasByParentWbs,
        leavesByParentWbs
      },
      minNivel: calculatedMinNivel
    };
  }, [actividades]);

  // All automatic Gantt expansion logic has been removed to keep the chart collapsed by default.
  // The user will expand and collapse sections manually as needed.

  if (!statsCronograma) return null;

  const tipologiasDisponibles = [
    '01.Preliminares',
    '02.Obra Civil',
    '03.Equipo Mecanico',
    '04.Equipo Electrico',
    '05.Instrumentacion y Control',
    '06.Climatizacion',
    '07.Tuberia',
    '09.Obra Arquitectonica',
    '10.PMA',
    '11.Puesta en Marcha'
  ];

  const ROW_H = 26;
  const COL_W = ganttZoom === 'month' ? 50 : 84;
  const isValidDate = (d: any) => d instanceof Date && !isNaN(d.getTime());

  const fmtShort = (d: Date | null) => {
    if (!isValidDate(d) || !d) return '—';
    const mm = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'][d.getMonth()];
    return `${String(d.getDate()).padStart(2, '0')}-${mm}-${String(d.getFullYear()).slice(2)}`;
  };

  const normalize = (wbs: string) => wbs.replace(/^p\d{4}\./, 'p.');

  // Render tree item
  const renderActividadItem = (item: any): React.ReactNode => {
    let hasChildren = false;
    let tieneSubPartidas = false;
    let tieneItems = false;
    
    let subPartidasList: any[] = [];
    let leafItemsList: any[] = [];

    if (!item.esItemHoja) {
      const parentWbs = item.wbs || '';
      subPartidasList = maps.subPartidasByParentWbs.get(parentWbs) || [];

      const rawLeafItems = maps.leavesByParentWbs.get(parentWbs) || [];
      if (tipologiaSeleccionada) {
        leafItemsList = rawLeafItems.filter(a => a.tipo === tipologiaSeleccionada);
      } else {
        leafItemsList = rawLeafItems;
      }

      tieneSubPartidas = subPartidasList.length > 0;
      tieneItems = leafItemsList.length > 0;
      hasChildren = tieneSubPartidas || tieneItems;
    }
    
    const isExpanded = expandedItems.has(item.id);
    const avance = calcularAvance(item);
    const indentLevel = (item.nivel - 1) * 4;
    const valoresReales = calcularValoresReales(item);
    
    let rowBg = '';
    if (!item.esItemHoja) {
      const level = item.nivel;
      if (level <= 1) {
        rowBg = 'bg-slate-200/90 border-l-[6px] border-slate-700 font-extrabold text-slate-900';
      } else if (level === 2) {
        rowBg = 'bg-blue-100/60 border-l-4 border-blue-600 font-bold text-blue-900';
      } else if (level === 3) {
        rowBg = 'bg-amber-50 border-l-4 border-amber-500 font-bold text-amber-900';
      } else if (level === 4) {
        rowBg = 'bg-emerald-50/70 border-l-4 border-emerald-500 font-bold text-emerald-950';
      } else if (level === 5) {
        rowBg = 'bg-sky-50 border-l-4 border-sky-500 font-semibold text-sky-900';
      } else if (level === 6) {
        rowBg = 'bg-purple-50 border-l-4 border-purple-400 font-semibold text-purple-900';
      } else {
        rowBg = 'bg-rose-50 border-l-4 border-rose-400 font-semibold text-rose-900';
      }
    } else {
      rowBg = 'bg-white hover:bg-gray-50';
    }

    return (
      <div key={item.id} className="border-b border-gray-100">
        <div
          className={`flex items-center py-3 px-4 cursor-pointer transition-colors ${rowBg}`}
          style={{ paddingLeft: `${8 + indentLevel}px` }}
          onClick={() => {
            if (hasChildren) toggleExpand(item.id);
          }}
        >
          <div className="flex-shrink-0 w-6">
            {hasChildren && (
              isExpanded ? 
                <ChevronDown className="w-4 h-4 text-gray-500" /> : 
                <ChevronRight className="w-4 h-4 text-gray-500" />
            )}
          </div>
          
          <div className="flex-1 grid gap-3 items-center" style={{ gridTemplateColumns: '80px 2fr 1.4fr 1.4fr 1.4fr 1.6fr 1.2fr 90px' }}>
            <div className="text-xs text-gray-600 font-mono text-center">{item.activityId || ''}</div>
            <div>
              <div className="flex items-center gap-2">
                {!item.esItemHoja && (
                  <div className="text-xs text-blue-600 font-mono bg-blue-50 px-2 py-0.5 rounded border border-blue-200">{item.wbs}</div>
                )}
                <div className={`${!item.esItemHoja ? 'font-bold' : ''} text-sm flex-1`}>{item.descripcion}</div>
              </div>
            </div>
            
            <div className="text-center font-semibold">{valoresReales.venta.toLocaleString('en-US', { minimumFractionDigits: 2 })}</div>
            <div className="text-center text-blue-700 font-semibold">{valoresReales.ventaPlan.toLocaleString('en-US', { minimumFractionDigits: 2 })}</div>
            <div className="text-center text-green-700 font-semibold">{valoresReales.ventaEjecutada.toLocaleString('en-US', { minimumFractionDigits: 2 })}</div>
            
            <div className="text-center">
              <div className="flex items-center justify-center gap-1">
                <div className="text-sm font-semibold">{avance}%</div>
                <div className="w-12 h-2 bg-gray-200 rounded-full overflow-hidden">
                  <div className={`h-full ${avance >= 100 ? 'bg-green-500' : avance >= 75 ? 'bg-blue-500' : 'bg-red-500'}`} style={{ width: `${Math.min(avance, 100)}%` }} />
                </div>
              </div>
            </div>
            
            <div className="text-center">
              <div className={`text-sm font-semibold ${valoresReales.saldo < 0 ? 'text-red-600' : 'text-green-700'}`}>
                {valoresReales.saldo < 0 ? `(${Math.abs(valoresReales.saldo).toLocaleString('en-US', { minimumFractionDigits: 2 })})` : `${valoresReales.saldo.toLocaleString('en-US', { minimumFractionDigits: 2 })}`}
              </div>
            </div>
            <div className="text-center font-semibold text-gray-500">-</div>
          </div>
        </div>

        {hasChildren && isExpanded && (
          <div>
            {leafItemsList.map(child => renderActividadItem(child))}
            {subPartidasList.map(child => renderActividadItem(child))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* IA Schedule Intel Panel */}
      {isGanttAIPanelOpen && (
        <div className="bg-slate-900 border border-indigo-500/80 rounded-2xl shadow-xl overflow-hidden relative transition-all animate-fade-in">
          {/* Subtle decorative grid background */}
          <div className="absolute inset-0 bg-[linear-gradient(to_right,#1f2937_1px,transparent_1px),linear-gradient(to_bottom,#1f2937_1px,transparent_1px)] bg-[size:4rem_4rem] [mask-image:radial-gradient(ellipse_60%_50%_at_50%_0%,#000_70%,transparent_100%)] opacity-30 pointer-events-none" />
          
          <div className="p-5 relative z-10">
            <div className="flex items-center justify-between flex-wrap gap-4 border-b border-slate-800 pb-4 mb-5">
              <div className="flex items-start gap-4">
                <div className="w-11 h-11 bg-gradient-to-tr from-indigo-600 to-violet-500 rounded-2xl flex items-center justify-center shadow-lg shadow-indigo-500/10 shrink-0">
                  <Sparkles className="w-5.5 h-5.5 text-white" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <span>Asistente de Inteligencia Artificial</span>
                    <span className="text-[9px] font-black uppercase tracking-wider bg-indigo-500/25 border border-indigo-400/40 text-indigo-200 px-2.5 py-0.5 rounded-full">
                      PMI-SP Advisor
                    </span>
                  </h3>
                  <p className="text-xs text-slate-450 max-w-2xl mt-0.5 leading-relaxed">
                    Consulte al motor de IA para auditar la lógica del WBS, analizar holguras totales (Total Float), diagnosticar causas de atraso y generar planes de aceleración de plazos.
                  </p>
                </div>
              </div>

              {setIsGanttAIPanelOpen && (
                <button
                  onClick={() => setIsGanttAIPanelOpen(false)}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 text-slate-300 border border-slate-750 hover:bg-slate-750 hover:text-white text-xs font-bold transition-all active:scale-95 cursor-pointer"
                >
                  ✕ Cerrar Inteligencia
                </button>
              )}
            </div>

            {/* Presets and Chat entry */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Left panel: Prompts and Inputs */}
              <div className="lg:col-span-4 space-y-4">
                <div className="bg-slate-850/60 p-4 rounded-xl border border-slate-800">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-450 block mb-2">
                    Análisis Rápidos Recomendados
                  </span>
                  <div className="flex flex-col gap-2">
                    {[
                      { label: '🩺 Salud General & Desviaciones', prompt: 'Realiza un diagnóstico completo de salud general del cronograma, reportando tasa de atrasos y WBS críticos.' },
                      { label: '⛓️ Camino Crítico & Holguras', prompt: 'Identifica las actividades con mayor holgura negativa o nula (Total Float = 0) y qué riesgo conllevan para la entrega del hito final.' },
                      { label: '🚀 Estrategias de Aceleración', prompt: 'Brinda recomendaciones concretas de resecuenciación lógica (Fast-Tracking) y crashing de recursos basadas en las actividades más desviadas.' },
                      { label: '📋 Plan de Acción PMI-SP de 3 Pasos', prompt: 'Genera un plan estratégico de acción inmediata paso a paso para regularizar los frentes de trabajo con desfases superiores a los 30 días.' }
                    ].map((preset, index) => (
                      <button
                        key={index}
                        disabled={isAnalyzing}
                        onClick={() => runGeminiAnalysis(preset.prompt)}
                        className="w-full text-left p-2.5 rounded-lg text-slate-200 text-xs bg-slate-805 hover:bg-slate-750 hover:text-white border border-slate-750 font-medium transition-colors disabled:opacity-50 cursor-pointer"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Ask custom container */}
                <div className="bg-slate-850/60 p-4 rounded-xl border border-slate-800">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-450 block mb-2">
                    Consulta Personalizada al Experto
                  </span>
                  <div className="space-y-2">
                    <textarea
                      value={customQuestion}
                      onChange={(e) => setCustomQuestion(e.target.value)}
                      placeholder="Ej. ¿Cómo afectan los atrasos en procura al hito final? ¿Qué WBS tiene menor holgura total?"
                      rows={3}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl p-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent resize-none font-semibold"
                    />
                    <button
                      onClick={() => {
                        if (customQuestion.trim() && !isAnalyzing) {
                          runGeminiAnalysis(customQuestion);
                        }
                      }}
                      disabled={!customQuestion.trim() || isAnalyzing}
                      className="w-full py-2 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-800 disabled:text-slate-500 text-white rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all shadow-mini cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Consultar Asesor AI
                    </button>
                  </div>
                </div>
              </div>

              {/* Right panel: Analysis Output */}
              <div className="lg:col-span-8 flex flex-col min-h-64 bg-slate-950 p-5 rounded-2xl border border-slate-850 justify-between">
                <div>
                  <div className="flex items-center justify-between border-b border-slate-850 pb-2 mb-4">
                    <span className="text-xs font-black text-slate-400 flex items-center gap-2">
                      <Brain className="w-4 h-4 text-indigo-400" />
                      Resultado del Análisis Inteligente
                    </span>
                    {analysisResult && !isAnalyzing && (
                      <button
                        onClick={() => runGeminiAnalysis()}
                        className="text-[10px] uppercase font-black text-indigo-400 hover:text-indigo-300 flex items-center gap-1 transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" /> Re-analizar
                      </button>
                    )}
                  </div>

                  {isAnalyzing ? (
                    <div className="flex flex-col items-center justify-center py-16 text-center animate-fade-in">
                      <div className="relative flex items-center justify-center mb-4">
                        <div className="w-12 h-12 rounded-full border-t-2 border-indigo-500 animate-spin" />
                        <Sparkles className="w-5 h-5 text-indigo-200 absolute animate-pulse" />
                      </div>
                      <h4 className="text-sm font-bold text-white mb-1">Analizando Base de Datos de Planificación...</h4>
                      <p className="text-xs text-slate-405 max-w-sm mx-auto leading-relaxed">
                        Transmitiendo métricas agregadas del WBS, estados de Trakciona T₃ y coeficientes de holgura total al agente de Gemini...
                      </p>
                    </div>
                  ) : aiError ? (
                    <div className="bg-red-950/40 border border-red-500/40 p-4 rounded-xl text-red-200 animate-fade-in">
                      <div className="flex items-start gap-2.5">
                        <AlertCircle className="w-4.5 h-4.5 text-red-400 shrink-0 mt-0.5" />
                        <div>
                          <h4 className="text-xs font-black text-red-100 uppercase tracking-wide">Falta Configuración</h4>
                          <p className="text-xs text-red-300/90 mt-1 leading-relaxed">
                            {aiError}
                          </p>
                          <div className="mt-3 text-[10px] bg-red-900/30 border border-red-800/45 p-2.5 rounded font-mono text-indigo-200">
                            Tip: si el problema persiste, intenta de nuevo en unos minutos.
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : analysisResult ? (
                    <div className="space-y-1 text-slate-200 pr-1 max-h-[420px] overflow-y-auto custom-scrollbar animate-fade-in">
                      {renderMarkdown(analysisResult)}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center py-12 text-center text-slate-400 animate-fade-in">
                      <Brain className="w-10 h-10 text-indigo-500/60 mb-3" />
                      <h4 className="text-xs font-bold text-slate-300">Asesor de Planificación Activo</h4>
                      <p className="text-[11px] text-slate-500 max-w-sm mt-1">
                        Seleccione uno de los análisis rápidos recomendados de la izquierda o formule su propia pregunta respecto a las partidas de este cronograma.
                      </p>
                    </div>
                  )}
                </div>

                <div className="border-t border-slate-900 mt-4 pt-3 flex items-center justify-between text-[10px] text-slate-500 font-bold">
                  <span>CONFORMIDAD PMI STANDARD</span>
                  <span>Active Intelligence</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {kpiSelected && (
        <div className="bg-blue-50 border border-blue-200 text-blue-800 px-4 py-3 rounded-lg flex items-center justify-between text-xs animate-fade-in shadow-mini">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500"></span>
            </span>
            <span className="font-semibold text-blue-900">
              Filtro Activo: El Cronograma Gantt está filtrado mostrando únicamente las actividades correspondientes a: <strong>
              {kpiSelected === 'atrasados' ? 'Items con Atraso' :
               kpiSelected === 'acTotal' ? 'Total Act.' :
               kpiSelected === 'acCompletadas' ? 'Actividades Completadas' :
               kpiSelected === 'acEnCurso' ? 'Actividades en Curso' :
               kpiSelected === 'acNoIniciadas' ? 'Actividades no Iniciadas' :
               kpiSelected === 'acCriticas' ? (hasNegativeGlobalFloat ? `Ruta Crítica (${globalMinFloat}d)` : 'Actividades Críticas (0d)') :
               kpiSelected === 'acSubcriticas' ? 'Actividades Subcríticas (<0d)' :
               kpiSelected === 'acRiesgosas' ? 'Actividades Riesgosas (0-20d)' :
               'Riesgo Crítico'}
              </strong>. El árbol se ha auto-expandido automáticamente.
            </span>
          </div>
          <button
            onClick={() => setKpiSelected(null)}
            className="text-[10px] bg-white text-blue-700 hover:bg-blue-100 px-2.5 py-1 rounded border border-blue-300 transition-colors font-bold uppercase tracking-wider shadow-mini"
          >
            ✕ Limpiar Filtro KPI
          </button>
        </div>
      )}

      {/* Gantt controllers & visualizers */}
      <GanttMetricas
        actividades={filteredActividadesForStats}
        ganttStatus={ganttStatus}
        setGanttStatus={setGanttStatus}
        ganttFloat={ganttFloat}
        setGanttFloat={setGanttFloat}
        setGanttTipo={setGanttTipo}
        setGanttExp={setGanttExp}
        ganttMetricsOpen={ganttMetricsOpen}
        setGanttMetricsOpen={setGanttMetricsOpen}
      />
      <GanttPorContratar
        actividades={filteredActividadesForStats}
        onOpenReport={() => setEqReportOpen(true)}
        isOpen={ganttPorContratarOpen}
        setIsOpen={setGanttPorContratarOpen}
      />
      <GanttTipologia
        actividades={filteredActividadesForStats}
        ganttTipo={ganttTipo}
        setGanttTipo={setGanttTipo}
        setGanttStatus={setGanttStatus}
        ganttStatus={ganttStatus}
        setGanttFloat={setGanttFloat}
        ganttFloat={ganttFloat}
        setGanttExp={setGanttExp}
        ganttTipoOpen={ganttTipoOpen}
        setGanttTipoOpen={setGanttTipoOpen}
      />

      {appliedSelectedRoots.size > 0 && (
        <div className="mb-3 p-3 bg-amber-50/60 border border-amber-200 rounded-xl text-amber-900 text-xs font-bold flex items-center justify-between shadow-mini animate-fade-in">
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 relative">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500"></span>
            </span>
            <span>ℹ️ Los contadores de las tarjetas de arriba están filtrados por las {appliedSelectedRoots.size} partidas seleccionadas en la tabla.</span>
          </div>
          <button 
            onClick={() => {
              setSelectedRoots(new Set());
              setAppliedSelectedRoots(new Set());
            }} 
            className="text-[10px] bg-white hover:bg-amber-100 text-amber-800 px-2 py-0.5 rounded-lg border border-amber-300 font-extrabold transition-all ml-4"
          >
            Quitar Filtro
          </button>
        </div>
      )}

      {/* Visor de T₃ (decisión del 10-dic-2026): sustituye al Gantt del Master; jerarquía WBS de T₃ con Start / Finish y barras */}
      <React.Suspense fallback={<div className="h-40 flex items-center justify-center text-[12px] text-slate-500 bg-white border border-slate-200 rounded-xl mb-4">Cargando el visor de T₃…</div>}>
        <VisorGanttT3 filtroIds={idsTarjetas} etiquetaFiltro={etiquetaFiltroTarjetas}
          onQuitarFiltro={() => { setGanttStatus('all'); setGanttFloat('all'); setGanttTipo('all'); }} />
      </React.Suspense>

      {/* Reporte de Atrasos Card */}
      {kpiSelected === 'atrasados' && (() => {
        const delayedHojas = actividades.filter(a => {
          if (!a.esItemHoja) return false;
          if (!a.estaAtrasadoCronograma) return false;
          if (!a.start || isNaN(a.start.getTime())) return false;
          // Exclude procura activities
          if (a.descripcion && a.descripcion.trim().toLowerCase().startsWith('procura')) return false;
          return true;
        });

        // Group by Year and then by Month
        const groupedByYearAndMonth: Record<string, Record<string, any[]>> = {};
        delayedHojas.forEach(a => {
          const yyyy = String(a.start!.getFullYear());
          const mm = String(a.start!.getMonth() + 1).padStart(2, '0');
          if (!groupedByYearAndMonth[yyyy]) {
            groupedByYearAndMonth[yyyy] = {};
          }
          if (!groupedByYearAndMonth[yyyy][mm]) {
            groupedByYearAndMonth[yyyy][mm] = [];
          }
          groupedByYearAndMonth[yyyy][mm].push(a);
        });

        const sortedYears = Object.keys(groupedByYearAndMonth).sort();

        const getMonthNameES = (mmStr: string) => {
          const months = [
            'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
            'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
          ];
          const idx = parseInt(mmStr, 10) - 1;
          return months[idx];
        };

        const toggleYear = (yr: string) => {
          setCollapsedYears(prev => {
            const current = prev[yr] !== false; // if undefined, it is collapsed (true)
            return {
              ...prev,
              [yr]: !current
            };
          });
        };

        const toggleMonth = (mKey: string) => {
          setCollapsedMonths(prev => {
            const current = prev[mKey] !== false; // if undefined, it is collapsed (true)
            return {
              ...prev,
              [mKey]: !current
            };
          });
        };

        const fmtDateString = (d: Date | null | undefined) => {
          if (!d) return '—';
          const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
          const dd = String(d.getDate()).padStart(2, '0');
          const mm = months[d.getMonth()];
          const yy = String(d.getFullYear()).slice(2);
          return `${dd}-${mm}-${yy}`;
        };

        return (
          <div className="bg-white rounded-2xl shadow-sm border border-red-300 overflow-hidden animate-fade-in mt-2">
            <div className="bg-gradient-to-r from-red-50 to-orange-50 px-5 py-4 border-b border-red-200 flex justify-between items-center">
              <div>
                <h3 className="font-bold text-sm text-red-950 flex items-center gap-2">
                  <span className="flex h-2.5 w-2.5 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-600"></span>
                  </span>
                  📋 Reporte de Atrasos
                </h3>

              </div>
              <span className="text-[10px] bg-red-100 text-red-800 px-2.5 py-1 rounded-full font-black uppercase tracking-wider">
                {delayedHojas.length} Items Atrasados
              </span>
            </div>

            <div className="p-4 space-y-4">
              {sortedYears.length === 0 ? (
                <div className="p-8 text-center text-xs text-gray-500 font-semibold bg-gray-50 rounded-xl">
                  No se registran actividades con atraso para mostrar.
                </div>
              ) : (
                sortedYears.map(year => {
                  const monthsObj = groupedByYearAndMonth[year];
                  const sortedMonths = Object.keys(monthsObj).sort();
                  const totalYearItems = Object.values(monthsObj).reduce((sum, list) => sum + list.length, 0);
                  const isYearCollapsed = collapsedYears[year] !== false;

                  return (
                    <div key={year} className="border border-slate-200 rounded-xl overflow-hidden shadow-mini bg-white">
                      {/* Cabecera del Año */}
                      <div
                        onClick={() => toggleYear(year)}
                        className="flex items-center justify-between px-4 py-3 bg-gradient-to-r from-slate-50 to-slate-100/80 hover:bg-slate-100 cursor-pointer select-none border-b border-slate-200 transition-colors"
                      >
                        <div className="flex items-center gap-2">
                          {isYearCollapsed ? (
                            <ChevronRight className="w-5 h-5 text-slate-500" />
                          ) : (
                            <ChevronDown className="w-5 h-5 text-slate-600" />
                          )}
                          <span className="font-extrabold text-xs text-slate-800 tracking-wider">
                            AÑO {year}
                          </span>
                          <span className="text-[10pt] bg-slate-200/80 text-slate-700 px-2.5 py-0.5 rounded-full font-black">
                            {totalYearItems} {totalYearItems === 1 ? 'actividad' : 'actividades'}
                          </span>
                        </div>
                      </div>

                      {/* Meses correspondientes al año */}
                      {!isYearCollapsed && (
                        <div className="p-3 space-y-3 bg-slate-50/40">
                          {sortedMonths.map(month => {
                            const monthKey = `${year}-${month}`;
                            const items = monthsObj[month];
                            const label = `${getMonthNameES(month)} ${year}`;
                            const isMonthCollapsed = collapsedMonths[monthKey] !== false;

                            return (
                              <div key={monthKey} className="border rounded-xl bg-white overflow-hidden transition-all shadow-mini border-slate-200">
                                {/* Cabecera del Mes */}
                                <div
                                  onClick={() => toggleMonth(monthKey)}
                                  className="flex items-center justify-between px-4 py-2.5 bg-slate-50 hover:bg-slate-100 cursor-pointer select-none border-b border-slate-100"
                                >
                                  <div className="flex items-center gap-2">
                                    {isMonthCollapsed ? (
                                      <ChevronRight className="w-4 h-4 text-slate-500" />
                                    ) : (
                                      <ChevronDown className="w-4 h-4 text-slate-600" />
                                    )}
                                    <span className="font-bold text-[11px] text-slate-700 uppercase tracking-wide">
                                      {label}
                                    </span>
                                    <span className="text-[9px] bg-white border border-slate-200 text-slate-600 px-2 py-0.5 rounded-full font-bold">
                                      {items.length} {items.length === 1 ? 'actividad' : 'actividades'}
                                    </span>
                                  </div>
                                </div>

                                {/* Tabla de Actividades para este Mes */}
                                {!isMonthCollapsed && (
                                  <div className="overflow-x-auto">
                                    <table className="w-full text-left text-xs text-slate-700 table-auto border-collapse">
                                      <thead>
                                        <tr className="bg-slate-100 border-b border-slate-200 text-[9.5px] font-black uppercase text-slate-500 tracking-wider">
                                          <th className="px-4 py-2.5" style={{ width: '130px' }}>ID Actividad</th>
                                          <th className="px-4 py-2.5">Descripción de la Actividad</th>
                                          <th className="px-4 py-2.5 text-center" style={{ width: '110px' }}>Prog. Inicio</th>
                                          <th className="px-4 py-2.5 text-center" style={{ width: '110px' }}>Prog. Fin</th>
                                          <th className="px-4 py-2.5 text-center" style={{ width: '100px' }}>Estado</th>
                                          <th className="px-4 py-2.5 text-center" style={{ width: '90px' }}>% Avance (AT)</th>
                                          <th className="px-4 py-2.5 text-right pr-6" style={{ width: '100px' }}>Atraso (Días)</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100 bg-white font-sans">
                                        {items.map(item => {
                                          const statusBg = {
                                            'Completed': 'bg-green-100 text-green-800 border-green-200',
                                            'In Progress': 'bg-blue-100 text-blue-800 border-blue-200',
                                            'Not Started': 'bg-gray-100 text-gray-500 border-gray-200'
                                          }[item.p6Status] || 'bg-orange-100 text-orange-700 border-orange-200';

                                          const statusLbl = {
                                            'Completed': 'Completado',
                                            'In Progress': 'En Curso',
                                            'Not Started': 'No inic.'
                                          }[item.p6Status] || item.p6Status || '—';

                                          const showProgress = item.p6Status === 'In Progress' || item.p6Status === 'Completed';
                                          const progressVal = item.avanceAT !== null && item.avanceAT !== undefined
                                            ? `${Math.round(item.avanceAT)}%`
                                            : '0%';

                                          return (
                                            <tr key={item.id} className="hover:bg-slate-50/50 transition-colors">
                                              <td className="px-4 py-3 font-mono text-[10.5px] font-bold text-slate-600">
                                                {item.activityId || item.wbs}
                                              </td>
                                              <td className="px-4 py-3 font-medium text-slate-900 leading-normal" title={item.descripcion}>
                                                {item.descripcion}
                                              </td>
                                              <td className="px-4 py-3 text-center font-mono text-[10px] text-slate-500">
                                                {fmtDateString(item.start)}
                                              </td>
                                              <td className="px-4 py-3 text-center font-mono text-[10px] text-slate-500">
                                                {fmtDateString(item.finish)}
                                              </td>
                                              <td className="px-4 py-3 text-center">
                                                <span className={`inline-block px-2 py-0.5 rounded text-[9px] font-black border uppercase tracking-wider ${statusBg}`}>
                                                  {statusLbl}
                                                </span>
                                              </td>
                                              <td className="px-4 py-3 text-center font-mono text-[10px] font-bold text-slate-700">
                                                {showProgress ? progressVal : '—'}
                                              </td>
                                              <td className="px-4 py-3 text-right pr-6 font-mono text-[10px] font-bold text-red-650">
                                                {item.diasAtrasoMaximo}d
                                              </td>
                                            </tr>
                                          );
                                        })}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        );
      })()}

      {/* Tarjeta Colapsable: Control de Ejecución (Control Semanal PG-004 vs CDO V-) */}
      {!tipologiaSeleccionada && !partidaSeleccionada && (
        <div id="cronograma-control-ejecucion-container" className="w-full -mt-3">
          {renderBottomControl ? (
            <ControlSemanalTabla
              actividades={actividades}
              dataPlanificadoPG004={dataPlanificadoPG004}
              baseVenta={baseVenta}
            />
          ) : (
            <div className="bg-white rounded-xl p-4 border border-slate-200 text-center text-xs text-slate-400 font-medium animate-pulse">
              Cargando tabla de control de ejecución...
            </div>
          )}

      {/* Tarjeta Colapsable: Análisis de Proyecto (Visión por Paquetes SCAP a 4 semanas por Componente) */}
      {!tipologiaSeleccionada && !partidaSeleccionada && (
        <div id="cronograma-analisis-proyecto-container" className="w-full mt-3">
          <AnalisisProyectoCard
            actividades={actividades}
            dataPlanificadoPG004={dataPlanificadoPG004}
            baseVenta={baseVenta}
            fechaCorte={fechaCorteState}
          />
        </div>
      )}

      {/* Partida Seleccionada view detail */}
      {partidaSeleccionada && (
        <div className="bg-white rounded-xl shadow-sm border border-indigo-600 overflow-hidden">
          <div className="bg-blue-50 px-5 py-3 border-b flex justify-between items-center">
            <h3 className="font-bold text-blue-900">{partidaSeleccionada.replace('p.', '')} - Vista Detallada</h3>
            <button onClick={() => setPartidaSeleccionada(null)} className="px-3 py-1.5 bg-blue-600 text-white rounded text-xs font-semibold hover:bg-blue-700 transition-colors">Volver</button>
          </div>
          
          <div className="p-4 border-b flex items-center gap-3">
            <Filter className="w-4 h-4 text-gray-400" />
            <select value={filterLevel} onChange={e => setFilterLevel(e.target.value)} className="border text-xs rounded p-1.5 bg-white">
              <option value="all">Filtro Nivel: Todos</option>
              <option value="2">Nivel 2</option>
              <option value="3">Nivel 3</option>
              <option value="4">Nivel 4</option>
            </select>
            <select value={filterTipologia} onChange={e => setFilterTipologia(e.target.value)} className="border text-xs rounded p-1.5 bg-white">
              <option value="all">Filtro Tipo: Todas</option>
              {tipologiasDisponibles.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>

          <div className="overflow-x-auto text-xs">
            {filteredActividades
              .filter(a => {
                const suf = a.wbs.replace(/^p\d*\.?/, '');
                const nivelUnoItem = suf.split('.')[0];
                const nivelUnoSeleccionado = partidaSeleccionada.replace('p.', '');
                return nivelUnoItem === nivelUnoSeleccionado;
              })
              .map(item => renderActividadItem(item))}
          </div>
        </div>
      )}

      {/* Modal Reporte de Equipos */}
      {eqReportOpen && (() => {
        const cleanWbs = (w: string) => (w || '').replace(/^p\d*\.?/, '').trim();

        // Mapa para resolver la descripción de cada WBS limpia (p.ej. "12.5.1.B.31.29" -> "Celda de medicion principal de 13.8 kv")
        const wbsNameMap: Record<string, string> = {};
        
        const cleanDescription = (desc: string) => {
          if (!desc) return '';
          let cleaned = desc.replace(/procura\s+de\s+/gi, '').trim();
          if (cleaned.length > 0) {
            cleaned = cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
          }
          return cleaned;
        };

        actividades.forEach(a => {
          if (!a.esItemHoja) {
            const cw = cleanWbs(a.wbs);
            if (cw && a.descripcion) {
              wbsNameMap[cw] = cleanDescription(a.descripcion);
            }
          }
        });

        // Completar descripciones de WBS faltantes usando como fallback las partidas/hojas directas
        actividades.forEach(a => {
          const cw = cleanWbs(a.wbs);
          if (cw && !wbsNameMap[cw] && a.descripcion) {
            wbsNameMap[cw] = cleanDescription(a.descripcion);
          }
        });

        const isSubcontratistaValido = (sub: string | null | undefined): boolean => {
          if (!sub) return false;
          const s = sub.trim().toLowerCase();
          if (s === '' || s === 'sin contratista' || s.includes('sin contratista') || s.includes('por contratar') || s.includes('pendiente') || s.includes('sin subcontratista') || s === 'general / sin contratista') {
            return false;
          }
          return true;
        };

        const computeAggregatedMetrics = (itemList: any[]) => {
          let minStart: Date | null = null;
          let maxFinish: Date | null = null;

          const qtyByIdOrig = new Map<string, { qty: number; unit: string }>();
          let noIdOrigCounter = 0;

          itemList.forEach(it => {
            const key = it.idOrig ? String(it.idOrig).trim() : `__no_id_${noIdOrigCounter++}`;
            const qty = (it.cantidadCdo !== undefined && it.cantidadCdo !== null) ? it.cantidadCdo : 0;
            const u = String(it.unidad || it.unit || '').trim();

            const existing = qtyByIdOrig.get(key);
            if (!existing || qty > existing.qty) {
              qtyByIdOrig.set(key, { qty, unit: u });
            }

            if (it.start) {
              const s = new Date(it.start);
              if (!isNaN(s.getTime())) {
                if (!minStart || s < minStart) minStart = s;
              }
            }
            if (it.finish) {
              const f = new Date(it.finish);
              if (!isNaN(f.getTime())) {
                if (!maxFinish || f > maxFinish) maxFinish = f;
              }
            }
          });

          const qtyByUnit = new Map<string, number>();
          qtyByIdOrig.forEach(({ qty, unit }) => {
            qtyByUnit.set(unit, (qtyByUnit.get(unit) || 0) + qty);
          });

          const formatSpanishResumenDate = (dt: Date | null) => {
            if (!dt) return '';
            const day = String(dt.getDate()).padStart(2, '0');
            const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
            const month = months[dt.getMonth()];
            const year = String(dt.getFullYear()).slice(2);
            return `${day}.${month}.${year}`;
          };

          const rangeText = (minStart && maxFinish) ? `${formatSpanishResumenDate(minStart)} a ${formatSpanishResumenDate(maxFinish)}` : '';
          
          const parts: string[] = [];
          qtyByUnit.forEach((totalQty, unit) => {
            if (totalQty > 0) {
              parts.push(`${totalQty.toLocaleString('es-ES')} ${unit || 'u'}`);
            }
          });
          const cantText = parts.length > 0 ? parts.join(', ') : '';

          let totalCant = 0;
          qtyByUnit.forEach(qty => {
            totalCant += qty;
          });

          return { totalCant, cantText, rangeText, minStart, maxFinish };
        };

        const getWbsName = (wbs: string) => {
          const cw = cleanWbs(wbs);
          return wbsNameMap[cw] || cw || 'General / Otros';
        };

        const isEquipmentActivity = (a: any) => {
          if (!a.esItemHoja) return false;

          const scapLower = String(a.scap || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
          const isValvula = scapLower === 'valvulas' || /valvul/i.test(scapLower);

          // Excluir equipos/paquetes con activityId conteniendo 'p6', EXCEPTO para SCAP de válvulas
          const actId = (a.activityId || '').toLowerCase();
          const pId = (a.id || '').toLowerCase();
          if (!isValvula && (actId.includes('p6') || pId.includes('p6'))) {
            return false;
          }

          // Excluir bloque p.D "Actividades pendientes de confirmar por el Ingeniero" (excepto válvulas)
          if (!isValvula) {
            const rawWbs = a.wbs || '';
            const wbs = rawWbs.replace(/^p\d{4}\./, 'p.');
            if (wbs.startsWith('p.D') || wbs.toLowerCase().startsWith('pd')) return false;
          }

          // Excluir actividades de procura (procura, procurement) pero mantener las de "compra" o "adquisición"
          const descLower = (a.descripcion || '').toLowerCase();
          if (
            descLower.startsWith('procura') || 
            descLower.includes('procura') || 
            descLower.includes('procurement')
          ) {
            return false;
          }

          const tipoName = (a.tipo || '').toLowerCase();
          const isElectrico = tipoName.includes('electrico') || tipoName.includes('eléctrico') || tipoName.includes('electrica') || tipoName.includes('eléctrica');
          const isMecanico = tipoName.includes('mecanico') || tipoName.includes('mecánico');
          const isInstrumentacion = tipoName.includes('instrumentacion') || tipoName.includes('instrumentación') || tipoName.includes('control');
          
          if (!isElectrico && !isMecanico && !isInstrumentacion) return false;
          
          const status = (a.p6Status || a.status || '').toLowerCase();
          const isEnCurso = status === 'in progress' || status.includes('curso') || status.includes('progreso');
          const isNoInecido = status === 'not started' || status.includes('iniciado') || status.includes('inicio');
          
          return isEnCurso || isNoInecido;
        };

        const matchesTipo = (it: any) => {
          if (eqTipoFilter === 'all') return true;
          const t = (it.tipo || '').toLowerCase();
          if (eqTipoFilter === 'electrico') {
            return t.includes('electrico') || t.includes('eléctrico') || t.includes('electrica') || t.includes('eléctrica');
          }
          if (eqTipoFilter === 'mecanico') {
            return t.includes('mecanico') || t.includes('mecánico');
          }
          if (eqTipoFilter === 'instrumentacion') {
            return t.includes('instrumentacion') || t.includes('instrumentación') || t.includes('control');
          }
          return true;
        };

        const getUniqueEquipmentKey = (desc: string) => {
          if (!desc) return '';
          let clean = desc.trim();
          
          const separators = [" - ", " – ", " — ", " | ", " : "];
          for (const sep of separators) {
            const parts = clean.split(sep);
            if (parts.length > 1) {
              const firstPart = parts[0].trim();
              if (firstPart.length > 3) {
                clean = firstPart;
                break;
              }
            }
          }

          const prefixesToRemove = [
            /^(suministro y montaje de|suministro y montaje|suministro de|suministro e instalación|suministro e instalacion|instalación de|instalacion de|montaje de|compra de|flete de|adquisicion de|adquisición de|fabricacion de|fabricación de|pruebas de|comisionamiento de)\s+/i
          ];
          for (const rx of prefixesToRemove) {
            clean = clean.replace(rx, '');
          }

          const suffixesToRemove = [
            /\s*[\(\[].*?(compra|fabricación|fabricacion|flete|instalacion|instalación|suministro|montaje|pruebas|fat|adquisición|adquisicion)[\)\]]/i,
            /\s+(compra|fabricación|fabricacion|flete|instalacion|instalación|suministro|montaje|pruebas|fat|adquisición|adquisicion)$/i
          ];
          for (const rx of suffixesToRemove) {
            clean = clean.replace(rx, '');
          }

          return clean.trim();
        };

        const getUniqueEquipmentsList = (actList: any[]) => {
          const map: Record<string, {
            key: string;
            descripcion: string;
            tipo: string;
            subcontratista: string;
            status: string;
            activities: any[];
          }> = {};

          actList.forEach(it => {
            const cw = cleanWbs(it.wbs);
            const key = cw.toLowerCase();
            if (!key) return;

            const subVal = (it.subcontratista || '').trim();
            const validSub = isSubcontratistaValido(subVal) ? subVal : '';

            if (!map[key]) {
              map[key] = {
                key,
                descripcion: getWbsName(it.wbs) || it.descripcion,
                tipo: it.tipo || 'Otros',
                subcontratista: validSub,
                status: 'not started',
                activities: []
              };
            }

            if (validSub && !map[key].subcontratista) {
              map[key].subcontratista = validSub;
            }

            const itemTipo = it.tipo || '';
            if (itemTipo && (!map[key].tipo || map[key].tipo === 'Otros')) {
              map[key].tipo = itemTipo;
            }

            const s = (it.p6Status || it.status || '').toLowerCase();
            if (s === 'in progress' || s.includes('curso') || s.includes('progreso')) {
              map[key].status = 'in progress';
            }

            map[key].activities.push(it);
          });

          return Object.values(map);
        };

        const rawList = actividades.filter(isEquipmentActivity);
        const uniqueRawList = getUniqueEquipmentsList(rawList);

        const countMecanico = uniqueRawList.filter(eq => {
          const t = eq.tipo.toLowerCase();
          return t.includes('mecanico') || t.includes('mecánico');
        }).length;
        const countElectrico = uniqueRawList.filter(eq => {
          const t = eq.tipo.toLowerCase();
          return t.includes('electrico') || t.includes('eléctrico') || t.includes('electrica') || t.includes('eléctrica');
        }).length;
        const countIandC = uniqueRawList.filter(eq => {
          const t = eq.tipo.toLowerCase();
          return t.includes('instrumentacion') || t.includes('instrumentación') || t.includes('control');
        }).length;

        const list = rawList.filter(matchesTipo);

        // Unique subcontractors list for selector
        const allSubCs = Array.from(new Set(
          list
            .map(it => (it.subcontratista || '').trim())
            .filter(isSubcontratistaValido)
        )).sort();

        // Statistics over unique equipments of filtered list
        const uniqueList = getUniqueEquipmentsList(list);
        const totalEquip = uniqueList.length;
        const countContratados = uniqueList.filter(eq => isSubcontratistaValido(eq.subcontratista)).length;
        const countPorContratar = uniqueList.filter(eq => !isSubcontratistaValido(eq.subcontratista)).length;
        const countEnCurso = uniqueList.filter(eq => eq.status === 'in progress').length;
        const countNoIniciado = uniqueList.filter(eq => eq.status !== 'in progress').length;

        // Pendientes por contratar por disciplina (unfiltered by tipologia to stay constant)
        const pendingMecanico = uniqueRawList.filter(eq => {
          if (isSubcontratistaValido(eq.subcontratista)) return false;
          const t = eq.tipo.toLowerCase();
          return t.includes('mecanico') || t.includes('mecánico');
        }).length;
        const pendingElectrico = uniqueRawList.filter(eq => {
          if (isSubcontratistaValido(eq.subcontratista)) return false;
          const t = eq.tipo.toLowerCase();
          return t.includes('electrico') || t.includes('eléctrico') || t.includes('electrica') || t.includes('eléctrica');
        }).length;
        const pendingIandC = uniqueRawList.filter(eq => {
          if (isSubcontratistaValido(eq.subcontratista)) return false;
          const t = eq.tipo.toLowerCase();
          return t.includes('instrumentacion') || t.includes('instrumentación') || t.includes('control');
        }).length;

        const subcMapByWbs: Record<string, string> = {};
        uniqueList.forEach(eq => {
          subcMapByWbs[eq.key] = eq.subcontratista;
        });

        // Grouping
        const grouped: Record<string, any[]> = {
          'Por Contratar': [],
          'Contratados': []
        };
        list.forEach(item => {
          const cwKey = cleanWbs(item.wbs).toLowerCase();
          const resolvedSubC = subcMapByWbs[cwKey] || '';
          const scKey = isSubcontratistaValido(resolvedSubC) ? 'Contratados' : 'Por Contratar';
          grouped[scKey].push(item);
        });

        // Filtering
        const filteredGrouped: Record<string, any[]> = {};
        Object.entries(grouped).forEach(([groupName, items]) => {
          if (eqSubCFilter === 'Por Contratar' && groupName !== 'Por Contratar') return;
          if (eqSubCFilter !== 'all' && eqSubCFilter !== 'Por Contratar' && groupName !== 'Contratados') return;

          const matchedItems = items.filter(it => {
            if (eqSubCFilter !== 'all' && eqSubCFilter !== 'Por Contratar' && eqSubCFilter !== 'Contratados') {
              if ((it.subcontratista || '').trim() !== eqSubCFilter) return false;
            }

            const query = eqSearchQuery.toLowerCase().trim();
            if (!query) return true;
            const wName = getWbsName(it.wbs).toLowerCase();
            const sub = (it.subcontratista || '').toLowerCase();
            return it.descripcion.toLowerCase().includes(query) || 
                   sub.includes(query) || 
                   (it.tipo || '').toLowerCase().includes(query) || 
                   wName.includes(query) || 
                   cleanWbs(it.wbs).toLowerCase().includes(query);
          });

          if (matchedItems.length > 0) {
            filteredGrouped[groupName] = matchedItems;
          }
        });

        const getExpectedPhaseText = (startStr: any, finishStr: any) => {
          const parseDate = (d: any): Date | null => {
            if (d instanceof Date && !isNaN(d.getTime())) return d;
            if (typeof d === 'string') {
              const t = Date.parse(d);
              if (!isNaN(t)) return new Date(t);
            }
            return null;
          };

          const s = parseDate(startStr);
          const f = parseDate(finishStr);
          
          if (!s || !f) {
            return {
              phase: "Fechas no definidas en Trakciona T₃",
              badge: "bg-slate-100 text-slate-600",
              percent: 0,
              colorClass: "text-slate-500",
              phaseKey: "no-dates"
            };
          }

          const refDate = new Date("2026-05-28"); // today's reference date as per environment context
          
          if (refDate < s) {
            const daysToStart = Math.ceil((s.getTime() - refDate.getTime()) / (1000 * 60 * 60 * 24));
            return {
              phase: `Planificación Previa (Inicia en ${daysToStart} días - ${s.toLocaleDateString('es-ES', {day: 'numeric', month: 'short'})})`,
              badge: "bg-blue-50 text-blue-700 border border-blue-200",
              percent: 0,
              colorClass: "text-blue-600 font-semibold",
              phaseKey: "previa"
            };
          }

          if (refDate > f) {
            const daysOverdue = Math.ceil((refDate.getTime() - f.getTime()) / (1000 * 60 * 60 * 24));
            return {
              phase: `Completo / Debería estar entregado (Fin planeado hace ${daysOverdue} días - ${f.toLocaleDateString('es-ES', {day: 'numeric', month: 'short'})})`,
              badge: "bg-emerald-50 text-emerald-700 border border-emerald-200",
              percent: 100,
              colorClass: "text-emerald-600 font-semibold",
              phaseKey: "completado"
            };
          }

          // Today is between start and finish
          const totalDur = f.getTime() - s.getTime();
          const elapsed = refDate.getTime() - s.getTime();
          const ratio = totalDur > 0 ? (elapsed / totalDur) : 0;
          const pct = Math.min(100, Math.max(0, Math.round(ratio * 100)));

          let phaseString = "";
          let badgeClass = "";
          let phaseKey = "";
          if (pct <= 15) {
            phaseString = `Ingeniería Inicial / Aprobación de Planos (Esperado: ${pct}%)`;
            badgeClass = "bg-sky-50 text-sky-700 border border-sky-200";
            phaseKey = "ingenieria";
          } else if (pct <= 40) {
            phaseString = `Procura de Componentes y Suministros (Esperado: ${pct}%)`;
            badgeClass = "bg-indigo-50 text-indigo-700 border border-indigo-200";
            phaseKey = "procura";
          } else if (pct <= 75) {
            phaseString = `Fabricación Activa en Taller (Debería estar fabricado o en fases finales: ${pct}%)`;
            badgeClass = "bg-amber-50 text-amber-700 border border-amber-200";
            phaseKey = "fabricacion";
          } else if (pct <= 90) {
            phaseString = `Ensamble Final y Pruebas FAT de Taller (Esperado: ${pct}%)`;
            badgeClass = "bg-orange-50 text-orange-700 border border-orange-200";
            phaseKey = "pruebas";
          } else {
            phaseString = `Pruebas Finales superadas, Despacho / En Tránsito (Esperado: ${pct}%)`;
            badgeClass = "bg-purple-50 text-purple-700 border border-purple-200";
            phaseKey = "transito";
          }

          return {
            phase: phaseString,
            badge: badgeClass,
            percent: pct,
            colorClass: "text-indigo-650 font-bold",
            phaseKey
          };
        };

        // Plaintext report & Hierarchical HTML/CSV report generator
        let plainTextReport = `======================================================================\n`;
        plainTextReport += `📋 REPORTE DE CONTROL DE EQUIPOS - EVALUACIÓN AL: 28/05/2026\n`;
        plainTextReport += `JERARQUÍA: [Nivel 1: Grupo] ➔ [Nivel 2: Contratista] ➔ [Nivel 3: Paquete] ➔ [Nivel 4: WBS / Equipo]\n`;
        plainTextReport += `(Excluye Actividades de Procura)\n`;
        plainTextReport += `======================================================================\n\n`;

        let htmlRows = ``;
        const csvRows: string[][] = [
          ['Nivel_Jerarquico', 'Jerarquia_Completa', 'Grupo', 'Contratista', 'Paquete_SCAP', 'Codigo_WBS', 'Nombre_WBS', 'Equipos_Unicos', 'Cantidad_Total', 'Unidad', 'Fecha_Inicio', 'Fecha_Fin']
        ];

        Object.entries(filteredGrouped).forEach(([subC, matchedItems]) => {
          const isContratadosReport = subC === 'Contratados';
          const uniqueEqCount = Array.from(new Set(matchedItems.map(it => cleanWbs(it.wbs).toLowerCase()))).length;
          
          const grupoName = subC.toUpperCase();

          // NIVEL 1: GRUPO
          plainTextReport += `[NIVEL 1 - GRUPO] 🏗️ GRUPO: ${grupoName} (${uniqueEqCount} Equipos Únicos)\n`;
          plainTextReport += `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n`;

          htmlRows += `
            <tr style="background: #0f172a; color: #ffffff; font-weight: 800; border-bottom: 2px solid #334155;">
              <td style="padding: 10px 12px; font-size: 11px; background: #1e293b; color: #f59e0b; font-weight: 900; width: 140px; text-transform: uppercase;">NIVEL 1 (GRUPO)</td>
              <td style="padding: 10px 12px; font-size: 13px;">🏗️ GRUPO: ${grupoName} (${uniqueEqCount} Equipos Únicos)</td>
              <td style="padding: 10px 12px; text-align: right; font-weight: 800; font-size: 11px;">—</td>
              <td style="padding: 10px 12px; text-align: center; color: #cbd5e1; font-size: 11px;">—</td>
            </tr>
          `;

          csvRows.push(['Nivel 1 - Grupo', `GRUPO: ${grupoName}`, grupoName, '', '', '', '', String(uniqueEqCount), '', '', '', '']);

          if (isContratadosReport) {
            // Group by actual subcontratista
            const subCGroups: Record<string, any[]> = {};
            matchedItems.forEach(it => {
              const subName = (it.subcontratista || '').trim() || 'General / Sin Contratista';
              if (!subCGroups[subName]) {
                subCGroups[subName] = [];
              }
              subCGroups[subName].push(it);
            });

            Object.entries(subCGroups).forEach(([subName, subItems]) => {
              const subUniqueEqCount = Array.from(new Set(subItems.map(it => cleanWbs(it.wbs).toLowerCase()))).length;
              const subUpper = subName.toUpperCase();

              // NIVEL 2: CONTRATISTA
              plainTextReport += `  │\n`;
              plainTextReport += `  ├─► [NIVEL 2 - CONTRATISTA] 🏭 CONTRATISTA: ${subUpper} (${subUniqueEqCount} Equipos Únicos)\n`;
              plainTextReport += `  │   ----------------------------------------------------------------\n`;

              htmlRows += `
                <tr style="background: #064e3b; color: #ffffff; font-weight: 700; border-bottom: 1px solid #047857;">
                  <td style="padding: 8px 12px 8px 20px; font-size: 10px; background: #065f46; color: #a7f3d0; font-weight: 800; text-transform: uppercase;">NIVEL 2 (CONTRATISTA)</td>
                  <td style="padding: 8px 12px 8px 24px; font-size: 12px;">🏭 CONTRATISTA: ${subUpper} (${subUniqueEqCount} Equipos Únicos)</td>
                  <td style="padding: 8px 12px; text-align: right; font-weight: 700; font-size: 11px;">—</td>
                  <td style="padding: 8px 12px; text-align: center; color: #a7f3d0; font-size: 11px;">—</td>
                </tr>
              `;

              csvRows.push(['Nivel 2 - Contratista', `CONTRATISTA: ${subUpper}`, grupoName, subUpper, '', '', '', String(subUniqueEqCount), '', '', '', '']);

              // Group by Paquete (scap)
              const scapTree: Record<string, any[]> = {};
              subItems.forEach(it => {
                const sc = it.scap || 'General / Sin SCAP';
                if (!scapTree[sc]) {
                  scapTree[sc] = [];
                }
                scapTree[sc].push(it);
              });

              Object.entries(scapTree).forEach(([scapName, scapItems]) => {
                const scapUniqueEqCount = Array.from(new Set(scapItems.map(it => cleanWbs(it.wbs).toLowerCase()))).length;
                const scapUpper = scapName.toUpperCase();

                // NIVEL 3: PAQUETE
                plainTextReport += `  │   │\n`;
                plainTextReport += `  │   ├──► [NIVEL 3 - PAQUETE] 🔷 PAQUETE / SCAP: ${scapUpper} (${scapUniqueEqCount} Equipos Únicos)\n`;

                htmlRows += `
                  <tr style="background: #eff6ff; color: #1e40af; font-weight: 700; border-bottom: 1px solid #bfdbfe;">
                    <td style="padding: 7px 12px 7px 32px; font-size: 10px; background: #dbeafe; color: #1d4ed8; font-weight: 800; text-transform: uppercase;">NIVEL 3 (PAQUETE)</td>
                    <td style="padding: 7px 12px 7px 36px; font-size: 11.5px;">🔷 PAQUETE / SCAP: ${scapUpper} (${scapUniqueEqCount} Equipos Únicos)</td>
                    <td style="padding: 7px 12px; text-align: right; font-weight: 700; font-size: 11px;">—</td>
                    <td style="padding: 7px 12px; text-align: center; color: #1d4ed8; font-size: 11px;">—</td>
                  </tr>
                `;

                csvRows.push(['Nivel 3 - Paquete', `PAQUETE: ${scapUpper}`, grupoName, subUpper, scapUpper, '', '', String(scapUniqueEqCount), '', '', '', '']);

                // Agrupado interno por WBS limpia
                const wbsTree: Record<string, { wbsName: string; items: any[] }> = {};
                scapItems.forEach(it => {
                  const cw = cleanWbs(it.wbs);
                  const wName = getWbsName(it.wbs);
                  if (!wbsTree[cw]) {
                    wbsTree[cw] = { wbsName: wName, items: [] };
                  }
                  wbsTree[cw].items.push(it);
                });

                Object.entries(wbsTree).forEach(([cwKey, val]) => {
                  const uniqueIdOrigs = Array.from(new Set(val.items.map(it => it.idOrig).filter(Boolean)));
                  const wbsUniqueEqCount = uniqueIdOrigs.length > 0 ? uniqueIdOrigs.length : 1;

                  let totalCant = 0;
                  const units = new Set<string>();
                  let minStart: Date | null = null;
                  let maxFinish: Date | null = null;

                  const qtyByIdOrig = new Map<string, number>();
                  let noIdOrigCounter = 0;

                  val.items.forEach(it => {
                    const key = it.idOrig ? String(it.idOrig).trim() : `__no_id_${noIdOrigCounter++}`;
                    const qty = (it.cantidadCdo !== undefined && it.cantidadCdo !== null) ? it.cantidadCdo : 0;
                    const existing = qtyByIdOrig.get(key) || 0;
                    if (qty > existing) {
                      qtyByIdOrig.set(key, qty);
                    }
                    const u = it.unidad || it.unit;
                    if (u) {
                      units.add(String(u).trim());
                    }
                    if (it.start) {
                      const s = new Date(it.start);
                      if (!isNaN(s.getTime())) {
                        if (!minStart || s < minStart) minStart = s;
                      }
                    }
                    if (it.finish) {
                      const f = new Date(it.finish);
                      if (!isNaN(f.getTime())) {
                        if (!maxFinish || f > maxFinish) maxFinish = f;
                      }
                    }
                  });

                  qtyByIdOrig.forEach(qty => {
                    totalCant += qty;
                  });

                  const formatSpanishResumenDate = (dt: Date | null) => {
                    if (!dt) return '';
                    const day = String(dt.getDate()).padStart(2, '0');
                    const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
                    const month = months[dt.getMonth()];
                    const year = String(dt.getFullYear()).slice(2);
                    return `${day}.${month}.${year}`;
                  };

                  const rangeText = (minStart && maxFinish) ? `${formatSpanishResumenDate(minStart)} a ${formatSpanishResumenDate(maxFinish)}` : '—';
                  const unitStr = units.size > 0 ? Array.from(units).join(', ') : 'glb';
                  const cantText = totalCant > 0 ? `${totalCant.toLocaleString('es-ES')} ${unitStr}`.trim() : '—';

                  // NIVEL 4: WBS / EQUIPO
                  plainTextReport += `  │   │   │\n`;
                  plainTextReport += `  │   │   └──► [NIVEL 4 - WBS / EQUIPO] 📦 WBS: ${val.wbsName.toUpperCase()} (Código WBS: ${cwKey}) (${wbsUniqueEqCount} Equipos)\n`;
                  if (cantText !== '—' || rangeText !== '—') {
                    plainTextReport += `  │   │          • Cantidad Total: ${cantText} | Programación: ${rangeText}\n`;
                  }

                  htmlRows += `
                    <tr style="background: #ffffff; color: #1e293b; border-bottom: 1px solid #e2e8f0;">
                      <td style="padding: 6px 12px 6px 44px; font-size: 10px; color: #64748b; font-weight: 700; text-transform: uppercase;">NIVEL 4 (WBS)</td>
                      <td style="padding: 6px 12px 6px 48px; font-size: 11px;">📦 <strong>${val.wbsName.toUpperCase()}</strong> <span style="color: #64748b; font-size: 10px;">(WBS: ${cwKey}) [${wbsUniqueEqCount} eq]</span></td>
                      <td style="padding: 6px 12px; text-align: right; font-weight: 600; font-size: 11px; color: #0f172a;">${cantText}</td>
                      <td style="padding: 6px 12px; text-align: center; color: #475569; font-size: 11px;">${rangeText}</td>
                    </tr>
                  `;

                  csvRows.push([
                    'Nivel 4 - WBS/Equipo',
                    `WBS: ${val.wbsName} (${cwKey})`,
                    grupoName,
                    subUpper,
                    scapUpper,
                    cwKey,
                    val.wbsName,
                    String(wbsUniqueEqCount),
                    String(totalCant),
                    unitStr,
                    minStart ? minStart.toISOString().slice(0, 10) : '',
                    maxFinish ? maxFinish.toISOString().slice(0, 10) : ''
                  ]);
                });
              });
              plainTextReport += `\n`;
            });
          } else {
            // "Por Contratar"
            const subUpper = 'POR CONTRATAR';

            // NIVEL 2: CONTRATISTA
            plainTextReport += `  │\n`;
            plainTextReport += `  ├─► [NIVEL 2 - CONTRATISTA] 🏭 CONTRATISTA: POR CONTRATAR (Pendiente de adjudicación)\n`;
            plainTextReport += `  │   ----------------------------------------------------------------\n`;

            htmlRows += `
              <tr style="background: #78350f; color: #ffffff; font-weight: 700; border-bottom: 1px solid #92400e;">
                <td style="padding: 8px 12px 8px 20px; font-size: 10px; background: #92400e; color: #fef3c7; font-weight: 800; text-transform: uppercase;">NIVEL 2 (CONTRATISTA)</td>
                <td style="padding: 8px 12px 8px 24px; font-size: 12px;">🏭 CONTRATISTA: POR CONTRATAR (Pendiente de adjudicación)</td>
                <td style="padding: 8px 12px; text-align: right; font-weight: 700; font-size: 11px;">—</td>
                <td style="padding: 8px 12px; text-align: center; color: #fef3c7; font-size: 11px;">—</td>
              </tr>
            `;

            csvRows.push(['Nivel 2 - Contratista', 'CONTRATISTA: POR CONTRATAR', grupoName, 'Por Contratar', '', '', '', String(uniqueEqCount), '', '', '', '']);

            const scapTree: Record<string, any[]> = {};
            matchedItems.forEach(it => {
              const sc = it.scap || 'General / Sin SCAP';
              if (!scapTree[sc]) {
                scapTree[sc] = [];
              }
              scapTree[sc].push(it);
            });

            Object.entries(scapTree).forEach(([scapName, scapItems]) => {
              const scapUniqueEqCount = Array.from(new Set(scapItems.map(it => cleanWbs(it.wbs).toLowerCase()))).length;
              const scapUpper = scapName.toUpperCase();

              // NIVEL 3: PAQUETE
              plainTextReport += `  │   │\n`;
              plainTextReport += `  │   ├──► [NIVEL 3 - PAQUETE] 🔷 PAQUETE / SCAP: ${scapUpper} (${scapUniqueEqCount} Equipos Únicos)\n`;

              htmlRows += `
                <tr style="background: #fef3c7; color: #92400e; font-weight: 700; border-bottom: 1px solid #fde68a;">
                  <td style="padding: 7px 12px 7px 32px; font-size: 10px; background: #fde68a; color: #78350f; font-weight: 800; text-transform: uppercase;">NIVEL 3 (PAQUETE)</td>
                  <td style="padding: 7px 12px 7px 36px; font-size: 11.5px;">🔷 PAQUETE / SCAP: ${scapUpper} (${scapUniqueEqCount} Equipos Únicos)</td>
                  <td style="padding: 7px 12px; text-align: right; font-weight: 700; font-size: 11px;">—</td>
                  <td style="padding: 7px 12px; text-align: center; color: #92400e; font-size: 11px;">—</td>
                </tr>
              `;

              csvRows.push(['Nivel 3 - Paquete', `PAQUETE: ${scapUpper}`, grupoName, 'Por Contratar', scapUpper, '', '', String(scapUniqueEqCount), '', '', '', '']);

              const wbsTree: Record<string, { wbsName: string; items: any[] }> = {};
              scapItems.forEach(it => {
                const cw = cleanWbs(it.wbs);
                const wName = getWbsName(it.wbs);
                if (!wbsTree[cw]) {
                  wbsTree[cw] = { wbsName: wName, items: [] };
                }
                wbsTree[cw].items.push(it);
              });

              Object.entries(wbsTree).forEach(([cwKey, val]) => {
                const uniqueIdOrigs = Array.from(new Set(val.items.map(it => it.idOrig).filter(Boolean)));
                const wbsUniqueEqCount = uniqueIdOrigs.length > 0 ? uniqueIdOrigs.length : 1;

                let totalCant = 0;
                const units = new Set<string>();
                let minStart: Date | null = null;
                let maxFinish: Date | null = null;

                const qtyByIdOrig = new Map<string, number>();
                let noIdOrigCounter = 0;

                val.items.forEach(it => {
                  const key = it.idOrig ? String(it.idOrig).trim() : `__no_id_${noIdOrigCounter++}`;
                  const qty = (it.cantidadCdo !== undefined && it.cantidadCdo !== null) ? it.cantidadCdo : 0;
                  const existing = qtyByIdOrig.get(key) || 0;
                  if (qty > existing) {
                    qtyByIdOrig.set(key, qty);
                  }
                  const u = it.unidad || it.unit;
                  if (u) {
                    units.add(String(u).trim());
                  }
                  if (it.start) {
                    const s = new Date(it.start);
                    if (!isNaN(s.getTime())) {
                      if (!minStart || s < minStart) minStart = s;
                    }
                  }
                  if (it.finish) {
                    const f = new Date(it.finish);
                    if (!isNaN(f.getTime())) {
                      if (!maxFinish || f > maxFinish) maxFinish = f;
                    }
                  }
                });

                qtyByIdOrig.forEach(qty => {
                  totalCant += qty;
                });

                const formatSpanishResumenDate = (dt: Date | null) => {
                  if (!dt) return '';
                  const day = String(dt.getDate()).padStart(2, '0');
                  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
                  const month = months[dt.getMonth()];
                  const year = String(dt.getFullYear()).slice(2);
                  return `${day}.${month}.${year}`;
                };

                const rangeText = (minStart && maxFinish) ? `${formatSpanishResumenDate(minStart)} a ${formatSpanishResumenDate(maxFinish)}` : '—';
                const unitStr = units.size > 0 ? Array.from(units).join(', ') : 'glb';
                const cantText = totalCant > 0 ? `${totalCant.toLocaleString('es-ES')} ${unitStr}`.trim() : '—';

                // NIVEL 4: WBS / EQUIPO
                plainTextReport += `  │   │   │\n`;
                plainTextReport += `  │   │   └──► [NIVEL 4 - WBS / EQUIPO] 📦 WBS: ${val.wbsName.toUpperCase()} (Código WBS: ${cwKey}) (${wbsUniqueEqCount} Equipos)\n`;
                if (cantText !== '—' || rangeText !== '—') {
                  plainTextReport += `  │   │          • Cantidad Total: ${cantText} | Programación: ${rangeText}\n`;
                }

                htmlRows += `
                  <tr style="background: #ffffff; color: #1e293b; border-bottom: 1px solid #e2e8f0;">
                    <td style="padding: 6px 12px 6px 44px; font-size: 10px; color: #64748b; font-weight: 700; text-transform: uppercase;">NIVEL 4 (WBS)</td>
                    <td style="padding: 6px 12px 6px 48px; font-size: 11px;">📦 <strong>${val.wbsName.toUpperCase()}</strong> <span style="color: #64748b; font-size: 10px;">(WBS: ${cwKey}) [${wbsUniqueEqCount} eq]</span></td>
                    <td style="padding: 6px 12px; text-align: right; font-weight: 600; font-size: 11px; color: #0f172a;">${cantText}</td>
                    <td style="padding: 6px 12px; text-align: center; color: #475569; font-size: 11px;">${rangeText}</td>
                  </tr>
                `;

                csvRows.push([
                  'Nivel 4 - WBS/Equipo',
                  `WBS: ${val.wbsName} (${cwKey})`,
                  grupoName,
                  'Por Contratar',
                  scapUpper,
                  cwKey,
                  val.wbsName,
                  String(wbsUniqueEqCount),
                  String(totalCant),
                  unitStr,
                  minStart ? minStart.toISOString().slice(0, 10) : '',
                  maxFinish ? maxFinish.toISOString().slice(0, 10) : ''
                ]);
              });
            });
            plainTextReport += `\n`;
          }
          plainTextReport += `\n`;
        });

        const fullHtmlReport = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Reporte Jerárquico de Control de Equipos</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; margin: 20px; padding: 0; }
    table { width: 100%; border-collapse: collapse; background: #ffffff; border-radius: 8px; overflow: hidden; box-shadow: 0 4px 6px -1px rgba(0,0,0,0.1); border: 1px solid #cbd5e1; }
    th { background: #0f172a; color: #ffffff; font-weight: 800; text-align: left; padding: 10px 12px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; }
  </style>
</head>
<body>
  <div style="background: #0f172a; color: #ffffff; padding: 16px 20px; border-radius: 12px 12px 0 0;">
    <h2 style="margin: 0; font-size: 16px; font-weight: 900;">📋 REPORTE DE CONTROL DE EQUIPOS - ESTRUCTURA JERÁRQUICA</h2>
    <p style="margin: 4px 0 0 0; font-size: 11px; color: #cbd5e1;">Corte: 28 de Mayo, 2026 | Leyenda: N1 (Grupo) ➔ N2 (Contratista) ➔ N3 (Paquete / SCAP) ➔ N4 (WBS / Equipo)</p>
  </div>
  <table>
    <thead>
      <tr>
        <th style="width: 140px;">NIVEL JERÁRQUICO</th>
        <th>ELEMENTO / DESCRIPCIÓN</th>
        <th style="width: 140px; text-align: right;">CANTIDAD TOTAL</th>
        <th style="width: 180px; text-align: center;">PROGRAMACIÓN</th>
      </tr>
    </thead>
    <tbody>
      ${htmlRows}
    </tbody>
  </table>
</body>
</html>`;

        const handleCopyTextDirect = async () => {
          try {
            if (navigator.clipboard && window.ClipboardItem) {
              const textBlob = new Blob([plainTextReport], { type: 'text/plain' });
              const htmlBlob = new Blob([fullHtmlReport], { type: 'text/html' });
              await navigator.clipboard.write([
                new ClipboardItem({
                  'text/plain': textBlob,
                  'text/html': htmlBlob,
                })
              ]);
            } else {
              await navigator.clipboard.writeText(plainTextReport);
            }
            setCopiedAlert(true);
            setTimeout(() => setCopiedAlert(false), 2200);
          } catch (err) {
            navigator.clipboard.writeText(plainTextReport);
            setCopiedAlert(true);
            setTimeout(() => setCopiedAlert(false), 2200);
          }
        };

        const handleDownloadCsvDirect = () => {
          const esc = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
          const csvContent = csvRows.map(row => row.map(esc).join(';')).join('\r\n');
          const b64 = btoa(unescape(encodeURIComponent('\uFEFF' + csvContent)));
          const a = document.createElement('a');
          a.href = `data:text/csv;charset=utf-8;base64,${b64}`;
          a.download = `Reporte_Equipos_Jerarquico_${new Date().toISOString().slice(0, 10)}.csv`;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        };

        const executeSendMessage = async (textToSend: string) => {
          const trimmed = textToSend.trim();
          if (!trimmed) return;

          setEqAiError(null);
          setEqAiLoading(true);

          // Append user message
          const userMsg = { role: 'user' as const, content: trimmed };
          const updatedMessages = [...eqAiMessages, userMsg];
          setEqAiMessages(updatedMessages);
          setEqAiInput('');

          try {
            const response = await fetch('/api/ai/equipment-analyze', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                plainTextReport,
                history: updatedMessages.slice(0, -1),
                userQuestion: trimmed
              })
            });

            if (!response.ok) {
              const errData = await response.json().catch(() => ({}));
              throw new Error(errData.message || `Error del servidor (${response.status})`);
            }

            const data = await response.json();
            setEqAiMessages(prev => [...prev, { role: 'assistant', content: data.answer }]);
          } catch (err: any) {
            console.error("Error asking AI assistant:", err);
            setEqAiError(err.message || 'Error inesperado al conectar con el Asistente AI.');
          } finally {
            setEqAiLoading(false);
          }
        };

        const handleSendMessage = () => {
          executeSendMessage(eqAiInput);
        };

        const handleSendPreset = (presetText: string) => {
          if (eqAiLoading) return;
          executeSendMessage(presetText);
        };

        const hasAnyItems = Object.keys(filteredGrouped).length > 0;

        const isMecActive = eqTipoFilter === 'mecanico' && eqSubCFilter === 'Por Contratar';
        const isElecActive = eqTipoFilter === 'electrico' && eqSubCFilter === 'Por Contratar';
        const isIandCActive = eqTipoFilter === 'instrumentacion' && eqSubCFilter === 'Por Contratar';

        return (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 animate-fade-in" id="equipment-report-modal">
            <div className={`bg-white rounded-2xl shadow-2xl border border-slate-200 w-full h-[94vh] max-h-[96vh] flex flex-col overflow-hidden transition-all duration-300 animate-scale-up ${eqAiOpen ? 'max-w-[1290px]' : 'max-w-[1034px]'}`}>
              
              {/* Header */}
              <div className="bg-slate-900 px-6 py-4 flex items-center justify-between text-white border-b border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-amber-500 rounded-xl flex items-center justify-center text-white font-bold shadow-md shadow-amber-500/25 shrink-0">
                    <FileSpreadsheet className="w-5 h-5 text-amber-50" />
                  </div>
                  <div>
                    <h3 className="text-sm font-black flex items-center gap-2">
                      Reporte de Equipos
                    </h3>
                    <p className="text-[10.5px] text-slate-300 font-medium font-sans">
                      Agrupado por WBS real sin prefijos mensuales · Corte: 28 de Mayo, 2026
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEqReportOpen(false)}
                  className="px-4 py-1.5 bg-slate-800 hover:bg-slate-750 text-slate-200 hover:text-white rounded-xl text-xs font-black transition-all cursor-pointer active:scale-95 border border-slate-700"
                >
                  ✕ Cerrar Reporte
                </button>
              </div>

              {/* Stats Cards Row */}
              <div className="bg-slate-50 px-6 py-4 border-b border-slate-200 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 shrink-0 text-left">
                <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-mini">
                  <span className="text-[10px] text-slate-400 font-black uppercase tracking-wider">Total Paquetes</span>
                  <div className="text-xl font-black text-slate-850 mt-0.5">{totalEquip}</div>
                  <div className="text-[9.5px] text-slate-500 font-bold mt-0.5 font-sans">Mec / Elec / I&C</div>
                </div>
                <div 
                  onClick={() => {
                    if (eqSubCFilter === 'Por Contratar') {
                      setEqSubCFilter('all');
                    } else {
                      setEqSubCFilter('Por Contratar');
                    }
                  }}
                  className={`p-3 rounded-xl border shadow-mini transition-all duration-200 cursor-pointer select-none ${
                    eqSubCFilter === 'Por Contratar' 
                      ? 'bg-amber-50/70 border-amber-400 ring-2 ring-amber-300' 
                      : 'bg-white border-slate-200 hover:border-slate-350 hover:bg-slate-50/50 hover:scale-[1.01]'
                  }`}
                >
                  <span className="text-[10px] text-slate-400 font-black uppercase tracking-wider flex items-center justify-between">
                    <span>Por Contratar</span>
                    {eqSubCFilter === 'Por Contratar' && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />}
                  </span>
                  <div className="text-xl font-black text-amber-600 mt-0.5">{countPorContratar}</div>
                  <div className="text-[9.5px] text-amber-600/80 font-bold mt-0.5 font-sans">S/ SubC asignado</div>
                </div>
                <div 
                  onClick={() => {
                    if (eqSubCFilter === 'Contratados') {
                      setEqSubCFilter('all');
                    } else {
                      setEqSubCFilter('Contratados');
                    }
                  }}
                  className={`p-3 rounded-xl border shadow-mini transition-all duration-200 cursor-pointer select-none ${
                    eqSubCFilter === 'Contratados' 
                      ? 'bg-indigo-50/70 border-indigo-400 ring-2 ring-indigo-300' 
                      : 'bg-white border-slate-200 hover:border-slate-350 hover:bg-slate-50/50 hover:scale-[1.01]'
                  }`}
                >
                  <span className="text-[10px] text-slate-400 font-black uppercase tracking-wider flex items-center justify-between">
                    <span>Adjudicados</span>
                    {eqSubCFilter === 'Contratados' && <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-ping" />}
                  </span>
                  <div className="text-xl font-black text-indigo-650 mt-0.5">{countContratados}</div>
                  <div className="text-[9.5px] text-indigo-600/85 font-bold mt-0.5 font-sans">Con SubC definido</div>
                </div>
                <div 
                  onClick={() => {
                    if (isMecActive) {
                      setEqTipoFilter('all');
                      setEqSubCFilter('all');
                    } else {
                      setEqTipoFilter('mecanico');
                      setEqSubCFilter('Por Contratar');
                    }
                  }}
                  className={`p-3 rounded-xl border shadow-mini border-l-4 border-l-amber-500 animate-fade-in transition-all duration-200 cursor-pointer select-none ${
                    isMecActive 
                      ? 'bg-amber-50/70 border-amber-400 ring-2 ring-amber-300' 
                      : 'bg-white border-slate-200 hover:border-slate-350 hover:bg-slate-50/50 hover:scale-[1.01]'
                  }`}
                >
                  <span className="text-[10px] text-slate-400 font-black uppercase tracking-wider flex items-center justify-between">
                    <span>Mecánica</span>
                    {isMecActive && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />}
                  </span>
                  <div className="text-xl font-black text-slate-850 mt-0.5">
                    {pendingMecanico} <span className="text-xs font-bold text-slate-500 ml-1">paquetes</span>
                  </div>
                  <div className="text-[9.5px] text-amber-600/90 font-bold mt-0.5 font-sans">Mec. Por Contratar</div>
                </div>
                <div 
                  onClick={() => {
                    if (isElecActive) {
                      setEqTipoFilter('all');
                      setEqSubCFilter('all');
                    } else {
                      setEqTipoFilter('electrico');
                      setEqSubCFilter('Por Contratar');
                    }
                  }}
                  className={`p-3 rounded-xl border shadow-mini border-l-4 border-l-amber-500 animate-fade-in transition-all duration-200 cursor-pointer select-none ${
                    isElecActive 
                      ? 'bg-amber-50/70 border-amber-400 ring-2 ring-amber-300' 
                      : 'bg-white border-slate-200 hover:border-slate-350 hover:bg-slate-50/50 hover:scale-[1.01]'
                  }`}
                >
                  <span className="text-[10px] text-slate-400 font-black uppercase tracking-wider flex items-center justify-between">
                    <span>Eléctrica</span>
                    {isElecActive && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />}
                  </span>
                  <div className="text-xl font-black text-slate-850 mt-0.5">
                    {pendingElectrico} <span className="text-xs font-bold text-slate-500 ml-1">paquetes</span>
                  </div>
                  <div className="text-[9.5px] text-amber-600/90 font-bold mt-0.5 font-sans">Elec. Por Contratar</div>
                </div>
                <div 
                  onClick={() => {
                    if (isIandCActive) {
                      setEqTipoFilter('all');
                      setEqSubCFilter('all');
                    } else {
                      setEqTipoFilter('instrumentacion');
                      setEqSubCFilter('Por Contratar');
                    }
                  }}
                  className={`p-3 rounded-xl border shadow-mini border-l-4 border-l-amber-500 animate-fade-in col-span-2 md:col-span-1 lg:col-span-1 transition-all duration-200 cursor-pointer select-none ${
                    isIandCActive 
                      ? 'bg-amber-50/70 border-amber-400 ring-2 ring-amber-300' 
                      : 'bg-white border-slate-200 hover:border-slate-350 hover:bg-slate-50/50 hover:scale-[1.01]'
                  }`}
                >
                  <span className="text-[10px] text-slate-400 font-black uppercase tracking-wider flex items-center justify-between">
                    <span>I&C</span>
                    {isIandCActive && <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />}
                  </span>
                  <div className="text-xl font-black text-slate-850 mt-0.5">
                    {pendingIandC} <span className="text-xs font-bold text-slate-500 ml-1">paquetes</span>
                  </div>
                  <div className="text-[9.5px] text-amber-600/90 font-bold mt-0.5 font-sans">I&C Por Contratar</div>
                </div>
              </div>

              {/* Toolbar & Filter area */}
              <div className="px-6 py-3 border-b border-slate-150 bg-white flex flex-col md:flex-row items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 w-full md:w-auto flex-wrap">
                  <div className="relative w-44 lg:w-48 shrink-0">
                    <input
                      type="text"
                      placeholder="Buscar paquete..."
                      value={eqSearchQuery}
                      onChange={e => setEqSearchQuery(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 border border-slate-250 rounded-xl text-xs font-semibold bg-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-mini transition-all"
                    />
                    <svg className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                  </div>

                   <select
                    value={eqTipoFilter}
                    onChange={e => setEqTipoFilter(e.target.value)}
                    className="border border-slate-250 text-xs font-semibold rounded-xl px-2.5 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-mini animate-fade-in"
                  >
                    <option value="all">Tipología: Todas</option>
                    <option value="mecanico">Mecánico</option>
                    <option value="electrico">Eléctrico</option>
                    <option value="instrumentacion">I&C</option>
                  </select>

                   <select
                    value={eqSubCFilter}
                    onChange={e => setEqSubCFilter(e.target.value)}
                    className="border border-slate-250 text-xs font-semibold rounded-xl px-2.5 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-mini animate-fade-in"
                  >
                    <option value="all">SubC: Todos</option>
                    {countPorContratar > 0 && (
                      <option value="Por Contratar" className="text-amber-600 font-bold">⚠️ Por Contratar</option>
                    )}
                    <option value="Contratados" className="text-indigo-600 font-bold">🤝 Adjudicados (Todos)</option>
                    {allSubCs.map(sc => {
                      return (
                        <option key={sc} value={sc}>{sc}</option>
                      );
                    })}
                  </select>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEqAiOpen(prev => !prev)}
                    className={`px-3 py-1.5 font-bold text-xs rounded-xl flex items-center gap-1.5 shadow-sm transition-all cursor-pointer active:scale-95 ${
                      eqAiOpen 
                        ? 'bg-amber-500 hover:bg-amber-600 text-white animate-pulse' 
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-white" />
                    <span>{eqAiOpen ? 'Cerrar IA' : 'IA Asistente'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyTextDirect}
                    className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 shadow-sm transition-all cursor-pointer active:scale-95"
                    title="Copiar reporte jerárquico (Texto plano con árbol + HTML con formato para Excel/Word)"
                  >
                    {copiedAlert ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-indigo-200" />
                        <span>¡Copiado Jerárquico!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-indigo-150" />
                        <span>Copiar Reporte Jerárquico</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadCsvDirect}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-slate-100 font-bold text-xs rounded-xl flex items-center gap-1.5 shadow-sm transition-all cursor-pointer active:scale-95 border border-slate-700"
                    title="Descargar reporte con desglose de jerarquías N1-N4 en formato CSV / Excel"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-300" />
                    <span>Exportar CSV</span>
                  </button>
                </div>
              </div>

              {/* Modal Body Scroll Space with Side-by-Side Panel */}
              <div className="flex-1 flex flex-row min-h-0 bg-slate-50 divide-x divide-slate-200">
                <div className="flex-1 overflow-y-auto p-6 min-h-0">
                  <div className="space-y-6 animate-fade-in">
                  {!hasAnyItems ? (
                      <div className="bg-white rounded-2xl p-16 text-center border border-slate-200 shadow-mini flex flex-col items-center">
                        <AlertCircle className="w-10 h-10 text-slate-400 mb-3" />
                        <h4 className="text-sm font-bold text-slate-800">No se encontraron paquetes</h4>
                        <p className="text-xs text-slate-500 max-w-sm mt-1">
                          Pruebe ajustando el buscador o los filtros de subcontratistas en la barra superior. Note que se han filtrado las actividades de procura.
                        </p>
                      </div>
                    ) : (
                      (() => {
                        // Tabla compacta con el formato de Control de Ejecución: un color por nivel con barra
                        // a la izquierda, filas bajas y sangría leve. Niveles: Por Contratar / Contratados
                        // → (SubC) → Paquete → WBS → partidas.
                        const fmtFecha = (dt: Date | null | undefined) => {
                          if (!dt) return '';
                          const meses = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
                          return `${String(dt.getDate()).padStart(2, '0')}.${meses[dt.getMonth()]}.${String(dt.getFullYear()).slice(2)}`;
                        };
                        const dias = (a: any, b: any) => {
                          if (!a || !b) return '';
                          const s = new Date(a), f = new Date(b);
                          if (isNaN(s.getTime()) || isNaN(f.getTime())) return '';
                          return `${Math.round((f.getTime() - s.getTime()) / 86400000)} d`;
                        };
                        const nPaquetes = (lista: any[]) => new Set(lista.map(it => cleanWbs(it.wbs).toLowerCase())).size;
                        const minBl = (lista: any[]) => {
                          let m = Infinity;
                          lista.forEach(it => { const f = it.blFinish || it.finish; if (f instanceof Date && !isNaN(f.getTime()) && f.getTime() < m) m = f.getTime(); });
                          return m;
                        };
                        const agrupar = (lista: any[], clave: (it: any) => string) => {
                          const g: Record<string, any[]> = {};
                          lista.forEach(it => { const k = clave(it); (g[k] = g[k] || []).push(it); });
                          return g;
                        };
                        const estadoCls = (st: string) => {
                          const s = st.toLowerCase();
                          if (s.includes('complet')) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
                          if (s === 'in progress' || s.includes('curso') || s.includes('progreso')) return 'bg-sky-50 text-sky-700 border-sky-200';
                          return 'bg-slate-100 text-slate-600 border-slate-200';
                        };

                        const filas: React.ReactNode[] = [];

                        /** Fila de grupo (cualquier nivel). */
                        const filaGrupo = (key: string, nivel: number, abierto: boolean, alternar: () => void, nombre: React.ReactNode, titulo: string, lista: any[], extra?: { ids?: string[]; insignia?: React.ReactNode }) => {
                          const st = LEVEL_STYLES[Math.min(nivel, LEVEL_STYLES.length - 1)];
                          const m = computeAggregatedMetrics(lista);
                          const n = nPaquetes(lista);
                          filas.push(
                            <tr key={key} onClick={alternar} className={`${st.bg} cursor-pointer transition-colors whitespace-nowrap`}>
                              <td className={`px-1 py-1.5 whitespace-nowrap overflow-hidden ${st.accent}`} style={{ paddingLeft: `${nivel * 2 + 5}px` }}>
                                <div className="flex items-center gap-1 min-w-0">
                                  {abierto ? <ChevronDown className={`w-3.5 h-3.5 ${st.chevron} shrink-0`} /> : <ChevronRight className={`w-3.5 h-3.5 ${st.chevron} shrink-0`} />}
                                  <span className={`text-[11px] tracking-wide font-bold truncate min-w-0 ${st.text}`} title={titulo}>{nombre}</span>
                                  <span className={`text-[10px] font-mono ${st.subText} shrink-0`}>({n} paq.)</span>
                                  {extra?.insignia}
                                </div>
                              </td>
                              <td className={`px-2 py-1.5 font-mono text-[10px] ${st.subText}`}>
                                {extra?.ids && <span className="truncate block" title={extra.ids.join(', ')}>{extra.ids.join(', ')}</span>}
                              </td>
                              <td></td>
                              <td className={`px-2 py-1.5 text-right font-mono text-[10.5px] ${st.text}`}>
                                <span className="truncate block" title={m.cantText}>{m.cantText || '—'}</span>
                              </td>
                              <td></td>
                              <td></td>
                              <td className={`px-2 py-1.5 text-center font-mono text-[10px] truncate ${st.dateText}`}>{m.rangeText || '—'}</td>
                              <td className={`px-2 py-1.5 text-right font-mono text-[10px] ${st.dateText}`}>{dias(m.minStart, m.maxFinish)}</td>
                            </tr>
                          );
                        };

                        /** Filas de partidas (hojas). */
                        const filasPartidas = (key: string, nivel: number, lista: any[]) => {
                          lista.forEach((it, i) => {
                            const st = String(it.p6Status || 'Not Started');
                            const sStr = fmtFecha(it.start ? new Date(it.start) : null);
                            const fStr = fmtFecha(it.finish ? new Date(it.finish) : null);
                            filas.push(
                              <tr key={`${key}__${it.id || i}`} className="bg-white hover:bg-slate-50 transition-colors text-[11px] text-slate-700 border-b border-slate-100 border-l-2 border-l-slate-300 whitespace-nowrap">
                                <td className="px-1 py-1 overflow-hidden" style={{ paddingLeft: `${nivel * 2 + 7}px` }}>
                                  <div className="truncate text-slate-800 font-medium" title={it.descripcion}>{it.descripcion}</div>
                                </td>
                                <td className="px-2 py-1 font-mono text-[10px] text-slate-600 truncate" title={it.idOrig || ''}>{it.idOrig || '—'}</td>
                                <td className="px-2 py-1 font-mono text-[10px] text-slate-500 truncate" title={it.activityId || ''}>{it.activityId || '—'}</td>
                                <td className="px-2 py-1 text-right font-mono text-[10.5px] text-slate-700 truncate">
                                  {it.cantidadCdo !== undefined && it.cantidadCdo !== null ? `${it.cantidadCdo.toLocaleString('es-ES')} ${it.unidad || it.unit || ''}`.trim() : '—'}
                                </td>
                                <td className="px-2 py-1 text-[10.5px] text-slate-700"><span className="truncate block" title={it.subcontratista || ''}>{it.subcontratista || '—'}</span></td>
                                <td className="px-2 py-1">
                                  <span className={`inline-block max-w-full truncate align-middle px-1.5 py-0.5 rounded-full border text-[9px] font-semibold ${estadoCls(st)}`} title={st}>{st}</span>
                                </td>
                                <td className="px-2 py-1 text-center font-mono text-[10px] text-slate-600 truncate">{(sStr || fStr) ? `${sStr} a ${fStr}` : '—'}</td>
                                <td className="px-2 py-1 text-right font-mono text-[10px] text-slate-500">{dias(it.start, it.finish)}</td>
                              </tr>
                            );
                          });
                        };

                        /** Paquetes (SCAP) → WBS → partidas, debajo de un grupo o de un subcontratista. */
                        const bloquePaquetes = (prefijo: string, nivel: number, lista: any[]) => {
                          const porScap = agrupar(lista, it => it.scap || 'General / Sin SCAP');
                          Object.entries(porScap).sort(([, a], [, b]) => minBl(a) - minBl(b)).forEach(([scName, scapItems]) => {
                            const kScap = `${prefijo}_${scName}`;
                            const abiertoScap = !!expandedReportScap[kScap];
                            filaGrupo(`scap_${kScap}`, nivel, abiertoScap, () => setExpandedReportScap(prev => ({ ...prev, [kScap]: !prev[kScap] })),
                              <>Paquete: {scName}</>, `Paquete: ${scName}`, scapItems);
                            if (!abiertoScap) return;
                            const porWbs: Record<string, { wbsName: string; items: any[] }> = {};
                            scapItems.forEach(it => {
                              const cw = cleanWbs(it.wbs);
                              if (!porWbs[cw]) porWbs[cw] = { wbsName: getWbsName(it.wbs), items: [] };
                              porWbs[cw].items.push(it);
                            });
                            Object.entries(porWbs).forEach(([cw, val]) => {
                              const kWbs = `${kScap}_${cw}`;
                              const abiertoWbs = !!expandedReportWbs[kWbs];
                              const ids = Array.from(new Set(val.items.map(it => it.idOrig).filter(Boolean))).map(String);
                              filaGrupo(`wbs_${kWbs}`, nivel + 1, abiertoWbs, () => setExpandedReportWbs(prev => ({ ...prev, [kWbs]: !prev[kWbs] })),
                                val.wbsName, val.wbsName, val.items, { ids: ids.length ? ids : [cw] });
                              if (abiertoWbs) filasPartidas(`it_${kWbs}`, nivel + 2, val.items);
                            });
                          });
                        };

                        Object.entries(filteredGrouped).forEach(([subC, items]) => {
                          const isPorContratar = subC === 'Por Contratar';
                          const isContratados = subC === 'Contratados';
                          const abierto = !collapsedGroups[subC];
                          const insignia = isPorContratar
                            ? <span className="ml-1 px-1.5 py-0.5 rounded-full border text-[9px] font-semibold bg-amber-50 text-amber-800 border-amber-200 shrink-0">• FRENTE DE RIESGO</span>
                            : isContratados
                              ? <span className="ml-1 px-1.5 py-0.5 rounded-full border text-[9px] font-semibold bg-emerald-50 text-emerald-700 border-emerald-200 shrink-0">• ADJUDICADO</span>
                              : undefined;
                          filaGrupo(`grp_${subC}`, 0, abierto, () => setCollapsedGroups(prev => ({ ...prev, [subC]: !prev[subC] })),
                            <span className="uppercase">{subC}</span>, subC, items, { insignia });
                          if (!abierto) return;
                          if (isContratados) {
                            const porSubc = agrupar(items, it => (it.subcontratista || '').trim() || 'General / Sin Contratista');
                            Object.entries(porSubc).forEach(([subName, subItems]) => {
                              const kSub = `${subC}_${subName}`;
                              const abiertoSub = !!expandedReportSubc[kSub];
                              filaGrupo(`sub_${kSub}`, 1, abiertoSub, () => setExpandedReportSubc(prev => ({ ...prev, [kSub]: !prev[kSub] })),
                                <>SubC: {subName}</>, `SubC: ${subName}`, subItems);
                              if (abiertoSub) bloquePaquetes(kSub, 2, subItems);
                            });
                          } else {
                            bloquePaquetes(subC, 1, items);
                          }
                        });

                        const todos = Object.values(filteredGrouped).flat();
                        const mTot = computeAggregatedMetrics(todos);

                        return (
                          <div className="ht-theme bg-white border border-[#D5DEE2] rounded-xl overflow-hidden">
                            <div className="overflow-x-auto">
                              <table className="w-full min-w-[900px] table-fixed text-xs border-collapse text-left">
                                <colgroup>
                                  <col style={{ width: '30%' }} />
                                  <col style={{ width: '10%' }} />
                                  <col style={{ width: '9%' }} />
                                  <col style={{ width: '11%' }} />
                                  <col style={{ width: '9%' }} />
                                  <col style={{ width: '8%' }} />
                                  <col style={{ width: '15%' }} />
                                  <col style={{ width: '8%' }} />
                                </colgroup>
                                <thead>
                                  <tr className="whitespace-nowrap">
                                    <th className="px-2 py-2 text-left text-[10px]">Paquete / Nivel jerárquico</th>
                                    <th className="px-2 py-2 text-left text-[10px]">id.Orig</th>
                                    <th className="px-2 py-2 text-left text-[10px]">Activity ID</th>
                                    <th className="px-2 py-2 text-right text-[10px]">Cant.</th>
                                    <th className="px-2 py-2 text-left text-[10px]">Contratista</th>
                                    <th className="px-2 py-2 text-left text-[10px]">Status</th>
                                    <th className="px-2 py-2 text-center text-[10px]">Programación</th>
                                    <th className="px-2 py-2 text-right text-[10px]">Duración</th>
                                  </tr>
                                </thead>
                                <tbody>{filas}</tbody>
                                <tfoot>
                                  <tr className="ht-g lv0">
                                    <td className="px-2 py-2 text-[11px]">TOTAL ({nPaquetes(todos).toLocaleString('es-ES')} paquetes)</td>
                                    <td></td>
                                    <td></td>
                                    <td className="px-2 py-2 text-right font-mono text-[10.5px]"><span className="truncate block" title={mTot.cantText}>{mTot.cantText}</span></td>
                                    <td></td>
                                    <td></td>
                                    <td className="px-2 py-2 text-center font-mono text-[10px]">{mTot.rangeText}</td>
                                    <td className="px-2 py-2 text-right font-mono text-[10px]">{dias(mTot.minStart, mTot.maxFinish)}</td>
                                  </tr>
                                </tfoot>
                              </table>
                            </div>
                          </div>
                        );
                      })()
                    )}
                  </div>
                </div>

                {/* Right side: AI Assistant Sidebar */}
                {eqAiOpen && (
                  <div className="w-96 shrink-0 bg-white flex flex-col h-full max-h-full overflow-hidden border-l border-slate-200 animate-slide-in">
                    {/* Assistant Header */}
                    <div className="p-4 bg-slate-950 text-white flex items-center justify-between shrink-0 select-none">
                      <div className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-amber-400 animate-pulse" />
                        <span className="text-xs font-black uppercase tracking-wider">Inteligencia</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setEqAiOpen(false)}
                        className="text-slate-400 hover:text-white font-black text-xs px-2 py-0.5 rounded hover:bg-slate-800 transition-colors"
                      >
                        ✕
                      </button>
                    </div>

                    {/* Messages scrollarea */}
                    <div className="flex-1 overflow-y-auto p-4 space-y-4 min-h-0 bg-slate-50/50">
                      {eqAiMessages.map((msg, idx) => (
                        <div key={idx} className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}>
                          <div className={`max-w-[85%] rounded-2xl p-3 text-xs leading-relaxed shadow-mini ${
                            msg.role === 'user' 
                              ? 'bg-indigo-600 text-white font-medium rounded-tr-none text-left' 
                              : 'bg-white border border-slate-200 text-slate-800 rounded-tl-none text-left'
                          }`}>
                            {msg.role !== 'user' ? (
                              <div className="prose prose-xs max-w-none text-slate-800">
                                {msg.content.split('\n').map((line, lIdx) => {
                                  // Basic markdown rendering supporting Bold text and bullets
                                  const trimmedLine = line.trim();
                                  if (trimmedLine.startsWith('- ') || trimmedLine.startsWith('* ')) {
                                    const parts = trimmedLine.substring(2).split('**');
                                    return (
                                      <ul key={lIdx} className="list-disc pl-4 mb-1 last:mb-0">
                                        <li className="text-slate-800">
                                          {parts.map((p, pIdx) => pIdx % 2 === 1 ? <strong key={pIdx} className="font-extrabold text-slate-955">{p}</strong> : p)}
                                        </li>
                                      </ul>
                                    );
                                  }
                                  const parts = line.split('**');
                                  return (
                                    <p key={lIdx} className="mb-1 last:mb-0">
                                      {parts.map((p, pIdx) => pIdx % 2 === 1 ? <strong key={pIdx} className="font-extrabold text-slate-955">{p}</strong> : p)}
                                    </p>
                                  );
                                })}
                              </div>
                            ) : (
                              <p className="whitespace-pre-wrap">{msg.content}</p>
                            )}
                          </div>
                        </div>
                      ))}

                      {eqAiLoading && (
                        <div className="flex items-center gap-2 text-slate-500 text-[11px] font-bold pl-1">
                          <RefreshCw className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                          <span>La IA está procesando...</span>
                        </div>
                      )}

                      {eqAiError && (
                        <div className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-xl text-xs flex flex-col gap-1.5">
                          <div className="flex items-center gap-1.5 font-bold">
                            <AlertCircle className="w-4 h-4 text-red-500" />
                            <span>Error del Asistente</span>
                          </div>
                          <p className="font-medium text-[11px] leading-normal">{eqAiError}</p>
                        </div>
                      )}
                    </div>

                    {/* Preset Suggestions */}
                    <div className="bg-white border-t border-slate-150 shrink-0 text-left flex flex-col">
                      <button
                        type="button"
                        onClick={() => setEqAiSuggestionsOpen(prev => !prev)}
                        className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-slate-50 transition-colors text-left select-none border-b border-slate-100"
                      >
                        <span className="text-[10px] text-slate-500 font-extrabold uppercase tracking-wider">
                          💡 Consultas sugeridas
                        </span>
                        <span className="text-slate-400 text-[10px] font-bold">
                          {eqAiSuggestionsOpen ? '▲ Ocultar' : '▼ Mostrar'}
                        </span>
                      </button>

                      {eqAiSuggestionsOpen && (
                        <div className="p-3 flex flex-col gap-1.5 bg-slate-50/50">
                          <button
                            type="button"
                            onClick={() => handleSendPreset("¿Cuáles son los frentes de riesgo (\"Por Contratar\") más críticos en fechas?")}
                            disabled={eqAiLoading}
                            className="text-[9.5px] bg-white hover:bg-slate-100 text-slate-700 font-bold px-2 py-1.5 rounded-lg border border-slate-200 transition-colors disabled:opacity-50 cursor-pointer text-left truncate max-w-full shadow-mini"
                          >
                            🚨 Frentes críticos por contratar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSendPreset("Haz un análisis sumando cantidades por tipos de unidad (u, glb, etc.) para ver el volumen total.")}
                            disabled={eqAiLoading}
                            className="text-[9.5px] bg-white hover:bg-slate-100 text-slate-700 font-bold px-2 py-1.5 rounded-lg border border-slate-200 transition-colors disabled:opacity-50 cursor-pointer text-left truncate max-w-full shadow-mini"
                          >
                            🔢 Sumar cantidades por unidades
                          </button>
                          <button
                            type="button"
                            onClick={() => handleSendPreset("Recomienda estrategias de aceleración para los frentes retrasados.")}
                            disabled={eqAiLoading}
                            className="text-[9.5px] bg-white hover:bg-slate-100 text-slate-700 font-bold px-2 py-1.5 rounded-lg border border-slate-200 transition-colors disabled:opacity-50 cursor-pointer text-left truncate max-w-full shadow-mini"
                          >
                            ⚡ Plan de acción para mitigar retrasos
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Message Input */}
                    <form 
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleSendMessage();
                      }}
                      className="p-3 bg-slate-50 border-t border-slate-150 flex items-center gap-2 shrink-0"
                    >
                      <input
                        type="text"
                        value={eqAiInput}
                        onChange={e => setEqAiInput(e.target.value)}
                        placeholder="Pregúntale a la IA..."
                        disabled={eqAiLoading}
                        className="flex-1 bg-white border border-slate-250 rounded-xl px-3 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500 placeholder-slate-400 disabled:opacity-70 shadow-mini"
                      />
                      <button
                        type="submit"
                        disabled={eqAiLoading || !eqAiInput.trim()}
                        className="p-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl transition-all disabled:opacity-50 cursor-pointer shrink-0 active:scale-95 flex items-center justify-center"
                      >
                        <Send className="w-3.5 h-3.5 text-white" />
                      </button>
                    </form>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="bg-slate-100 px-6 py-3 border-t border-slate-200 text-[10px] text-slate-500 font-bold flex justify-between items-center shrink-0 select-none">
                <span>CONFORMIDAD CONTROL DE PROYECTOS INTEGRADO</span>
                <span className="flex items-center gap-1 font-mono">
                  <Calendar className="w-3.5 h-3.5" /> Reference Cut Datum: 28/05/2026
                </span>
              </div>

            </div>
          </div>
        );
      })()}

        </div>
      )}
    </div>
  );
};
