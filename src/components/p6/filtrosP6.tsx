/**
 * Ventana «Filters» de T₃, como la de Primavera P6 (decisión del 8-dic-2026): lista de filtros (los del usuario y los
 * predeterminados) con una casilla «Select» cada uno, «All Activities», «Show activities that match: All selected
 * filters / Any selected filter» y los botones OK, Cancel, Apply, New…, Delete, Copy, Paste y Modify…. «New…» y
 * «Modify…» abren el editor del filtro: nombre y condiciones «Parameter · Is · Value» sobre cualquier campo del
 * catálogo de columnas (Activity ID, Activity Name, WBS Code, WBS Name, fechas, duraciones, campos de usuario…).
 */
import React from 'react';
import { X, Filter, Check, Ban, ListChecks, Plus, Trash2, Copy, ClipboardPaste, Pencil } from 'lucide-react';
import { ValorUdf } from './valorUdf';
import { SelectorWbs } from './selectorWbs';
import type { OpcionWbs } from '../../utils/p6/edicion';
import {
  FILTROS_DEF, ID_M3_ONLY, NOMBRE_OP, SEP_WBS, codigosWbs, conRango, opsDeCampo, esPredeterminado, sinValor, valorValido,
  type CondFiltro, type FiltroP6, type OpFiltro, type SeleccionFiltros, type TipoCampo,
} from '../../utils/p6/filtrosP6';

export interface CampoFiltro { id: string; titulo: string; grupo: string; tipo: TipoCampo }

/** Nombre de cada WBS por su código completo en minúsculas (para el resumen de las condiciones sobre WBS Code). */
type NombresWbs = Map<string, string>;
const resumenCond = (c: CondFiltro, campos: Map<string, CampoFiltro>, nombresWbs?: NombresWbs) => {
  const tit = `${campos.get(c.campo)?.titulo ?? c.campo} ${NOMBRE_OP[c.op]}`;
  if (c.campo === 'wbs' && !sinValor(c.op) && (c.op === 'bajo' || c.op === 'eq' || c.op === 'ne')) {
    const cs = codigosWbs(c.valor).map(x => { const nw = nombresWbs?.get(x.toLowerCase()); return nw ? `${x} (${nw})` : x; });
    return `${tit} ${cs.length > 1 ? `any of ${cs.join(', ')}` : cs[0] ?? ''}`;
  }
  return `${tit}${sinValor(c.op) ? '' : ` ${c.valor}${conRango(c.op) ? ` – ${c.valor2 ?? ''}` : ''}`}`;
};

/** Editor de un filtro (New… / Modify…). */
const EditorFiltro: React.FC<{
  inicial: FiltroP6; nombresUsados: Set<string>; campos: CampoFiltro[]; opcionesDe: (campo: string) => [string, number][];
  wbs?: OpcionWbs[];
  onOk: (f: FiltroP6) => void; onCancelar: () => void;
}> = ({ inicial, nombresUsados, campos, opcionesDe, wbs, onOk, onCancelar }) => {
  const wbsPorCodigo = React.useMemo(() => new Map((wbs ?? []).map(o => [o.codigo.toLowerCase(), o])), [wbs]);
  const [f, setF] = React.useState<FiltroP6>(() => ({ ...inicial, conds: inicial.conds.length ? inicial.conds.map(c => ({ ...c })) : [{ campo: '', op: 'eq', valor: '' }] }));
  const porId = React.useMemo(() => new Map(campos.map(c => [c.id, c])), [campos]);
  const grupos = React.useMemo(() => {
    const g = new Map<string, CampoFiltro[]>();
    for (const c of campos) g.set(c.grupo, [...(g.get(c.grupo) ?? []), c]);
    return [...g];
  }, [campos]);
  const poner = (k: number, cambio: Partial<CondFiltro>) => setF(x => ({ ...x, conds: x.conds.map((c, i) => (i === k ? { ...c, ...cambio } : c)) }));
  const nombre = f.nombre.trim();
  const repetido = nombre !== inicial.nombre.trim() && nombresUsados.has(nombre.toLowerCase());
  const malos = f.conds.map(c => {
    const t = porId.get(c.campo)?.tipo ?? 'texto';
    if (!c.campo) return true;
    if (sinValor(c.op)) return false;
    if (!c.valor.trim() || !valorValido(t, c.valor)) return true;
    return conRango(c.op) && (!(c.valor2 ?? '').trim() || !valorValido(t, c.valor2 ?? ''));
  });
  const ok = !!nombre && !repetido && f.conds.length > 0 && !malos.some(Boolean);
  const inp = 'h-6 border border-[#D5DEE2] rounded px-1 bg-white text-[11px]';
  return (
    <div className="fixed inset-0 z-[90] bg-black/20 flex items-center justify-center p-4" onClick={onCancelar}>
      <div id="p6-filtro-editor" className="bg-white rounded-lg shadow-2xl w-full max-w-[860px] max-h-[85vh] flex flex-col text-[11px] text-[#14212A]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-3 py-2 border-b border-[#D5DEE2] bg-[#F4F5FA] rounded-t-lg">
          <Filter className="w-4 h-4 text-[#312E81]" /><b className="text-[12px] text-[#1E1B4B]">Filter</b>
          <button onClick={onCancelar} className="ml-auto p-0.5 hover:bg-white rounded cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
        <div className="px-3 py-2 flex items-center gap-3 border-b border-[#EEF0F3] flex-wrap">
          <label className="flex items-center gap-1.5">
            <span className="font-semibold">Filter Name</span>
            <input id="p6-filtro-nombre" autoFocus value={f.nombre} onChange={e => setF(x => ({ ...x, nombre: e.target.value }))} className={`${inp} w-[260px] ${repetido || !nombre ? 'border-red-400' : ''}`} />
          </label>
          {repetido && <span className="text-red-600">A filter with this name already exists.</span>}
          <label className="flex items-center gap-1.5 ml-auto">
            <span className="font-semibold">Display all rows that satisfy</span>
            <select id="p6-filtro-modo" value={f.modo} onChange={e => setF(x => ({ ...x, modo: e.target.value as FiltroP6['modo'] }))} className={inp}>
              <option value="todas">All of the following</option>
              <option value="alguna">Any of the following</option>
            </select>
          </label>
        </div>
        <div className="flex-1 overflow-auto px-3 py-2">
          <table className="w-full border border-[#E2E6EA] border-collapse">
            <thead>
              <tr className="bg-[#F5F8F9] text-[#5A6A74]">
                <th className="text-left font-semibold px-1.5 py-1 border-b border-[#E2E6EA] w-[34%]">Parameter</th>
                <th className="text-left font-semibold px-1.5 py-1 border-b border-[#E2E6EA] w-[22%]">Is</th>
                <th className="text-left font-semibold px-1.5 py-1 border-b border-[#E2E6EA]">Value</th>
                <th className="text-left font-semibold px-1.5 py-1 border-b border-[#E2E6EA]">High Value</th>
                <th className="border-b border-[#E2E6EA] w-7" />
              </tr>
            </thead>
            <tbody>
              {f.conds.map((c, k) => {
                const campo = porId.get(c.campo);
                const tipo = campo?.tipo ?? 'texto';
                const ops = opsDeCampo(c.campo, tipo);
                const valorInp = (v: string, cambiar: (s: string) => void, segundo: boolean) => {
                  const mal = !sinValor(c.op) && (segundo ? conRango(c.op) : true) && (!v.trim() || !valorValido(tipo, v));
                  if (tipo === 'fecha') return <input type="date" value={v} onChange={e => cambiar(e.target.value)} className={`${inp} w-full ${mal ? 'border-red-400' : ''}`} />;
                  if (tipo === 'numero') return <input value={v} onChange={e => cambiar(e.target.value)} placeholder="Number…" className={`${inp} w-full text-right ${mal ? 'border-red-400' : ''}`} />;
                  // WBS Code (decisión del 16-dic-2026): el valor se elige en el árbol de la WBS, en orden, como en el panel de la actividad
                  if (c.campo === 'wbs' && wbs?.length && (c.op === 'bajo' || c.op === 'eq' || c.op === 'ne')) {
                    // Varias a la vez (decisión del 16-dic-2026): el valor guarda sus códigos completos separados por «; »
                    const ids = codigosWbs(v).map(x => wbsPorCodigo.get(x.toLowerCase())?.id).filter((x): x is string => !!x);
                    return <SelectorWbs opciones={wbs} actual="" editable prefijo="p6-filtro-wbs" vacio={v.trim() ? v : 'Choose one or more WBS…'}
                      ayuda="Click to check one or more WBS in the tree" pie="" etqActual="selected" onElegir={() => {}}
                      varios={{ ids, onCambiar: nuevos => cambiar(nuevos.map(id => wbs.find(w => w.id === id)?.codigo).filter(Boolean).join(SEP_WBS)) }}
                      clase={`${inp} w-full ${mal ? 'border-red-400' : ''}`} />;
                  }
                  return <ValorUdf valor={v} onCambiar={cambiar} opciones={c.campo ? opcionesDe(c.campo) : []} deshabilitado={!c.campo} />;
                };
                return (
                  <tr key={k} data-filtro-cond={k} className="border-b border-[#EEF0F3]">
                    <td className="px-1 py-1">
                      <select value={c.campo} data-filtro-campo onChange={e => {
                        const t = porId.get(e.target.value)?.tipo ?? 'texto';
                        const ops2 = opsDeCampo(e.target.value, t);
                        poner(k, { campo: e.target.value, valor: '', valor2: '', op: e.target.value === 'wbs' ? 'bajo' : ops2.includes(c.op) ? c.op : 'eq' });
                      }} className={`${inp} w-full ${!c.campo ? 'border-red-400' : ''}`}>
                        <option value="">Parameter…</option>
                        {grupos.map(([g, cs]) => <optgroup key={g} label={g}>{cs.map(x => <option key={x.id} value={x.id}>{x.titulo}</option>)}</optgroup>)}
                      </select>
                    </td>
                    <td className="px-1 py-1">
                      <select value={c.op} data-filtro-op onChange={e => poner(k, { op: e.target.value as OpFiltro })} className={`${inp} w-full`}>
                        {ops.map(o => <option key={o} value={o}>{NOMBRE_OP[o]}</option>)}
                      </select>
                    </td>
                    <td className="px-1 py-1" data-filtro-valor>{sinValor(c.op) ? null : valorInp(c.valor, s => poner(k, { valor: s }), false)}</td>
                    <td className="px-1 py-1">{conRango(c.op) ? valorInp(c.valor2 ?? '', s => poner(k, { valor2: s }), true) : null}</td>
                    <td className="px-1 py-1 text-center">
                      <button onClick={() => setF(x => ({ ...x, conds: x.conds.filter((_, i) => i !== k) }))} title="Delete this row" className="p-0.5 text-[#8A959C] hover:text-red-600 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <button id="p6-filtro-cond-add" onClick={() => setF(x => ({ ...x, conds: [...x.conds, { campo: '', op: 'eq', valor: '' }] }))}
            className="mt-1.5 h-6 px-2 border border-dashed border-[#C9CDEB] rounded text-[#312E81] hover:bg-[#F4F5FA] cursor-pointer flex items-center gap-1">
            <Plus className="w-3 h-3" /> Add
          </button>
          <div className="mt-2 text-[10px] text-[#8A959C]">Text is compared without case; dates by day; durations and floats in days. Values with commas or dots are both accepted (1,234.5 or 1234,5).</div>
        </div>
        <div className="flex items-center gap-2 px-3 py-2 border-t border-[#D5DEE2]">
          <button id="p6-filtro-editor-ok" disabled={!ok} onClick={() => onOk({ ...f, nombre })} className="ml-auto px-4 py-1.5 rounded bg-[#312E81] text-white font-semibold cursor-pointer disabled:opacity-40">OK</button>
          <button onClick={onCancelar} className="px-4 py-1.5 rounded border border-[#D5DEE2] hover:bg-[#F5F8F9] cursor-pointer">Cancel</button>
        </div>
      </div>
    </div>
  );
};

export const DialogoFiltros: React.FC<{
  filtros: FiltroP6[];
  seleccion: SeleccionFiltros;
  campos: CampoFiltro[];
  opcionesDe: (campo: string) => [string, number][];
  /** Solo el usuario con sesión guarda sus filtros (todos pueden: son preferencias propias). */
  onGuardarFiltros: (fs: FiltroP6[]) => Promise<void>;
  onAplicar: (s: SeleccionFiltros) => void;
  /** Cuántas actividades pasan la selección (para el pie). */
  contar: (s: SeleccionFiltros) => number;
  total: number;
  /** Aviso de filtros antiguos de un layout (status / User Defined) que se sustituyen al pulsar OK o Apply. */
  avisoAntiguo?: string;
  /** Sin el predeterminado «M₃ Only» (visor de T₃ del Cronograma: no tiene los rubros del Master). */
  sinM3Only?: boolean;
  /** WBS del XER en orden de árbol (`listaWbs`), para elegir el valor de «WBS Code» en el árbol. */
  wbs?: OpcionWbs[];
  onCerrar: () => void;
}> = ({ filtros, seleccion, campos, opcionesDe, onGuardarFiltros, onAplicar, contar, total, avisoAntiguo, sinM3Only = false, wbs, onCerrar }) => {
  const nombresWbs = React.useMemo<NombresWbs>(() => new Map((wbs ?? []).map(o => [o.codigo.toLowerCase(), o.nombre])), [wbs]);
  const inicial = React.useRef(seleccion);
  const aplicado = React.useRef(false);
  const [lista, setLista] = React.useState<FiltroP6[]>(filtros);
  const [sel, setSel] = React.useState<Set<string>>(() => new Set(seleccion.sel));
  const [modo, setModo] = React.useState<SeleccionFiltros['modo']>(seleccion.modo);
  const [todas, setTodas] = React.useState(seleccion.sel.length === 0);
  const [marcado, setMarcado] = React.useState<string | null>(null);
  const [editor, setEditor] = React.useState<{ original: string | null; f: FiltroP6 } | null>(null);
  const [portapapeles, setPortapapeles] = React.useState<FiltroP6 | null>(null);
  const [guardando, setGuardando] = React.useState(false);
  const porId = React.useMemo(() => new Map(campos.map(c => [c.id, c])), [campos]);
  const actual: SeleccionFiltros = { sel: todas ? [] : [...sel], modo };
  const n = React.useMemo(() => contar(actual), [contar, todas, sel, modo]); // eslint-disable-line react-hooks/exhaustive-deps

  const guardar = async (nueva: FiltroP6[]) => {
    setGuardando(true);
    try { await onGuardarFiltros(nueva); setLista(nueva); }
    catch (e) { alert(`The filters could not be saved: ${e instanceof Error ? e.message : String(e)}`); }
    finally { setGuardando(false); }
  };
  const nombresUsados = new Set([...lista.map(f => f.nombre.toLowerCase()), ...FILTROS_DEF.map(f => f.nombre.toLowerCase())]);
  const nombreLibre = (base: string) => { let s = base, k = 2; while (nombresUsados.has(s.toLowerCase())) s = `${base} (${k++})`; return s; };
  const alternar = (nombre: string) => {
    setTodas(false);
    setSel(prev => {
      const s = new Set(prev);
      if (s.has(nombre)) s.delete(nombre);
      else {
        // «M₃ Only» va solo: son los rubros del Master sin programación en T₃
        if (nombre === ID_M3_ONLY) s.clear(); else s.delete(ID_M3_ONLY);
        s.add(nombre);
      }
      return s;
    });
  };
  const deMarcado = marcado ? lista.find(f => f.nombre === marcado) ?? FILTROS_DEF.find(f => f.nombre === marcado) ?? null : null;
  const propio = !!marcado && !esPredeterminado(marcado);
  const modificar = () => { if (deMarcado && propio) setEditor({ original: deMarcado.nombre, f: deMarcado }); };
  const borrar = () => {
    if (!deMarcado || !propio) return;
    if (!confirm(`Delete the filter «${deMarcado.nombre}»?`)) return;
    guardar(lista.filter(f => f.nombre !== deMarcado.nombre));
    setSel(s => { const x = new Set(s); x.delete(deMarcado.nombre); return x; });
    setMarcado(null);
  };
  const pegar = () => {
    if (!portapapeles) return;
    const f = { ...portapapeles, nombre: nombreLibre(`${portapapeles.nombre} - Copy`), conds: portapapeles.conds.map(c => ({ ...c })) };
    guardar([...lista, f]);
    setMarcado(f.nombre);
  };
  const aplicar = () => { aplicado.current = true; onAplicar(actual); };

  const fila = (f: FiltroP6, def: boolean) => {
    const on = !todas && sel.has(f.nombre);
    const conds = f.conds.map(c => resumenCond(c, porId, nombresWbs)).join(f.modo === 'alguna' ? ' OR ' : ' AND ');
    return (
      <tr key={(def ? 'd:' : 'u:') + f.nombre} data-filtro={f.nombre} onClick={() => setMarcado(f.nombre)} onDoubleClick={() => { setMarcado(f.nombre); if (!def) setEditor({ original: f.nombre, f }); }}
        className={`cursor-pointer border-b border-[#EEF0F3] ${marcado === f.nombre ? 'bg-[#DCE3F5]' : 'hover:bg-[#F5F7FB]'}`}>
        <td className="pl-2 pr-1 py-[3px]">
          <div className="flex items-center gap-1.5 min-w-0">
            <Filter className={`w-3.5 h-3.5 shrink-0 ${def ? 'text-[#8A959C]' : 'text-[#2563EB]'}`} />
            <span className="truncate" title={f.conds.length ? `${f.nombre}: ${conds}` : f.nombre === ID_M3_ONLY ? 'Master items that are not yet activities in T₃' : f.nombre}>{f.nombre}</span>
            {def && <span className="ml-1 text-[9.5px] text-[#8A959C] shrink-0">Default</span>}
          </div>
        </td>
        <td className="text-center w-[62px] border-l border-[#E2E6EA]" onClick={e => e.stopPropagation()}>
          <input type="checkbox" data-filtro-sel={f.nombre} checked={on} onChange={() => alternar(f.nombre)} className="accent-[#312E81] cursor-pointer" />
        </td>
      </tr>
    );
  };
  const boton = (id: string, etq: string, icono: React.ReactNode, onClick: () => void, deshab = false, titulo?: string) => (
    <button id={id} onClick={onClick} disabled={deshab || guardando} title={titulo}
      className="w-full h-7 px-2 rounded border border-[#D5DEE2] bg-white hover:bg-[#F5F8F9] flex items-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-default">
      {icono}<span className="flex-1 text-center">{etq}</span>
    </button>
  );

  return (
    <div className="fixed inset-0 z-[80] bg-black/25 flex items-center justify-center p-4" onClick={onCerrar}>
      <div id="p6-filtros" className="bg-white rounded-lg shadow-2xl w-full max-w-[640px] h-[min(560px,90vh)] flex flex-col text-[11px] text-[#14212A]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-2 px-3 py-2 border-b border-[#D5DEE2] bg-[#F4F5FA] rounded-t-lg">
          <Filter className="w-4 h-4 text-[#312E81]" /><b className="text-[12px] text-[#1E1B4B]">Filters</b>
          <button onClick={onCerrar} className="ml-auto p-0.5 hover:bg-white rounded cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
        <div className="flex-1 min-h-0 flex gap-3 p-3">
          <div className="flex-1 min-w-0 flex flex-col gap-2">
            <div className="flex items-start gap-3">
              <label className="flex items-center gap-1.5 cursor-pointer mt-0.5">
                <input id="p6-filtros-todas" type="checkbox" checked={todas} onChange={e => setTodas(e.target.checked)} className="accent-[#312E81]" /> All Activities
              </label>
              <div className="ml-auto">
                <div className="text-[#5A6A74]">Show activities that match</div>
                <label className="flex items-center gap-1.5 cursor-pointer"><input type="radio" id="p6-filtros-modo-todas" name="p6modofiltros" checked={modo === 'todas'} onChange={() => setModo('todas')} className="accent-[#312E81]" /> All selected filters</label>
                <label className="flex items-center gap-1.5 cursor-pointer"><input type="radio" id="p6-filtros-modo-alguna" name="p6modofiltros" checked={modo === 'alguna'} onChange={() => setModo('alguna')} className="accent-[#312E81]" /> Any selected filter</label>
              </div>
            </div>
            <div className="flex-1 min-h-0 overflow-auto border border-[#C9CDEB] rounded">
              <table className="w-full border-collapse table-fixed">
                <thead className="sticky top-0 z-[1]">
                  <tr className="bg-[#ECEFF1] text-[#14212A]">
                    <th className="text-left font-semibold px-2 py-1 border-b border-[#C9CDEB]">Filter</th>
                    <th className="font-semibold py-1 border-b border-l border-[#C9CDEB] w-[62px]">Select</th>
                  </tr>
                </thead>
                <tbody>
                  <tr><td colSpan={2} className="px-2 pt-1.5 pb-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-[#8A959C] bg-[#FAFBFC]">User Defined · {lista.length}</td></tr>
                  {lista.length ? [...lista].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true })).map(f => fila(f, false))
                    : <tr><td colSpan={2} className="px-2 py-2 text-[#8A959C]">No filters yet: press «New…» to define one (e.g. Activity Name contains «bomba», WBS Name equals …).</td></tr>}
                  <tr><td colSpan={2} className="px-2 pt-2 pb-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-[#8A959C] bg-[#FAFBFC]">Default</td></tr>
                  {FILTROS_DEF.filter(f => !sinM3Only || f.nombre !== ID_M3_ONLY).map(f => fila(f, true))}
                </tbody>
              </table>
            </div>
            {deMarcado && deMarcado.conds.length > 0 && (
              <div className="text-[10.5px] text-[#5A6A74] truncate" title={deMarcado.conds.map(c => resumenCond(c, porId, nombresWbs)).join('\n')}>
                <b>{deMarcado.nombre}:</b> {deMarcado.conds.map(c => resumenCond(c, porId, nombresWbs)).join(deMarcado.modo === 'alguna' ? ' OR ' : ' AND ')}
              </div>
            )}
            {avisoAntiguo && <div className="text-[10.5px] text-[#C9701E]">{avisoAntiguo}</div>}
            <div id="p6-filtros-cuenta" className="text-[10.5px] text-[#5A6A74]">{n.toLocaleString('en-US')} of {total.toLocaleString('en-US')} activities match.</div>
          </div>
          <div className="w-[130px] shrink-0 flex flex-col gap-1.5">
            {boton('p6-filtros-ok', 'OK', <Check className="w-4 h-4 text-[#2B7F52]" />, () => { onAplicar(actual); onCerrar(); })}
            {boton('p6-filtros-cancelar', 'Cancel', <Ban className="w-4 h-4 text-red-600" />, () => { if (aplicado.current) onAplicar(inicial.current); onCerrar(); })}
            <div className="h-2" />
            {boton('p6-filtros-aplicar', 'Apply', <ListChecks className="w-4 h-4 text-[#312E81]" />, aplicar)}
            {boton('p6-filtros-nuevo', 'New…', <Plus className="w-4 h-4 text-[#2563EB]" />, () => setEditor({ original: null, f: { nombre: nombreLibre('New Filter'), modo: 'todas', conds: [] } }))}
            {boton('p6-filtros-borrar', 'Delete', <Trash2 className="w-4 h-4 text-[#5A6A74]" />, borrar, !propio, propio ? undefined : 'Select one of your filters')}
            {boton('p6-filtros-copiar', 'Copy', <Copy className="w-4 h-4 text-[#5A6A74]" />, () => deMarcado && setPortapapeles(deMarcado), !deMarcado || deMarcado.nombre === ID_M3_ONLY)}
            {boton('p6-filtros-pegar', 'Paste', <ClipboardPaste className="w-4 h-4 text-[#5A6A74]" />, pegar, !portapapeles, portapapeles ? `Paste a copy of «${portapapeles.nombre}»` : 'Copy a filter first')}
            <div className="h-2" />
            {boton('p6-filtros-modificar', 'Modify…', <Pencil className="w-4 h-4 text-[#5A6A74]" />, modificar, !propio, propio ? undefined : 'Default filters cannot be modified: Copy and Paste one to change it')}
          </div>
        </div>
      </div>
      {editor && (
        <div onClick={e => e.stopPropagation()}>
          <EditorFiltro inicial={editor.f} nombresUsados={nombresUsados} campos={campos} opcionesDe={opcionesDe} wbs={wbs}
            onCancelar={() => setEditor(null)}
            onOk={f => {
              const orig = editor.original;
              const nueva = orig == null ? [...lista, f] : lista.map(x => (x.nombre === orig ? f : x));
              guardar(nueva);
              if (orig != null && orig !== f.nombre) setSel(s => { if (!s.has(orig)) return s; const x = new Set(s); x.delete(orig); x.add(f.nombre); return x; });
              if (orig == null) { setTodas(false); setSel(s => new Set([...[...s].filter(x => x !== ID_M3_ONLY), f.nombre])); }
              setMarcado(f.nombre);
              setEditor(null);
            }} />
        </div>
      )}
    </div>
  );
};
