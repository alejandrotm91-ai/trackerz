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
import { chequearFechas } from '../../utils/p6/chequeoFechas';
import type { Actividad } from '../../types';

const TIPOS: TipoChequeo[] = ['restante', 'hh', 'secuencia', 'espera', 'familia', 'fechas'];
/** Año de un hallazgo para el filtro por año: el suyo o el del inicio real / restante. */
const anioDe = (h: Hallazgo) => h.anio || Number((h.inicioReal || h.inicioRestante || '').slice(0, 4)) || 0;
const AYUDA: Record<TipoChequeo, string> = {
  restante: 'Installation (.F) in progress whose Remaining Duration is far below what its physical % says is left (Original × (1 − %)). Proposed: that remaining.',
  hh: 'Installation (.F) with fewer days than its quantity needs with the erection rates (quantity × HH of its equipment type × local factor ÷ one crew of its discipline). Proposed: those days (Remaining if in progress, Original if not started).',
  secuencia: 'Started with an FS / FF predecessor not finished (or SS / SF not started): out of sequence. With retained logic that predecessor holds the remaining work. Review the relationship or update the predecessor.',
  espera: 'In progress, but the remaining work starts more than 30 days after the data date: something holds it (usually an out-of-sequence predecessor).',
  familia: 'D → E → F order broken: freight started without the procurement finished, or installation started without the freight finished (equipment not on site).',
  fechas: 'Any activity (not only equipment) whose Actual Start / Actual Finish in T₃ is not in the week of its first / last M₃ progress (cdo weeks Sun → Sat). Proposed with the cut rule: Actual Start = 1st week + 1 day 08:00, Actual Finish = last week + 4 days 16:00 (not after the Data Date). Valves excluded. Year = year of the M₃ week in question.',
};

export const DialogoChequeo: React.FC<{
  m: ModeloP6; editable: boolean; version: number; master: Actividad[];
  onIr: (i: number) => void; onCerrar: () => void;
  onAplicar: (cambios: { i: number; campo: 'durRestante' | 'durOriginal'; nuevoH: number }[]) => void;
  /** «Dates vs M₃ progress»: fechas reales propuestas (AAAA-MM-DD HH:MM). */
  onAplicarFechas: (cambios: { i: number; inicio: string | null; fin: string | null }[]) => void;
}> = ({ m, editable, version, master, onIr, onCerrar, onAplicar, onAplicarFechas }) => {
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
    const campo = (i: number, l: string) => udf.get(tid(i))?.[l] ?? '';
    const eq = chequearEquipos(m, campo, i => qty.get(tid(i)) ?? 0);
    return { ...eq, hallazgos: [...eq.hallazgos, ...chequearFechas(m, master, campo)] };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, version, master]);
  // Filtro por año (decisión del 8-dic-2026): 0 = todos
  const [anio, setAnio] = React.useState(0);
  // Búsqueda por Activity ID o nombre (decisión del 9-dic-2026): solo se aplica con Enter; varios términos separados por coma = cualquiera
  const [buscar, setBuscar] = React.useState('');
  const [borrador, setBorrador] = React.useState('');
  const terminos = React.useMemo(() => buscar.toLowerCase().split(',').map(t => t.trim()).filter(Boolean), [buscar]);
  const pasaBusqueda = React.useCallback((h: Hallazgo) => !terminos.length || terminos.some(t => (h.cod || '').toLowerCase().includes(t) || (h.nombre || '').toLowerCase().includes(t)), [terminos]);
  const anios = React.useMemo(() => {
    const c = new Map<number, number>();
    for (const h of res.hallazgos) { if (!pasaBusqueda(h)) continue; const a = anioDe(h); if (a) c.set(a, (c.get(a) ?? 0) + 1); }
    return [...c].sort((a, b) => a[0] - b[0]);
  }, [res, pasaBusqueda]);
  const nBuscados = React.useMemo(() => res.hallazgos.filter(pasaBusqueda).length, [res, pasaBusqueda]);
  const vistos = React.useMemo(() => res.hallazgos.filter(h => (!anio || anioDe(h) === anio) && pasaBusqueda(h)), [res, anio, pasaBusqueda]);
  const porTipo = React.useMemo(() => {
    const r = new Map<TipoChequeo, Hallazgo[]>(TIPOS.map(t => [t, []]));
    for (const h of vistos) r.get(h.tipo)!.push(h);
    return r;
  }, [vistos]);
  const [tab, setTab] = React.useState<TipoChequeo>(() => TIPOS.find(t => (porTipo.get(t)?.length ?? 0) > 0) ?? 'restante');
  // Tras buscar, si la pestaña abierta queda vacía, se abre la primera con resultados
  React.useEffect(() => {
    if (!buscar || (porTipo.get(tab)?.length ?? 0) > 0) return;
    const t = TIPOS.find(x => (porTipo.get(x)?.length ?? 0) > 0);
    if (t) setTab(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buscar, porTipo]);
  // «Dates vs M₃ progress»: avance fuera de las fechas reales (contradicción, por defecto) o fechas más amplias que el avance
  const [modoFechas, setModoFechas] = React.useState<'fuera' | 'amplias' | 'todas'>('fuera');
  const fechasTodas = porTipo.get('fechas') ?? [];
  const nFuera = fechasTodas.filter(h => h.fuera).length;
  const lista = tab !== 'fechas' || modoFechas === 'todas' ? porTipo.get(tab) ?? [] : fechasTodas.filter(h => (modoFechas === 'fuera') === !!h.fuera);
  const grupos = React.useMemo(() => {
    const g = new Map<string, Hallazgo[]>();
    for (const h of lista) { const k = h.subc || '(no SubC)'; (g.get(k) ?? g.set(k, []).get(k)!).push(h); }
    return [...g].sort(([a], [b]) => (a === '(no SubC)' ? 1 : b === '(no SubC)' ? -1 : a.localeCompare(b)));
  }, [lista]);
  const [plegados, setPlegados] = React.useState<Set<string>>(new Set());
  // Las fechas reales (Dates vs M₃ progress) empiezan sin marcar: se revisan antes de aplicar; las duraciones, marcadas
  const [quitadas, setQuitadas] = React.useState<Set<string>>(() => new Set(res.hallazgos.filter(h => h.tipo === 'fechas').map(h => `${h.tipo}:${h.cod}`)));
  const clave = (h: Hallazgo) => `${h.tipo}:${h.cod}`;
  const conPropuesta = (h: Hallazgo) => (h.tipo === 'fechas' ? !!(h.propInicio || h.propFin) : h.propuestaH != null);
  const elegidas = lista.filter(h => conPropuesta(h) && !quitadas.has(clave(h)));
  const conAccion = tab === 'restante' || tab === 'hh' || tab === 'fechas';
  const esFechas = tab === 'fechas';
  const nCols = esFechas ? 11 : conAccion ? 13 : 11;

  const exportar = async () => {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const cab = ['Check', 'Year', 'SubC', 'Family', 'Activity ID', 'Activity Name', 'Package', 'Status', 'Original (d)', 'Remaining (d)', 'Physical %', 'Actual Start', 'Remaining Start', 'Early / Actual Finish', 'Total Float (d)', 'Detail', 'Proposed (d)', 'Related', 'M₃ first week', 'M₃ last week', 'M₃ weeks with progress', 'Proposed Actual Start', 'Proposed Actual Finish', 'M₃ progress outside actual dates'];
    const ws = wb.addWorksheet('Checks', { views: [{ state: 'frozen', ySplit: 1 }] });
    ws.addRow(cab);
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } }; });
    for (const h of vistos) ws.addRow([NOMBRE_CHEQUEO[h.tipo], anioDe(h) || null, h.subc, h.familia, h.cod, h.nombre, h.paquete, h.estado, h.orig, h.rem, h.fisico / 100, h.inicioReal, h.inicioRestante, h.finTemprano, h.holgura, h.detalle, h.propuestaH == null ? null : Math.round(h.propuestaH / h.hd * 10) / 10, h.otras.join(', '),
      h.m3Primera ?? null, h.m3Ultima ?? null, h.m3Semanas ?? null, h.propInicio ?? null, h.propFin ?? null, h.tipo === 'fechas' ? (h.fuera ? 'Yes' : 'No') : null]);
    ws.getColumn(11).numFmt = '0.00%';
    [30, 7, 14, 14, 16, 50, 12, 12, 10, 10, 9, 11, 11, 11, 10, 90, 10, 24, 12, 12, 10, 17, 17, 12].forEach((w, k) => { ws.getColumn(k + 1).width = w; });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cab.length } };
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a'); a.href = url; a.download = `T3_checks_${anio ? `${anio}_` : ''}${buscar ? 'search_' : ''}${new Date().toISOString().slice(0, 10)}.xlsx`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const th = 'px-2 py-1 text-left font-semibold text-[#5A6A74] bg-[#F5F8F9] sticky top-0 border-b border-[#D5DEE2] whitespace-nowrap';
  const td = 'px-2 py-1 border-b border-[#EEF2F3] whitespace-nowrap';
  return (
    <div className="fixed inset-0 z-[70] bg-black/30 flex items-center justify-center p-4" onClick={onCerrar}>
      <div id="p6-chequeo" className="bg-white rounded-xl shadow-2xl w-full max-w-[1300px] max-h-[90vh] flex flex-col text-xs text-[#14212A]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-[#D5DEE2]">
          <ShieldAlert className="w-4 h-4 text-[#312E81]" />
          <b className="text-sm">Checks</b>
          <span className="text-[#5A6A74]">{res.familias} equipment families (.D / .E / .F, without the «.D» WBS of items pending confirmation) · dates vs M₃ progress · {vistos.length} findings{anio ? ` in ${anio}` : ''}{buscar ? ` matching «${buscar}»` : ''}</span>
          {/* Filtro por año (decisión del 8-dic-2026) */}
          <div id="p6-chequeo-anio" className="ml-3 flex items-center gap-0.5 bg-[#F5F8F9] border border-[#D5DEE2] rounded-lg p-0.5" title="Year of each finding: for «Dates vs M₃ progress», the year of the M₃ week in question; for the others, the year of the actual or remaining start">
            {[[0, nBuscados] as [number, number], ...anios].map(([a, n]) => (
              <button key={a} data-chequeo-anio={a || 'todos'} onClick={() => setAnio(a)}
                className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer ${anio === a ? 'bg-[#312E81] text-white' : 'text-[#3A4A54] hover:bg-white'}`}>
                {a || 'All years'} <span className={anio === a ? 'text-white/70' : 'text-[#8A99A3]'}>{n}</span>
              </button>
            ))}
          </div>
          {/* Búsqueda por Activity ID o nombre: solo con Enter (decisión del 9-dic-2026) */}
          <div className="ml-3 flex items-center gap-1">
            <input id="p6-chequeo-buscar" value={borrador} onChange={e => setBorrador(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setBuscar(borrador.trim()); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setBorrador(buscar); } }}
              placeholder="Find Activity ID or Name (Enter)" title="Contains, not case-sensitive; several separated by commas = any. Press Enter to search, Esc to undo the typing"
              className={`w-56 px-2 py-1 border rounded-md outline-none focus:border-[#312E81] ${borrador.trim() !== buscar ? 'bg-amber-50 border-amber-400' : buscar ? 'bg-[#FFF8C5] border-[#D5DEE2]' : 'border-[#D5DEE2]'}`} />
            {buscar && (
              <button id="p6-chequeo-buscar-quitar" onClick={() => { setBuscar(''); setBorrador(''); }} className="p-1 hover:bg-[#F5F8F9] rounded cursor-pointer" title="Clear search"><X className="w-3.5 h-3.5" /></button>
            )}
          </div>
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
          {tab === 'fechas' && (
            <div id="p6-chequeo-fechas-modo" className="flex items-center gap-0.5 bg-white border border-[#D5DEE2] rounded-lg p-0.5 shrink-0">
              {([['fuera', 'M₃ progress outside the actual dates', nFuera, 'Contradiction: M₃ has progress before the Actual Start or after the Actual Finish (e.g. finished 04-May-26 with progress until the week of 26-Jul-26)'],
                ['amplias', 'Actual dates wider than progress', fechasTodas.length - nFuera, 'Started before its first M₃ progress or finished after its last one, with no progress outside the actual dates'],
                ['todas', 'All', fechasTodas.length, 'Both']] as const).map(([k, etq, n, tt]) => (
                <button key={k} data-fechas-modo={k} title={tt} onClick={() => setModoFechas(k)}
                  className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer whitespace-nowrap ${modoFechas === k ? 'bg-[#312E81] text-white' : 'text-[#3A4A54] hover:bg-[#EEF0FB]'}`}>
                  {etq} · {n}
                </button>
              ))}
            </div>
          )}
          <button onClick={() => setPlegados(new Set())} className="px-2 py-0.5 border border-[#D5DEE2] rounded bg-white hover:bg-[#EEF0FB] cursor-pointer">Expand all</button>
          <button onClick={() => setPlegados(new Set(grupos.map(([k]) => k)))} className="px-2 py-0.5 border border-[#D5DEE2] rounded bg-white hover:bg-[#EEF0FB] cursor-pointer">Collapse all</button>
        </div>
        <div className="mx-4 border border-[#D5DEE2] rounded-b-lg overflow-auto flex-1 min-h-[200px]">
          <table className="w-full border-collapse">
            <thead><tr>
              {conAccion && <th className={th}><input type="checkbox" checked={lista.some(conPropuesta) && lista.filter(conPropuesta).every(h => !quitadas.has(clave(h)))}
                onChange={e => setQuitadas(q => { const n = new Set(q); lista.filter(conPropuesta).forEach(h => (e.target.checked ? n.delete(clave(h)) : n.add(clave(h)))); return n; })} /></th>}
              <th className={th}>Activity ID</th><th className={th}>Activity Name</th><th className={th}>Status</th>
              {esFechas ? <>
                <th className={th}>Actual Start</th><th className={th}>Actual Finish</th>
                <th className={th} title="First and last week (Sunday) with progress in M₃ (cdo)">M₃ progress</th>
                <th className={th} title="Cut rule: 1st week + 1 day 08:00">Proposed Start</th><th className={th} title="Cut rule: last week + 4 days 16:00 (not after the Data Date)">Proposed Finish</th>
              </> : <>
                <th className={`${th} text-right`}>Orig. (d)</th><th className={`${th} text-right`}>Rem. (d)</th><th className={`${th} text-right`}>Phys. %</th>
                <th className={th}>Actual Start</th><th className={th}>Rem. Start</th><th className={th}>Early Finish</th><th className={`${th} text-right`}>TF (d)</th>
              </>}
              {conAccion && !esFechas && <th className={`${th} text-right`} title="Proposed Remaining Duration (Original if not started)">Proposed (d)</th>}
              <th className={th}>Detail</th>
            </tr></thead>
            <tbody>
              {grupos.map(([sub, hs]) => {
                const abierto = !plegados.has(sub);
                return (
                  <React.Fragment key={sub}>
                    <tr className="bg-[#EEF0FB] cursor-pointer select-none" onClick={() => setPlegados(p => { const n = new Set(p); if (n.has(sub)) n.delete(sub); else n.add(sub); return n; })}>
                      <td colSpan={nCols} className="px-2 py-1 border-b border-[#D5DEE2] font-bold text-[#312E81]">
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
                        {esFechas ? <>
                          <td className={`${td} ${h.propInicio ? 'text-[#B30000] font-semibold' : ''}`}>{h.inicioReal}</td>
                          <td className={`${td} ${h.propFin ? 'text-[#B30000] font-semibold' : ''}`}>{h.finReal}</td>
                          <td className={td} title={`${h.m3Semanas} week(s) with progress`}>{h.m3Primera} → {h.m3Ultima} <span className="text-[#8A99A3]">({h.m3Semanas} wk)</span></td>
                          <td className={`${td} font-bold text-[#312E81]`}>{h.propInicio ?? ''}</td>
                          <td className={`${td} font-bold text-[#312E81]`}>{h.propFin ?? ''}</td>
                        </> : <>
                        <td className={`${td} text-right`}>{h.orig}</td>
                        <td className={`${td} text-right font-semibold ${tab === 'restante' || tab === 'hh' ? 'text-[#B30000]' : ''}`}>{h.rem}</td>
                        <td className={`${td} text-right`}>{Number(h.fisico).toFixed(2)} %</td>
                        <td className={td}>{h.inicioReal}</td><td className={td}>{h.inicioRestante}</td><td className={td}>{h.finTemprano}</td>
                        <td className={`${td} text-right ${h.holgura != null && h.holgura < 0 ? 'text-[#B30000]' : ''}`}>{h.holgura ?? ''}</td>
                        </>}
                        {conAccion && !esFechas && <td className={`${td} text-right font-bold text-[#312E81]`}>{h.propuestaH == null ? '' : Math.round(h.propuestaH / h.hd * 10) / 10}</td>}
                        <td className={`${td} whitespace-normal min-w-[320px] text-[#3A4A54]`}>{h.detalle}</td>
                      </tr>
                    ))}
                  </React.Fragment>
                );
              })}
              {!lista.length && <tr><td colSpan={nCols} className="px-3 py-6 text-center text-[#5A6A74]">No findings of this type.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 flex items-center gap-2 border-t border-[#D5DEE2] mt-2">
          <span className="text-[#5A6A74]">Out of sequence / waiting / family order: fix the logic or the predecessor status in the activity panel (Relationships / Status).</span>
          <button onClick={exportar} className="ml-auto px-3 py-1.5 border border-[#D5DEE2] rounded-lg hover:bg-[#F5F8F9] cursor-pointer flex items-center gap-1"><Download className="w-3.5 h-3.5" /> Export Excel</button>
          {editable && esFechas && (
            <button id="p6-chequeo-aplicar-fechas" disabled={!elegidas.length}
              onClick={() => onAplicarFechas(elegidas.map(h => ({ i: h.i, inicio: h.propInicio ?? null, fin: h.propFin ?? null })))}
              className="px-3 py-1.5 rounded-lg bg-[#312E81] text-white font-bold cursor-pointer disabled:opacity-50"
              title="Set the proposed Actual Start / Actual Finish (cut rule) as unsaved changes and reschedule (F9). Review and press Save.">
              Apply {elegidas.length} dates + F9
            </button>
          )}
          {editable && conAccion && !esFechas && (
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
