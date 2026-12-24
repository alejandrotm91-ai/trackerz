import type { WorkBook, WorkSheet } from 'xlsx';
import { XLSX, cargarXlsx } from './xlsxDiferido';
import { StageKey, Stage, Equipo, Agg, StageAgg, RawSnapshot, AguaSection } from '../types/estadoEquipos';

export const STG: StageKey[] = ['D', 'E', 'F'];

export const STN: Record<StageKey, string> = {
  D: 'Compra y fabricación',
  E: 'Flete a obra',
  F: 'Instalación y pruebas'
};

export const VERB: Record<StageKey, string> = {
  D: 'fabricadas',
  E: 'fleteadas',
  F: 'instaladas'
};

export const GRMAP: Record<string, StageKey> = {
  '02': 'D',
  '03': 'E',
  '04': 'F'
};

export const LS_KEY = 'eqStatusMerinos.raw.v6';
export const UI_LS_KEY = 'eqStatusMerinos.ui';

const nf1 = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 });
const nf0 = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 0 });

export const isN = (v: any): v is number => typeof v === 'number' && isFinite(v);

export const fq = (v: number | null | undefined): string => {
  if (!isN(v)) return '0';
  const r = Math.round(v * 10) / 10;
  return Math.abs(r - Math.round(r)) < 1e-9 ? nf0.format(r) : nf1.format(r);
};

export const pc = (v: number | null | undefined): string => {
  return isN(v) ? nf0.format(Math.round(v * 100)) + ' %' : '—';
};

const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export const fd = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  const [y, m, d] = parts;
  const monthIdx = parseInt(m, 10) - 1;
  return `${d}-${MES[monthIdx] || m}-${y.slice(2)}`;
};

export const dd = (a: string | null | undefined, b: string | null | undefined): number | null => {
  if (!a || !b) return null;
  const [ay, am, ad] = a.split('-').map(Number);
  const [by, bm, bd] = b.split('-').map(Number);
  if (!ay || !by) return null;
  const msA = Date.UTC(ay, am - 1, ad);
  const msB = Date.UTC(by, bm - 1, bd);
  return Math.round((msA - msB) / 864e5);
};

export function natCmp(a: string, b: string): number {
  const A = String(a).split(/[.\-]/);
  const B = String(b).split(/[.\-]/);
  for (let i = 0; i < Math.max(A.length, B.length); i++) {
    const x = A[i] ?? '';
    const y = B[i] ?? '';
    const nx = +x;
    const ny = +y;
    if (!isNaN(nx) && !isNaN(ny) && x !== '' && y !== '') {
      if (nx !== ny) return nx - ny;
    } else if (x !== y) {
      return x < y ? -1 : 1;
    }
  }
  return 0;
}

export function riskOf(tf: number | null | undefined): [string, string] {
  if (!isN(tf)) return ['text-slate-400 font-normal', '—'];
  if (tf <= 0) return ['text-[#B83227] font-bold', 'Crítico'];
  if (tf <= 20) return ['text-[#C9701E] font-bold', 'Alto'];
  if (tf <= 30) return ['text-[#A88A12] font-semibold', 'Moderado'];
  return ['text-[#4F7F57] font-medium', 'Moderado-Bajo'];
}

export const KFS = [
  ['done', 'Terminados'],
  ['cur', 'En curso'],
  ['none', 'Sin iniciar']
] as const;

/** El equipo tiene subcontratista (proveedor) asignado en alguna de sus etapas. */
export function tieneSubc(it: Equipo): boolean {
  return !!it.prov && it.prov !== '(sin proveedor)';
}

/**
 * Estado de una etapa. Regla del SubC: un equipo con SubC asignado tiene la compra y
 * fabricación al menos «En curso» (ya está adjudicado); sin SubC ninguna etapa puede estar
 * «En curso» (queda «Sin iniciar»). Flete e instalación con SubC siguen su avance real.
 * Lo terminado sigue terminado.
 */
export function stSt(it: Equipo, k: StageKey): 'done' | 'cur' | 'none' {
  const s = it.s[k];
  if (s.done) return 'done';
  // Válvulas: su estado sale del % Ex del rubro (regla de válvulas en buildValves)
  if (it.valv) return s.status === 'In Progress' ? 'cur' : 'none';
  if (!tieneSubc(it)) return 'none';
  if (k === 'D' && !s.missing) return 'cur';
  return ((s.ex || 0) > 0 || s.status === 'In Progress') ? 'cur' : 'none';
}

export function isCrit(it: Equipo): boolean {
  return STG.some(k => !it.s[k].done && isN(it.s[k].tf) && it.s[k].tf <= 0);
}

export function kfPass(it: Equipo, kf: Record<string, string[]>, skip?: string): boolean {
  for (const k in kf) {
    if (k === skip) continue;
    const v = kf[k];
    if (!v || !v.length) continue;
    if (k === 'crit') {
      if (!isCrit(it)) return false;
    } else {
      const sKey = k as StageKey;
      if (!v.includes(stSt(it, sKey))) return false;
    }
  }
  return true;
}

export function kfAny(kf: Record<string, string[]>): boolean {
  return Object.values(kf).some(v => v && v.length > 0);
}

// (new v18) cables y conductores no son equipos: quedan fuera del aplicativo
export const CABLE_RE = /^\s*(?:conductor|cables?\b|alimentador de cable|enlace de fibra|fibra [oó]ptica|punto de (?:datos cable|fibra)|patch cord|pigtail|fusi[oó]n de pigtail)/i;
export const isCable = (it: Equipo): boolean => /^conductor aislado$/i.test(it.fam) || CABLE_RE.test(it.desc || '');

/** Activity ID que no se cuentan como equipos en la pestaña Proceso: base sin .D/.E/.F, o en
 *  válvulas el rubro o su .p6 (con la .p6 quedan fuera todos sus rubros). */
export const EQUIPOS_EXCLUIDOS = new Set<string>([
  '12.7.4.2', // Iluminación exterior
  '3.13.3.4',
  '3.5.8', // Plataforma metálica de pretratamiento (no es un equipo)
  '16.3.3.3.3.1',
  '16.3.3.3.3.2',
  '16.3.3.3.3.3',
  '16.3.3.3.3.4',
  '16.3.3.3.3.5',
  '16.3.3.3.3.6',
  '16.3.3.3.3.7',
  // Válvulas de edificaciones (purga y control), sin proveedor: fuera con todos sus rubros
  '11.1.4.16.p6',
  '11.6.3.12.p6',
  '11.12.3.2.7.p6',
  '11.3.3.6.p6',
  '11.4.3.9.p6',
  '11.2.3.15.p6',
  '11.12.1.4.5.p6',
  '11.13.4.1.p6',
  '15.3.4.p6',
]);

export const eqU = (it: Equipo): number => it.und === 'u' ? it.qty : it.und === 'glb' ? 1 : 0;

export const COMPN: Record<string, string> = {
  civil: 'Civil',
  tuberias: 'Tuberías',
  mecanico: 'Mecánico',
  electrico: 'Eléctrico',
  'i&c': 'I&C'
};

export const compLab = (c: string): string => {
  if (!c) return '(sin tipo)';
  const t = c.replace(/^\s*\d+\s*\.\s*/, '').trim();
  return COMPN[t.toLowerCase()] || t;
};

/* ------------------- Reglas Agua ------------------- */
export const P1 = '01.Pretratamiento & Clarif.';
export const P2 = '02.Area Norte & Lodos';
export const P3 = '03.Canal 16';
export const P4 = '04.Area O&M';
export const P5 = '05.Progreso';
export const P7 = '07.Guayacanes';

export const AGUA: AguaSection[] = [
  {
    g: 'Afluente e ingreso',
    d: 'Bombeo y conducción del agua cruda hasta la planta. Los medidores electromagnéticos van en línea: sin ellos la tubería de ingreso queda abierta.',
    on: true,
    c: [
      [P5, 'EB Afluente'],
      [P5, 'Nueva Estructura De Ingreso y Colector Afluente'],
      [P5, 'Trabajos De Afluente y Bypass'],
      [P3, 'Canal 16'],
      [P3, 'Control De Caudales A Proceso Lagunas'],
      [P1, 'Estacion de Bombeo del Afluente'],
      [P1, 'Tub.Patio Impulsion_EB Ingreso_Afluente'],
      [P1, 'Tub.Patio Afluente_Progreso Ingreso_Afluente'],
      [P1, 'Tub.Patio Garzota Ingreso_Afluente'],
      [P1, 'Tub.Patio Mucho_Lote Ingreso_Afluente'],
      [P1, 'Tub.Patio Vergeles Ingreso_Afluente'],
      [P1, 'Tub.Patio Impulsion_EB Guayacanes']
    ]
  },
  {
    g: 'Pretratamiento',
    d: 'Retención de sólidos gruesos, finos y arenas antes de los tanques; compuertas para aislar canales.',
    on: true,
    c: [
      [P1, 'Estructura De Entrada - Pretratamiento'],
      [P1, 'Cribado - Rejillas'],
      [P1, 'Desarenadores y Control Hidraulico'],
      [P1, 'Clasificador De Arenas']
    ]
  },
  {
    g: 'Tratamiento primario',
    d: 'Floculación, cámara de distribución (CADICAS) y clarificación primaria: el agua no pasa sin sus compuertas, agitadores y barredores.',
    on: true,
    c: [
      [P1, 'Tanques De Floculacion'],
      [P1, 'CADICAS'],
      [P1, 'Tanques De Clarificacion Primaria']
    ]
  },
  {
    g: 'Energía',
    d: 'Acometidas de 69 kV, transformadores, celdas, tableros y CCM que alimentan las estructuras anteriores.',
    on: true,
    c: [
      [P5, 'Acometida y Subestacion Electrica 69 Kv'],
      [P2, 'Subestacion Principal 69Kv y Transformadores'],
      [P2, 'Sistema De Distribucion En Media y Baja Tension']
    ]
  },
  {
    g: 'Opcionales',
    d: 'Fuera de la selección por defecto: hacen falta para la operación continua, la dosificación química o el control remoto, pero no para que el agua ingrese.',
    on: false,
    c: [
      [P1, 'Tanque De Almacenamiento De Agua De Servicio'],
      [P4, 'E.B Cloruro Ferrico'],
      [P1, 'Edificio De Polimeros-CCM2'],
      [P1, 'Edificio De Sopladores-CCM3'],
      [P4, 'Edificio de Hipoclorito de Sodio, SubE N2-CCM4'],
      [P1, 'Control de Olores y CCM'],
      [P4, 'Centro De Control'],
      [P4, 'Instrumentacion y Control'],
      [P5, 'Centro De Control'],
      [P5, 'Instrumentacion y Seguridad'],
      [P5, 'Tanque De Almacenamiento De Combustible'],
      [P7, 'Linea De Impulsion Guayacanes y Repotenciacion Ebar Guayacanes']
    ]
  }
];

export const akey = (p: string, c: string): string => `${String(p).trim()}¦${String(c).trim()}`.toLowerCase();

export const AORDER = new Map<string, number>();
export const ATRAMO = new Map<string, string>();

AGUA.forEach((G, gi) => {
  G.c.forEach(([p, c], ci) => {
    AORDER.set(akey(p, c), gi * 100 + ci);
    ATRAMO.set(akey(p, c), G.g);
  });
});

export const ADEF = (): Set<string> => {
  const set = new Set<string>();
  AGUA.filter(G => G.on).forEach(G => {
    G.c.forEach(([p, c]) => set.add(akey(p, c)));
  });
  return set;
};

export const DIST = akey(P2, 'Sistema De Distribucion En Media y Baja Tension');
export const SLUDGE_EL = /\b(?:CCM|Mcc)\s*-?\s*(?:8|8A|8B|12|13)\b|\bPD-(?:GAS|FoG|UTB)\b|CCM13/i;

export function sludgeElec(it: Equipo): boolean {
  return akey(it.proc, it.cap) === DIST && SLUDGE_EL.test(it.desc || '');
}

export const VALV_RE = /v[aá]lvula/i;

export const isValvulaScap = (scap: string | null | undefined): boolean => {
  if (!scap) return false;
  return VALV_RE.test(String(scap));
};

/* ------------------- (new v32) Válvulas sin desglose .p6 ------------------- */
/** Reparto del monto de los paquetes de válvulas entre etapas. */
export const VALV_PARTE: Record<StageKey, number> = { D: 0.6, E: 0.2, F: 0.2 };

/**
 * Regla de válvulas (memoria «Regla válvulas – pestaña Proceso»). Se cuenta cada rubro que cuelga
 * de una `.p6` de válvulas: Activity ID con el prefijo de la `.p6` sin «.p6» más un punto (el
 * prefijo más largo gana), SCAP Válvulas, Unidad «u» y Cantidad > 0. Su % Ex (no numérico o vacío
 * = 0; redondeado a 2 decimales; tope 100 %) da el estado de cada etapa:
 * - Compra y fabricación: ≥ 60 % terminada; si no, en curso (toda la valvulería está en
 *   fabricación aunque el avance no se refleje). Nunca «Sin iniciar».
 * - Flete: ≥ 80 % terminada; 60–80 % en curso; < 60 % sin iniciar.
 * - Instalación: 100 % terminada; 80–100 % en curso; < 80 % sin iniciar.
 * Lo ejecutado equivalente de cada etapa es la parte de su tramo de % Ex (0–60, 60–80, 80–100):
 * en fabricación, Cantidad × min(% Ex, 60 %) / 60 %. No se usa la columna p6 de la `.p6`
 * (mezcla suministro e instalación). Esta regla manda sobre la del SubC.
 */
export const VALV_TRAMO: Record<StageKey, [number, number]> = { D: [0, 0.6], E: [0.6, 0.8], F: [0.8, 1] };

/** % Ex de un rubro de válvulas según la regla: 0..1, redondeado a 2 decimales. */
export const pctValvula = (v: any): number => Math.min(Math.round((isN(v) ? v : 0) * 100) / 100, 1);

export interface RevisionValvulas {
  /** Rubros con % Ex sobre 100 % en el Master (se cuentan con el tope). */
  sobre100: { id: string; pex: number; qty: number }[];
  /** `.p6` de válvulas sin rubros: no suman. */
  sinRubros: { id: string; qty: number | null }[];
  /** Rubros cuyo % Ex no es numérico (p. ej. «Adicional»): cuentan como 0. */
  noNumericos: number;
}

/** Paquetes `.p6` de válvulas y sus rubros, según la regla de la memoria. */
function rubrosValvulas(raw: RawSnapshot) {
  const T = (v: any) => v == null ? '' : String(v).trim();
  const p6 = new Map<string, any[]>();
  for (const r of raw.m) if (r[14] === 'VP') p6.set(T(r[0]), r);
  const prefijos = [...p6.keys()].map(id => id.slice(0, -3)).sort((a, b) => b.length - a.length);
  const padre = (aid: string) => prefijos.find(p => aid.startsWith(p + '.'));
  const rubros: { r: any[]; padre: string; q: number; p: number }[] = [];
  for (const r of raw.m) {
    if (r[14] !== 'V') continue;
    const aid = T(r[0]);
    if (/\.p6$/i.test(aid) || !isValvulaScap(T(r[11])) || T(r[2]).toLowerCase() !== 'u') continue;
    const q = isN(r[3]) ? r[3] : 0;
    const pp = padre(aid);
    if (!(q > 0) || !pp) continue;
    rubros.push({ r, padre: pp + '.p6', q, p: pctValvula(r[15]) });
  }
  return { p6, rubros };
}

export function revisionValvulas(raw: RawSnapshot): RevisionValvulas {
  const { p6, rubros } = rubrosValvulas(raw);
  const conRubros = new Set(rubros.map(x => x.padre));
  return {
    sobre100: rubros.filter(x => isN(x.r[15]) && x.r[15] > 1.005)
      .map(x => ({ id: String(x.r[0]).trim(), pex: x.r[15], qty: x.q })),
    sinRubros: [...p6.entries()].filter(([id]) => !conRubros.has(id) && !EQUIPOS_EXCLUIDOS.has(id))
      .map(([id, r]) => ({ id, qty: isN(r[3]) ? r[3] : null })),
    noNumericos: rubros.filter(x => !isN(x.r[15])).length
  };
}

export function buildValves(raw: RawSnapshot, items: Map<string, Equipo>) {
  const T = (v: any) => v == null ? '' : String(v).trim();
  const { p6, rubros } = rubrosValvulas(raw);
  const porPaquete = new Map<string, number>();
  for (const x of rubros) porPaquete.set(x.padre, (porPaquete.get(x.padre) || 0) + 1);

  for (const { r, padre, q, p } of rubros) {
    const id = T(r[0]);
    if (EQUIPOS_EXCLUIDOS.has(id) || EQUIPOS_EXCLUIDOS.has(padre)) continue;
    const P = p6.get(padre) || [];
    const de = (i: number) => (r[i] != null && r[i] !== '' ? r[i] : P[i]);
    const venta = isN(r[4]) ? r[4] : 0;
    const vplan = isN(r[24]) ? r[24] : null;
    // Venta Ex del Master repartida en cascada (60 % fabricación, 20 % flete, 20 % instalación);
    // si no la trae, Venta × % Ex.
    let vex = isN(r[17]) ? r[17] : venta * p;
    const subc = T(r[5]) || T(P[5]);
    const etapa = (k: StageKey): Stage => {
      const [a, b] = VALV_TRAMO[k];
      const parte = VALV_PARTE[k];
      const vx = Math.min(Math.max(vex, 0), venta * parte);
      vex -= vx;
      const f = Math.min(Math.max((p - a) / (b - a), 0), 1);
      const done = p >= b - 1e-9;
      const cur = !done && (k === 'D' || p >= a - 1e-9);
      return {
        id,
        name: String(r[1] || ''),
        qty: q,
        venta: venta * parte,
        vex: k === 'F' ? vx + Math.max(vex, 0) : vx,
        vplan: vplan == null ? null : vplan * parte,
        pex: f,
        ex: q * f,
        done,
        status: done ? 'Completed' : cur ? 'In Progress' : null,
        subc,
        start: de(18) || null,
        startA: done || cur,
        fin: de(19) || null,
        finA: done,
        blf: de(20) || null,
        tf: isN(de(21)) ? de(21) : null
      };
    };
    const s = { D: etapa('D'), E: etapa('E'), F: etapa('F') };
    const it: Equipo = {
      base: id,
      s,
      valv: padre,
      nv: porPaquete.get(padre) || 1,
      pexValv: isN(r[15]) ? r[15] : null,
      proc: T(de(9)) || '(sin proceso)',
      cap: T(de(10)) || '(sin CAP)',
      ubic: T(de(8)),
      scap: T(de(11)),
      fam: T(r[12]) || T(de(11)) || 'Valvulas',
      und: 'u',
      qty: q,
      contrato: T(de(6)),
      comp: T(de(22)),
      pend: false,
      desc: String(r[1] || '').replace(/^\s*suministro\s*,?\s*(?:e\s+|y\s+)?instalaci[oó]n\s*(?:y\s+prueba\s+)?(?:de\s+)?/i, '').trim() || String(r[1] || ''),
      prov: subc || '(sin proveedor)',
      inst: ''
    };
    items.set(it.base, it);
  }
}

/* ------------------- Construcción Modelo ------------------- */
export function build(raw: RawSnapshot): Equipo[] {
  const items = new Map<string, Equipo>();

  for (const r of raw.m) {
    if (r[14] === 'V' || r[14] === 'VP') continue;
    let [id, name, und, qty, venta, subc, contrato, p6m, ubic, proc, cap, scap, unit, obs, gr, pex, cex, vex, ms, mf, mbl, mtf, comp] = r;
    comp = comp == null ? '' : String(comp).trim();
    const T = (v: any) => v == null ? '' : String(v).trim();
    const [undS, subcS, procS, capS, scapS, unitS, ubicS, contratoS] = [und, subc, proc, cap, scap, unit, ubic, contrato].map(T);

    const m = String(id).match(/^(.*)\.([DEF])$/i);
    if (!m) continue;

    const st = (GRMAP[String(gr).slice(0, 2)] || m[2].toUpperCase()) as StageKey;
    const base = m[1];
    if (EQUIPOS_EXCLUIDOS.has(base.trim())) continue;

    let it = items.get(base);
    if (!it) {
      it = {
        base,
        s: {} as Record<StageKey, Stage>,
        proc: procS || '(sin proceso)',
        cap: capS || '(sin CAP)',
        ubic: ubicS || '',
        scap: scapS || '',
        fam: unitS || scapS || '(sin tipo)',
        und: undS || '',
        qty: isN(qty) ? qty : 0,
        contrato: contratoS || '',
        comp: comp || '',
        desc: '',
        prov: '',
        inst: '',
        pend: /^p\d+\.D(\.|$)/i.test(String(obs || ''))
      };
      items.set(base, it);
    }

    const status = p6m && p6m !== 'p6' ? String(p6m).trim() : null;
    const q = isN(qty) ? qty : 0;
    const pexN = isN(pex) ? pex : null;
    const ex = isN(cex) ? cex : (pexN !== null ? pexN * q : 0);
    const done = status === 'Completed' || (pexN !== null && pexN >= 0.999) || (q > 0 && ex >= q * 0.999);

    it.s[st] = {
      id: String(id).trim(),
      name: String(name || ''),
      qty: q,
      venta: isN(venta) ? venta : 0,
      vex: isN(vex) ? vex : 0,
      vplan: isN(r[24]) ? r[24] : null,
      pex: pexN,
      ex,
      done,
      status,
      subc: subcS || '',
      start: ms || null,
      startA: status === 'Completed' || status === 'In Progress',
      fin: mf || null,
      finA: status === 'Completed',
      blf: mbl || null,
      tf: isN(mtf) ? mtf : null
    };

    if (st === 'D' && comp) {
      it.comp = comp;
    } else if (!it.comp && comp) {
      it.comp = comp;
    }

    if (st === 'D') {
      it.qty = q;
      it.und = undS || it.und;
      it.desc = String(name || '').replace(/^\s*compra\s+y\s+fabricaci[oó]n\s+(de\s+)?/i, '').trim();
      it.scap = scapS || it.scap;
      it.fam = unitS || scapS || it.fam;
      it.cap = capS || it.cap;
      it.proc = procS || it.proc;
    }
  }

  for (const it of items.values()) {
    for (const k of STG) {
      if (!it.s[k]) {
        it.s[k] = {
          id: `${it.base}.${k}`,
          name: '',
          ex: 0,
          qty: it.qty,
          venta: 0,
          vex: 0,
          vplan: 0,
          pex: 0,
          done: false,
          status: null,
          subc: '',
          start: null,
          startA: false,
          fin: null,
          finA: false,
          blf: null,
          tf: null,
          missing: true
        };
      }
    }

    if (!it.desc) {
      const any = it.s.F?.name || it.s.E?.name || '';
      it.desc = String(any).replace(/^\s*(?:flete\s+de\s+equipo\s+a\s+obra\s+de\s+|instalaci[oó]n\s+y\s+pruebas?\s+de\s+)/i, '').trim();
    }
    it.prov = it.s.D?.subc || it.s.E?.subc || it.s.F?.subc || '(sin proveedor)';
    it.inst = it.s.F?.subc && it.s.F?.subc !== it.prov ? it.s.F.subc : '';
    if (!it.und) it.und = 'u';
  }

  buildValves(raw, items);
  return [...items.values()].sort((a, b) => natCmp(a.base, b.base));
}

/* ------------------- Agregación ------------------- */
export function agg(list: Equipo[]): Agg {
  const a: Agg = {
    n: list.length,
    q: {},
    st: {
      D: { v: 0, vx: 0, ex: {}, dn: {}, pv: null },
      E: { v: 0, vx: 0, ex: {}, dn: {}, pv: null },
      F: { v: 0, vx: 0, ex: {}, dn: {}, pv: null }
    },
    tf: null,
    fin: null,
    blf: null,
    maxLate: null,
    units: []
  };

  for (const it of list) {
    const u = it.und;
    a.q[u] = (a.q[u] || 0) + it.qty;

    for (const k of STG) {
      const s = it.s[k];
      const A = a.st[k];
      A.v += s.venta;
      A.vx += s.vex;
      A.ex[u] = (A.ex[u] || 0) + (s.ex || 0);
      A.dn[u] = (A.dn[u] || 0) + (s.done ? it.qty : 0);

      if (!s.done && isN(s.tf) && s.tf < 400) {
        a.tf = a.tf === null ? s.tf : Math.min(a.tf, s.tf);
      }
    }

    const F = it.s.F;
    if (F.fin && (!a.fin || F.fin > a.fin)) a.fin = F.fin;
    if (F.blf && (!a.blf || F.blf > a.blf)) a.blf = F.blf;

    if (!F.done) {
      const d = dd(F.fin, F.blf);
      if (d !== null) {
        a.maxLate = a.maxLate === null ? d : Math.max(a.maxLate, d);
      }
    }
  }

  a.units = Object.keys(a.q).sort((x, y) => (y === 'u' ? 1 : 0) - (x === 'u' ? 1 : 0) || a.q[y] - a.q[x]);

  for (const k of STG) {
    const A = a.st[k];
    A.pv = A.v > 0 ? A.vx / A.v : null;
  }

  return a;
}

export function fracs(a: Agg, mode: 'ex' | 'done' | 'open'): Record<StageKey, number> {
  const u = a.units[0];
  const Q = a.q[u] || 0;
  const r: Record<StageKey, number> = { D: 0, E: 0, F: 0 };
  for (const k of STG) {
    const e = mode === 'done' ? a.st[k].dn[u] : a.st[k].ex[u];
    r[k] = Q > 0 ? (e || 0) / Q : (a.st[k].pv ?? 0);
  }
  return r;
}

export function stateOf(a: Agg, mode: 'ex' | 'done' | 'open'): [string, string, string] {
  const f = fracs(a, mode);
  if (f.F >= 0.999) return ['st-F', 'text-[#2B7F52] bg-[#DCEFE3] border-transparent', 'Instalado'];
  if (f.F > 0) return ['st-F', 'text-[#2B7F52] bg-[#DCEFE3] border-transparent', 'En instalación'];
  if (f.E >= 0.999) return ['st-E', 'text-[#2C67A6] bg-[#DDE8F4] border-transparent', 'En obra'];
  if (f.E > 0) return ['st-E', 'text-[#2C67A6] bg-[#DDE8F4] border-transparent', 'Flete en curso'];
  if (f.D >= 0.999) return ['st-D', 'text-[#A86B12] bg-[#F6E9D3] border-transparent', 'Fabricado'];
  if (f.D > 0) return ['st-D', 'text-[#A86B12] bg-[#F6E9D3] border-transparent', 'En fabricación'];
  return ['st-0', 'text-slate-500 bg-slate-100 border-slate-200', 'Sin iniciar'];
}

/** Etiqueta de estado de un grupo de equipos, coherente con la regla del SubC de `stSt`. */
export function stateOfItems(a: Agg, mode: 'ex' | 'done' | 'open', items: Equipo[]): [string, string, string] {
  const r = stateOf(a, mode);
  const enCompra = items.some(it => stSt(it, 'D') === 'cur');
  if (r[2] === 'Sin iniciar' && enCompra) return ['st-D', 'text-[#A86B12] bg-[#F6E9D3] border-transparent', 'En fabricación'];
  if (r[2] === 'En fabricación' && items.every(it => stSt(it, 'D') === 'none')) {
    return ['st-0', 'text-slate-500 bg-slate-100 border-slate-200', 'Sin iniciar'];
  }
  return r;
}

export function sentence(a: Agg, label: string, mode: 'ex' | 'done' | 'open'): string {
  const parts = a.units.map(u => {
    const Q = fq(a.q[u]);
    const e = (k: StageKey) => fq((mode === 'done' ? a.st[k].dn[u] : a.st[k].ex[u]) || 0);
    return `${e('D')} ${VERB.D}, ${e('E')} ${VERB.E} y ${e('F')} ${VERB.F} de un total de ${Q} ${u}`;
  });
  return `${label}: ${parts.join('; ')}.`;
}

/* ------------------- Lector Excel Master ------------------- */
function sIso(v: any): string | null {
  if (v == null || v === '') return null;
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v);
    if (!d) return null;
    return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
  }
  const m = String(v).match(/(\d{2})-(\d{2})-(\d{2,4})/);
  if (!m) return null;
  const y = m[3].length === 2 ? '20' + m[3] : m[3];
  return `${y}-${m[2]}-${m[1]}`;
}

function cellV(ws: WorkSheet, r: number, c: number): any {
  const x = ws[XLSX.utils.encode_cell({ r, c })];
  return x ? x.v : null;
}

function findHdr(ws: WorkSheet, names: string[], maxR = 8) {
  if (!ws['!ref']) return null;
  const rg = XLSX.utils.decode_range(ws['!ref']);
  for (let r = rg.s.r; r <= Math.min(rg.e.r, rg.s.r + maxR); r++) {
    const map: Record<string, number> = {};
    for (let c = rg.s.c; c <= rg.e.c; c++) {
      const v = cellV(ws, r, c);
      if (v != null) map[String(v).trim()] = c;
    }
    if (names.every(n => n in map)) return { r, map, rg };
  }
  return null;
}

export async function readMaster(file: File): Promise<{ rows: any[][]; wk: string | null; name: string }> {
  const buf = await file.arrayBuffer();
  await cargarXlsx();
  const wb = XLSX.read(buf, {
    type: 'array',
    sheets: ['cdo', 'CDO'],
    cellFormula: false,
    cellHTML: false,
    cellText: false,
    cellStyles: false
  });
  return leerEquiposDeLibro(wb, file.name);
}

/**
 * Extrae las partidas de equipos (02.Procura_Eq., 03.Flete_Eq., 04.Precom_Eq. y válvulas) de un
 * libro del Master ya leído. Lo usan el botón de carga de Proceso y la carga general del Master.
 */
export function leerEquiposDeLibro(wb: WorkBook, name: string): { rows: any[][]; wk: string | null; name: string } {
  const ws = wb.Sheets.cdo || wb.Sheets.CDO || wb.Sheets[wb.SheetNames.find(n => n.toLowerCase() === 'cdo') || wb.SheetNames[0]];
  if (!ws) throw new Error('No se encontró la pestaña cdo en el archivo.');

  const need = [
    'Activity ID', 'Activity Name', 'Unidad', 'Cantidad', 'Venta', 'SubC', 'Contrato', 'p6',
    'Ubicacion', 'Proceso', 'CAP', 'SCAP', 'Unit', 'Obs', 'Grupos', '% Ex', 'Cantidad Ex',
    'Venta Ex', 'Start', 'Finish', 'blFinish', 'Float', 'Componente'
  ];

  const h = findHdr(ws, need);
  if (!h) {
    throw new Error('En 2. Master no encontré la pestaña cdo con las columnas requeridas.');
  }

  const C = need.map(n => h.map[n]);
  const gi = h.map['Grupos'];
  const cPlan = h.map['Venta_Plan']; // opcional: los Master antiguos no la traen
  const wi = h.map['WBS'];

  const vcols = Object.entries(h.map)
    .filter(([k]) => /^V-/.test(k))
    .map(([k, c]) => [k, c] as [string, number])
    .sort((a, b) => a[1] - b[1])
    .slice(-12);
  const vs = vcols.map(() => 0);

  const rows: any[][] = [];
  for (let r = h.r + 1; r <= h.rg.e.r; r++) {
    vcols.forEach(([_, c], i) => {
      const v = cellV(ws, r, c);
      if (typeof v === 'number') vs[i] += Math.abs(v);
    });

    const aid = String(cellV(ws, r, C[0]) ?? '').trim();
    const wbs = wi == null ? '' : String(cellV(ws, r, wi) ?? '').trim();
    const g = cellV(ws, r, gi);
    let gk: string | null = null;

    /* (new v31-v32) válvulas: filas .p6 con SCAP Válvulas (VP) y sus partidas, enlazadas por la columna WBS (V) */
    if (VALV_RE.test(String(cellV(ws, r, C[11]) ?? '')) && !/^0[1234]\./.test(String(g || ''))) {
      if (/\.p6$/.test(aid)) gk = 'VP';
      // Rubros: se enlazan con su .p6 por el Activity ID (buildValves); se guardan los de la
      // columna WBS .p6 y los de unidad «u» con cantidad, por si su WBS no apunta a la .p6
      else if (/\.p6$/.test(wbs) || (String(cellV(ws, r, C[2]) ?? '').trim() === 'u' && Number(cellV(ws, r, C[3])) > 0)) gk = 'V';
      else continue;
    } else {
      if (!/^0[234]\./.test(String(g || ''))) continue;
      if (!/(Procura_Eq|Flete_Eq|Precom_Eq)/.test(String(g || ''))) continue;
      gk = String(g).slice(0, 2);
    }

    const v = C.map(c => cellV(ws, r, c));
    const num = (x: any) => typeof x === 'number' ? x : null;

    const row: any[] = [
      String(v[0] || '').trim(),
      v[1],
      v[2],
      num(v[3]),
      num(v[4]),
      v[5],
      v[6],
      v[7],
      v[8],
      v[9],
      v[10],
      v[11],
      v[12],
      v[13],
      gk,
      typeof v[15] === 'number' ? v[15] : (v[15] != null ? String(v[15]) : null),
      num(v[16]),
      num(v[17]),
      sIso(v[18]),
      sIso(v[19]),
      sIso(v[20]),
      num(v[21]),
      v[22] == null ? null : String(v[22]).trim()
    ];
    row.push(gk === 'V' ? wbs : null); // [23] paquete de la válvula
    row.push(cPlan == null ? null : num(cellV(ws, r, cPlan))); // [24] Venta_Plan
    rows.push(row);
  }

  if (!rows.length) {
    throw new Error('El Master no tiene partidas en 02.Procura_Eq., 03.Flete_Eq. o 04.Precom_Eq. en la columna Grupos.');
  }

  let wk: string | null = null;
  vcols.forEach(([k], i) => {
    if (vs[i] > 1000) wk = k.slice(2);
  });

  return { rows, wk, name };
}

/** Snapshot de equipos listo para Proceso a partir de un libro del Master. */
export function snapshotDeLibro(wb: WorkBook, name: string): RawSnapshot {
  const { rows, wk } = leerEquiposDeLibro(wb, name);
  return {
    meta: { master: name, masterWeek: wk || 'S/F', built: new Date().toISOString().slice(0, 10), cargado: new Date().toISOString() },
    m: rows
  } as RawSnapshot;
}
