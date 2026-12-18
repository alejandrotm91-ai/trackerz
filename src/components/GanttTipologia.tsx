/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { ctTipoCfg } from '../utils/helpers';
import { hojasTarjetas, filtrarEstadoHolgura } from '../utils/filtroTarjetasGantt';

interface GanttTipologiaProps {
  actividades: any[];
  ganttTipo: string;
  setGanttTipo: (tipo: string) => void;
  setGanttStatus: (status: string) => void;
  ganttStatus?: string;
  setGanttFloat: (floatVal: string) => void;
  ganttFloat?: string;
  setGanttExp: (val: any) => void;
  ganttTipoOpen: boolean;
  setGanttTipoOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export const GanttTipologia: React.FC<GanttTipologiaProps> = ({
  actividades,
  ganttTipo,
  setGanttTipo,
  setGanttStatus,
  ganttStatus = 'all',
  setGanttFloat,
  ganttFloat = 'all',
  setGanttExp,
  ganttTipoOpen,
  setGanttTipoOpen,
}) => {
  // Mismas reglas que el filtro del visor de T₃ (`filtroTarjetasGantt.ts`)
  const hojas = React.useMemo(() => hojasTarjetas(actividades), [actividades]);
  const filteredHojas = React.useMemo(() => filtrarEstadoHolgura(hojas, ganttStatus, ganttFloat), [hojas, ganttStatus, ganttFloat]);

  const total = filteredHojas.length;

  if (!hojas.length) return null;

  const TIPO_ORDER = [
    '01.Preliminares',
    '02.Obra Civil',
    '09.Obra Arquitectonica',
    '07.Tuberia',
    '07.Tuberia_Int.',
    '07.Tuberia_Patio',
    '07.Tuberia_Ext.',
    '06.Climatizacion',
    '03.Equipo Mecanico',
    '03.Equipo Mecanico - Principal',
    '04.Equipo Electrico',
    '05.Instrumentacion y Control',
    '10.PMA',
    '11.Puesta en Marcha'
  ];

  const tipoCounts: Record<string, number> = {};
  filteredHojas.forEach(n => {
    const t = n.tipo || '(Sin tipo)';
    tipoCounts[t] = (tipoCounts[t] || 0) + 1;
  });

  const baseTipos = Array.from(new Set(hojas.map((n: any) => n.tipo || '(Sin tipo)'))) as string[];

  const tipoList = baseTipos
    .sort((a, b) => {
      const ia = TIPO_ORDER.indexOf(a);
      const ib = TIPO_ORDER.indexOf(b);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1;
      if (ib >= 0) return 1;
      return a.localeCompare(b);
    })
    .map(tipo => ({
      tipo,
      cnt: tipoCounts[tipo] || 0,
      cfg: ctTipoCfg(tipo)
    }));

  const isTipoActive = (v: string) => {
    if (v === 'all') return ganttTipo === 'all';
    return ganttTipo.split(',').includes(v);
  };
  
  const handleTipo = (v: string, e?: React.MouseEvent) => {
    setGanttExp(new Set());
    const isCtrl = e && (e.ctrlKey || e.metaKey);
    
    if (!isCtrl) {
      setGanttFloat('all');
      setGanttStatus('all');
    }
    
    if (v === 'all') {
      setGanttTipo('all');
      return;
    }
    
    if (isCtrl) {
      let currentList = ganttTipo === 'all' ? [] : ganttTipo.split(',').filter(Boolean);
      if (currentList.includes(v)) {
        currentList = currentList.filter(x => x !== v);
      } else {
        currentList.push(v);
      }
      
      if (currentList.length === 0) {
        setGanttTipo('all');
      } else {
        setGanttTipo(currentList.join(','));
      }
    } else {
      // Normal single selection
      const isActive = isTipoActive(v);
      setGanttTipo(isActive ? 'all' : v);
    }
  };

  return (
    <div className="mb-3 border border-[#D5DEE2] rounded-xl overflow-hidden bg-white shadow-xs">
      <div 
        id="gantt-tipologia-toggle-bar"
        className="flex items-center justify-between px-4 py-2 bg-[#F5F8F9] cursor-pointer hover:bg-[#EEF2F3] border-b border-[#D5DEE2]" 
        onClick={() => setGanttTipoOpen(o => !o)}
      >
        <span className="text-[11px] font-['Barlow_Condensed'] font-semibold text-[#14212A] uppercase tracking-wider">Tipología · <span className="text-[#5A6A74] font-mono normal-case">{tipoList.length} tipos</span></span>
        <span className="text-[#5A6A74] text-xs">{ganttTipoOpen ? '▲' : '▼'}</span>
      </div>
      {ganttTipoOpen && (
        <div id="gantt-tipologia-container" className="flex flex-wrap justify-center gap-1.5 px-1.5 py-2.5">
          <div 
            id="gantt-tip-all"
            onClick={(e) => handleTipo('all', e)}
            className={`flex items-center gap-1 px-2 py-1.5 rounded-lg border cursor-pointer text-[9px] select-none ${ganttTipo === 'all' ? 'bg-[#FBE9E9] border-[#CD0000]/40 text-[#CD0000] ring-2 ring-offset-1 ring-[#CD0000]' : 'bg-[#F5F8F9] border-[#D5DEE2] hover:bg-[#EEF2F3]'}`}
          >
            <span className="font-semibold text-[#14212A]">Todos</span>
            <span className="font-bold font-mono text-[#14212A]">{total.toLocaleString()}</span>
          </div>
          {tipoList.map(({ tipo, cnt, cfg }) => {
            const active = isTipoActive(tipo);
            const lbl = tipo.replace(/^\d+\./, '').trim();
            return (
              <div 
                key={tipo} 
                id={`gantt-tip-${tipo.replace(/[^a-zA-Z0-9]/g, '-')}`}
                onClick={(e) => handleTipo(tipo, e)}
                className={`flex items-center gap-1 px-2 py-1 rounded-lg border cursor-pointer text-[9px] select-none ${active ? `${cfg.bg} ${cfg.border} ring-2 ring-offset-1 ring-[#CD0000] shadow-xs` : 'bg-white border-[#D5DEE2] hover:bg-[#F5F8F9]'}`}
              >
                <span className={`w-2 h-2 rounded-sm flex-shrink-0 ${cfg.bar}`} />
                <span className={`font-semibold ${active ? cfg.text : 'text-[#5A6A74]'} truncate max-w-24`}>{lbl}</span>
                <span className={`font-bold font-mono ${active ? cfg.text : 'text-[#14212A]'}`}>{cnt}</span>
                <span className={`px-1 py-0.5 rounded-full text-[8px] border ${active ? `${cfg.bg} ${cfg.text} ${cfg.border}` : 'bg-[#F5F8F9] text-[#5A6A74] border-[#D5DEE2]'}`}>
                  {total > 0 ? ((cnt / total) * 100).toFixed(0) : 0}%
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
