/**
 * Ventana «4-Week Look-ahead» (decisión del 11-dic-2026; botón «4-Week» junto a «Remaining work»): la obra que se
 * va a ejecutar desde la fecha de datos hasta DD + 4 semanas con la programación actual — las actividades no
 * terminadas cuyo trabajo restante (inicio restante → fin temprano) cae en la ventana, con la cantidad (Remaining
 * Units de sus asignaciones) y la venta (Remaining Cost) planificadas en cada semana, repartidas en el tiempo
 * laborable de su calendario como Activity Usage. Semanas del cdo (domingo a sábado): la 1ª va de la fecha de datos
 * al sábado siguiente (si la fecha de datos es sábado, de su domingo siguiente). Agrupada por un campo (SubC por
 * defecto), con el Excel de lo que se ve. Solo consulta.
 */
import React from 'react';
import { X, ChevronRight, ChevronDown, FileSpreadsheet, CalendarRange } from 'lucide-react';
import { celda } from '../../utils/p6/xer';
import { aMinutos } from '../../utils/p6/calendario';
import type { ModeloP6 } from '../../utils/p6/modelo';
import { CAMPOS_AGRUPACION, valorCampo, etiquetaCampo, type CampoAgrupacion, type Clasificacion } from '../../utils/p6/vistaEjecucion';
import { calcularUso } from '../../utils/p6/uso';
import type { Actividad } from '../../types';

const MES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fCorta = (t: number | null | undefined) => {
  if (t == null || !isFinite(t)) return '';
  const d = new Date(t * 60000);
  return `${String(d.getUTCDate()).padStart(2, '0')}-${MES[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`;
};
const fDia = (t: number) => { const d = new Date(t * 60000); return `${String(d.getUTCDate()).padStart(2, '0')}-${MES[d.getUTCMonth()]}`; };
const ESTADO: Record<string, string> = { TK_NotStart: 'Not Started', TK_Active: 'In Progress', TK_Complete: 'Completed' };
const num = (v: number, d = 2) => (Math.abs(v) > 0.005 ? v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }) : '');
const CLAVE_LS = 'p6.cuatroSemanas';
type Agrupar = CampoAgrupacion | 'ninguno';
interface Cfg { semanas: number; agrupar: Agrupar; hitos: boolean; sinD: boolean; filtrosTabla: boolean; soloConValor: boolean; texto: string }
const POR_DEF: Cfg = { semanas: 4, agrupar: 'subcontratista', hitos: true, sinD: true, filtrosTabla: true, soloConValor: true, texto: '' };
const leerCfg = (): Cfg => { try { const v = localStorage.getItem(CLAVE_LS); return v ? { ...POR_DEF, ...JSON.parse(v), texto: '' } : POR_DEF; } catch { return POR_DEF; } };

/** Límites de las semanas: [fecha de datos, fin de la 1ª semana (sábado 24:00), … ]. */
export function semanasLookahead(dd: number, n: number): number[] {
  const d = new Date(dd * 60000);
  const dia = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 60000;
  // Domingo de la semana de la fecha de datos; si es sábado, la semana siguiente (el corte del cdo es el sábado)
  const domingo = d.getUTCDay() === 6 ? dia + 1440 : dia - d.getUTCDay() * 1440;
  const out = [dd];
  for (let k = 1; k <= n; k++) out.push(domingo + k * 7 * 1440);
  return out;
}

interface Fila4 {
  i: number; cod: string; nombre: string; subc: string; estado: string; hito: boolean;
  ini: number | null; iniA: boolean; fin: number | null; tf: number | null; hd: number; unidad: string;
  q: number[]; v: number[]; qTot: number; vTot: number; remQ: number; remV: number;
}
interface Grupo4 { clave: string; filas: Fila4[]; q: number[]; v: number[]; qTot: number; vTot: number; unidades: Set<string> }

export const DialogoCuatroSemanas: React.FC<{
  m: ModeloP6; clasif: Map<string, Clasificacion>; master: Map<string, Actividad>; version: number;
  /** Filtros de la tabla de T₃ (fase, ubicación, tipo, Filters, búsqueda…); null si no hay ninguno. */
  filtroTabla: ((i: number) => boolean) | null;
  onIr: (i: number) => void; onCerrar: () => void;
}> = ({ m, clasif, master, version, filtroTabla, onIr, onCerrar }) => {
  const t = m.task;
  const [cfg, setCfg] = React.useState<Cfg>(leerCfg);
  React.useEffect(() => { try { localStorage.setItem(CLAVE_LS, JSON.stringify({ ...cfg, texto: '' })); } catch { /* sin almacenamiento */ } }, [cfg]);
  const [borrador, setBorrador] = React.useState('');
  const campo = React.useCallback((cod: string, k: CampoAgrupacion) => valorCampo(master.get(cod), k, clasif.get(cod)), [master, clasif]);

  const lim = React.useMemo(() => semanasLookahead(m.fechaDatos, cfg.semanas), [m.fechaDatos, cfg.semanas]);
  const nS = lim.length - 1;
  const finVentana = lim[nS];

  // Partida D (WBS de primer nivel «D»: pendientes de confirmar, fechas provisionales)
  const esPartidaD = React.useMemo(() => {
    const w = m.xer.tablas.get('PROJWBS');
    const nodos = new Map<string, { padre: string; cod: string }>();
    for (const fw of w?.filas || []) nodos.set(celda(w!, fw, 'wbs_id'), { padre: celda(w!, fw, 'parent_wbs_id'), cod: celda(w!, fw, 'wbs_short_name') });
    const cache = new Map<string, boolean>();
    return (i: number) => {
      const id = celda(t, t.filas[i], 'wbs_id');
      if (cache.has(id)) return cache.get(id)!;
      const r: string[] = [];
      for (let x = nodos.get(id); x; x = nodos.get(x.padre)) r.unshift(x.cod);
      cache.set(id, r[1] === 'D');
      return r[1] === 'D';
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, version]);

  // Cantidad y venta restantes repartidas por semana (mismo reparto que Activity Usage › Remaining)
  const usoU = React.useMemo(() => calcularUso(m, lim, 'units'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, lim, version]);
  const usoC = React.useMemo(() => calcularUso(m, lim, 'cost'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, lim, version]);

  const filas = React.useMemo<Fila4[]>(() => {
    const out: Fila4[] = [];
    const txt = cfg.texto.trim().toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
    const aplicarTabla = cfg.filtrosTabla && filtroTabla;
    t.filas.forEach((fl, i) => {
      const g = (c: string) => celda(t, fl, c);
      const estado = g('status_code'), tipo = g('task_type');
      if (estado === 'TK_Complete' || tipo === 'TT_LOE' || tipo === 'TT_WBS') return;
      const hito = tipo === 'TT_Mile' || tipo === 'TT_FinMile';
      if (hito && !cfg.hitos) return;
      if (cfg.sinD && esPartidaD(i)) return;
      if (aplicarTabla && !filtroTabla!(i)) return;
      const cod = g('task_code'), nombre = g('task_name');
      if (txt.length && !txt.some(x => cod.toLowerCase().includes(x) || nombre.toLowerCase().includes(x))) return;
      // Trabajo restante: del inicio restante (en curso: no antes de la fecha de datos) al fin temprano
      const es = aMinutos(g('early_start_date')), ef = aMinutos(g('early_end_date')), as = aMinutos(g('act_start_date'));
      const rs = estado === 'TK_Active' ? Math.max(es ?? m.fechaDatos, m.fechaDatos) : es;
      if (rs == null || ef == null) return;
      if (hito ? !((tipo === 'TT_FinMile' ? ef : rs) >= m.fechaDatos && (tipo === 'TT_FinMile' ? ef : rs) < finVentana) : !(rs < finVentana && ef > m.fechaDatos)) return;
      const q = new Array(nS).fill(0), v = new Array(nS).fill(0);
      const tu = usoU.get(i)?.r, tc = usoC.get(i)?.r;
      if (tu) tu.vals.forEach((x, k) => { const p = tu.desde + k; if (p < nS) q[p] += x; });
      if (tc) tc.vals.forEach((x, k) => { const p = tc.desde + k; if (p < nS) v[p] += x; });
      const tf = g('total_float_hr_cnt');
      const cal = m.calendarios.get(g('clndr_id'));
      const a = master.get(cod);
      const qTot = q.reduce((s, x) => s + x, 0), vTot = v.reduce((s, x) => s + x, 0);
      if (cfg.soloConValor && Math.abs(qTot) < 0.005 && Math.abs(vTot) < 0.005) return;
      out.push({
        i, cod, nombre, subc: campo(cod, 'subcontratista'), estado, hito,
        ini: estado !== 'TK_NotStart' && as != null ? as : es, iniA: estado !== 'TK_NotStart' && as != null, fin: ef,
        tf: tf === '' ? null : Number(tf), hd: cal?.horasDia || 8,
        unidad: String(a?.unidad ?? '').trim(),
        q, v, qTot, vTot,
        remQ: 0, remV: 0,
      });
    });
    // Totales restantes de la actividad (toda su duración, no solo la ventana)
    const tr = m.xer.tablas.get('TASKRSRC');
    if (tr) {
      const porId = new Map(out.map(x => [celda(t, t.filas[x.i], 'task_id'), x]));
      for (const fr of tr.filas) {
        const x = porId.get(celda(tr, fr, 'task_id'));
        if (!x) continue;
        x.remV += Number(celda(tr, fr, 'remain_cost')) || 0;
        x.remQ += Number(celda(tr, fr, 'remain_qty')) || 0;
      }
    }
    return out.sort((a, b) => (a.ini ?? 0) - (b.ini ?? 0) || a.cod.localeCompare(b.cod, 'es', { numeric: true }));
  }, [t, m, cfg, filtroTabla, esPartidaD, usoU, usoC, nS, finVentana, campo, master, clasif]);

  const grupos = React.useMemo<Grupo4[]>(() => {
    const mapa = new Map<string, Grupo4>();
    for (const x of filas) {
      const k = cfg.agrupar === 'ninguno' ? 'All activities' : (campo(x.cod, cfg.agrupar) || (x.hito ? 'Milestones' : `(no ${etiquetaCampo(cfg.agrupar)})`));
      const gr = mapa.get(k) ?? mapa.set(k, { clave: k, filas: [], q: new Array(nS).fill(0), v: new Array(nS).fill(0), qTot: 0, vTot: 0, unidades: new Set() }).get(k)!;
      gr.filas.push(x);
      for (let p = 0; p < nS; p++) { gr.q[p] += x.q[p]; gr.v[p] += x.v[p]; }
      gr.qTot += x.qTot; gr.vTot += x.vTot;
      if (x.qTot > 0.005 && x.unidad) gr.unidades.add(x.unidad.toLowerCase());
    }
    return [...mapa.values()].sort((a, b) => b.vTot - a.vTot || b.filas.length - a.filas.length || a.clave.localeCompare(b.clave, 'es', { numeric: true }));
  }, [filas, cfg.agrupar, campo, nS]);

  const total = React.useMemo(() => {
    const v = new Array(nS).fill(0);
    let vTot = 0;
    for (const gr of grupos) { for (let p = 0; p < nS; p++) v[p] += gr.v[p]; vTot += gr.vTot; }
    return { v, vTot };
  }, [grupos, nS]);

  const [abiertos, setAbiertos] = React.useState<Set<string>>(() => new Set());
  const todosAbiertos = grupos.length > 0 && grupos.every(gr => abiertos.has(gr.clave));
  // Un solo grupo: desplegado
  React.useEffect(() => { if (grupos.length === 1) setAbiertos(new Set([grupos[0].clave])); }, [grupos.length === 1 ? grupos[0].clave : '']); // eslint-disable-line react-hooks/exhaustive-deps
  const alternar = (k: string) => setAbiertos(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });

  // «Week n · dd-Mmm → dd-Mmm» (la 1ª desde el día de la fecha de datos hasta su sábado)
  const etqSemana = (k: number) => ({ w: `Week ${k + 1}`, rango: `${fDia(lim[k])} → ${fDia(lim[k + 1] - 1440)}` });
  const dias = (h: number | null, hd: number) => (h == null ? '' : String(Math.round(h / hd) || 0));
  const qGrupo = (gr: Grupo4) => (gr.unidades.size === 1 ? [...gr.unidades][0] : '');

  const exportar = async () => {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('4-Week Look-ahead', { views: [{ state: 'frozen', xSplit: 2, ySplit: 3 }] });
    ws.properties.outlineProperties = { summaryBelow: false, summaryRight: false };
    ws.properties.outlineLevelRow = 1;
    const titulo = `${cfg.semanas}-Week Look-ahead · Data Date ${fCorta(m.fechaDatos)} ${new Date(m.fechaDatos * 60000).toISOString().slice(11, 16)} → ${fCorta(finVentana - 1)} · grouped by ${cfg.agrupar === 'ninguno' ? 'none' : etiquetaCampo(cfg.agrupar)}${cfg.filtrosTabla && filtroTabla ? ' · T3 table filters' : ''}${cfg.texto ? ` · «${cfg.texto}»` : ''}${cfg.sinD ? ' · without «D» items' : ''}`;
    ws.addRow([titulo]).font = { bold: true };
    const fijas = ['Activity ID', 'Activity Name', cfg.agrupar === 'ninguno' ? 'Group' : etiquetaCampo(cfg.agrupar), 'SubC', 'Status', 'Start', 'Finish', 'Total Float (d)', 'Unit'];
    const r2 = ['', '', '', '', '', '', '', '', ''];
    const r3 = [...fijas];
    for (let k = 0; k < nS; k++) { const e = etqSemana(k); r2.push(`${e.w} · ${e.rango}`, ''); r3.push('Qty', 'Sales'); }
    r2.push(`${cfg.semanas}-week total`, '', 'Remaining (whole activity)', ''); r3.push('Qty', 'Sales', 'Qty', 'Sales');
    ws.addRow(r2); ws.addRow(r3);
    const P0 = fijas.length + 1;
    for (let k = 0; k <= nS + 1; k++) ws.mergeCells(2, P0 + 2 * k, 2, P0 + 2 * k + 1);
    [2, 3].forEach(r => { const row = ws.getRow(r); row.font = { bold: true, color: { argb: 'FFFFFFFF' } }; row.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }; row.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } }; }); });
    ws.getRow(3).getCell(2).alignment = { horizontal: 'left' };
    const fechaXl = (x: number | null) => (x == null ? null : new Date(x * 60000));
    const filaNum = (row: import('exceljs').Row) => {
      for (let c = P0; c < P0 + 2 * (nS + 2); c++) row.getCell(c).numFmt = '#,##0.00';
      row.getCell(6).numFmt = 'dd-mmm-yy'; row.getCell(7).numFmt = 'dd-mmm-yy';
    };
    const tot = ws.addRow(['TOTAL', `${filas.length} activities`, '', '', '', '', '', '', '', ...total.v.flatMap(x => [null, x]), null, total.vTot, null, filas.reduce((s, x) => s + x.remV, 0)]);
    filaNum(tot); tot.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    tot.eachCell({ includeEmpty: true }, c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E1B4B' } }; });
    for (const gr of grupos) {
      const u = qGrupo(gr);
      const remV = gr.filas.reduce((s, x) => s + x.remV, 0), remQ = gr.filas.reduce((s, x) => s + x.remQ, 0);
      const rg = ws.addRow([gr.clave, `${gr.filas.length} activities`, gr.clave, '', '', '', '', '', u, ...gr.q.flatMap((q, p) => [u ? q : null, gr.v[p]]), u ? gr.qTot : null, gr.vTot, u ? remQ : null, remV]);
      filaNum(rg); rg.font = { bold: true, color: { argb: 'FF1E1B4B' } };
      rg.eachCell({ includeEmpty: true }, c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE3E5F6' } }; });
      for (const x of gr.filas) {
        const r = ws.addRow([x.cod, x.nombre, gr.clave, x.subc, ESTADO[x.estado] ?? x.estado, fechaXl(x.ini), fechaXl(x.fin), x.tf == null ? null : Math.round(x.tf / x.hd), x.unidad,
          ...x.q.flatMap((q, p) => [q || null, x.v[p] || null]), x.qTot || null, x.vTot || null, x.remQ || null, x.remV || null]);
        filaNum(r);
        r.outlineLevel = 1;
        if (x.tf != null && x.tf <= 0) r.getCell(8).font = { color: { argb: 'FFC00000' }, bold: true };
      }
    }
    ws.columns.forEach((c, k) => { c.width = k === 0 ? 16 : k === 1 ? 52 : k === 2 ? 22 : k === 3 ? 16 : k < 9 ? 11 : 13; });
    ws.autoFilter = { from: { row: 3, column: 1 }, to: { row: 3, column: P0 + 2 * (nS + 2) - 1 } };
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a');
    a.href = url; a.download = `T3_${cfg.semanas}week_lookahead_${new Date(m.fechaDatos * 60000).toISOString().slice(0, 10)}.xlsx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  // Ctrl/⌘ + «+» / «−»: desplegar / plegar todo (sin dejar pasar el atajo a la tabla de T₃ ni al zoom)
  React.useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd') { e.preventDefault(); e.stopPropagation(); setAbiertos(new Set(grupos.map(g => g.clave))); }
      else if (e.key === '-' || e.code === 'NumpadSubtract') { e.preventDefault(); e.stopPropagation(); setAbiertos(new Set()); }
    };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [grupos]);

  const th = 'px-1.5 py-1 font-semibold whitespace-nowrap';
  const tdN = 'px-1.5 text-right tabular-nums whitespace-nowrap';
  const sombra = (k: number) => (k % 2 === 0 ? 'bg-[#F7F8FD]' : '');
  return (
    <div className="fixed inset-0 z-[70] bg-black/30 flex items-center justify-center p-4" onClick={onCerrar}>
      <div id="p6-4s" className="bg-white rounded-xl shadow-2xl w-full max-w-[1880px] h-[90vh] flex flex-col overflow-hidden text-[11px] text-[#14212A]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-4 py-2 bg-[#1E1B4B] text-white">
          <CalendarRange className="w-4 h-4" />
          <div className="font-bold text-sm">{cfg.semanas}-Week Look-ahead</div>
          <div className="text-indigo-200 text-[11px]">Data Date {fCorta(m.fechaDatos)} → {fCorta(finVentana - 1)} · current schedule (Remaining Units / Remaining Cost per week)</div>
          <button onClick={onCerrar} className="ml-auto p-1 rounded hover:bg-white/15 cursor-pointer" title="Close"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex flex-wrap items-center gap-3 px-4 py-2 border-b border-[#C9CDEB] bg-[#EEF0FB]">
          <label className="flex items-center gap-1">Weeks
            <select id="p6-4s-semanas" value={cfg.semanas} onChange={e => setCfg(c => ({ ...c, semanas: Number(e.target.value) }))} className="border border-[#C9CDEB] rounded px-1 py-0.5 bg-white">
              {[1, 2, 3, 4, 5, 6, 8, 12].map(n => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1">Group by
            <select id="p6-4s-agrupar" value={cfg.agrupar} onChange={e => { setCfg(c => ({ ...c, agrupar: e.target.value as Agrupar })); setAbiertos(new Set()); }} className="border border-[#C9CDEB] rounded px-1 py-0.5 bg-white">
              <option value="ninguno">(none)</option>
              {CAMPOS_AGRUPACION.map(c => <option key={c.k} value={c.k}>{c.etq}</option>)}
            </select>
          </label>
          <label className={`flex items-center gap-1 cursor-pointer px-2 py-0.5 rounded border ${cfg.soloConValor ? 'border-amber-400 bg-amber-100 font-semibold text-amber-800' : 'border-[#C9CDEB] bg-white'}`} title="Show only the activities with planned quantity or sales in the window (without them, also the ones with no values and the milestones)">
            <input id="p6-4s-solo-valor" type="checkbox" checked={cfg.soloConValor} onChange={e => setCfg(c => ({ ...c, soloConValor: e.target.checked }))} /> Only with qty / sales
          </label>
          <div className="flex items-center gap-1">
            <input id="p6-4s-texto" value={borrador} onChange={e => setBorrador(e.target.value)} placeholder="Activity ID or name + Enter"
              onKeyDown={e => { if (e.key === 'Enter') setCfg(c => ({ ...c, texto: borrador })); if (e.key === 'Escape') setBorrador(cfg.texto); }}
              className={`border rounded px-2 py-0.5 w-56 ${borrador !== cfg.texto ? 'border-amber-400 bg-amber-50' : cfg.texto ? 'border-amber-400 bg-amber-100' : 'border-[#C9CDEB] bg-white'}`} />
            {cfg.texto && <button id="p6-4s-texto-quitar" onClick={() => { setBorrador(''); setCfg(c => ({ ...c, texto: '' })); }} className="p-0.5 rounded hover:bg-white cursor-pointer" title="Clear search"><X className="w-3 h-3" /></button>}
          </div>
          <label className="flex items-center gap-1 cursor-pointer" title={filtroTabla ? 'Only the activities that pass the filters of the T₃ table (phase, location, type, Filters, search)' : 'The T₃ table has no filters'}>
            <input id="p6-4s-filtros" type="checkbox" checked={cfg.filtrosTabla} disabled={!filtroTabla} onChange={e => setCfg(c => ({ ...c, filtrosTabla: e.target.checked }))} />
            <span className={filtroTabla ? (cfg.filtrosTabla ? 'font-semibold text-amber-700' : '') : 'text-gray-400'}>Apply T₃ table filters</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer"><input id="p6-4s-hitos" type="checkbox" checked={cfg.hitos} onChange={e => setCfg(c => ({ ...c, hitos: e.target.checked }))} /> Milestones</label>
          <label className="flex items-center gap-1 cursor-pointer" title="Items of the «D» WBS (pending confirmation by the Engineer) have provisional dates"><input id="p6-4s-sin-d" type="checkbox" checked={cfg.sinD} onChange={e => setCfg(c => ({ ...c, sinD: e.target.checked }))} /> Without «D» items</label>
          <div className="ml-auto flex items-center gap-2">
            <button id="p6-4s-abrir" onClick={() => setAbiertos(todosAbiertos ? new Set() : new Set(grupos.map(g => g.clave)))} className="px-2 py-0.5 rounded border border-[#C9CDEB] bg-white hover:bg-[#E3E5F6] cursor-pointer">{todosAbiertos ? 'Collapse all' : 'Expand all'}</button>
            <button id="p6-4s-exportar" onClick={exportar} disabled={!filas.length} className="px-2 py-0.5 rounded bg-[#312E81] text-white hover:bg-[#1E1B4B] disabled:opacity-40 flex items-center gap-1 cursor-pointer"><FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel</button>
          </div>
        </div>
        <div id="p6-4s-resumen" className="flex flex-wrap gap-2 px-4 py-2 border-b border-[#C9CDEB]">
          <div className="px-3 py-1 rounded-lg bg-[#1E1B4B] text-white"><div className="text-[10px] text-indigo-200">Activities</div><div className="font-bold text-sm">{filas.length.toLocaleString('en-US')}</div></div>
          {total.v.map((x, k) => { const e = etqSemana(k); return (
            <div key={k} data-4s-semana={k + 1} className="px-3 py-1 rounded-lg bg-[#EEF0FB] border border-[#C9CDEB]"><div className="text-[10px] text-[#5B63B7]">{e.w} · {e.rango}</div><div className="font-bold text-sm text-[#312E81] tabular-nums">{num(x) || '0.00'}</div></div>
          ); })}
          <div className="px-3 py-1 rounded-lg bg-[#312E81] text-white"><div className="text-[10px] text-indigo-200">{cfg.semanas}-week sales</div><div id="p6-4s-total" className="font-bold text-sm tabular-nums">{num(total.vTot) || '0.00'}</div></div>
        </div>
        <div id="p6-4s-tabla" className="flex-1 overflow-auto">
          {!filas.length ? (
            <div className="p-6 text-center text-gray-500">No activities with remaining work between the Data Date and {fCorta(finVentana - 1)}.</div>
          ) : (
            <table className="min-w-full border-collapse">
              <thead className="sticky top-0 z-[2] bg-[#312E81] text-white">
                <tr>
                  <th className={`${th} text-left sticky left-0 bg-[#312E81]`} rowSpan={2}>Activity ID</th>
                  <th className={`${th} text-left`} rowSpan={2}>Activity Name</th>
                  <th className={th} rowSpan={2}>SubC</th>
                  <th className={th} rowSpan={2}>Status</th>
                  <th className={th} rowSpan={2}>Start</th>
                  <th className={th} rowSpan={2}>Finish</th>
                  <th className={th} rowSpan={2}>TF</th>
                  <th className={th} rowSpan={2}>Unit</th>
                  {Array.from({ length: nS }, (_, k) => { const e = etqSemana(k); return <th key={k} colSpan={2} className={`${th} border-l border-white/30`}>{e.w}<div className="font-normal text-[10px] text-indigo-200">{e.rango}</div></th>; })}
                  <th colSpan={2} className={`${th} border-l border-white/30 bg-[#1E1B4B]`}>{cfg.semanas}-week total</th>
                  <th colSpan={2} className={`${th} border-l border-white/30`}>Remaining<div className="font-normal text-[10px] text-indigo-200">whole activity</div></th>
                </tr>
                <tr className="text-[10px]">
                  {Array.from({ length: nS + 2 }, (_, k) => (
                    <React.Fragment key={k}><th className={`${th} border-l border-white/30 ${k === nS ? 'bg-[#1E1B4B]' : ''}`}>Qty</th><th className={`${th} ${k === nS ? 'bg-[#1E1B4B]' : ''}`}>Sales</th></React.Fragment>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr data-4s-total className="bg-[#1E1B4B] text-white font-bold">
                  <td className="px-1.5 sticky left-0 bg-[#1E1B4B]">TOTAL</td><td className="px-1.5">{filas.length} activities</td><td colSpan={6} />
                  {total.v.map((x, k) => <React.Fragment key={k}><td className="border-l border-white/20" /><td className={tdN}>{num(x)}</td></React.Fragment>)}
                  <td className="border-l border-white/20" /><td className={tdN}>{num(total.vTot)}</td>
                  <td className="border-l border-white/20" /><td className={tdN}>{num(filas.reduce((s, x) => s + x.remV, 0))}</td>
                </tr>
                {grupos.map(gr => {
                  const abierto = abiertos.has(gr.clave);
                  const u = qGrupo(gr);
                  return (
                    <React.Fragment key={gr.clave}>
                      <tr data-4s-grupo={gr.clave} className="bg-[#E3E5F6] text-[#1E1B4B] font-semibold cursor-pointer hover:bg-[#D9DCF2]" onClick={() => alternar(gr.clave)}>
                        <td className="px-1.5 sticky left-0 bg-[#E3E5F6] whitespace-nowrap" colSpan={2}>
                          <span className="inline-flex items-center gap-1">{abierto ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}{gr.clave} <span className="font-normal text-[#5B63B7]">({gr.filas.length})</span></span>
                        </td>
                        <td colSpan={5} /><td className="px-1.5 text-center">{u}</td>
                        {gr.v.map((x, k) => <React.Fragment key={k}><td className={`${tdN} border-l border-[#C9CDEB]`}>{u ? num(gr.q[k]) : ''}</td><td className={tdN}>{num(x)}</td></React.Fragment>)}
                        <td className={`${tdN} border-l border-[#C9CDEB]`}>{u ? num(gr.qTot) : ''}</td><td className={tdN}>{num(gr.vTot)}</td>
                        <td className={`${tdN} border-l border-[#C9CDEB]`}>{u ? num(gr.filas.reduce((s, x) => s + x.remQ, 0)) : ''}</td><td className={tdN}>{num(gr.filas.reduce((s, x) => s + x.remV, 0))}</td>
                      </tr>
                      {abierto && gr.filas.map((x, r) => (
                        <tr key={x.i} data-4s-act={x.cod} className={`border-b border-gray-100 hover:bg-amber-50 ${sombra(r)}`}>
                          <td className="px-1.5 sticky left-0 bg-inherit font-mono text-[10px] whitespace-nowrap">
                            <button onClick={() => onIr(x.i)} className="text-[#312E81] hover:underline cursor-pointer" title="Go to the activity">{x.cod}</button>
                          </td>
                          <td className="px-1.5 max-w-[340px] truncate" title={x.nombre}>{x.nombre}</td>
                          <td className="px-1.5 whitespace-nowrap">{x.subc}</td>
                          <td className="px-1.5 whitespace-nowrap">{ESTADO[x.estado] ?? x.estado}</td>
                          <td className={tdN}>{fCorta(x.ini)}{x.iniA ? ' A' : ''}</td>
                          <td className={tdN}>{fCorta(x.fin)}</td>
                          <td className={`${tdN} ${x.tf != null && x.tf <= 0 ? 'text-red-600 font-semibold' : ''}`}>{dias(x.tf, x.hd)}</td>
                          <td className="px-1.5 text-center">{x.unidad}</td>
                          {x.v.map((v, k) => <React.Fragment key={k}><td className={`${tdN} border-l border-gray-200`}>{num(x.q[k])}</td><td className={tdN}>{num(v)}</td></React.Fragment>)}
                          <td className={`${tdN} border-l border-gray-200 font-semibold`}>{num(x.qTot)}</td><td className={`${tdN} font-semibold`}>{num(x.vTot)}</td>
                          <td className={`${tdN} border-l border-gray-200 text-gray-500`}>{num(x.remQ)}</td><td className={`${tdN} text-gray-500`}>{num(x.remV)}</td>
                        </tr>
                      ))}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <div className="px-4 py-1 border-t border-[#C9CDEB] text-[10px] text-[#5B63B7]">
          Activities not completed whose remaining work (remaining start → early finish) falls in the window; Qty = Remaining Units and Sales = Remaining Cost of their resource assignments, spread over the working time of each activity calendar (as Activity Usage › Remaining). Load units with «Units &amp; attributes ← Master» and run F9 first. Ctrl/⌘ + «+» / «−» expands / collapses.
        </div>
      </div>
    </div>
  );
};
