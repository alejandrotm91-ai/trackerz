/**
 * Columnas «Predecessor Details» / «Successor Details» de T₃ (decisión del 11-dic-2026), con el mismo texto que
 * exporta Primavera P6: «Activity ID: TIPO[ desfase]» separados por «, », en el orden de TASKPRED, con el desfase en
 * días enteros del calendario de la predecesora (lag_hr_cnt ÷ horas/día) y sin él cuando es 0 (p. ej.
 * «AC13: FS, 14.6.1: SS, 1.3.1: SS» o «EMA01: FS 1»). Validado con un Excel exportado de P6: 11.037 de 11.045
 * actividades idénticas (el resto, relaciones cambiadas desde ese XER o celdas que P6 cortó en 32.767 caracteres).
 */
import { celda } from './xer';
import type { ModeloP6 } from './modelo';

export interface DetallesRelaciones {
  /** Por fila de TASK: texto de sus predecesoras / sucesoras. */
  pred: string[];
  succ: string[];
}

export function detallesRelaciones(m: ModeloP6): DetallesRelaciones {
  const t = m.task, p = m.pred;
  const n = t.filas.length;
  const pred: string[][] = Array.from({ length: n }, () => []);
  const succ: string[][] = Array.from({ length: n }, () => []);
  for (const f of p.filas) {
    const ia = m.porId.get(celda(p, f, 'pred_task_id')), ib = m.porId.get(celda(p, f, 'task_id'));
    if (ia === undefined || ib === undefined) continue;
    const tipo = celda(p, f, 'pred_type').replace('PR_', '');
    const hd = m.calendarios.get(celda(t, t.filas[ia], 'clndr_id'))?.horasDia || 8;
    const dl = Math.round((Number(celda(p, f, 'lag_hr_cnt')) || 0) / hd) || 0;
    const lag = dl ? ` ${dl}` : '';
    pred[ib].push(`${celda(t, t.filas[ia], 'task_code')}: ${tipo}${lag}`);
    succ[ia].push(`${celda(t, t.filas[ib], 'task_code')}: ${tipo}${lag}`);
  }
  return { pred: pred.map(x => x.join(', ')), succ: succ.map(x => x.join(', ')) };
}
