/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useId, useEffect, useRef } from 'react';
import {
  TrendingUp,
  TrendingDown,
  Calendar,
  Layers,
  Users,
  HardHat,
  ShieldAlert,
  Sun,
  Moon,
  UserCheck,
  Building2,
  Filter,
  Check,
  Maximize2,
  BarChart3,
  Activity,
  Info
} from 'lucide-react';
import { PersonalRegistro, TipoPersonal } from '../types/personal';

interface PersonalTrendChartProps {
  allRegistros: PersonalRegistro[];
  filteredRegistros: PersonalRegistro[];
  ubicacionFilter: string;
  mesFilter: string | Set<string>;
  setMesFilter: (mes: string) => void;
  semanaFilter: string | Set<string>;
  setSemanaFilter?: (semana: string) => void;
  fechaFilter?: string | Set<string>;
  tipoFilter: 'all' | 'Directo' | 'Indirecto';
  setTipoFilter: (tipo: 'all' | 'Directo' | 'Indirecto') => void;
  empresaFilter: string;
  setEmpresaFilter: (emp: string) => void;
  frenteFilter: string;
  turnoFilter: 'all' | 'diurno' | 'noche';
  generoFilter: 'all' | 'hombres' | 'mujeres';
  searchQuery: string;
  availableMeses: [string, string][];
  availableSemanas?: [string, string][];
  hideQuickWeekSelector?: boolean;
  hideBottomSelectors?: boolean;
  defaultGranularity?: 'mensual' | 'semanal' | 'diario';
}

/** Colores corporativos de la curva de personal (decisión del 3-dic-2026): Directo azul marino, Indirecto lila claro. */
const COLOR_DIRECTO = '#312E81';
const COLOR_INDIRECTO = '#A5B4FC';

export interface MonthlyTrendDataPoint {
  mesKey: string;
  mesLabel: string;
  diasActivos: number;
  // Totales
  totalPersonal: number;
  directoTotal: number;
  indirectoTotal: number;
  hombresTotal: number;
  mujeresTotal: number;
  diurnoTotal: number;
  nocheTotal: number;
  // Promedios Diarios
  promTotal: number;
  promDirecto: number;
  promIndirecto: number;
  promHombres: number;
  promMujeres: number;
  promDiurno: number;
  promNoche: number;
  // Porcentajes
  pctDirecto: number;
  pctIndirecto: number;
  pctHombres: number;
  pctMujeres: number;
  // Top Empresa del periodo
  topEmpresa?: string;
  topEmpresaProm?: number;
  // MoM Delta vs periodo anterior
  deltaPromTotal?: number;
  deltaPromDirecto?: number;
  deltaPromIndirecto?: number;
}

export interface WeeklyTrendDataPoint {
  semanaKey: string;
  semanaLabel: string;
  mesKey?: string;
  diasActivos: number;
  // Totales
  totalPersonal: number;
  directoTotal: number;
  indirectoTotal: number;
  hombresTotal: number;
  mujeresTotal: number;
  diurnoTotal: number;
  nocheTotal: number;
  // Promedios Diarios
  promTotal: number;
  promDirecto: number;
  promIndirecto: number;
  promHombres: number;
  promMujeres: number;
  promDiurno: number;
  promNoche: number;
  // Porcentajes
  pctDirecto: number;
  pctIndirecto: number;
  pctHombres: number;
  pctMujeres: number;
  // Top Empresa de la semana
  topEmpresa?: string;
  topEmpresaProm?: number;
  // WoW Delta vs semana anterior
  deltaPromTotal?: number;
  deltaPromDirecto?: number;
  deltaPromIndirecto?: number;
}

export interface DailyTrendDataPoint {
  fecha: string;
  fechaIso: string;
  diaNumero: number;
  mesKey: string;
  mesLabel: string;
  semanaKey?: string;
  semanaLabel?: string;
  diasActivos: number;
  totalPersonal: number;
  directoTotal: number;
  indirectoTotal: number;
  hombresTotal: number;
  mujeresTotal: number;
  diurnoTotal: number;
  nocheTotal: number;
  promTotal: number;
  promDirecto: number;
  promIndirecto: number;
  promHombres: number;
  promMujeres: number;
  promDiurno: number;
  promNoche: number;
  pctDirecto?: number;
  pctIndirecto?: number;
  deltaPromTotal?: number;
  deltaPromDirecto?: number;
  deltaPromIndirecto?: number;
  empresasContadas: number;
}

export const PersonalTrendChart: React.FC<PersonalTrendChartProps> = ({
  allRegistros,
  filteredRegistros,
  ubicacionFilter,
  mesFilter,
  setMesFilter,
  semanaFilter,
  setSemanaFilter,
  fechaFilter,
  tipoFilter,
  setTipoFilter,
  empresaFilter,
  setEmpresaFilter,
  frenteFilter,
  turnoFilter,
  generoFilter,
  searchQuery,
  availableMeses,
  availableSemanas = [],
  hideQuickWeekSelector = false,
  hideBottomSelectors = false,
  defaultGranularity = 'mensual'
}) => {
  // Mode: 'promedio' (Promedio diario) | 'acumulado' (Total acumulado)
  const [metricMode, setMetricMode] = useState<'promedio' | 'acumulado'>('promedio');
  // Alto del gráfico al exportar el A3 del Resumen (decisión del 14-dic-2026): el exportador pide un alto menor con el
  // evento «a3-personal-alto» (px, o null para volver) y el viewBox mide eso mismo (escala 1:1, sin deformar los textos)
  const [altoA3, setAltoA3] = useState<number | null>(null);
  useEffect(() => {
    const f = (e: Event) => setAltoA3((e as CustomEvent<number | null>).detail ?? null);
    window.addEventListener('a3-personal-alto', f);
    return () => window.removeEventListener('a3-personal-alto', f);
  }, []);
  // Ancho real del gráfico (decisión del 15-dic-2026): el viewBox mide lo mismo que el SVG en pantalla para que la
  // escala sea 1:1; antes era 960 × 340 estirado a todo el ancho (×1,28 en horizontal, ×0,94 en vertical) y los
  // números y textos se veían ~36 % más anchos que la misma fuente en el resto del Resumen
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [anchoSvg, setAnchoSvg] = useState(960);
  useEffect(() => {
    const el = svgRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const medir = () => { const w = Math.round(el.getBoundingClientRect().width); if (w > 0) setAnchoSvg(w); };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Granularity: 'mensual' | 'semanal' | 'diario' (Default: mensual o definido por prop)
  const [granularity, setGranularity] = useState<'mensual' | 'semanal' | 'diario'>(defaultGranularity);
  // Visible lines toggles
  const [showDirecto, setShowDirecto] = useState<boolean>(true);
  const [showIndirecto, setShowIndirecto] = useState<boolean>(true);
  // Ids propios del SVG: Resumen y Personal muestran este gráfico a la vez y, con ids repetidos,
  // el gráfico visible tomaba el brillo y los rellenos del oculto y no dibujaba la línea del total.
  const svgId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [showTotal, setShowTotal] = useState<boolean>(true);
  /** Serie elegida en el gráfico (los botones la filtran): ambas apiladas, solo Directo o solo Indirecto. */
  const serieSel: 'total' | 'directo' | 'indirecto' = tipoFilter === 'Directo' || (showDirecto && !showIndirecto) ? 'directo' : tipoFilter === 'Indirecto' || (!showDirecto && showIndirecto) ? 'indirecto' : 'total';
  // Hovered Point index for Tooltip
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const hasMesFilterActive = useMemo(() => {
    if (!mesFilter || mesFilter === 'all') return false;
    if (mesFilter instanceof Set) return mesFilter.size > 0 && mesFilter.size < availableMeses.length;
    return Boolean(mesFilter);
  }, [mesFilter, availableMeses.length]);

  const hasSemanaFilterActive = useMemo(() => {
    if (!semanaFilter || semanaFilter === 'all') return false;
    if (semanaFilter instanceof Set) return semanaFilter.size > 0 && semanaFilter.size < (availableSemanas?.length || 0);
    return Boolean(semanaFilter);
  }, [semanaFilter, availableSemanas?.length]);

  const hasFechaFilterActive = useMemo(() => {
    if (!fechaFilter || fechaFilter === 'all') return false;
    if (fechaFilter instanceof Set) return fechaFilter.size > 0;
    return Boolean(fechaFilter);
  }, [fechaFilter]);

  // Compute Monthly Aggregated Trend Series (Sorted Chronologically)
  // Reflects filteredRegistros (filtrado exacto por meses, semanas, días y demás atributos)
  const monthlyTrendData: MonthlyTrendDataPoint[] = useMemo(() => {
    const map = new Map<string, {
      mesKey: string;
      mesLabel: string;
      fechas: Set<string>;
      directo: number;
      indirecto: number;
      total: number;
      hombres: number;
      mujeres: number;
      diurno: number;
      noche: number;
      empresasMap: Map<string, number>;
    }>();

    // Si hay filtro de meses activo, pre-popular únicamente los meses seleccionados
    if (hasMesFilterActive) {
      availableMeses
        .filter(([mKey]) => {
          if (mesFilter instanceof Set) return mesFilter.has(mKey);
          return mesFilter === mKey;
        })
        .forEach(([mKey, mLabel]) => {
          map.set(mKey, {
            mesKey: mKey,
            mesLabel: mLabel,
            fechas: new Set<string>(),
            directo: 0,
            indirecto: 0,
            total: 0,
            hombres: 0,
            mujeres: 0,
            diurno: 0,
            noche: 0,
            empresasMap: new Map<string, number>()
          });
        });
    } else if (!hasSemanaFilterActive && !hasFechaFilterActive) {
      // Si no hay filtro de periodos activo, pre-popular todos los meses disponibles para progresión cronológica completa
      availableMeses.forEach(([mKey, mLabel]) => {
        map.set(mKey, {
          mesKey: mKey,
          mesLabel: mLabel,
          fechas: new Set<string>(),
          directo: 0,
          indirecto: 0,
          total: 0,
          hombres: 0,
          mujeres: 0,
          diurno: 0,
          noche: 0,
          empresasMap: new Map<string, number>()
        });
      });
    }

    filteredRegistros.forEach(r => {
      if (!r.mesKey) return;
      if (!map.has(r.mesKey)) {
        map.set(r.mesKey, {
          mesKey: r.mesKey,
          mesLabel: r.mesLabel || r.mesKey,
          fechas: new Set<string>(),
          directo: 0,
          indirecto: 0,
          total: 0,
          hombres: 0,
          mujeres: 0,
          diurno: 0,
          noche: 0,
          empresasMap: new Map<string, number>()
        });
      }

      const item = map.get(r.mesKey)!;
      if (r.fecha) item.fechas.add(r.fecha);
      item.total += r.total;
      if (r.tipo === 'Directo') {
        item.directo += r.total;
      } else {
        item.indirecto += r.total;
      }
      item.hombres += r.h;
      item.mujeres += r.m;
      item.diurno += (r.hd + r.md);
      item.noche += (r.hn + r.mn);

      if (r.empresa) {
        item.empresasMap.set(r.empresa, (item.empresasMap.get(r.empresa) || 0) + r.total);
      }
    });

    const sortedKeys = Array.from(map.keys()).sort((a, b) => a.localeCompare(b));
    const result: MonthlyTrendDataPoint[] = [];

    sortedKeys.forEach(key => {
      const data = map.get(key)!;
      const diasActivos = Math.max(1, data.fechas.size);
      const promTotal = data.total / diasActivos;
      const promDirecto = data.directo / diasActivos;
      const promIndirecto = data.indirecto / diasActivos;
      const promHombres = data.hombres / diasActivos;
      const promMujeres = data.mujeres / diasActivos;
      const promDiurno = data.diurno / diasActivos;
      const promNoche = data.noche / diasActivos;

      const pctDirecto = promTotal > 0 ? (promDirecto / promTotal) * 100 : 0;
      const pctIndirecto = promTotal > 0 ? (promIndirecto / promTotal) * 100 : 0;
      const pctHombres = promTotal > 0 ? (promHombres / promTotal) * 100 : 0;
      const pctMujeres = promTotal > 0 ? (promMujeres / promTotal) * 100 : 0;

      let topEmpresa: string | undefined = undefined;
      let topEmpresaMax = 0;
      data.empresasMap.forEach((val, emp) => {
        if (val > topEmpresaMax) {
          topEmpresaMax = val;
          topEmpresa = emp;
        }
      });

      let deltaPromTotal: number | undefined = undefined;
      let deltaPromDirecto: number | undefined = undefined;
      let deltaPromIndirecto: number | undefined = undefined;

      if (result.length > 0) {
        const prev = result[result.length - 1];
        if (prev.promTotal > 0) {
          deltaPromTotal = ((promTotal - prev.promTotal) / prev.promTotal) * 100;
        }
        if (prev.promDirecto > 0) {
          deltaPromDirecto = ((promDirecto - prev.promDirecto) / prev.promDirecto) * 100;
        }
        if (prev.promIndirecto > 0) {
          deltaPromIndirecto = ((promIndirecto - prev.promIndirecto) / prev.promIndirecto) * 100;
        }
      }

      result.push({
        mesKey: key,
        mesLabel: data.mesLabel,
        diasActivos: data.fechas.size,
        totalPersonal: data.total,
        directoTotal: data.directo,
        indirectoTotal: data.indirecto,
        hombresTotal: data.hombres,
        mujeresTotal: data.mujeres,
        diurnoTotal: data.diurno,
        nocheTotal: data.noche,
        promTotal,
        promDirecto,
        promIndirecto,
        promHombres,
        promMujeres,
        promDiurno,
        promNoche,
        pctDirecto,
        pctIndirecto,
        pctHombres,
        pctMujeres,
        topEmpresa,
        topEmpresaProm: topEmpresa ? topEmpresaMax / diasActivos : 0,
        deltaPromTotal,
        deltaPromDirecto,
        deltaPromIndirecto
      });
    });

    return result;
  }, [availableMeses, filteredRegistros, hasMesFilterActive, hasSemanaFilterActive, hasFechaFilterActive, mesFilter]);

  // Compute Weekly Aggregated Trend Series (Sorted Chronologically)
  // Reflects filteredRegistros
  const weeklyTrendData: WeeklyTrendDataPoint[] = useMemo(() => {
    const map = new Map<string, {
      semanaKey: string;
      semanaLabel: string;
      mesKey?: string;
      fechas: Set<string>;
      directo: number;
      indirecto: number;
      total: number;
      hombres: number;
      mujeres: number;
      diurno: number;
      noche: number;
      empresasMap: Map<string, number>;
    }>();

    // Si hay semanas específicamente seleccionadas, pre-popularlas
    if (hasSemanaFilterActive && availableSemanas && availableSemanas.length > 0) {
      availableSemanas
        .filter(([sKey]) => {
          if (semanaFilter instanceof Set) return semanaFilter.has(sKey);
          return semanaFilter === sKey;
        })
        .forEach(([sKey, sLabel]) => {
          map.set(sKey, {
            semanaKey: sKey,
            semanaLabel: sLabel,
            fechas: new Set<string>(),
            directo: 0,
            indirecto: 0,
            total: 0,
            hombres: 0,
            mujeres: 0,
            diurno: 0,
            noche: 0,
            empresasMap: new Map<string, number>()
          });
        });
    }

    filteredRegistros.forEach(r => {
      if (!r.semanaKey) return;
      if (!map.has(r.semanaKey)) {
        map.set(r.semanaKey, {
          semanaKey: r.semanaKey,
          semanaLabel: r.semanaLabel || r.semanaKey,
          mesKey: r.mesKey,
          fechas: new Set<string>(),
          directo: 0,
          indirecto: 0,
          total: 0,
          hombres: 0,
          mujeres: 0,
          diurno: 0,
          noche: 0,
          empresasMap: new Map<string, number>()
        });
      }

      const item = map.get(r.semanaKey)!;
      if (!item.mesKey && r.mesKey) item.mesKey = r.mesKey;
      if (r.fecha) item.fechas.add(r.fecha);
      item.total += r.total;
      if (r.tipo === 'Directo') {
        item.directo += r.total;
      } else {
        item.indirecto += r.total;
      }
      item.hombres += r.h;
      item.mujeres += r.m;
      item.diurno += (r.hd + r.md);
      item.noche += (r.hn + r.mn);

      if (r.empresa) {
        item.empresasMap.set(r.empresa, (item.empresasMap.get(r.empresa) || 0) + r.total);
      }
    });

    const sortedKeys = Array.from(map.keys()).sort((a, b) => a.localeCompare(b));
    const result: WeeklyTrendDataPoint[] = [];

    sortedKeys.forEach(key => {
      const data = map.get(key)!;
      const diasActivos = Math.max(1, data.fechas.size);
      const promTotal = data.total / diasActivos;
      const promDirecto = data.directo / diasActivos;
      const promIndirecto = data.indirecto / diasActivos;
      const promHombres = data.hombres / diasActivos;
      const promMujeres = data.mujeres / diasActivos;
      const promDiurno = data.diurno / diasActivos;
      const promNoche = data.noche / diasActivos;

      const pctDirecto = promTotal > 0 ? (promDirecto / promTotal) * 100 : 0;
      const pctIndirecto = promTotal > 0 ? (promIndirecto / promTotal) * 100 : 0;
      const pctHombres = promTotal > 0 ? (promHombres / promTotal) * 100 : 0;
      const pctMujeres = promTotal > 0 ? (promMujeres / promTotal) * 100 : 0;

      let topEmpresa: string | undefined = undefined;
      let topEmpresaMax = 0;
      data.empresasMap.forEach((val, emp) => {
        if (val > topEmpresaMax) {
          topEmpresaMax = val;
          topEmpresa = emp;
        }
      });

      let deltaPromTotal: number | undefined = undefined;
      let deltaPromDirecto: number | undefined = undefined;
      let deltaPromIndirecto: number | undefined = undefined;

      if (result.length > 0) {
        const prev = result[result.length - 1];
        if (prev.promTotal > 0) {
          deltaPromTotal = ((promTotal - prev.promTotal) / prev.promTotal) * 100;
        }
        if (prev.promDirecto > 0) {
          deltaPromDirecto = ((promDirecto - prev.promDirecto) / prev.promDirecto) * 100;
        }
        if (prev.promIndirecto > 0) {
          deltaPromIndirecto = ((promIndirecto - prev.promIndirecto) / prev.promIndirecto) * 100;
        }
      }

      result.push({
        semanaKey: key,
        semanaLabel: data.semanaLabel,
        mesKey: data.mesKey,
        diasActivos: data.fechas.size,
        totalPersonal: data.total,
        directoTotal: data.directo,
        indirectoTotal: data.indirecto,
        hombresTotal: data.hombres,
        mujeresTotal: data.mujeres,
        diurnoTotal: data.diurno,
        nocheTotal: data.noche,
        promTotal,
        promDirecto,
        promIndirecto,
        promHombres,
        promMujeres,
        promDiurno,
        promNoche,
        pctDirecto,
        pctIndirecto,
        pctHombres,
        pctMujeres,
        topEmpresa,
        topEmpresaProm: topEmpresa ? topEmpresaMax / diasActivos : 0,
        deltaPromTotal,
        deltaPromDirecto,
        deltaPromIndirecto
      });
    });

    return result;
  }, [filteredRegistros, hasSemanaFilterActive, semanaFilter, availableSemanas]);

  // Daily Trend Data
  const dailyTrendData: DailyTrendDataPoint[] = useMemo(() => {
    const map = new Map<string, {
      fecha: string;
      fechaIso: string;
      mesKey: string;
      mesLabel: string;
      semanaKey?: string;
      semanaLabel?: string;
      directo: number;
      indirecto: number;
      total: number;
      hombres: number;
      mujeres: number;
      diurno: number;
      noche: number;
      empresasSet: Set<string>;
    }>();

    filteredRegistros.forEach(r => {
      if (!r.fecha) return;
      if (!map.has(r.fecha)) {
        map.set(r.fecha, {
          fecha: r.fecha,
          fechaIso: r.fechaIso || r.fecha,
          mesKey: r.mesKey || '',
          mesLabel: r.mesLabel || '',
          semanaKey: r.semanaKey,
          semanaLabel: r.semanaLabel,
          directo: 0,
          indirecto: 0,
          total: 0,
          hombres: 0,
          mujeres: 0,
          diurno: 0,
          noche: 0,
          empresasSet: new Set<string>()
        });
      }
      const it = map.get(r.fecha)!;
      it.total += r.total;
      if (r.tipo === 'Directo') it.directo += r.total;
      else it.indirecto += r.total;
      it.hombres += r.h;
      it.mujeres += r.m;
      it.diurno += (r.hd + r.md);
      it.noche += (r.hn + r.mn);
      if (r.empresa) it.empresasSet.add(r.empresa);
    });

    const sortedDates = Array.from(map.values()).sort((a, b) => {
      if (a.fechaIso && b.fechaIso) return a.fechaIso.localeCompare(b.fechaIso);
      return a.fecha.localeCompare(b.fecha);
    });

    const result: DailyTrendDataPoint[] = [];

    sortedDates.forEach((d, i) => {
      let deltaPromTotal: number | undefined = undefined;
      let deltaPromDirecto: number | undefined = undefined;
      let deltaPromIndirecto: number | undefined = undefined;

      if (result.length > 0) {
        const prev = result[result.length - 1];
        if (prev.promTotal > 0) {
          deltaPromTotal = ((d.total - prev.promTotal) / prev.promTotal) * 100;
        }
        if (prev.promDirecto > 0) {
          deltaPromDirecto = ((d.directo - prev.promDirecto) / prev.promDirecto) * 100;
        }
        if (prev.promIndirecto > 0) {
          deltaPromIndirecto = ((d.indirecto - prev.promIndirecto) / prev.promIndirecto) * 100;
        }
      }

      result.push({
        fecha: d.fecha,
        fechaIso: d.fechaIso,
        diaNumero: i + 1,
        mesKey: d.mesKey,
        mesLabel: d.mesLabel,
        semanaKey: d.semanaKey,
        semanaLabel: d.semanaLabel,
        diasActivos: 1,
        totalPersonal: d.total,
        directoTotal: d.directo,
        indirectoTotal: d.indirecto,
        hombresTotal: d.hombres,
        mujeresTotal: d.mujeres,
        diurnoTotal: d.diurno,
        nocheTotal: d.noche,
        promTotal: d.total,
        promDirecto: d.directo,
        promIndirecto: d.indirecto,
        promHombres: d.hombres,
        promMujeres: d.mujeres,
        promDiurno: d.diurno,
        promNoche: d.noche,
        pctDirecto: d.total > 0 ? (d.directo / d.total) * 100 : 0,
        pctIndirecto: d.total > 0 ? (d.indirecto / d.total) * 100 : 0,
        deltaPromTotal,
        deltaPromDirecto,
        deltaPromIndirecto,
        empresasContadas: d.empresasSet.size
      });
    });

    return result;
  }, [filteredRegistros]);

  // Active data series according to selected granularity (mensual, semanal o diario)
  const activeSeries = useMemo(() => {
    if (granularity === 'mensual') return monthlyTrendData;
    if (granularity === 'semanal') return weeklyTrendData;
    return dailyTrendData;
  }, [granularity, monthlyTrendData, weeklyTrendData, dailyTrendData]);

  // General KPIs summary for trend based on granularity
  // Decisión del 14-dic-2026: sin las tarjetas (Mes pico, Promedio, Mix, Var. MoM). El valor que muestra cada barra
  // (según la serie y el modo elegidos) da la línea del promedio del período y la variación % contra el período anterior.
  const usaDir = showDirecto && tipoFilter !== 'Indirecto';
  const usaInd = showIndirecto && tipoFilter !== 'Directo';
  const valoresBarra = useMemo(() => activeSeries.map((d: any) => {
    const vDir = usaDir ? (metricMode === 'promedio' ? d.promDirecto : d.directoTotal) || 0 : 0;
    const vInd = usaInd ? (metricMode === 'promedio' ? d.promIndirecto : d.indirectoTotal) || 0 : 0;
    return vDir + vInd;
  }), [activeSeries, metricMode, usaDir, usaInd]);
  const promedioBarras = useMemo(() => {
    const vs = valoresBarra.filter(v => v > 0);
    return vs.length ? vs.reduce((t, v) => t + v, 0) / vs.length : 0;
  }, [valoresBarra]);
  const variacionBarra = (idx: number): number | null => {
    if (idx <= 0) return null;
    const ant = valoresBarra[idx - 1], act = valoresBarra[idx];
    return ant > 0 ? ((act - ant) / ant) * 100 : null;
  };

  // Chart Rendering Variables (SVG ViewBox Dimensions)
  const chartWidth = anchoSvg;
  const chartHeight = altoA3 ?? 320;
  // En el A3 (sin cabecera, nota al pie debajo) el margen inferior justo para los meses y los años
  const padding = { top: 25, right: 78, bottom: altoA3 ? 38 : 50, left: 60 };
  const graphWidth = chartWidth - padding.left - padding.right;
  const graphHeight = chartHeight - padding.top - padding.bottom;

  // Compute maximum Y value for scale
  const maxY = useMemo(() => {
    let max = 10;
    activeSeries.forEach((d: any) => {
      const valTotal = metricMode === 'promedio' ? d.promTotal : d.totalPersonal;
      const valDir = metricMode === 'promedio' ? d.promDirecto : d.directoTotal;
      const valInd = metricMode === 'promedio' ? d.promIndirecto : d.indirectoTotal;
      max = Math.max(max, valTotal, valDir + valInd);
    });
    return Math.ceil((max * 1.15) / 10) * 10 || 50;
  }, [activeSeries, metricMode]);

  // Coordinates Mapping Helpers
  // Barras: cada período ocupa una franja del mismo ancho y la barra va centrada en ella
  const getX = (idx: number, totalPoints: number) => padding.left + ((idx + 0.5) / Math.max(1, totalPoints)) * graphWidth;

  const getY = (val: number) => {
    return padding.top + graphHeight - (val / maxY) * graphHeight;
  };

  // Build SVG Path Strings (Smooth Cubic Bezier or Linear)
  const buildLinePath = (points: { x: number; y: number }[]) => {
    if (points.length === 0) return '';
    if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;

    let path = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i === 0 ? 0 : i - 1];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[i + 2 >= points.length ? points.length - 1 : i + 2];

      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;

      path += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
    }
    return path;
  };

  const buildAreaPath = (points: { x: number; y: number }[]) => {
    if (points.length === 0) return '';
    const linePath = buildLinePath(points);
    const bottomY = padding.top + graphHeight;
    const firstX = points[0].x;
    const lastX = points[points.length - 1].x;
    return `${linePath} L ${lastX} ${bottomY} L ${firstX} ${bottomY} Z`;
  };

  // Precompute Point arrays for Directo, Indirecto, and Total
  const directPoints = useMemo(() => {
    return activeSeries.map((d: any, i) => {
      const val = metricMode === 'promedio' ? d.promDirecto : d.directoTotal;
      return { x: getX(i, activeSeries.length), y: getY(val), val, raw: d };
    });
  }, [activeSeries, metricMode, maxY]);

  const indirectPoints = useMemo(() => {
    return activeSeries.map((d: any, i) => {
      const val = metricMode === 'promedio' ? d.promIndirecto : d.indirectoTotal;
      return { x: getX(i, activeSeries.length), y: getY(val), val, raw: d };
    });
  }, [activeSeries, metricMode, maxY]);

  const totalPoints = useMemo(() => {
    return activeSeries.map((d: any, i) => {
      const val = metricMode === 'promedio' ? d.promTotal : d.totalPersonal;
      return { x: getX(i, activeSeries.length), y: getY(val), val, raw: d };
    });
  }, [activeSeries, metricMode, maxY]);

  // Selected item data on hover
  const hoveredPointRaw: any = hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < activeSeries.length
    ? (activeSeries[hoveredIdx] as any)
    : null;

  // Hovered item X percentage in chart for dynamic tooltip placement (left vs right)
  const hoveredXPercent = useMemo(() => {
    if (hoveredIdx === null || hoveredIdx < 0 || hoveredIdx >= activeSeries.length) return 50;
    const xPos = getX(hoveredIdx, activeSeries.length);
    return (xPos / chartWidth) * 100;
  }, [hoveredIdx, activeSeries.length, chartWidth]);

  // For the initial weeks/points (first ~35% of the chart), place tooltip to the right to avoid overflowing the left edge.
  // For all subsequent weeks, place tooltip to the left of the hovered week/point.
  const isHoveredInitialPoint = hoveredXPercent < 35;

  // Grid steps (5 horizontal grid lines)
  const yTicks = (altoA3 && altoA3 < 220 ? [0, 0.5, 1] : [0, 0.25, 0.5, 0.75, 1]).map(f => Math.round(maxY * f));

  return (
    <div className={`ht-card bg-white border border-[#D5DEE2] rounded-xl shadow-xs ${altoA3 ? 'p-2 space-y-2' : 'p-5 sm:p-6 space-y-3'}`} id="personal-trend-chart-card">
      {/* Header Bar: Title, Context Badges & Controls (en el A3 no va: el título pasa a una nota al pie del gráfico) */}
      <div className={`ht-card-title flex flex-col lg:flex-row lg:items-center justify-between gap-2 border-b border-[#D5DEE2] pb-2 ${altoA3 ? '!hidden' : ''}`}>
        <div>
          <div className="flex items-center gap-2.5">
            <div className="hidden w-9 h-9 rounded-xl bg-[#EEF0FB] border border-[#C5BDF7] items-center justify-center text-[#312E81] shadow-xs">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              {/* Decisión del 14-dic-2026: los botones de serie van junto al título y sin los textos de ayuda,
                  para compactar la tarjeta (también en el A3 del Resumen) */}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <h3 className="text-base font-bold text-[#14212A] tracking-tight flex items-center gap-2 mr-1">
                  <span className="ht-title whitespace-nowrap"
                    // En la captura del A3 la fuente web no se incrusta: el título se mide y se dibuja con Arial para que no se corte
                    style={altoA3 ? { fontFamily: 'Arial, Helvetica, sans-serif', fontSize: 10 } : undefined}>Curva de Tendencia de Personal</span>
                  {!altoA3 && (
                    <span className="text-[10px] bg-[#EEF0FB] text-[#312E81] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wider whitespace-nowrap">
                      Directo vs Indirecto
                    </span>
                  )}
                </h3>
                {/* Serie a mostrar (decisión del 3-dic-2026): cada botón FILTRA el gráfico a esa serie —Total = Directo + Indirecto
                    apilados; Directo = solo Directo; Indirecto = solo Indirecto—, en vez de quitarla */}
                {([
                  ['total', 'Personal Total', '#312E81', 'Directo + Indirecto apilados, con el total arriba'],
                  ['directo', 'Personal Directo', '#312E81', 'Solo el personal Directo (Obra y Campo)'],
                  ['indirecto', 'Personal Indirecto', '#A5B4FC', 'Solo el personal Indirecto (Campamento, Bodega, Puertas)'],
                ] as const).map(([k, etq, color, tt]) => {
                  const activo = serieSel === k;
                  return (
                    <button key={k} data-serie-personal={k} aria-pressed={activo} title={tt}
                      onClick={() => {
                        setShowTotal(true);
                        setShowDirecto(k !== 'indirecto');
                        setShowIndirecto(k !== 'directo');
                        // Si la pestaña está filtrada a un tipo, el gráfico no podría mostrar el otro: se quita ese filtro
                        if ((k === 'directo' && tipoFilter === 'Indirecto') || (k === 'indirecto' && tipoFilter === 'Directo') || (k === 'total' && tipoFilter !== 'all')) setTipoFilter('all');
                      }}
                      className={`flex items-center gap-2 px-2.5 py-1 rounded-xl border transition-all cursor-pointer font-semibold ${
                        activo ? 'bg-[#312E81] border-[#312E81] text-white shadow-2xs' : 'bg-white border-[#D5DEE2] text-[#5A6A74] hover:bg-[#F5F8F9]'
                      }`}>
                      {k === 'total'
                        ? <span className="flex"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: '#312E81', outline: activo ? '1px solid #fff' : undefined }} /><span className="w-2.5 h-2.5 rounded-sm -ml-0.5" style={{ background: '#A5B4FC' }} /></span>
                        : <span className="w-2.5 h-2.5 rounded-sm" style={{ background: color, outline: activo ? '1px solid #fff' : undefined }} />}
                      <span>{etq}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Action Controls: Granularity Switcher (Mes / Semana) and Metric Mode */}
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Granularity Switch: Mes, Semana */}
          <div className="bg-[#EEF2F3] p-1 rounded-xl flex items-center border border-[#D5DEE2] text-xs font-semibold shadow-2xs">
            <button
              onClick={() => {
                setGranularity('mensual');
                setHoveredIdx(null);
              }}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                granularity === 'mensual'
                  ? 'bg-white text-[#312E81] shadow-xs font-bold'
                  : 'text-[#5A6A74] hover:text-[#14212A]'
              }`}
              title="Ver tendencia mensual (Mes a mes)"
            >
              📅 Por Mes ({monthlyTrendData.length})
            </button>

            <button
              onClick={() => {
                setGranularity('semanal');
                setHoveredIdx(null);
              }}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                granularity === 'semanal'
                  ? 'bg-white text-[#312E81] shadow-xs font-bold'
                  : 'text-[#5A6A74] hover:text-[#14212A]'
              }`}
              title="Ver tendencia semanal (Semana a semana)"
            >
              🗓️ Por Semana ({weeklyTrendData.length})
            </button>
          </div>

          {/* Metric Mode Switch (Promedio Diario vs Total Acumulado) */}
          <div className="bg-[#EEF2F3] p-1 rounded-xl flex items-center border border-[#D5DEE2] text-xs font-semibold">
            <button
              onClick={() => setMetricMode('promedio')}
              className={`px-2.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                metricMode === 'promedio'
                  ? 'bg-white text-[#312E81] shadow-xs font-bold'
                  : 'text-[#5A6A74] hover:text-[#14212A]'
              }`}
              title="Promedio de personas por día activo en el periodo (Métrica recomendada)"
            >
              Prom. Día
            </button>
            <button
              onClick={() => setMetricMode('acumulado')}
              className={`px-2.5 py-1.5 rounded-lg transition-all cursor-pointer ${
                metricMode === 'acumulado'
                  ? 'bg-white text-[#312E81] shadow-xs font-bold'
                  : 'text-[#5A6A74] hover:text-[#14212A]'
              }`}
              title="Suma total acumulada de asistencias en el periodo"
            >
              Total Acum.
            </button>
          </div>
        </div>
      </div>

      {/* Filter Chips State - Visual Feedback of Active Header & Card Filters */}
      {(ubicacionFilter !== 'all' || empresaFilter !== 'all' || frenteFilter !== 'all' || tipoFilter !== 'all' || turnoFilter !== 'all' || generoFilter !== 'all' || searchQuery.trim() || hasMesFilterActive || hasSemanaFilterActive) && (
        <div className="bg-[#F5F8F9] border border-[#D5DEE2] rounded-xl px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-bold text-[#14212A] flex items-center gap-1">
              <Filter className="w-3.5 h-3.5 text-[#312E81]" />
              <span>Curva ajustada por:</span>
            </span>

            {ubicacionFilter !== 'all' && (
              <span className="bg-white border border-[#D5DEE2] text-[#14212A] px-2 py-0.5 rounded-lg font-semibold">
                📍 {ubicacionFilter}
              </span>
            )}
            {empresaFilter !== 'all' && (
              <span className="bg-[#EEF0FB] border border-[#C5BDF7] text-[#312E81] px-2 py-0.5 rounded-lg font-semibold flex items-center gap-1">
                <Building2 className="w-3 h-3" />
                <span>{empresaFilter}</span>
              </span>
            )}
            {tipoFilter !== 'all' && (
              <span className={`px-2 py-0.5 rounded-lg font-semibold border ${
                tipoFilter === 'Directo' ? 'bg-[#EEF0FB] text-[#312E81] border-[#C9CDEB]' : 'bg-slate-50 text-[#5B63B7] border-[#C9CDEB]'
              }`}>
                {tipoFilter === 'Directo' ? 'Solo Directo' : 'Solo Indirecto'}
              </span>
            )}
            {generoFilter !== 'all' && (
              <span className="bg-white border border-[#D5DEE2] text-[#14212A] px-2 py-0.5 rounded-lg font-semibold">
                {generoFilter === 'hombres' ? '👤 Hombres' : '👩 Mujeres'}
              </span>
            )}
            {turnoFilter !== 'all' && (
              <span className="bg-white border border-[#D5DEE2] text-[#14212A] px-2 py-0.5 rounded-lg font-semibold">
                {turnoFilter === 'diurno' ? '☀️ Diurno' : '🌙 Noche'}
              </span>
            )}
            {frenteFilter !== 'all' && (
              <span className="bg-white border border-[#D5DEE2] text-[#14212A] px-2 py-0.5 rounded-lg font-semibold">
                Frente: {frenteFilter}
              </span>
            )}
            {hasMesFilterActive && (
              <span className="bg-[#312E81] text-white px-2 py-0.5 rounded-lg font-semibold flex items-center gap-1 shadow-xs">
                <Calendar className="w-3 h-3" />
                <span>
                  Mes: {
                    mesFilter instanceof Set
                      ? (mesFilter.size === 1 ? (availableMeses.find(([k]) => mesFilter.has(k))?.[1] || Array.from(mesFilter)[0]) : `${mesFilter.size} meses`)
                      : (availableMeses.find(([k]) => k === mesFilter)?.[1] || mesFilter)
                  }
                </span>
              </span>
            )}
            {hasSemanaFilterActive && (
              <span className="bg-[#1E1B4B] text-white px-2 py-0.5 rounded-lg font-semibold flex items-center gap-1 shadow-xs">
                <span>
                  Semana: {
                    semanaFilter instanceof Set
                      ? (semanaFilter.size === 1 ? Array.from(semanaFilter)[0] : `${semanaFilter.size} semanas`)
                      : semanaFilter
                  }
                </span>
              </span>
            )}
          </div>

          <div className="text-[11px] text-[#5A6A74] font-medium">
            {filteredRegistros.length} registros analizados
          </div>
        </div>
      )}

      {/* Main SVG Curve Chart Canvas */}
      {/* En el A3 sin el borde interior: solo queda el de la tarjeta (decisión del 14-dic-2026) */}
      <div className={`${altoA3 ? 'p-0' : 'border border-[#D5DEE2] rounded-xl p-3 shadow-xs'} bg-white overflow-x-auto relative select-none`}>
        <svg
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          className="w-full min-w-[720px] h-[320px] block mx-auto"
          ref={svgRef}
          data-grafico-personal="1"
          style={altoA3 ? { height: altoA3 } : undefined}
          preserveAspectRatio="none"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          <defs>
            {/* Gradients */}
            <linearGradient id={`gradTotal-${svgId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#312E81" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#312E81" stopOpacity="0.00" />
            </linearGradient>
            <linearGradient id={`gradDirecto-${svgId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#312E81" stopOpacity="0.30" />
              <stop offset="100%" stopColor="#312E81" stopOpacity="0.00" />
            </linearGradient>
            <linearGradient id={`gradIndirecto-${svgId}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#A5B4FC" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#A5B4FC" stopOpacity="0.00" />
            </linearGradient>
            {/* Drop Shadow for Lines */}
            <filter id={`shadowGlow-${svgId}`} x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="2" stdDeviation="3" floodOpacity="0.15" />
            </filter>
          </defs>

          {/* Horizontal Grid Lines and Y-Axis Labels */}
          {yTicks.map((val, idx) => {
            const yPos = getY(val);
            return (
              <g key={`ytick-${idx}`}>
                <line
                  x1={padding.left}
                  y1={yPos}
                  x2={chartWidth - padding.right}
                  y2={yPos}
                  stroke="#e2e8f0"
                  strokeWidth="1"
                  strokeDasharray={idx === 0 ? '0' : '4,4'}
                />
                <text
                  x={padding.left - 10}
                  y={yPos + 4}
                  fontSize="11"
                  fill="#64748b"
                  fontWeight="700"
                  textAnchor="end"
                >
                  {val}
                </text>
              </g>
            );
          })}

          {/* X Axis Bottom Line */}
          <line
            x1={padding.left}
            y1={padding.top + graphHeight}
            x2={chartWidth - padding.right}
            y2={padding.top + graphHeight}
            stroke="#94a3b8"
            strokeWidth="1.5"
          />

          {/* Period Highlighting Columns & Vertical Cursor Lines */}
          {activeSeries.map((d: any, idx) => {
            const xPos = getX(idx, activeSeries.length);
            const isMesSel = mesFilter instanceof Set ? mesFilter.has(d.mesKey) : (mesFilter !== 'all' && d.mesKey === mesFilter);
            const isSemSel = semanaFilter instanceof Set ? semanaFilter.has(d.semanaKey) : (semanaFilter !== 'all' && d.semanaKey === semanaFilter);
            const isSelected =
              (granularity === 'mensual' && isMesSel) ||
              (granularity === 'semanal' && isSemSel);
            const isHovered = hoveredIdx === idx;

            // X-Axis primary label text
            let primaryLabel = '';
            let secondaryLabel = '';

            if (granularity === 'mensual') {
              primaryLabel = d.mesLabel.split(' ')[0];
              secondaryLabel = d.mesLabel.split(' ')[1] || d.mesKey;
            } else if (granularity === 'semanal') {
              // Only show labels for the last week of the month (or if hovered/selected to maintain context)
              let isLastWeekOfMonth = false;
              if (idx === activeSeries.length - 1) {
                isLastWeekOfMonth = true;
              } else {
                const currentMonth = d.mesKey;
                const nextMonth = activeSeries[idx + 1].mesKey;
                if (currentMonth && nextMonth && currentMonth !== nextMonth) {
                  isLastWeekOfMonth = true;
                }
              }

              if (isLastWeekOfMonth || isHovered || isSelected) {
                // e.g. "Sem 34"
                const match = (d.semanaLabel || '').match(/Sem\s*(\d+)/i);
                primaryLabel = match ? `Sem ${match[1]}` : (d.semanaKey || `S${idx + 1}`);
                // e.g. "17/08"
                const dateMatch = (d.semanaLabel || '').match(/\(([^)]+)\)/);
                secondaryLabel = dateMatch ? dateMatch[1].split('-')[0].trim() : '';
              }
            } else {
              primaryLabel = d.fecha.split('-')[0];
              secondaryLabel = d.fecha.split('-')[1] || '';
            }

            return (
              <g key={`col-highlight-${idx}`}>
                {/* Background column on hover or selected */}
                {(isHovered || isSelected) && (
                  <rect
                    x={xPos - (graphWidth / (Math.max(2, activeSeries.length) * 2))}
                    y={padding.top}
                    width={graphWidth / Math.max(1, activeSeries.length)}
                    height={graphHeight}
                    fill={isSelected ? '#312E81' : '#F5F8F9'}
                    fillOpacity={isSelected ? '0.10' : '0.6'}
                    rx="6"
                  />
                )}

                {/* Vertical dash line (con barras, solo en el período señalado o elegido) */}
                {(isSelected || isHovered) && <line
                  x1={xPos}
                  y1={padding.top}
                  x2={xPos}
                  y2={padding.top + graphHeight}
                  stroke={isSelected ? '#312E81' : isHovered ? '#8E9FA8' : '#D5DEE2'}
                  strokeWidth={isSelected || isHovered ? '1.5' : '1'}
                  strokeDasharray={isSelected ? '0' : '3,3'}
                />}

                {/* X Axis Primary Label */}
                <text
                  x={xPos}
                  y={padding.top + graphHeight + 18}
                  fontSize="11"
                  fill={isSelected ? '#312E81' : isHovered ? '#14212A' : '#5A6A74'}
                  fontWeight={isSelected || isHovered ? '700' : '500'}
                  textAnchor="middle"
                >
                  {primaryLabel}
                </text>

                {/* Secondary subtitle label */}
                {secondaryLabel && (
                  <text
                    x={xPos}
                    y={padding.top + graphHeight + 32}
                    fontSize="9"
                    fill={isSelected ? '#312E81' : '#8E9FA8'}
                    fontWeight="500"
                    textAnchor="middle"
                  >
                    {secondaryLabel}
                  </text>
                )}
              </g>
            );
          })}

          {/* Barras apiladas (decisión del 3-dic-2026): Directo abajo e Indirecto encima; el total arriba de la barra */}
          {activeSeries.map((d: any, idx) => {
            const slot = graphWidth / Math.max(1, activeSeries.length);
            const ancho = Math.max(4, Math.min(56, slot * 0.62));
            const x = getX(idx, activeSeries.length) - ancho / 2;
            const vDir = showDirecto && tipoFilter !== 'Indirecto' ? (metricMode === 'promedio' ? d.promDirecto : d.directoTotal) || 0 : 0;
            const vInd = showIndirecto && tipoFilter !== 'Directo' ? (metricMode === 'promedio' ? d.promIndirecto : d.indirectoTotal) || 0 : 0;
            const base = padding.top + graphHeight;
            const hDir = (vDir / maxY) * graphHeight, hInd = (vInd / maxY) * graphHeight;
            const total = vDir + vInd;
            const isHovered = hoveredIdx === idx;
            const isMesSel = mesFilter instanceof Set ? mesFilter.has(d.mesKey) : (mesFilter !== 'all' && d.mesKey === mesFilter);
            const isSemSel = semanaFilter instanceof Set ? semanaFilter.has(d.semanaKey) : (semanaFilter !== 'all' && d.semanaKey === semanaFilter);
            const isSelected = (granularity === 'mensual' && isMesSel) || (granularity === 'semanal' && isSemSel);
            const verEtiquetas = ancho >= 22;
            return (
              <g key={`bar-${idx}`} className="cursor-pointer" data-barra-personal={idx}
                onMouseEnter={() => setHoveredIdx(idx)}
                onClick={() => {
                  if (granularity === 'mensual') setMesFilter(d.mesKey);
                  else if (granularity === 'semanal' && setSemanaFilter) setSemanaFilter(d.semanaKey);
                }}>
                <rect x={getX(idx, activeSeries.length) - slot / 2} y={padding.top} width={slot} height={graphHeight} fill="transparent" />
                {hDir > 0 && (
                  <rect x={x} y={base - hDir} width={ancho} height={hDir} fill={COLOR_DIRECTO} fillOpacity={isHovered || isSelected ? 1 : 0.92}
                    rx={hInd > 0 ? 0 : 3} stroke={isSelected ? '#14212A' : 'none'} strokeWidth="1" />
                )}
                {hInd > 0 && (
                  <rect x={x} y={base - hDir - hInd} width={ancho} height={hInd} fill={COLOR_INDIRECTO} fillOpacity={isHovered || isSelected ? 1 : 0.95}
                    rx="3" stroke={isSelected ? '#14212A' : 'none'} strokeWidth="1" />
                )}
                {verEtiquetas && hDir >= 14 && hInd > 0 && (
                  <text x={x + ancho / 2} y={base - hDir / 2 + 3.5} fontSize="9.5" fill="#ffffff" fontWeight="700" textAnchor="middle" pointerEvents="none">{vDir.toFixed(metricMode === 'promedio' ? 1 : 0)}</text>
                )}
                {verEtiquetas && hInd >= 14 && hDir > 0 && (
                  <text x={x + ancho / 2} y={base - hDir - hInd / 2 + 3.5} fontSize="9.5" fill="#1E1B4B" fontWeight="700" textAnchor="middle" pointerEvents="none">{vInd.toFixed(metricMode === 'promedio' ? 1 : 0)}</text>
                )}
              </g>
            );
          })}

          {/* Promedio del período (decisión del 14-dic-2026): línea punteada amarilla con su valor a la derecha */}
          {promedioBarras > 0 && (
            <g pointerEvents="none" id="personal-promedio-linea">
              <line x1={padding.left} y1={getY(promedioBarras)} x2={chartWidth - padding.right} y2={getY(promedioBarras)}
                stroke="#EAB308" strokeWidth="2" strokeDasharray="2,4" strokeLinecap="round" />
              <text x={chartWidth - padding.right + 5} y={getY(promedioBarras) - 2} fontSize="9" fill="#A16207" fontWeight="700">Prom.</text>
              <text x={chartWidth - padding.right + 5} y={getY(promedioBarras) + 9} fontSize="10.5" fill="#A16207" fontWeight="800">
                {promedioBarras.toFixed(metricMode === 'promedio' ? 1 : 0)}
              </text>
            </g>
          )}

          {/* Etiquetas del total con su variación %, por encima de la línea del promedio */}
          {showTotal && activeSeries.map((d: any, idx) => {
            const slot = graphWidth / Math.max(1, activeSeries.length);
            const ancho = Math.max(4, Math.min(56, slot * 0.62));
            const x = getX(idx, activeSeries.length) - ancho / 2;
            const vDir = usaDir ? (metricMode === 'promedio' ? d.promDirecto : d.directoTotal) || 0 : 0;
            const vInd = usaInd ? (metricMode === 'promedio' ? d.promIndirecto : d.indirectoTotal) || 0 : 0;
            const base = padding.top + graphHeight;
            const hDir = (vDir / maxY) * graphHeight, hInd = (vInd / maxY) * graphHeight;
            const total = vDir + vInd;
            const isHovered = hoveredIdx === idx;
            const isMesSel = mesFilter instanceof Set ? mesFilter.has(d.mesKey) : (mesFilter !== 'all' && d.mesKey === mesFilter);
            const isSemSel = semanaFilter instanceof Set ? semanaFilter.has(d.semanaKey) : (semanaFilter !== 'all' && d.semanaKey === semanaFilter);
            const isSelected = (granularity === 'mensual' && isMesSel) || (granularity === 'semanal' && isSemSel);
            const verEtiquetas = ancho >= 22;
            return (
              <g key={`etq-${idx}`}>
                {total > 0 && (verEtiquetas || isHovered || isSelected) && (() => {
                  // Variación % contra el período anterior (MoM / WoW) al lado del valor; si no cabe, encima de él
                  const vr = variacionBarra(idx);
                  const txtVr = vr === null ? '' : `${vr >= 0 ? '+' : ''}${vr.toFixed(1)}%`;
                  const colVr = vr === null ? '#5A6A74' : vr >= 0 ? '#15803D' : '#BE123C';
                  const alLado = slot >= 68;
                  const yTot = base - hDir - hInd - 5;
                  return (
                    <g pointerEvents="none" data-variacion-personal={txtVr || undefined}>
                      <text x={x + ancho / 2} y={yTot} fontSize="10.5" fill="#14212A" fontWeight="800" textAnchor="middle" stroke="#fff" strokeWidth="3" paintOrder="stroke">
                        {total.toFixed(metricMode === 'promedio' ? 1 : 0)}
                        {txtVr && alLado && <tspan dx="2" fontSize="8.5" fontWeight="700" fill={colVr}>{txtVr}</tspan>}
                      </text>
                      {txtVr && !alLado && (
                        <text x={x + ancho / 2} y={yTot - 11} fontSize="8.5" fontWeight="700" fill={colVr} textAnchor="middle" stroke="#fff" strokeWidth="3" paintOrder="stroke">{txtVr}</text>
                      )}
                    </g>
                  );
                })()}
              </g>
            );
          })}
        </svg>

        {/* Solo en el A3 (decisión del 14-dic-2026): sin la cabecera, el título va como nota al pie del gráfico */}
        {altoA3 && (
          <div id="personal-a3-nota" className="text-center text-[#5A6A74] pt-0.5" style={{ fontSize: 10 }}>Curva de tendencia de personal</div>
        )}

        {/* Interactive Floating Tooltip (When user hovers over a point) */}
        {hoveredPointRaw && (
          <div
            className="absolute top-4 bg-slate-900/95 text-white p-4 rounded-2xl shadow-xl border border-slate-700 text-xs w-72 backdrop-blur-md animate-fade-in z-20 pointer-events-none transition-all duration-75 ease-out"
            style={{
              boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.3), 0 8px 10px -6px rgba(0, 0, 0, 0.3)',
              ...(isHoveredInitialPoint
                ? { left: `calc(${hoveredXPercent}% + 14px)` }
                : { left: `calc(${hoveredXPercent}% - 14px)`, transform: 'translateX(-100%)' }
              )
            }}
          >
            <div className="flex items-center justify-between border-b border-slate-700 pb-2 mb-2.5">
              <div>
                <span className="text-sm font-black text-white">
                  {granularity === 'mensual'
                    ? hoveredPointRaw.mesLabel
                    : hoveredPointRaw.semanaLabel}
                </span>
                <span className="block text-[10px] text-slate-400 font-medium font-mono">
                  {`${hoveredPointRaw.diasActivos} días registrados`}
                </span>
              </div>
              <span className="text-[10px] bg-[#5B63B7]/30 text-[#A5B4FC] border border-[#8A8FC9]/40 px-2 py-0.5 rounded-md font-bold">
                {metricMode === 'promedio' ? 'Prom. Día' : 'Total Acum.'}
              </span>
            </div>

            <div className="space-y-1.5 font-mono">
              {/* Total Row */}
              <div className="flex items-center justify-between text-[#C9CDEB] font-bold bg-[#1E1B4B]/60 px-2 py-1 rounded-lg">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#8A8FC9]" />
                  <span>Personal Total:</span>
                </span>
                <span className="text-sm font-black text-white">
                  {metricMode === 'promedio' ? hoveredPointRaw.promTotal.toFixed(1) : hoveredPointRaw.totalPersonal.toLocaleString()}
                </span>
              </div>

              {/* Directo Row */}
              <div className="flex items-center justify-between text-[#A5B4FC] px-2 py-0.5">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#312E81]" />
                  <span>Directo:</span>
                </span>
                <span className="font-bold">
                  {metricMode === 'promedio' ? hoveredPointRaw.promDirecto.toFixed(1) : hoveredPointRaw.directoTotal.toLocaleString()}
                  <span className="text-[10px] text-[#8A8FC9] font-normal ml-1">({hoveredPointRaw.pctDirecto.toFixed(1)}%)</span>
                </span>
              </div>

              {/* Indirecto Row */}
              <div className="flex items-center justify-between text-[#8A8FC9] px-2 py-0.5">
                <span className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#A5B4FC]" />
                  <span>Indirecto:</span>
                </span>
                <span className="font-bold">
                  {metricMode === 'promedio' ? hoveredPointRaw.promIndirecto.toFixed(1) : hoveredPointRaw.indirectoTotal.toLocaleString()}
                  <span className="text-[10px] text-[#8A8FC9] font-normal ml-1">({hoveredPointRaw.pctIndirecto.toFixed(1)}%)</span>
                </span>
              </div>

              {/* Gender & Shifts breakdown */}
              <div className="pt-2 mt-2 border-t border-slate-700 text-[11px] grid grid-cols-2 gap-2 text-slate-300">
                <div>
                  <span className="text-[10px] text-slate-400 block">Género:</span>
                  <span>
                    {`${hoveredPointRaw.promHombres.toFixed(1)} H / ${hoveredPointRaw.promMujeres.toFixed(1)} M`}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400 block">Turnos:</span>
                  <span>
                    {`${hoveredPointRaw.promDiurno.toFixed(1)} Día / ${hoveredPointRaw.promNoche.toFixed(1)} Noche`}
                  </span>
                </div>
              </div>

              {hoveredPointRaw.topEmpresa && (
                <div className="pt-1.5 text-[10px] text-slate-300 truncate">
                  <span className="text-slate-400">Contratista líder:</span> <strong>{hoveredPointRaw.topEmpresa}</strong>
                </div>
              )}
            </div>

            <div className="mt-2.5 pt-1.5 border-t border-slate-700/80 text-[9px] text-[#A5B4FC] text-center font-sans font-semibold">
              Haz clic para seleccionar o filtrar este periodo
            </div>
          </div>
        )}
      </div>

      {/* Bottom Selector Bar for Quick Period Navigation */}
      {!hideBottomSelectors && granularity === 'mensual' && monthlyTrendData.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#D5DEE2]">
          <div className="flex items-center gap-1.5 text-xs text-[#5A6A74] font-medium">
            <Calendar className="w-3.5 h-3.5 text-[#312E81]" />
            <span>Meses en tendencia:</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setMesFilter('all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                mesFilter === 'all' || (mesFilter instanceof Set && mesFilter.size === 0)
                  ? 'bg-[#312E81] text-white shadow-xs'
                  : 'bg-[#EEF2F3] text-[#5A6A74] hover:bg-[#EEF0FB] hover:text-[#312E81]'
              }`}
            >
              Todos los Meses
            </button>

            {monthlyTrendData.map(m => {
              const isSelected = mesFilter instanceof Set ? mesFilter.has(m.mesKey) : mesFilter === m.mesKey;
              return (
                <button
                  key={m.mesKey}
                  onClick={() => setMesFilter(m.mesKey)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 ${
                    isSelected
                      ? 'bg-[#312E81] text-white shadow-xs'
                      : 'bg-[#EEF2F3] text-[#5A6A74] hover:bg-[#EEF0FB] hover:text-[#312E81]'
                  }`}
                  title={`Filtrar por ${m.mesLabel} (${m.promTotal.toFixed(1)} pers/día)`}
                >
                  <span>{m.mesLabel.split(' ')[0]}</span>
                  <span className={`text-[10px] font-mono ${isSelected ? 'text-[#EEF0FB]' : 'text-[#8E9FA8]'}`}>
                    ({m.promTotal.toFixed(0)})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Bottom Quick Week Selector (When granularity is 'semanal') */}
      {!hideBottomSelectors && !hideQuickWeekSelector && granularity === 'semanal' && weeklyTrendData.length > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#D5DEE2]">
          <div className="flex items-center gap-1.5 text-xs text-[#5A6A74] font-medium">
            <Calendar className="w-3.5 h-3.5 text-[#312E81]" />
            <span>Semanas en tendencia:</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => {
                if (setSemanaFilter) setSemanaFilter('all');
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                semanaFilter === 'all' || (semanaFilter instanceof Set && semanaFilter.size === 0)
                  ? 'bg-[#312E81] text-white shadow-xs'
                  : 'bg-[#EEF2F3] text-[#5A6A74] hover:bg-[#EEF0FB] hover:text-[#312E81]'
              }`}
            >
              Todas las Semanas
            </button>

            {weeklyTrendData.map(w => {
              const isSelected = semanaFilter instanceof Set ? semanaFilter.has(w.semanaKey) : semanaFilter === w.semanaKey;
              const match = (w.semanaLabel || '').match(/Sem\s*(\d+)/i);
              const semName = match ? `Sem ${match[1]}` : w.semanaKey;

              return (
                <button
                  key={w.semanaKey}
                  onClick={() => {
                    if (setSemanaFilter) setSemanaFilter(w.semanaKey);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1 ${
                    isSelected
                      ? 'bg-[#312E81] text-white shadow-xs'
                      : 'bg-[#EEF2F3] text-[#5A6A74] hover:bg-[#EEF0FB] hover:text-[#312E81]'
                  }`}
                  title={`${w.semanaLabel} (${w.promTotal.toFixed(1)} pers/día)`}
                >
                  <span>{semName}</span>
                  <span className={`text-[10px] font-mono ${isSelected ? 'text-[#EEF0FB]' : 'text-[#8E9FA8]'}`}>
                    ({w.promTotal.toFixed(0)})
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
