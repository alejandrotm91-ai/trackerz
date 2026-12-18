/**
 * Filtro de las tarjetas «Estado de Actividades» y «Tipología» de la pestaña Cronograma
 * (estado `ganttStatus`, holgura `ganttFloat` y tipo `ganttTipo`), compartido por las tarjetas
 * y por el visor de T₃, que muestra las mismas actividades enlazando por Activity ID.
 */
import { isIgnoredFinishDate } from './helpers';

const normWbs = (wbs: string) => wbs.replace(/^p\d{4}\./, 'p.');

/** Las partidas que cuentan las tarjetas: hojas del Master (bajo «p.» si las hay), sin fin comodín. */
export function hojasTarjetas<T extends { esItemHoja?: boolean; wbs?: string; finish?: unknown }>(actividades: T[]): T[] {
  const conP = actividades.some(a => a.esItemHoja && normWbs(a.wbs || '').startsWith('p.'));
  return actividades.filter(a => {
    if (!a.esItemHoja) return false;
    if (conP && !normWbs(a.wbs || '').startsWith('p.')) return false;
    return !isIgnoredFinishDate(a.finish as any);
  });
}

/** Estado de la partida según la columna p6 del Master. */
export function categoriaEstado(n: any): 'completed' | 'in progress' | 'not started' | 'other' {
  const s = String(n.p6Status || n.status || n.p6 || '').trim().toLowerCase();
  if (s === 'completed' || s.includes('complet') || s.includes('finaliz')) return 'completed';
  if (s === 'in progress' || s.includes('progress') || s.includes('progreso') || s.includes('curso')) return 'in progress';
  if (s === 'not started' || s.includes('not start') || s.includes('no inic') || s.includes('no-inic')) return 'not started';
  return 'other';
}

/** Aplica estado y holgura (tarjeta «Estado de Actividades») a las hojas. */
export function filtrarEstadoHolgura<T>(hojas: T[], ganttStatus: string, ganttFloat: string): T[] {
  let list = hojas;
  if (ganttStatus && ganttStatus !== 'all') {
    const permitidos = ganttStatus.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
    list = list.filter((n: any) => {
      const raw = String(n.p6Status || n.status || n.p6 || '').trim().toLowerCase();
      const cat = categoriaEstado(n);
      return permitidos.includes(cat) || permitidos.includes(raw) || (permitidos.includes('__other__') && cat === 'other');
    });
  }
  if (ganttFloat && ganttFloat !== 'all') {
    const floats = (hojas as any[]).map(n => n.totalFloat).filter(f => f !== null && f !== undefined && !isNaN(Number(f))).map(Number);
    const minFloat = floats.length ? Math.min(...floats) : 0;
    const hayNeg = minFloat < 0;
    const valores = ganttFloat.split(',');
    list = list.filter((n: any) => {
      const tf = n.totalFloat;
      const num = tf === null || tf === undefined || isNaN(Number(tf)) ? null : Number(tf);
      return valores.some(v => {
        if (v === 'atrasados') return !!n.estaAtrasadoCronograma;
        if (v === 'criticos') return !!(n.diasAtrasoMaximo > 30);
        if (v === 'criticas' || v === '0') return num != null && (hayNeg ? num === minFloat : num === 0);
        if (v === 'subcriticas' || v === 'negativos') return num != null && hayNeg && num > minFloat && num < 0;
        if (v === 'riesgosas' || v === 'lte20' || v === 'lte20sub' || v === 'lte40sub') return num != null && num >= 0 && num <= 20;
        if (v === 'lte10') return tf !== null && tf >= 0 && tf <= 10;
        if (v === 'lte50' || v === 'lte45') return tf !== null && tf <= 50;
        if (v === 'gt50') return tf !== null && tf > 50;
        if (v === 'sd') return tf === null;
        return false;
      });
    });
  }
  return list;
}

/** Aplica el tipo (tarjeta «Tipología»; varios separados por coma). */
export function filtrarTipo<T>(hojas: T[], ganttTipo: string): T[] {
  if (!ganttTipo || ganttTipo === 'all') return hojas;
  const tipos = ganttTipo.split(',');
  return hojas.filter((n: any) => tipos.includes(n.tipo || '(Sin tipo)'));
}

const ETQ_ESTADO: Record<string, string> = { completed: 'Completado', 'in progress': 'En Curso', 'not started': 'No inic.', __other__: 'Otro' };
const ETQ_HOLGURA: Record<string, string> = { atrasados: 'Con Atraso', criticas: 'RC', '0': 'RC', subcriticas: 'SubCrit.', negativos: 'SubCrit.', riesgosas: 'Risk', criticos: 'R. Crítico' };

/** Texto corto de lo elegido en las tarjetas, p. ej. «En Curso · Obra Civil». */
export function etiquetaTarjetas(ganttStatus: string, ganttFloat: string, ganttTipo: string): string {
  const partes: string[] = [];
  if (ganttStatus && ganttStatus !== 'all') partes.push(ganttStatus.split(',').map(s => ETQ_ESTADO[s.trim().toLowerCase()] ?? s).join(' + '));
  if (ganttFloat && ganttFloat !== 'all') partes.push(ganttFloat.split(',').map(s => ETQ_HOLGURA[s] ?? s).join(' + '));
  if (ganttTipo && ganttTipo !== 'all') partes.push(ganttTipo.split(',').map(t => t.replace(/^\d+\./, '').trim()).join(' + '));
  return partes.join(' · ');
}
