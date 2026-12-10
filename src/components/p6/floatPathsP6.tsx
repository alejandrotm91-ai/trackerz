/**
 * Ventana «Float Paths» de T₃ (decisión del 10-dic-2026; botón bajo Calendar en la barra derecha): las rutas de
 * holgura (Multiple Float Paths) que dejó la última programación en TASK.float_path / float_path_order, como el
 * layout de P6 agrupado por Float Path: a la izquierda la lista de rutas, a la derecha cada ruta con sus
 * actividades en el orden de la cadena (Float Path Order), su relación con la siguiente, dónde se une a una ruta
 * anterior y un Gantt con la fecha de datos. Solo consulta; las rutas se calculan con Schedule (F9).
 */
import React from 'react';
import { ChevronDown, ChevronRight, Download, Route, X } from 'lucide-react';
import { celda } from '../../utils/p6/xer';
import type { ModeloP6 } from '../../utils/p6/modelo';
import { aMinutos } from '../../utils/p6/calendario';
import { opcionesFloatPaths } from '../../utils/p6/edicion';

const MES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fFecha = (t: number | null) => {
  if (t == null) return '';
  const d = new Date(t * 60000);
  return `${String(d.getUTCDate()).padStart(2, '0')}-${MES[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`;
};
const ESTADO: Record<string, string> = { TK_NotStart: 'Not Started', TK_Active: 'In Progress', TK_Complete: 'Completed' };
const ANCHO_GANTT = 360;

interface ActFp {
  i: number; cod: string; nombre: string; estado: string; hito: boolean;
  orden: number; ini: number | null; fin: number | null; iniA: boolean; finA: boolean;
  /** Holguras en días (null si no tiene). */
  tf: number | null; ff: number | null;
  /** Relación con la siguiente de la ruta (tipo y desfase en días). */
  rel: string;
}
interface Ruta { k: number; acts: ActFp[]; tfMin: number | null; ini: number | null; fin: number | null; une: string }

export function rutasDeXer(m: ModeloP6): Ruta[] {
  const t = m.task, p = m.pred;
  const porK = new Map<number, ActFp[]>();
  t.filas.forEach((f, i) => {
    const k = Number(celda(t, f, 'float_path'));
    if (!k) return;
    const g = (c: string) => celda(t, f, c);
    const hd = m.calendarios.get(g('clndr_id'))?.horasDia || 8;
    const estado = g('status_code');
    const as = aMinutos(g('act_start_date')), af = aMinutos(g('act_end_date'));
    const d = (c: string) => (g(c) === '' || estado === 'TK_Complete' ? null : Math.round(Number(g(c)) / hd) || 0);
    const a: ActFp = {
      i, cod: g('task_code'), nombre: g('task_name'), estado, hito: g('task_type') === 'TT_Mile' || g('task_type') === 'TT_FinMile',
      orden: Number(g('float_path_order')) || 0,
      ini: estado !== 'TK_NotStart' && as != null ? as : aMinutos(g('early_start_date')),
      fin: estado === 'TK_Complete' && af != null ? af : aMinutos(g('early_end_date')),
      iniA: estado !== 'TK_NotStart' && as != null, finA: estado === 'TK_Complete' && af != null,
      tf: d('total_float_hr_cnt'), ff: d('free_float_hr_cnt'), rel: '',
    };
    (porK.get(k) ?? porK.set(k, []).get(k)!).push(a);
  });
  // Relaciones por par (predecesora → sucesora) y sucesoras de cada actividad
  const id = (i: number) => celda(t, t.filas[i], 'task_id');
  const rels = new Map<string, string>();
  const succs = new Map<string, string[]>();
  for (const f of p.filas) {
    const a = celda(p, f, 'pred_task_id'), b = celda(p, f, 'task_id');
    const lag = Number(celda(p, f, 'lag_hr_cnt')) || 0;
    const ia = m.porId.get(a);
    const hd = ia === undefined ? 8 : m.calendarios.get(celda(t, t.filas[ia], 'clndr_id'))?.horasDia || 8;
    const dl = Math.round(lag / hd);
    rels.set(`${a}>${b}`, `${celda(p, f, 'pred_type').replace('PR_', '')}${dl ? ` ${dl > 0 ? '+' : ''}${dl} d` : ''}`);
    (succs.get(a) ?? succs.set(a, []).get(a)!).push(b);
  }
  const rutaDe = (taskId: string) => { const i = m.porId.get(taskId); return i === undefined ? 0 : Number(celda(t, t.filas[i], 'float_path')) || 0; };
  return [...porK].sort((a, b) => a[0] - b[0]).map(([k, acts]) => {
    acts.sort((x, y) => x.orden - y.orden);
    acts.forEach((a, j) => { const s = acts[j + 1]; a.rel = s ? rels.get(`${id(a.i)}>${id(s.i)}`) ?? '' : ''; });
    // Dónde se une: la sucesora de la última que está en la ruta anterior de número más bajo
    const ult = acts[acts.length - 1];
    let une = '', kMin = Infinity;
    for (const s of succs.get(id(ult.i)) ?? []) {
      const ks = rutaDe(s);
      if (ks && ks < k && ks < kMin) { kMin = ks; const is = m.porId.get(s)!; une = `${celda(t, t.filas[is], 'task_code')} (path ${ks})${rels.get(`${id(ult.i)}>${s}`) ? ` · ${rels.get(`${id(ult.i)}>${s}`)}` : ''}`; }
    }
    const tfs = acts.map(a => a.tf).filter((x): x is number => x != null);
    const inis = acts.map(a => a.ini).filter((x): x is number => x != null), fins = acts.map(a => a.fin).filter((x): x is number => x != null);
    return { k, acts, tfMin: tfs.length ? Math.min(...tfs) : null, ini: inis.length ? Math.min(...inis) : null, fin: fins.length ? Math.max(...fins) : null, une };
  });
}

export const DialogoFloatPaths: React.FC<{ m: ModeloP6; version: number; onIr: (i: number) => void; onCerrar: () => void }> = ({ m, version, onIr, onCerrar }) => {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rutas = React.useMemo(() => rutasDeXer(m), [m, version]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const op = React.useMemo(() => opcionesFloatPaths(m), [m, version]);
  const [sel, setSel] = React.useState<number>(0); // 0 = todas
  const [cerradas, setCerradas] = React.useState<Set<number>>(new Set());
  const vistas = sel ? rutas.filter(r => r.k === sel) : rutas;
  const nAct = rutas.reduce((s, r) => s + r.acts.length, 0);

  // Escala del Gantt: de la primera a la última fecha de las rutas a la vista (con la fecha de datos)
  const escala = React.useMemo(() => {
    const ts = vistas.flatMap(r => [r.ini, r.fin]).filter((x): x is number => x != null);
    if (!ts.length) return null;
    const desde = Math.min(...ts, m.fechaDatos), hasta = Math.max(...ts, m.fechaDatos);
    const d0 = new Date(desde * 60000), d1 = new Date(hasta * 60000);
    const ini = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), 1) / 60000;
    const fin = Date.UTC(d1.getUTCFullYear(), d1.getUTCMonth() + 1, 1) / 60000;
    const meses: { t: number; etq: string }[] = [];
    for (let y = d0.getUTCFullYear(), mo = d0.getUTCMonth(); ; mo++) {
      if (mo > 11) { mo = 0; y++; }
      const tt = Date.UTC(y, mo, 1) / 60000;
      if (tt >= fin) break;
      meses.push({ t: tt, etq: mo === 0 || !meses.length ? `${MES[mo]} ${String(y).slice(2)}` : MES[mo] });
    }
    return { ini, fin, meses, x: (tt: number) => ((tt - ini) / (fin - ini)) * ANCHO_GANTT };
  }, [vistas, m.fechaDatos]);

  const exportar = async () => {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Float paths', { views: [{ state: 'frozen', ySplit: 1, xSplit: 3 }] });
    const cab = ['Float Path', 'Float Path Order', 'Activity ID', 'Activity Name', 'Status', 'Start', 'Finish', 'Total Float (d)', 'Free Float (d)', 'Relationship to next', 'Joins'];
    ws.addRow(cab);
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } }; });
    const fecha = (x: number | null) => (x == null ? null : new Date(x * 60000));
    for (const r of vistas) r.acts.forEach((a, j) => {
      const row = ws.addRow([r.k, a.orden, a.cod, a.nombre, ESTADO[a.estado] ?? a.estado, fecha(a.ini), fecha(a.fin), a.tf, a.ff, a.rel || null, j === r.acts.length - 1 ? r.une || null : null]);
      if (r.k === 1) row.getCell(1).font = { bold: true, color: { argb: 'FFB30000' } };
      if (a.tf != null && a.tf <= 0) row.getCell(8).font = { color: { argb: 'FFB30000' } };
    });
    ws.getColumn(6).numFmt = 'dd-mmm-yy'; ws.getColumn(7).numFmt = 'dd-mmm-yy';
    [10, 10, 18, 60, 12, 11, 11, 10, 10, 16, 28].forEach((w, k) => { ws.getColumn(k + 1).width = w; });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cab.length } };
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a'); a.href = url; a.download = `T3_float_paths_${sel ? `path${sel}_` : ''}${new Date().toISOString().slice(0, 10)}.xlsx`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const th = 'px-2 py-1 text-left font-semibold text-[#5A6A74] bg-[#F5F8F9] sticky top-0 z-10 border-b border-[#D5DEE2] whitespace-nowrap';
  const td = 'px-2 py-[3px] border-b border-[#EEF2F3] whitespace-nowrap';
  const dias = (x: number | null) => (x == null ? '' : String(x));
  return (
    <div className="fixed inset-0 z-[70] bg-black/30 flex items-center justify-center p-4" onClick={onCerrar}>
      <div id="p6-float-paths" className="bg-white rounded-xl shadow-2xl w-full max-w-[1500px] h-[88vh] flex flex-col text-xs text-[#14212A]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-[#D5DEE2]">
          <Route className="w-4 h-4 text-[#312E81]" />
          <b className="text-sm">Float Paths</b>
          <span className="text-[#5A6A74]">
            {rutas.length ? `${rutas.length} paths · ${nAct} activities` : 'No float paths'}
            {' · '}{op.activo ? `${op.modo === 'libre' ? 'Free Float' : 'Total Float'} · up to ${op.max} paths${op.final ? ` · ending ${(() => { const i = m.porId.get(op.final); return i === undefined ? op.final : celda(m.task, m.task.filas[i], 'task_code'); })()}` : ' · ending at the project finish'}` : 'calculation off'}
            {' · '}Data Date {fFecha(m.fechaDatos)}
          </span>
          <button id="p6-fp-exportar" onClick={exportar} disabled={!rutas.length}
            className="ml-auto flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#C9CDEB] text-[#312E81] font-semibold hover:bg-[#EEF0FB] cursor-pointer disabled:opacity-40">
            <Download className="w-3.5 h-3.5" /> Export Excel
          </button>
          <button onClick={onCerrar} className="p-1 hover:bg-[#F5F8F9] rounded cursor-pointer" title="Close"><X className="w-4 h-4" /></button>
        </div>
        {!rutas.length ? (
          <div className="p-6 text-[#5A6A74] leading-relaxed">
            This schedule has no float paths yet. Press <b>Schedule (F9)</b>, check <b>«Calculate multiple float paths»</b> (Total Float, 10 paths) and schedule; then <b>Save</b> to keep them in the XER.
          </div>
        ) : (
          <div className="flex flex-1 min-h-0">
            {/* Lista de rutas */}
            <div id="p6-fp-lista" className="w-[250px] shrink-0 overflow-auto border-r border-[#D5DEE2]">
              <table className="w-full border-collapse">
                <thead><tr><th className={th}>Path</th><th className={`${th} text-right`}>Act.</th><th className={`${th} text-right`}>TF (d)</th><th className={`${th} text-right`}>Finish</th></tr></thead>
                <tbody>
                  <tr data-fp-ruta="todas" onClick={() => setSel(0)} className={`cursor-pointer ${sel === 0 ? 'bg-[#EEF0FB] font-semibold' : 'hover:bg-[#F5F8F9]'}`}>
                    <td className={td}>All paths</td><td className={`${td} text-right`}>{nAct}</td><td className={td} /><td className={td} />
                  </tr>
                  {rutas.map(r => (
                    <tr key={r.k} data-fp-ruta={r.k} onClick={() => setSel(r.k)} className={`cursor-pointer ${sel === r.k ? 'bg-[#EEF0FB] font-semibold' : 'hover:bg-[#F5F8F9]'}`}>
                      <td className={`${td} ${r.k === 1 ? 'text-[#B30000] font-semibold' : ''}`}>Float Path {r.k}</td>
                      <td className={`${td} text-right`}>{r.acts.length}</td>
                      <td className={`${td} text-right ${r.tfMin != null && r.tfMin <= 0 ? 'text-[#B30000]' : ''}`}>{dias(r.tfMin)}</td>
                      <td className={`${td} text-right`}>{fFecha(r.fin)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Rutas con sus actividades y Gantt */}
            <div className="flex-1 min-w-0 flex flex-col">
              <div className="flex items-center gap-2 px-3 py-1.5 border-b border-[#EEF2F3] text-[#5A6A74]">
                <button id="p6-fp-abrir" onClick={() => setCerradas(new Set())} className="px-2 py-0.5 rounded border border-[#D5DEE2] hover:bg-[#F5F8F9] cursor-pointer">Expand all</button>
                <button id="p6-fp-plegar" onClick={() => setCerradas(new Set(rutas.map(r => r.k)))} className="px-2 py-0.5 rounded border border-[#D5DEE2] hover:bg-[#F5F8F9] cursor-pointer">Collapse all</button>
                <span className="ml-2">Each path from its first activity (order 1) to the one closest to the finish; the last one joins an earlier path. Click an Activity ID to go to it.</span>
              </div>
              <div id="p6-fp-tabla" className="flex-1 overflow-auto">
                <table className="border-collapse">
                  <thead>
                    <tr>
                      <th className={`${th} text-right`}>Order</th><th className={th}>Activity ID</th><th className={th}>Activity Name</th><th className={th}>Status</th>
                      <th className={`${th} text-right`}>Start</th><th className={`${th} text-right`}>Finish</th><th className={`${th} text-right`}>TF (d)</th><th className={`${th} text-right`}>FF (d)</th>
                      <th className={th}>To next</th>
                      <th className={`${th} p-0`} style={{ width: ANCHO_GANTT, minWidth: ANCHO_GANTT }}>
                        <div className="relative h-[20px]" style={{ width: ANCHO_GANTT }}>
                          {escala?.meses.map(mm => {
                            const x = escala.x(mm.t), w = ANCHO_GANTT / escala.meses.length;
                            return <span key={mm.t} className="absolute top-[3px] text-[9.5px] font-normal text-[#5A6A74] border-l border-[#D5DEE2] pl-0.5 overflow-hidden" style={{ left: x, width: w }}>{w >= 24 || mm.etq.includes(' ') ? mm.etq : ''}</span>;
                          })}
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {vistas.map(r => {
                      const abierta = !cerradas.has(r.k);
                      return (
                        <React.Fragment key={r.k}>
                          <tr data-fp-banda={r.k} className="bg-[#312E81] text-white cursor-pointer" onClick={() => setCerradas(s => { const n = new Set(s); if (n.has(r.k)) n.delete(r.k); else n.add(r.k); return n; })}>
                            <td colSpan={4} className="px-2 py-1 font-semibold whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">{abierta ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}Float Path {r.k}</span>
                              <span className="ml-2 font-normal text-white/75">({r.acts.length}){r.une ? ` · joins ${r.une}` : ' · ends here'}</span>
                            </td>
                            <td className="px-2 py-1 text-right whitespace-nowrap">{fFecha(r.ini)}</td>
                            <td className="px-2 py-1 text-right whitespace-nowrap">{fFecha(r.fin)}</td>
                            <td className={`px-2 py-1 text-right ${r.tfMin != null && r.tfMin <= 0 ? 'text-[#FFD2D2] font-semibold' : ''}`}>{dias(r.tfMin)}</td>
                            <td colSpan={2} />
                            <td className="p-0 relative" style={{ width: ANCHO_GANTT }}>
                              {escala && r.ini != null && r.fin != null && (
                                <div className="absolute top-1/2 h-[3px] -mt-[1.5px] bg-white" style={{ left: escala.x(r.ini), width: Math.max(2, escala.x(r.fin) - escala.x(r.ini)) }} />
                              )}
                            </td>
                          </tr>
                          {abierta && r.acts.map(a => {
                            const critica = a.tf != null && a.tf <= 0;
                            return (
                              <tr key={a.i} data-fp-act={a.cod} className="hover:bg-[#F7F8FC]">
                                <td className={`${td} text-right text-[#5A6A74]`}>{a.orden}</td>
                                <td className={td}><button onClick={() => onIr(a.i)} className="text-[#312E81] font-semibold hover:underline cursor-pointer" title="Go to the activity">{a.cod}</button></td>
                                <td className={`${td} max-w-[320px] truncate`} title={a.nombre}>{a.nombre}</td>
                                <td className={td}>{ESTADO[a.estado] ?? a.estado}</td>
                                <td className={`${td} text-right`}>{fFecha(a.ini)}{a.iniA ? ' A' : ''}</td>
                                <td className={`${td} text-right`}>{fFecha(a.fin)}{a.finA ? ' A' : ''}</td>
                                <td className={`${td} text-right ${critica ? 'text-[#B30000] font-semibold' : ''}`}>{dias(a.tf)}</td>
                                <td className={`${td} text-right`}>{dias(a.ff)}</td>
                                <td className={`${td} text-[#5A6A74]`}>{a.rel}</td>
                                <td className="p-0 border-b border-[#EEF2F3] relative" style={{ width: ANCHO_GANTT }}>
                                  {escala && <div className="absolute top-0 bottom-0 w-px bg-[#E11D48]" style={{ left: escala.x(m.fechaDatos) }} />}
                                  {escala && a.ini != null && a.fin != null && (a.hito ? (
                                    <div className="absolute top-1/2 w-[8px] h-[8px] -mt-[4px] -ml-[4px] rotate-45 bg-[#1A1A1A]" style={{ left: escala.x(a.fin) }} />
                                  ) : (() => {
                                    const x0 = escala.x(a.ini), x1 = escala.x(a.fin), xd = Math.min(Math.max(escala.x(m.fechaDatos), x0), x1);
                                    return (
                                      <>
                                        {a.estado === 'TK_Active' && xd > x0 && <div className="absolute top-1/2 h-[8px] -mt-[4px] bg-[#2B5FD9]" style={{ left: x0, width: xd - x0 }} />}
                                        <div className={`absolute top-1/2 h-[8px] -mt-[4px] ${critica ? 'bg-[#E11D2E]' : 'bg-[#2E9E3A]'}`}
                                          style={{ left: a.estado === 'TK_Active' ? xd : x0, width: Math.max(2, x1 - (a.estado === 'TK_Active' ? xd : x0)) }} />
                                      </>
                                    );
                                  })())}
                                </td>
                              </tr>
                            );
                          })}
                        </React.Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
