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
 * - Sin rutas solo de hitos (decisión del 10-dic-2026): sus hitos van a la ruta de la actividad que los conduce
 *   (`embeberHitos`); se trazan rutas hasta tener las pedidas sin contar esas.
 * Con «Ending activity» (o en modo Free Float) solo entran las actividades que conducen a la actividad final.
 */
import { esLoe, holguraRelacion, holguraTotalRelacion, type ActividadCpm, type Rel } from './cpm';
import { celda } from './xer';
import { aMinutos } from './calendario';
import type { ModeloP6 } from './modelo';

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
  // Se trazan rutas hasta tener `max` que no sean solo de hitos (esas se reparten luego, decisión del 10-dic-2026)
  const esHito = (i: number) => acts[i].tipo === 'TT_Mile' || acts[i].tipo === 'TT_FinMile';
  const soloHitos = (k: number) => { for (const [i, [kk]] of rutas) if (kk === k && !esHito(i)) return false; return true; };
  let n = 1, reales = soloHitos(1) ? 0 : 1, c = 0;
  while (reales < op.max) {
    while (c < cand.length && rutas.has(cand[c])) c++;
    if (c >= cand.length) break;
    traza(cand[c], ++n);
    if (!soloHitos(n)) reales++;
  }
  // Conductora de un hito: su predecesora más crítica que está en una ruta real; si no, la sucesora más crítica
  const succs: { s: number; h: number }[][] = acts.map(() => []);
  for (const r of rels) {
    if (r.pred === r.succ || !valida(acts[r.pred]) || !valida(acts[r.succ])) continue;
    const h = holgura(acts, r);
    if (h != null) succs[r.pred].push({ s: r.succ, h });
  }
  const final2 = embeberHitos(rutas, esHito, (i, enRuta) => {
    const p = preds[i].filter(x => enRuta(x.p)).sort((a, b) => a.h - b.h || acts[b.p].EF! - acts[a.p].EF!)[0];
    if (p) return { j: p.p, antes: false };
    const s = succs[i].filter(x => enRuta(x.s)).sort((a, b) => a.h - b.h || acts[a.s].ES! - acts[b.s].ES!)[0];
    return s ? { j: s.s, antes: true } : null;
  });
  return { rutas: final2.rutas, n: final2.n, final };
}

/**
 * Rutas solo de hitos (decisión del 10-dic-2026, a pedido del usuario: no tienen sentido): sus hitos pasan a la
 * ruta de la actividad que los conduce (`conductora`: la predecesora, y el hito va justo después; o, si no hay, la
 * sucesora a la que se unen, y el hito va justo antes); los que no tienen ninguna en una ruta real se quedan sin
 * ruta. Luego se renumeran las rutas (1, 2, 3… en el orden que tenían) y el orden dentro de cada una.
 */
export function embeberHitos(
  rutas: Map<number, [number, number]>,
  esHito: (i: number) => boolean,
  conductora: (i: number, enRuta: (j: number) => boolean) => { j: number; antes: boolean } | null,
): { rutas: Map<number, [number, number]>; n: number; embebidos: number; quitados: number } {
  const porK = new Map<number, number[]>();
  for (const [i, [k]] of rutas) (porK.get(k) ?? porK.set(k, []).get(k)!).push(i);
  const falsas = new Set([...porK].filter(([, l]) => l.every(esHito)).map(([k]) => k));
  // Posición (ruta, orden fraccionario) de cada actividad; las de las rutas falsas quedan pendientes
  const pos = new Map<number, [number, number]>();
  const pend: number[] = [];
  for (const [i, [k, o]] of rutas) { if (falsas.has(k)) pend.push(i); else pos.set(i, [k, o]); }
  pend.sort((a, b) => rutas.get(a)![0] - rutas.get(b)![0] || rutas.get(a)![1] - rutas.get(b)![1]);
  let embebidos = 0;
  // En varias pasadas: un hito puede depender de otro hito que se embebe antes
  for (let cambio = true; cambio && pend.length;) {
    cambio = false;
    for (let x = 0; x < pend.length; x++) {
      const i = pend[x];
      const c = conductora(i, j => pos.has(j));
      if (!c) continue;
      const [k, o] = pos.get(c.j)!;
      // Justo después (o antes) de la conductora; si ya hay otros embebidos ahí, a continuación de ellos
      let oi = o + (c.antes ? -0.5 : 0.5);
      for (const [, [kk, oo]] of pos) if (kk === k && Math.abs(oo - oi) < 0.49 && oo !== o) oi = c.antes ? Math.min(oi, oo - 0.001) : Math.max(oi, oo + 0.001);
      pos.set(i, [k, oi]);
      pend.splice(x--, 1);
      embebidos++;
      cambio = true;
    }
  }
  // Renumerar rutas y órdenes
  const ks = [...new Set([...pos.values()].map(([k]) => k))].sort((a, b) => a - b);
  const nuevoK = new Map(ks.map((k, j) => [k, j + 1]));
  const out = new Map<number, [number, number]>();
  for (const k of ks) {
    const l = [...pos].filter(([, [kk]]) => kk === k).sort((a, b) => a[1][1] - b[1][1]);
    l.forEach(([i], j) => out.set(i, [nuevoK.get(k)!, j + 1]));
  }
  return { rutas: out, n: ks.length, embebidos, quitados: pend.length };
}

/**
 * Rutas guardadas en el XER (TASK.float_path / float_path_order: las de la última F9 o las que trajo P6), por
 * índice de TASK → [ruta, orden]; las rutas que son solo de hitos se reparten como al calcular (`embeberHitos`):
 * cada hito va a la ruta de su predecesora que termina más tarde o, si no tiene ninguna en una ruta, de su sucesora
 * más temprana. Vacío si el XER no trae rutas.
 */
export function rutasGuardadas(m: ModeloP6): Map<number, [number, number]> {
  const t = m.task, p = m.pred;
  const crudo = new Map<number, [number, number]>();
  if (t.idx.float_path === undefined) return crudo;
  t.filas.forEach((f, i) => { const k = Number(celda(t, f, 'float_path')); if (k) crudo.set(i, [k, Number(celda(t, f, 'float_path_order')) || 0]); });
  if (!crudo.size) return crudo;
  const predsDe = new Map<number, number[]>(), succsDe = new Map<number, number[]>();
  for (const f of p.filas) {
    const a = m.porId.get(celda(p, f, 'pred_task_id')), b = m.porId.get(celda(p, f, 'task_id'));
    if (a === undefined || b === undefined) continue;
    (predsDe.get(b) ?? predsDe.set(b, []).get(b)!).push(a);
    (succsDe.get(a) ?? succsDe.set(a, []).get(a)!).push(b);
  }
  const fecha = (i: number, c: string) => aMinutos(celda(t, t.filas[i], c)) ?? 0;
  const tipoDe = (i: number) => celda(t, t.filas[i], 'task_type');
  return embeberHitos(crudo, i => tipoDe(i) === 'TT_Mile' || tipoDe(i) === 'TT_FinMile', (i, enRuta) => {
    const pr = (predsDe.get(i) ?? []).filter(enRuta).sort((a, b) => fecha(b, 'early_end_date') - fecha(a, 'early_end_date'))[0];
    if (pr !== undefined) return { j: pr, antes: false };
    const su = (succsDe.get(i) ?? []).filter(enRuta).sort((a, b) => fecha(a, 'early_start_date') - fecha(b, 'early_start_date'))[0];
    return su !== undefined ? { j: su, antes: true } : null;
  }).rutas;
}
