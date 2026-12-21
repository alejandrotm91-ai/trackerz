/**
 * Predecesoras conductoras («Driving» de P6) de cada actividad, con las fechas que muestra el cronograma
 * (las del XER tras F9: tempranas; las terminadas, reales). Misma regla que el panel Relations:
 * holgura de la relación ≤ 0 (`holguraRelacion` de cpm.ts). Sirve para la variación incremental de
 * «Compare» (decisión del 2-dic-2026): lo que añade cada actividad a la desviación que hereda de su conductora.
 */
import { aMinutos } from './calendario';
import { holguraRelacion, type TipoRel } from './cpm';
import { celda } from './xer';
import { entradasCpm, lagSsDesdeInicioTemprano, type ModeloP6 } from './modelo';

export interface Conductora { pred: number; tipo: TipoRel }

export function predecesorasConductoras(m: ModeloP6): Conductora[][] {
  const t = m.task;
  const { acts, rels } = entradasCpm(m);
  const ssTemprano = lagSsDesdeInicioTemprano(m);
  acts.forEach((a, k) => {
    const f = t.filas[k];
    const fecha = (c: string) => aMinutos(celda(t, f, c)) ?? undefined;
    if (a.estado === 'Terminada') { a.ES = fecha('act_start_date') ?? fecha('early_start_date'); a.EF = fecha('act_end_date') ?? fecha('early_end_date'); }
    else { a.ES = fecha('early_start_date'); a.EF = fecha('early_end_date'); }
    if (a.estado === 'EnCurso' && ssTemprano && a.inicioReal != null) { a.inicioSS = a.ES; a.lagConsumido = a.cal.entre(a.inicioReal, Math.max(a.inicioReal, m.fechaDatos)); }
  });
  const out: Conductora[][] = acts.map(() => []);
  for (const r of rels) {
    const h = holguraRelacion(acts, r);
    if (h != null && h <= 0) out[r.succ].push({ pred: r.pred, tipo: r.tipo });
  }
  return out;
}
