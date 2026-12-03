/**
 * Campo de valor de una condición «User Defined» del cuadro Filter de T₃: texto libre con una lista compacta
 * de los valores existentes (más repetidos primero, con su nº de actividades), filas separadas por una línea
 * sutil. Sustituye al <datalist> del navegador, que no se puede estilar. La lista va en posición fija para que
 * el scroll del cuadro no la recorte.
 */
import React from 'react';
import { ChevronDown } from 'lucide-react';

export const ValorUdf: React.FC<{
  valor: string;
  onCambiar: (v: string) => void;
  opciones: [string, number][];
  deshabilitado?: boolean;
}> = ({ valor, onCambiar, opciones, deshabilitado }) => {
  const ref = React.useRef<HTMLInputElement>(null);
  const [pos, setPos] = React.useState<{ top: number; left: number; width: number } | null>(null);
  const [activo, setActivo] = React.useState(-1);
  // Mientras se escribe, la lista filtra por lo escrito; al abrirla de nuevo se ven todos los valores
  const [escribiendo, setEscribiendo] = React.useState(false);
  const q = escribiendo ? valor.trim().toLowerCase() : '';
  const lista = React.useMemo(() => (q ? opciones.filter(([x]) => x.toLowerCase().includes(q)) : opciones).slice(0, 200), [opciones, q]);
  const abrir = () => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setPos({ top: r.bottom + 2, left: r.left, width: Math.max(r.width, 190) });
    setActivo(-1);
    setEscribiendo(false);
  };
  const elegir = (x: string) => { onCambiar(x); setPos(null); };

  return (
    <div className="relative flex-1 min-w-0">
      <input ref={ref} value={valor} disabled={deshabilitado} placeholder={deshabilitado ? '' : 'Value…'} data-udf-valor
        onChange={e => { onCambiar(e.target.value); if (!pos) abrir(); setEscribiendo(true); setActivo(-1); }}
        onFocus={abrir} onClick={() => { if (!pos) abrir(); }} onBlur={() => setPos(null)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown') { e.preventDefault(); if (!pos) abrir(); setActivo(a => Math.min(lista.length - 1, a + 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActivo(a => Math.max(0, a - 1)); }
          else if (e.key === 'Enter' && pos && activo >= 0 && lista[activo]) { e.preventDefault(); elegir(lista[activo][0]); }
          else if (e.key === 'Escape') setPos(null);
        }}
        className="w-full h-6 border border-[#D5DEE2] rounded pl-1.5 pr-5 text-[11px] outline-none focus:border-[#8A8FC9] disabled:bg-[#F5F6F7]" />
      <ChevronDown className="w-3 h-3 text-[#7A8890] absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
      {pos && lista.length > 0 && (
        <div data-udf-valores style={{ top: pos.top, left: pos.left, width: pos.width }}
          className="fixed z-[70] max-h-[220px] overflow-y-auto bg-white border border-[#C9CDEB] rounded-md shadow-lg py-0.5 divide-y divide-[#EEF0F3]">
          {lista.map(([x, c], k) => (
            <button key={x} type="button" onMouseDown={e => { e.preventDefault(); elegir(x); }} onMouseEnter={() => setActivo(k)}
              className={`w-full flex items-center gap-2 px-2 h-[22px] text-left text-[11px] cursor-pointer ${k === activo ? 'bg-[#EEF0FB] text-[#312E81]' : x === valor ? 'text-[#312E81] font-semibold' : 'text-[#14212A]'}`}>
              <span className="truncate flex-1">{x || '(empty)'}</span>
              <span className="shrink-0 text-[10px] text-[#8A959C] tabular-nums">{c.toLocaleString('en-US')}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
