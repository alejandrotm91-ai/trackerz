/**
 * Chequeo de incoherencias de equipos en T₃ (decisión del 3-dic-2026; botón «Checks»). Revisa las familias de equipo
 * .D (compra y fabricación) · .E (flete) · .F (instalación) —mismo prefijo de Activity ID— que no están terminadas,
 * fuera del WBS «.D» del proyecto (pendientes de confirmar, fechas provisionales):
 *  - «restante»: instalación (.F) en curso con la Remaining Duration muy por debajo de lo que falta según el % físico
 *    (Original × (1 − %)); p. ej. 8.4.3.1.F, 19 % y 3 d de 100 → le faltan ~81 d. Se propone Original × (1 − %).
 *  - «hh»: instalación (.F) con menos días de los que pide su cantidad con los rendimientos de montaje
 *    (cantidad × HH de su tipo de equipo × factor local ÷ (cuadrilla de su disciplina × horas/día), solo lo que falta).
 *  - «secuencia»: iniciada o terminada con una predecesora FS sin terminar (o SS sin iniciar): fuera de secuencia; con
 *    la lógica retenida esa predecesora empuja lo que le falta (p. ej. el hito «Inicio Instalación…» sin iniciar).
 *  - «espera»: en curso con el trabajo restante parado: su inicio restante está a más de 30 días de la fecha de datos.
 *  - «familia»: orden de la familia al revés: flete iniciado sin la compra terminada, instalación iniciada sin el flete
 *    terminado, o compra sin iniciar con el flete o la instalación ya iniciados.
 */
import { celda } from './xer';
import type { ModeloP6 } from './modelo';
import { aMinutos } from './calendario';
import { rendimientoDe, CUADRILLA_DISCIPLINA, FACTOR_LOCAL } from './rendimientos';

export type TipoChequeo = 'restante' | 'hh' | 'secuencia' | 'espera' | 'familia' | 'fechas';
export const NOMBRE_CHEQUEO: Record<TipoChequeo, string> = {
  restante: 'Remaining too short for its %',
  hh: 'Installation shorter than its work (HH)',
  secuencia: 'Out of sequence',
  espera: 'Remaining work waiting',
  familia: 'Family order (D → E → F)',
  fechas: 'Dates vs M₃ progress',
};

export interface Hallazgo {
  tipo: TipoChequeo;
  i: number;
  cod: string;
  nombre: string;
  familia: string;
  paquete: 'Procurement' | 'Freight' | 'Installation' | '';
  subc: string;
  estado: string;
  /** Días (de su calendario). */
  orig: number;
  rem: number;
  fisico: number;
  inicioReal: string;
  inicioRestante: string;
  finTemprano: string;
  holgura: number | null;
  detalle: string;
  /** Horas por día de su calendario. */
  hd: number;
  /** Remaining Duration propuesta en horas (solo «restante» y «hh»). */
  propuestaH: number | null;
  /** Actividades relacionadas (Activity ID) para revisar. */
  otras: string[];
  /** Año del hallazgo (filtro por año de la ventana). Sin él, el del inicio real o restante. */
  anio?: number;
  /** «Dates vs M₃ progress»: fin real, semanas (domingo) con avance en M₃ y fechas reales propuestas (regla del corte). */
  finReal?: string;
  m3Primera?: string;
  m3Ultima?: string;
  m3Semanas?: number;
  propInicio?: string | null;
  propFin?: string | null;
  /** Avance de M₃ FUERA de las fechas reales (antes del Actual Start o después del Actual Finish): contradicción. */
  fuera?: boolean;
}

export interface ResultadoChequeo { hallazgos: Hallazgo[]; familias: number; actividades: number }

const PAQ: Record<string, Hallazgo['paquete']> = { D: 'Procurement', E: 'Freight', F: 'Installation' };

/**
 * @param campo campo de usuario de la actividad por su etiqueta (p. ej. '11.SubC').
 * @param cantidad Budgeted Units de la actividad (la cantidad del Master cargada con «Units ← Master»).
 */
export function chequearEquipos(m: ModeloP6, campo: (i: number, etiqueta: string) => string, cantidad: (i: number) => number): ResultadoChequeo {
  const t = m.task;
  const g = (i: number, c: string) => celda(t, t.filas[i], c);
  const w = m.xer.tablas.get('PROJWBS');
  const wb = new Map((w?.filas || []).map(f => [celda(w!, f, 'wbs_id'), { padre: celda(w!, f, 'parent_wbs_id'), cod: celda(w!, f, 'wbs_short_name') }]));
  const memo = new Map<string, string>();
  const ruta = (id: string): string => { if (memo.has(id)) return memo.get(id)!; const n = wb.get(id); const r = !n ? '' : (ruta(n.padre) ? `${ruta(n.padre)}.${n.cod}` : n.cod); memo.set(id, r); return r; };
  const pendiente = (i: number) => /^[^.]+\.D(\.|$)/.test(ruta(g(i, 'wbs_id'))); // WBS «.D» del proyecto
  const dd = m.fechaDatos;
  const horasDia = (i: number) => m.calendarios.get(g(i, 'clndr_id'))?.horasDia || 8;
  const dias = (i: number, h: number) => Math.round((h / horasDia(i)) * 10) / 10;
  const est = (i: number) => g(i, 'status_code');
  const fecha = (s: string) => (s || '').slice(0, 10);

  // Familias: prefijo → { D, E, F }
  const fam = new Map<string, Partial<Record<'D' | 'E' | 'F', number>>>();
  t.filas.forEach((_, i) => {
    const mm = /^(.*)\.([DEF])$/.exec(g(i, 'task_code'));
    if (!mm || pendiente(i)) return;
    const f = fam.get(mm[1]) ?? {};
    f[mm[2] as 'D' | 'E' | 'F'] = i;
    fam.set(mm[1], f);
  });
  // Solo familias de equipo: con flete (.E) o con instalación del grupo Precom_Eq
  for (const [k, f] of fam) if (f.E === undefined && !(f.F !== undefined && /^04/.test(campo(f.F, '01.Grupos').trim()))) fam.delete(k);

  const preds = new Map<number, { p: number; tipo: string }[]>();
  for (const fr of m.pred.filas) {
    const s = m.porId.get(celda(m.pred, fr, 'task_id')), p = m.porId.get(celda(m.pred, fr, 'pred_task_id'));
    if (s == null || p == null) continue;
    (preds.get(s) ?? preds.set(s, []).get(s)!).push({ p, tipo: celda(m.pred, fr, 'pred_type').replace('PR_', '') });
  }

  const hallazgos: Hallazgo[] = [];
  let actividades = 0;
  const base = (i: number, familia: string, letra: 'D' | 'E' | 'F') => {
    const orig = Number(g(i, 'target_drtn_hr_cnt')) || 0, rem = Number(g(i, 'remain_drtn_hr_cnt')) || 0;
    return {
      i, cod: g(i, 'task_code'), nombre: g(i, 'task_name'), familia, paquete: PAQ[letra], hd: horasDia(i),
      subc: campo(i, '11.SubC') || (fam.get(familia)?.D !== undefined ? campo(fam.get(familia)!.D!, '11.SubC') : ''),
      estado: ({ TK_NotStart: 'Not Started', TK_Active: 'In Progress', TK_Complete: 'Completed' } as Record<string, string>)[est(i)] ?? est(i),
      orig: dias(i, orig), rem: est(i) === 'TK_Complete' ? 0 : dias(i, rem), fisico: Math.round((Number(g(i, 'phys_complete_pct')) || 0) * 100) / 100,
      inicioReal: fecha(g(i, 'act_start_date')), inicioRestante: fecha(g(i, 'early_start_date')), finTemprano: fecha(est(i) === 'TK_Complete' ? g(i, 'act_end_date') : g(i, 'early_end_date')),
      holgura: g(i, 'total_float_hr_cnt') === '' || est(i) === 'TK_Complete' ? null : dias(i, Number(g(i, 'total_float_hr_cnt'))),
    };
  };

  for (const [familia, f] of fam) {
    for (const letra of ['D', 'E', 'F'] as const) {
      const i = f[letra];
      if (i === undefined) continue;
      actividades++;
      const st = est(i);
      if (st === 'TK_Complete') continue;
      const hd = horasDia(i);
      const orig = Number(g(i, 'target_drtn_hr_cnt')) || 0, rem = Number(g(i, 'remain_drtn_hr_cnt')) || 0;
      const fis = Math.min(100, Math.max(0, Number(g(i, 'phys_complete_pct')) || 0)) / 100;
      const b = base(i, familia, letra);

      // 1) Restante corto para su % físico
      // Solo instalación: en compra y flete el % físico es lo pagado / cobrado (anticipos), no el trabajo hecho
      if (letra === 'F' && st === 'TK_Active' && fis > 0 && fis < 1) {
        const esperado = orig * (1 - fis);
        if (rem < 0.5 * esperado && esperado - rem >= 5 * hd) {
          hallazgos.push({ ...b, tipo: 'restante', propuestaH: Math.round(esperado / hd) * hd, otras: [],
            detalle: `${Math.round(fis * 100)} % done with ${dias(i, rem)} of ${dias(i, orig)} days left; by its % it needs ~${dias(i, esperado)} days (Original × (1 − %)).` });
        }
      }
      // 2) Instalación contra horas-hombre de su cantidad
      if (letra === 'F') {
        const q = cantidad(i);
        if (q > 0) {
          const rd = rendimientoDe({ componente: campo(i, '10.Componente'), scap: campo(i, '07.SCAP'), unit: campo(i, '08.Unit'), descripcion: g(i, 'task_name'), unidad: campo(i, '30.Unidad') });
          const hhFalta = q * rd.hh[1] * FACTOR_LOCAL * (1 - fis);
          const necesarioH = (hhFalta / CUADRILLA_DISCIPLINA[rd.disciplina]); // horas de calendario con una cuadrilla
          const disponible = st === 'TK_NotStart' ? orig : rem;
          if (disponible < 0.5 * necesarioH && necesarioH - disponible >= 5 * hd) {
            hallazgos.push({ ...b, tipo: 'hh', propuestaH: Math.ceil(necesarioH / hd) * hd, otras: [],
              detalle: `${q} ${campo(i, '30.Unidad')} of «${rd.categoria}» (${rd.disciplina}): ~${Math.round(hhFalta)} HH left → ~${dias(i, necesarioH)} days with one crew of ${CUADRILLA_DISCIPLINA[rd.disciplina]}; it has ${dias(i, disponible)} (${st === 'TK_NotStart' ? 'Original' : 'Remaining'}).` });
          }
        }
      }
      // 3) Fuera de secuencia
      if (st === 'TK_Active') {
        const malas = (preds.get(i) ?? []).filter(r => (r.tipo === 'FS' || r.tipo === 'FF') ? est(r.p) !== 'TK_Complete' : (r.tipo === 'SS' || r.tipo === 'SF') ? est(r.p) === 'TK_NotStart' : false);
        if (malas.length) {
          hallazgos.push({ ...b, tipo: 'secuencia', propuestaH: null, otras: malas.map(r => g(r.p, 'task_code')),
            detalle: `Started but ${malas.map(r => `${r.tipo} predecessor ${g(r.p, 'task_code')} «${g(r.p, 'task_name').slice(0, 50)}» is ${est(r.p) === 'TK_NotStart' ? 'not started' : 'in progress'} (finishes ${fecha(est(r.p) === 'TK_Complete' ? g(r.p, 'act_end_date') : g(r.p, 'early_end_date'))})`).join('; ')}: with retained logic it holds the remaining work.` });
        }
      }
      // 4) Trabajo restante en espera
      if (st === 'TK_Active') {
        const es = aMinutos(g(i, 'early_start_date'));
        if (es != null && es - dd > 30 * 1440) {
          hallazgos.push({ ...b, tipo: 'espera', propuestaH: null, otras: [],
            detalle: `In progress since ${b.inicioReal} but its remaining ${dias(i, rem)} days start on ${b.inicioRestante} (${Math.round((es - dd) / 1440)} days after the data date).` });
        }
      }
    }
    // 5) Orden de la familia
    const sD = f.D !== undefined ? est(f.D) : null, sE = f.E !== undefined ? est(f.E) : null, sF = f.F !== undefined ? est(f.F) : null;
    const iniciado = (s: string | null) => s === 'TK_Active' || s === 'TK_Complete';
    const avisos: [number, string, number[]][] = [];
    if (f.E !== undefined && iniciado(sE) && sD !== null && sD !== 'TK_Complete') avisos.push([f.E, `Freight ${sE === 'TK_Complete' ? 'completed' : 'started'} while procurement ${f.D !== undefined ? g(f.D, 'task_code') : ''} is ${sD === 'TK_NotStart' ? 'not started' : 'in progress'}.`, [f.D!]]);
    if (f.F !== undefined && iniciado(sF) && sE !== null && sE !== 'TK_Complete') avisos.push([f.F, `Installation ${sF === 'TK_Complete' ? 'completed' : 'started'} while freight ${g(f.E!, 'task_code')} is ${sE === 'TK_NotStart' ? 'not started' : 'in progress'} (equipment not on site).`, [f.E!]]);
    for (const [i, det, otras] of avisos) {
      if (est(i) === 'TK_Complete' && est(otras[0]) === 'TK_Complete') continue;
      const letra = g(i, 'task_code').slice(-1) as 'D' | 'E' | 'F';
      hallazgos.push({ ...base(i, familia, letra), tipo: 'familia', propuestaH: null, otras: otras.map(o => g(o, 'task_code')), detalle: det });
    }
  }
  const orden: TipoChequeo[] = ['restante', 'hh', 'secuencia', 'espera', 'familia'];
  hallazgos.sort((a, b) => orden.indexOf(a.tipo) - orden.indexOf(b.tipo) || a.subc.localeCompare(b.subc) || a.cod.localeCompare(b.cod, 'es', { numeric: true }));
  return { hallazgos, familias: fam.size, actividades };
}
