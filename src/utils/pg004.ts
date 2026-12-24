/**
 * Hoja «pg-004» del Master (programa de venta planificada reformulado, exportado de Primavera):
 * fila 1 = cabecera (Activity ID, Activity Name, Start, Finish, Cant._Est, Precio, G = % plan, y una columna por
 * semana desde H), filas «Project:» / «WBS: código  nombre» (sangradas con 2 espacios por nivel) y las actividades
 * con su venta planificada por semana. La columna G de cada fila es =SUM(I:II): el plan acumulado hasta la semana
 * de la columna II (se lee de la fórmula de G2; G1 = G2 / F2 = % plan del proyecto).
 *
 * Se guarda compacta (`HojaPG004`) con el Master en la nube (sección `pg004` del plan) para la pestaña «pg-004» de M₃.
 */
import type { CellObject, WorkSheet } from 'xlsx';
import { XLSX } from './xlsxDiferido';

export interface FilaPG004 {
  /** p = proyecto, w = WBS, a = actividad */
  t: 'p' | 'w' | 'a';
  /** Nivel en la jerarquía (proyecto 0, WBS por su sangría, actividad = nivel de su WBS + 1). */
  n: number;
  id: string;
  nom: string;
  /** Start / Finish tal como vienen: ISO (aaaa-mm-dd) si es fecha, o el texto de P6 («09-02-22 A»). */
  ini: string;
  fin: string;
  /** Cant._Est (E) y Precio (F) tal cual. */
  e: number | null;
  f: number | null;
  /** Venta planificada por semana, pares aplanados [índice de semana, valor, …] (solo ≠ 0). */
  v: number[];
}

export interface HojaPG004 {
  /** Fecha (aaaa-mm-dd, domingo) de cada columna semanal, desde la columna H. */
  semanas: string[];
  /** Rango de semanas (índices, inclusive) que suma la columna G (=SUM(I:II)). */
  desde: number;
  hasta: number;
  filas: FilaPG004[];
}

const COL0 = 7; // columna H

const iso = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;

/** Fecha de una celda de cabecera o de Start/Finish: número de serie de Excel, Date o texto dd-mm-aa / dd/mm/aaaa. */
function fechaIso(v: unknown): string | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number' && Number.isFinite(v)) return iso(new Date(Math.round((v - 25569) * 864e5)));
  if (v instanceof Date && !isNaN(v.getTime())) return iso(new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate())));
  const m = String(v).trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    const a = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]);
    return iso(new Date(Date.UTC(a, Number(m[2]) - 1, Number(m[1]))));
  }
  return null;
}

/** Índice (0 = A) de una referencia de columna («II» → 242). */
const colIdx = (letras: string) => letras.toUpperCase().split('').reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;

const r2 = (x: number) => Math.round(x * 100) / 100;
const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : v == null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);

export function leerHojaPG004(ws: WorkSheet): HojaPG004 | null {
  const filasXls: any[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true });
  const cab = filasXls[0] || [];
  const semanas: string[] = [];
  for (let c = COL0; c < cab.length; c++) {
    const f = fechaIso(cab[c]);
    if (!f) break;
    semanas.push(f);
  }
  if (!semanas.length) return null;

  // Rango de la columna G (p. ej. =SUM(I2:II2)); sin fórmula, todas las semanas
  let desde = 0, hasta = semanas.length - 1;
  const fG = (ws['G2'] as CellObject | undefined)?.f;
  const mG = fG?.match(/SUM\(\s*\$?([A-Z]+)\$?\d+\s*:\s*\$?([A-Z]+)\$?\d+\s*\)/i);
  if (mG) {
    desde = Math.max(0, colIdx(mG[1]) - COL0);
    hasta = Math.min(semanas.length - 1, colIdx(mG[2]) - COL0);
  }

  const filas: FilaPG004[] = [];
  let nivelWbs = 0;
  for (let i = 1; i < filasXls.length; i++) {
    const row = filasXls[i];
    if (!row || row[0] == null || String(row[0]).trim() === '') continue;
    const bruto = String(row[0]);
    const txt = bruto.trim();
    let t: FilaPG004['t'] = 'a', n: number, id: string, nom: string;
    const mW = txt.match(/^WBS:\s*(\S+)\s*(.*)$/i);
    if (/^Project:/i.test(txt)) {
      t = 'p'; n = 0; nivelWbs = 0;
      id = txt.replace(/^Project:\s*/i, ''); nom = String(row[1] ?? '').trim();
    } else if (mW) {
      t = 'w';
      n = Math.max(1, Math.floor((bruto.length - bruto.trimStart().length) / 2));
      nivelWbs = n;
      id = mW[1]; nom = mW[2].trim();
    } else {
      n = nivelWbs + 1;
      id = txt; nom = String(row[1] ?? '').trim();
    }
    const v: number[] = [];
    for (let k = 0; k < semanas.length; k++) {
      const x = numero(row[COL0 + k]);
      if (x) v.push(k, r2(x));
    }
    const fecha = (x: unknown) => fechaIso(typeof x === 'string' ? null : x) ?? (x == null ? '' : String(x).trim());
    filas.push({ t, n, id, nom, ini: fecha(row[2]), fin: fecha(row[3]), e: numero(row[4]), f: numero(row[5]), v });
  }
  return { semanas, desde, hasta, filas };
}

/**
 * Última semana con avance del cdo de M₃ (decisión del 4-dic-2026): la fecha (aaaa-mm-dd) de la semana más reciente
 * con alguna cantidad o venta ≠ 0 en las partidas; null si no hay avance.
 */
export function ultimaSemanaConAvance(
  items: { esItemHoja?: boolean; cantidadesSemanales?: Record<string, number>; ventasSemanales?: Record<string, number> }[],
  semanas: { id: string; fecha?: string }[],
): string | null {
  const fechaDe = new Map(semanas.map(w => [w.id, (w.fecha || w.id || '').slice(0, 10)]));
  let ult: string | null = null;
  const ver = (rec?: Record<string, number>) => {
    for (const [w, v] of Object.entries(rec || {})) {
      if (!Number(v)) continue;
      const f = fechaDe.get(w) ?? w.slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(f) && (!ult || f > ult)) ult = f;
    }
  };
  for (const it of items) {
    if (it.esItemHoja === false) continue;
    ver(it.cantidadesSemanales); ver(it.ventasSemanales);
  }
  return ult;
}

/**
 * Índice de la semana de pg-004 hasta la que se acumula el plan para una semana de avance del cdo (aaaa-mm-dd): la
 * última columna semanal de pg-004 con fecha ≤ esa semana (las dos van de domingo a sábado). null = sin dato.
 */
export function semanaPG004Hasta(hoja: HojaPG004 | null | undefined, fecha: string | null | undefined): number | null {
  if (!hoja || !fecha) return null;
  let k = -1;
  for (let i = 0; i < hoja.semanas.length; i++) if (hoja.semanas[i] <= fecha) k = i;
  return k >= 0 ? k : null;
}

/**
 * «Plan a la fecha» por Activity ID (decisión del 3-dic-2026): la columna G de pg-004 = Σ de la venta planificada de
 * las semanas `desde`…`hasta` de cada actividad (los Activity ID repetidos en la hoja se suman). Es el Planned Value
 * (PV) del campo «17.Planned Value» de T₃. Con `hastaSemana` acumula hasta esa semana en vez de la de G: la columna
 * «Planned» de M₃ acumula hasta la última semana con avance del cdo (decisión del 4-dic-2026, `ultimaSemanaConAvance`).
 */
export function planAFechaPorId(hoja: HojaPG004 | null | undefined, hastaSemana?: number | null): Map<string, number> {
  const out = new Map<string, number>();
  if (!hoja) return out;
  const hasta = hastaSemana ?? hoja.hasta;
  for (const f of hoja.filas) {
    if (f.t !== 'a' || !f.id) continue;
    let s = 0;
    for (let k = 0; k < f.v.length; k += 2) if (f.v[k] >= hoja.desde && f.v[k] <= hasta) s += f.v[k + 1];
    const id = f.id.trim();
    out.set(id, r2((out.get(id) ?? 0) + s));
  }
  return out;
}

/**
 * Planned de cada partida de M₃ (por `id` de la partida). pg-004 trae las actividades del Master y las «p6», no los
 * rubros de las p6: la partida con su Activity ID en pg-004 toma su G; los rubros de una p6 se reparten el G de su p6
 * en proporción a su Venta (a partes iguales si no tienen venta), así la p6 suma su G y los filtros por rubro siguen
 * funcionando; la fila de la propia p6 (agrupa sus rubros) no suma para no contarlo dos veces.
 */
export function plannedPorPartida(items: { id: string; activityId: string; parentActivityId?: string; venta: number }[], plan: Map<string, number>): Map<string, number> {
  const out = new Map<string, number>();
  if (!plan.size) return out;
  const norm = (x: unknown) => String(x ?? '').trim().toLowerCase();
  const planN = new Map<string, number>();
  for (const [k, v] of plan) planN.set(norm(k), v);
  const rubros = new Map<string, typeof items>();
  for (const it of items) {
    const p = norm(it.parentActivityId);
    if (!p) continue;
    if (!rubros.has(p)) rubros.set(p, []);
    rubros.get(p)!.push(it);
  }
  for (const it of items) {
    const p = norm(it.parentActivityId);
    if (p && planN.has(p)) continue; // rubro: se reparte abajo
    const id = norm(it.activityId);
    if (!id || rubros.has(id)) continue; // la p6 con rubros no suma
    const g = planN.get(id);
    if (g != null) out.set(it.id, g);
  }
  for (const [p, rs] of rubros) {
    const g = planN.get(p);
    if (g == null) continue;
    const tv = rs.reduce((a, r) => a + (Number(r.venta) > 0 ? Number(r.venta) : 0), 0);
    for (const r of rs) out.set(r.id, tv > 0 ? (g * (Number(r.venta) > 0 ? Number(r.venta) : 0)) / tv : g / rs.length);
  }
  return out;
}
