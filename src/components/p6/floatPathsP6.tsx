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
interface Ruta {
  k: number; acts: ActFp[]; tfMin: number | null; ini: number | null; fin: number | null; une: string;
  /** Holgura de la ruta (días): la Total Float más repetida de sus actividades no terminadas (empate: la menor). */
  tf: number | null;
  /** Clave estable para las fusiones manuales: Activity ID de su última actividad (la más cercana al fin). */
  clave: string;
}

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
    // La holgura de la ruta es la más repetida: una restricción vencida (p. ej. 13.2.E.Fin −139) no la cambia
    const cuenta = new Map<number, number>();
    for (const x of tfs) cuenta.set(x, (cuenta.get(x) ?? 0) + 1);
    let tf: number | null = null, n = 0;
    for (const [x, c] of cuenta) if (c > n || (c === n && x < tf!)) { tf = x; n = c; }
    return { k, acts, tfMin: tfs.length ? Math.min(...tfs) : null, ini: inis.length ? Math.min(...inis) : null, fin: fins.length ? Math.max(...fins) : null, une, tf, clave: ult.cod };
  });
}

/**
 * Agrupación de float paths (decisión del 10-dic-2026, a pedido del usuario: P6 no deja fusionar rutas). Las rutas que
 * en realidad son la misma (p. ej. todas las de la ruta más larga con TF −55 d, partidas solo porque la lógica tiene
 * ramas en paralelo) se fusionan para ver de verdad las rutas secundarias:
 * - automático: rutas con la misma holgura (`Ruta.tf`, ± tolerancia en días, encadenada desde la más crítica del grupo);
 * - a mano: «Merge selected» une los grupos elegidos y «Split selected» los separa en sus rutas (también del automático).
 * Las fusiones manuales se guardan por la clave de cada ruta (Activity ID de su última actividad), así siguen valiendo
 * tras otra F9 aunque cambie la numeración.
 */
export interface CfgGrupos { porTf: boolean; tol: number; uniones: string[][]; separadas: string[] }
export interface GrupoFp { id: string; n: number; rutas: Ruta[]; tf: number | null; tfMin: number | null; ini: number | null; fin: number | null; nAct: number }

export const CFG_GRUPOS_DEF: CfgGrupos = { porTf: true, tol: 0, uniones: [], separadas: [] };

export function agruparRutas(rutas: Ruta[], cfg: CfgGrupos): GrupoFp[] {
  const padre = rutas.map((_, j) => j);
  const raiz = (j: number): number => (padre[j] === j ? j : (padre[j] = raiz(padre[j])));
  const unir = (a: number, b: number) => { const x = raiz(a), y = raiz(b); if (x !== y) padre[Math.max(x, y)] = Math.min(x, y); };
  const sep = new Set(cfg.separadas);
  if (cfg.porTf) {
    const orden = rutas.map((r, j) => j).filter(j => rutas[j].tf != null && !sep.has(rutas[j].clave))
      .sort((a, b) => rutas[a].tf! - rutas[b].tf! || rutas[a].k - rutas[b].k);
    let base = -1;
    for (const j of orden) {
      if (base >= 0 && rutas[j].tf! - rutas[base].tf! <= Math.max(0, cfg.tol)) unir(base, j);
      else base = j;
    }
  }
  const porClave = new Map(rutas.map((r, j) => [r.clave, j]));
  for (const u of cfg.uniones) {
    const js = u.map(c => porClave.get(c)).filter((j): j is number => j != null);
    for (const j of js.slice(1)) unir(js[0], j);
  }
  const porRaiz = new Map<number, Ruta[]>();
  rutas.forEach((r, j) => { const x = raiz(j); (porRaiz.get(x) ?? porRaiz.set(x, []).get(x)!).push(r); });
  const min = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? Math.min(...v) : null; };
  const max = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null); return v.length ? Math.max(...v) : null; };
  return [...porRaiz.values()].map(rs => {
    const id = rs.map(r => r.k).sort((a, b) => a - b).join('-');
    // Dentro del grupo, las rutas por su inicio de menor a mayor (decisión del 10-dic-2026); empate: número de ruta
    rs.sort((a, b) => (a.ini ?? Infinity) - (b.ini ?? Infinity) || a.k - b.k);
    return { id, n: 0, rutas: rs, tf: min(rs.map(r => r.tf)), tfMin: min(rs.map(r => r.tfMin)), ini: min(rs.map(r => r.ini)), fin: max(rs.map(r => r.fin)), nAct: rs.reduce((s, r) => s + r.acts.length, 0) };
  }).sort((a, b) => (a.tf ?? Infinity) - (b.tf ?? Infinity) || Math.min(...a.rutas.map(r => r.k)) - Math.min(...b.rutas.map(r => r.k)))
    .map((g, j) => ({ ...g, n: j + 1 }));
}

/** «2, 4–11, 13» */
export const rangos = (desordenados: number[]) => {
  const ks = [...desordenados].sort((a, b) => a - b);
  const out: string[] = [];
  for (let j = 0; j < ks.length;) {
    let h = j;
    while (h + 1 < ks.length && ks[h + 1] === ks[h] + 1) h++;
    out.push(h > j ? `${ks[j]}–${ks[h]}` : String(ks[j]));
    j = h + 1;
  }
  return out.join(', ');
};

const leerCfg = (): CfgGrupos => {
  try { return { ...CFG_GRUPOS_DEF, ...(JSON.parse(localStorage.getItem('p6.floatPaths.grupos') || '{}') as Partial<CfgGrupos>) }; } catch { return CFG_GRUPOS_DEF; }
};

export const DialogoFloatPaths: React.FC<{ m: ModeloP6; version: number; onIr: (i: number) => void; onCerrar: () => void }> = ({ m, version, onIr, onCerrar }) => {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rutas = React.useMemo(() => rutasDeXer(m), [m, version]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const op = React.useMemo(() => opcionesFloatPaths(m), [m, version]);
  const [cfg, setCfgEstado] = React.useState<CfgGrupos>(leerCfg);
  const setCfg = (c: CfgGrupos) => { setCfgEstado(c); setMarcados(new Set()); try { localStorage.setItem('p6.floatPaths.grupos', JSON.stringify(c)); } catch { /* sin almacenamiento */ } };
  const grupos = React.useMemo(() => agruparRutas(rutas, cfg), [rutas, cfg]);
  const [sel, setSel] = React.useState<string>(''); // '' = todos
  const [marcados, setMarcados] = React.useState<Set<string>>(new Set());
  const [cerradas, setCerradas] = React.useState<Set<string>>(new Set());
  const vistos = sel ? grupos.filter(g => g.id === sel) : grupos;
  React.useEffect(() => { if (sel && !grupos.some(g => g.id === sel)) setSel(''); }, [grupos, sel]);
  const nAct = rutas.reduce((s, r) => s + r.acts.length, 0);
  const alternar = (k: string) => setCerradas(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const marcadosG = grupos.filter(g => marcados.has(g.id));
  const fusionar = () => {
    const claves = marcadosG.flatMap(g => g.rutas.map(r => r.clave));
    if (claves.length < 2) return;
    setCfg({ ...cfg, uniones: [...cfg.uniones, claves], separadas: cfg.separadas.filter(c => !claves.includes(c)) });
  };
  const separar = () => {
    const claves = new Set(marcadosG.flatMap(g => g.rutas.map(r => r.clave)));
    if (!claves.size) return;
    setCfg({ ...cfg, uniones: cfg.uniones.map(u => u.filter(c => !claves.has(c))).filter(u => u.length > 1), separadas: [...new Set([...cfg.separadas, ...claves])] });
  };
  const hayManual = cfg.uniones.length > 0 || cfg.separadas.length > 0;

  // Escala del Gantt: de la primera a la última fecha de lo que está a la vista (con la fecha de datos)
  const escala = React.useMemo(() => {
    const ts = vistos.flatMap(g => [g.ini, g.fin]).filter((x): x is number => x != null);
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
  }, [vistos, m.fechaDatos]);

  const exportar = async () => {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Float paths', { views: [{ state: 'frozen', ySplit: 1, xSplit: 5 }] });
    const cab = ['Group', 'Group float (d)', 'Float Path', 'Path float (d)', 'Float Path Order', 'Activity ID', 'Activity Name', 'Status', 'Start', 'Finish', 'Total Float (d)', 'Free Float (d)', 'Relationship to next', 'Joins'];
    ws.addRow(cab);
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } }; });
    const fecha = (x: number | null) => (x == null ? null : new Date(x * 60000));
    for (const g of vistos) for (const r of g.rutas) r.acts.forEach((a, j) => {
      const row = ws.addRow([g.n, g.tf, r.k, r.tf, a.orden, a.cod, a.nombre, ESTADO[a.estado] ?? a.estado, fecha(a.ini), fecha(a.fin), a.tf, a.ff, a.rel || null, j === r.acts.length - 1 ? r.une || null : null]);
      if (g.n === 1) row.getCell(1).font = { bold: true, color: { argb: 'FFB30000' } };
      if (a.tf != null && a.tf <= 0) row.getCell(11).font = { color: { argb: 'FFB30000' } };
    });
    ws.getColumn(9).numFmt = 'dd-mmm-yy'; ws.getColumn(10).numFmt = 'dd-mmm-yy';
    [8, 10, 10, 10, 10, 18, 60, 12, 11, 11, 10, 10, 16, 28].forEach((w, k) => { ws.getColumn(k + 1).width = w; });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cab.length } };
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a'); a.href = url; a.download = `T3_float_paths_${sel ? `group${vistos[0]?.n ?? ''}_` : ''}${new Date().toISOString().slice(0, 10)}.xlsx`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const th = 'px-2 py-1 text-left font-semibold text-[#5A6A74] bg-[#F5F8F9] sticky top-0 z-10 border-b border-[#D5DEE2] whitespace-nowrap';
  const td = 'px-2 py-[3px] border-b border-[#EEF2F3] whitespace-nowrap';
  const dias = (x: number | null) => (x == null ? '' : String(x));
  const rojo = (x: number | null) => (x != null && x <= 0 ? 'text-[#B30000]' : '');
  const barra = (ini: number | null, fin: number | null, color: string) => (escala && ini != null && fin != null
    ? <div className={`absolute top-1/2 h-[3px] -mt-[1.5px] ${color}`} style={{ left: escala.x(ini), width: Math.max(2, escala.x(fin) - escala.x(ini)) }} /> : null);

  const filasRuta = (r: Ruta) => r.acts.map(a => {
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
            const enCurso = a.estado === 'TK_Active', terminada = a.estado === 'TK_Complete';
            return (
              <>
                {(enCurso && xd > x0) && <div className="absolute top-1/2 h-[8px] -mt-[4px] bg-[#2B5FD9]" style={{ left: x0, width: xd - x0 }} />}
                <div className={`absolute top-1/2 h-[8px] -mt-[4px] ${terminada ? 'bg-[#2B5FD9]' : critica ? 'bg-[#E11D2E]' : 'bg-[#2E9E3A]'}`}
                  style={{ left: enCurso ? xd : x0, width: Math.max(2, x1 - (enCurso ? xd : x0)) }} />
              </>
            );
          })())}
        </td>
      </tr>
    );
  });

  return (
    <div className="fixed inset-0 z-[70] bg-black/30 flex items-center justify-center p-4" onClick={onCerrar}>
      <div id="p6-float-paths" className="bg-white rounded-xl shadow-2xl w-full max-w-[1560px] h-[88vh] flex flex-col text-xs text-[#14212A]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-4 py-2.5 border-b border-[#D5DEE2]">
          <Route className="w-4 h-4 text-[#312E81]" />
          <b className="text-sm">Float Paths</b>
          <span className="text-[#5A6A74]">
            {rutas.length ? `${rutas.length} paths in ${grupos.length} groups · ${nAct} activities` : 'No float paths'}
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
            {/* Grupos de rutas */}
            <div className="w-[330px] shrink-0 flex flex-col border-r border-[#D5DEE2]">
              <div id="p6-fp-agrupar" className="px-2.5 py-2 border-b border-[#D5DEE2] bg-[#FAFBFD] flex flex-col gap-1.5">
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 font-semibold text-[#312E81]" title="Paths with the same float (the most common Total Float of their activities) are the same path split by parallel logic: merge them to see the real secondary paths">
                    <input id="p6-fp-por-tf" type="checkbox" checked={cfg.porTf} onChange={e => setCfg({ ...cfg, porTf: e.target.checked })} /> Merge paths with the same float
                  </label>
                  <label className={`ml-auto flex items-center gap-1 ${cfg.porTf ? '' : 'opacity-40'}`} title="Paths whose float differs by at most this many days from the most critical path of the group are merged">
                    ±<input id="p6-fp-tol" type="number" min={0} max={365} value={cfg.tol} disabled={!cfg.porTf}
                      onChange={e => setCfg({ ...cfg, tol: Math.max(0, Math.min(365, Math.round(Number(e.target.value) || 0))) })}
                      className="h-[20px] w-[42px] border border-[#C9CDEB] rounded px-1 text-right" /> d
                  </label>
                </div>
                <div className="flex items-center gap-1.5">
                  <button id="p6-fp-fusionar" onClick={fusionar} disabled={marcadosG.length < 2}
                    className="px-2 py-0.5 rounded border border-[#C9CDEB] bg-white text-[#312E81] font-semibold hover:bg-[#EEF0FB] cursor-pointer disabled:opacity-40" title="Merge the checked groups into one">Merge selected</button>
                  <button id="p6-fp-separar" onClick={separar} disabled={!marcadosG.some(g => g.rutas.length > 1)}
                    className="px-2 py-0.5 rounded border border-[#C9CDEB] bg-white text-[#312E81] font-semibold hover:bg-[#EEF0FB] cursor-pointer disabled:opacity-40" title="Split the checked groups into their float paths (also out of the automatic merge)">Split selected</button>
                  <button id="p6-fp-reset" onClick={() => setCfg({ ...cfg, uniones: [], separadas: [] })} disabled={!hayManual}
                    className="ml-auto px-2 py-0.5 rounded border border-[#D5DEE2] bg-white text-[#5A6A74] hover:bg-[#F5F8F9] cursor-pointer disabled:opacity-40" title="Remove the manual merges and splits">Reset</button>
                </div>
              </div>
              <div id="p6-fp-lista" className="flex-1 overflow-auto">
                <table className="w-full border-collapse">
                  <thead><tr><th className={th} /><th className={th}>Group · paths</th><th className={`${th} text-right`}>Act.</th><th className={`${th} text-right`}>Float</th><th className={`${th} text-right`}>Finish</th></tr></thead>
                  <tbody>
                    <tr data-fp-ruta="todas" onClick={() => setSel('')} className={`cursor-pointer ${sel === '' ? 'bg-[#EEF0FB] font-semibold' : 'hover:bg-[#F5F8F9]'}`}>
                      <td className={td} /><td className={td}>All groups</td><td className={`${td} text-right`}>{nAct}</td><td className={td} /><td className={td} />
                    </tr>
                    {grupos.map(g => (
                      <tr key={g.id} data-fp-grupo={g.n} data-fp-rutas={g.rutas.map(r => r.k).join(',')} onClick={() => setSel(g.id)}
                        className={`cursor-pointer ${sel === g.id ? 'bg-[#EEF0FB] font-semibold' : 'hover:bg-[#F5F8F9]'}`}>
                        <td className={`${td} w-[22px]`} onClick={e => e.stopPropagation()}>
                          <input type="checkbox" data-fp-check={g.n} checked={marcados.has(g.id)}
                            onChange={() => setMarcados(s => { const n = new Set(s); if (n.has(g.id)) n.delete(g.id); else n.add(g.id); return n; })} />
                        </td>
                        <td className={`${td} max-w-[150px] truncate`} title={`Float paths ${rangos(g.rutas.map(r => r.k))}`}>
                          <span className={g.n === 1 ? 'text-[#B30000] font-semibold' : ''}>Group {g.n}</span>
                          <span className="text-[#5A6A74] font-normal"> · {g.rutas.length > 1 ? 'paths' : 'path'} {rangos(g.rutas.map(r => r.k))}</span>
                        </td>
                        <td className={`${td} text-right`}>{g.nAct}</td>
                        <td className={`${td} text-right ${rojo(g.tf)}`}>{dias(g.tf)}</td>
                        <td className={`${td} text-right`}>{fFecha(g.fin)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            {/* Grupos con sus rutas y actividades */}
            <div className="flex-1 min-w-0 flex flex-col">
              <div className="flex items-center gap-2 px-3 py-1.5 border-b border-[#EEF2F3] text-[#5A6A74]">
                <button id="p6-fp-abrir" onClick={() => setCerradas(new Set())} className="px-2 py-0.5 rounded border border-[#D5DEE2] hover:bg-[#F5F8F9] cursor-pointer">Expand all</button>
                <button id="p6-fp-plegar" onClick={() => setCerradas(new Set(grupos.map(g => `g:${g.id}`)))} className="px-2 py-0.5 rounded border border-[#D5DEE2] hover:bg-[#F5F8F9] cursor-pointer">Collapse all</button>
                <span className="ml-2">Group float = the most common Total Float of its activities. Each path from its first activity (order 1) to the one closest to the finish. Click an Activity ID to go to it.</span>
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
                    {vistos.map(g => {
                      const abierto = !cerradas.has(`g:${g.id}`);
                      const una = g.rutas.length === 1 ? g.rutas[0] : null;
                      return (
                        <React.Fragment key={g.id}>
                          <tr data-fp-banda={g.n} className="bg-[#312E81] text-white cursor-pointer" onClick={() => alternar(`g:${g.id}`)}>
                            <td colSpan={4} className="px-2 py-1 font-semibold whitespace-nowrap">
                              <span className="inline-flex items-center gap-1">{abierto ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}Group {g.n}</span>
                              <span className="ml-2 font-normal text-white/80">
                                · float {dias(g.tf)} d · {una ? `Float Path ${una.k}` : `Float Paths ${rangos(g.rutas.map(r => r.k))}`} ({g.nAct})
                                {una ? (una.une ? ` · joins ${una.une}` : ' · ends here') : ''}
                              </span>
                            </td>
                            <td className="px-2 py-1 text-right whitespace-nowrap">{fFecha(g.ini)}</td>
                            <td className="px-2 py-1 text-right whitespace-nowrap">{fFecha(g.fin)}</td>
                            <td className={`px-2 py-1 text-right ${g.tfMin != null && g.tfMin <= 0 ? 'text-[#FFD2D2] font-semibold' : ''}`} title="Worst Total Float of the group">{dias(g.tfMin)}</td>
                            <td colSpan={2} />
                            <td className="p-0 relative" style={{ width: ANCHO_GANTT }}>{barra(g.ini, g.fin, 'bg-white')}</td>
                          </tr>
                          {abierto && (una ? filasRuta(una) : g.rutas.map(r => {
                            const rAbierta = !cerradas.has(`r:${r.k}`);
                            return (
                              <React.Fragment key={r.k}>
                                <tr data-fp-subruta={r.k} className="bg-[#E3E5F6] text-[#1E1B4B] cursor-pointer" onClick={() => alternar(`r:${r.k}`)}>
                                  <td colSpan={4} className="pl-5 pr-2 py-[3px] font-semibold whitespace-nowrap">
                                    <span className="inline-flex items-center gap-1">{rAbierta ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}Float Path {r.k}</span>
                                    <span className="ml-2 font-normal text-[#5B63B7]">· float {dias(r.tf)} d ({r.acts.length}){r.une ? ` · joins ${r.une}` : ' · ends here'}</span>
                                  </td>
                                  <td className="px-2 py-[3px] text-right whitespace-nowrap">{fFecha(r.ini)}</td>
                                  <td className="px-2 py-[3px] text-right whitespace-nowrap">{fFecha(r.fin)}</td>
                                  <td className={`px-2 py-[3px] text-right ${rojo(r.tfMin)}`}>{dias(r.tfMin)}</td>
                                  <td colSpan={2} />
                                  <td className="p-0 relative" style={{ width: ANCHO_GANTT }}>{barra(r.ini, r.fin, 'bg-[#312E81]')}</td>
                                </tr>
                                {rAbierta && filasRuta(r)}
                              </React.Fragment>
                            );
                          }))}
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
