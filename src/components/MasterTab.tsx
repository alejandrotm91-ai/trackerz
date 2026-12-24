/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import type { HojaPG004 } from '../utils/pg004';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { publicarMasterVivo } from '../utils/masterLive';
import {
  FileSpreadsheet,
  Cloud,
  RefreshCw,
  Plus,
  Search,
  Filter,
  Download,
  Upload,
  Check,
  AlertCircle,
  X,
  Calendar,
  Layers,
  Calculator,
  Eye,
  Trash2,
  CheckCircle2,
  Clock,
  Sparkles,
  ArrowRight,
  TrendingUp,
  DollarSign,
  Save,
  HardDrive,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  ChevronsDownUp,
  ListTree,
  Table as TableIcon,
  SlidersHorizontal,
  Zap,
  ExternalLink,
  AlertTriangle,
  Loader2
} from 'lucide-react';
import { MasterCdoItem, MasterCdoWeek, MasterCdoPlanDoc, MasterCdoTotals } from '../types/masterCdo';
import { Actividad } from '../types';
import { ActivityAttributesModal } from './ActivityAttributesModal';
import { MasterXlsSheetView } from './MasterXlsSheetView';
import { WbsHierarchyEditor } from './WbsHierarchyEditor';
import {
  MasterHierarchyMode,
  MasterHierarchyNode,
  buildMasterHierarchyTree,
  actualizarArbol,
  ArbolMaster,
  calcularVenta,
  ventaSemanal,
  completarVentasSemanales,
  getVisibleHierarchyNodes,
  getHierarchyRowStyles,
  extractWeekYear,
  getAvailableWeekYears,
  MasterTableSummaryTotals
} from '../utils/masterCdoHierarchy';
import {
  calculateMasterTotals,
  initializeMasterCdoFromActividades,
  repararDesdeExcel,
  saveMasterCdoToCloud,
  VersionNube,
  loadLatestMasterCdoFromCloud,
  loadMasterCdoMetaFromCloud,
  parseMasterCdoFromExcel,
  exportMasterCdoToExcel
} from '../utils/masterCdoSync';
import {
  saveLocalMasterDraft,
  loadLocalMasterDraft,
  nubeMasReciente,
  RESPALDO_BORRADOR_ID,
} from '../utils/masterCdoLocalDraft';

/** Con la ventana WBS cerrada no se arma su árbol. */
const SIN_ACTIVIDADES: Actividad[] = [];

interface MasterTabProps {
  actividades: Actividad[];
  /** Hoja pg-004 del Master (pestaña «pg-004» de M₃). */
  hojaPG004?: HojaPG004 | null;
  mapaColumnasMes?: Record<string, number[]>;
  userName?: string;
  isAdmin?: boolean;
  onUpdateActividad?: (activityIdOrId: string, updates: Partial<Actividad>) => void;
  onAddActividad?: (actividad: Actividad) => void;
  onDeleteActividad?: (activityIdOrId: string) => void;

  onBack?: () => void;
}

export function MasterTab({
  actividades,
  hojaPG004,
  mapaColumnasMes,
  userName = 'Admin',
  isAdmin = true,
  onUpdateActividad,
  onAddActividad,
  onDeleteActividad,
  onBack
}: MasterTabProps) {
  // Master state
  const [items, setItems] = useState<MasterCdoItem[]>([]);
  // Las demás pestañas (p. ej. CDO vs Planilla) ven lo mismo que se edita aquí
  useEffect(() => { publicarMasterVivo(items); }, [items]);
  // Cant. Presup. y Step guardados con errores ya corregidos (16-dic-2026): se reparan con el Excel del Master
  // al cargar el Master, no en cada edición (si no, desharía una Cant. Presup. escrita a mano igual a la ejecutada)
  const [carga, setCarga] = useState(0);
  const cargarItems = (nuevos: MasterCdoItem[]) => { setItems(nuevos); setCarga(c => c + 1); };
  const hayActividades = !!actividades?.length;
  useEffect(() => { if (carga && hayActividades) setItems(prev => repararDesdeExcel(prev, actividades)); }, [carga, hayActividades]);
  const [semanas, setSemanas] = useState<MasterCdoWeek[]>([]);
  const [fileName, setFileName] = useState<string>('Master_CDO_Online.xlsx');
  const [planId, setPlanId] = useState<string>('master_cdo_default');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadingMsg, setLoadingMsg] = useState<string>('Buscando Master CDO en la nube...');
  const [loadingProgress, setLoadingProgress] = useState<number>(0);

  // Cloud sync state (auto-save to cloud is PROVISIONALLY DISABLED; only saves when user finishes progress)
  const [isSavingCloud, setIsSavingCloud] = useState<boolean>(false);
  const [cloudSaveStatus, setCloudSaveStatus] = useState<'synced' | 'pending' | 'saving' | 'error'>('synced');
  const [lastCloudSavedTime, setLastCloudSavedTime] = useState<string | null>(null);
  const [cloudErrorMsg, setCloudErrorMsg] = useState<string>('');
  const [cloudQuotaExceeded, setCloudQuotaExceeded] = useState<boolean>(false);

  // Local draft state (prevents data loss if exiting before saving to cloud)
  const [hasUnsavedCloudChanges, setHasUnsavedCloudChanges] = useState<boolean>(false);
  const [lastLocalSavedTime, setLastLocalSavedTime] = useState<string | null>(null);
  const [localDraftNotice, setLocalDraftNotice] = useState<{
    time: string;
    itemsCount: number;
  } | null>(null);
  // Lo que hay en la nube (partidas y su versión): al sincronizar solo se envían las que cambiaron desde ahí
  const enNubeRef = useRef<VersionNube | null>(null);
  // Lo último que se ve en M₃: si se editó algo mientras se sincronizaba, sigue pendiente
  const enPantallaRef = useRef({ items, semanas });
  enPantallaRef.current = { items, semanas };
  const [toastMessage, setToastMessage] = useState<{
    type: 'success' | 'info';
    text: string;
  } | null>(null);
  // Versión de la nube de la que parte lo que se ve en M₃ y hora del último cambio local:
  // con ellas se decide, al cargar y al pulsar Cloud, si la nube tiene algo más reciente.
  const baseNubeRef = useRef<string | undefined>(undefined);
  const cambioLocalRef = useRef<string>('');
  const localSaveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const pendingActividadUpdatesRef = useRef<Map<string, Partial<Actividad>>>(new Map());
  const actividadUpdateTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  // Debounced queue to sync updates with parent App without blocking the UI thread during rapid cell transitions
  const queueActividadUpdate = (activityId: string, updates: Partial<Actividad>) => {
    if (!onUpdateActividad) return;
    const current = pendingActividadUpdatesRef.current.get(activityId) || {};
    pendingActividadUpdatesRef.current.set(activityId, { ...current, ...updates });

    if (actividadUpdateTimeoutRef.current) {
      clearTimeout(actividadUpdateTimeoutRef.current);
    }
    actividadUpdateTimeoutRef.current = setTimeout(() => {
      if (pendingActividadUpdatesRef.current.size > 0 && onUpdateActividad) {
        const pending = new Map(pendingActividadUpdatesRef.current);
        pendingActividadUpdatesRef.current.clear();
        pending.forEach((upds, actId) => {
          onUpdateActividad(actId, upds);
        });
      }
    }, 600);
  };

  // Flush pending updates on unmount
  useEffect(() => {
    return () => {
      if (actividadUpdateTimeoutRef.current) {
        clearTimeout(actividadUpdateTimeoutRef.current);
      }
      if (pendingActividadUpdatesRef.current.size > 0 && onUpdateActividad) {
        const pending = new Map(pendingActividadUpdatesRef.current);
        pendingActividadUpdatesRef.current.clear();
        pending.forEach((upds, actId) => {
          onUpdateActividad(actId, upds);
        });
      }
    };
  }, [onUpdateActividad]);

  // View settings
  // 'qty': solo cantidades físicas | 'econ': solo avance económico ($) | 'dual': ambas
  const [viewMode, setViewMode] = useState<'qty' | 'econ' | 'dual'>('qty');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [filterSubc, setFilterSubc] = useState<string>('all');
  const [filterAvance, setFilterAvance] = useState<'all' | 'con_avance' | 'sin_avance' | 'saldo_pendiente'>('all');
  const [itemsPerPage, setItemsPerPage] = useState<number>(50);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Full-screen XLS Sheet mode state
  const [isXlsMode, setIsXlsMode] = useState<boolean>(true);

  const [hierarchyMode, setHierarchyMode] = useState<MasterHierarchyMode>('wbs');
  const [hierarchyLevel, setHierarchyLevel] = useState<string>('0');
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());
  const [selectedYear, setSelectedYear] = useState<string>(() => String(new Date().getFullYear()));

  // Al editar un valor solo se rehace la rama de esa partida; el árbol entero, cuando cambia lo que lo forma
  const arbolRef = useRef<{ items: MasterCdoItem[]; semanas: MasterCdoWeek[]; actividades: Actividad[]; modo: MasterHierarchyMode; arbol: ArbolMaster } | null>(null);
  const { nodeMap, rootKeys } = useMemo(() => {
    const p = arbolRef.current;
    const arbol = (p && p.semanas === semanas && p.actividades === actividades && p.modo === hierarchyMode
      && actualizarArbol(p.arbol, p.items, items, semanas)) || buildMasterHierarchyTree(items, semanas, actividades, hierarchyMode);
    arbolRef.current = { items, semanas, actividades, modo: hierarchyMode, arbol };
    return arbol;
  }, [items, semanas, actividades, hierarchyMode]);
  
  // We don't have 'nodes' array natively returned anymore, so we build it flat or use rootKeys. 
  // Let's just create a flat 'nodes' array from nodeMap values to keep compatibility with existing filtering code.
  const nodes = useMemo(() => Array.from(nodeMap.values()), [nodeMap]);

  const toggleNodeExpand = (key: string) => {
    setExpandedKeys(prev => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  // Las actividades p6 (agrupan sus rubros) se muestran plegadas aunque se desplieguen todos los niveles
  const esGrupoP6 = (n: { activityId?: string; itemRef?: { activityId?: string } }) =>
    /p6/i.test(String(n.activityId || n.itemRef?.activityId || ''));
  const expandAllNodes = () => {
    const allKeys = new Set<string>();
    nodes.forEach(n => {
      if (!n.esHoja && !esGrupoP6(n)) {
        allKeys.add(n.key);
      }
    });
    setExpandedKeys(allKeys);
    setHierarchyLevel('all');
  };

  const collapseAllNodes = () => {
    setExpandedKeys(new Set<string>());
    setHierarchyLevel('0');
  };

  const subcontratistasList = useMemo(() => {
    const subs = new Set<string>();
    items.forEach(item => {
      if (item.subcontratista) subs.add(item.subcontratista);
    });
    return Array.from(subs).sort();
  }, [items]);

  const [isWbsEditorOpen, setIsWbsEditorOpen] = useState<boolean>(false);
  const [showAttributeCols, setShowAttributeCols] = useState<boolean>(false);
  // Toolbar / Filters card collapse state (collapsed by default)
  const [isToolbarExpanded, setIsToolbarExpanded] = useState<boolean>(false);
  // Activity ID attributes editing modal
  const [editingActivityAttributes, setEditingActivityAttributes] = useState<{
    item: MasterCdoItem;
    activityId: string;
  } | null>(null);

  // Inline editing state: { itemId, weekId, value, originalValue }
  const [editingCell, setEditingCell] = useState<{
    itemId: string;
    field: 'qty' | 'econ' | 'precio' | 'step' | 'cantPres';
    weekId?: string;
  } | null>(null);
  const [editInputValue, setEditInputValue] = useState<string>('');
  const editInputRef = useRef<HTMLInputElement>(null);

  // Modal: Add new week
  const [showAddWeekModal, setShowAddWeekModal] = useState<boolean>(false);
  const [newWeekDate, setNewWeekDate] = useState<string>(() => {
    const today = new Date();
    return today.toISOString().split('T')[0];
  });
  const [newWeekLabel, setNewWeekLabel] = useState<string>('');

  // Cargar CDO dropdown menu & source selection state
  const [isLoadCdoMenuOpen, setIsLoadCdoMenuOpen] = useState<boolean>(false);
  const loadCdoMenuRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const hasInitializedRef = useRef<boolean>(false);
  const cancelLoadRef = useRef<boolean>(false);

  // Close Cargar CDO menu on outside click
  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (loadCdoMenuRef.current && !loadCdoMenuRef.current.contains(e.target as Node)) {
        setIsLoadCdoMenuOpen(false);
      }
    };
    if (isLoadCdoMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isLoadCdoMenuOpen]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setIsLoading(true);
      setLoadingMsg(`Procesando archivo ${file.name}...`);
      const parsedData = await parseMasterCdoFromExcel(file, (pct, msg) => {
        setLoadingProgress(pct);
        setLoadingMsg(msg);
      });
      if (parsedData.items.length > 0) {
        cargarItems(parsedData.items);
        setSemanas(parsedData.semanas);
        setFileName(file.name);
        setHasUnsavedCloudChanges(true);
        setCloudSaveStatus('pending');
        cambioLocalRef.current = new Date().toISOString();
        saveLocalMasterDraft(planId, file.name, parsedData.items, parsedData.semanas, false, baseNubeRef.current);
      }
    } catch (err: any) {
      console.error(err);
      alert('Error cargando el archivo: ' + err.message);
    } finally {
      setIsLoading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // 1. Initial Load: Respects local drafts and cloud with quota-aware error handling
  useEffect(() => {
    if (hasInitializedRef.current) return;
    hasInitializedRef.current = true;
    let isMounted = true;

    async function initMasterData() {
      setIsLoading(true);
      setLoadingProgress(15);
      setLoadingMsg('Verificando datos locales y nube...');

      // Load local draft first
      let localDraft: any = null;
      try {
        localDraft = await loadLocalMasterDraft('master_cdo_default');
      } catch (eDraft) {
        console.warn('Error reading local draft:', eDraft);
      }

      // Antes de usar el borrador local, ver si la nube tiene una versión más reciente
      if (localDraft && localDraft.items && localDraft.items.length > 0) {
        setLoadingMsg('Comparando el borrador local con la nube...');
        try {
          const meta = await loadMasterCdoMetaFromCloud();
          if (meta && nubeMasReciente(meta.updatedAt, localDraft)) {
            const cloudData = await loadLatestMasterCdoFromCloud((pct, msg) => {
              if (isMounted) { setLoadingProgress(pct); setLoadingMsg(`La nube tiene una versión más reciente: ${msg}`); }
            }, 35000);
            if (!isMounted) return;
            if (cloudData && cloudData.items && cloudData.items.length > 0) {
              await presentarNube(cloudData, localDraft);
              setIsLoading(false);
              return;
            }
          }
        } catch (eMeta) {
          console.warn('No se pudo comparar con la nube; se usa el borrador local:', eMeta);
        }
      }

      // Priority 1: If local draft exists with items, use it immediately
      if (localDraft && localDraft.items && localDraft.items.length > 0) {
        if (!isMounted) return;
        baseNubeRef.current = localDraft.cloudUpdatedAt;
        cambioLocalRef.current = localDraft.updatedAt;
        cargarItems(completarVentasSemanales(localDraft.items));
        setSemanas(localDraft.semanas || []);
        setFileName(localDraft.fileName || 'Master_CDO_Online.xlsx');
        setPlanId(localDraft.planId || 'master_cdo_default');
        setHasUnsavedCloudChanges(!localDraft.isSyncedWithCloud);
        setCloudSaveStatus(localDraft.isSyncedWithCloud ? 'synced' : 'pending');
        const timeStr = new Date(localDraft.updatedAt).toLocaleTimeString();
        setLastLocalSavedTime(timeStr);
        if (!localDraft.isSyncedWithCloud) {
          setLocalDraftNotice({
            time: timeStr,
            itemsCount: localDraft.items.length
          });
        }
        setIsLoading(false);

        // Silently check cloud in background without blocking UI
        loadLatestMasterCdoFromCloud(undefined, 25000)
          .then(cloudData => {
            if (isMounted && cloudData) {
              enNubeRef.current = { items: cloudData.items, updatedAt: cloudData.planDoc.updatedAt };
              setLastCloudSavedTime(cloudData.planDoc.updatedAt ? new Date(cloudData.planDoc.updatedAt).toLocaleTimeString() : 'Hoy');
            }
          })
          .catch(err => {
            if (String(err?.message).includes('QUOTA_EXCEEDED') || err?.code === 'resource-exhausted') {
              if (isMounted) setCloudQuotaExceeded(true);
            }
          });
        return;
      }

      // Priority 2: No local draft found in browser, query the cloud (D1)
      try {
        const cloudData = await loadLatestMasterCdoFromCloud((pct, msg) => {
          if (isMounted && !cancelLoadRef.current) {
            setLoadingProgress(pct);
            setLoadingMsg(msg);
          }
        }, 35000);

        if (!isMounted || cancelLoadRef.current) return;

        if (cloudData && cloudData.items && cloudData.items.length > 0) {
          enNubeRef.current = { items: cloudData.items, updatedAt: cloudData.planDoc.updatedAt };
          baseNubeRef.current = cloudData.planDoc.updatedAt || undefined;
          cambioLocalRef.current = cloudData.planDoc.updatedAt || new Date().toISOString();
          cargarItems(completarVentasSemanales(cloudData.items));
          setSemanas(cloudData.planDoc.semanas || []);
          setFileName(cloudData.planDoc.fileName || 'Master_CDO_Online.xlsx');
          setPlanId(cloudData.planDoc.id || 'master_cdo_default');
          setHasUnsavedCloudChanges(false);
          setCloudSaveStatus('synced');
          setLastLocalSavedTime(new Date().toLocaleTimeString());
          setLastCloudSavedTime(cloudData.planDoc.updatedAt ? new Date(cloudData.planDoc.updatedAt).toLocaleTimeString() : 'Hoy');
          saveLocalMasterDraft(cloudData.planDoc.id || 'master_cdo_default', cloudData.planDoc.fileName || 'Master_CDO_Online.xlsx', cloudData.items, cloudData.planDoc.semanas || [], true, cloudData.planDoc.updatedAt || undefined);
          setIsLoading(false);
          return;
        }
      } catch (err: any) {
        console.warn('Error cargando Master CDO desde la nube:', err);
        const isQuota = String(err?.message).includes('QUOTA_EXCEEDED') ||
                        err?.code === 'resource-exhausted' ||
                        String(err?.message).toLowerCase().includes('quota');
        if (isQuota && isMounted) {
          setCloudQuotaExceeded(true);
        }
      }

      // Priority 3: Fallback when no draft or cloud data is available
      if (!isMounted) return;
      if (actividades && actividades.length > 0) {
        const seed = initializeMasterCdoFromActividades(actividades, mapaColumnasMes);
        cargarItems(seed.items);
        setSemanas(seed.semanas);
        setFileName('Master_CDO_Proyecto_Actual.xlsx');
        setPlanId('master_cdo_default');
        setHasUnsavedCloudChanges(true);
        setCloudSaveStatus('pending');
      } else {
        setSemanas([
          { id: '2026-02-06', fecha: '2026-02-06', label: 'Sem 06-Feb' },
          { id: '2026-02-13', fecha: '2026-02-13', label: 'Sem 13-Feb' },
          { id: '2026-02-20', fecha: '2026-02-20', label: 'Sem 20-Feb' },
          { id: '2026-02-27', fecha: '2026-02-27', label: 'Sem 27-Feb' },
        ]);
        setItems([]);
      }
      setIsLoading(false);
    }

    initMasterData();

    return () => {
      isMounted = false;
    };
  }, [actividades, mapaColumnasMes]);

  // Focus on input when editing cell starts
  useEffect(() => {
    if (editingCell && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.select();
    }
  }, [editingCell]);

  // Protection: alert before leaving the tab if there are unsaved cloud changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedCloudChanges) {
        e.preventDefault();
        e.returnValue = 'Tienes cambios de avance pendientes de guardar en la nube. ¿Seguro que deseas salir?';
        return 'Tienes cambios de avance pendientes de guardar en la nube. ¿Seguro que deseas salir?';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [hasUnsavedCloudChanges]);

  // Trigger local data update (Cloud auto-save is DISABLED; saves locally immediately)
  const triggerDataChange = (updatedItems: MasterCdoItem[], updatedSemanas: MasterCdoWeek[]) => {
    cambioLocalRef.current = new Date().toISOString();
    setHasUnsavedCloudChanges(true);
    setCloudSaveStatus('pending');

    // Debounced save to local storage/IndexedDB (200ms) to ensure continuous local persistence
    if (localSaveTimeoutRef.current) {
      clearTimeout(localSaveTimeoutRef.current);
    }
    localSaveTimeoutRef.current = setTimeout(async () => {
      try {
        await saveLocalMasterDraft(planId, fileName, updatedItems, updatedSemanas, false, baseNubeRef.current);
        setLastLocalSavedTime(new Date().toLocaleTimeString());
      } catch (err) {
        console.warn('Error al guardar borrador local:', err);
      }
    }, 200);
  };

  // Explicit Manual Local Save
  const handleManualLocalSave = async () => {
    try {
      await saveLocalMasterDraft(planId, fileName, items, semanas, !hasUnsavedCloudChanges, baseNubeRef.current);
      const timeStr = new Date().toLocaleTimeString();
      setLastLocalSavedTime(timeStr);
      setToastMessage({
        type: 'success',
        text: `Borrador guardado localmente (${timeStr}). Tus avances están protegidos en este navegador.`
      });
      setTimeout(() => setToastMessage(null), 3500);
    } catch (err: any) {
      console.error('Error guardando borrador localmente:', err);
      alert(`Error al guardar localmente: ${err.message || err}`);
    }
  };

  // Explicit Save to Cloud (Triggered ONLY when user finishes giving progress)
  const fechaHoraCorta = (iso?: string) => {
    const t = Date.parse(iso || '');
    return Number.isFinite(t) ? new Date(t).toLocaleString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
  };

  /**
   * Presenta en M₃ la versión de la nube (más reciente que la local). Si lo local tenía cambios sin
   * sincronizar, se guarda antes una copia de respaldo en este navegador (RESPALDO_BORRADOR_ID).
   */
  const presentarNube = async (
    cloudData: { planDoc: MasterCdoPlanDoc; items: MasterCdoItem[] },
    localPrevio: { items: MasterCdoItem[]; semanas: MasterCdoWeek[]; fileName: string; planId?: string; isSyncedWithCloud?: boolean; updatedAt?: string } | null
  ) => {
    const conRespaldo = !!(localPrevio && !localPrevio.isSyncedWithCloud && localPrevio.items?.length);
    if (conRespaldo) {
      await saveLocalMasterDraft(RESPALDO_BORRADOR_ID, localPrevio!.fileName, localPrevio!.items, localPrevio!.semanas || [], false);
    }
    const pd = cloudData.planDoc;
    const sem = pd.semanas || [];
    const nombre = pd.fileName || 'Master_CDO_Online.xlsx';
    baseNubeRef.current = pd.updatedAt || undefined;
    cambioLocalRef.current = pd.updatedAt || new Date().toISOString();
    enNubeRef.current = { items: cloudData.items, updatedAt: pd.updatedAt };
    cargarItems(completarVentasSemanales(cloudData.items));
    setSemanas(sem);
    setFileName(nombre);
    setPlanId(pd.id || 'master_cdo_default');
    setHasUnsavedCloudChanges(false);
    setCloudSaveStatus('synced');
    setLocalDraftNotice(null);
    setLastCloudSavedTime(pd.updatedAt ? new Date(pd.updatedAt).toLocaleTimeString() : 'Hoy');
    setLastLocalSavedTime(new Date().toLocaleTimeString());
    await saveLocalMasterDraft(pd.id || 'master_cdo_default', nombre, cloudData.items, sem, true, pd.updatedAt || undefined);
    setToastMessage({
      type: 'info',
      text: `La nube tenía una versión más reciente (${fechaHoraCorta(pd.updatedAt)}${pd.updatedBy ? ` · ${pd.updatedBy}` : ''}) que la de M₃ (${fechaHoraCorta(localPrevio?.updatedAt)}): se presenta la de la nube y no se sobrescribió.`
        + (conRespaldo ? ' Tus cambios locales sin sincronizar quedaron como respaldo en este navegador.' : ''),
    });
    setTimeout(() => setToastMessage(null), 9000);
  };

  const saveToCloud = async (
    itemsToSave: MasterCdoItem[] = items,
    semanasToSave: MasterCdoWeek[] = semanas
  ) => {
    if (isSavingCloud || itemsToSave.length === 0) return;
    setIsSavingCloud(true);
    setCloudSaveStatus('saving');
    setCloudErrorMsg('');

    try {
      const currentId = planId || 'master_cdo_default';
      // ¿Qué está más actualizado, lo de M₃ o la nube? Si es la nube, se presenta en M₃ en vez de pisarla.
      const meta = await loadMasterCdoMetaFromCloud(currentId);
      const local = { updatedAt: cambioLocalRef.current, isSyncedWithCloud: !hasUnsavedCloudChanges, cloudUpdatedAt: baseNubeRef.current };
      if (meta && nubeMasReciente(meta.updatedAt, local)) {
        const cloudData = await loadLatestMasterCdoFromCloud(undefined, 35000);
        if (cloudData && cloudData.items && cloudData.items.length > 0) {
          await presentarNube(cloudData, { items: itemsToSave, semanas: semanasToSave, fileName, planId: currentId, isSyncedWithCloud: !hasUnsavedCloudChanges, updatedAt: cambioLocalRef.current });
          return;
        }
      }
      const guardadoEn = await saveMasterCdoToCloud(
        currentId,
        fileName,
        itemsToSave,
        semanasToSave,
        userName,
        meta?.updatedAt,
        enNubeRef.current
      );
      enNubeRef.current = { items: itemsToSave, updatedAt: guardadoEn };
      baseNubeRef.current = guardadoEn;
      const timeStr = new Date().toLocaleTimeString();
      const { items: enPantalla, semanas: semanasEnPantalla } = enPantallaRef.current;
      const alDia = enPantalla === itemsToSave && semanasEnPantalla === semanasToSave;
      setHasUnsavedCloudChanges(!alDia);
      setCloudSaveStatus(alDia ? 'synced' : 'pending');
      setLastCloudSavedTime(timeStr);
      setLocalDraftNotice(null);

      await saveLocalMasterDraft(currentId, fileName, enPantalla, semanasEnPantalla, alDia, guardadoEn);
      setLastLocalSavedTime(timeStr);

      setToastMessage({
        type: 'success',
        text: `Sincronización en la nube exitosa (${timeStr})`
      });
      setTimeout(() => setToastMessage(null), 3500);
    } catch (err: any) {
      console.error('Error guardando en la nube:', err);
      setCloudSaveStatus('error');
      
      const isQuota = String(err?.message).includes('QUOTA_EXCEEDED') ||
                      err?.code === 'resource-exhausted' ||
                      String(err?.message).toLowerCase().includes('quota');
                      
      if (isQuota) {
        setCloudQuotaExceeded(true);
        setCloudErrorMsg('Cuota diaria de base de datos agotada.');
        alert('Se ha alcanzado el límite gratuito de lecturas/escrituras en la base de datos hoy. Se ha guardado una copia local de seguridad. Podrás sincronizar a la nube mañana cuando se reinicie la cuota.');
      } else {
        setCloudErrorMsg(err.message || 'Error desconocido al guardar en la nube.');
        alert(`Error guardando en la nube: ${err.message || err}\n\nLos cambios permanecen guardados localmente en este navegador.`);
      }
    } finally {
      setIsSavingCloud(false);
    }
  };

  const handleExportExcel = () => {
    exportMasterCdoToExcel(items, semanas, fileName).catch(e => {
      console.error('Error al exportar M₃:', e);
      alert(`No se pudo exportar el Excel: ${e?.message || e}`);
    });
  };

  const handleUpdateItemQuantityFromXls = (itemId: string, weekId: string, qty: number) => {
    const existingVal = items.find(i => i.id === itemId)?.cantidadesSemanales[weekId] || 0;
    if (existingVal === qty) return;
    
    const newItems = items.map(item => {
      if (item.id !== itemId) return item;
      // Venta de la semana como la columna «Total» del cdo del Master:
      // =IFERROR(ROUND(Cantidad × Precio (G) × Step (H), 2), 0)
      const ventasSemanales = { ...(item.ventasSemanales || {}) };
      const v = ventaSemanal(qty, item.precio, item.step);
      if (v) ventasSemanales[weekId] = v; else delete ventasSemanales[weekId];
      return {
        ...item,
        cantidadesSemanales: {
          ...item.cantidadesSemanales,
          [weekId]: qty
        },
        ventasSemanales
      };
    });
    setItems(newItems);
    triggerDataChange(newItems, semanas);
  };

  const handleUpdateItemPropertyFromXls = (itemId: string, field: 'precio' | 'step' | 'cantPres', val: number) => {
    const existingVal = (items.find(i => i.id === itemId) as any)?.[field === 'cantPres' ? 'cantidadPresupuesto' : field] || 0;
    if (existingVal === val) return;

    const newItems = items.map(item => {
      if (item.id !== itemId) return item;
      const key = field === 'cantPres' ? 'cantidadPresupuesto' : field;
      const updated = { ...item, [key]: val };
      // Igual que la Col I del CDO: ROUND(Cantidad × Precio, 2) × Step
      updated.venta = calcularVenta(updated.cantidadPresupuesto, updated.precio, updated.step);
      return updated;
    });
    setItems(newItems);
    triggerDataChange(newItems, semanas);
  };

  const handleUpdateItemStringPropertyFromXls = (itemId: string, field: string, val: string) => {
    const existing = items.find(i => i.id === itemId);
    if (!existing) return;
    const prevVal = String((existing as any)[field] ?? '').trim();
    const nextVal = String(val ?? '').trim();
    if (prevVal === nextVal) return;

    let targetActId: string | null = existing.activityId || existing.idOrig || existing.id || null;
    const newItems = items.map(item => {
      if (item.id !== itemId) return item;
      return {
        ...item,
        [field]: nextVal
      };
    });

    setItems(newItems);
    triggerDataChange(newItems, semanas);

    if (targetActId) {
      queueActividadUpdate(targetActId, { [field]: nextVal });
    }
  };

  const handleAddWeekSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWeekDate) return;
    
    const weekId = newWeekDate;
    
    if (semanas.some(s => s.id === weekId)) {
      alert('Ya existe una semana con esa fecha.');
      return;
    }
    
    let finalLabel = newWeekLabel;
    if (!finalLabel) {
      const [y, m, d] = newWeekDate.split('-');
      const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
      finalLabel = `Sem ${d}-${months[parseInt(m)-1]}`;
    }
    
    const newWeek: MasterCdoWeek = {
      id: weekId,
      fecha: newWeekDate,
      label: finalLabel
    };
    
    const newSemanas = [...semanas, newWeek].sort((a, b) => a.fecha.localeCompare(b.fecha));
    
    setSemanas(newSemanas);
    triggerDataChange(items, newSemanas);
    setShowAddWeekModal(false);
    setNewWeekDate('');
    setNewWeekLabel('');
    setToastMessage({
      type: 'success',
      text: `Nueva semana agregada: ${finalLabel}`
    });
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleRemoveWeek = (weekId: string, label: string) => {
    if (!window.confirm(`¿Seguro que deseas eliminar la semana "${label}"? Se perderán los avances ingresados en esta columna.`)) {
      return;
    }
    
    const newSemanas = semanas.filter(s => s.id !== weekId);
    
    // Also remove from items
    const newItems = items.map(item => {
      const { [weekId]: removedCant, ...restCant } = item.cantidadesSemanales || {};
      const newVentas = { ...(item.ventasSemanales || {}) };
      delete newVentas[weekId];
      return {
        ...item,
        cantidadesSemanales: restCant,
        ventasSemanales: newVentas
      };
    });
    
    setSemanas(newSemanas);
    setItems(newItems);
    triggerDataChange(newItems, newSemanas);
    setToastMessage({
      type: 'success',
      text: `Semana ${label} eliminada correctamente.`
    });
    setTimeout(() => setToastMessage(null), 3000);
  };

  const handleSaveActivityAttributes = (itemId: string, activityId: string, updates: Partial<Actividad>) => {
    // Also update local master CDO item
    const newItems = items.map(item => {
      if (item.id === itemId) {
        return {
          ...item,
          ...updates
        };
      }
      return item;
    });
    setItems(newItems);
    triggerDataChange(newItems, semanas);

    // Call queueActividadUpdate to sync globally cleanly
    queueActividadUpdate(activityId, updates);
  };

  const handleHierarchyLevelChange = (lvl: string) => {
    setHierarchyLevel(lvl);
    if (lvl === 'all') {
      expandAllNodes();
    } else if (lvl === '0') {
      collapseAllNodes();
    } else {
      const targetDepth = parseInt(lvl, 10);
      const newExpanded = new Set<string>();
      
      nodes.forEach(n => {
        if (!n.esHoja && n.depth < targetDepth && !esGrupoP6(n)) {
          newExpanded.add(n.key);
        }
      });
      setExpandedKeys(newExpanded);
    }
  };

  // Prepare UI data
  const currentCalendarYear = useMemo(() => String(new Date().getFullYear()), []);
  const availableYears = useMemo(() => getAvailableWeekYears(semanas), [semanas]);
  const latestYear = availableYears[availableYears.length - 1] || currentCalendarYear;
  
  // Prioritize current year in course, fallback to latest project year
  const defaultYear = useMemo(() => {
    if (availableYears.includes(currentCalendarYear)) {
      return currentCalendarYear;
    }
    return latestYear;
  }, [availableYears, currentCalendarYear, latestYear]);
  
  // Set default selected year to current year in course if not set or not in available years
  useEffect(() => {
    if (availableYears.length > 0) {
      if (!selectedYear || (selectedYear !== 'all' && (!availableYears.includes(selectedYear) || selectedYear === 'latest'))) {
        setSelectedYear(defaultYear);
      }
    }
  }, [availableYears, defaultYear, selectedYear]);

  const displayedWeeks = useMemo(() => {
    if (selectedYear === 'all') return semanas;
    const yearToUse = selectedYear === 'latest' ? defaultYear : selectedYear;
    return semanas.filter(s => extractWeekYear(s) === yearToUse);
  }, [semanas, selectedYear, defaultYear]);

  const totales = useMemo(() => calculateMasterTotals(items, semanas), [items, semanas]);

  const visibleNodes = useMemo(() => {
    // the method signature for getVisibleHierarchyNodes probably changed. Let's fallback to flat visible list.
    return getVisibleHierarchyNodes(nodeMap, rootKeys, expandedKeys, filterSubc, filterAvance, searchTerm);
  }, [nodeMap, rootKeys, expandedKeys, filterSubc, filterAvance, searchTerm]);

  // Handle loading states
  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-[500px] bg-slate-50 rounded-3xl border border-slate-200">
        <Loader2 className="w-12 h-12 text-indigo-600 animate-spin mb-4" />
        <p className="text-sm font-bold text-slate-700 animate-pulse">{loadingMsg}</p>
        <div className="w-64 h-2 bg-slate-200 rounded-full mt-4 overflow-hidden">
          <div 
            className="h-full bg-indigo-600 transition-all duration-300 ease-out"
            style={{ width: `${loadingProgress}%` }}
          />
        </div>
        <button
          type="button"
          onClick={() => {
            cancelLoadRef.current = true;
            setIsLoading(false);
            if (!items || items.length === 0) {
              if (actividades && actividades.length > 0) {
                const seed = initializeMasterCdoFromActividades(actividades, mapaColumnasMes);
                cargarItems(seed.items);
                setSemanas(seed.semanas);
                setFileName('Master_CDO_Proyecto_Actual.xlsx');
                setPlanId('master_cdo_default');
                setHasUnsavedCloudChanges(true);
                setCloudSaveStatus('pending');
              } else {
                setSemanas([
                  { id: '2026-02-06', fecha: '2026-02-06', label: 'Sem 06-Feb' },
                  { id: '2026-02-13', fecha: '2026-02-13', label: 'Sem 13-Feb' },
                  { id: '2026-02-20', fecha: '2026-02-20', label: 'Sem 20-Feb' },
                  { id: '2026-02-27', fecha: '2026-02-27', label: 'Sem 27-Feb' },
                ]);
              }
            }
          }}
          className="mt-6 px-4 py-2 bg-white border border-slate-300 rounded-xl text-slate-700 text-sm font-bold shadow-sm hover:bg-slate-50 transition-colors"
        >
          Ingresar sin cargar de la nube
        </button>
      </div>
    );
  }

  // Handle Quota Exceeded Block
  if (cloudQuotaExceeded && (!items || items.length === 0)) {
    return (
      <div className="flex flex-col items-center justify-center h-[500px] bg-slate-50 rounded-3xl border border-red-200 p-8 text-center">
        <AlertTriangle className="w-16 h-16 text-red-500 mb-4" />
        <h3 className="text-xl font-black text-slate-900 mb-2">Límite de Base de Datos Alcanzado</h3>
        <p className="text-sm font-medium text-slate-600 max-w-lg mb-6">
          Se ha agotado el límite gratuito diario de operaciones de la base de datos.
          No se pudieron cargar los datos del proyecto.
        </p>
        <p className="text-xs text-slate-500 max-w-md bg-white p-4 rounded-xl border border-slate-200">
          La cuota se reinicia automáticamente en 24 horas. Para seguir trabajando, debes esperar o cargar un archivo Excel local.
        </p>
      </div>
    );
  }

  return (
    <div className="h-full bg-slate-50 flex flex-col relative w-full overflow-hidden">
      {/* 4. MODAL: AGREGAR NUEVA SEMANA */}
      {showAddWeekModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4 z-[99] animate-fade-in">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="p-2 bg-indigo-50 text-indigo-600 rounded-xl">
                  <Calendar className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">Agregar Nueva Semana de Avance</h3>
                  <p className="text-[11px] text-slate-500 font-medium">Crea una nueva columna de corte semanal en el Master CDO.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAddWeekModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAddWeekSubmit} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">
                  Fecha de Corte Semanal (ISO):
                </label>
                <input
                  type="date"
                  value={newWeekDate}
                  onChange={e => setNewWeekDate(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-slate-600 block mb-1">
                  Etiqueta de la Columna (opcional):
                </label>
                <input
                  type="text"
                  value={newWeekLabel}
                  onChange={e => setNewWeekLabel(e.target.value)}
                  placeholder="Ej. Sem 06-Mar-2026"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-medium"
                />
                <p className="text-[10px] text-slate-400 mt-1">
                  Si se deja vacío, se nombrará automáticamente a partir de la fecha seleccionada.
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAddWeekModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs active:scale-95 transition-all cursor-pointer"
                >
                  Confirmar y Agregar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. MODAL: EDITAR ATRIBUTOS DEL ACTIVITY ID */}
      <ActivityAttributesModal
        isOpen={!!editingActivityAttributes}
        onClose={() => setEditingActivityAttributes(null)}
        item={editingActivityAttributes?.item || null}
        actividad={
          editingActivityAttributes
            ? actividades.find(
                a =>
                  (a.activityId && a.activityId === editingActivityAttributes.activityId) ||
                  a.id === editingActivityAttributes.activityId ||
                  (a.idOrig && a.idOrig === editingActivityAttributes.activityId)
              )
            : null
        }
        
                availableOptions={{
          macros: [],
          grupos: [],
          tipos: [],
          partidas: [],
          caps: [],
          scaps: [],
          componentes: [],
          units: [],
          subcs: []
        }}
        onSave={(itemId, activityId, updates) => {
          handleSaveActivityAttributes(itemId, activityId, updates);
          setToastMessage({
            type: 'success',
            text: `Atributos actualizados para ${activityId || 'la partida'}.`
          });
          setTimeout(() => setToastMessage(null), 4000);
        }}
      />

      <input type="file" ref={fileInputRef} className="hidden" accept=".xlsx,.xls" onChange={handleFileUpload} />
      {/* 6. VISTA MAXIMIZADA HOJA EXCEL */}
      <MasterXlsSheetView
        isOpen={true}
        onLoadExcel={() => fileInputRef.current?.click()}
        onBack={onBack}
        nodes={visibleNodes}
        nodeMap={nodeMap}
        rootKeys={rootKeys}
        semanas={semanas}
        items={items}
        actividades={actividades}
        hojaPG004={hojaPG004 ?? null}
        totals={totales}
        viewMode={viewMode}
        setViewMode={setViewMode}
        hierarchyMode={hierarchyMode}
        setHierarchyMode={setHierarchyMode}
        hierarchyLevel={hierarchyLevel}
        onHierarchyLevelChange={handleHierarchyLevelChange}
        expandedKeys={expandedKeys}
        toggleNodeExpand={toggleNodeExpand}
        expandNodeKeys={ks => setExpandedKeys(prev => { const n = new Set(prev); ks.forEach(k => n.add(k)); return n; })}
        setExpandedKeys={setExpandedKeys}
        expandAllNodes={expandAllNodes}
        collapseAllNodes={collapseAllNodes}
        searchTerm={searchTerm}
        setSearchTerm={setSearchTerm}
        filterSubc={filterSubc}
        setFilterSubc={setFilterSubc}
        subcontratistasList={subcontratistasList}
        filterAvance={filterAvance}
        setFilterAvance={setFilterAvance}
        onOpenAttributesModal={(item, activityId) => {
          setEditingActivityAttributes({ item, activityId });
        }}
        onAddWeek={() => setShowAddWeekModal(true)}
        onRemoveWeek={handleRemoveWeek}
        onSaveCloud={() => saveToCloud()}
        isSavingCloud={isSavingCloud}
        hasUnsavedCloudChanges={hasUnsavedCloudChanges}
        onExportExcel={handleExportExcel}
        onUpdateItemQuantity={handleUpdateItemQuantityFromXls}
        onUpdateItemProperty={handleUpdateItemPropertyFromXls}
        onUpdateItemStringProperty={handleUpdateItemStringPropertyFromXls}
        availableYears={availableYears}
        selectedYear={selectedYear}
        setSelectedYear={setSelectedYear}
        latestYear={latestYear}
        displayedWeeks={displayedWeeks}
        showAttributeCols={showAttributeCols}
        setShowAttributeCols={setShowAttributeCols}
        onOpenWbsEditor={() => setIsWbsEditorOpen(true)}
        onSaveLocal={() => {
          const currentId = planId || 'master_cdo_default';
          saveLocalMasterDraft(currentId, fileName, items, semanas, false, baseNubeRef.current);
          setLastLocalSavedTime(new Date().toLocaleTimeString());
          setLocalDraftNotice(null);
          setToastMessage({ type: 'success', text: 'Guardado localmente como borrador.' });
        }}
      />

      <WbsHierarchyEditor
        isOpen={isWbsEditorOpen}
        onClose={() => setIsWbsEditorOpen(false)}
        actividades={isWbsEditorOpen ? actividades : SIN_ACTIVIDADES}
        onUpdateActividad={onUpdateActividad}
        onAddActividad={onAddActividad}
        onDeleteActividad={onDeleteActividad}
      />

      {/* Floating Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-[100] animate-bounce-in">
          <div
            className={`flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-xl border text-xs font-bold text-white ${
              toastMessage.type === 'success'
                ? 'bg-slate-900/95 border-emerald-500/50 shadow-emerald-950/20'
                : 'bg-slate-900/95 border-blue-500/50 shadow-blue-950/20'
            }`}
          >
            {toastMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-blue-400 shrink-0" />
            )}
            <span>{toastMessage.text}</span>
          </div>
        </div>
      )}
    </div>
  );
}
