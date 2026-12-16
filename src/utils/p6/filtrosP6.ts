/**
 * Filtros de T₃ como los de Primavera P6 (decisión del 8-dic-2026): cada filtro tiene un nombre y condiciones
 * «Parameter · Is · Value» sobre cualquier campo de la actividad del catálogo de columnas (Activity ID, Activity
 * Name, WBS Code, WBS Name, status, fechas, duraciones, holguras, unidades, costos, campos de usuario…), que se
 * cumplen todas (All) o alguna (Any). En la ventana «Filters» se marcan uno o varios y se combinan con
 * «All selected filters» o «Any selected filter». Los del usuario se guardan en el servidor (`/api/prefs/p6_filtros`).
 */
import { apiFetch } from '../api';

export type OpFiltro = 'eq' | 'ne' | 'gt' | 'ge' | 'lt' | 'le' | 'entre' | 'fuera' | 'contiene' | 'noContiene' | 'empieza' | 'vacio' | 'noVacio' | 'bajo';
export interface CondFiltro { campo: string; op: OpFiltro; valor: string; valor2?: string }
export interface FiltroP6 {
  nombre: string;
  /** Las condiciones se cumplen todas (`todas`) o basta una (`alguna`). */
  modo: 'todas' | 'alguna';
  conds: CondFiltro[];
}
/** Selección activa de la ventana Filters: nombres marcados y cómo se combinan. */
export interface SeleccionFiltros { sel: string[]; modo: 'todas' | 'alguna' }
export type TipoCampo = 'texto' | 'numero' | 'fecha';
/** Valor de un campo para filtrar: texto, número o fecha (minutos desde 1970, como `aMinutos`). */
export type ValorFiltro = string | number | null;

export const NOMBRE_OP: Record<OpFiltro, string> = {
  eq: 'equals', ne: 'is not equal to', gt: 'is greater than', ge: 'is greater than or equal to', lt: 'is less than',
  le: 'is less than or equal to', entre: 'is within range of', fuera: 'is not within range of', contiene: 'contains',
  noContiene: 'does not contain', empieza: 'starts with', vacio: 'is empty', noVacio: 'is not empty', bajo: 'is under',
};
export const OPS_TIPO: Record<TipoCampo, OpFiltro[]> = {
  texto: ['eq', 'ne', 'contiene', 'noContiene', 'empieza', 'vacio', 'noVacio'],
  numero: ['eq', 'ne', 'gt', 'ge', 'lt', 'le', 'entre', 'fuera', 'vacio', 'noVacio'],
  fecha: ['eq', 'ne', 'gt', 'ge', 'lt', 'le', 'entre', 'fuera', 'vacio', 'noVacio'],
};
/**
 * Operadores de un campo: WBS Code añade «is under» (decisión del 16-dic-2026, como P6): la WBS elegida en el árbol
 * y todas las que cuelgan de ella; es el primero y el que se pone al elegir el campo.
 */
export const opsDeCampo = (campo: string, tipo: TipoCampo): OpFiltro[] => (campo === 'wbs' ? ['bajo', ...OPS_TIPO.texto] : OPS_TIPO[tipo]);
export const sinValor = (op: OpFiltro) => op === 'vacio' || op === 'noVacio';
export const conRango = (op: OpFiltro) => op === 'entre' || op === 'fuera';

/** Filtros predeterminados (como los «Default» de P6): no se modifican ni se borran; se pueden copiar. */
export const ID_M3_ONLY = 'M₃ Only (Master items not in T₃)';
export const FILTROS_DEF: FiltroP6[] = [
  { nombre: 'Not Started', modo: 'todas', conds: [{ campo: 'estado', op: 'eq', valor: 'Not Started' }] },
  { nombre: 'In Progress', modo: 'todas', conds: [{ campo: 'estado', op: 'eq', valor: 'In Progress' }] },
  { nombre: 'Completed', modo: 'todas', conds: [{ campo: 'estado', op: 'eq', valor: 'Completed' }] },
  { nombre: 'Not Started + In Progress', modo: 'todas', conds: [{ campo: 'estado', op: 'ne', valor: 'Completed' }] },
  { nombre: 'Critical', modo: 'todas', conds: [{ campo: 'critica', op: 'eq', valor: 'Yes' }] },
  { nombre: 'Longest Path', modo: 'todas', conds: [{ campo: 'lp', op: 'eq', valor: 'Yes' }] },
  { nombre: 'Milestones', modo: 'alguna', conds: [{ campo: 'tipo', op: 'eq', valor: 'Start Milestone' }, { campo: 'tipo', op: 'eq', valor: 'Finish Milestone' }] },
  // Especial: los rubros del Master que aún no están en T₃ (no tiene condiciones; es el antiguo «M₃ Only»)
  { nombre: ID_M3_ONLY, modo: 'todas', conds: [] },
];
export const esPredeterminado = (nombre: string) => FILTROS_DEF.some(f => f.nombre === nombre);

const MESES = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** Día (AAAA-MM-DD) de lo que escribe el usuario: 2026-11-23, 23-Nov-26, 23/11/2026; null si no es una fecha. */
export function diaDeTexto(s: string): string | null {
  const t = s.trim().toLowerCase().replace(/\s+a$/, '');
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})[-\s/]([a-z]{3})[a-z]*[-\s/](\d{2,4})$/.exec(t);
  if (m && MESES.includes(m[2])) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${y}-${String(MESES.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(t);
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}
const diaDeMinutos = (min: number) => new Date(min * 60000).toISOString().slice(0, 10);
/** Número de lo que escribe el usuario: 1,234.5 · 1234,5 · 12 % · −3. */
export function numDeTexto(s: string): number | null {
  let t = s.trim().replace(/[%\s]/g, '').replace(/−/g, '-');
  if (!t) return null;
  if (/,\d{1,2}$/.test(t) && !/\.\d/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(/,/g, '');
  const n = Number(t);
  return isFinite(n) ? n : null;
}

/** ¿Es válido el valor escrito para el tipo de campo? (para avisar en el editor). */
export function valorValido(tipo: TipoCampo, s: string): boolean {
  if (tipo === 'fecha') return diaDeTexto(s) != null;
  if (tipo === 'numero') return numDeTexto(s) != null;
  return true;
}

/** Separador de varias WBS en el valor de «WBS Code» (decisión del 16-dic-2026: se eligen varias en el árbol). */
export const SEP_WBS = '; ';
export const codigosWbs = (valor: string) => valor.split(';').map(x => x.trim()).filter(Boolean);
/** ¿Cumple el valor del campo la condición? Texto sin distinguir mayúsculas; fechas por día. */
export function cumple(c: CondFiltro, tipo: TipoCampo, valor: ValorFiltro): boolean {
  const vacio = valor == null || (typeof valor === 'string' && valor.trim() === '');
  if (c.op === 'vacio') return vacio;
  if (c.op === 'noVacio') return !vacio;
  // WBS Code con varias WBS (separadas por «;»): «is under» / equals = alguna de ellas; is not equal to = ninguna
  if (c.campo === 'wbs' && (c.op === 'bajo' || c.op === 'eq' || c.op === 'ne')) {
    const v = (valor == null ? '' : String(valor)).trim().toLowerCase();
    const alguna = codigosWbs(c.valor.toLowerCase()).some(q => (c.op === 'bajo' ? v === q || v.startsWith(`${q}.`) : v === q));
    return c.op === 'ne' ? !alguna : alguna;
  }
  if (tipo === 'texto') {
    const v = (valor == null ? '' : String(valor)).trim().toLowerCase(), q = c.valor.trim().toLowerCase();
    switch (c.op) {
      case 'eq': return v === q;
      case 'ne': return v !== q;
      case 'contiene': return v.includes(q);
      case 'noContiene': return !v.includes(q);
      case 'empieza': return v.startsWith(q);
      case 'bajo': return v === q || v.startsWith(`${q}.`);
      default: return false;
    }
  }
  // Números y fechas: se comparan como números (las fechas por día AAAA-MM-DD, como texto ordenable)
  let v: number | string, a: number | string | null, b: number | string | null;
  if (tipo === 'fecha') {
    if (vacio || typeof valor !== 'number') return c.op === 'ne' || c.op === 'fuera';
    v = diaDeMinutos(valor); a = diaDeTexto(c.valor); b = c.valor2 != null ? diaDeTexto(c.valor2) : null;
  } else {
    if (vacio) return c.op === 'ne' || c.op === 'fuera';
    const n = typeof valor === 'number' ? valor : numDeTexto(String(valor));
    if (n == null) return c.op === 'ne' || c.op === 'fuera';
    v = n; a = numDeTexto(c.valor); b = c.valor2 != null ? numDeTexto(c.valor2) : null;
  }
  if (a == null) return false;
  switch (c.op) {
    case 'eq': return v === a;
    case 'ne': return v !== a;
    case 'gt': return v > a;
    case 'ge': return v >= a;
    case 'lt': return v < a;
    case 'le': return v <= a;
    case 'entre': case 'fuera': {
      if (b == null) return false;
      const [lo, hi] = a <= b ? [a, b] : [b, a];
      const dentro = v >= lo && v <= hi;
      return c.op === 'entre' ? dentro : !dentro;
    }
    default: return false;
  }
}

/** Condiciones completas de un filtro (con campo y valor, salvo las de «is empty»). */
export const condicionesValidas = (f: FiltroP6) => f.conds.filter(c => c.campo && (sinValor(c.op) || c.valor.trim() && (!conRango(c.op) || (c.valor2 ?? '').trim())));

/** ¿Pasa la actividad el filtro? `valor(campo)` da el valor del campo y `tipo(campo)` su clase. Sin condiciones pasa. */
export function pasaFiltro(f: FiltroP6, valor: (campo: string) => ValorFiltro, tipo: (campo: string) => TipoCampo): boolean {
  const cs = condicionesValidas(f);
  if (!cs.length) return true;
  return f.modo === 'alguna' ? cs.some(c => cumple(c, tipo(c.campo), valor(c.campo))) : cs.every(c => cumple(c, tipo(c.campo), valor(c.campo)));
}

/** Filtros del usuario guardados en el servidor. */
const CLAVE = '/api/prefs/p6_filtros';
export async function leerFiltros(): Promise<FiltroP6[]> {
  const res = await apiFetch(CLAVE, { cache: 'no-store' }, [404]);
  if (res.status === 404) return [];
  const d = await res.json().catch(() => null);
  return d && Array.isArray(d.filtros) ? (d.filtros as FiltroP6[]).filter(f => f && typeof f.nombre === 'string' && Array.isArray(f.conds)) : [];
}
export async function escribirFiltros(filtros: FiltroP6[]) {
  await apiFetch(CLAVE, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ filtros }) });
}
