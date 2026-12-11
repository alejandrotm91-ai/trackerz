/**
 * Chequeo «Dates vs M₃ progress» (decisión del 8-dic-2026; botón Checks): las fechas reales de T₃ que no conversan con
 * las semanas con avance del Master (cdo, semanas domingo → sábado, `certificacionesPorFecha`; en las «p6», la suma de
 * sus rubros). Caso: 14.7.2.1.11 empieza y termina el 04-may-26 en T₃, pero en M₃ tiene avance desde la semana del
 * 03-may-26 hasta la del 26-jul-26.
 *  - Actual Start en otra semana que la primera con avance (avance antes de empezar, o empezada antes de avanzar).
 *  - Completed con Actual Finish en otra semana que la última con avance (avance después de terminar, o terminada
 *    semanas después del último avance).
 * Propuesta con la regla del corte («Especificación Corte de Obra»): Actual Start = 1ª semana + 1 día 08:00 y Actual
 * Finish = última semana + 4 días 16:00, sin pasar de la fecha de datos. Solo actividades de T₃ que están en M₃, hasta la
 * fila «p.D Actividades Pendientes de confirmar…»; sin válvulas (el corte no las inicia ni las cierra).
 */
import type { Actividad } from '../../types';
import { celda } from './xer';
import type { ModeloP6 } from './modelo';
import { aMinutos, aTexto } from './calendario';
import { RE_CORTE, masDias, semanasCon } from './corte';
import type { Hallazgo } from './chequeoEquipos';

/** Domingo (AAAA-MM-DD) de la semana de una fecha «AAAA-MM-DD…». */
export function domingoDe(fecha: string): string {
  const [y, m, d] = fecha.slice(0, 10).split('-').map(Number);
  const f = new Date(Date.UTC(y, m - 1, d));
  f.setUTCDate(f.getUTCDate() - f.getUTCDay());
  return f.toISOString().slice(0, 10);
}
const semanasEntre = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / (7 * 86400000));
const ESTADO: Record<string, string> = { TK_NotStart: 'Not Started', TK_Active: 'In Progress', TK_Complete: 'Completed' };

export function chequearFechas(m: ModeloP6, master: Actividad[], campo: (i: number, etiqueta: string) => string): Hallazgo[] {
  const t = m.task;
  const g = (i: number, c: string) => celda(t, t.filas[i], c);
  const porCod = new Map<string, number>();
  t.filas.forEach((f, i) => porCod.set(celda(t, f, 'task_code'), i));
  const corte = master.findIndex(a => RE_CORTE.test(`${(a as unknown as { wbsRaw?: string }).wbsRaw ?? ''} ${a.descripcion ?? ''}`));
  const vivos = (corte >= 0 ? master.slice(0, corte) : master).filter(a => a.esItemHoja && a.activityId);
  const dd = aTexto(m.fechaDatos);
  const out: Hallazgo[] = [];
  for (const a of vivos) {
    const cod = String(a.activityId).trim();
    const i = porCod.get(cod);
    if (i === undefined) continue;
    const st = g(i, 'status_code');
    if (st === 'TK_NotStart') continue; // sin fechas reales: las inicia el corte (Cut › Start)
    if (/valvul/i.test(campo(i, '07.SCAP') || String((a as unknown as { scap?: string }).scap ?? ''))) continue;
    const sem = semanasCon(a);
    if (!sem.length) continue;
    const primera = sem[0], ultima = sem[sem.length - 1];
    const ini = g(i, 'act_start_date').slice(0, 16), fin = st === 'TK_Complete' ? g(i, 'act_end_date').slice(0, 16) : '';
    if (!ini) continue;
    const problemas: string[] = [];
    let propInicio: string | null = null, propFin: string | null = null, anio = 0, fuera = false;
    const sIni = domingoDe(ini);
    if (sIni !== primera) {
      const n = semanasEntre(primera, sIni);
      if (n > 0) fuera = true;
      problemas.push(n > 0 ? `M₃ progress from the week of ${primera}, ${n} week${n === 1 ? '' : 's'} BEFORE its Actual Start (${ini.slice(0, 10)})`
        : `Actual Start ${ini.slice(0, 10)} is ${-n} week${n === -1 ? '' : 's'} before its first M₃ progress (week of ${primera})`);
      propInicio = masDias(primera, 1, '08:00');
      anio = Number(primera.slice(0, 4));
    }
    if (fin) {
      const sFin = domingoDe(fin);
      if (sFin !== ultima) {
        const n = semanasEntre(sFin, ultima);
        if (n > 0) fuera = true;
        problemas.push(n > 0 ? `M₃ progress until the week of ${ultima}, ${n} week${n === 1 ? '' : 's'} AFTER its Actual Finish (${fin.slice(0, 10)})`
          : `Actual Finish ${fin.slice(0, 10)} is ${-n} week${n === -1 ? '' : 's'} after its last M₃ progress (week of ${ultima})`);
        propFin = masDias(ultima, 4, '16:00');
        anio = Number(ultima.slice(0, 4));
      }
    }
    if (!problemas.length) continue;
    // Las fechas reales no pueden pasar de la fecha de datos
    if (propFin && propFin > dd) propFin = dd;
    if (propInicio && propInicio > dd) propInicio = null;
    if (propInicio && (propFin ?? fin) && propInicio > (propFin ?? fin)) propInicio = null;
    if (!propInicio && fin && propFin && propFin < ini) propFin = null;
    const hd = m.calendarios.get(g(i, 'clndr_id'))?.horasDia || 8;
    const dias = (h: number) => Math.round((h / hd) * 10) / 10;
    const es = aMinutos(g(i, 'early_start_date'));
    out.push({
      tipo: 'fechas', i, cod, nombre: g(i, 'task_name'), familia: '', paquete: '',
      subc: [campo(i, '11.SubC'), String(a.subcontratista ?? '')].map(x => x.trim()).find(x => x && x !== '0') ?? '', estado: ESTADO[st] ?? st, hd,
      orig: dias(Number(g(i, 'target_drtn_hr_cnt')) || 0), rem: st === 'TK_Complete' ? 0 : dias(Number(g(i, 'remain_drtn_hr_cnt')) || 0),
      fisico: Math.round((Number(g(i, 'phys_complete_pct')) || 0) * 100) / 100,
      inicioReal: ini.slice(0, 10), inicioRestante: es != null ? aTexto(es).slice(0, 10) : '', finTemprano: (fin || g(i, 'early_end_date')).slice(0, 10),
      holgura: null, propuestaH: null, otras: [], detalle: `${problemas.join('; ')}.`,
      anio, finReal: fin.slice(0, 10), m3Primera: primera, m3Ultima: ultima, m3Semanas: sem.length, propInicio, propFin, fuera,
    });
  }
  return out.sort((a, b) => a.subc.localeCompare(b.subc) || a.cod.localeCompare(b.cod, 'es', { numeric: true }));
}
