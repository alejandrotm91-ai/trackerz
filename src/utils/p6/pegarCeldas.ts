/**
 * Copiar y pegar celdas en la tabla de T₃, como en Excel (decisión del 8-dic-2026): se elige un rango de celdas de UNA
 * columna (clic + Mayús + clic) y se pega lo copiado. Solo columnas editables y solo valores de su clase: un número
 * de días no entra en una fecha ni una fecha en una duración.
 */
import { celda } from './xer';
import type { ModeloP6 } from './modelo';
import { aMinutos, aTexto } from './calendario';
import { editarActividad, type Cambio } from './edicion';

export type ClaseCelda = 'dur' | 'fecha' | 'pct';
/** Columnas de la tabla que aceptan pegar, con su clase de valor. */
export const COLS_PEGAR: Record<string, ClaseCelda> = {
  durO: 'dur', durR: 'dur', ini: 'fecha', fin: 'fecha', as: 'fecha', af: 'fecha', avance: 'pct',
};
export const NOMBRE_CLASE: Record<ClaseCelda, string> = { dur: 'duration (days)', fecha: 'date', pct: 'percentage' };

const MESES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MESES_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Número de una celda copiada: «70», «1,234.5», «70 d», «45%» (las fechas no pasan). */
export function leerNumero(s: string): number | null {
  const t = s.trim().replace(/\s*(d|days?|%)$/i, '').replace(/,(?=\d{3}(\D|$))/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null;
  const n = Number(t);
  return isFinite(n) ? n : null;
}

/** Fecha de una celda copiada → «AAAA-MM-DD»: «23-Nov-26» (con « A» o no), «2026-11-23», «23/11/2026». */
export function leerFecha(s: string): string | null {
  const t = s.trim().replace(/\s*\*?\s*A$/i, '').replace(/\s+\d{1,2}:\d{2}(:\d{2})?$/, '');
  const ok = (a: number, mm: number, d: number) => {
    if (a < 100) a += 2000;
    const f = new Date(Date.UTC(a, mm - 1, d));
    return f.getUTCFullYear() === a && f.getUTCMonth() === mm - 1 && f.getUTCDate() === d
      ? `${a}-${String(mm).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null;
  };
  let r = /^(\d{1,2})[-\s/.]([A-Za-zé]{3})[a-z]*[-\s/.](\d{2,4})$/.exec(t);
  if (r) {
    const k = r[2].toLowerCase().slice(0, 3);
    const mm = (MESES.indexOf(k) + 1) || (MESES_ES.indexOf(k) + 1);
    return mm ? ok(Number(r[3]), mm, Number(r[1])) : null;
  }
  r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(t);
  if (r) return ok(Number(r[1]), Number(r[2]), Number(r[3]));
  r = /^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})$/.exec(t);
  if (r) return ok(Number(r[3]), Number(r[2]), Number(r[1])); // día / mes / año
  return null;
}

/** Valor de la clase de la columna, o null si no es de esa clase. */
export function leerValor(clase: ClaseCelda, s: string): number | string | null {
  return clase === 'fecha' ? leerFecha(s) : leerNumero(s);
}

/** Valores del portapapeles: una celda por línea (de varias columnas se toma la primera). */
export function valoresPortapapeles(texto: string): string[] {
  const filas = texto.replace(/\r/g, '').split('\n');
  while (filas.length && filas[filas.length - 1].trim() === '') filas.pop();
  return filas.map(f => f.split('\t')[0]);
}

/**
 * Pone un valor pegado en la celda `col` de la actividad `i` con las reglas de P6. Devuelve el motivo si no se puede.
 * - Original / Remaining Duration (días del calendario de la actividad): en una sin iniciar las dos van juntas.
 * - Actual Start / Actual Finish: hasta la fecha de datos.
 * - Start: iniciada → Actual Start; sin iniciar → restricción «Start On or After» (como al escribir el inicio en P6).
 * - Finish: terminada → Actual Finish; si no, fin previsto: la duración restante (en curso) o la original (sin iniciar)
 *   pasa a ser el tiempo laborable desde su inicio hasta el fin de ese día (como el panel Status).
 * - Physical % Complete: 0–100, solo en iniciadas.
 */
export function pegarEnCelda(m: ModeloP6, i: number, col: string, valor: number | string, log: Cambio[]): string | null {
  const t = m.task, f = t.filas[i];
  const g = (k: string) => celda(t, f, k);
  const estado = g('status_code');
  const cal = m.calendarios.get(g('clndr_id'));
  const hd = cal?.horasDia || 8;
  const hito = g('task_type') === 'TT_Mile' || g('task_type') === 'TT_FinMile';
  const terminada = estado === 'TK_Complete', sinIniciar = estado === 'TK_NotStart';
  const ed = (e: Parameters<typeof editarActividad>[2]) => { editarActividad(m, i, e, log); return null; };
  if (!cal) return 'no calendar';
  const inicioDia = (d: string) => cal.aInicio(aMinutos(`${d} 00:00`)!);
  const finDia = (d: string) => cal.aFin(aMinutos(`${d} 23:59`)!);
  const inicioReal = (d: string) => {
    const v = inicioDia(d);
    if (v > m.fechaDatos) return `Actual Start after the Data Date (${aTexto(m.fechaDatos).slice(0, 10)})`;
    const fin = aMinutos(g('act_end_date'));
    if (fin != null && v > fin) return 'Actual Start after its Actual Finish';
    return ed({ inicioReal: aTexto(v) });
  };
  const finReal = (d: string) => {
    const v = finDia(d);
    if (v > m.fechaDatos) return `Actual Finish after the Data Date (${aTexto(m.fechaDatos).slice(0, 10)})`;
    const ini = aMinutos(g('act_start_date'));
    if (ini == null && !hito) return 'not started: set its Actual Start first';
    if (ini != null && v < ini) return 'Actual Finish before its Actual Start';
    return ed({ finReal: aTexto(v) });
  };
  switch (col) {
    case 'durO':
    case 'durR': {
      const d = valor as number;
      if (d < 0) return 'negative duration';
      if (hito) return 'milestone (no duration)';
      if (terminada) return 'completed';
      const h = Math.round(d * hd * 100) / 100;
      if (col === 'durO' || sinIniciar) return ed({ durOriginal: h });
      return ed({ durRestante: h });
    }
    case 'avance': {
      const p = valor as number;
      if (p < 0 || p > 100) return 'percentage out of 0–100';
      if (sinIniciar) return 'not started: set its Actual Start first';
      return ed({ avance: p });
    }
    case 'as': return inicioReal(valor as string);
    case 'af': return finReal(valor as string);
    case 'ini':
      if (g('act_start_date')) return inicioReal(valor as string);
      return ed({ restriccion: { tipo: 'CS_MSOA', fecha: aTexto(inicioDia(valor as string)) } });
    case 'fin': {
      if (terminada) return finReal(valor as string);
      if (hito) return 'milestone: paste its Start';
      const fin = finDia(valor as string);
      const es = aMinutos(g('early_start_date'));
      const inicio = cal.aInicio(estado === 'TK_Active' ? Math.max(m.fechaDatos, es ?? m.fechaDatos) : es ?? m.fechaDatos);
      if (fin < inicio) return `finish before its ${estado === 'TK_Active' ? 'remaining start / Data Date' : 'start'} (${aTexto(inicio).slice(0, 10)})`;
      const h = Math.round(cal.entre(inicio, fin) / 60 * 100) / 100;
      return ed(estado === 'TK_Active' ? { durRestante: h } : { durOriginal: h });
    }
  }
  return 'column not editable';
}
