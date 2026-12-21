/**
 * Árbol plegable para elegir un WBS del XER (decisiones del 4, 5 y 16-dic-2026): lo usan el campo WBS del panel de la
 * actividad (mover la actividad) y el valor del parámetro «WBS Code» de la ventana Filters (filtrar «is under»).
 */
import React from 'react';
import type { OpcionWbs } from '../../utils/p6/edicion';

/**
 * Selector del WBS de la actividad (pestaña General; decisiones del 4 y 5-dic-2026): muestra el WBS actual con su
 * código dentro del proyecto (p. ej. «3.6») y, al admin, un árbol plegable con el código jerárquico de cada WBS
 * (se abre con los capítulos y la rama del WBS actual desplegada; ▸/▾ o ←/→ pliegan y despliegan, «+ all» / «− all»)
 * y búsqueda por código o nombre (lista plana con los ancestros de cada coincidencia). Se dibuja con posición fija
 * junto al campo (el panel tiene scroll y la recortaría).
 */
export const SelectorWbs: React.FC<{
  opciones: OpcionWbs[]; actual: string; editable: boolean; onElegir: (id: string) => void; clase: string;
  /** Prefijo de los id (botón, menú, búsqueda, + all / − all): `p6-act-wbs` en el panel, `p6-filtro-wbs` en Filters. */
  prefijo?: string;
  /** Texto del botón sin WBS elegido, ayuda del botón y del pie y etiqueta del elegido en la lista. */
  vacio?: string; ayuda?: string; pie?: string; etqActual?: string;
  /**
   * Varios a la vez (Filters, decisión del 16-dic-2026): casilla por WBS, clic o Enter la marca o desmarca sin cerrar
   * la lista, «Clear» y «Done»; `onElegir` no se usa.
   */
  varios?: { ids: string[]; onCambiar: (ids: string[]) => void };
}> = ({ opciones, actual: actualProp, editable, onElegir, clase, prefijo = 'p6-act-wbs', vacio = '—', ayuda = 'Click to move the activity to another WBS', pie = 'unsaved until «Save»', etqActual = 'current', varios }) => {
  const actual = varios ? varios.ids[0] ?? '' : actualProp;
  const elegidos = React.useMemo(() => new Set(varios ? varios.ids : actual ? [actual] : []), [varios, actual]);
  const [abierto, setAbierto] = React.useState(false);
  const [busca, setBusca] = React.useState('');
  const [pos, setPos] = React.useState<{ left: number; top?: number; bottom?: number; width: number }>({ left: 0, width: 460 });
  const [act, setAct] = React.useState(0);
  const [desplegados, setDesplegados] = React.useState<Set<string>>(new Set());
  const boton = React.useRef<HTMLButtonElement>(null);
  const lista = React.useRef<HTMLDivElement>(null);
  const caja = React.useRef<HTMLDivElement>(null);
  const porId = React.useMemo(() => new Map(opciones.map(o => [o.id, o])), [opciones]);
  const op = porId.get(actual);
  const texto = op ? `${op.rel} · ${op.nombre}` : vacio;
  const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const ancestros = React.useCallback((id: string) => {
    const out: string[] = [];
    for (let p = porId.get(id)?.padre; p; p = porId.get(p)?.padre) out.push(p);
    return out;
  }, [porId]);
  const q = norm(busca.trim());
  const visibles = React.useMemo(() => {
    if (q) {
      // Coincidencias por código (completo o del proyecto) o nombre, con sus ancestros para ver dónde están
      const si = new Set<string>();
      for (const o of opciones) if (norm(o.rel).startsWith(q) || norm(o.codigo).startsWith(q) || norm(o.nombre).includes(q)) { si.add(o.id); ancestros(o.id).forEach(a => si.add(a)); }
      return opciones.filter(o => si.has(o.id));
    }
    // Árbol: solo lo que tiene todos sus ancestros desplegados (la lista viene en orden de árbol)
    const out: OpcionWbs[] = [];
    let cortar = Infinity;
    for (const o of opciones) {
      if (o.nivel > cortar) continue;
      cortar = Infinity;
      out.push(o);
      if (o.hijos && !desplegados.has(o.id)) cortar = o.nivel;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opciones, q, desplegados, ancestros]);
  const coincide = (o: OpcionWbs) => !!q && (norm(o.rel).startsWith(q) || norm(o.codigo).startsWith(q) || norm(o.nombre).includes(q));
  React.useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => { if (!caja.current?.contains(e.target as Node) && !boton.current?.contains(e.target as Node)) setAbierto(false); };
    document.addEventListener('mousedown', fuera);
    return () => document.removeEventListener('mousedown', fuera);
  }, [abierto]);
  React.useEffect(() => { // al abrir, la lista se sitúa en el WBS actual
    if (!abierto) return;
    requestAnimationFrame(() => lista.current?.querySelector(`[data-wbs-opcion="${actual}"]`)?.scrollIntoView({ block: 'center' }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto]);
  const abrir = () => {
    const r = boton.current!.getBoundingClientRect();
    const width = Math.max(r.width, 480);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    setPos(r.top > window.innerHeight - r.bottom ? { left, bottom: window.innerHeight - r.top + 2, width } : { left, top: r.bottom + 2, width });
    setBusca('');
    // Raíz y rama del WBS actual desplegadas: se ven los capítulos (1, 2, 3…) y dónde está la actividad
    const d = new Set<string>(opciones.filter(o => o.nivel === 0).map(o => o.id));
    elegidos.forEach(id => ancestros(id).forEach(a => d.add(a)));
    setDesplegados(d);
    // Fila activa = el WBS actual en la lista que se verá
    let k = 0, cortar = Infinity, n = 0;
    for (const o of opciones) {
      if (o.nivel > cortar) continue;
      cortar = Infinity;
      if (o.id === actual) k = n;
      n++;
      if (o.hijos && !d.has(o.id)) cortar = o.nivel;
    }
    setAct(k);
    setAbierto(true);
  };
  const alternar = (id: string, abrirlo?: boolean) => setDesplegados(prev => {
    const n = new Set(prev);
    if (abrirlo ?? !n.has(id)) n.add(id); else n.delete(id);
    return n;
  });
  const elegir = (id: string) => {
    if (varios) { varios.onCambiar(elegidos.has(id) ? varios.ids.filter(x => x !== id) : [...varios.ids, id]); return; }
    setAbierto(false); if (id !== actual) onElegir(id);
  };
  // Texto del botón: el WBS elegido o, con varios, cuántos y sus códigos
  const lista2 = [...elegidos].map(id => porId.get(id)).filter((o): o is OpcionWbs => !!o);
  const boton2 = varios && lista2.length > 1
    ? <><b className="font-semibold">{lista2.length} WBS:</b> <span className="font-mono">{lista2.map(o => o.rel).join(', ')}</span></>
    : null;
  const titulo2 = varios && lista2.length > 1 ? lista2.map(o => `${o.codigo} · ${o.nombre}`).join('\n') : null;
  const verFila = (k: number) => requestAnimationFrame(() => lista.current?.children[k]?.scrollIntoView({ block: 'nearest' }));
  return (
    <>
      <button ref={boton} id={prefijo} type="button" disabled={!editable} onClick={() => (abierto ? setAbierto(false) : abrir())}
        title={editable ? `${titulo2 ?? (op ? `${op.codigo} · ${op.nombre}` : vacio)}\n${ayuda}` : texto}
        className={`${clase} !flex items-center gap-1 text-left ${editable ? 'cursor-pointer hover:border-[#3C7DE0]' : ''}`}>
        <span className={`truncate flex-1 ${op ? '' : 'text-[#8A959C]'}`}>{boton2 ?? (op ? <><b className="font-mono font-semibold">{op.rel}</b> · {op.nombre}</> : vacio)}</span>{editable && <span className="text-[9px] text-[#5A6A74]">▾</span>}
      </button>
      {abierto && (
        <div ref={caja} id={`${prefijo}-menu`} className="fixed z-[120] bg-white border border-[#A9A9A9] shadow-xl rounded-sm flex flex-col text-[11px]"
          style={{ left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width, maxHeight: 420 }}>
          <div className="flex items-center gap-1 m-1.5">
            <input autoFocus value={busca} placeholder="Find WBS by code (e.g. 3.6) or name…" id={`${prefijo}-buscar`}
              onChange={e => { setBusca(e.target.value); setAct(0); }}
              onKeyDown={e => {
                const o = visibles[act];
                if (e.key === 'Escape') setAbierto(false);
                else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  const k = Math.min(visibles.length - 1, Math.max(0, act + (e.key === 'ArrowDown' ? 1 : -1)));
                  setAct(k); verFila(k);
                } else if (!q && o && e.key === 'ArrowRight' && o.hijos) { e.preventDefault(); alternar(o.id, true); }
                else if (!q && o && e.key === 'ArrowLeft') {
                  e.preventDefault();
                  if (o.hijos && desplegados.has(o.id)) alternar(o.id, false);
                  else { const k = visibles.findIndex(v => v.id === o.padre); if (k >= 0) { setAct(k); verFila(k); } }
                } else if (e.key === 'Enter' && o) elegir(o.id);
              }}
              className="flex-1 h-[24px] border border-[#A9A9A9] px-1.5 outline-none focus:border-[#3C7DE0]" />
            {!q && <>
              <button type="button" id={`${prefijo}-abrir`} title="Expand all" onClick={() => setDesplegados(new Set(opciones.filter(o => o.hijos).map(o => o.id)))}
                className="h-[24px] px-1.5 border border-[#C3C3C3] bg-[#F4F4F4] hover:bg-white cursor-pointer">+ all</button>
              <button type="button" id={`${prefijo}-plegar`} title="Collapse to chapters" onClick={() => { setDesplegados(new Set(opciones.filter(o => o.nivel === 0).map(o => o.id))); setAct(0); }}
                className="h-[24px] px-1.5 border border-[#C3C3C3] bg-[#F4F4F4] hover:bg-white cursor-pointer">− all</button>
            </>}
          </div>
          <div ref={lista} className="overflow-auto flex-1 border-t border-[#E0E0E0]">
            {visibles.map((o, k) => {
              const abiertoNodo = !!q || desplegados.has(o.id);
              return (
                <div key={o.id} data-wbs-opcion={o.id} data-wbs-codigo={o.rel} onMouseDown={e => { e.preventDefault(); elegir(o.id); }} onMouseEnter={() => setAct(k)}
                  title={`${o.codigo} · ${o.nombre}${o.hijos ? ` · ${o.hijos} child WBS` : ''}`}
                  className={`flex items-center gap-1.5 h-[21px] pr-2 cursor-pointer border-b border-[#F2F2F2] ${k === act ? 'bg-[#EEF0FB]' : ''} ${elegidos.has(o.id) ? 'font-bold text-[#312E81]' : q && !coincide(o) ? 'text-[#8A949B]' : 'text-[#1A1A1A]'} ${o.nivel === 1 && !q ? 'bg-[#F7F8FC]' : ''}`}
                  style={{ paddingLeft: 4 + o.nivel * 12 }}>
                  {o.hijos && !q
                    ? <span data-wbs-alternar={o.id} onMouseDown={e => { e.preventDefault(); e.stopPropagation(); alternar(o.id); }}
                        className="w-3 shrink-0 text-center text-[9px] text-[#5A6A74] hover:text-[#312E81]">{abiertoNodo ? '▾' : '▸'}</span>
                    : <span className="w-3 shrink-0" />}
                  {varios && <input type="checkbox" readOnly tabIndex={-1} checked={elegidos.has(o.id)} data-wbs-check={o.id} className="accent-[#312E81] shrink-0 pointer-events-none" />}
                  <span className={`font-mono text-[10.5px] shrink-0 ${o.nivel <= 1 ? 'font-semibold' : ''}`}>{o.rel}</span>
                  <span className="truncate">{o.nombre}</span>
                  {elegidos.has(o.id) && <span className="ml-auto text-[9.5px] shrink-0">{etqActual}</span>}
                </div>
              );
            })}
            {!visibles.length && <div className="px-2 py-2 text-[#5A6A74]">No WBS matches.</div>}
          </div>
          <div className="px-2 py-1 border-t border-[#E0E0E0] text-[10px] text-[#5A6A74] flex items-center gap-2">
            <span className="truncate">{varios ? <b id={`${prefijo}-cuantos`} className="text-[#312E81]">{elegidos.size} selected · </b> : null}{q ? `${visibles.filter(coincide).length} matches` : `${visibles.length} shown of ${opciones.length} WBS`} · ↑/↓ · ←/→ collapse/expand · Enter {varios ? 'check' : 'choose'} · Esc{pie ? ` · ${pie}` : ''}</span>
            {varios && <>
              <button type="button" id={`${prefijo}-limpiar`} disabled={!elegidos.size} onClick={() => varios.onCambiar([])}
                className="ml-auto h-[20px] px-1.5 border border-[#C3C3C3] bg-[#F4F4F4] hover:bg-white cursor-pointer disabled:opacity-40">Clear</button>
              <button type="button" id={`${prefijo}-listo`} onClick={() => setAbierto(false)}
                className="h-[20px] px-2 rounded-sm bg-[#312E81] text-white font-semibold cursor-pointer">Done</button>
            </>}
          </div>
        </div>
      )}
    </>
  );
};
