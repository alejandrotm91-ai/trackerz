/**
 * Ventana «Remaining Duration by productivity» (botón «Rem. Dur.», decisión del 8-dic-2026): el usuario elige un
 * conjunto de actividades como en Level (subcontratista, SCAP, fase y ubicación) y, para las In Progress, se
 * propone la Remaining Duration = Remaining Units ÷ rendimiento, con rendimiento = Budgeted Units ÷ Original
 * Duration (`utils/p6/duracionRestante.ts`). El admin aplica lo marcado como cambios sin guardar + F9.
 */
import React from 'react';
import { X, Check } from 'lucide-react';
import { celda } from '../../utils/p6/xer';
import type { ModeloP6 } from '../../utils/p6/modelo';
import { valorCampo, type CampoAgrupacion, type Clasificacion } from '../../utils/p6/vistaEjecucion';
import { faseDe, type FaseUso } from '../../utils/p6/uso';
import { calcularRestantes, type FilaRestante } from '../../utils/p6/duracionRestante';
import type { UbicNivel } from './nivelacionP6';
import type { Actividad } from '../../types';

const FASES: [FaseUso | '', string][] = [['', 'Any phase'], ['procura', 'Procurement'], ['flete', 'Freight'], ['montaje', 'Installation'], ['construccion', 'Construction']];
const UBICS: [UbicNivel | '', string][] = [['', 'Any location'], ['merinos', 'Merinos'], ['progreso', 'Progreso'], ['guayacanes', 'Guayacanes']];
interface FiltroRestante { subc: string; scap: string; fase: FaseUso | ''; ubic: UbicNivel | ''; texto: string; soloCambios: boolean }
const POR_DEFECTO: FiltroRestante = { subc: '', scap: '', fase: '', ubic: '', texto: '', soloCambios: true };
const CLAVE_LS = 'p6.restante';
const num = (v: number, d = 2) => v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: d });

export const DialogoRestante: React.FC<{
  m: ModeloP6; clasif: Map<string, Clasificacion>; master: Map<string, Actividad>; editable: boolean; version: number;
  ubicacion: (i: number) => UbicNivel | '';
  onAplicar: (filas: FilaRestante[]) => void; onIr: (i: number) => void; onCerrar: () => void;
}> = ({ m, clasif, master, editable, version, ubicacion, onAplicar, onIr, onCerrar }) => {
  const [f, setF] = React.useState<FiltroRestante>(() => { try { return { ...POR_DEFECTO, ...JSON.parse(localStorage.getItem(CLAVE_LS) || '{}') }; } catch { return POR_DEFECTO; } });
  React.useEffect(() => { try { localStorage.setItem(CLAVE_LS, JSON.stringify(f)); } catch { /* sin almacenamiento */ } }, [f]);
  const t = m.task;
  const campo = React.useCallback((i: number, k: CampoAgrupacion) => { const c = celda(t, t.filas[i], 'task_code'); return valorCampo(master.get(c), k, clasif.get(c)); }, [t, master, clasif]);
  const esTarea = (fl: string[]) => { const tipo = celda(t, fl, 'task_type'); return tipo !== 'TT_Mile' && tipo !== 'TT_FinMile' && tipo !== 'TT_LOE' && tipo !== 'TT_WBS'; };
  // Valores de los desplegables (actividades en curso)
  const valores = React.useMemo(() => {
    const subc = new Map<string, number>(), scap = new Map<string, number>();
    t.filas.forEach((fl, i) => {
      if (celda(t, fl, 'status_code') !== 'TK_Active' || !esTarea(fl)) return;
      if (f.ubic && ubicacion(i) !== f.ubic) return;
      if (f.fase && faseDe(celda(t, fl, 'task_name')) !== f.fase) return;
      const s = campo(i, 'subcontratista'); if (s) subc.set(s, (subc.get(s) ?? 0) + 1);
      if (!f.subc || s === f.subc) { const c = campo(i, 'scap'); if (c) scap.set(c, (scap.get(c) ?? 0) + 1); }
    });
    const orden = (x: Map<string, number>) => [...x].sort((a, b) => a[0].localeCompare(b[0], 'es', { numeric: true }));
    return { subc: orden(subc), scap: orden(scap) };
  }, [t, campo, f.subc, f.fase, f.ubic, ubicacion, version]);
  const conjunto = React.useMemo(() => {
    const out: number[] = [];
    const txt = f.texto.trim().toLowerCase();
    t.filas.forEach((fl, i) => {
      if (!esTarea(fl)) return;
      if (f.subc && campo(i, 'subcontratista') !== f.subc) return;
      if (f.scap && campo(i, 'scap') !== f.scap) return;
      if (f.fase && faseDe(celda(t, fl, 'task_name')) !== f.fase) return;
      if (f.ubic && ubicacion(i) !== f.ubic) return;
      if (txt && !celda(t, fl, 'task_code').toLowerCase().includes(txt) && !celda(t, fl, 'task_name').toLowerCase().includes(txt)) return;
      out.push(i);
    });
    return out;
  }, [t, campo, f.subc, f.scap, f.fase, f.ubic, f.texto, ubicacion, version]);
  const res = React.useMemo(() => calcularRestantes(m, conjunto), [m, conjunto, version]);
  const visibles = React.useMemo(() => res.filas.filter(r => !f.soloCambios || r.cambia || r.nota)
    .sort((a, b) => a.cod.localeCompare(b.cod, 'es', { numeric: true })), [res, f.soloCambios]);
  const conCambio = res.filas.filter(r => r.cambia);
  const [quitadas, setQuitadas] = React.useState<Set<number>>(new Set());
  React.useEffect(() => setQuitadas(new Set()), [conjunto]);
  const marcadas = conCambio.filter(r => !quitadas.has(r.i));
  const alternar = (i: number) => setQuitadas(q => { const n = new Set(q); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const dias = (h: number, hd: number) => Math.round(h / hd);
  const diasMenos = marcadas.reduce((s, r) => s + (dias(r.durR, r.hd) - dias(r.propR!, r.hd)), 0);

  const sel = 'border border-[#D5DEE2] rounded px-1.5 py-1 bg-white';
  return (
    <div className="fixed inset-0 z-[70] bg-black/30 flex items-center justify-center p-4" onClick={onCerrar}>
      <div id="p6-restante" className="bg-[#F4F4F4] border border-[#9A9A9A] shadow-2xl w-[1150px] max-w-full max-h-[94vh] flex flex-col text-[11.5px] text-[#14212A]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-3 py-1.5 bg-[#E2E2E2] border-b border-[#B5B5B5]">
          <b>Remaining Duration by productivity</b>
          <button onClick={onCerrar} className="p-0.5 hover:bg-white rounded cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-3 flex flex-col gap-2 overflow-hidden min-h-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold">Activities:</span>
            <select id="p6-rest-subc" value={f.subc} onChange={e => setF({ ...f, subc: e.target.value, scap: '' })} className={sel} title="Subcontractor (11.SubC); count = activities In Progress">
              <option value="">Any subcontractor</option>
              {valores.subc.map(([v, n]) => <option key={v} value={v}>{v} ({n})</option>)}
            </select>
            <select id="p6-rest-scap" value={f.scap} onChange={e => setF({ ...f, scap: e.target.value })} className={sel} title="SCAP (07.SCAP)">
              <option value="">Any SCAP</option>
              {valores.scap.map(([v, n]) => <option key={v} value={v}>{v} ({n})</option>)}
            </select>
            <select id="p6-rest-fase" value={f.fase} onChange={e => setF({ ...f, fase: e.target.value as FaseUso | '' })} className={sel} title="Phase by activity name">
              {FASES.map(([k, etq]) => <option key={k} value={k}>{etq}</option>)}
            </select>
            <select id="p6-rest-ubic" value={f.ubic} onChange={e => setF({ ...f, ubic: e.target.value as UbicNivel | '' })} className={sel} title="Location, the same as the location filter of the top bar">
              {UBICS.map(([k, etq]) => <option key={k} value={k}>{etq}</option>)}
            </select>
            <input id="p6-rest-texto" value={f.texto} onChange={e => setF({ ...f, texto: e.target.value })} placeholder="Activity ID or name contains…" className={`${sel} w-[200px]`} />
            <label className="flex items-center gap-1 cursor-pointer ml-auto">
              <input id="p6-rest-solo-cambios" type="checkbox" checked={f.soloCambios} onChange={e => setF({ ...f, soloCambios: e.target.checked })} /> Only changes and warnings
            </label>
          </div>
          <div className="text-[#5A6A74]">
            Productivity = Budgeted Units ÷ Original Duration; proposed Remaining Duration = Remaining Units ÷ productivity, in whole days of the activity calendar (rounded up, at least 1 day).
            {' '}In Progress only: <b className="text-[#14212A]">{num(res.filas.length, 0)}</b> of {num(conjunto.length, 0)} activities
            {res.sinIniciar ? ` · ${num(res.sinIniciar, 0)} Not Started (Remaining = Original)` : ''}{res.terminadas ? ` · ${num(res.terminadas, 0)} Completed` : ''}
            {' '}· <b className="text-[#14212A]">{num(conCambio.length, 0)}</b> change by ≥ 1 day. Units come from the resource assignment: load them first with «Units &amp; attributes ← Master».
          </div>
          <div className="overflow-auto border border-[#D5DEE2] bg-white min-h-0 flex-1">
            <table className="w-full border-collapse">
              <thead className="sticky top-0 bg-[#EEF0FB] text-[10.5px] text-[#1E1B4B]">
                <tr>
                  <th className="px-1 py-1 w-6"><input type="checkbox" checked={conCambio.length > 0 && marcadas.length === conCambio.length}
                    onChange={e => setQuitadas(e.target.checked ? new Set() : new Set(conCambio.map(r => r.i)))} /></th>
                  <th className="px-1 text-left">Activity ID</th><th className="px-1 text-left">Activity Name</th>
                  <th className="px-1 text-right">Budgeted Units</th><th className="px-1 text-right">Actual Units</th><th className="px-1 text-right">Remaining Units</th>
                  <th className="px-1 text-right">Original Dur.</th><th className="px-1 text-right" title="Budgeted Units ÷ Original Duration">Productivity / day</th>
                  <th className="px-1 text-right">Remaining Dur.</th><th className="px-1 text-right">Proposed</th><th className="px-1 text-right">Δ d</th>
                  <th className="px-1 text-left">Note</th>
                </tr>
              </thead>
              <tbody>
                {visibles.map(r => {
                  const d0 = dias(r.durR, r.hd), d1 = r.propR == null ? null : dias(r.propR, r.hd);
                  return (
                    <tr key={r.i} data-restante={r.cod} className="border-t border-[#EEF2F3] hover:bg-[#F7F8FC]">
                      <td className="px-1 text-center">{r.cambia && <input type="checkbox" checked={!quitadas.has(r.i)} onChange={() => alternar(r.i)} />}</td>
                      <td className="px-1 whitespace-nowrap"><button onClick={() => onIr(r.i)} className="text-[#312E81] hover:underline cursor-pointer font-mono" title="Go to the activity">{r.cod}</button></td>
                      <td className="px-1 max-w-[330px] truncate" title={r.nombre}>{r.nombre}</td>
                      <td className="px-1 text-right">{num(r.bud)}</td><td className="px-1 text-right">{num(r.act)}</td><td className="px-1 text-right font-semibold">{num(r.rem)}</td>
                      <td className="px-1 text-right">{dias(r.durO, r.hd)}</td>
                      <td className="px-1 text-right">{r.rend == null ? '—' : num(r.rend, 3)}</td>
                      <td className="px-1 text-right">{d0}</td>
                      <td className={`px-1 text-right font-semibold ${r.cambia ? 'text-[#312E81]' : ''}`}>{d1 ?? '—'}</td>
                      <td className={`px-1 text-right ${d1 != null && d1 < d0 ? 'text-[#2B7F52]' : d1 != null && d1 > d0 ? 'text-red-600' : 'text-[#9AA6AD]'}`}>{d1 == null ? '' : `${d1 - d0 > 0 ? '+' : ''}${d1 - d0}`}</td>
                      <td className="px-1 text-[#B45309]">{r.nota}</td>
                    </tr>
                  );
                })}
                {!visibles.length && <tr><td colSpan={12} className="px-2 py-4 text-center text-[#5A6A74]">No In Progress activities to recalculate with this selection.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[#5A6A74]">{num(marcadas.length, 0)} selected · {diasMenos >= 0 ? `−${num(diasMenos, 0)}` : `+${num(-diasMenos, 0)}`} remaining days in total</span>
            {editable && (
              <button id="p6-rest-aplicar" disabled={!marcadas.length} onClick={() => onAplicar(marcadas)}
                className="ml-auto px-3 py-1.5 rounded bg-[#312E81] text-white font-semibold hover:bg-[#1E1B4B] cursor-pointer disabled:opacity-50 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5" /> Apply {num(marcadas.length, 0)} remaining durations + F9
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
