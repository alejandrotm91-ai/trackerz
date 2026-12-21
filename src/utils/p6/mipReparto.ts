/**
 * Fase 2 de la concurrencia en «Window Analysis · MIP 3.4» (decisión del 21-dic-2026, a pedido del usuario: la
 * responsabilidad la asigna a mano un profesional que revisa las comunicaciones del proyecto). Por cada cadena de
 * retraso de una ventana el analista elige la parte responsable —Owner, Contractor o Neutral (terceros / fuerza
 * mayor)— con una referencia (cartas, RFI…) y notas; con eso se reparte el retraso por avance de la ventana
 * (AACE RP 29R-03 §4.1 / §4.2):
 *
 * - D = retraso por avance de la ventana (Progress, días calendario; si es ≤ 0 no hay nada que repartir).
 * - Cada parte p alcanza x_p = mín(D, mayor retraso propio —but-for— de sus cadenas). Se supone que los retrasos
 *   propios se solapan desde el inicio del período (la prueba but-for da magnitudes, no fechas), así cada día de
 *   0 a D está cubierto por las partes cuyo x_p llega a él.
 * - Un día cubierto por una cadena sin asignar con retraso propio es «Pending» (su clasificación podría cambiar).
 * - Si no: Neutral → excusable no compensable (EN); Owner y Contractor a la vez → EN por concurrencia; solo Owner →
 *   excusable compensable (EC); solo Contractor → no excusable (NE); ninguna → «Unexplained» (las cadenas
 *   explican menos que el Progress de la ventana).
 *
 * Las asignaciones se guardan por usuario en el servidor (`/api/prefs/p6_mip_asignaciones`, copia en localStorage
 * `p6.ventanas.asig`): no se guardan los XER, así que se identifican por proyecto + fechas de datos de N y N+1 y,
 * cada cadena, por sus Activity ID (la cadena actual toma la asignación guardada con la que comparte más
 * actividades, así sigue valiendo si cambia un poco con otro umbral de casi crítica).
 */
import { apiFetch } from '../api';
import type { CadenaRetraso, Ventana } from './mip34';

export type Parte = '' | 'owner' | 'contractor' | 'neutral';
export const PARTES: { k: Parte; etq: string; corto: string; color: string; fondo: string }[] = [
  { k: '', etq: 'Unassigned', corto: '?', color: '#5A6A74', fondo: '#F1F5F9' },
  { k: 'owner', etq: 'Owner', corto: 'Owner', color: '#1D4ED8', fondo: '#DBEAFE' },
  { k: 'contractor', etq: 'Contractor', corto: 'Contractor', color: '#B30000', fondo: '#FDE2E2' },
  { k: 'neutral', etq: 'Neutral (third party / force majeure)', corto: 'Neutral', color: '#6D28D9', fondo: '#EDE9FE' },
];
export const parteDe = (k: Parte) => PARTES.find(p => p.k === k) ?? PARTES[0];

/** Clases del reparto (AACE 29R-03 §4.1) con su color. */
export const CLASES_REPARTO = [
  { k: 'ec', etq: 'Excusable compensable (Owner)', corto: 'EC', color: '#1D4ED8' },
  { k: 'en', etq: 'Excusable non-compensable (concurrent or neutral)', corto: 'EN', color: '#6D28D9' },
  { k: 'ne', etq: 'Non-excusable (Contractor)', corto: 'NE', color: '#B30000' },
  { k: 'pendiente', etq: 'Pending (chains not assigned)', corto: 'Pending', color: '#F59E0B' },
  { k: 'sinExplicar', etq: 'Unexplained by the chains', corto: 'Unexpl.', color: '#94A3B8' },
] as const;

export interface AsigCadena {
  /** Activity ID de la cadena cuando se asignó (para reconocerla). */
  acts: string[];
  parte: Parte;
  ref?: string;
  nota?: string;
  fecha?: string;
}
export interface AsigVentana { cadenas: AsigCadena[]; nota?: string }
export type Asignaciones = Record<string, AsigVentana>;

export const claveVentana = (w: Ventana) => `${w.a.proyecto || w.a.nombreProyecto}|${w.a.fechaDatos}|${w.b.fechaDatos}`;

/** Asignación guardada de una cadena: la que comparte más Activity ID con ella (al menos uno). */
export function asigDeCadena(av: AsigVentana | undefined, ch: CadenaRetraso): AsigCadena | null {
  if (!av) return null;
  const mias = new Set(ch.acts.map(a => a.codigo));
  let mejor: AsigCadena | null = null, n = 0;
  for (const a of av.cadenas) {
    const k = a.acts.filter(c => mias.has(c)).length;
    if (k > n || (k === n && k > 0 && mejor && a.acts.length === mias.size && mejor.acts.length !== mias.size)) { mejor = a; n = k; }
  }
  return n > 0 ? mejor : null;
}

/** Devuelve las asignaciones de la ventana con la de la cadena cambiada (sustituye las que comparten actividades con ella). */
export function ponerAsig(av: AsigVentana | undefined, ch: CadenaRetraso, cambio: Partial<AsigCadena>): AsigVentana {
  const prev = asigDeCadena(av, ch);
  const mias = new Set(ch.acts.map(a => a.codigo));
  const otras = (av?.cadenas ?? []).filter(a => a !== prev && !a.acts.every(c => mias.has(c)));
  const nueva: AsigCadena = { parte: '', ...prev, ...cambio, acts: [...mias].slice(0, 60), fecha: new Date().toISOString() };
  const vacia = !nueva.parte && !nueva.ref?.trim() && !nueva.nota?.trim();
  return { ...av, cadenas: vacia ? otras : [...otras, nueva] };
}

export interface Reparto {
  /** Retraso por avance de la ventana que se reparte (≥ 0). */
  D: number;
  ec: number;
  en: number;
  /** Parte de EN por concurrencia Owner + Contractor. */
  concurrente: number;
  ne: number;
  pendiente: number;
  sinExplicar: number;
  /** Mayor retraso propio de cada parte (sin tope). */
  max: Record<Exclude<Parte, ''> | 'sin', number>;
  /** Cadenas con retraso propio sin asignar. */
  sinAsignar: number;
}

const r1 = (x: number) => Math.round(x * 10) / 10;

export function repartir(dAvance: number | null, cadenas: { propio: number; parte: Parte }[]): Reparto {
  const D = Math.max(0, dAvance ?? 0);
  const max = { owner: 0, contractor: 0, neutral: 0, sin: 0 };
  for (const c of cadenas) if (c.propio > 0) { const k = c.parte || 'sin'; max[k] = Math.max(max[k], c.propio); }
  const x = { owner: Math.min(D, max.owner), contractor: Math.min(D, max.contractor), neutral: Math.min(D, max.neutral), sin: Math.min(D, max.sin) };
  const cortes = [...new Set([0, D, x.owner, x.contractor, x.neutral, x.sin])].sort((a, b) => a - b);
  const out: Reparto = { D: r1(D), ec: 0, en: 0, concurrente: 0, ne: 0, pendiente: 0, sinExplicar: 0, max, sinAsignar: cadenas.filter(c => c.propio > 0 && !c.parte).length };
  for (let k = 1; k < cortes.length; k++) {
    const a = cortes[k - 1], b = cortes[k], len = b - a;
    if (len <= 0 || b > D) continue;
    const cubre = (p: keyof typeof x) => x[p] >= b;
    if (cubre('sin')) out.pendiente += len;
    else if (cubre('neutral')) out.en += len;
    else if (cubre('owner') && cubre('contractor')) { out.en += len; out.concurrente += len; }
    else if (cubre('owner')) out.ec += len;
    else if (cubre('contractor')) out.ne += len;
    else out.sinExplicar += len;
  }
  out.ec = r1(out.ec); out.en = r1(out.en); out.concurrente = r1(out.concurrente); out.ne = r1(out.ne); out.pendiente = r1(out.pendiente); out.sinExplicar = r1(out.sinExplicar);
  return out;
}

/** Reparto de una ventana con las asignaciones guardadas (null si no se calcularon las cadenas). */
export function repartoVentana(w: Ventana, asig: Asignaciones): Reparto | null {
  if (!w.concurrencia) return null;
  const av = asig[claveVentana(w)];
  return repartir(w.dAvance, w.concurrencia.cadenas.map(ch => ({ propio: ch.propio, parte: asigDeCadena(av, ch)?.parte ?? '' })));
}

export function sumarRepartos(rs: (Reparto | null)[]) {
  const s = { D: 0, ec: 0, en: 0, concurrente: 0, ne: 0, pendiente: 0, sinExplicar: 0, sinAsignar: 0 };
  for (const r of rs) if (r) (Object.keys(s) as (keyof typeof s)[]).forEach(k => { s[k] += r[k]; });
  (Object.keys(s) as (keyof typeof s)[]).forEach(k => { s[k] = r1(s[k]); });
  return s;
}

// ── Guardado ──────────────────────────────────────────────────────────────────────────────────
const URL = '/api/prefs/p6_mip_asignaciones';
const LOCAL = 'p6.ventanas.asig';
const valida = (d: unknown): Asignaciones => {
  if (!d || typeof d !== 'object') return {};
  const out: Asignaciones = {};
  for (const [k, v] of Object.entries(d as Record<string, AsigVentana>)) {
    if (!v || !Array.isArray(v.cadenas)) continue;
    out[k] = { nota: typeof v.nota === 'string' ? v.nota : undefined, cadenas: v.cadenas.filter(c => c && Array.isArray(c.acts) && PARTES.some(p => p.k === c.parte)) };
  }
  return out;
};
export function leerAsigLocal(): Asignaciones {
  try { return valida(JSON.parse(localStorage.getItem(LOCAL) || '{}')); } catch { return {}; }
}
export async function leerAsignaciones(): Promise<Asignaciones> {
  const res = await apiFetch(URL, { cache: 'no-store' }, [404]);
  if (res.status === 404) return leerAsigLocal();
  const d = await res.json().catch(() => null);
  const a = valida(d?.asig);
  try { localStorage.setItem(LOCAL, JSON.stringify(a)); } catch { /* sin almacenamiento local */ }
  return a;
}
export async function escribirAsignaciones(a: Asignaciones) {
  // Sin ventanas vacías
  const limpio: Asignaciones = {};
  for (const [k, v] of Object.entries(a)) if (v.cadenas.length || v.nota?.trim()) limpio[k] = v;
  try { localStorage.setItem(LOCAL, JSON.stringify(limpio)); } catch { /* sin almacenamiento local */ }
  await apiFetch(URL, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ asig: limpio }) });
}
