/**
 * «Multiple Float Paths» de Primavera P6 (Schedule › Advanced): rutas de holgura numeradas 1, 2, 3…
 * que se guardan en TASK.float_path y su posición en TASK.float_path_order (decisión del 10-dic-2026).
 *
 * Reglas (las de la ayuda de Oracle y las que salen de los XER que programa P6 v22; validadas con las 100 rutas
 * que P6 dejó en el XER del 21-nov):
 * - Holgura de una relación: en modo Total Float, la holgura TOTAL de la relación (`holguraTotalRelacion`:
 *   fecha tardía de la sucesora − fecha a la que la empuja la predecesora); en modo Free Float, su holgura
 *   libre (`holguraRelacion`, 0 = conductora).
 * - Ruta 1: desde la actividad final (Ending activity; por defecto la que marca el fin del proyecto sin
 *   sucesoras) hacia atrás por la predecesora cuya relación es más crítica, hasta que no queda ninguna (las
 *   terminadas y los LOE no cuentan).
 * - Ruta 2, 3…: la semilla es la actividad aún sin ruta más crítica (Total Float: su holgura total; Free Float:
 *   la holgura acumulada de las relaciones hasta la actividad final) y se sigue hacia atrás igual; si la
 *   predecesora elegida ya está en una ruta, la nueva ruta se une a ella y termina ahí.
 * - Empates de predecesoras: la que aún no tiene ruta, luego la de inicio temprano más antiguo y luego el
 *   Activity ID. Empates de semillas: la que termina más tarde, la que empieza más tarde y el Activity ID.
 * - float_path_order = posición en la cadena, de la primera actividad (1) a la más cercana al fin.
 * Con «Ending activity» (o en modo Free Float) solo entran las actividades que conducen a la actividad final.
 */
import { esLoe, holguraRelacion, holguraTotalRelacion, type ActividadCpm, type Rel } from './cpm';

export interface OpcionesFloatPaths {
  /** Total Float (por defecto, como el XER del proyecto) o Free Float. */
  modo: 'total' | 'libre';
  /** Número de rutas a calcular. */
  max: number;
  /** Índice de la actividad final («Display multiple float paths ending with activity»); null = fin del proyecto. */
  final: number | null;
}

export interface ResultadoFloatPaths {
  /** Por actividad: [ruta, orden] (solo las que están en alguna ruta). */
  rutas: Map<number, [number, number]>;
  /** Número de rutas calculadas (puede ser menor que el pedido). */
  n: number;
  /** Actividad final usada. */
  final: number | null;
}

const valida = (a: ActividadCpm) => a.estado !== 'Terminada' && !esLoe(a) && a.EF != null;

/** Actividad que marca el fin del proyecto: la de fin temprano más tardío (ni LOE ni «As Late As Possible»), mejor sin sucesoras. */
export function actividadFinal(acts: ActividadCpm[], rels: Rel[], codigo: (i: number) => string): number | null {
  const conSucc = new Set<number>();
  for (const r of rels) if (valida(acts[r.succ])) conSucc.add(r.pred);
  let mejor: number | null = null;
  acts.forEach((a, i) => {
    if (!valida(a) || a.restriccion?.tipo === 'CS_ALAP') return;
    if (mejor == null) { mejor = i; return; }
    const m = acts[mejor];
    const d = a.EF! - m.EF! || (conSucc.has(mejor) ? 1 : 0) - (conSucc.has(i) ? 1 : 0) || (m.TF ?? 0) - (a.TF ?? 0) || (codigo(i) < codigo(mejor) ? 1 : -1);
    if (d > 0) mejor = i;
  });
  return mejor;
}

export function calcularFloatPaths(acts: ActividadCpm[], rels: Rel[], codigo: (i: number) => string, op: OpcionesFloatPaths): ResultadoFloatPaths {
  const rutas = new Map<number, [number, number]>();
  const final = op.final != null && valida(acts[op.final]) ? op.final : actividadFinal(acts, rels, codigo);
  if (final == null || op.max <= 0) return { rutas, n: 0, final };
  const libre = op.modo === 'libre';
  const holgura = libre ? holguraRelacion : holguraTotalRelacion;

  // Predecesoras válidas de cada actividad con la holgura de la relación
  const preds: { p: number; h: number }[][] = acts.map(() => []);
  for (const r of rels) {
    if (r.pred === r.succ || !valida(acts[r.pred]) || !valida(acts[r.succ])) continue;
    const h = holgura(acts, r);
    if (h != null) preds[r.succ].push({ p: r.pred, h });
  }

  // Red de la actividad final y holgura acumulada hasta ella (Dijkstra hacia atrás; holguras < 0 cuentan como 0)
  let acum: Map<number, number> | null = null;
  if (libre || op.final != null) {
    acum = new Map([[final, 0]]);
    const pend = new Set<number>([final]);
    while (pend.size) {
      let i = -1, d = Infinity;
      for (const k of pend) { const v = acum.get(k)!; if (v < d) { d = v; i = k; } }
      pend.delete(i);
      for (const { p, h } of preds[i]) {
        const v = d + Math.max(0, h);
        if (v < (acum.get(p) ?? Infinity)) { acum.set(p, v); pend.add(p); }
      }
    }
  }
  const dentro = (i: number) => !acum || acum.has(i);

  /** Predecesora más crítica (ver empates arriba). */
  const masCritica = (i: number): number | null => {
    let m: { p: number; h: number } | null = null;
    for (const x of preds[i]) {
      if (!dentro(x.p)) continue;
      if (!m) { m = x; continue; }
      if (x.h !== m.h) { if (x.h < m.h) m = x; continue; }
      const xa = rutas.has(x.p), ma = rutas.has(m.p);
      if (xa !== ma) { if (!xa) m = x; continue; }
      const d = acts[x.p].ES! - acts[m.p].ES!;
      if (d < 0 || (d === 0 && codigo(x.p) < codigo(m.p))) m = x;
    }
    return m ? m.p : null;
  };

  const traza = (semilla: number, k: number) => {
    const cadena = [semilla];
    rutas.set(semilla, [k, 0]);
    for (let i = semilla; ;) {
      const p = masCritica(i);
      if (p == null || rutas.has(p)) break;
      rutas.set(p, [k, 0]);
      cadena.push(p);
      i = p;
    }
    cadena.reverse().forEach((i, o) => rutas.set(i, [k, o + 1]));
  };

  traza(final, 1);
  const cand: number[] = [];
  acts.forEach((a, i) => { if (valida(a) && dentro(i)) cand.push(i); });
  const clave = (i: number) => (libre ? acum!.get(i)! : acts[i].TF ?? 0);
  const cod = cand.map(codigo);
  const pos = new Map(cand.map((i, j) => [i, j]));
  cand.sort((x, y) => clave(x) - clave(y) || acts[y].EF! - acts[x].EF! || acts[y].ES! - acts[x].ES!
    || (cod[pos.get(x)!] < cod[pos.get(y)!] ? -1 : cod[pos.get(x)!] > cod[pos.get(y)!] ? 1 : 0));
  let n = 1, c = 0;
  while (n < op.max) {
    while (c < cand.length && rutas.has(cand[c])) c++;
    if (c >= cand.length) break;
    traza(cand[c], ++n);
  }
  return { rutas, n, final };
}
