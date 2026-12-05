/**
 * Ventana «Checks» de T₃ (decisión del 3-dic-2026): incoherencias de las familias de equipo .D/.E/.F
 * (ver `utils/p6/chequeoEquipos.ts`). Una pestaña por tipo, agrupada por SubC, con ir a la actividad,
 * Export Excel y, el admin, aplicar la Remaining / Original Duration propuesta (cambios sin guardar + F9).
 */
import React from 'react';
import { ChevronDown, ChevronRight, Download, ShieldAlert, X } from 'lucide-react';
import { celda } from '../../utils/p6/xer';
import type { ModeloP6 } from '../../utils/p6/modelo';
import { chequearEquipos, NOMBRE_CHEQUEO, type Hallazgo, type TipoChequeo } from '../../utils/p6/chequeoEquipos';

const TIPOS: TipoChequeo[] = ['restante', 'hh', 'secuencia', 'espera', 'familia'];
const AYUDA: Record<TipoChequeo, string> = {
  restante: 'Installation (.F) in progress whose Remaining Duration is far below what its physical % says is left (Original × (1 − %)). Proposed: that remaining.',
  hh: 'Installation (.F) with fewer days than its quantity needs with the erection rates (quantity × HH of its equipment type × local factor ÷ one crew of its discipline). Proposed: those days (Remaining if in progress, Original if not started).',
  secuencia: 'Started with an FS / FF predecessor not finished (or SS / SF not started): out of sequence. With retained logic that predecessor holds the remaining work. Review the relationship or update the predecessor.',
  espera: 'In progress, but the remaining work starts more than 30 days after the data date: something holds it (usually an out-of-sequence predecessor).',
  familia: 'D → E → F order broken: freight started without the procurement finished, or installation started without the freight finished (equipment not on site).',
};

export const DialogoChequeo: React.FC<{
  m: ModeloP6; editable: boolean; version: number;
  onIr: (i: number) => void; onCerrar: () => void;
  onAplicar: (cambios: { i: number; campo: 'durRestante' | 'durOriginal'; nuevoH: number }[]) => void;
}> = ({ m, editable, version, onIr, onCerrar, onAplicar }) => {
  const res = React.useMemo(() => {
    const tipos = m.xer.tablas.get('UDFTYPE'), vals = m.xer.tablas.get('UDFVALUE');
    const etq = new Map<string, string>();
    for (const f of tipos?.filas || []) if (celda(tipos!, f, 'table_name') === 'TASK') etq.set(celda(tipos!, f, 'udf_type_id'), celda(tipos!, f, 'udf_type_label'));
    const udf = new Map<string, Record<string, string>>();
    for (const f of vals?.filas || []) {
      const l = etq.get(celda(vals!, f, 'udf_type_id')); if (!l) continue;
      const id = celda(vals!, f, 'fk_id'); const o = udf.get(id) ?? {};
      o[l] = celda(vals!, f, 'udf_text') || celda(vals!, f, 'udf_number'); udf.set(id, o);
    }
    // Cantidad = Budgeted Units de la asignación de venta (la cantidad del Master cargada con «Units ← Master»)
    const tr = m.xer.tablas.get('TASKRSRC');
    const qty = new Map<string, number>();
    for (const f of tr?.filas || []) { const id = celda(tr!, f, 'task_id'); qty.set(id, Math.max(qty.get(id) ?? 0, Number(celda(tr!, f, 'target_qty')) || 0)); }
    const tid = (i: number) => celda(m.task, m.task.filas[i], 'task_id');
    return chequearEquipos(m, (i, l) => udf.get(tid(i))?.[l] ?? '', i => qty.get(tid(i)) ?? 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, version]);
  const porTipo = React.useMemo(() => {
    const r = new Map<TipoChequeo, Hallazgo[]>(TIPOS.map(t => [t, []]));
    for (const h of res.hallazgos) r.get(h.tipo)!.push(h);
    return r;
  }, [res]);
  const [tab, setTab] = React.useState<TipoChequeo>(() => TIPOS.find(t => (porTipo.get(t)?.length ?? 0) > 0) ?? 'restante');
  const lista = porTipo.get(tab) ?? [];
  const grupos = React.useMemo(() => {
    const g = new Map<string, Hallazgo[]>();
    for (const h of lista) { const k = h.subc || '(no SubC)'; (g.get(k) ?? g.set(k, []).get(k)!).push(h); }
    return [...g].sort(([a], [b]) => (a === '(no SubC)' ? 1 : b === '(no SubC)' ? -1 : a.localeCompare(b)));
  }, [lista]);
  const [plegados, setPlegados] = React.useState<Set<string>>(new Set());
  const [quitadas, setQuitadas] = React.useState<Set<string>>(new Set());
  const clave = (h: Hallazgo) => `${h.tipo}:${h.cod}`;
  const conPropuesta = (h: Hallazgo) => h.propuestaH != null;
  const elegidas = lista.filter(h => conPropuesta(h) && !quitadas.has(clave(h)));
  const conAccion = tab === 'restante' || tab === 'hh';

  const exportar = async () => {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const cab = ['Check', 'SubC', 'Family', 'Activity ID', 'Activity Name', 'Package', 'Status', 'Original (d)', 'Remaining (d)', 'Physical %', 'Actual Start', 'Remaining Start', 'Early Finish', 'Total Float (d)', 'Detail', 'Proposed (d)', 'Related'];
    const ws = wb.addWorksheet('Checks', { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.addRow(cab);
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } }; });
    for (const h of res.hallazgos) ws.addRow([NOMBRE_CHEQUEO[h.tipo], h.subc, h.familia, h.cod, h.nombre, h.paquete, h.estado, h.orig, h.rem, h.fisico / 100, h.inicioReal, h.inicioRestante, h.finTemprano, h.holgura, h.detalle, h.propuestaH == null ? null : Math.round(h.propuestaH / h.hd * 10) / 10, h.otras.join(', ')]);
    ws.getColumn(10).numFmt = '0.00%';
    [30, 14, 14, 16, 50, 12, 12, 10, 10, 9, 11, 11, 11, 10, 90, 10, 24].forEach((w, k) => { ws.getColumn(k + 1).width = w; });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cab.length } };
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a'); a.href = url; a.download = `T3_equipment_checks_${new Date().toISOString().slice(0, 10)}.xlsx`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const th = 'px-2 py-1 text-left font-semibold text-[#5A6A74] bg-[#F5F8F9] sticky top-0 border-b border-[#D5DEE2] whitespace-nowrap';
  const td = 'px-2 py-1 border-b border-[#EEF2F3] whitespace-nowrap';
  return (
    <div className="fixed inset-0 z-[70] bg-black/30 flex items-center justify-center p-4" onClick={onCerrar}>
      <div id="p6-chequeo" className="bg-white rounded-xl shadow-2xl w-full max-w-[1300px] max-h-[90vh] flex flex-col text-xs text-[#14212A]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-[#D5DEE2]">
          <ShieldAlert className="w-4 h-4 text-[#312E81]" />
          <b className="text-sm">Equipment Checks</b>
          <span className="text-[#5A6A74]">{res.familias} equipment families (.D / .E / .F, without the «.D» WBS of items pending confirmation) · {res.hallazgos.length} findings in activities not completed</span>
          <button onClick={onCerrar} className="ml-auto p-1 hover:bg-[#F5F8F9] rounded cursor-pointer" title="Close"><X className="w-4 h-4" /></button>
        </div>
        <div className="px-4 pt-2 flex items-center gap-1 flex-wrap">
          {TIPOS.map(t => (
            <button key={t} data-chequeo={t} onClick={() => setTab(t)}
              className={`px-3 py-1.5 rounded-t-lg border border-b-0 font-semibold cursor-pointer ${tab === t ? 'bg-white border-[#D5DEE2] text-[#312E81]' : 'bg-[#F5F8F9] border-transparent text-[#5A6A74]'}`}>
              {NOMBRE_CHEQUEO[t]} · {porTipo.get(t)?.length ?? 0}
            </button>
          ))}
        </div>
        <div className="mx-4 px-3 py-1.5 bg-[#F5F8F9] border border-b-0 border-[#D5DEE2] text-[11px] text-[#5A6A74] flex items-center gap-2">
          <span className="flex-1">{AYUDA[tab]}</span>
          <button onClick={() => setPlegados(new Set())} className="px-2 py-0.5 border border-[#D5DEE2] rounded bg-white hover:bg-[#EEF0FB] cursor-pointer">Expand all</button>
          <button onClick={() => setPlegados(new Set(grupos.map(([k]) => k)))} className="px-2 py-0.5 border border-[#D5DEE2] rounded bg-white hover:bg-[#EEF0FB] cursor-pointer">Collapse all</button>
        </div>
        <div className="mx-4 border border-[#D5DEE2] rounded-b-lg overflow-auto flex-1 min-h-[200px]">
          <table className="w-full border-collapse">
            <thead><tr>
              {conAccion && <th className={th}><input type="checkbox" checked={lista.some(conPropuesta) && lista.filter(conPropuesta).every(h => !quitadas.has(clave(h)))}
                onChange={e => setQuitadas(q => { const n = new Set(q); lista.filter(conPropuesta).forEach(h => (e.target.checked ? n.delete(clave(h)) : n.add(clave(h)))); return n; })} /></th>}
              <th className={th}>Activity ID</th><th className={th}>Activity Name</th><th className={th}>Status</th>
              <th className={`${th} text-right`}>Orig. (d)</th><th className={`${th} text-right`}>Rem. (d)</th><th className={`${th} text-right`}>Phys. %</th>
              <th className={th}>Actual Start</th><th className={th}>Rem. Start</th><th className={th}>Early Finish</th><th className={`${th} text-right`}>TF (d)</th>
              {conAccion && <th className={`${th} text-right`} title="Proposed Remaining Duration (Original if not started)">Proposed (d)</th>}
              <th className={th}>Detail</th>
            </tr></thead>
            <tbody>
              {grupos.map(([sub, hs]) => {
                const abierto = !plegados.has(sub);
                return (
                  <React.Fragment key={sub}>
                    <tr className="bg-[#EEF0FB] cursor-pointer select-none" onClick={() => setPlegados(p => { const n = new Set(p); if (n.has(sub)) n.delete(sub); else n.add(sub); return n; })}>
                      <td colSpan={conAccion ? 13 : 11} className="px-2 py-1 border-b border-[#D5DEE2] font-bold text-[#312E81]">
                        {abierto ? <ChevronDown className="inline w-3.5 h-3.5 mr-1" /> : <ChevronRight className="inline w-3.5 h-3.5 mr-1" />}
                        SubC: {sub} <span className="font-normal text-[#5A6A74]">· {hs.length} activit{hs.length === 1 ? 'y' : 'ies'}</span>
                      </td>
                    </tr>
                    {abierto && hs.map(h => (
                      <tr key={clave(h)} data-hallazgo={h.cod}>
                        {conAccion && <td className={td}><input type="checkbox" disabled={!conPropuesta(h)} checked={conPropuesta(h) && !quitadas.has(clave(h))}
                          onChange={() => setQuitadas(q => { const n = new Set(q); if (n.has(clave(h))) n.delete(clave(h)); else n.add(clave(h)); return n; })} /></td>}
                        <td className={`${td} font-mono`}><button onClick={() => onIr(h.i)} className="text-[#312E81] hover:underline cursor-pointer" title="Go to the activity">{h.cod}</button></td>
                        <td className={`${td} max-w-[260px] truncate`} title={h.nombre}>{h.nombre}</td>
                        <td className={td}>{h.estado}</td>
                        <td className={`${td} text-right`}>{h.orig}</td>
                        <td className={`${td} text-right font-semibold ${tab === 'restante' || tab === 'hh' ? 'text-[#B30000]' : ''}`}>{h.rem}</td>
                        <td className={`${td} text-right`}>{Number(h.fisico).toFixed(2)} %</td>
                        <td className={td}>{h.inicioReal}</td><td className={td}>{h.inicioRestante}</td><td className={td}>{h.finTemprano}</td>
                        <td className={`${td} text-right ${h.holgura != null && h.holgura < 0 ? 'text-[#B30000]' : ''}`}>{h.holgura ?? ''}</td>
                        {conAccion && <td className={`${td} text-right font-bold text-[#312E81]`}>{h.propuestaH == null ? '' : Math.round(h.propuestaH / h.hd * 10) / 10}</td>}
                        <td className={`${td} whitespace-normal min-w-[320px] text-[#3A4A54]`}>{h.detalle}</td>
                      </tr>
                    ))}
                  </React.Fragment>
                );
              })}
              {!lista.length && <tr><td colSpan={13} className="px-3 py-6 text-center text-[#5A6A74]">No findings of this type.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 flex items-center gap-2 border-t border-[#D5DEE2] mt-2">
          <span className="text-[#5A6A74]">Out of sequence / waiting / family order: fix the logic or the predecessor status in the activity panel (Relationships / Status).</span>
          <button onClick={exportar} className="ml-auto px-3 py-1.5 border border-[#D5DEE2] rounded-lg hover:bg-[#F5F8F9] cursor-pointer flex items-center gap-1"><Download className="w-3.5 h-3.5" /> Export Excel</button>
          {editable && conAccion && (
            <button id="p6-chequeo-aplicar" disabled={!elegidas.length}
              onClick={() => onAplicar(elegidas.map(h => ({ i: h.i, campo: h.estado === 'Not Started' ? 'durOriginal' : 'durRestante', nuevoH: h.propuestaH! })))}
              className="px-3 py-1.5 rounded-lg bg-[#312E81] text-white font-bold cursor-pointer disabled:opacity-50"
              title="Set the proposed durations as unsaved changes and reschedule (F9). Review and press Save.">
              Apply {elegidas.length} durations + F9
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
