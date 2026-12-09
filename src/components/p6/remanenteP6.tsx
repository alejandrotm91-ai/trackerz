/**
 * Ventana «Remaining work» (botón junto a Schedule (F9), decisión del 9-dic-2026): el trabajo remanente
 * con la lógica actual, por mes (o semana / trimestre), en barras: Remaining Units (de la asignación de
 * material, como Activity Usage › Units › Remaining) y el personal requerido (o las cuadrillas) para
 * ejecutarlo, con la misma estimación que Activity Usage › Resources (cuadrilla por SubC con la matriz de
 * personal, o horas-hombre de montaje en 04.Precom_Eq). El usuario elige el conjunto (tipo, fase, ubicación,
 * SubC, SCAP y texto —con Enter—) y cómo agruparlo (por defecto SCAP: p. ej. en 03.Equipo Mecanico ·
 * Installation, Compuertas / Bombas / Equipos de izaje): un solo gráfico de Remaining Units con barras apiladas por
 * grupo (decisión del 9-dic-2026: p. ej. febrero = compuertas + bombas + izaje en una barra) y otro igual de personal,
 * con una tabla-leyenda por grupo (clic = mostrar / ocultar en los gráficos; ▸ = sus actividades).
 */
import React from 'react';
import { X, ChevronRight, ChevronDown, FileSpreadsheet } from 'lucide-react';
import { celda } from '../../utils/p6/xer';
import { aMinutos } from '../../utils/p6/calendario';
import type { ModeloP6 } from '../../utils/p6/modelo';
import { CAMPOS_AGRUPACION, valorCampo, type CampoAgrupacion, type Clasificacion } from '../../utils/p6/vistaEjecucion';
import { calcularUso, faseDe, sumarTramo, type FaseUso } from '../../utils/p6/uso';
import { estimarCuadrillas, POR_DEFECTO } from '../../utils/p6/cuadrillas';
import { CUADRILLA_DISCIPLINA, FACTOR_LOCAL, esPrecomEq, rendimientoDe, type Disciplina } from '../../utils/p6/rendimientos';
import { useMatrizPersonal } from './cuadrillasP6';
import type { UbicNivel } from './nivelacionP6';
import type { Actividad } from '../../types';

const MES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fCorta = (t: number | null | undefined) => {
  if (t == null || !isFinite(t)) return '';
  const d = new Date(t * 60000);
  return `${String(d.getUTCDate()).padStart(2, '0')}-${MES[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`;
};
const FASES: [FaseUso | '', string][] = [['', 'Any phase'], ['procura', 'Procurement'], ['flete', 'Freight'], ['montaje', 'Installation'], ['construccion', 'Construction']];
const UBICS: [UbicNivel | '', string][] = [['', 'Any location'], ['merinos', 'Merinos'], ['progreso', 'Progreso'], ['guayacanes', 'Guayacanes']];
type Escala = 'weeks' | 'months' | 'quarters';
const ESCALAS: [Escala, string][] = [['weeks', 'Weeks'], ['months', 'Months'], ['quarters', 'Quarters']];
interface FiltroRem {
  tipo: string; fase: FaseUso | ''; ubic: UbicNivel | ''; subc: string; scap: string; texto: string;
  agrupar: CampoAgrupacion; escala: Escala; vista: 'personnel' | 'crews'; sinD: boolean;
}
const POR_DEF: FiltroRem = { tipo: '', fase: 'montaje', ubic: '', subc: '', scap: '', texto: '', agrupar: 'scap', escala: 'months', vista: 'personnel', sinD: true };
const CLAVE_LS = 'p6.remanente';
const leerLocal = <T,>(k: string, def: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : def; } catch { return def; } };
const num = (v: number, d = 1) => v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: d });
/** Colores de los grupos apilados (corporativo primero, luego contrastes). */
const PALETA = ['#312E81', '#E3A008', '#0F766E', '#C0392B', '#5B8DEF', '#8E44AD', '#2E9E3A', '#D35400', '#A5B4FC', '#16A085', '#7F8C8D', '#F1C40F', '#1E1B4B', '#E67E22', '#27AE60', '#9B59B6', '#34495E', '#E74C3C', '#3498DB', '#B7950B'];
const SIN = '(none)';

/** Límites de los períodos (minutos UTC) desde el que contiene `desde` hasta pasar `hasta`. Semanas de domingo a sábado, como el cdo. */
function limites(desde: number, hasta: number, escala: Escala): number[] {
  const d = new Date(desde * 60000);
  const y = d.getUTCFullYear(), mo = d.getUTCMonth();
  const out: number[] = [];
  if (escala === 'weeks') {
    let t = Date.UTC(y, mo, d.getUTCDate() - d.getUTCDay()) / 60000;
    out.push(t);
    while (t <= hasta && out.length < 400) { t += 7 * 1440; out.push(t); }
    return out;
  }
  const paso = escala === 'months' ? 1 : 3;
  let k = escala === 'months' ? mo : Math.floor(mo / 3) * 3;
  let t = Date.UTC(y, k, 1) / 60000;
  out.push(t);
  while (t <= hasta && out.length < 400) { k += paso; t = Date.UTC(y, k, 1) / 60000; out.push(t); }
  return out;
}
const etiqueta = (t: number, escala: Escala) => {
  const d = new Date(t * 60000);
  const a = String(d.getUTCFullYear()).slice(2);
  if (escala === 'quarters') return `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${a}`;
  if (escala === 'weeks') return `${String(d.getUTCDate()).padStart(2, '0')}-${MES[d.getUTCMonth()]}`;
  return `${MES[d.getUTCMonth()]} ${a}`;
};

interface Grupo { clave: string; acts: number[]; units: Float64Array; pers: Float64Array; remU: number; unidades: Map<string, number> }

export const DialogoRemanente: React.FC<{
  m: ModeloP6; clasif: Map<string, Clasificacion>; master: Map<string, Actividad>; version: number;
  ubicacion: (i: number) => UbicNivel | '';
  onIr: (i: number) => void; onCerrar: () => void;
}> = ({ m, clasif, master, version, ubicacion, onIr, onCerrar }) => {
  const t = m.task;
  const campo = React.useCallback((i: number, k: CampoAgrupacion) => { const c = celda(t, t.filas[i], 'task_code'); return valorCampo(master.get(c), k, clasif.get(c)); }, [t, master, clasif]);
  const masterDe = React.useCallback((i: number) => master.get(celda(t, t.filas[i], 'task_code')), [t, master]);
  const esTarea = (fl: string[]) => { const tipo = celda(t, fl, 'task_type'); return tipo !== 'TT_Mile' && tipo !== 'TT_FinMile' && tipo !== 'TT_LOE' && tipo !== 'TT_WBS'; };

  // Valores del 05.Tipo presentes (actividades no terminadas)
  const tipos = React.useMemo(() => {
    const c = new Map<string, number>();
    t.filas.forEach((fl, i) => { if (celda(t, fl, 'status_code') === 'TK_Complete' || !esTarea(fl)) return; const v = campo(i, 'tipo'); if (v) c.set(v, (c.get(v) ?? 0) + 1); });
    return [...c].sort((a, b) => a[0].localeCompare(b[0], 'es', { numeric: true }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, campo, version]);
  const [f, setF] = React.useState<FiltroRem>(() => {
    const guardado = leerLocal<Partial<FiltroRem> | null>(CLAVE_LS, null);
    if (guardado) return { ...POR_DEF, ...guardado, texto: guardado.texto ?? '' };
    return POR_DEF;
  });
  // Primera vez: el tipo mecánico, como el ejemplo (Compuertas, Bombas, Equipos de izaje)
  React.useEffect(() => {
    if (leerLocal<unknown>(CLAVE_LS, null)) return;
    const mec = tipos.find(([v]) => /mec[aá]n/i.test(v));
    if (mec) setF(x => ({ ...x, tipo: mec[0] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipos.length]);
  React.useEffect(() => { try { localStorage.setItem(CLAVE_LS, JSON.stringify(f)); } catch { /* sin almacenamiento */ } }, [f]);
  // Texto: solo se aplica con Enter
  const [borrador, setBorrador] = React.useState(f.texto);
  React.useEffect(() => { setBorrador(f.texto); }, [f.texto]);

  // Partida D (WBS de primer nivel «D», pendientes de confirmar: fechas provisionales)
  const esPartidaD = React.useMemo(() => {
    const w = m.xer.tablas.get('PROJWBS');
    const nodos = new Map<string, { padre: string; cod: string }>();
    for (const fw of w?.filas || []) nodos.set(celda(w!, fw, 'wbs_id'), { padre: celda(w!, fw, 'parent_wbs_id'), cod: celda(w!, fw, 'wbs_short_name') });
    const cache = new Map<string, boolean>();
    const enD = (id: string): boolean => {
      if (cache.has(id)) return cache.get(id)!;
      const r: string[] = [];
      for (let x = nodos.get(id); x; x = nodos.get(x.padre)) r.unshift(x.cod);
      const v = r[1] === 'D';
      cache.set(id, v);
      return v;
    };
    return (i: number) => enD(celda(t, t.filas[i], 'wbs_id'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, version]);

  // Conjunto antes de SubC / SCAP (para los recuentos de esos desplegables)
  const base = React.useMemo(() => {
    const out: number[] = [];
    const txt = f.texto.trim().toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
    t.filas.forEach((fl, i) => {
      if (!esTarea(fl) || celda(t, fl, 'status_code') === 'TK_Complete') return;
      if (f.tipo && campo(i, 'tipo') !== f.tipo) return;
      if (f.fase && faseDe(celda(t, fl, 'task_name')) !== f.fase) return;
      if (f.ubic && ubicacion(i) !== f.ubic) return;
      if (f.sinD && esPartidaD(i)) return;
      if (txt.length) {
        const cod = celda(t, fl, 'task_code').toLowerCase(), nom = celda(t, fl, 'task_name').toLowerCase();
        if (!txt.some(x => cod.includes(x) || nom.includes(x))) return;
      }
      out.push(i);
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, campo, f.tipo, f.fase, f.ubic, f.sinD, f.texto, ubicacion, esPartidaD, version]);
  const valores = React.useMemo(() => {
    const subc = new Map<string, number>(), scap = new Map<string, number>();
    for (const i of base) {
      const s = campo(i, 'subcontratista'); if (s) subc.set(s, (subc.get(s) ?? 0) + 1);
      if (!f.subc || s === f.subc) { const c = campo(i, 'scap'); if (c) scap.set(c, (scap.get(c) ?? 0) + 1); }
    }
    const orden = (x: Map<string, number>) => [...x].sort((a, b) => a[0].localeCompare(b[0], 'es', { numeric: true }));
    return { subc: orden(subc), scap: orden(scap) };
  }, [base, campo, f.subc]);
  const conjunto = React.useMemo(() => base.filter(i => (!f.subc || campo(i, 'subcontratista') === f.subc) && (!f.scap || campo(i, 'scap') === f.scap)), [base, campo, f.subc, f.scap]);

  // Períodos: desde el de la fecha de datos hasta el fin temprano más tardío del conjunto
  const lim = React.useMemo(() => {
    let fin = m.fechaDatos;
    for (const i of conjunto) { const ef = aMinutos(celda(t, t.filas[i], 'early_end_date')); if (ef != null && ef > fin) fin = ef; }
    return limites(m.fechaDatos, fin, f.escala);
  }, [m, t, conjunto, f.escala]);
  const nPer = Math.max(0, lim.length - 1);

  // Personal: la misma estimación que Activity Usage › Resources (tamaños de cuadrilla guardados en «Crew size»)
  const matriz = useMatrizPersonal(true);
  const tamManual = React.useMemo(() => leerLocal<Record<string, number>>('p6.cuadrillas', {}), []);
  const tamDefecto = React.useMemo(() => leerLocal<number>('p6.cuadrillaDefecto', POR_DEFECTO), []);
  const tamDisc = React.useMemo(() => ({ ...CUADRILLA_DISCIPLINA, ...leerLocal<Partial<Record<Disciplina, number>>>('p6.cuadrillaDisc', {}) }), []);
  const factorLocal = React.useMemo(() => leerLocal<number>('p6.factorLocal', FACTOR_LOCAL), []);
  const hhAct = React.useMemo(() => {
    const out = new Map<number, { H: number; disc: Disciplina }>();
    t.filas.forEach((fl, i) => {
      if (!esPrecomEq(campo(i, 'grupo'))) return;
      const a = masterDe(i);
      const cant = Number(a?.cantidadCdo) || 0;
      if (!a || cant <= 0) return;
      const rd = rendimientoDe({ componente: campo(i, 'componente'), scap: campo(i, 'scap'), unit: campo(i, 'unit'), descripcion: a.descripcion || celda(t, fl, 'task_name'), unidad: a.unidad });
      out.set(i, { H: cant * rd.hh[1] * factorLocal, disc: rd.disciplina });
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, campo, masterDe, factorLocal, version]);
  const incluirRec = React.useCallback((i: number) => {
    const fa = faseDe(celda(t, t.filas[i], 'task_name'));
    return (fa === 'montaje' || fa === 'construccion') && !/ingenier/i.test(campo(i, 'grupo'));
  }, [t, campo]);
  const subcDe = React.useCallback((i: number) => campo(i, 'subcontratista'), [campo]);
  const estCuad = React.useMemo(() => (matriz.registros ? estimarCuadrillas(m, subcDe, incluirRec, matriz.registros, 8) : new Map()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [matriz.registros, m, subcDe, incluirRec, version]);
  const personasDe = React.useCallback((i: number) => {
    if (f.vista === 'crews') return 1;
    const s = subcDe(i);
    return tamManual[s] ?? estCuad.get(s)?.estimado ?? tamDefecto;
  }, [f.vista, subcDe, tamManual, estCuad, tamDefecto]);

  const usoU = React.useMemo(() => calcularUso(m, lim, 'units'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, lim, version]);
  const usoP = React.useMemo(() => calcularUso(m, lim, 'resources', {
    incluir: i => incluirRec(i) || hhAct.has(i), personas: personasDe,
    hh: i => hhAct.get(i)?.H ?? null, porCuadrilla: i => tamDisc[hhAct.get(i)?.disc ?? 'Mecánica'], cuadrillas: f.vista === 'crews',
  }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, lim, incluirRec, personasDe, hhAct, tamDisc, f.vista, version]);

  // Grupos
  const { grupos, total, sinTrabajo } = React.useMemo(() => {
    const g = new Map<string, Grupo>();
    const tot: Grupo = { clave: 'All selected', acts: [], units: new Float64Array(nPer), pers: new Float64Array(nPer), remU: 0, unidades: new Map() };
    let sinTrabajo = 0;
    for (const i of conjunto) {
      const ru = usoU.get(i)?.r, rp = usoP.get(i)?.r;
      const sumU = ru ? ru.vals.reduce((s, v) => s + v, 0) : 0;
      const sumP = rp ? rp.vals.reduce((s, v) => s + v, 0) : 0;
      if (sumU <= 1e-9 && sumP <= 1e-9) { sinTrabajo++; continue; }
      const k = campo(i, f.agrupar) || SIN;
      const x = g.get(k) ?? g.set(k, { clave: k, acts: [], units: new Float64Array(nPer), pers: new Float64Array(nPer), remU: 0, unidades: new Map() }).get(k)!;
      const u = (masterDe(i)?.unidad || '').trim() || '?';
      for (const y of [x, tot]) {
        y.acts.push(i);
        sumarTramo(y.units, ru); sumarTramo(y.pers, rp);
        y.remU += sumU;
        if (sumU > 1e-9) y.unidades.set(u, (y.unidades.get(u) ?? 0) + sumU);
      }
    }
    const sumaP = (x: Grupo) => x.pers.reduce((s, v) => s + v, 0);
    const lista = [...g.values()].sort((a, b) => (a.clave === SIN ? 1 : b.clave === SIN ? -1 : sumaP(b) - sumaP(a) || b.remU - a.remU || a.clave.localeCompare(b.clave)));
    return { grupos: lista, total: tot, sinTrabajo };
  }, [conjunto, usoU, usoP, campo, masterDe, f.agrupar, nPer]);

  const [abiertos, setAbiertos] = React.useState<Set<string>>(new Set());
  const alternar = (k: string) => setAbiertos(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const etqPers = f.vista === 'crews' ? 'Crews' : 'Personnel';
  const unidadDe = (x: Grupo) => [...x.unidades].sort((a, b) => b[1] - a[1]).map(([u]) => u);
  const etiquetas = React.useMemo(() => lim.slice(0, -1).map(x => etiqueta(x, f.escala)), [lim, f.escala]);

  const exportar = async () => {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Remaining work', { views: [{ state: 'frozen', xSplit: 4, ySplit: 2 }] });
    ws.addRow([`Remaining work (current logic) · Data Date ${fCorta(m.fechaDatos)} · ${[f.tipo, FASES.find(x => x[0] === f.fase)?.[1], UBICS.find(x => x[0] === f.ubic)?.[1], f.subc, f.scap, f.texto && `«${f.texto}»`].filter(Boolean).join(' · ')} · grouped by ${CAMPOS_AGRUPACION.find(c => c.k === f.agrupar)?.etq}`]);
    ws.getRow(1).font = { bold: true };
    const cab = ['Group', 'Measure', 'Unit', 'Activities', 'Total / Peak', ...etiquetas];
    ws.addRow(cab);
    ws.getRow(2).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(2).eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } }; });
    const fila = (x: Grupo, medida: 'u' | 'p') => {
      const vals = Array.from(medida === 'u' ? x.units : x.pers);
      const r = ws.addRow([x.clave, medida === 'u' ? 'Remaining Units' : `${etqPers} (avg per period)`, medida === 'u' ? unidadDe(x).join(', ') : '', x.acts.length,
        medida === 'u' ? x.remU : Math.max(0, ...vals), ...vals]);
      r.eachCell((c, k) => { if (k >= 5) c.numFmt = '#,##0.0'; });
      if (x === total) r.font = { bold: true };
    };
    fila(total, 'u'); fila(total, 'p');
    for (const x of grupos) { fila(x, 'u'); fila(x, 'p'); }
    ws.getColumn(1).width = 30; ws.getColumn(2).width = 26; ws.getColumn(3).width = 8; ws.getColumn(4).width = 10; ws.getColumn(5).width = 12;
    for (let k = 6; k <= cab.length; k++) ws.getColumn(k).width = 10;
    const wa = wb.addWorksheet('Activities', { views: [{ state: 'frozen', ySplit: 1 }] });
    const cabA = ['Group', 'Activity ID', 'Activity Name', 'SubC', 'Status', 'Remaining Units', 'Unit', 'Remaining Start', 'Finish', `${etqPers} (peak)`];
    wa.addRow(cabA);
    wa.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    wa.getRow(1).eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } }; });
    for (const x of grupos) for (const i of x.acts) {
      const fl = t.filas[i];
      const ru = usoU.get(i)?.r, rp = usoP.get(i)?.r;
      const ini = celda(t, fl, 'status_code') === 'TK_Active' ? m.fechaDatos : aMinutos(celda(t, fl, 'early_start_date'));
      wa.addRow([x.clave, celda(t, fl, 'task_code'), celda(t, fl, 'task_name'), campo(i, 'subcontratista'), celda(t, fl, 'status_code') === 'TK_Active' ? 'In Progress' : 'Not Started',
        ru ? ru.vals.reduce((s, v) => s + v, 0) : 0, masterDe(i)?.unidad || '', fCorta(ini), fCorta(aMinutos(celda(t, fl, 'early_end_date'))), rp ? Math.max(0, ...rp.vals) : 0]);
    }
    wa.getColumn(6).numFmt = '#,##0.00'; wa.getColumn(10).numFmt = '#,##0.0';
    [26, 16, 50, 14, 12, 14, 7, 14, 12, 14].forEach((w, k) => { wa.getColumn(k + 1).width = w; });
    wa.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cabA.length } };
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a'); a.href = url; a.download = `T3_remaining_work_${f.escala}_${new Date().toISOString().slice(0, 10)}.xlsx`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const sel = 'border border-[#D5DEE2] rounded px-1.5 py-1 bg-white';
  // Grupos ocultos con clic en la leyenda (no se apilan ni suman)
  const [ocultos, setOcultos] = React.useState<Set<string>>(new Set());
  React.useEffect(() => { setOcultos(new Set()); setAbiertos(new Set()); }, [f.agrupar]);
  const colorDe = React.useMemo(() => new Map(grupos.map((x, k) => [x.clave, x.clave === SIN ? '#B8C0C6' : PALETA[k % PALETA.length]])), [grupos]);
  const visiblesG = grupos.filter(x => !ocultos.has(x.clave));
  const sumar = (k: 'units' | 'pers') => { const r = new Float64Array(nPer); for (const x of visiblesG) for (let j = 0; j < nPer; j++) r[j] += x[k][j]; return r; };
  const totU = sumar('units'), totP = sumar('pers');
  const unidadesVis = [...new Set(visiblesG.flatMap(x => unidadDe(x)))];
  const per = f.escala === 'weeks' ? 'week' : f.escala === 'quarters' ? 'quarter' : 'month';
  const series = (k: 'units' | 'pers') => visiblesG.map(x => ({ clave: x.clave, color: colorDe.get(x.clave)!, vals: x[k] }));
  const tablaGrupos = () => (
    <table id="p6-rem-leyenda" className="w-full border-collapse bg-white border border-[#E2E6E9] text-[11px]">
      <thead className="bg-[#EEF0FB] text-[#1E1B4B] text-[10.5px] sticky top-0">
        <tr>
          <th className="px-1 py-1 w-6" /><th className="px-1 text-left">{CAMPOS_AGRUPACION.find(c => c.k === f.agrupar)?.etq} <span className="font-normal text-[#5A6A74]">(click to show / hide in the charts)</span></th>
          <th className="px-1 text-right">Activities</th><th className="px-1 text-right">Remaining Units</th><th className="px-1 text-left">Unit</th>
          <th className="px-1 text-right">Peak {etqPers.toLowerCase()}</th>{f.vista === 'personnel' && <th className="px-1 text-right">Person-{per}s</th>}
        </tr>
      </thead>
      <tbody>
        {grupos.map(x => {
          const oculto = ocultos.has(x.clave), abierto = abiertos.has(x.clave);
          return (
            <React.Fragment key={x.clave}>
              <tr data-remanente-grupo={x.clave} className={`border-t border-[#EEF2F3] hover:bg-[#F7F8FC] ${oculto ? 'opacity-45' : ''}`}>
                <td className="px-1 text-center">
                  <button onClick={() => alternar(x.clave)} className="p-0.5 hover:bg-[#EEF0FB] rounded cursor-pointer" title="Show the activities">
                    {abierto ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                </td>
                <td className="px-1">
                  <button data-rem-leyenda={x.clave} onClick={() => setOcultos(o => { const n = new Set(o); if (n.has(x.clave)) n.delete(x.clave); else n.add(x.clave); return n; })}
                    className="flex items-center gap-1.5 cursor-pointer font-semibold text-[#1E1B4B]" title={oculto ? 'Show in the charts' : 'Hide from the charts'}>
                    <span className="inline-block w-3 h-3 rounded-sm" style={{ background: oculto ? 'transparent' : colorDe.get(x.clave), border: `1.5px solid ${colorDe.get(x.clave)}` }} />
                    <span className={oculto ? 'line-through' : ''}>{x.clave}</span>
                  </button>
                </td>
                <td className="px-1 text-right">{num(x.acts.length, 0)}</td>
                <td className="px-1 text-right font-semibold">{num(x.remU, 1)}</td>
                <td className="px-1">{unidadDe(x).join(', ')}</td>
                <td className="px-1 text-right">{num(Math.max(0, ...x.pers), 1)}</td>
                {f.vista === 'personnel' && <td className="px-1 text-right">{num(x.pers.reduce((a, v) => a + v, 0), 1)}</td>}
              </tr>
              {abierto && (
                <tr><td /><td colSpan={f.vista === 'personnel' ? 6 : 5} className="pb-1">
                  <table className="w-full border-collapse text-[10.5px]">
                    <thead className="text-[#5A6A74]">
                      <tr><th className="px-1 text-left">Activity ID</th><th className="px-1 text-left">Activity Name</th><th className="px-1 text-left">SubC</th><th className="px-1 text-left">Status</th>
                        <th className="px-1 text-right">Rem. Units</th><th className="px-1 text-left">Unit</th><th className="px-1 text-left">Rem. Start</th><th className="px-1 text-left">Finish</th><th className="px-1 text-right">{etqPers} (peak)</th></tr>
                    </thead>
                    <tbody>
                      {[...x.acts].sort((a, b) => (aMinutos(celda(t, t.filas[a], 'early_start_date')) ?? 0) - (aMinutos(celda(t, t.filas[b], 'early_start_date')) ?? 0)).map(i => {
                        const fl = t.filas[i];
                        const ru = usoU.get(i)?.r, rp = usoP.get(i)?.r;
                        const activa = celda(t, fl, 'status_code') === 'TK_Active';
                        return (
                          <tr key={i} data-remanente-act={celda(t, fl, 'task_code')} className="border-t border-[#F1F3F4] hover:bg-[#F7F8FC]">
                            <td className="px-1 whitespace-nowrap"><button onClick={() => onIr(i)} className="text-[#312E81] hover:underline cursor-pointer font-mono" title="Go to the activity">{celda(t, fl, 'task_code')}</button></td>
                            <td className="px-1 max-w-[340px] truncate" title={celda(t, fl, 'task_name')}>{celda(t, fl, 'task_name')}</td>
                            <td className="px-1">{campo(i, 'subcontratista')}</td>
                            <td className="px-1">{activa ? 'In Progress' : 'Not Started'}</td>
                            <td className="px-1 text-right">{num(ru ? ru.vals.reduce((a, v) => a + v, 0) : 0, 2)}</td>
                            <td className="px-1">{masterDe(i)?.unidad || ''}</td>
                            <td className="px-1 whitespace-nowrap">{fCorta(activa ? m.fechaDatos : aMinutos(celda(t, fl, 'early_start_date')))}</td>
                            <td className="px-1 whitespace-nowrap">{fCorta(aMinutos(celda(t, fl, 'early_end_date')))}</td>
                            <td className="px-1 text-right">{num(rp ? Math.max(0, ...rp.vals) : 0, 1)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </td></tr>
              )}
            </React.Fragment>
          );
        })}
      </tbody>
    </table>
  );

  return (
    <div className="fixed inset-0 z-[70] bg-black/30 flex items-center justify-center p-4" onClick={onCerrar}>
      <div id="p6-remanente-ventana" className="bg-[#F4F4F4] border border-[#9A9A9A] shadow-2xl w-[1200px] max-w-full max-h-[94vh] flex flex-col text-[11.5px] text-[#14212A]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-3 py-1.5 bg-[#E2E2E2] border-b border-[#B5B5B5]">
          <b>Remaining work · current logic</b>
          <button onClick={onCerrar} className="p-0.5 hover:bg-white rounded cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-3 flex flex-col gap-2 overflow-hidden min-h-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold">Activities:</span>
            <select id="p6-rem-tipo" value={f.tipo} onChange={e => setF({ ...f, tipo: e.target.value, subc: '', scap: '' })} className={sel} title="Type (05.Tipo); count = activities not completed">
              <option value="">Any type</option>
              {tipos.map(([v, n]) => <option key={v} value={v}>{v} ({n})</option>)}
            </select>
            <select id="p6-rem-fase" value={f.fase} onChange={e => setF({ ...f, fase: e.target.value as FaseUso | '', subc: '', scap: '' })} className={sel} title="Phase by activity name">
              {FASES.map(([k, etq]) => <option key={k} value={k}>{etq}</option>)}
            </select>
            <select id="p6-rem-ubic" value={f.ubic} onChange={e => setF({ ...f, ubic: e.target.value as UbicNivel | '' })} className={sel} title="Location, the same as the location filter of the top bar">
              {UBICS.map(([k, etq]) => <option key={k} value={k}>{etq}</option>)}
            </select>
            <select id="p6-rem-subc" value={f.subc} onChange={e => setF({ ...f, subc: e.target.value, scap: '' })} className={sel} title="Subcontractor (11.SubC)">
              <option value="">Any subcontractor</option>
              {valores.subc.map(([v, n]) => <option key={v} value={v}>{v} ({n})</option>)}
            </select>
            <select id="p6-rem-scap" value={f.scap} onChange={e => setF({ ...f, scap: e.target.value })} className={sel} title="SCAP (07.SCAP)">
              <option value="">Any SCAP</option>
              {valores.scap.map(([v, n]) => <option key={v} value={v}>{v} ({n})</option>)}
            </select>
            <input id="p6-rem-texto" value={borrador} onChange={e => setBorrador(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setF({ ...f, texto: borrador.trim() }); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setBorrador(f.texto); } }}
              placeholder="Activity ID or name (Enter)" title="Contains, not case-sensitive; several separated by commas = any. Press Enter to apply, Esc to undo the typing"
              className={`${sel} w-[190px] ${borrador.trim() !== f.texto ? '!bg-amber-50 !border-amber-400' : f.texto ? '!bg-[#FFF8C5]' : ''}`} />
            {f.texto && <button id="p6-rem-texto-quitar" onClick={() => { setF({ ...f, texto: '' }); setBorrador(''); }} className="p-0.5 hover:bg-white rounded cursor-pointer" title="Clear text"><X className="w-3.5 h-3.5" /></button>}
            <label className="flex items-center gap-1 cursor-pointer" title="Leave out the WBS «D» (items pending confirmation by the Engineer, provisional dates 30-Apr-27)">
              <input id="p6-rem-sin-d" type="checkbox" checked={f.sinD} onChange={e => setF({ ...f, sinD: e.target.checked })} /> Without «D» items
            </label>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold">Group by:</span>
            <select id="p6-rem-agrupar" value={f.agrupar} onChange={e => { setF({ ...f, agrupar: e.target.value as CampoAgrupacion }); setAbiertos(new Set()); }} className={sel}>
              {CAMPOS_AGRUPACION.map(c => <option key={c.k} value={c.k}>{c.etq}</option>)}
            </select>
            <div className="flex items-center border border-[#D5DEE2] rounded overflow-hidden bg-white">
              {ESCALAS.map(([k, etq]) => (
                <button key={k} data-rem-escala={k} onClick={() => setF({ ...f, escala: k })}
                  className={`px-2 py-1 cursor-pointer ${f.escala === k ? 'bg-[#312E81] text-white' : 'hover:bg-[#EEF0FB]'}`}>{etq}</button>
              ))}
            </div>
            <div className="flex items-center border border-[#D5DEE2] rounded overflow-hidden bg-white" title="Personnel = crews × people per crew of its SubC (or installation man-hours in 04.Precom_Eq), as Activity Usage › Resources; crew sizes from «Crew size»">
              {(['personnel', 'crews'] as const).map(k => (
                <button key={k} data-rem-vista={k} onClick={() => setF({ ...f, vista: k })}
                  className={`px-2 py-1 cursor-pointer ${f.vista === k ? 'bg-[#0F766E] text-white' : 'hover:bg-[#E6F4F1]'}`}>{k === 'personnel' ? 'Personnel' : 'Crews'}</button>
              ))}
            </div>
            <span className="text-[#5A6A74]">
              Data Date {fCorta(m.fechaDatos)} · {num(conjunto.length, 0)} activities not completed{sinTrabajo ? ` (${num(sinTrabajo, 0)} without remaining units or crew)` : ''}
              {matriz.cargando ? ' · loading personnel matrix…' : ''}
            </span>
            <button id="p6-rem-exportar" onClick={exportar} disabled={!grupos.length}
              className="ml-auto px-2 py-1 border border-[#B5B5B5] rounded bg-white hover:bg-[#F5F8F9] cursor-pointer flex items-center gap-1 disabled:opacity-50">
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#2B7F52]" /> Export Excel
            </button>
          </div>
          <div className="text-[#5A6A74] text-[10.5px]">
            Remaining Units of the material assignment (load them with «Units &amp; attributes ← Master») spread over the working time of each activity from its remaining start to its early finish; {etqPers.toLowerCase()} as Activity Usage › Resources (Installation and Construction activities; 04.Precom_Eq from installation man-hours). Nothing is changed in the schedule.
          </div>
          <div id="p6-rem-graficos" className="overflow-auto min-h-0 flex-1 flex flex-col gap-2">
            {grupos.length ? (
              <>
                <div className="bg-white border border-[#8A8FC9] rounded p-2 flex flex-col gap-2">
                  <div className="text-[#5A6A74]">
                    <b className="text-[#1E1B4B]">{num(visiblesG.reduce((a, x) => a + x.acts.length, 0), 0)}</b> activities · <b className="text-[#14212A]">{num(visiblesG.reduce((a, x) => a + x.remU, 0), 1)}</b> remaining units{unidadesVis.length ? ` (${unidadesVis.join(', ')})` : ''}
                    {' '}· peak <b className="text-[#14212A]">{num(Math.max(0, ...totP), 1)}</b> {etqPers.toLowerCase()}
                    {f.vista === 'personnel' ? ` · ${num(totP.reduce((a, v) => a + v, 0), 1)} person-${per}s` : ''}
                    {ocultos.size ? ` · ${ocultos.size} hidden` : ''}
                  </div>
                  <div id="p6-rem-leyenda-chips" className="flex flex-wrap gap-x-3 gap-y-1 text-[10.5px]">
                    {grupos.map(x => {
                      const oculto = ocultos.has(x.clave);
                      return (
                        <button key={x.clave} data-rem-chip={x.clave} onClick={() => setOcultos(o => { const n = new Set(o); if (n.has(x.clave)) n.delete(x.clave); else n.add(x.clave); return n; })}
                          className={`flex items-center gap-1 cursor-pointer ${oculto ? 'opacity-45 line-through' : ''}`} title={oculto ? 'Show in the charts' : 'Hide from the charts'}>
                          <span className="inline-block w-2.5 h-2.5 rounded-sm" style={{ background: oculto ? 'transparent' : colorDe.get(x.clave), border: `1.5px solid ${colorDe.get(x.clave)}` }} />{x.clave}
                        </button>
                      );
                    })}
                  </div>
                  <Apiladas id="p6-rem-graf-units" titulo={`Remaining Units per ${per}${unidadesVis.length > 1 ? ` (mixed units: ${unidadesVis.join(', ')})` : unidadesVis.length ? ` (${unidadesVis[0]})` : ''}`} series={series('units')} totales={totU} etiquetas={etiquetas} />
                  <Apiladas id="p6-rem-graf-pers" titulo={`${etqPers} required (average per ${per})`} series={series('pers')} totales={totP} etiquetas={etiquetas} />
                </div>
                {tablaGrupos()}
              </>
            ) : <div className="px-2 py-6 text-center text-[#5A6A74] bg-white border border-[#E2E6E9] rounded">No remaining work with this selection.</div>}
          </div>
        </div>
      </div>
    </div>
  );
};

/** Barras apiladas por período: un segmento por grupo (con su valor dentro si cabe) y el total encima. */
const Apiladas: React.FC<{ id: string; titulo: string; series: { clave: string; color: string; vals: Float64Array }[]; totales: Float64Array; etiquetas: string[] }> = ({ id, titulo, series, totales, etiquetas }) => {
  const n = totales.length;
  const max = Math.max(1e-9, ...totales);
  const w = Math.max(30, Math.min(130, 1100 / Math.max(1, n)));
  const ancho = 30 + n * w, alto = 230, pie = 18, cab = 16;
  const esc = (alto - pie - cab) / max;
  const bw = Math.min(64, w - 8);
  const f1 = (v: number) => (v >= 100 ? v.toFixed(0) : v.toFixed(1));
  return (
    <div id={id} className="min-w-0">
      <div className="text-[10.5px] font-semibold mb-0.5">{titulo}</div>
      <div className="overflow-x-auto">
        <svg width={ancho} height={alto} className="block">
          {Array.from({ length: n }, (_, k) => {
            const x = 30 + k * w + (w - bw) / 2;
            let base = alto - pie;
            return (
              <g key={k} data-rem-barra={etiquetas[k]}>
                {series.map(s => {
                  const v = s.vals[k];
                  if (v <= 1e-9) return null;
                  const h = v * esc;
                  base -= h;
                  return (
                    <g key={s.clave} data-rem-segmento={s.clave}>
                      <rect x={x} y={base} width={bw} height={h} fill={s.color} stroke="#fff" strokeWidth={h > 2 ? 0.6 : 0}><title>{`${etiquetas[k]} · ${s.clave}: ${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`}</title></rect>
                      {h >= 12 && bw >= 22 && <text x={x + bw / 2} y={base + h / 2 + 3} fontSize="8.5" textAnchor="middle" fill="#fff" pointerEvents="none">{f1(v)}</text>}
                    </g>
                  );
                })}
                {totales[k] > 0.05 && <text x={x + bw / 2} y={base - 3} fontSize="9.5" textAnchor="middle" fill="#14212A" fontWeight="bold">{f1(totales[k])}</text>}
                <text x={30 + k * w + w / 2} y={alto - 4} fontSize="9.5" textAnchor="middle" fill="#14212A">{etiquetas[k]}</text>
              </g>
            );
          })}
          <line x1={28} x2={ancho} y1={alto - pie} y2={alto - pie} stroke="#9AA6AD" />
        </svg>
      </div>
    </div>
  );
};
