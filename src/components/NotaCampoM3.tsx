/**
 * Ventanita de notas de campo de M₃ (decisión del 3-dic-2026): se abre al hacer clic en la descripción de una partida,
 * junto al clic. El anotador elige el status que ve en obra (In Progress / Completed / No se ejecutará), la cantidad de obra y un
 * comentario; abajo, las notas anteriores de esa partida (borrar: el autor o el admin; «Atendida»: solo el admin).
 */
import React from 'react';
import { CheckCircle2, Loader2, StickyNote, Trash2, X } from 'lucide-react';
import { ESTADOS_NOTA, COLOR_ESTADO_NOTA, type EstadoNota, type NotaCampo, type NotaNueva } from '../utils/notasCampo';

export interface PartidaNota {
  clave: string; activityId: string; idOrig: string; wbs: string; descripcion: string; unidad: string;
  cantPresup: number | null; cantAcum: number | null; statusP6: string;
}

const num = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? '—' : v.toLocaleString('es-ES', { maximumFractionDigits: 2 }));
const fecha = (s: string) => { const d = new Date(s); return isNaN(d.getTime()) ? s : d.toLocaleString('es-ES', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' }); };

export const NotaCampoPopup: React.FC<{
  partida: PartidaNota; x: number; y: number; notas: NotaCampo[];
  usuario: { username: string; role: string } | null;
  onGuardar: (n: NotaNueva) => Promise<void>; onBorrar: (id: string) => Promise<void>; onAtendida: (id: string, v: boolean) => Promise<void>;
  onCerrar: () => void;
}> = ({ partida, x, y, notas, usuario, onGuardar, onBorrar, onAtendida, onCerrar }) => {
  const [estado, setEstado] = React.useState<EstadoNota>('In Progress');
  const [cant, setCant] = React.useState('');
  const [coment, setComent] = React.useState('');
  const [ocupado, setOcupado] = React.useState(false);
  const [error, setError] = React.useState('');
  const caja = React.useRef<HTMLDivElement>(null);
  const [pos, setPos] = React.useState({ left: x + 8, top: y + 8 });
  // Junto al clic, sin salirse de la ventana
  React.useLayoutEffect(() => {
    const el = caja.current; if (!el) return;
    const w = el.offsetWidth, h = el.offsetHeight;
    setPos({ left: Math.max(8, Math.min(x + 8, window.innerWidth - w - 8)), top: Math.max(8, Math.min(y + 8, window.innerHeight - h - 8)) });
  }, [x, y, notas.length]);
  React.useEffect(() => {
    const fuera = (e: MouseEvent) => { if (caja.current && !caja.current.contains(e.target as Node)) onCerrar(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onCerrar(); };
    const t = setTimeout(() => document.addEventListener('mousedown', fuera), 0);
    window.addEventListener('keydown', esc);
    return () => { clearTimeout(t); document.removeEventListener('mousedown', fuera); window.removeEventListener('keydown', esc); };
  }, [onCerrar]);
  const cantNum = cant.trim() === '' ? null : Number(cant.replace(/\./g, '').replace(',', '.'));
  const cantMala = cant.trim() !== '' && !Number.isFinite(cantNum);
  const guardar = async () => {
    if (cantMala || ocupado) return;
    setOcupado(true); setError('');
    try {
      await onGuardar({ clave: partida.clave, estado, cantidad: cantNum, activityId: partida.activityId, idOrig: partida.idOrig, wbs: partida.wbs, descripcion: partida.descripcion, unidad: partida.unidad, comentario: coment.trim() });
      setCant(''); setComent('');
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setOcupado(false); }
  };
  const esAdmin = usuario?.role === 'admin';
  return (
    <div ref={caja} id="m3-nota-campo" className="fixed z-[90] w-[340px] bg-white border border-[#D5DEE2] rounded-xl shadow-2xl text-[11.5px] text-[#14212A] font-sans" style={pos}
      onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
      <div className="flex items-start gap-2 px-3 py-2 border-b border-[#EEF2F3] bg-[#FFF8E1] rounded-t-xl">
        <StickyNote className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <div className="min-w-0 flex-1">
          <div className="font-bold">Nota de campo</div>
          <div className="text-[10.5px] text-[#5A6A74] truncate" title={partida.descripcion}>{partida.activityId || partida.wbs} · {partida.descripcion}</div>
          <div className="text-[10px] text-[#5A6A74]">Presup. {num(partida.cantPresup)} {partida.unidad} · Acum. {num(partida.cantAcum)} {partida.unidad}{partida.statusP6 ? ` · ${partida.statusP6}` : ''}</div>
        </div>
        <button onClick={onCerrar} className="p-0.5 rounded hover:bg-white cursor-pointer" title="Cerrar (Esc)"><X className="w-3.5 h-3.5" /></button>
      </div>
      <div className="p-3 flex flex-col gap-2">
        <div className="flex gap-1.5">
          {ESTADOS_NOTA.map(e => (
            <button key={e} id={`m3-nota-${e === 'Completed' ? 'completed' : e === 'In Progress' ? 'progress' : 'no-ejecuta'}`} onClick={() => setEstado(e)}
              className={`flex-1 px-1.5 py-1.5 rounded-lg border font-semibold cursor-pointer whitespace-nowrap ${estado === e ? (e === 'Completed' ? 'bg-emerald-600 border-emerald-600 text-white' : e === 'In Progress' ? 'bg-amber-500 border-amber-500 text-white' : 'bg-slate-600 border-slate-600 text-white') : 'bg-white border-[#D5DEE2] text-[#5A6A74] hover:bg-[#F5F8F9]'}`}>
              {e}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2">
          <span className="w-[92px] text-[#5A6A74]">Cantidad de obra</span>
          <input id="m3-nota-cantidad" inputMode="decimal" value={cant} onChange={e => setCant(e.target.value)} placeholder="0"
            className={`flex-1 border rounded px-2 py-1 text-right outline-none ${cantMala ? 'border-red-400 bg-red-50' : 'border-[#D5DEE2] focus:border-indigo-500'}`} />
          <span className="w-8 text-[#5A6A74]">{partida.unidad}</span>
        </label>
        <textarea id="m3-nota-comentario" value={coment} onChange={e => setComent(e.target.value)} rows={2} placeholder={estado === 'No se ejecutará' ? 'Motivo (cambio del Ingeniero, eliminada, otra partida…)' : 'Comentario (frente, avance observado, pendiente…)'}
          className="border border-[#D5DEE2] rounded px-2 py-1 outline-none focus:border-indigo-500 resize-none" />
        {error && <div className="text-red-600">{error}</div>}
        <button id="m3-nota-guardar" disabled={cantMala || ocupado} onClick={guardar}
          className="px-3 py-1.5 rounded-lg bg-[#312E81] text-white font-bold cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5">
          {ocupado && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Guardar nota
        </button>
      </div>
      {notas.length > 0 && (
        <div className="border-t border-[#EEF2F3] max-h-[200px] overflow-auto">
          {notas.map(n => (
            <div key={n.id} className={`px-3 py-1.5 border-b border-[#F3F5F6] ${n.atendida ? 'opacity-60' : ''}`}>
              <div className="flex items-center gap-1.5">
                <span className={`px-1.5 rounded text-[10px] font-bold ${COLOR_ESTADO_NOTA[n.estado] ?? 'bg-amber-100 text-amber-800'}`}>{n.estado}</span>
                {n.cantidad != null && <b>{num(n.cantidad)} {n.unidad}</b>}
                <span className="ml-auto text-[10px] text-[#5A6A74]">{n.autor} · {fecha(n.creadaEn)}</span>
                {(esAdmin || usuario?.username === n.autor) && (
                  <button onClick={() => onBorrar(n.id)} className="p-0.5 rounded hover:bg-red-50 text-[#9AA6AD] hover:text-red-600 cursor-pointer" title="Borrar nota"><Trash2 className="w-3 h-3" /></button>
                )}
              </div>
              {n.comentario && <div className="text-[#3A4A54] mt-0.5 whitespace-pre-wrap">{n.comentario}</div>}
              <div className="flex items-center gap-1 mt-0.5 text-[10px] text-[#5A6A74]">
                {esAdmin
                  ? <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={n.atendida} onChange={e => onAtendida(n.id, e.target.checked)} /> Atendida{n.atendida ? ` por ${n.atendidaPor}` : ''}</label>
                  : n.atendida ? <><CheckCircle2 className="w-3 h-3 text-emerald-600" /> Atendida por {n.atendidaPor}</> : 'Pendiente'}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
