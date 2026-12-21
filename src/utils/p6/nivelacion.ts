/**
 * Nivelación de un conjunto de actividades (p. ej. la instalación de compuertas de un subcontratista)
 * reorganizando su lógica de cuadrillas, como se haría a mano en P6:
 *
 *  1. Los enlaces INTERNOS del conjunto (de una actividad del conjunto a otra) son la secuencia de
 *     cuadrilla actual: se quitan. Los EXTERNOS (flete, inicio de montaje, hitos de fin…) se respetan.
 *  2. Sin esos enlaces, el CPM dice cuándo puede empezar cada actividad (su disponibilidad: llegada
 *     del equipo, frente liberado…) y su inicio tardío (urgencia).
 *  3. Se reparten las actividades entre N cuadrillas (programación en serie): cada cuadrilla toma una
 *     estructura completa (CAP) y la instala de continuo; solo la deja si lo que falta no llega pronto.
 *     Dentro de una estructura, primero lo que llega antes y del mismo tipo (Unit) seguido.
 *  4. Cada cuadrilla queda como una cadena FS. Se evita crear ciclos y se marcan los extremos abiertos.
 *     Enlaces de cuadrilla (decisión del 3-dic-2026): solo entre actividades del conjunto, del MISMO bloque
 *     de instalación (estructura/CAP, p. ej. la Trampa de Rocas) y solo si el equipo de la sucesora ya está
 *     en obra cuando termina la predecesora; una cuadrilla que pasa a otro bloque no deja enlace.
 *  5. Línea base: lo que va tarde respecto de su fin de línea base es lo más urgente (prioridad por su
 *     inicio de línea base); una opción no puede dejar fuera de línea base algo que la cumplía y vale la pena
 *     también si recupera línea base aunque no aplane el histograma.
 *
 * Todo se calcula sin tocar el modelo (vista previa); `aplicarNivelacion` escribe los cambios.
 */
import { celda } from './xer';
import { entradasCpm, lagSsDesdeInicioTemprano, type ModeloP6 } from './modelo';
import { buclesLogica, programar, type ActividadCpm, type Rel } from './cpm';
import { agregarRelacion, editarActividad, eliminarRelacion, relacionesDeBucles, type Cambio } from './edicion';
import { faseDe, repartir } from './uso';

export interface ElementoNivel {
  i: number;           // fila de TASK
  cod: string;
  nombre: string;
  grupo: string;       // estructura (CAP)
  tipo: string;        // tipo de equipo (Unit)
  dur: number;         // duración restante (minutos de trabajo)
  cant: number;        // unidades restantes (Remaining Units)
  blFin: number | null; // fin de línea base (minutos) o null
}

export interface NuevaRel { pred: number; succ: number; tipo: Rel['tipo']; lag: number; motivo: 'crew' | 'close'; /** Enlace de cuadrilla FS pasado a SS como último recurso (solape). */ aSS?: boolean; /** Desfase para terminar en la línea base (`lagALineaBase`). */ aLB?: boolean }

/**
 * Bloque de instalación de cada actividad por la WBS (decisión del 3-dic-2026): la estructura donde está el
 * equipo, p. ej. «3.4.1 Trampa de Rocas» para 3.4.1.7.F (… › 3.4.1 Trampa de Rocas › A Compuertas › 1 Compuerta…).
 * Es el padre del WBS más alto de la actividad cuyo nombre contiene el SCAP del conjunto (sin la «s» final:
 * «Compuertas» → «compuerta»). Sin ese WBS, null (se usa el CAP). Devuelve una función por fila de TASK.
 */
export function bloquesInstalacion(m: ModeloP6, scap: string): (i: number) => string | null {
  const w = m.xer.tablas.get('PROJWBS');
  const norm = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const raiz = norm(scap.trim()).replace(/s$/, '');
  const porId = new Map<string, string[]>();
  for (const f of w?.filas || []) porId.set(celda(w!, f, 'wbs_id'), f);
  const cache = new Map<string, string | null>();
  const etiqueta = (id: string) => {
    const cods: string[] = [];
    let f = porId.get(id);
    const nombre = f ? celda(w!, f, 'wbs_name') : '';
    while (f && celda(w!, f, 'proj_node_flag') !== 'Y') { cods.unshift(celda(w!, f, 'wbs_short_name')); f = porId.get(celda(w!, f, 'parent_wbs_id')); }
    return `${cods.join('.')} ${nombre}`.trim();
  };
  const bloqueDeWbs = (id: string): string | null => {
    if (cache.has(id)) return cache.get(id)!;
    let res: string | null = null;
    if (raiz && w) {
      let alto: string[] | undefined;
      for (let f = porId.get(id); f && celda(w, f, 'proj_node_flag') !== 'Y'; f = porId.get(celda(w, f, 'parent_wbs_id'))) if (norm(celda(w, f, 'wbs_name')).includes(raiz)) alto = f;
      const padre = alto ? celda(w, alto, 'parent_wbs_id') : '';
      if (padre && porId.has(padre) && celda(w, porId.get(padre)!, 'proj_node_flag') !== 'Y') res = etiqueta(padre);
    }
    cache.set(id, res);
    return res;
  };
  return (i: number) => bloqueDeWbs(celda(m.task, m.task.filas[i], 'wbs_id'));
}

/** Tolerancia para comparar con la línea base: media jornada. */
const TOL_LB = 240;
/**
 * Actividades del conjunto (pendientes, con duración y con línea base) que terminan después de su fin de línea
 * base, y la suma de su atraso en días calendario.
 */
export function atrasoLB(d: Diagnostico, r: Resultado): { tarde: number[]; dias: number } {
  const tarde: number[] = [];
  let dias = 0;
  for (const e of d.elementos) {
    if (e.blFin == null || !r.holgura.has(e.i)) continue;
    const fin = r.fin.get(e.i);
    if (fin == null || fin <= e.blFin + TOL_LB) continue;
    tarde.push(e.i);
    dias += (fin - e.blFin) / 1440;
  }
  return { tarde, dias };
}

export interface Propuesta {
  cuadrillas: number;
  tope: number;
  /** Secuencia de cada cuadrilla (índices de TASK) con sus fechas simuladas. */
  secuencias: { i: number; ini: number; fin: number }[][];
  /** Filas de TASKPRED internas que se quitan. */
  quitar: number[];
  /** Enlaces nuevos (índices de TASK; desfase en minutos de trabajo del calendario de la predecesora). */
  agregar: NuevaRel[];
  /** Enlaces que no se crean porque cerrarían un ciclo con la lógica externa. */
  omitidos: [number, number][];
  /** Actividades que quedarían sin sucesora (extremo abierto). */
  abiertas: number[];
  /** Resultado del CPM con la nueva lógica. */
  despues: Resultado;
  /** Enlaces de cuadrilla no creados hacia actividades que llegan tarde (no conducen y arrastrarían su holgura). */
  sinArrastre: number;
  /** Actividades por debajo de su holgura objetivo (0, o su límite si llegan tarde). */
  deficit: number[];
  /** Pasos de una cuadrilla a otro bloque de instalación (estructura): no se enlazan. */
  otroBloque: number;
  /** Pasos dentro del bloque sin enlace porque el equipo de la siguiente aún no está en obra al terminar la anterior. */
  sinLlegada: number;
  /** Enlaces de cuadrilla FS pasados a SS (último recurso, `ajustarSS`). */
  aSS: number;
  /** Enlaces de cuadrilla con desfase para que la sucesora no termine antes de su línea base (`lagALineaBase`). */
  aLB?: number;
  /**
   * Duraciones acortadas como último recurso (`acortarDuraciones`): duración restante (la original si no ha
   * empezado) antes y después, en minutos de trabajo.
   */
  duraciones: { i: number; de: number; a: number }[];
  /** Sin nueva lógica de cuadrillas: se mantienen las relaciones actuales (solo se acortan duraciones). */
  logicaActual?: boolean;
  /** Instalación en paralelo: sin enlaces entre instalaciones del conjunto, cada una empieza al llegar su equipo. */
  paralelo?: boolean;
}

/**
 * Actividades que quedan por debajo de su holgura objetivo: 0, o su propio límite si ni con cuadrillas
 * ilimitadas llega a 0 (equipo que llega tarde). Tolerancia: media jornada.
 */
export function deficitHolgura(d: Diagnostico, r: Resultado): number[] {
  const out: number[] = [];
  for (const [i, h] of r.holgura) {
    if (h == null) continue;
    const lib = d.libre.holgura.get(i);
    const objetivo = Math.min(0, lib ?? 0);
    if (h < objetivo - 240) out.push(i);
  }
  return out;
}

export interface Resultado {
  ini: Map<number, number>;
  fin: Map<number, number>;
  finConjunto: number;
  finProyecto: number;
  holgura: Map<number, number | null>;
  /** Bucles de lógica (relaciones circulares) de todo el proyecto con esta lógica: sus actividades. */
  bucles: number[][];
}

export interface Diagnostico {
  elementos: ElementoNivel[];
  antes: Resultado;
  /** Fila TASKPRED de cada enlace interno actual. */
  internos: number[];
  /** Disponibilidad (inicio temprano sin enlaces internos) y urgencia (inicio tardío). */
  disp: Map<number, number>;
  tarde: Map<number, number>;
  /** Hallazgos legibles. */
  hallazgos: string[];
  /** Programación con cuadrillas ilimitadas (sin enlaces internos): el mejor caso posible solo con secuencias. */
  libre: Resultado;
  /**
   * Holgura objetivo de la nivelación: 0 o, si algo llega tan tarde que ni con cuadrillas ilimitadas
   * se alcanza 0, la mejor posible (la peor holgura del caso ilimitado). En minutos de trabajo.
   */
  objetivo: number;
  /** Actividades que no pueden llegar a holgura 0 solo con secuencias, con lo que las retiene. */
  limitantes: { i: number; holgura: number; motivo: number | null; inicio: number }[];
  /** Enlaces que cierran las actividades sin ninguna sucesora externa (a la sucesora común de su estructura). */
  cierres: Rel[];
  /**
   * Enlaces ajenos (decisión del 7-dic-2026, opción `quitarAjenas`): filas de TASKPRED que unen una actividad del
   * conjunto con una INSTALACIÓN pendiente de otro capítulo (primer tramo del Activity ID distinto; p. ej. la bomba
   * sumidero 16.8.4.22.F que conducía a 6.5.2.3.F). Se quitan en todas las opciones; `ajenasPar` = «pred|succ».
   */
  ajenas: number[];
  ajenasPar: Set<string>;
  /**
   * Enlaces internos que rompen los bucles de lógica que están dentro del conjunto (decisión del 7-dic-2026): el
   * menor número posible, del más reciente al más antiguo (task_pred_id). Se quitan en todas las opciones (también
   * con la lógica actual) y `antes` se calcula ya sin ellos, porque con el bucle sus fechas no son fiables.
   * Sus pares «pred|succ» van también en `ajenasPar` (las relaciones que no se usan).
   */
  rotos: number[];
  /** Lógica actual sin los enlaces ajenos (= `antes` si no hay). */
  base: Resultado;
}

/** Relaciones del modelo para la nivelación: sin los enlaces ajenos que se quitan. */
function relsDe(m: ModeloP6, d: Pick<Diagnostico, 'ajenasPar'>): Rel[] {
  const { rels } = entradasCpm(m);
  return d.ajenasPar.size ? rels.filter(r => !d.ajenasPar.has(`${r.pred}|${r.succ}`)) : rels;
}

/** Capítulo de una actividad: el primer tramo de su Activity ID (6.5.2.3.F → 6). */
const capituloDe = (cod: string) => cod.split('.')[0].trim().toUpperCase();

/** Cierra las actividades del conjunto sin sucesora externa con la sucesora externa más común de su estructura. */
function cerrarExtremos(acts: ActividadCpm[], externas: Rel[], elementos: ElementoNivel[], set: Set<number>): Rel[] {
  const grupo = new Map(elementos.map(e => [e.i, e.grupo]));
  const conSucc = new Set(externas.map(r => r.pred));
  const succs: number[][] = acts.map(() => []);
  for (const r of externas) succs[r.pred].push(r.succ);
  const alcanza = (desde: number, hasta: number) => {
    const visto = new Uint8Array(acts.length), pila = [desde];
    while (pila.length) { const x = pila.pop()!; if (x === hasta) return true; if (visto[x]) continue; visto[x] = 1; for (const y of succs[x]) if (!visto[y]) pila.push(y); }
    return false;
  };
  const out: Rel[] = [];
  for (const e of elementos) {
    if (!ACTIVA(acts[e.i]) || conSucc.has(e.i)) continue;
    const votos = new Map<string, { succ: number; tipo: Rel['tipo']; n: number }>();
    for (const r of externas) {
      if (set.has(r.succ) || !set.has(r.pred) || grupo.get(r.pred) !== e.grupo) continue;
      const k = `${r.succ}|${r.tipo}`;
      const v = votos.get(k) ?? { succ: r.succ, tipo: r.tipo, n: 0 };
      v.n++; votos.set(k, v);
    }
    const mejor = [...votos.values()].sort((a, b) => b.n - a.n)[0];
    if (mejor && !alcanza(mejor.succ, e.i)) { out.push({ pred: e.i, succ: mejor.succ, tipo: mejor.tipo, lag: 0 }); succs[e.i].push(mejor.succ); }
  }
  return out;
}

const ACTIVA = (a: ActividadCpm) => a.estado !== 'Terminada';
/** Pendiente y con trabajo (duración restante > 0): las de duración 0 son comodines (p. ej. fechas provisionales). */
const conDuracion = (a: ActividadCpm) => ACTIVA(a) && a.durRest > 0;

/** Programa el modelo con la lista de relaciones dada (sin escribir nada). */
function simular(m: ModeloP6, acts: ActividadCpm[], rels: Rel[], conjunto: number[], durs?: Map<number, number>): Resultado {
  const copia = acts.map((a, k) => ({ ...a, durRest: durs?.get(k) ?? a.durRest, ES: undefined, EF: undefined, LS: undefined, LF: undefined, TF: undefined, FFl: undefined, inicioSS: undefined, lagConsumido: undefined }));
  const res = programar(copia, rels, { fechaDatos: m.fechaDatos, finProyecto: m.finProyecto, lagSsDesdeInicioTemprano: lagSsDesdeInicioTemprano(m) });
  const ini = new Map<number, number>(), fin = new Map<number, number>(), holgura = new Map<number, number | null>();
  let finConjunto = -Infinity;
  for (const i of conjunto) {
    const a = copia[i];
    ini.set(i, a.ES ?? a.inicioReal ?? 0);
    fin.set(i, a.EF ?? a.finReal ?? 0);
    // Las actividades sin duración (fechas provisionales, comodines) no cuentan en fin ni holgura
    if (!conDuracion(acts[i])) continue;
    holgura.set(i, a.TF ?? null);
    finConjunto = Math.max(finConjunto, a.EF ?? 0);
  }
  return { ini, fin, finConjunto, finProyecto: res.finTemprano, holgura, bucles: res.bucles };
}

/** Diagnóstico del conjunto: lógica actual, disponibilidad real y hallazgos. */
export function diagnosticar(m: ModeloP6, conjunto: number[], grupoDe: (i: number) => string, tipoDe: (i: number) => string, blFinDe: (i: number) => number | null = () => null, opciones: { quitarAjenas?: boolean } = {}): Diagnostico {
  const t = m.task, p = m.pred;
  const { acts, rels: relsTodas } = entradasCpm(m);
  const set = new Set(conjunto);
  const tr = m.xer.tablas.get('TASKRSRC');
  const cant = new Map<string, number>();
  for (const f of tr?.filas || []) cant.set(celda(tr!, f, 'task_id'), (cant.get(celda(tr!, f, 'task_id')) ?? 0) + (Number(celda(tr!, f, 'remain_qty')) || 0));
  const elementos: ElementoNivel[] = conjunto.map(i => {
    const f = t.filas[i];
    return { i, cod: celda(t, f, 'task_code'), nombre: celda(t, f, 'task_name'), grupo: grupoDe(i) || '(no CAP)', tipo: tipoDe(i) || '(no Unit)', dur: acts[i].durRest, cant: cant.get(celda(t, f, 'task_id')) ?? 0, blFin: blFinDe(i) };
  });
  // Enlaces internos actuales (por fila de TASKPRED)
  const porIE = new Map(elementos.map(e => [e.i, e]));
  const internos: number[] = [];
  p.filas.forEach((f, k) => {
    const a = m.porId.get(celda(p, f, 'pred_task_id')), b = m.porId.get(celda(p, f, 'task_id'));
    if (a !== undefined && b !== undefined && set.has(a) && set.has(b)) internos.push(k);
  });
  // Bucles dentro del conjunto: se rompen con el menor número de enlaces internos (el más reciente primero)
  const rotos: number[] = [], rotosPar = new Set<string>();
  let relsSin = relsTodas;
  {
    const deBucle = () => { const comp = new Map<number, number>(); buclesLogica(acts.length, relsSin).forEach((b, k) => { if (b.every(i => set.has(i))) for (const i of b) comp.set(i, k); }); return comp; };
    let comp = deBucle();
    if (comp.size) {
      const cand = internos.slice().sort((x, y) => (Number(celda(p, p.filas[y], 'task_pred_id')) || 0) - (Number(celda(p, p.filas[x], 'task_pred_id')) || 0));
      for (const k of cand) {
        if (!comp.size) break;
        const f = p.filas[k];
        const a = m.porId.get(celda(p, f, 'pred_task_id'))!, b = m.porId.get(celda(p, f, 'task_id'))!;
        if (comp.get(a) === undefined || comp.get(a) !== comp.get(b)) continue; // ya no está en un bucle
        rotos.push(k); rotosPar.add(`${a}|${b}`);
        relsSin = relsTodas.filter(r => !rotosPar.has(`${r.pred}|${r.succ}`));
        comp = deBucle();
      }
    }
  }
  const antes = simular(m, acts, relsSin, conjunto);
  // Enlaces ajenos: con una instalación pendiente de otro capítulo (no es la restricción real de la cuadrilla)
  const ajenas: number[] = [];
  const ajenasPar = new Set<string>(rotosPar);
  if (opciones.quitarAjenas) {
    const codI = (i: number) => celda(t, t.filas[i], 'task_code');
    p.filas.forEach((f, k) => {
      const a = m.porId.get(celda(p, f, 'pred_task_id')), b = m.porId.get(celda(p, f, 'task_id'));
      if (a === undefined || b === undefined || set.has(a) === set.has(b)) return;
      const dentro = set.has(a) ? a : b, fuera = set.has(a) ? b : a;
      if (!ACTIVA(acts[dentro]) || !ACTIVA(acts[fuera])) return;
      if (faseDe(celda(t, t.filas[fuera], 'task_name')) !== 'montaje') return;
      if (capituloDe(codI(fuera)) === capituloDe(codI(dentro))) return;
      ajenas.push(k); ajenasPar.add(`${a}|${b}`);
    });
  }
  const rels = ajenasPar.size ? relsTodas.filter(r => !ajenasPar.has(`${r.pred}|${r.succ}`)) : relsTodas;
  const base = ajenas.length ? simular(m, acts, rels, conjunto) : antes;
  // Bucles que siguen (los que no están solo dentro del conjunto): hay que quitarlos a mano
  const buclesIni = buclesLogica(acts.length, relsTodas);
  const externasOrig = rels.filter(r => !(set.has(r.pred) && set.has(r.succ)));
  // Las que no tienen ninguna sucesora fuera del conjunto se cierran ya (antes de calcular el mejor caso)
  // con la sucesora externa más común de su estructura: si no, su holgura no significa nada
  const cierres = cerrarExtremos(acts, externasOrig, elementos, set);
  const externas = [...externasOrig, ...cierres];
  const libre = simular(m, acts, externas, conjunto);
  const disp = libre.ini;
  const tarde = new Map<number, number>();
  const limitantes: Diagnostico['limitantes'] = [];
  {
    const copia = acts.map(a => ({ ...a }));
    programar(copia, externas, { fechaDatos: m.fechaDatos, finProyecto: m.finProyecto, lagSsDesdeInicioTemprano: lagSsDesdeInicioTemprano(m) });
    for (const i of conjunto) tarde.set(i, copia[i].LS ?? copia[i].ES ?? 0);
    // Las que aun con cuadrillas ilimitadas quedan con holgura negativa, y qué las retiene (la predecesora conductora)
    for (const i of conjunto) {
      const h = copia[i].TF;
      if (!conDuracion(acts[i]) || h == null || h >= 0) continue;
      let motivo: number | null = null, mejor = -Infinity;
      for (const r of externas) {
        if (r.succ !== i) continue;
        const pr = copia[r.pred];
        const base = r.tipo === 'SS' || r.tipo === 'SF' ? pr.ES : pr.EF;
        if (base == null) continue;
        const v = base + r.lag;
        if (v > mejor) { mejor = v; motivo = r.pred; }
      }
      limitantes.push({ i, holgura: h, motivo, inicio: copia[i].ES ?? m.fechaDatos });
    }
    limitantes.sort((a, b) => a.holgura - b.holgura);
  }
  const peorLibre = Math.min(...[...libre.holgura.entries()].filter(([i, v]) => v != null && ACTIVA(acts[i])).map(([, v]) => v as number));
  const objetivo = Math.min(0, isFinite(peorLibre) ? peorLibre : 0);

  // Hallazgos
  const hallazgos: string[] = [];
  // Bucles de lógica (decisión del 7-dic-2026): con uno, las fechas de sus actividades y de lo que cuelga de ellas
  // no son fiables (también las de este conjunto y el fin del proyecto); los que están entre enlaces internos del
  // conjunto los quita la nivelación, los demás hay que quitarlos a mano (Relationships) antes de nivelar
  if (buclesIni.length) {
    const rels = relacionesDeBucles(m, buclesIni);
    const cod = (i: number) => celda(t, t.filas[i], 'task_code');
    const quita = (b: number[]) => rotos.filter(k => b.includes(m.porId.get(celda(p, p.filas[k], 'task_id'))!))
      .map(k => `${cod(m.porId.get(celda(p, p.filas[k], 'pred_task_id'))!)} → ${cod(m.porId.get(celda(p, p.filas[k], 'task_id'))!)}`);
    hallazgos.unshift(`CIRCULAR RELATIONSHIPS: the current logic has ${buclesIni.length} loop(s); with a loop the dates are not reliable. `
      + rels.map((l, k) => {
        const q = quita(buclesIni[k]);
        return `[${l.join(' · ')}]${q.length ? ` inside this set: ${q.join(', ')} is removed in every option and the "before" figures are calculated without it` : ' — not only in this set: remove it by hand (Relationships) and press F9 before leveling'}.`;
      }).join(' '));
  }
  const espera = (i: number) => acts[i].cal.entre(disp.get(i)!, antes.ini.get(i)!);
  const diasCal = (i: number, min: number) => Math.round(min / (acts[i].cal.horasDia * 60));
  const nom = (i: number) => celda(t, t.filas[i], 'task_code');
  // a) Esperas por la secuencia de cuadrilla: la actividad ya podría empezar y la cadena la retrasa
  const esperas = conjunto.filter(i => ACTIVA(acts[i]) && diasCal(i, espera(i)) >= 5).sort((a, b) => espera(b) - espera(a));
  if (esperas.length) hallazgos.push(`${esperas.length} activities could start earlier (their equipment is already on site) but wait for the crew chain: ${esperas.slice(0, 6).map(i => `${nom(i)} +${diasCal(i, espera(i))}d`).join(', ')}${esperas.length > 6 ? '…' : ''}`);
  // b) Cadenas que saltan de estructura dejando otra a medias
  let saltos = 0;
  const grupoI = new Map(elementos.map(e => [e.i, e.grupo]));
  for (const k of internos) {
    const f = p.filas[k];
    const a = m.porId.get(celda(p, f, 'pred_task_id'))!, b = m.porId.get(celda(p, f, 'task_id'))!;
    if (grupoI.get(a) !== grupoI.get(b)) saltos++;
  }
  if (saltos) hallazgos.push(`${saltos} crew links jump from one structure (installation block) to another; the new logic only links installations of the same block.`);
  // b2) Instalaciones atadas a otra de OTRO bloque aunque su equipo ya está en obra (p. ej. una compuerta de la
  //     Trampa de Rocas que espera la instalación de otra estructura)
  const atadas: string[] = [];
  for (const k of internos) {
    const f = p.filas[k];
    const a = m.porId.get(celda(p, f, 'pred_task_id'))!, b = m.porId.get(celda(p, f, 'task_id'))!;
    if (grupoI.get(a) === grupoI.get(b) || !ACTIVA(acts[b])) continue;
    const dEsp = diasCal(b, espera(b));
    if (dEsp >= 1) atadas.push(`${nom(b)} ← ${nom(a)} (+${dEsp}d)`);
  }
  if (atadas.length) hallazgos.push(`${atadas.length} installations wait for one in another structure although their equipment is already on site: ${atadas.slice(0, 6).join(', ')}${atadas.length > 6 ? '…' : ''}`);
  // c) Enlaces SS internos: dos frentes a la vez en la misma estructura
  const ss = internos.filter(k => celda(p, p.filas[k], 'pred_type') === 'PR_SS').length;
  if (ss) hallazgos.push(`${ss} internal SS links run two gates of the same structure in parallel (a second crew that appears and disappears).`);
  // d) Sin enlace de cuadrilla (aisladas) y extremos abiertos
  const conInterno = new Set<number>();
  for (const k of internos) { const f = p.filas[k]; conInterno.add(m.porId.get(celda(p, f, 'pred_task_id'))!); conInterno.add(m.porId.get(celda(p, f, 'task_id'))!); }
  const aisladas = conjunto.filter(i => !conInterno.has(i) && ACTIVA(acts[i]));
  if (aisladas.length) hallazgos.push(`${aisladas.length} activities are not in any crew sequence (an extra crew in parallel): ${aisladas.map(nom).join(', ')}`);
  const sinSucc = conjunto.filter(i => ACTIVA(acts[i]) && !relsTodas.some(r => r.pred === i));
  if (sinSucc.length) hallazgos.push(`Open ends (no successor, so their float is meaningless): ${sinSucc.map(i => `${nom(i)} (TF ${antes.holgura.get(i) != null ? diasCal(i, antes.holgura.get(i)!) : '—'}d)`).join(', ')}`);
  const sinDur = elementos.filter(e => ACTIVA(acts[e.i]) && acts[e.i].durRest <= 0);
  if (sinDur.length) hallazgos.push(`${sinDur.length} activities have no remaining duration (provisional dates): they are left out of the crews and of the finish, float and histogram figures: ${sinDur.slice(0, 8).map(e => e.cod).join(', ')}${sinDur.length > 8 ? '…' : ''}`);
  const sinCant = elementos.filter(e => !e.cant && ACTIVA(acts[e.i]));
  if (sinCant.length) hallazgos.push(`Without units (Remaining Units = 0), they do not count in the histogram: ${sinCant.map(e => e.cod).join(', ')}`);
  if (limitantes.length) hallazgos.push(`${limitantes.length} activities cannot reach zero float just by resequencing (even with unlimited crews, starting as soon as their equipment arrives): ${limitantes.slice(0, 5).map(l => `${nom(l.i)} ${diasCal(l.i, l.holgura)}d${l.motivo != null ? ` (waits for ${nom(l.motivo)})` : ''}`).join(', ')}${limitantes.length > 5 ? '…' : ''}`);
  if (ajenas.length) {
    const txt = ajenas.map(k => { const f = p.filas[k]; return `${nom(m.porId.get(celda(p, f, 'pred_task_id'))!)} → ${nom(m.porId.get(celda(p, f, 'task_id'))!)}`; });
    hallazgos.unshift(`${ajenas.length} links with installations of another chapter (not the crew's real constraint) are removed in every option: ${txt.slice(0, 8).join(', ')}${txt.length > 8 ? '…' : ''}`);
  }
  const dg: Diagnostico = { elementos, antes, internos, disp, tarde, hallazgos, libre, objetivo, limitantes, cierres, ajenas, ajenasPar, rotos, base };
  const lbA = atrasoLB(dg, antes), lbL = atrasoLB(dg, libre);
  const conLb = elementos.filter(e => e.blFin != null && conDuracion(acts[e.i])).length;
  if (lbA.tarde.length) {
    const peor = [...lbA.tarde].sort((a, b) => (antes.fin.get(b)! - porIE.get(b)!.blFin!) - (antes.fin.get(a)! - porIE.get(a)!.blFin!));
    hallazgos.push(`${lbA.tarde.length} of ${conLb} activities with baseline finish after their baseline finish (${Math.round(lbA.dias)} calendar days in total; worst ${peor.slice(0, 5).map(i => `${nom(i)} +${Math.round((antes.fin.get(i)! - porIE.get(i)!.blFin!) / 1440)}d`).join(', ')}). Even starting each one as soon as its equipment arrives, ${lbL.tarde.length} would still be late (arrival after the baseline).`);
  }
  return dg;
}

/** Límites mensuales (minutos) desde el mes de la fecha de datos, para el tope de carga y el histograma. */
export function meses(desde: number, n = 36): number[] {
  const d = new Date(desde * 60000);
  const out: number[] = [];
  for (let k = 0; k <= n; k++) out.push(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + k, 1) / 60000);
  return out;
}

export interface OpcionesPropuesta {
  cuadrillas: number;
  /** Tope de unidades por mes para las actividades CON holgura (las urgentes nunca esperan). */
  tope?: number;
  /** Días que una cuadrilla espera en su estructura a que llegue lo que falta antes de irse a otra. */
  toleranciaDias?: number;
  /** Días de urgencia que se ceden para no dejar una estructura a medias. */
  continuidadDias?: number;
}

/**
 * Programación en serie con N cuadrillas («nivelar dentro de la holgura», como el nivelador de P6):
 * - una cuadrilla libre toma, de lo que ya está en obra, lo más urgente (inicio tardío más temprano),
 *   pero sigue en su estructura si lo de su estructura no es mucho menos urgente (continuidad);
 * - una actividad con holgura no empieza si con ella algún mes supera el tope: espera (como mucho
 *   hasta su inicio tardío); las que ya no tienen holgura empiezan siempre que haya cuadrilla.
 */
export function proponer(m: ModeloP6, d: Diagnostico, op: OpcionesPropuesta): Propuesta {
  const { acts } = entradasCpm(m);
  const rels = relsDe(m, d);
  const cuadrillas = Math.max(1, Math.round(op.cuadrillas));
  const tope = op.tope ?? Infinity;
  const set = new Set(d.elementos.map(e => e.i));
  const porI = new Map(d.elementos.map(e => [e.i, e]));
  const cal = (i: number) => acts[i].cal;
  const diaDe = (i: number) => cal(i).horasDia * 60;
  const tolDias = op.toleranciaDias ?? 5, contDias = op.continuidadDias ?? 10;
  const pendientes = new Set(d.elementos.filter(e => conDuracion(acts[e.i])).map(e => e.i));
  // Urgencia = inicio tardío o, si es antes, el inicio que permitiría terminar en su línea base
  const urgCache = new Map<number, number>();
  const urg = (i: number) => {
    let u = urgCache.get(i);
    if (u == null) {
      const e = porI.get(i)!;
      u = d.tarde.get(i) ?? Infinity;
      if (e.blFin != null) u = Math.min(u, e.dur > 0 ? cal(i).sumar(e.blFin, -e.dur, 'inicio') : e.blFin);
      urgCache.set(i, u);
    }
    return u;
  };
  const disp = (i: number) => d.disp.get(i) ?? m.fechaDatos;
  const lim = meses(m.fechaDatos);
  const carga = new Float64Array(lim.length - 1);
  const libreDesde: number[] = Array.from({ length: cuadrillas }, () => m.fechaDatos);
  const grupoActual: (string | null)[] = Array.from({ length: cuadrillas }, () => null);
  const ultimoTipo: (string | null)[] = Array.from({ length: cuadrillas }, () => null);
  const secuencias: { i: number; ini: number; fin: number }[][] = Array.from({ length: cuadrillas }, () => []);
  const fechas = (i: number, desde: number) => {
    const ini = cal(i).aInicio(Math.max(desde, disp(i)));
    return { ini, fin: porI.get(i)!.dur > 0 ? cal(i).sumar(ini, porI.get(i)!.dur, 'fin') : ini };
  };
  const tramoDe = (i: number, ini: number, fin: number) => repartir(porI.get(i)!.cant, ini, Math.max(ini, fin), lim, cal(i));
  const cabe = (i: number, ini: number, fin: number) => {
    if (!isFinite(tope) || !porI.get(i)!.cant) return true;
    const tr = tramoDe(i, ini, fin);
    if (!tr) return true;
    // Si la actividad sola supera el tope de un mes, basta con que ese mes esté vacío
    for (let k = 0; k < tr.vals.length; k++) { const c = carga[tr.desde + k]; if (c + tr.vals[k] > tope + 1e-6 && c > 1e-6) return false; }
    return true;
  };
  const asignar = (i: number, k: number, ini: number, fin: number) => {
    secuencias[k].push({ i, ini, fin });
    libreDesde[k] = fin;
    grupoActual[k] = porI.get(i)!.grupo;
    ultimoTipo[k] = porI.get(i)!.tipo;
    pendientes.delete(i);
    const tr = tramoDe(i, ini, fin);
    if (tr) for (let x = 0; x < tr.vals.length; x++) carga[tr.desde + x] += tr.vals[x];
  };
  // Las actividades en curso van primero dentro de su estructura, pero si tienen holgura también respetan
  // el tope (su trabajo restante puede esperar, como con la lógica retenida de P6)
  const enCurso = (i: number) => acts[i].estado === 'EnCurso';

  let vueltas = 0;
  const pend = () => [...pendientes];
  while (pendientes.size && vueltas++ < 100000) {
    let k = 0;
    for (let x = 1; x < cuadrillas; x++) if (libreDesde[x] < libreDesde[k]) k = x;
    const T = libreDesde[k];
    const g = grupoActual[k];
    // 1) Continuidad: la cuadrilla sigue en su estructura con lo que ya está en obra o llega pronto
    //    (el tope no corta una estructura empezada)
    if (g) {
      const prox = pend().filter(i => porI.get(i)!.grupo === g && (disp(i) <= T || cal(i).entre(T, disp(i)) <= tolDias * diaDe(i)));
      if (prox.length) {
        prox.sort((a, b) => Math.max(disp(a), T) - Math.max(disp(b), T)
          || (porI.get(a)!.tipo === ultimoTipo[k] ? 0 : 1) - (porI.get(b)!.tipo === ultimoTipo[k] ? 0 : 1)
          || porI.get(a)!.tipo.localeCompare(porI.get(b)!.tipo) || urg(a) - urg(b));
        const f = fechas(prox[0], T);
        asignar(prox[0], k, f.ini, f.fin);
        continue;
      }
    }
    // 2) Otra estructura
    const listas = pend().filter(i => disp(i) <= T);
    if (!listas.length) { libreDesde[k] = Math.min(...pend().map(disp)); grupoActual[k] = null; continue; }
    const grupos = new Map<string, number[]>();
    for (const i of listas) { const gg = porI.get(i)!.grupo; (grupos.get(gg) ?? grupos.set(gg, []).get(gg)!).push(i); }
    // Una estructura que ya tiene cuadrilla solo recibe otra si es bastante más urgente que las libres
    const ocupada = (gg: string) => grupoActual.some((x, y) => y !== k && x === gg);
    const rango = [...grupos].map(([gg, lista]) => {
      lista.sort((a, b) => (enCurso(a) ? 0 : 1) - (enCurso(b) ? 0 : 1) || porI.get(a)!.tipo.localeCompare(porI.get(b)!.tipo) || urg(a) - urg(b));
      const u = Math.min(...lista.map(urg));
      return { gg, lista, u, clave: u + (ocupada(gg) ? contDias * diaDe(lista[0]) : 0) };
    }).sort((a, b) => a.clave - b.clave || a.gg.localeCompare(b.gg));
    let hecho = false;
    for (const { gg, lista } of rango) {
      // Un bloque que ya tiene cuadrilla no recibe otra si lo suyo puede esperar a esa cuadrilla sin perder
      // holgura (así sus instalaciones quedan enlazadas en una sola cadena del bloque)
      const otra = libreDesde.filter((_, y) => y !== k && grupoActual[y] === gg);
      if (otra.length) {
        // Cola de la cuadrilla del bloque: lo pendiente del bloque en orden de llegada, desde que queda libre
        let t0 = Math.min(...otra), aTiempo = true;
        for (const i of pend().filter(x => porI.get(x)!.grupo === gg).sort((a, b) => disp(a) - disp(b))) {
          const f = fechas(i, t0); t0 = f.fin;
          if (f.ini > (d.tarde.get(i) ?? Infinity)) { aTiempo = false; break; }
        }
        if (aTiempo) continue;
      }
      // Se comprueba el tope con el bloque de lo que ya está en obra de esa estructura, seguido
      const primero = fechas(lista[0], T);
      let ok = primero.ini >= urg(lista[0]) || !isFinite(tope);
      if (!ok) {
        const extra = new Float64Array(carga.length);
        let t0 = T, cabeTodo = true;
        for (const i of lista) {
          const f = fechas(i, t0); t0 = f.fin;
          const tr = porI.get(i)!.cant ? tramoDe(i, f.ini, f.fin) : undefined;
          if (tr) for (let x = 0; x < tr.vals.length; x++) {
            const c = carga[tr.desde + x] + extra[tr.desde + x];
            if (c + tr.vals[x] > tope + 1e-6 && c > 1e-6) cabeTodo = false;
            extra[tr.desde + x] += tr.vals[x];
          }
          if (!cabeTodo) break;
        }
        ok = cabeTodo;
      }
      if (ok) { asignar(lista[0], k, primero.ini, primero.fin); hecho = true; break; }
    }
    if (hecho) continue;
    // Nada cabe: la cuadrilla espera al mes siguiente (o al inicio tardío de lo más urgente)
    grupoActual[k] = null;
    const sig = lim.find(x => x > T) ?? T + 1440;
    libreDesde[k] = Math.max(T + 1, Math.min(sig, ...listas.map(urg).filter(u => u > T)));
  }

  // Enlaces: cadena FS por cuadrilla (con desfase si la nivelación la hace esperar), evitando ciclos
  const externas = [...rels.filter(r => !(set.has(r.pred) && set.has(r.succ))), ...d.cierres];
  const succs: number[][] = acts.map(() => []);
  for (const r of externas) succs[r.pred].push(r.succ);
  const alcanza = (desde: number, hasta: number) => {
    const visto = new Uint8Array(acts.length), pila = [desde];
    while (pila.length) { const x = pila.pop()!; if (x === hasta) return true; if (visto[x]) continue; visto[x] = 1; for (const y of succs[x]) if (!visto[y]) pila.push(y); }
    return false;
  };
  const agregar: NuevaRel[] = [], omitidos: [number, number][] = [];
  const limitada = new Set(d.limitantes.map(l => l.i));
  let sinArrastre = 0, otroBloque = 0, sinLlegada = 0;
  for (const sec of secuencias) for (let n = 1; n < sec.length; n++) {
    const a = sec[n - 1], b = sec[n];
    // Solo se enlazan instalaciones del mismo bloque (estructura): pasar a otro bloque no deja enlace
    if (porI.get(a.i)!.grupo !== porI.get(b.i)!.grupo) { otroBloque++; continue; }
    // …y solo si el equipo de la siguiente ya está en obra al terminar la anterior (si no, la conduce su llegada),
    // salvo que la nivelación la haga esperar más allá de su llegada
    if (disp(b.i) > a.fin + 1 && b.ini <= cal(b.i).aInicio(disp(b.i)) + 1) { sinLlegada++; continue; }
    if (alcanza(b.i, a.i)) { omitidos.push([a.i, b.i]); continue; }
    // Una actividad que llega tarde (holgura negativa ni con cuadrillas ilimitadas) y empieza en cuanto
    // llega su equipo no depende de la cuadrilla: el enlace solo arrastraría su holgura negativa hacia atrás
    if (limitada.has(b.i) && b.ini <= cal(b.i).aInicio(disp(b.i)) + 1 && a.fin <= b.ini) { sinArrastre++; continue; }
    // Espera impuesta por la nivelación (no por la llegada del equipo): se guarda como desfase
    const libre = Math.max(cal(b.i).aInicio(a.fin), cal(b.i).aInicio(disp(b.i)));
    const lag = b.ini > libre + 1 ? cal(a.i).entre(a.fin, b.ini) : 0;
    agregar.push({ pred: a.i, succ: b.i, tipo: 'FS', lag, motivo: 'crew' });
    succs[a.i].push(b.i);
  }
  // Extremos abiertos: la última de cada cuadrilla va al mismo hito/sucesora que las demás de su estructura
  const conSucc = new Set<number>([...externas.map(r => r.pred), ...agregar.map(r => r.pred)]);
  for (const e of d.elementos) {
    if (!ACTIVA(acts[e.i]) || conSucc.has(e.i)) continue;
    const votos = new Map<string, { succ: number; tipo: Rel['tipo']; n: number }>();
    for (const r of externas) {
      if (set.has(r.succ) || !set.has(r.pred) || porI.get(r.pred)!.grupo !== e.grupo) continue;
      const k = `${r.succ}|${r.tipo}`;
      const v = votos.get(k) ?? { succ: r.succ, tipo: r.tipo, n: 0 };
      v.n++; votos.set(k, v);
    }
    const mejor = [...votos.values()].sort((a, b) => b.n - a.n)[0];
    if (mejor && !alcanza(mejor.succ, e.i)) { agregar.push({ pred: e.i, succ: mejor.succ, tipo: mejor.tipo, lag: 0, motivo: 'close' }); succs[e.i].push(mejor.succ); conSucc.add(e.i); }
  }
  for (const c of d.cierres) agregar.push({ pred: c.pred, succ: c.succ, tipo: c.tipo, lag: 0, motivo: 'close' });
  const despues = simular(m, acts, relsPropuesta(rels, set, d, agregar), d.elementos.map(e => e.i));
  const abiertas = d.elementos.map(e => e.i).filter(i => ACTIVA(acts[i]) && !conSucc.has(i));
  // Las fechas de cada cuadrilla son las de la programación con la nueva lógica (entre bloques no hay enlace)
  for (const sec of secuencias) for (const x of sec) { x.ini = despues.ini.get(x.i) ?? x.ini; x.fin = despues.fin.get(x.i) ?? x.fin; }
  return { cuadrillas, tope, secuencias, quitar: [...d.internos, ...d.ajenas], agregar, omitidos, abiertas, despues, sinArrastre, deficit: deficitHolgura(d, despues), otroBloque, sinLlegada, aSS: 0, duraciones: [] };
}

/** Relaciones con que se programa una propuesta: las externas, los cierres previos y los enlaces de cuadrilla. */
function relsPropuesta(rels: Rel[], set: Set<number>, d: Diagnostico, agregar: NuevaRel[], logicaActual = false): Rel[] {
  const nuevas = agregar.filter(r => r.motivo !== 'close').map(r => ({ pred: r.pred, succ: r.succ, tipo: r.tipo, lag: r.lag }));
  if (logicaActual) return nuevas.length ? [...rels, ...nuevas] : rels;
  return [...rels.filter(r => !(set.has(r.pred) && set.has(r.succ))), ...d.cierres,
    ...nuevas];
}

/**
 * Último recurso (decisión del 3-dic-2026): cuando con las secuencias ya no hay nada más que hacer y un bloque de
 * instalación sigue terminando después de su línea base, se pasan a SS (desfase 0) enlaces de cuadrilla FS sin
 * desfase que conducen dentro de ese bloque, empezando por el que está más cerca del fin del bloque (p. ej.
 * 7.1.4.2.1.2.F → 7.1.4.2.1.3.F: la segunda compuerta se instala a la par de la primera). Cada cambio se queda
 * solo si el fin del bloque mejora al menos un día y no empeora nada: ni el fin del conjunto ni el del proyecto,
 * ni más actividades con holgura negativa ni peor holgura mínima, ni actividades nuevas fuera de línea base.
 * Un bloque deja de solaparse en cuanto todas sus actividades vuelven a su línea base.
 */
export function ajustarSS(m: ModeloP6, d: Diagnostico, prop: Propuesta): Propuesta {
  const { acts } = entradasCpm(m);
  const rels = relsDe(m, d);
  const set = new Set(d.elementos.map(e => e.i));
  const conj = d.elementos.map(e => e.i);
  const grupo = new Map(d.elementos.map(e => [e.i, e.grupo]));
  const finBloque = (r: Resultado, g: string) => {
    let x = -Infinity;
    for (const e of d.elementos) if (e.grupo === g && r.holgura.has(e.i)) x = Math.max(x, r.fin.get(e.i) ?? -Infinity);
    return x;
  };
  let agregar = prop.agregar;
  let actual = prop.despues;
  let n = 0;
  for (let pasada = 0; pasada < 6; pasada++) {
    let cambio = false;
    const tardeAct = new Set(atrasoLB(d, actual).tarde);
    const bloquesTarde = new Set([...tardeAct].map(i => grupo.get(i)!));
    const cand = agregar.map((r, k) => ({ r, k }))
      .filter(({ r }) => r.motivo === 'crew' && r.tipo === 'FS' && r.lag === 0 && bloquesTarde.has(grupo.get(r.succ)!)
        // Solo si conduce: la sucesora empieza en cuanto termina la predecesora
        && (actual.ini.get(r.succ) ?? Infinity) <= acts[r.succ].cal.aInicio(actual.fin.get(r.pred) ?? 0) + 1)
      .sort((a, b) => (actual.fin.get(b.r.succ) ?? 0) - (actual.fin.get(a.r.succ) ?? 0));
    for (const { r, k } of cand) {
      const g = grupo.get(r.succ)!;
      const tardeHoy = atrasoLB(d, actual).tarde;
      // Solo si la sucesora termina después de su línea base
      if (!tardeHoy.includes(r.succ)) continue;
      // Solo en pares: ninguna actividad en dos solapes (como mucho dos frentes a la vez por cuadrilla)
      if (agregar.some(x => x.aSS && (x.pred === r.pred || x.succ === r.pred || x.pred === r.succ || x.succ === r.succ))) continue;
      const prueba = agregar.slice();
      prueba[k] = { ...r, tipo: 'SS', aSS: true };
      const res = simular(m, acts, relsPropuesta(rels, set, d, prueba, prop.logicaActual), conj, new Map(prop.duraciones.map(x => [x.i, x.a])));
      if (finBloque(res, g) > finBloque(actual, g) - 1440) continue;
      if (res.finConjunto > actual.finConjunto + 1 || res.finProyecto > actual.finProyecto + 1) continue;
      if (negativas(res) > negativas(actual) || peorHolgura(res) < peorHolgura(actual) - 240) continue;
      const hoy = new Set(tardeHoy);
      if (!atrasoLB(d, res).tarde.every(i => hoy.has(i))) continue;
      agregar = prueba; actual = res; n++; cambio = true;
    }
    if (!cambio) break;
  }
  if (!n) return prop;
  const secuencias = prop.secuencias.map(sec => sec.map(x => ({ i: x.i, ini: actual.ini.get(x.i) ?? x.ini, fin: actual.fin.get(x.i) ?? x.fin })));
  return { ...prop, agregar, despues: actual, secuencias, deficit: deficitHolgura(d, actual), aSS: n };
}

/** La lógica actual como propuesta (sin cambiar relaciones), para acortar duraciones sin resecuenciar. */
export function propuestaActual(d: Diagnostico): Propuesta {
  return { cuadrillas: 0, tope: Infinity, secuencias: [], quitar: [...d.ajenas, ...d.rotos], agregar: [], omitidos: [], abiertas: [], despues: d.base, sinArrastre: 0,
    deficit: deficitHolgura(d, d.base), otroBloque: 0, sinLlegada: 0, aSS: 0, duraciones: [], logicaActual: true };
}

/**
 * Instalación en paralelo (decisión del 7-dic-2026, opción del usuario): se quitan todos los enlaces entre
 * instalaciones del conjunto y no se crea ninguna cadena de cuadrilla: cada actividad empieza en cuanto llega su
 * equipo (o se libera su frente), como con cuadrillas ilimitadas (`libre`), para desviarse lo menos posible de la
 * fecha contractual (p. ej. las bombas Netzsch que llegan del 05 al 12-feb-27 se instalan a la vez). Las que se
 * quedarían sin sucesora se cierran con la sucesora común de su estructura (`cierres`). Las secuencias se muestran
 * por bloque de instalación; `cuadrillas` = máximo de actividades a la vez.
 */
export function propuestaParalela(m: ModeloP6, d: Diagnostico): Propuesta {
  const { acts } = entradasCpm(m);
  const r = d.libre;
  const porGrupo = new Map<string, { i: number; ini: number; fin: number }[]>();
  for (const e of d.elementos) {
    if (!conDuracion(acts[e.i])) continue;
    const l = porGrupo.get(e.grupo) ?? [];
    l.push({ i: e.i, ini: r.ini.get(e.i) ?? 0, fin: r.fin.get(e.i) ?? 0 });
    porGrupo.set(e.grupo, l);
  }
  const secuencias = [...porGrupo.values()].map(l => l.sort((a, b) => a.ini - b.ini)).sort((a, b) => a[0].ini - b[0].ini);
  // Máximo de instalaciones a la vez
  const ev = secuencias.flat().flatMap(x => [[x.ini, 1], [x.fin, -1]] as [number, number][]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let n = 0, max = 0;
  for (const [, dlt] of ev) { n += dlt; max = Math.max(max, n); }
  return { cuadrillas: max, tope: Infinity, secuencias, quitar: [...d.internos, ...d.ajenas],
    agregar: d.cierres.map(c => ({ pred: c.pred, succ: c.succ, tipo: c.tipo, lag: 0, motivo: 'close' as const })),
    omitidos: [], abiertas: [], despues: r, sinArrastre: 0, deficit: deficitHolgura(d, r), otroBloque: 0, sinLlegada: 0, aSS: 0, duraciones: [], paralelo: true };
}

/**
 * Desfase hasta la línea base (decisión del 7-dic-2026, a pedido del usuario): si con la nivelación una actividad
 * sin iniciar termina ANTES de su fin de línea base (BL Finish Var. positiva, ≥ 1 día), en vez de dejarla suelta o
 * en SS con su anterior de cuadrilla se le pone un desfase en el enlace con ella para que termine justo en su línea
 * base (BL Finish Var. 0): la cuadrilla no adelanta trabajo que el plan no pide y conserva su secuencia (p. ej. los
 * tanques de SoluAqua 6.8.6.2.F → 6.5.2.7.F: la nivelación quitaba el enlace porque son bloques distintos y
 * 6.5.2.7.F quedaba 13 días antes de su línea base). El enlace es el de cuadrilla que ya tiene (FS o SS) o, si la
 * nivelación lo quitó, el enlace interno de antes; queda FS con desfase si la anterior termina a tiempo, si no SS
 * con desfase. Cada cambio se queda solo si la actividad termina en su línea base (± media jornada) y el conjunto
 * no termina después de la lógica actual o de esa línea base, ni empeora el fin del proyecto, ni la holgura (más actividades con TF < 0 o peor
 * holgura mínima), ni deja fuera de línea base otra que la cumplía. Vale también al instalar en paralelo (allí no hay
 * enlaces de cuadrilla: se usa el interno quitado). Si la actividad no tiene ninguno de los dos (p. ej. el enlace ya se
 * borró en una nivelación anterior), se enlaza con la actividad del conjunto que empieza antes de su inicio buscado y
 * termina más tarde, sin crear ciclos (también con la lógica actual: se añade ese enlace, las demás relaciones siguen).
 */
export function lagALineaBase(m: ModeloP6, d: Diagnostico, prop: Propuesta): Propuesta {
  const la = !!prop.logicaActual;
  const { acts } = entradasCpm(m);
  const rels = relsDe(m, d);
  const set = new Set(d.elementos.map(e => e.i));
  const conj = d.elementos.map(e => e.i);
  const durs = new Map(prop.duraciones.map(x => [x.i, x.a]));
  const quitados = new Set(prop.quitar);
  // Enlaces internos de antes que la nivelación quitó, por sucesora
  const antesDe = new Map<number, number[]>();
  for (const k of d.internos) {
    if (!quitados.has(k)) continue;
    const f = m.pred.filas[k];
    const a = m.porId.get(celda(m.pred, f, 'pred_task_id')), b = m.porId.get(celda(m.pred, f, 'task_id'));
    if (a === undefined || b === undefined || !set.has(a) || !set.has(b)) continue;
    (antesDe.get(b) ?? antesDe.set(b, []).get(b)!).push(a);
  }
  let agregar = prop.agregar;
  let actual = prop.despues;
  let n = 0;
  const orden = d.elementos.filter(e => e.blFin != null && conDuracion(acts[e.i]) && acts[e.i].estado === 'NoIniciada')
    .sort((a, b) => (actual.ini.get(a.i) ?? 0) - (actual.ini.get(b.i) ?? 0));
  for (const e of orden) {
    const fin = actual.fin.get(e.i);
    if (fin == null || e.blFin! - fin < 1440) continue;
    const calB = acts[e.i].cal;
    const dur = durs.get(e.i) ?? acts[e.i].durRest;
    const inicioObj = calB.sumar(e.blFin!, -dur, 'inicio');
    // Enlace candidato: el de cuadrilla actual o, si no hay, el interno que había antes (la anterior que termina más tarde)
    const kCrew = agregar.findIndex(r => r.motivo === 'crew' && r.succ === e.i);
    // Lo que ya alcanza esta actividad con la lógica propuesta: un enlace nuevo desde ahí cerraría un bucle
    const sucs = new Map<number, number[]>();
    for (const r of relsPropuesta(rels, set, d, agregar, la)) (sucs.get(r.pred) ?? sucs.set(r.pred, []).get(r.pred)!).push(r.succ);
    const alcanza = new Set<number>([e.i]);
    for (const pila = [e.i]; pila.length;) for (const x of sucs.get(pila.pop()!) ?? []) if (!alcanza.has(x)) { alcanza.add(x); pila.push(x); }
    // (decisión del 7-dic-2026: el enlace interno de antes también se comprueba; volver a ponerlo junto al de
    // cuadrilla dejó el bucle 13.2.9.F → 13.2.69.F → 13.2.70.F → 13.2.9.F y F9 no empujaba 17.1 ni AC7)
    let preds = kCrew >= 0 ? [agregar[kCrew].pred] : (antesDe.get(e.i) ?? []).filter(a => !alcanza.has(a) && !agregar.some(r => r.pred === e.i && r.succ === a));
    if (!preds.length) {
      // Sin enlace: otra del conjunto que empiece antes del inicio buscado, sin ciclo (no alcanzable desde esta)
      // (con la lógica actual, sin duplicar un enlace que ya existe entre las dos)
      preds = conj.filter(a => !alcanza.has(a) && conDuracion(acts[a]) && (actual.ini.get(a) ?? Infinity) <= inicioObj
        && !(la && rels.some(r => r.pred === a && r.succ === e.i)));
    }
    if (!preds.length) continue;
    const a = preds.sort((x, y) => (actual.fin.get(y) ?? 0) - (actual.fin.get(x) ?? 0))[0];
    const calA = acts[a].cal;
    const finA = actual.fin.get(a) ?? 0, iniA = actual.ini.get(a) ?? 0;
    let nueva: NuevaRel;
    if (finA <= inicioObj) nueva = { pred: a, succ: e.i, tipo: 'FS', lag: calA.entre(finA, inicioObj), motivo: 'crew', aLB: true };
    else if (iniA <= inicioObj) nueva = { pred: a, succ: e.i, tipo: 'SS', lag: calA.entre(iniA, inicioObj), motivo: 'crew', aLB: true };
    else continue;
    // El CPM puede contar el desfase desde otra base (SS desde una predecesora en curso descuenta lo ya trabajado):
    // se corrige el desfase con lo que falte o sobre hasta el inicio buscado
    let prueba: NuevaRel[] = agregar, res: Resultado = actual;
    for (let it = 0; it < 4; it++) {
      prueba = agregar.slice();
      if (kCrew >= 0) prueba[kCrew] = { ...agregar[kCrew], ...nueva, aSS: agregar[kCrew].aSS && nueva.tipo === 'SS' };
      else prueba.push(nueva);
      res = simular(m, acts, relsPropuesta(rels, set, d, prueba, la), conj, durs);
      const ini = res.ini.get(e.i);
      if (ini == null) break;
      const delta = calA.entre(ini, inicioObj);
      if (Math.abs(delta) < 30 || (delta < 0 && nueva.lag === 0)) break;
      nueva = { ...nueva, lag: Math.max(0, nueva.lag + delta) };
    }
    const finB = res.fin.get(e.i) ?? Infinity;
    if (res.bucles.length > actual.bucles.length) continue; // nunca un bucle nuevo
    if (finB <= fin + 1 || finB > e.blFin! + TOL_LB) continue;
    // El conjunto puede terminar más tarde, pero solo hasta la línea base de esta actividad
    if (res.finConjunto > Math.max(actual.finConjunto, d.antes.finConjunto, e.blFin! + TOL_LB) + 1 || res.finProyecto > actual.finProyecto + 1) continue;
    if (negativas(res) > negativas(actual) || peorHolgura(res) < Math.min(peorHolgura(actual), 0) - 240) continue;
    const lbHoy = atrasoLB(d, actual), lbRes = atrasoLB(d, res), hoy = new Set(lbHoy.tarde);
    if (!lbRes.tarde.every(i => hoy.has(i)) || lbRes.dias > lbHoy.dias + 0.5) continue;
    agregar = prueba; actual = res; n++;
  }
  if (!n) return prop;
  const secuencias = prop.secuencias.map(sec => sec.map(x => ({ i: x.i, ini: actual.ini.get(x.i) ?? x.ini, fin: actual.fin.get(x.i) ?? x.fin })));
  return { ...prop, agregar, despues: actual, secuencias, deficit: deficitHolgura(d, actual), aLB: n };
}

/** Por defecto, cuánto se puede acortar como máximo la duración de una actividad (fracción de la que tiene). */
export const MAX_ACORTAR = 0.3;

/**
 * Último recurso (decisión del 7-dic-2026): cuando ni las secuencias ni los solapes SS bastan (p. ej. el flete
 * manda y la instalación empieza el día que llega el equipo), se acorta la duración de las actividades del conjunto
 * que siguen terminando después de su fin de línea base, lo justo para terminar en ella (por defecto, como lo haría
 * el usuario a mano: «reducir los 3 días de diferencia con la línea base») o, con `conHolgura`, también lo que pida
 * su holgura total negativa para llegar a 0 (lo que pida más), en días enteros de su calendario y como mucho `maxPct` de su
 * duración (restante si está en curso, original si no ha empezado; mínimo 1 día). Se recorren en orden de inicio:
 * acortar una que conduce a otra del conjunto también la adelanta, así se acorta lo mínimo. Cada cambio se queda
 * solo si la actividad termina antes y no empeora el fin del conjunto ni del proyecto ni la holgura.
 */
export function acortarDuraciones(m: ModeloP6, d: Diagnostico, prop: Propuesta, maxPct = MAX_ACORTAR, conHolgura = false): Propuesta {
  const { acts } = entradasCpm(m);
  const rels = relsDe(m, d);
  const set = new Set(d.elementos.map(e => e.i));
  const conj = d.elementos.map(e => e.i);
  const relsP = relsPropuesta(rels, set, d, prop.agregar, prop.logicaActual);
  const durs = new Map(prop.duraciones.map(x => [x.i, x.a]));
  let actual = prop.duraciones.length ? simular(m, acts, relsP, conj, durs) : prop.despues;
  let n = 0;
  for (let pasada = 0; pasada < 4; pasada++) {
    let cambio = false;
    const orden = d.elementos.filter(e => conDuracion(acts[e.i]) && actual.holgura.has(e.i))
      .sort((a, b) => (actual.ini.get(a.i) ?? 0) - (actual.ini.get(b.i) ?? 0));
    for (const e of orden) {
      const cal = acts[e.i].cal, dia = cal.horasDia * 60;
      const fin = actual.fin.get(e.i), tf = actual.holgura.get(e.i);
      if (fin == null) continue;
      const pideLB = e.blFin != null && fin > e.blFin + TOL_LB ? cal.entre(e.blFin, fin) : 0;
      const pideTF = conHolgura && tf != null && tf < -240 ? -tf : 0;
      const pide = Math.max(pideLB, pideTF);
      if (pide <= 0) continue;
      const dur0 = acts[e.i].durRest, cur = durs.get(e.i) ?? dur0;
      const piso = Math.max(dia, Math.ceil((dur0 * (1 - maxPct)) / dia - 1e-6) * dia);
      const nuevo = Math.max(piso, cur - Math.ceil(pide / dia - 1e-6) * dia);
      if (nuevo >= cur) continue;
      const prueba = new Map(durs).set(e.i, nuevo);
      const res = simular(m, acts, relsP, conj, prueba);
      if ((res.fin.get(e.i) ?? Infinity) > fin - dia / 2) continue;
      if (res.finConjunto > actual.finConjunto + 1 || res.finProyecto > actual.finProyecto + 1) continue;
      if (negativas(res) > negativas(actual) || peorHolgura(res) < peorHolgura(actual) - 240) continue;
      durs.set(e.i, nuevo); actual = res; n++; cambio = true;
    }
    if (!cambio) break;
  }
  if (!n) return prop;
  const duraciones = [...durs].map(([i, a]) => ({ i, de: acts[i].durRest, a })).filter(x => x.a < x.de)
    .sort((a, b) => (actual.ini.get(a.i) ?? 0) - (actual.ini.get(b.i) ?? 0));
  const secuencias = prop.secuencias.map(sec => sec.map(x => ({ i: x.i, ini: actual.ini.get(x.i) ?? x.ini, fin: actual.fin.get(x.i) ?? x.fin })));
  return { ...prop, despues: actual, secuencias, deficit: deficitHolgura(d, actual), duraciones };
}

/** Peor holgura total (en minutos de trabajo) de las actividades pendientes del conjunto. */
export function peorHolgura(r: Resultado): number {
  let x = Infinity;
  for (const v of r.holgura.values()) if (v != null && v < x) x = v;
  return x;
}

export interface Evaluacion { op: OpcionesPropuesta; prop: Propuesta; hist: Float64Array; pico: number; desv: number; viable: boolean; holgura: number }

/** Pico y desviación de los meses con carga. */
export function picoYDesv(h: Float64Array): { pico: number; desv: number } {
  const v = [...h].filter(x => x > 0.01);
  if (!v.length) return { pico: 0, desv: 0 };
  const mu = v.reduce((a, b) => a + b, 0) / v.length;
  return { pico: Math.max(...v), desv: Math.sqrt(v.reduce((a, b) => a + (b - mu) ** 2, 0) / v.length) };
}

/** Actividades con holgura total negativa (más de media jornada). */
export function negativas(r: Resultado): number {
  let n = 0;
  for (const v of r.holgura.values()) if (v != null && v < -240) n++;
  return n;
}

/**
 * Busca la mejor nivelación (solo cambia secuencias, nunca duraciones). Una opción solo vale si:
 *  - el conjunto termina ANTES (o como mucho igual) que con la lógica actual y el proyecto no se retrasa;
 *  - no empeora la holgura: ni más actividades con holgura negativa ni una peor holgura mínima;
 *  - nivela de verdad: pico mensual ≥ 5 % menor o desviación ≥ 10 % menor.
 * Si ninguna lo cumple, no merece la pena nivelar (`mejor` = null).
 * Línea base (decisión del 3-dic-2026): ninguna actividad que cumplía su fin de línea base puede quedar
 * fuera, y una opción también vale si recupera línea base (menos actividades tarde o menos días) aunque no aplane.
 * Entre las que valen: 1) holgura de cada actividad ≥ 0 o ≥ su límite (`deficitHolgura`; si no se
 * puede, el mínimo alcanzable); 2) menos actividades fuera de línea base y menos días de atraso;
 * 3) el histograma más plano; 4) antes, menos cuadrillas y más continuidad.
 */
export function buscarMejor(m: ModeloP6, d: Diagnostico, maxCuadrillas?: number, permitirSS = true, maxAcortar = 0, acortarConHolgura = false, paralelo = false, lagLB = false): { mejor: Evaluacion | null; probadas: Evaluacion[]; objetivoAlcanzado: boolean } {
  const { acts } = entradasCpm(m);
  // Hasta cuántas cuadrillas probar: las actividades que la lógica actual tiene a la vez (+2), mínimo 8
  const pend = d.elementos.filter(e => conDuracion(acts[e.i])).map(e => e.i);
  const eventos: [number, number][] = [];
  for (const i of pend) { eventos.push([d.antes.ini.get(i) ?? 0, 1]); eventos.push([d.antes.fin.get(i) ?? 0, -1]); }
  eventos.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let sim = 0, maxSim = 0;
  for (const [, v] of eventos) { sim += v; maxSim = Math.max(maxSim, sim); }
  const maxN = maxCuadrillas ?? Math.min(40, Math.max(8, maxSim + 2));
  const lim = meses(m.fechaDatos);
  const total = d.elementos.filter(e => conDuracion(acts[e.i])).reduce((a, e) => a + e.cant, 0);
  const finBase = d.antes.finConjunto, proyBase = d.antes.finProyecto;
  const negBase = negativas(d.antes), holgBase = peorHolgura(d.antes);
  const tol = 4 * 60; // media jornada
  const nMeses = Math.max(1, lim.filter(x => x < finBase).length);
  const base = total / nMeses;
  const topes = [Infinity, ...[1, 1.1, 1.2, 1.35, 1.5, 1.75, 2, 2.5].map(f => Math.ceil(base * f))];
  // Continuidad: de más (la estructura completa) a menos (lo más urgente primero)
  const variantes = [{ continuidadDias: 10, toleranciaDias: 5 }, { continuidadDias: 5, toleranciaDias: 3 }, { continuidadDias: 0, toleranciaDias: 0 }];
  const probadas: Evaluacion[] = [];
  const evaluar = (op: OpcionesPropuesta): Evaluacion => {
    const prop = proponer(m, d, op);
    const hist = histograma(m, d, prop.despues, lim);
    const { pico, desv } = picoYDesv(hist);
    const ev = { op, prop, hist, pico, desv, viable: false, holgura: peorHolgura(prop.despues) };
    probadas.push(ev);
    return ev;
  };
  // Condición para que valga la pena: termina antes (o igual), no retrasa el proyecto y no empeora la holgura
  // Línea base: ninguna actividad que la cumplía puede quedar fuera de ella
  const lbBase = atrasoLB(d, d.antes);
  const tardeBase = new Set(lbBase.tarde);
  const lbDe = new Map<Evaluacion, { tarde: number[]; dias: number }>();
  const lb = (e: Evaluacion) => { let x = lbDe.get(e); if (!x) { x = atrasoLB(d, e.prop.despues); lbDe.set(e, x); } return x; };
  // (decisión del 7-dic-2026: ninguna opción puede dejar más bucles de lógica que la actual)
  const noPeor = (e: Evaluacion) => e.prop.despues.bucles.length <= d.antes.bucles.length && e.prop.despues.finConjunto <= finBase + 1 && e.prop.despues.finProyecto <= proyBase + 1
    && negativas(e.prop.despues) <= negBase && e.holgura >= holgBase - tol && lb(e).tarde.every(i => tardeBase.has(i));
  // Último recurso: acortar duraciones (`acortarDuraciones`) sobre la mejor secuencia o, si ninguna vale la pena,
  // sobre la lógica actual (p. ej. bombas cuyo flete manda: ninguna secuencia termina a tiempo ni recupera línea base)
  const hb = picoYDesv(histograma(m, d, d.antes, lim));
  const masPlano = (e: Evaluacion) => e.pico <= hb.pico - Math.max(1, 0.05 * hb.pico) || e.desv <= hb.desv - Math.max(1, 0.1 * hb.desv);
  const recuperaLB = (e: Evaluacion) => lb(e).tarde.length < lbBase.tarde.length || lb(e).dias <= lbBase.dias - 1;
  const mejoraHolgura = (e: Evaluacion) => negativas(e.prop.despues) < negBase || e.holgura >= holgBase + 1440 - tol;
  const conAcortar = (prop: Propuesta, op: OpcionesPropuesta): Evaluacion | null => {
    const p2 = acortarDuraciones(m, d, prop, maxAcortar, acortarConHolgura);
    if (p2 === prop) return null;
    const hist = histograma(m, d, p2.despues, lim);
    const ev: Evaluacion = { op, prop: p2, hist, ...picoYDesv(hist), viable: false, holgura: peorHolgura(p2.despues) };
    ev.viable = noPeor(ev) && (masPlano(ev) || recuperaLB(ev) || mejoraHolgura(ev));
    return ev;
  };
  const evalDe = (prop: Propuesta, op: OpcionesPropuesta): Evaluacion => {
    const hist = histograma(m, d, prop.despues, lim);
    const ev: Evaluacion = { op, prop, hist, ...picoYDesv(hist), viable: false, holgura: peorHolgura(prop.despues) };
    ev.viable = noPeor(ev) && (masPlano(ev) || recuperaLB(ev) || mejoraHolgura(ev));
    return ev;
  };
  /** Desfase hasta la línea base (`lagALineaBase` comprueba sus propios límites); `vale`: el cambio basta para proponerlo. */
  const conLag = (ev: Evaluacion, vale = false): Evaluacion => {
    if (!lagLB) return ev;
    const p2 = lagALineaBase(m, d, ev.prop);
    if (p2 === ev.prop) return ev;
    const e2 = evalDe(p2, ev.op);
    e2.viable = ev.viable || vale;
    probadas.push(e2);
    return e2;
  };
  // Instalación en paralelo (elegida por el usuario): sin cadenas de cuadrilla; si hace falta, acortar duraciones
  if (paralelo) {
    const op = { cuadrillas: 0, tope: Infinity };
    const base = evalDe(propuestaParalela(m, d), op);
    probadas.push(base);
    const ev = maxAcortar > 0 ? conAcortar(base.prop, op) : null;
    if (ev) probadas.push(ev);
    const mejor = conLag(ev ?? base);
    return { mejor, probadas, objetivoAlcanzado: mejor.prop.deficit.length === 0 };
  }
  /** Solo duraciones, con las relaciones de hoy (cuando ninguna secuencia vale la pena; sin los enlaces ajenos). */
  const soloDuraciones = () => {
    if (!(maxAcortar > 0) && !d.ajenas.length && !d.rotos.length && !lagLB) return null;
    const op = { cuadrillas: 0, tope: Infinity };
    const actual = propuestaActual(d);
    const ev0 = (maxAcortar > 0 ? conAcortar(actual, op) : null) ?? evalDe(actual, op);
    probadas.push(ev0);
    const ev = conLag(ev0, true);
    // Romper un bucle de lógica del conjunto ya merece la pena aunque no aplane (si no empeora nada)
    if (!ev.viable && d.rotos.length && noPeor(ev)) ev.viable = true;
    return ev.viable ? { mejor: ev, probadas, objetivoAlcanzado: ev.prop.deficit.length === 0 } : null;
  };
  // Fase 1: sin tope (lo más rápido posible) con 1…N cuadrillas
  const rapidas: Evaluacion[] = [];
  for (let n = 1; n <= maxN; n++) for (const v of variantes) rapidas.push(evaluar({ cuadrillas: n, tope: Infinity, ...v }));
  const validas = rapidas.filter(noPeor);
  if (!validas.length) return soloDuraciones() ?? { mejor: null, probadas, objetivoAlcanzado: false };
  // Holgura alcanzable entre las válidas: déficit 0 si se puede, si no el mínimo
  const minDef = Math.min(...validas.map(e => e.prop.deficit.length));
  const mejorHolg = Math.max(...validas.filter(e => e.prop.deficit.length === minDef).map(e => e.holgura));
  const cumple = (e: Evaluacion) => noPeor(e) && e.prop.deficit.length <= minDef && e.holgura >= mejorHolg - tol;
  // Fase 2: con las combinaciones que cumplen, probar topes mensuales para aplanar el histograma
  for (const e of rapidas.filter(cumple)) for (const tope of topes.slice(1)) evaluar({ ...e.op, tope });
  // Y tiene que nivelar de verdad: pico al menos un 5 % menor o una desviación mensual claramente menor
  // (masPlano) …o recupera línea base (recuperaLB): menos actividades tarde o al menos un día menos de atraso total
  for (const e of probadas) e.viable = cumple(e) && (masPlano(e) || recuperaLB(e));
  const mejorDe = (a: Evaluacion, b: Evaluacion) => {
    // 1) La que deja menos actividades fuera de línea base y, a igualdad, menos días de atraso (> 1 día)
    if (lb(a).tarde.length !== lb(b).tarde.length) return lb(a).tarde.length < lb(b).tarde.length ? a : b;
    if (lb(a).dias < lb(b).dias - 1) return a;
    if (lb(b).dias < lb(a).dias - 1) return b;
    // Diferencias pequeñas (≤ 5 % del pico) se consideran empate
    const tp = Math.max(1, 0.05 * Math.max(a.pico, b.pico));
    if (a.pico < b.pico - tp) return a;
    if (b.pico < a.pico - tp) return b;
    if (a.desv < b.desv - 1) return a;
    if (b.desv < a.desv - 1) return b;
    // A igualdad, la que termina antes (al menos un día)
    if (a.prop.despues.finConjunto < b.prop.despues.finConjunto - 1440) return a;
    if (b.prop.despues.finConjunto < a.prop.despues.finConjunto - 1440) return b;
    if (a.op.cuadrillas !== b.op.cuadrillas) return a.op.cuadrillas < b.op.cuadrillas ? a : b;
    return (a.op.continuidadDias ?? 10) >= (b.op.continuidadDias ?? 10) ? a : b;
  };
  // Último recurso: con la mejor secuencia (o, si ninguna vale la pena, la mejor de las que cumplen), pasar a SS
  // los enlaces de cuadrilla que conducen en bloques que siguen fuera de línea base (`ajustarSS`)
  const viables = probadas.filter(e => e.viable);
  if (!viables.length) { const solo = soloDuraciones(); if (solo) return solo; }
  const candidatas = viables.length ? viables : probadas.filter(e => cumple(e) && !e.prop.logicaActual);
  if (!candidatas.length) return { mejor: null, probadas, objetivoAlcanzado: false };
  const elegida = candidatas.reduce(mejorDe);
  const prop = permitirSS ? ajustarSS(m, d, elegida.prop) : elegida.prop;
  let mejor: Evaluacion | null = viables.length ? elegida : null;
  if (prop !== elegida.prop) {
    const hist = histograma(m, d, prop.despues, lim);
    const ev: Evaluacion = { op: elegida.op, prop, hist, ...picoYDesv(hist), viable: false, holgura: peorHolgura(prop.despues) };
    ev.viable = noPeor(ev) && (masPlano(ev) || recuperaLB(ev));
    probadas.push(ev);
    if (ev.viable) mejor = ev;
  }
  if (mejor && maxAcortar > 0) {
    const ev = conAcortar(mejor.prop, mejor.op);
    if (ev) probadas.push(ev);
    if (ev?.viable) mejor = ev;
  }
  // Desfase hasta la línea base: lo que la nivelación adelanta respecto de su línea base termina en ella
  if (mejor) mejor = conLag(mejor);
  return { mejor, probadas, objetivoAlcanzado: mejor ? mejor.prop.deficit.length === 0 || minDef === 0 : false };
}

/** Escribe la propuesta en el modelo: quita los enlaces internos y crea las cadenas de cuadrilla. */
export function aplicarNivelacion(m: ModeloP6, prop: Propuesta, log: Cambio[]): string[] {
  const t = m.task;
  const cod = (i: number) => celda(t, t.filas[i], 'task_code');
  const rechazadas: string[] = [];
  for (const k of [...prop.quitar].sort((a, b) => b - a)) eliminarRelacion(m, k, log);
  // `agregarRelacion` no deja crear una relación circular: se devuelve el motivo
  for (const r of prop.agregar) {
    const err = agregarRelacion(m, cod(r.pred), r.succ, r.tipo, Math.round(r.lag / 60 * 100) / 100, log);
    if (err) rechazadas.push(`${cod(r.pred)} → ${cod(r.succ)}: ${err}`);
  }
  // Duraciones acortadas (horas): la original si no ha empezado, la restante si está en curso
  for (const x of prop.duraciones) {
    const h = Math.round(x.a / 60 * 100) / 100;
    editarActividad(m, x.i, celda(t, t.filas[x.i], 'status_code') === 'TK_NotStart' ? { durOriginal: h } : { durRestante: h }, log);
  }
  return rechazadas;
}

/** Unidades restantes por período según las fechas dadas (reparto en el calendario de cada actividad). */
export function histograma(m: ModeloP6, d: Diagnostico, r: Resultado, lim: number[]): Float64Array {
  const { acts } = entradasCpm(m);
  const out = new Float64Array(Math.max(0, lim.length - 1));
  for (const e of d.elementos) {
    if (!conDuracion(acts[e.i]) || !e.cant) continue;
    const ini = Math.max(r.ini.get(e.i) ?? 0, m.fechaDatos), fin = r.fin.get(e.i) ?? ini;
    const tramo = repartir(e.cant, ini, Math.max(ini, fin), lim, acts[e.i].cal);
    if (tramo) for (let k = 0; k < tramo.vals.length; k++) out[tramo.desde + k] += tramo.vals[k];
  }
  return out;
}
