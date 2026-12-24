/**
 * Ventana «Cut» de T₃: corte de obra / cierre de actividades (ver `utils/p6/corte.ts`).
 * Muestra lo que se inicia (pestaña NotStarted) y lo que se cierra (DEF_100) con la ejecución semanal
 * del Master y el estado del XER; exporta el Excel de la especificación y el admin lo aplica como
 * cambios sin guardar (nueva fecha de datos + fechas reales + F9), que luego se guardan con Save y se
 * exportan a Primavera.
 */
import React from 'react';
import { XLSX, cargarXlsx } from '../../utils/xlsxDiferido';
import { ChevronDown, ChevronRight, Download, Scissors, X } from 'lucide-react';
import type { Actividad } from '../../types';
import type { ModeloP6 } from '../../utils/p6/modelo';
import type { Clasificacion } from '../../utils/p6/vistaEjecucion';
import { calcularCorte, type FilaCorte } from '../../utils/p6/corte';
import { calcularCostos, type FilaCosto, type FilaSinM3 } from '../../utils/p6/costoReal';
import type { MasterCdoItem } from '../../types/masterCdo';

const MES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** «AAAA-MM-DD[ HH:MM]» → «dd-MMM-yy[ HH:MM]» (formato de P6). */
const fP6 = (s: string | null) => (s ? `${s.slice(8, 10)}-${MES[Number(s.slice(5, 7)) - 1]}-${s.slice(2, 4)}${s.length > 10 ? ` ${s.slice(11, 16)}` : ''}` : '—');
const ESTADO: Record<string, string> = { TK_NotStart: 'Not Started', TK_Active: 'In Progress', TK_Complete: 'Completed' };

/** Serie de Excel (base 30/12/1899) de «AAAA-MM-DD[ HH:MM]», sin zona horaria. */
function serie(s: string | null): number | null {
  if (!s) return null;
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  const h = s.length > 10 ? Number(s.slice(11, 13)) : 0, mi = s.length > 10 ? Number(s.slice(14, 16)) : 0;
  return (Date.UTC(y, m - 1, d, h, mi) - Date.UTC(1899, 11, 30)) / 86400000;
}
const letra = (c: number) => XLSX.utils.encode_col(c);

/** Libro con las pestañas NotStarted y DEF_100 de la especificación (cabecera con filtros y fila 1 inmovilizada). */
function libroCorte(iniciar: FilaCorte[], cerrar: FilaCorte[], semana0: string | null, estancadas: FilaCorte[] = []): Uint8Array {
  // Columna V- de una semana: las semanas van en pares C-/V- desde AU (V- de la primera en AV), una por semana
  const colV = (dom: string | null) => {
    if (!dom || !semana0) return '';
    const k = Math.round((serie(dom)! - serie(semana0)!) / 7);
    return k >= 0 ? letra(47 + 2 * k) : '';
  };
  const cabSemana = (dom: string | null) => (dom ? `V-${dom.slice(8, 10)}-${MES[Number(dom.slice(5, 7)) - 1].toLowerCase()}-${dom.slice(2, 4)}` : '');
  const FECHA = 'dd/mm/yyyy', FECHA_HORA = 'dd/mm/yyyy hh:mm AM/PM';
  type Celda = string | number | null | { n: number | null; z: string };
  const hoja = (cab: string[], filas: Celda[][]) => {
    const ws = XLSX.utils.aoa_to_sheet([cab]);
    filas.forEach((fila, r) => fila.forEach((v, c) => {
      const ref = XLSX.utils.encode_cell({ r: r + 1, c });
      if (v == null || v === '') return;
      if (typeof v === 'object') { if (v.n != null) ws[ref] = { t: 'n', v: v.n, z: v.z }; return; }
      ws[ref] = typeof v === 'number' ? { t: 'n', v } : { t: 's', v };
    }));
    const rango = { s: { r: 0, c: 0 }, e: { r: filas.length, c: cab.length - 1 } };
    ws['!ref'] = XLSX.utils.encode_range(rango);
    ws['!autofilter'] = { ref: XLSX.utils.encode_range(rango) };
    ws['!cols'] = cab.map(h => ({ wch: Math.max(10, Math.min(48, h.length + 4)) }));
    return ws;
  };
  const d = (s: string | null, z = FECHA) => ({ n: serie(s), z });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, hoja(
    ['Fila', 'WBS', 'Activity ID', 'Activity Name', 'Status P6', 'Start P6', 'Venta Ex', 'Columna 1ª ejec.', 'Semana (fila 2)', 'Fecha semana', 'Fecha inicio (+1 día)', 'Fecha Fin +4d'],
    iniciar.map(f => [f.filaExcel, f.wbs, f.cod, f.nombre, f.estadoMaster, d(f.startP6), { n: f.ventaEx, z: '#,##0.00' }, colV(f.primera), cabSemana(f.primera), d(f.primera), d(f.inicioReal, FECHA_HORA), d(f.finReal, FECHA_HORA)]),
  ), 'NotStarted');
  XLSX.utils.book_append_sheet(wb, hoja(
    ['Fila', 'WBS', 'Activity ID', 'Paquete', 'Activity Name', 'SubC', 'Status P6', '% Ex (AP)', 'Venta Ex', 'Start P6', 'Finish P6', 'Última semana ejec.', 'Fecha Fin +4d'],
    cerrar.map(f => [f.filaExcel, f.wbs, f.cod, f.paquete, f.nombre, f.subc, f.estadoMaster, { n: f.pctEx, z: '0.00%' }, { n: f.ventaEx, z: '#,##0.00' }, d(f.startP6), d(f.finishP6), d(f.ultima), d(f.finReal, FECHA_HORA)]),
  ), 'DEF_100');
  if (estancadas.length) XLSX.utils.book_append_sheet(wb, hoja(
    ['CAP', 'Fila', 'WBS', 'Activity ID', 'Activity Name', 'SubC', 'Status P6', '% Ex (AP)', 'Venta Ex', 'Start P6', 'Finish P6', 'Última semana ejec.', 'Semanas sin avance', 'Fecha Fin +4d', 'Cerrar', 'Nota'],
    [...estancadas].sort((x, y) => (x.cap || '~').localeCompare(y.cap || '~', 'es', { numeric: true })).map(f => [f.cap, f.filaExcel, f.wbs, f.cod, f.nombre, f.subc, f.estadoMaster, { n: f.pctEx, z: '0.00%' }, { n: f.ventaEx, z: '#,##0.00' }, d(f.startP6), d(f.finishP6), d(f.ultima), f.semanasSin ?? null, d(f.finReal, FECHA_HORA), f.ok ? 'Sí' : 'No', f.motivo]),
  ), 'Sin avance');
  // SheetJS no inmoviliza paneles: se añade el panel congelado (fila 1) al XML de cada hoja
  const zip = XLSX.CFB.read(new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })), { type: 'array' });
  const panel = '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>';
  zip.FullPaths.forEach((p, k) => {
    if (!/worksheets\/sheet\d+\.xml$/.test(p)) return;
    const xml = new TextDecoder().decode(zip.FileIndex[k].content as Uint8Array);
    const nuevo = /<sheetViews>[\s\S]*?<\/sheetViews>/.test(xml) ? xml.replace(/<sheetViews>[\s\S]*?<\/sheetViews>/, panel) : xml.replace(/(<dimension[^>]*\/>)/, `$1${panel}`);
    zip.FileIndex[k].content = new TextEncoder().encode(nuevo);
  });
  return XLSX.CFB.write(zip, { fileType: 'zip', type: 'array' }) as Uint8Array;
}

export const DialogoCorte: React.FC<{
  m: ModeloP6; master: Actividad[]; clasif: Map<string, Clasificacion>; editable: boolean; version: number;
  /** Proyecto y fecha del corte para el nombre del archivo (p1126). */
  proyecto: string;
  onAplicar: (filas: FilaCorte[], fechaDatos: string) => void; onIr: (i: number) => void; onCerrar: () => void;
  /** Partidas de M₃ (Avance = Venta Ex por semana) y de dónde salen, para la pestaña «Actual Cost». */
  itemsM3: MasterCdoItem[]; fuenteM3: string; cargandoM3: boolean;
  onAplicarCostos: (filas: FilaCosto[]) => void;
  /** Borra las actividades de T₃ con Actual Cost que no están en M₃ (lista «In T₃, not in M₃»). */
  onBorrarActividades: (filas: FilaSinM3[]) => void;
}> = ({ m, master, clasif, editable, version, proyecto, onAplicar, onIr, onCerrar, itemsM3, fuenteM3, cargandoM3, onAplicarCostos, onBorrarActividades }) => {
  // El corte usa la Current Data Date del cronograma (la de Schedule / F9), sin una «New Data Date» propia (decisión del 8-dic-2026):
  // para cortar a otra fecha, primero se cambia con Schedule (F9) → «Last cut (Master)»
  const dd = new Date(m.fechaDatos * 60000).toISOString().slice(0, 16).replace('T', ' ');
  const fechaDatos: string | null = dd;
  // «No progress»: semanas sin avance para proponer el cierre y % Ex mínimo para marcarlas por defecto
  const [semanasSin, setSemanasSin] = React.useState(4);
  const [pctMin, setPctMin] = React.useState(95);
  const corte = React.useMemo(() => calcularCorte(m, master, clasif, fechaDatos, Math.max(1, semanasSin || 1)), [m, master, clasif, fechaDatos, version, semanasSin]);
  const [tab, setTab] = React.useState<'iniciar' | 'cerrar' | 'estancadas' | 'costo'>('iniciar');
  const [marcaEst, setMarcaEst] = React.useState<Map<string, boolean>>(new Map());
  // El % mínimo filtra la lista (decisión del 2-dic-2026): solo se ven —y se aplican— las de % Ex ≥ mínimo; marcadas por defecto
  const estVisibles = React.useMemo(() => corte.estancadas.filter(f => (f.pctEx ?? 0) * 100 >= pctMin - 1e-9), [corte.estancadas, pctMin]);
  const marcadaEst = (f: FilaCorte) => f.ok && (marcaEst.get(f.cod) ?? true);
  const costos = React.useMemo(() => calcularCostos(m, itemsM3), [m, itemsM3, version]);
  const [quitadosCosto, setQuitadosCosto] = React.useState<Set<string>>(new Set());
  const costosOk = costos.cambios.filter(f => f.ok);
  const costosElegidos = costosOk.filter(f => !quitadosCosto.has(f.cod));
  // «In T₃, not in M₃»: actividades con Actual Cost que M₃ no tiene; sin marcar por defecto (decisión del 4-dic-2026)
  const [subCosto, setSubCosto] = React.useState<'dif' | 'sinM3'>('dif');
  const [borrarSel, setBorrarSel] = React.useState<Set<string>>(new Set());
  const sinM3Elegidas = costos.sinM3.filter(f => borrarSel.has(f.cod));
  const totalSinM3 = costos.sinM3.reduce((a, f) => a + f.actualT3, 0);
  const dinero = (v: number | null) => (v == null ? '—' : v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const [quitadas, setQuitadas] = React.useState<Set<string>>(new Set());
  const clave = (f: FilaCorte) => `${f.accion}:${f.cod}`;
  const estElegidas = estVisibles.filter(marcadaEst);
  const iniElegidas = corte.iniciar.filter(f => f.ok && !quitadas.has(clave(f)));
  const cerElegidas = corte.cerrar.filter(f => f.ok && !quitadas.has(clave(f)));
  // Un solo botón aplica lo marcado en Start, Finish y No progress a la vez: la etiqueta dice cuántas de cada pestaña (decisión del 8-dic-2026)
  const elegidas = [...iniElegidas, ...cerElegidas, ...estElegidas];
  const desglose = [['Start', iniElegidas.length], ['Finish', cerElegidas.length], ['No progress', estElegidas.length]]
    .filter(([, n]) => n).map(([t, n]) => `${t} ${n}`).join(' · ');
  // «No progress»: primero las que se marcan por defecto (% Ex ≥ mínimo), luego por semanas sin avance
  const estOrden = React.useMemo(() => [...estVisibles].sort((x, y) =>
    Number(y.ok) - Number(x.ok) || (y.semanasSin ?? 0) - (x.semanasSin ?? 0) || (y.pctEx ?? 0) - (x.pctEx ?? 0)), [estVisibles]);
  const lista = tab === 'iniciar' ? corte.iniciar : tab === 'cerrar' ? corte.cerrar : tab === 'estancadas' ? estOrden : [];
  // «No progress» agrupada por 06.CAP (estructura), bandas plegables como Arrivals (decisión del 2-dic-2026)
  const SIN_CAP = '(no CAP)';
  const gruposEst = React.useMemo(() => {
    const g = new Map<string, FilaCorte[]>();
    for (const f of estOrden) { const k = f.cap.trim() || SIN_CAP; const l = g.get(k); if (l) l.push(f); else g.set(k, [f]); }
    return [...g].sort(([a], [b]) => (a === SIN_CAP ? 1 : b === SIN_CAP ? -1 : a.localeCompare(b, 'es', { numeric: true })));
  }, [estOrden]);
  const [plegadosCap, setPlegadosCap] = React.useState<Set<string>>(new Set());
  const marcada = (f: FilaCorte) => (f.accion === 'estancada' ? marcadaEst(f) : f.ok && !quitadas.has(clave(f)));
  const alternar = (f: FilaCorte, v?: boolean) => {
    if (f.accion === 'estancada') setMarcaEst(mp => new Map(mp).set(f.cod, v ?? !marcadaEst(f)));
    else setQuitadas(q => { const n = new Set(q); if (v ?? n.has(clave(f))) n.delete(clave(f)); else n.add(clave(f)); return n; });
  };
  const nOk = (l: FilaCorte[]) => l.filter(f => f.ok && !quitadas.has(clave(f))).length;
  // M₃ con ejecución después de la fecha de datos: hay que mover la fecha con Schedule (F9) antes del corte
  const semanaFinM3 = corte.ultimaSemana ? (() => { const d = new Date(`${corte.ultimaSemana}T16:00:00Z`); d.setUTCDate(d.getUTCDate() + 6); return d.toISOString().slice(0, 16).replace('T', ' '); })() : null;
  const m3Despues = !!semanaFinM3 && semanaFinM3 > dd;
  const semana0 = React.useMemo(() => {
    let s: string | null = null;
    for (const a of master) for (const k of Object.keys((a as unknown as { certificacionesPorFecha?: Record<string, number> }).certificacionesPorFecha || {})) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && (!s || k < s)) s = k;
    return s;
  }, [master]);
  const exportar = async () => {
    await cargarXlsx();
    const mmyy = fechaDatos ? `${fechaDatos.slice(5, 7)}${fechaDatos.slice(2, 4)}` : '';
    const nombre = `${/^p\d{4}$/i.test(proyecto) ? proyecto : `p${mmyy}`}_NotStarted_con_ejecucion.xlsx`;
    const datos = libroCorte(corte.iniciar, corte.cerrar, semana0, estVisibles);
    const url = URL.createObjectURL(new Blob([datos], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a'); a.href = url; a.download = nombre; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  const filaTabla = (f: FilaCorte) => (
                <tr key={clave(f)} className={f.ok ? '' : 'text-[#9AA6AD] bg-[#FAFBFB]'}>
                  <td className={td}><input type="checkbox" disabled={!f.ok} checked={marcada(f)} onChange={() => alternar(f)} /></td>
                  <td className={`${td} font-mono`}>{f.i !== undefined ? <button onClick={() => onIr(f.i!)} className="text-[#312E81] hover:underline cursor-pointer" title="Go to the activity">{f.cod}</button> : f.cod}</td>
                  <td className={`${td} max-w-[300px] truncate`} title={f.nombre}>{f.nombre}</td>
                  {tab === 'cerrar' && <td className={td}>{f.paquete}</td>}
                  <td className={td}>{f.subc || '—'}</td>
                  <td className={td}>{f.estadoMaster || '—'}</td>
                  <td className={td}>{ESTADO[f.estadoXer] ?? '—'}</td>
                  <td className={`${td} text-right`}>{f.ventaEx.toLocaleString('en-US', { maximumFractionDigits: 0 })}</td>
                  <td className={`${td} text-right ${f.pctEx != null && f.pctEx > 1.005 ? 'text-[#C9701E] font-semibold' : ''}`} title={f.pctEx != null && f.pctEx > 1.005 ? 'Over 100 %: check the quantity in the Master' : undefined}>{f.pctEx == null ? '—' : `${(f.pctEx * 100).toFixed(2)} %`}</td>
                  <td className={td}>{fP6(f.primera)}</td><td className={td}>{fP6(f.ultima)}</td>
                  {tab === 'estancadas' && <td className={`${td} text-right font-semibold`}>{f.semanasSin}</td>}
                  <td className={`${td} font-semibold`}>{fP6(tab === 'iniciar' ? f.inicioReal : f.finReal)}</td>
                  {tab === 'iniciar' && <td className={`${td} text-right`}>{f.originalH != null && f.restanteH != null ? `${+(f.originalH / f.horasDia).toFixed(1)} → ${+(f.restanteH / f.horasDia).toFixed(1)}` : ''}</td>}
                  {tab === 'iniciar' && <td className={td}>{f.finReal ? fP6(f.finReal) : ''}</td>}
                  {(tab === 'cerrar' || tab === 'estancadas') && <td className={`${td} text-right`}>{f.avance == null ? '' : `${f.avance.toFixed(2)} %`}</td>}
                  <td className={`${td} ${f.ok ? '' : 'text-[#C9701E]'}`}>{f.motivo}</td>
                </tr>
  );
  const th = 'px-2 py-1 text-left font-semibold text-[#5A6A74] bg-[#F5F8F9] sticky top-0 border-b border-[#D5DEE2] whitespace-nowrap';
  const td = 'px-2 py-1 border-b border-[#EEF2F3] whitespace-nowrap';
  return (
    <div className="fixed inset-0 z-[70] bg-black/30 flex items-center justify-center p-4" onClick={onCerrar}>
      <div className="bg-white rounded-xl shadow-2xl w-full max-w-[1250px] max-h-[90vh] flex flex-col text-xs text-[#14212A]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-[#D5DEE2]">
          <Scissors className="w-4 h-4 text-[#312E81]" />
          <b className="text-sm">Progress Cut</b>
          <span className="text-[#5A6A74]">Master weekly execution (Sunday–Saturday weeks) against the T₃ XER status</span>
          <button onClick={onCerrar} className="ml-auto p-1 hover:bg-[#F5F8F9] rounded cursor-pointer" title="Close"><X className="w-4 h-4" /></button>
        </div>
        <div className="px-4 py-2 flex items-center gap-3 flex-wrap border-b border-[#EEF2F3]">
          <span id="p6-corte-fecha-datos" className="flex items-center gap-1.5" title="The cut uses the schedule's Current Data Date. To cut to another date, change it first with «Schedule (F9)» (e.g. «Last cut (Master)»).">
            <span className="font-semibold">Data Date</span>
            <span className="border border-[#D5DEE2] rounded px-1.5 py-1 bg-[#F5F8F9] font-semibold">{fP6(dd)}</span>
          </span>
          <span className="text-[#5A6A74]">Current Data Date of the schedule (change it with «Schedule (F9)») · last week with execution in M₃ {fP6(corte.ultimaSemana)}</span>
          {m3Despues && <span id="p6-corte-aviso-fecha" className="text-[#C9701E] font-semibold">M₃ has execution after the Data Date (up to {fP6(semanaFinM3)}): update it with «Schedule (F9)» → «Last cut (Master)» first; dates after it are not applied.</span>}
          <span className="text-[#5A6A74]">· already started in T₃: {corte.yaIniciadas} · already completed: {corte.yaCerradas}</span>
        </div>
        <div className="px-4 pt-2 flex items-center gap-1">
          {([['iniciar', `Start (NotStarted) · ${nOk(corte.iniciar)}/${corte.iniciar.length}`], ['cerrar', `Finish (DEF_100) · ${nOk(corte.cerrar)}/${corte.cerrar.length}`], ['estancadas', `No progress · ${estElegidas.length}/${estVisibles.length}`], ['costo', `Actual Cost · ${costosElegidos.length}/${costos.cambios.length}`]] as const).map(([k, etq]) => (
            <button key={k} onClick={() => setTab(k)} className={`px-3 py-1.5 rounded-t-lg border border-b-0 font-semibold cursor-pointer ${tab === k ? 'bg-white border-[#D5DEE2] text-[#312E81]' : 'bg-[#F5F8F9] border-transparent text-[#5A6A74]'}`}>{etq}</button>
          ))}
          <span className="ml-3 text-[#5A6A74]">
            {tab === 'costo'
              ? `Actual Cost of the sales resource (V) ← Avance (Venta Ex) of M₃ by Activity ID; «p6» activities = SUMIF by column A (sum of their items). Source: ${cargandoM3 ? 'loading M₃…' : fuenteM3 || '—'} · M₃ total ${dinero(costos.totalM3)} · T₃ total ${dinero(costos.totalT3)} · equal ${costos.iguales} · not in M₃ ${costos.noEnM3} (untouched; ${costos.sinM3.length} of them with Actual Cost). Does not move the Data Date.`
              : tab === 'iniciar'
              ? 'Venta Ex > 0 and Not Started in T₃ → Actual Start = 1st week with execution + 1 day 08:00 (Physical % untouched); Remaining Duration = Original − working time from the Actual Start to the new Data Date (at least 1 day). If the 1st execution is not this year, also Actual Finish = last week + 4 days 16:00 with % = % Ex.'
              : tab === 'estancadas'
              ? 'In Progress in T₃ whose last week with execution in the Master ended at least N weeks before the new Data Date → Actual Finish = last week with execution + 4 days 16:00 and Physical % = % Ex (as DEF_100). Only those with % Ex ≥ the minimum are listed (and applied), all checked by default.'
              : '.D / .E with % Ex ≥ 99.5 % and .F with % Ex ≥ 95 %, In Progress in T₃ → Actual Finish = last week with execution + 4 days 16:00 and Physical % = % Ex.'}
          </span>
        </div>
        {tab === 'estancadas' && (
          <div className="mx-4 px-3 py-1.5 flex items-center gap-3 flex-wrap bg-[#FFF8E1] border border-b-0 border-[#D5DEE2] text-[11px]">
            <label className="flex items-center gap-1.5">No progress for at least
              <input id="p6-corte-semanas-sin" type="number" min={1} max={104} value={semanasSin} onChange={e => setSemanasSin(Number(e.target.value) || 1)} className="w-14 border border-[#D5DEE2] rounded px-1 py-0.5 text-right" /> weeks</label>
            <label className="flex items-center gap-1.5">· show only % Ex ≥
              <input id="p6-corte-pct-min" type="number" min={0} max={100} step={1} value={pctMin} onChange={e => setPctMin(Number(e.target.value) || 0)} className="w-14 border border-[#D5DEE2] rounded px-1 py-0.5 text-right" /> %</label>
            <span className="text-[#5A6A74]">Showing {estVisibles.length} of {corte.estancadas.length} (lower the % to see paused or partial work). Grouped by CAP.</span>
            <span className="ml-auto flex gap-1">
              <button id="p6-corte-cap-abrir" onClick={() => setPlegadosCap(new Set())} className="px-2 py-0.5 border border-[#D5DEE2] rounded bg-white hover:bg-[#F5F8F9] cursor-pointer">Expand all</button>
              <button id="p6-corte-cap-plegar" onClick={() => setPlegadosCap(new Set(gruposEst.map(([k]) => k)))} className="px-2 py-0.5 border border-[#D5DEE2] rounded bg-white hover:bg-[#F5F8F9] cursor-pointer">Collapse all</button>
            </span>
          </div>
        )}
        {tab === 'costo' && (
          <div className="mx-4 px-3 py-1.5 flex items-center gap-2 flex-wrap bg-[#F5F8F9] border border-b-0 border-[#D5DEE2] text-[11px]">
            <button id="p6-corte-costo-dif" onClick={() => setSubCosto('dif')}
              className={`px-2 py-0.5 rounded border cursor-pointer ${subCosto === 'dif' ? 'bg-[#312E81] text-white border-[#312E81] font-semibold' : 'bg-white border-[#D5DEE2]'}`}>
              Differences with M₃ · {costos.cambios.length}</button>
            <button id="p6-corte-sin-m3" onClick={() => setSubCosto('sinM3')}
              className={`px-2 py-0.5 rounded border cursor-pointer ${subCosto === 'sinM3' ? 'bg-[#312E81] text-white border-[#312E81] font-semibold' : costos.sinM3.length ? 'bg-[#FFF8E1] border-[#E8C76A]' : 'bg-white border-[#D5DEE2]'}`}
              title="Activities of T₃ with Actual Cost (sales resource V) whose Activity ID is not in M₃ (neither as an item nor as a «p6»)">
              In T₃, not in M₃, with Actual Cost · {costos.sinM3.length} · {dinero(totalSinM3)}</button>
            {subCosto === 'sinM3' && <span className="text-[#5A6A74]">Their Actual Cost adds to T₃ but has no source in M₃ (e.g. created by mistake). Tick the ones to delete: the activity, its relationships, assignments, codes and user defined fields are removed as unsaved changes → review and Save.</span>}
          </div>
        )}
        {tab === 'costo' && subCosto === 'sinM3' ? (
        <div className="mx-4 border border-[#D5DEE2] rounded-b-lg overflow-auto flex-1 min-h-[200px]">
          <table className="w-full border-collapse">
            <thead><tr>
              <th className={th}><input type="checkbox" id="p6-corte-sin-m3-todas" checked={costos.sinM3.length > 0 && costos.sinM3.every(f => borrarSel.has(f.cod))}
                onChange={e => setBorrarSel(e.target.checked ? new Set(costos.sinM3.map(f => f.cod)) : new Set())} /></th>
              <th className={th}>Activity ID</th><th className={th}>Activity Name</th><th className={th}>WBS</th><th className={th}>T₃</th>
              <th className={`${th} text-right`}>Actual Cost T₃</th><th className={`${th} text-right`}>Budgeted Cost</th><th className={`${th} text-right`}>Relationships</th>
            </tr></thead>
            <tbody>
              {costos.sinM3.map(f => (
                <tr key={f.cod} data-sin-m3={f.cod} className={borrarSel.has(f.cod) ? 'bg-[#FDECEA]' : ''}>
                  <td className={td}><input type="checkbox" checked={borrarSel.has(f.cod)}
                    onChange={() => setBorrarSel(q => { const n = new Set(q); if (n.has(f.cod)) n.delete(f.cod); else n.add(f.cod); return n; })} /></td>
                  <td className={`${td} font-mono max-w-[420px] truncate`} title={f.cod}><button onClick={() => onIr(f.i)} className="text-[#312E81] hover:underline cursor-pointer" title="Go to the activity">{f.cod}</button></td>
                  <td className={`${td} max-w-[260px] truncate`} title={f.nombre}>{f.nombre}</td>
                  <td className={`${td} font-mono`}>{f.wbs}</td>
                  <td className={td}>{ESTADO[f.estado] ?? f.estado}</td>
                  <td className={`${td} text-right font-semibold`}>{dinero(f.actualT3)}</td>
                  <td className={`${td} text-right`}>{dinero(f.presupuesto)}</td>
                  <td className={`${td} text-right ${f.relaciones ? 'text-[#C9701E] font-semibold' : ''}`} title={f.relaciones ? 'Deleting it also removes these relationships' : undefined}>{f.relaciones}</td>
                </tr>
              ))}
              {!costos.sinM3.length && <tr><td colSpan={8} className="px-3 py-6 text-center text-[#5A6A74]">{cargandoM3 ? 'Loading M₃…' : 'Every activity of T₃ with Actual Cost is in M₃.'}</td></tr>}
            </tbody>
          </table>
        </div>
        ) : tab === 'costo' ? (
        <div className="mx-4 border border-[#D5DEE2] rounded-b-lg rounded-tr-lg overflow-auto flex-1 min-h-[200px]">
          <table className="w-full border-collapse">
            <thead><tr>
              <th className={th}><input type="checkbox" checked={costosOk.length > 0 && costosOk.every(f => !quitadosCosto.has(f.cod))}
                onChange={e => setQuitadosCosto(q => { const n = new Set(q); costosOk.forEach(f => (e.target.checked ? n.delete(f.cod) : n.add(f.cod))); return n; })} /></th>
              <th className={th}>Activity ID</th><th className={th}>Activity Name</th><th className={th}>T₃</th>
              <th className={`${th} text-right`}>Actual Cost T₃</th><th className={`${th} text-right`}>Avance M₃ (Venta Ex)</th><th className={`${th} text-right`}>Δ</th>
              <th className={th} title="«p6» activities: SUMIF by column A over their items">p6 items</th><th className={th}>Note</th>
            </tr></thead>
            <tbody>
              {costos.cambios.map(f => (
                <tr key={f.cod} className={f.ok ? '' : 'text-[#9AA6AD] bg-[#FAFBFB]'}>
                  <td className={td}><input type="checkbox" disabled={!f.ok} checked={f.ok && !quitadosCosto.has(f.cod)}
                    onChange={() => setQuitadosCosto(q => { const n = new Set(q); if (n.has(f.cod)) n.delete(f.cod); else n.add(f.cod); return n; })} /></td>
                  <td className={`${td} font-mono`}><button onClick={() => onIr(f.i)} className="text-[#312E81] hover:underline cursor-pointer" title="Go to the activity">{f.cod}</button></td>
                  <td className={`${td} max-w-[300px] truncate`} title={f.nombre}>{f.nombre}</td>
                  <td className={td}>{ESTADO[f.estado] ?? f.estado}</td>
                  <td className={`${td} text-right`}>{dinero(f.actualT3)}</td>
                  <td className={`${td} text-right font-semibold`}>{dinero(f.avanceM3)}</td>
                  <td className={`${td} text-right font-semibold ${f.delta < 0 ? 'text-red-700' : 'text-[#2B7F52]'}`}>{f.delta > 0 ? '+' : ''}{dinero(f.delta)}</td>
                  <td className={td}>{f.rubros ? `${f.rubros} items` : ''}</td>
                  <td className={`${td} text-[#C9701E] whitespace-normal min-w-[200px]`}>{f.nota}</td>
                </tr>
              ))}
              {!costos.cambios.length && <tr><td colSpan={9} className="px-3 py-6 text-center text-[#5A6A74]">{cargandoM3 ? 'Loading M₃…' : 'Every Actual Cost already matches M₃.'}</td></tr>}
            </tbody>
          </table>
        </div>
        ) : (
        <div className="mx-4 border border-[#D5DEE2] rounded-b-lg rounded-tr-lg overflow-auto flex-1 min-h-[200px]">
          <table className="w-full border-collapse">
            <thead><tr>
              <th className={th}><input type="checkbox" checked={lista.some(f => f.ok) && lista.filter(f => f.ok).every(marcada)}
                onChange={e => {
                  if (tab === 'estancadas') setMarcaEst(new Map(lista.filter(f => f.ok).map(f => [f.cod, e.target.checked])));
                  else setQuitadas(q => { const n = new Set(q); lista.filter(f => f.ok).forEach(f => (e.target.checked ? n.delete(clave(f)) : n.add(clave(f)))); return n; });
                }} /></th>
              <th className={th}>Activity ID</th><th className={th}>Activity Name</th>
              {tab === 'cerrar' && <th className={th}>Package</th>}
              <th className={th}>SubC</th><th className={th}>Master p6</th><th className={th}>T₃</th>
              <th className={`${th} text-right`}>Venta Ex</th><th className={`${th} text-right`}>% Ex</th>
              <th className={th}>1st week</th><th className={th}>Last week</th>
              {tab === 'estancadas' && <th className={`${th} text-right`} title="Full weeks from the end of the last week with execution to the new Data Date">Weeks w/o progress</th>}
              <th className={th}>{tab === 'iniciar' ? 'Actual Start' : 'Actual Finish'}</th>
              {tab === 'iniciar' && <th className={`${th} text-right`} title="Original Duration → Remaining Duration: original − working time between the Actual Start and the new Data Date (activity calendar), at least 1 day">Orig → Rem (d)</th>}
              {tab === 'iniciar' && <th className={th}>Actual Finish</th>}
              {(tab === 'cerrar' || tab === 'estancadas') && <th className={`${th} text-right`}>Physical %</th>}
              <th className={th}>Note</th>
            </tr></thead>
            <tbody>
              {tab === 'estancadas'
                ? gruposEst.map(([cap, fs]) => {
                  const abierto = !plegadosCap.has(cap);
                  const ok = fs.filter(f => f.ok), sel = ok.filter(marcada);
                  return (
                    <React.Fragment key={cap}>
                      <tr className="bg-[#E8EAF6] cursor-pointer select-none" data-cap={cap}
                        onClick={() => setPlegadosCap(p => { const n = new Set(p); if (n.has(cap)) n.delete(cap); else n.add(cap); return n; })}>
                        <td className={td} onClick={e => e.stopPropagation()}>
                          <input type="checkbox" disabled={!ok.length} checked={ok.length > 0 && sel.length === ok.length} title="Select the whole CAP"
                            onChange={e => setMarcaEst(mp => { const n = new Map(mp); ok.forEach(f => n.set(f.cod, e.target.checked)); return n; })} />
                        </td>
                        <td colSpan={14} className="px-2 py-1 border-b border-[#D5DEE2] font-bold text-[#312E81]">
                          {abierto ? <ChevronDown className="inline w-3.5 h-3.5 mr-1" /> : <ChevronRight className="inline w-3.5 h-3.5 mr-1" />}
                          CAP: {cap} <span className="font-normal text-[#5A6A74]">· {fs.length} activit{fs.length === 1 ? 'y' : 'ies'} · {sel.length} selected · Venta Ex {fs.reduce((a, f) => a + f.ventaEx, 0).toLocaleString('en-US', { maximumFractionDigits: 0 })} · up to {Math.max(...fs.map(f => f.semanasSin ?? 0))} weeks w/o progress</span>
                        </td>
                      </tr>
                      {abierto && fs.map(filaTabla)}
                    </React.Fragment>
                  );
                })
                : lista.map(filaTabla)}
              {!lista.length && <tr><td colSpan={15} className="px-3 py-6 text-center text-[#5A6A74]">{tab === 'estancadas' ? `No In Progress activity without progress for ${semanasSin} weeks or more with % Ex ≥ ${pctMin} %.` : `Nothing to ${tab === 'iniciar' ? 'start' : 'finish'}.`}</td></tr>}
            </tbody>
          </table>
        </div>
        )}
        <div className="px-4 py-2.5 flex items-center gap-2 border-t border-[#D5DEE2] mt-2">
          <span className="text-[#5A6A74]">Then: Save → Export XER → Primavera → «p6» tab of the Master → reload the Master.</span>
          <button onClick={exportar} className="ml-auto px-3 py-1.5 border border-[#D5DEE2] rounded-lg hover:bg-[#F5F8F9] cursor-pointer flex items-center gap-1"
            title="Excel with the NotStarted and DEF_100 sheets of the specification"><Download className="w-3.5 h-3.5" /> Export Excel</button>
          {editable && tab === 'costo' && subCosto === 'sinM3' && (
            <button id="p6-corte-borrar-sin-m3" disabled={!sinM3Elegidas.length} onClick={() => { onBorrarActividades(sinM3Elegidas); setBorrarSel(new Set()); }}
              className="px-3 py-1.5 rounded-lg bg-[#B42318] text-white font-bold cursor-pointer disabled:opacity-50"
              title="Delete the selected activities as unsaved changes. Review and press Save.">
              Delete {sinM3Elegidas.length} activit{sinM3Elegidas.length === 1 ? 'y' : 'ies'}{sinM3Elegidas.length ? ` · ${dinero(sinM3Elegidas.reduce((a, f) => a + f.actualT3, 0))}` : ''}
            </button>
          )}
          {editable && tab === 'costo' && subCosto === 'dif' && (
            <button id="p6-corte-costos" disabled={!costosElegidos.length} onClick={() => onAplicarCostos(costosElegidos)}
              className="px-3 py-1.5 rounded-lg bg-[#312E81] text-white font-bold cursor-pointer disabled:opacity-50"
              title="Set the Actual Cost of the selected activities as unsaved changes (the Data Date does not move). Review and press Save.">
              Update {costosElegidos.length} Actual Costs
            </button>
          )}
          {editable && tab !== 'costo' && (
            <button id="p6-corte-aplicar" disabled={!elegidas.length || !fechaDatos} onClick={() => fechaDatos && onAplicar(elegidas, fechaDatos)}
              className="px-3 py-1.5 rounded-lg bg-[#312E81] text-white font-bold cursor-pointer disabled:opacity-50"
              title={`Applies the checked activities of the Start, Finish and No progress tabs together (${desglose || 'none'}). Sets the actual dates as unsaved changes (the Data Date does not change), then reschedules (F9). Review and press Save.`}>
              Apply {elegidas.length} changes{desglose ? ` (${desglose})` : ''} + F9
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
