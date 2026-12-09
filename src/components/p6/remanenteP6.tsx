/**
 * Ventana «Remaining work» (botón junto a Schedule (F9), decisión del 9-dic-2026): el trabajo remanente
 * con la lógica actual, por mes (o semana / trimestre), en barras: Remaining Units (de la asignación de
 * material, como Activity Usage › Units › Remaining) y el personal requerido (o las cuadrillas) para
 * ejecutarlo, con la misma estimación que Activity Usage › Resources (cuadrilla por SubC con la matriz de
 * personal, o horas-hombre de montaje en 04.Precom_Eq). El usuario elige el conjunto (tipo, fase, ubicación,
 * SubC, SCAP y texto —con Enter—) y cómo agruparlo (por defecto SCAP: p. ej. en 03.Equipo Mecanico ·
 * Installation, Compuertas / Bombas / Equipos de izaje): un solo gráfico de Remaining Units con barras apiladas por
 * grupo (decisión del 9-dic-2026: p. ej. febrero = compuertas + bombas + izaje en una barra) y otro igual de personal,
 * con una tabla-leyenda por grupo (clic = mostrar / ocultar en los gráficos; ▸ = sus actividades).
 */
import React from 'react';
import { X, ChevronRight, ChevronDown, FileSpreadsheet } from 'lucide-react';
import { celda } from '../../utils/p6/xer';
import { aMinutos } from '../../utils/p6/calendario';
import type { ModeloP6 } from '../../utils/p6/modelo';
import { CAMPOS_AGRUPACION, valorCampo, type CampoAgrupacion, type Clasificacion } from '../../utils/p6/vistaEjecucion';
import { calcularUso, faseDe, sumarTramo, type FaseUso } from '../../utils/p6/uso';
import { estimarCuadrillas, POR_DEFECTO } from '../../utils/p6/cuadrillas';
import { CUADRILLA_DISCIPLINA, FACTOR_LOCAL, esPrecomEq, rendimientoDe, type Disciplina } from '../../utils/p6/rendimientos';
import { useMatrizPersonal } from './cuadrillasP6';
import type { UbicNivel } from './nivelacionP6';
import type { Actividad } from '../../types';

const MES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fCorta = (t: number | null | undefined) => {
  if (t == null || !isFinite(t)) return '';
  const d = new Date(t * 60000);
  return `${String(d.getUTCDate()).padStart(2, '0')}-${MES[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`;
};
const FASES: [FaseUso, string][] = [['procura', 'Procurement'], ['flete', 'Freight'], ['montaje', 'Installation'], ['construccion', 'Construction']];
const UBICS: [UbicNivel, string][] = [['merinos', 'Merinos'], ['progreso', 'Progreso'], ['guayacanes', 'Guayacanes']];
/** Ajustes guardados antes del 9-dic-2026 tenían un solo valor por desplegable. */
const aLista = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : v ? [v as T] : []);
type Escala = 'weeks' | 'months' | 'quarters';
const ESCALAS: [Escala, string][] = [['weeks', 'Weeks'], ['months', 'Months'], ['quarters', 'Quarters']];
interface FiltroRem {
  // Varios valores a la vez en cada desplegable (decisión del 9-dic-2026); vacío = cualquiera
  tipo: string[]; fase: FaseUso[]; ubic: UbicNivel[]; subc: string[]; scap: string[]; texto: string;
  // agrupar: niveles de agrupación (decisión del 9-dic-2026), el primero apila los gráficos
  agrupar: CampoAgrupacion[]; escala: Escala; vista: 'personnel' | 'crews'; sinD: boolean;
  // Con dos niveles o más: barras agrupadas por el 2º nivel (apiladas por el 1º) o solo apiladas (decisión del 9-dic-2026)
  barras: 'agrupadas' | 'apiladas';
}
const POR_DEF: FiltroRem = { tipo: [], fase: ['montaje'], ubic: [], subc: [], scap: [], texto: '', agrupar: ['scap'], escala: 'months', vista: 'personnel', sinD: true, barras: 'agrupadas' };
const CLAVE_LS = 'p6.remanente';
const leerLocal = <T,>(k: string, def: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : def; } catch { return def; } };
const num = (v: number, d = 1) => v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: d });
/** Colores de los grupos apilados (corporativo primero, luego contrastes). */
const PALETA = ['#312E81', '#E3A008', '#0F766E', '#C0392B', '#5B8DEF', '#8E44AD', '#2E9E3A', '#D35400', '#A5B4FC', '#16A085', '#7F8C8D', '#F1C40F', '#1E1B4B', '#E67E22', '#27AE60', '#9B59B6', '#34495E', '#E74C3C', '#3498DB', '#B7950B'];
const SIN = '(none)';
/** Opciones de los desplegables de mayor a menor nº de actividades (decisión del 9-dic-2026); empate, alfabético. */
const porCuenta = (a: [string, number], b: [string, number]) => b[1] - a[1] || a[0].localeCompare(b[0], 'es', { numeric: true });

/** Límites de los períodos (minutos UTC) desde el que contiene `desde` hasta pasar `hasta`. Semanas de domingo a sábado, como el cdo. */
function limites(desde: number, hasta: number, escala: Escala): number[] {
  const d = new Date(desde * 60000);
  const y = d.getUTCFullYear(), mo = d.getUTCMonth();
  const out: number[] = [];
  if (escala === 'weeks') {
    let t = Date.UTC(y, mo, d.getUTCDate() - d.getUTCDay()) / 60000;
    out.push(t);
    while (t <= hasta && out.length < 400) { t += 7 * 1440; out.push(t); }
    return out;
  }
  const paso = escala === 'months' ? 1 : 3;
  let k = escala === 'months' ? mo : Math.floor(mo / 3) * 3;
  let t = Date.UTC(y, k, 1) / 60000;
  out.push(t);
  while (t <= hasta && out.length < 400) { k += paso; t = Date.UTC(y, k, 1) / 60000; out.push(t); }
  return out;
}
const etiqueta = (t: number, escala: Escala) => {
  const d = new Date(t * 60000);
  const a = String(d.getUTCFullYear()).slice(2);
  if (escala === 'quarters') return `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${a}`;
  if (escala === 'weeks') return `${String(d.getUTCDate()).padStart(2, '0')}-${MES[d.getUTCMonth()]}`;
  return `${MES[d.getUTCMonth()]} ${a}`;
};

interface Grupo { clave: string; ruta: string; nivel: number; acts: number[]; units: Float64Array; pers: Float64Array; remU: number; unidades: Map<string, number>; hijos: Grupo[] | null }
const SEP = ' › ';

export const DialogoRemanente: React.FC<{
  m: ModeloP6; clasif: Map<string, Clasificacion>; master: Map<string, Actividad>; version: number;
  ubicacion: (i: number) => UbicNivel | '';
  onIr: (i: number) => void; onCerrar: () => void;
}> = ({ m, clasif, master, version, ubicacion, onIr, onCerrar }) => {
  const t = m.task;
  const campo = React.useCallback((i: number, k: CampoAgrupacion) => { const c = celda(t, t.filas[i], 'task_code'); return valorCampo(master.get(c), k, clasif.get(c)); }, [t, master, clasif]);
  const masterDe = React.useCallback((i: number) => master.get(celda(t, t.filas[i], 'task_code')), [t, master]);
  const esTarea = (fl: string[]) => { const tipo = celda(t, fl, 'task_type'); return tipo !== 'TT_Mile' && tipo !== 'TT_FinMile' && tipo !== 'TT_LOE' && tipo !== 'TT_WBS'; };

  // Valores del 05.Tipo presentes (actividades no terminadas)
  const tipos = React.useMemo(() => {
    const c = new Map<string, number>();
    t.filas.forEach((fl, i) => { if (celda(t, fl, 'status_code') === 'TK_Complete' || !esTarea(fl)) return; const v = campo(i, 'tipo'); if (v) c.set(v, (c.get(v) ?? 0) + 1); });
    return [...c].sort(porCuenta);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, campo, version]);
  const [f, setF] = React.useState<FiltroRem>(() => {
    const guardado = leerLocal<Partial<FiltroRem> | null>(CLAVE_LS, null);
    if (guardado) return {
      ...POR_DEF, ...guardado, texto: guardado.texto ?? '',
      tipo: aLista(guardado.tipo), fase: aLista(guardado.fase), ubic: aLista(guardado.ubic), subc: aLista(guardado.subc), scap: aLista(guardado.scap),
      agrupar: aLista<CampoAgrupacion>(guardado.agrupar).length ? aLista<CampoAgrupacion>(guardado.agrupar) : POR_DEF.agrupar,
    };
    return POR_DEF;
  });
  // Primera vez: el tipo mecánico, como el ejemplo (Compuertas, Bombas, Equipos de izaje)
  React.useEffect(() => {
    if (leerLocal<unknown>(CLAVE_LS, null)) return;
    const mec = tipos.find(([v]) => /mec[aá]n/i.test(v));
    if (mec) setF(x => ({ ...x, tipo: [mec[0]] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tipos.length]);
  React.useEffect(() => { try { localStorage.setItem(CLAVE_LS, JSON.stringify(f)); } catch { /* sin almacenamiento */ } }, [f]);
  // Texto: solo se aplica con Enter
  const [borrador, setBorrador] = React.useState(f.texto);
  React.useEffect(() => { setBorrador(f.texto); }, [f.texto]);

  // Partida D (WBS de primer nivel «D», pendientes de confirmar: fechas provisionales)
  const esPartidaD = React.useMemo(() => {
    const w = m.xer.tablas.get('PROJWBS');
    const nodos = new Map<string, { padre: string; cod: string }>();
    for (const fw of w?.filas || []) nodos.set(celda(w!, fw, 'wbs_id'), { padre: celda(w!, fw, 'parent_wbs_id'), cod: celda(w!, fw, 'wbs_short_name') });
    const cache = new Map<string, boolean>();
    const enD = (id: string): boolean => {
      if (cache.has(id)) return cache.get(id)!;
      const r: string[] = [];
      for (let x = nodos.get(id); x; x = nodos.get(x.padre)) r.unshift(x.cod);
      const v = r[1] === 'D';
      cache.set(id, v);
      return v;
    };
    return (i: number) => enD(celda(t, t.filas[i], 'wbs_id'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, version]);

  // Recuentos de fase y ubicación para sus desplegables (cada uno con los demás filtros)
  const cuentasFU = React.useMemo(() => {
    const fase = new Map<string, number>(), ubic = new Map<string, number>();
    const txt = f.texto.trim().toLowerCase().split(',').map(x => x.trim()).filter(Boolean);
    t.filas.forEach((fl, i) => {
      if (!esTarea(fl) || celda(t, fl, 'status_code') === 'TK_Complete') return;
      if (f.tipo.length && !f.tipo.includes(campo(i, 'tipo'))) return;
      if (f.sinD && esPartidaD(i)) return;
      if (txt.length) {
        const cod = celda(t, fl, 'task_code').toLowerCase(), nom = celda(t, fl, 'task_name').toLowerCase();
        if (!txt.some(x => cod.includes(x) || nom.includes(x))) return;
      }
      const fa = faseDe(celda(t, fl, 'task_name')), ub = ubicacion(i);
      if (!f.ubic.length || f.ubic.includes(ub as UbicNivel)) fase.set(fa, (fase.get(fa) ?? 0) + 1);
      if (ub && (!f.fase.length || f.fase.includes(fa))) ubic.set(ub, (ubic.get(ub) ?? 0) + 1);
    });
    return { fase, ubic };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, campo, f.tipo, f.fase, f.ubic, f.sinD, f.texto, ubicacion, esPartidaD, version]);
  const opcFase = FASES.map(([v, etq]) => ({ v, etq, n: cuentasFU.fase.get(v) ?? 0 })).sort((a, b) => b.n - a.n);
  const opcUbic = UBICS.map(([v, etq]) => ({ v, etq, n: cuentasFU.ubic.get(v) ?? 0 })).sort((a, b) => b.n - a.n);

  // Conjunto antes de SubC / SCAP (para los recuentos de esos desplegables)
  const base = React.useMemo(() => {
    const out: number[] = [];
    const txt = f.texto.trim().toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
    t.filas.forEach((fl, i) => {
      if (!esTarea(fl) || celda(t, fl, 'status_code') === 'TK_Complete') return;
      if (f.tipo.length && !f.tipo.includes(campo(i, 'tipo'))) return;
      if (f.fase.length && !f.fase.includes(faseDe(celda(t, fl, 'task_name')))) return;
      if (f.ubic.length && !f.ubic.includes(ubicacion(i) as UbicNivel)) return;
      if (f.sinD && esPartidaD(i)) return;
      if (txt.length) {
        const cod = celda(t, fl, 'task_code').toLowerCase(), nom = celda(t, fl, 'task_name').toLowerCase();
        if (!txt.some(x => cod.includes(x) || nom.includes(x))) return;
      }
      out.push(i);
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, campo, f.tipo, f.fase, f.ubic, f.sinD, f.texto, ubicacion, esPartidaD, version]);
  const valores = React.useMemo(() => {
    const subc = new Map<string, number>(), scap = new Map<string, number>();
    for (const i of base) {
      const s = campo(i, 'subcontratista'); if (s) subc.set(s, (subc.get(s) ?? 0) + 1);
      if (!f.subc.length || f.subc.includes(s)) { const c = campo(i, 'scap'); if (c) scap.set(c, (scap.get(c) ?? 0) + 1); }
    }
    const orden = (x: Map<string, number>) => [...x].sort(porCuenta);
    return { subc: orden(subc), scap: orden(scap) };
  }, [base, campo, f.subc]);
  const conjunto = React.useMemo(() => base.filter(i => (!f.subc.length || f.subc.includes(campo(i, 'subcontratista'))) && (!f.scap.length || f.scap.includes(campo(i, 'scap')))), [base, campo, f.subc, f.scap]);

  // Períodos: desde el de la fecha de datos hasta el fin temprano más tardío del conjunto
  const lim = React.useMemo(() => {
    let fin = m.fechaDatos;
    for (const i of conjunto) { const ef = aMinutos(celda(t, t.filas[i], 'early_end_date')); if (ef != null && ef > fin) fin = ef; }
    return limites(m.fechaDatos, fin, f.escala);
  }, [m, t, conjunto, f.escala]);
  const nPer = Math.max(0, lim.length - 1);

  // Personal: la misma estimación que Activity Usage › Resources (tamaños de cuadrilla guardados en «Crew size»)
  const matriz = useMatrizPersonal(true);
  const tamManual = React.useMemo(() => leerLocal<Record<string, number>>('p6.cuadrillas', {}), []);
  const tamDefecto = React.useMemo(() => leerLocal<number>('p6.cuadrillaDefecto', POR_DEFECTO), []);
  const tamDisc = React.useMemo(() => ({ ...CUADRILLA_DISCIPLINA, ...leerLocal<Partial<Record<Disciplina, number>>>('p6.cuadrillaDisc', {}) }), []);
  const factorLocal = React.useMemo(() => leerLocal<number>('p6.factorLocal', FACTOR_LOCAL), []);
  const hhAct = React.useMemo(() => {
    const out = new Map<number, { H: number; disc: Disciplina }>();
    t.filas.forEach((fl, i) => {
      if (!esPrecomEq(campo(i, 'grupo'))) return;
      const a = masterDe(i);
      const cant = Number(a?.cantidadCdo) || 0;
      if (!a || cant <= 0) return;
      const rd = rendimientoDe({ componente: campo(i, 'componente'), scap: campo(i, 'scap'), unit: campo(i, 'unit'), descripcion: a.descripcion || celda(t, fl, 'task_name'), unidad: a.unidad });
      out.set(i, { H: cant * rd.hh[1] * factorLocal, disc: rd.disciplina });
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t, campo, masterDe, factorLocal, version]);
  const incluirRec = React.useCallback((i: number) => {
    const fa = faseDe(celda(t, t.filas[i], 'task_name'));
    return (fa === 'montaje' || fa === 'construccion') && !/ingenier/i.test(campo(i, 'grupo'));
  }, [t, campo]);
  const subcDe = React.useCallback((i: number) => campo(i, 'subcontratista'), [campo]);
  const estCuad = React.useMemo(() => (matriz.registros ? estimarCuadrillas(m, subcDe, incluirRec, matriz.registros, 8) : new Map()),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [matriz.registros, m, subcDe, incluirRec, version]);
  const personasDe = React.useCallback((i: number) => {
    if (f.vista === 'crews') return 1;
    const s = subcDe(i);
    return tamManual[s] ?? estCuad.get(s)?.estimado ?? tamDefecto;
  }, [f.vista, subcDe, tamManual, estCuad, tamDefecto]);

  const usoU = React.useMemo(() => calcularUso(m, lim, 'units'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, lim, version]);
  const usoP = React.useMemo(() => calcularUso(m, lim, 'resources', {
    incluir: i => incluirRec(i) || hhAct.has(i), personas: personasDe,
    hh: i => hhAct.get(i)?.H ?? null, porCuadrilla: i => tamDisc[hhAct.get(i)?.disc ?? 'Mecánica'], cuadrillas: f.vista === 'crews',
  }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [m, lim, incluirRec, personasDe, hhAct, tamDisc, f.vista, version]);

  // Grupos: un nivel por campo de f.agrupar (p. ej. SCAP › SubC), cada nivel ordenado por personas-mes
  const { grupos, sinTrabajo } = React.useMemo(() => {
    let sinTrabajo = 0;
    const conTrabajo: number[] = [];
    for (const i of conjunto) {
      const ru = usoU.get(i)?.r, rp = usoP.get(i)?.r;
      const sumU = ru ? ru.vals.reduce((s2, v) => s2 + v, 0) : 0;
      const sumP = rp ? rp.vals.reduce((s2, v) => s2 + v, 0) : 0;
      if (sumU <= 1e-9 && sumP <= 1e-9) { sinTrabajo++; continue; }
      conTrabajo.push(i);
    }
    const sumaP = (x: Grupo) => x.pers.reduce((s2, v) => s2 + v, 0);
    const armar = (acts: number[], nivel: number, padre: string): Grupo[] => {
      const g = new Map<string, Grupo>();
      for (const i of acts) {
        const ru = usoU.get(i)?.r, rp = usoP.get(i)?.r;
        const sumU = ru ? ru.vals.reduce((s2, v) => s2 + v, 0) : 0;
        const k = campo(i, f.agrupar[nivel]) || SIN;
        const x = g.get(k) ?? g.set(k, { clave: k, ruta: padre ? padre + SEP + k : k, nivel, acts: [], units: new Float64Array(nPer), pers: new Float64Array(nPer), remU: 0, unidades: new Map(), hijos: null }).get(k)!;
        const u = (masterDe(i)?.unidad || '').trim() || '?';
        x.acts.push(i);
        sumarTramo(x.units, ru); sumarTramo(x.pers, rp);
        x.remU += sumU;
        if (sumU > 1e-9) x.unidades.set(u, (x.unidades.get(u) ?? 0) + sumU);
      }
      const lista = [...g.values()].sort((a2, b2) => (a2.clave === SIN ? 1 : b2.clave === SIN ? -1 : sumaP(b2) - sumaP(a2) || b2.remU - a2.remU || a2.clave.localeCompare(b2.clave)));
      if (nivel + 1 < f.agrupar.length) for (const x of lista) x.hijos = armar(x.acts, nivel + 1, x.ruta);
      return lista;
    };
    return { grupos: armar(conTrabajo, 0, ''), sinTrabajo };
  }, [conjunto, usoU, usoP, campo, masterDe, f.agrupar, nPer]);
  const etqNiveles = f.agrupar.map(k => CAMPOS_AGRUPACION.find(c => c.k === k)?.etq ?? k).join(SEP);

  const [abiertos, setAbiertos] = React.useState<Set<string>>(new Set());
  const alternar = (k: string) => setAbiertos(s => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const etqPers = f.vista === 'crews' ? 'Crews' : 'Personnel';
  const unidadDe = (x: Grupo) => [...x.unidades].sort((a, b) => b[1] - a[1]).map(([u]) => u);
  const etiquetas = React.useMemo(() => lim.slice(0, -1).map(x => etiqueta(x, f.escala)), [lim, f.escala]);

  const exportar = async () => {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    // Hoja «Remaining work» = la tabla de la ventana (decisión del 9-dic-2026): Total shown, cada grupo visible con dos
    // filas (Units y Personnel / Crews) y sus actividades debajo en el esquema de Excel (+/−; desplegadas solo las que
    // están desplegadas en pantalla), con Total, Peak y una columna por período.
    const ws = wb.addWorksheet('Remaining work', { views: [{ state: 'frozen', xSplit: 3, ySplit: 2 }] });
    ws.properties.outlineProperties = { summaryBelow: false, summaryRight: false };
    ws.properties.outlineLevelRow = f.agrupar.length;
    const grupoEtq = etqNiveles;
    ws.addRow([`Remaining work (current logic) · Data Date ${fCorta(m.fechaDatos)} · ${[f.tipo.join(' + '), f.fase.map(k => FASES.find(x => x[0] === k)?.[1]).join(' + '), f.ubic.map(k => UBICS.find(x => x[0] === k)?.[1]).join(' + '), f.subc.join(' + '), f.scap.join(' + '), f.texto && `«${f.texto}»`].filter(Boolean).join(' · ')} · grouped by ${grupoEtq}${ocultos.size ? ` · ${ocultos.size} hidden: ${[...ocultos].join(', ')}` : ''}`]);
    ws.getRow(1).font = { bold: true };
    const cab = ['', grupoEtq, 'Activity ID', 'Activity Name', 'SubC', 'Status', 'Rem. Start', 'Finish', ...etiquetas, 'Act.', 'Unit', 'Measure', 'Total', 'Peak'];
    // Act. / Unit / Measure / Total / Peak al final, como en la pantalla (decisión del 9-dic-2026)
    const P0 = 9; // primera columna de período
    const cAct = P0 + nPer, cMed = cAct + 2, cTot = cAct + 3;
    ws.addRow(cab);
    ws.getRow(2).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(2).eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } }; });
    const argb = (hex: string) => 'FF' + hex.replace('#', '').toUpperCase();
    const enPer = (tramo: { desde: number; vals: ArrayLike<number> } | undefined) => {
      const r = new Array<number | null>(nPer).fill(null);
      if (tramo) for (let k = 0; k < tramo.vals.length; k++) { const v = tramo.vals[k]; if (Math.abs(v) > 0.005) r[tramo.desde + k] = v; }
      return r;
    };
    const par = (p2: { color?: string; grupo: string; id?: string; nombre?: string; subc?: string; estado?: string; ini?: string; fin?: string; acts?: number | null; unidad: string;
      u: (number | null)[]; pr: (number | null)[]; fondo: string; fondo2: string; negrita?: boolean; nivel?: number; oculta?: boolean; sangria?: number }) => {
      const suma = (v: (number | null)[]) => v.reduce<number>((a2, x) => a2 + (x ?? 0), 0);
      const pico = (v: (number | null)[]) => v.reduce<number>((a2, x) => Math.max(a2, x ?? 0), 0);
      const filas2 = [
        ws.addRow(['', p2.grupo, p2.id ?? '', p2.nombre ?? '', p2.subc ?? '', p2.estado ?? '', p2.ini ?? '', p2.fin ?? '', ...p2.u, p2.acts ?? null, p2.unidad, 'Units', suma(p2.u), pico(p2.u)]),
        ws.addRow(['', p2.grupo, p2.id ?? '', p2.nombre ?? '', p2.subc ?? '', p2.estado ?? '', p2.ini ?? '', p2.fin ?? '', ...p2.pr, p2.acts ?? null, p2.unidad, etqPers, f.vista === 'personnel' ? suma(p2.pr) : null, pico(p2.pr)]),
      ];
      filas2.forEach((r, k) => {
        for (let c = 2; c <= cab.length; c++) {
          const cel = r.getCell(c);
          cel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(k ? p2.fondo2 : p2.fondo) } };
          if ((c >= P0 && c < cAct) || c >= cTot) cel.numFmt = '#,##0.0';
          cel.font = { bold: !!p2.negrita, color: { argb: k && ((c >= P0 && c < cAct) || c >= cMed) ? 'FF0F766E' : 'FF14212A' } };
        }
        if (p2.color) r.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(p2.color) } };
        r.getCell(cMed).font = { color: { argb: k ? 'FF0F766E' : 'FF5A6A74' } };
        r.getCell(cTot).font = { bold: true, color: { argb: k ? 'FF0F766E' : 'FF14212A' } };
        r.getCell(cAct).border = { left: { style: 'thin', color: { argb: 'FFD5DEE2' } } };
        if (!k) r.eachCell({ includeEmpty: true }, c => { c.border = { ...c.border, top: { style: 'thin', color: { argb: 'FFE2E6E9' } } }; });
        if (p2.sangria) r.getCell(2).alignment = { indent: p2.sangria };
        if (p2.nivel) { r.outlineLevel = p2.nivel; r.hidden = !!p2.oculta; }
      });
    };
    par({ grupo: 'Total shown', acts: visiblesG.reduce((a2, x) => a2 + x.acts.length, 0), unidad: unidadesVis.join(', '),
      u: Array.from(totU), pr: Array.from(totP), fondo: '#E3E5F6', fondo2: '#E3E5F6', negrita: true });
    // Cada nivel con su sangría de Excel y en el esquema; se ve desplegado lo que está desplegado en pantalla
    const exportarGrupo = (x: Grupo, color: string, visible: boolean) => {
      const arriba = x.nivel === 0;
      par({ color: arriba ? color : undefined, grupo: x.clave, acts: x.acts.length, unidad: unidadDe(x).join(', '), u: Array.from(x.units), pr: Array.from(x.pers),
        fondo: arriba ? '#FFFFFF' : '#FBFCFE', fondo2: arriba ? '#F7F8FC' : '#F3F5FA', negrita: arriba, nivel: x.nivel, oculta: !visible, sangria: x.nivel });
      const abierto = visible && abiertos.has(x.ruta);
      if (x.hijos) { for (const h of x.hijos) exportarGrupo(h, color, abierto); return; }
      for (const i of [...x.acts].sort(porInicio)) {
        const fl = t.filas[i];
        const activa = celda(t, fl, 'status_code') === 'TK_Active';
        par({ grupo: x.ruta, id: celda(t, fl, 'task_code'), nombre: celda(t, fl, 'task_name'), subc: campo(i, 'subcontratista'), estado: activa ? 'In Progress' : 'Not Started',
          ini: fCorta(activa ? m.fechaDatos : aMinutos(celda(t, fl, 'early_start_date'))), fin: fCorta(aMinutos(celda(t, fl, 'early_end_date'))), unidad: masterDe(i)?.unidad || '',
          u: enPer(usoU.get(i)?.r), pr: enPer(usoP.get(i)?.r), fondo: '#FFFDF5', fondo2: '#FBF8EC', nivel: x.nivel + 1, oculta: !abierto });
      }
    };
    for (const x of visiblesG) exportarGrupo(x, colorDe.get(x.clave)!, true);
    [2.5, 30, 16, 44, 14, 11, 11, 11].forEach((w, k) => { ws.getColumn(k + 1).width = w; });
    for (let k = P0; k < cAct; k++) ws.getColumn(k).width = 10;
    [7, 9, 11, 11, 10].forEach((w, k) => { ws.getColumn(cAct + k).width = w; });
    ws.autoFilter = { from: { row: 2, column: 2 }, to: { row: 2, column: cab.length } };
    const wa = wb.addWorksheet('Activities', { views: [{ state: 'frozen', ySplit: 1 }] });
    const cabA = [etqNiveles, 'Activity ID', 'Activity Name', 'SubC', 'Status', 'Remaining Units', 'Unit', 'Remaining Start', 'Finish', `${etqPers} (peak)`];
    wa.addRow(cabA);
    wa.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    wa.getRow(1).eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } }; });
    const hojas = (x: Grupo): Grupo[] => (x.hijos ? x.hijos.flatMap(hojas) : [x]);
    for (const x of grupos.flatMap(hojas)) for (const i of x.acts) {
      const fl = t.filas[i];
      const ru = usoU.get(i)?.r, rp = usoP.get(i)?.r;
      const ini = celda(t, fl, 'status_code') === 'TK_Active' ? m.fechaDatos : aMinutos(celda(t, fl, 'early_start_date'));
      wa.addRow([x.ruta, celda(t, fl, 'task_code'), celda(t, fl, 'task_name'), campo(i, 'subcontratista'), celda(t, fl, 'status_code') === 'TK_Active' ? 'In Progress' : 'Not Started',
        ru ? ru.vals.reduce((s, v) => s + v, 0) : 0, masterDe(i)?.unidad || '', fCorta(ini), fCorta(aMinutos(celda(t, fl, 'early_end_date'))), rp ? Math.max(0, ...rp.vals) : 0]);
    }
    wa.getColumn(6).numFmt = '#,##0.00'; wa.getColumn(10).numFmt = '#,##0.0';
    [26, 16, 50, 14, 12, 14, 7, 14, 12, 14].forEach((w, k) => { wa.getColumn(k + 1).width = w; });
    wa.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cabA.length } };
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a'); a.href = url; a.download = `T3_remaining_work_${f.escala}_${new Date().toISOString().slice(0, 10)}.xlsx`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const sel = 'border border-[#D5DEE2] rounded px-1.5 py-1 bg-white';
  // Grupos ocultos con clic en la leyenda (no se apilan ni suman)
  const [ocultos, setOcultos] = React.useState<Set<string>>(new Set());
  const claveAgrupar = f.agrupar.join('|');
  React.useEffect(() => { setOcultos(new Set()); setAbiertos(new Set()); }, [claveAgrupar]);
  const colorDe = React.useMemo(() => new Map(grupos.map((x, k) => [x.clave, x.clave === SIN ? '#B8C0C6' : PALETA[k % PALETA.length]])), [grupos]);
  const visiblesG = grupos.filter(x => !ocultos.has(x.clave));
  const sumaDe = (vals: ArrayLike<number>) => { let s2 = 0; for (let k = 0; k < vals.length; k++) s2 += vals[k]; return s2; };
  const sumar = (k: 'units' | 'pers') => { const r = new Float64Array(nPer); for (const x of visiblesG) for (let j = 0; j < nPer; j++) r[j] += x[k][j]; return r; };
  const totU = sumar('units'), totP = sumar('pers');
  const unidadesVis = [...new Set(visiblesG.flatMap(x => unidadDe(x)))];
  const per = f.escala === 'weeks' ? 'week' : f.escala === 'quarters' ? 'quarter' : 'month';
  const series = (k: 'units' | 'pers') => visiblesG.map(x => ({ clave: x.clave, color: colorDe.get(x.clave)!, vals: x[k] }));
  // Barras agrupadas (decisión del 9-dic-2026): en cada período una barra por valor del 2º nivel de agrupación,
  // apilada por los grupos del 1º nivel con sus colores; orden por personas-mes (Units si empatan), «(none)» al final
  const agrupadas = f.agrupar.length > 1 && f.barras === 'agrupadas';
  const etq2 = f.agrupar.length > 1 ? (CAMPOS_AGRUPACION.find(c => c.k === f.agrupar[1])?.etq ?? f.agrupar[1]) : '';
  const claves2 = (() => {
    if (!agrupadas) return [] as string[];
    const t2 = new Map<string, [number, number]>();
    for (const x of visiblesG) for (const h of x.hijos ?? []) {
      const a = t2.get(h.clave) ?? [0, 0];
      a[0] += sumaDe(h.pers); a[1] += sumaDe(h.units); t2.set(h.clave, a);
    }
    return [...t2].filter(([, [p2, u2]]) => p2 > 0.005 || u2 > 0.005)
      .sort((a, b) => (a[0] === SIN ? 1 : 0) - (b[0] === SIN ? 1 : 0) || b[1][0] - a[1][0] || b[1][1] - a[1][1]).map(([k]) => k);
  })();
  const racimos = (k: 'units' | 'pers') => claves2.map(c2 => ({
    clave: c2,
    segs: visiblesG.flatMap(x => { const h = x.hijos?.find(y => y.clave === c2); return h ? [{ clave: x.clave, color: colorDe.get(x.clave)!, vals: h[k] }] : []; }),
  }));
  // Tabla bajo los gráficos: por grupo (y sus actividades) una fila de Remaining Units y otra de personal
  // (o cuadrillas) con el valor de cada período, alineada con las barras por su etiqueta (decisión del 9-dic-2026).
  const ANCHO_PER = 56;
  const anchoTabla = 22 + 210 + 38 + 50 + 64 + 62 + 52 + nPer * ANCHO_PER;
  // Los gráficos ocupan el espacio que deja la tabla (decisión del 9-dic-2026): se mide su columna
  const refGraf = React.useRef<HTMLDivElement>(null);
  const [tamGraf, setTamGraf] = React.useState({ w: 440, h: 500 });
  React.useLayoutEffect(() => {
    const el = refGraf.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setTamGraf(t0 => {
      const w = Math.floor(el.clientWidth - 18), h = Math.floor(el.clientHeight - 18);
      return Math.abs(t0.w - w) < 2 && Math.abs(t0.h - h) < 2 ? t0 : { w, h };
    }));
    ro.observe(el);
    return () => ro.disconnect();
  });
  const celdas = (vals: ArrayLike<number>, desde: number, dec: number, extra = '') => Array.from({ length: nPer }, (_, k) => {
    const v = k >= desde && k - desde < vals.length ? vals[k - desde] : 0;
    return <td key={k} className={`px-1 text-right tabular-nums ${extra}`}>{Math.abs(v) > 0.005 ? v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec }) : ''}</td>;
  });
  const maxDe = (vals: ArrayLike<number>) => { let mx = 0; for (let k = 0; k < vals.length; k++) if (vals[k] > mx) mx = vals[k]; return mx; };
  const fijo = 'sticky z-[1]';
  // Act. / Unit / Measure / Total / Peak al final derecho de la tabla, fijas al desplazar (decisión del 9-dic-2026)
  const DER = { act: 52 + 62 + 64 + 50, unit: 52 + 62 + 64, med: 52 + 62, tot: 52 };
  const filasPar = (p: {
    clave: string; nombre: React.ReactNode; flecha?: React.ReactNode; acts: React.ReactNode; unidad: string;
    u: ArrayLike<number>; uDesde: number; pr: ArrayLike<number>; pDesde: number; fondo: string; fondo2: string; clase?: string; attrs?: Record<string, string>;
  }) => (
    <React.Fragment key={p.clave}>
      <tr {...p.attrs} data-rem-medida="units" className={`border-t border-[#E2E6E9] ${p.clase ?? ''}`} style={{ background: p.fondo }}>
        <td rowSpan={2} className={`${fijo} left-0 px-0.5 text-center align-middle`} style={{ background: p.fondo }}>{p.flecha}</td>
        <td rowSpan={2} className={`${fijo} left-[22px] px-1 align-middle border-r border-[#D5DEE2]`} style={{ background: p.fondo, width: 210, maxWidth: 210 }}>{p.nombre}</td>
        {celdas(p.u, p.uDesde, 1)}
        <td rowSpan={2} className={`${fijo} px-1 text-right align-middle border-l border-[#D5DEE2]`} style={{ right: DER.act, background: p.fondo }}>{p.acts}</td>
        <td rowSpan={2} className={`${fijo} px-1 align-middle truncate`} style={{ right: DER.unit, background: p.fondo, maxWidth: 50 }} title={p.unidad}>{p.unidad}</td>
        <td className={`${fijo} px-1 text-[#5A6A74]`} style={{ right: DER.med, background: p.fondo }}>Units</td>
        <td className={`${fijo} px-1 text-right font-semibold tabular-nums`} style={{ right: DER.tot, background: p.fondo }}>{num(sumaDe(p.u), 1)}</td>
        <td className={`${fijo} px-1 text-right tabular-nums`} style={{ right: 0, background: p.fondo }}>{num(maxDe(p.u), 1)}</td>
      </tr>
      <tr data-rem-medida="pers" className={p.clase ?? ''} style={{ background: p.fondo2 }}>
        {celdas(p.pr, p.pDesde, 1, 'text-[#0F766E]')}
        <td className={`${fijo} px-1 text-[#0F766E]`} style={{ right: DER.med, background: p.fondo2 }}>{etqPers}</td>
        <td className={`${fijo} px-1 text-right font-semibold tabular-nums`} style={{ right: DER.tot, background: p.fondo2 }}>{f.vista === 'personnel' ? num(sumaDe(p.pr), 1) : ''}</td>
        <td className={`${fijo} px-1 text-right tabular-nums`} style={{ right: 0, background: p.fondo2 }}>{num(maxDe(p.pr), 1)}</td>
      </tr>
    </React.Fragment>
  );
  const vacio = new Float64Array(0);
  const porInicio = (a2: number, b2: number) => (aMinutos(celda(t, t.filas[a2], 'early_start_date')) ?? 0) - (aMinutos(celda(t, t.filas[b2], 'early_start_date')) ?? 0);
  // Un grupo (de cualquier nivel), y si está desplegado sus subgrupos o, en el último nivel, sus actividades
  const filasGrupo = (x: Grupo, oculto: boolean, color: string): React.ReactNode => {
    const abierto = abiertos.has(x.ruta), arriba = x.nivel === 0;
    const sangria = x.nivel * 12;
    return (
      <React.Fragment key={x.ruta}>
        {filasPar({
          clave: x.ruta, fondo: arriba ? '#FFFFFF' : '#FBFCFE', fondo2: arriba ? '#F7F8FC' : '#F3F5FA', clase: oculto ? 'opacity-45' : '',
          attrs: arriba ? { 'data-remanente-grupo': x.clave } : { 'data-rem-subgrupo': x.ruta },
          flecha: (
            <button onClick={() => alternar(x.ruta)} className="p-0.5 hover:bg-[#EEF0FB] rounded cursor-pointer" title={x.hijos ? 'Show the next level' : 'Show the activities'}>
              {abierto ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            </button>
          ),
          nombre: arriba ? (
            <button data-rem-leyenda={x.clave} onClick={() => setOcultos(o => { const n = new Set(o); if (n.has(x.clave)) n.delete(x.clave); else n.add(x.clave); return n; })}
              className="flex items-center gap-1.5 cursor-pointer font-semibold text-[#1E1B4B] max-w-full text-left" title={oculto ? 'Show in the charts' : 'Hide from the charts'}>
              <span className="inline-block w-3 h-3 rounded-sm shrink-0" style={{ background: oculto ? 'transparent' : color, border: `1.5px solid ${color}` }} />
              <span className={`truncate ${oculto ? 'line-through' : ''}`}>{x.clave}</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 min-w-0 text-[#1E1B4B]" style={{ paddingLeft: sangria }} title={x.ruta}>
              <button onClick={() => alternar(x.ruta)} className="inline-block w-2 h-2 rounded-full shrink-0 cursor-pointer" style={{ background: color, opacity: 0.55 }} />
              <span className="truncate">{x.clave}</span>
            </div>
          ),
          acts: num(x.acts.length, 0), unidad: unidadDe(x).join(', '), u: x.units, uDesde: 0, pr: x.pers, pDesde: 0,
        })}
        {abierto && (x.hijos ? x.hijos.map(h => filasGrupo(h, oculto, color)) : [...x.acts].sort(porInicio).map(i => {
          const fl = t.filas[i];
          const ru = usoU.get(i)?.r, rp = usoP.get(i)?.r;
          const activa = celda(t, fl, 'status_code') === 'TK_Active';
          const cod = celda(t, fl, 'task_code'), nom = celda(t, fl, 'task_name');
          const detalle = `${campo(i, 'subcontratista') || '—'} · ${activa ? 'In Progress' : 'Not Started'} · ${fCorta(activa ? m.fechaDatos : aMinutos(celda(t, fl, 'early_start_date')))} → ${fCorta(aMinutos(celda(t, fl, 'early_end_date')))}`;
          return filasPar({
            clave: `${x.ruta}|${i}`, fondo: '#FFFDF5', fondo2: '#FBF8EC', clase: `text-[10.5px] ${oculto ? 'opacity-45' : ''}`, attrs: { 'data-remanente-act': cod },
            nombre: (
              <div className="min-w-0" style={{ paddingLeft: sangria + 12 }} title={`${cod} · ${nom}\n${detalle}`}>
                <div className="truncate"><button onClick={() => onIr(i)} className="text-[#312E81] hover:underline cursor-pointer font-mono" title="Go to the activity">{cod}</button> <span>{nom}</span></div>
                <div className="truncate text-[#5A6A74] text-[9.5px]">{detalle}</div>
              </div>
            ),
            acts: '', unidad: masterDe(i)?.unidad || '',
            u: ru?.vals ?? vacio, uDesde: ru?.desde ?? 0, pr: rp?.vals ?? vacio, pDesde: rp?.desde ?? 0,
          });
        }))}
      </React.Fragment>
    );
  };
  const tablaGrupos = () => (
    <div id="p6-rem-tabla" className="overflow-auto bg-white border border-[#E2E6E9] rounded h-full">
      <table id="p6-rem-leyenda" className="border-collapse text-[11px]" style={{ tableLayout: 'fixed', width: anchoTabla }}>
        <colgroup>
          <col style={{ width: 22 }} /><col style={{ width: 210 }} />
          {etiquetas.map((_, k) => <col key={k} style={{ width: ANCHO_PER }} />)}
          <col style={{ width: 38 }} /><col style={{ width: 50 }} /><col style={{ width: 64 }} /><col style={{ width: 62 }} /><col style={{ width: 52 }} />
        </colgroup>
        <thead className="bg-[#EEF0FB] text-[#1E1B4B] text-[10.5px] sticky top-0 z-[3]">
          <tr className="[&>th]:bg-[#EEF0FB]">
            <th className="sticky left-0 z-[4] py-1" />
            <th className="sticky left-[22px] z-[4] px-1 text-left border-r border-[#D5DEE2] truncate" title="Click the color of a group to show / hide it in the charts">{etqNiveles}</th>
            {etiquetas.map((e, k) => <th key={k} data-rem-periodo={e} className="px-1 text-right whitespace-nowrap">{e}</th>)}
            <th className="sticky z-[4] px-1 text-right border-l border-[#D5DEE2]" style={{ right: DER.act }}>Act.</th>
            <th className="sticky z-[4] px-1 text-left" style={{ right: DER.unit }}>Unit</th>
            <th className="sticky z-[4] px-1 text-left" style={{ right: DER.med }}>Measure</th>
            <th className="sticky z-[4] px-1 text-right" style={{ right: DER.tot }} title={`Units: remaining units · ${etqPers}: ${f.vista === 'personnel' ? `person-${per}s` : 'not added up'}`}>Total</th>
            <th className="sticky z-[4] px-1 text-right" style={{ right: 0 }}>Peak</th>
          </tr>
        </thead>
        <tbody>
          {filasPar({
            clave: '__total', fondo: '#E3E5F6', fondo2: '#E3E5F6', clase: 'font-semibold', attrs: { 'data-rem-total': '1' },
            nombre: <span className="text-[#1E1B4B]">Total shown{ocultos.size ? ` (${ocultos.size} hidden)` : ''}</span>,
            acts: num(visiblesG.reduce((a2, x) => a2 + x.acts.length, 0), 0), unidad: unidadesVis.join(', '),
            u: totU, uDesde: 0, pr: totP, pDesde: 0,
          })}
          {grupos.map(x => filasGrupo(x, ocultos.has(x.clave), colorDe.get(x.clave)!))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="fixed inset-0 z-[70] bg-black/30 flex items-center justify-center p-4" onClick={onCerrar}>
      <div id="p6-remanente-ventana" className="bg-[#F4F4F4] border border-[#9A9A9A] shadow-2xl w-[min(1880px,98vw)] h-[94vh] flex flex-col text-[11.5px] text-[#14212A]" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-3 py-1.5 bg-[#E2E2E2] border-b border-[#B5B5B5]">
          <b>Remaining work · current logic</b>
          <button onClick={onCerrar} className="p-0.5 hover:bg-white rounded cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
        <div className="p-3 flex flex-col gap-2 overflow-hidden min-h-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold">Activities:</span>
            <Multi id="p6-rem-tipo" todos="Any type" plural="types" titulo="Type (05.Tipo); count = activities not completed" valor={f.tipo} onCambio={v => setF({ ...f, tipo: v })}
              opciones={tipos.map(([v, n]) => ({ v, etq: v, n }))} />
            <Multi id="p6-rem-fase" todos="Any phase" plural="phases" titulo="Phase by activity name" valor={f.fase} onCambio={v => setF({ ...f, fase: v as FaseUso[] })}
              opciones={opcFase} />
            <Multi id="p6-rem-ubic" todos="Any location" plural="locations" titulo="Location, the same as the location filter of the top bar" valor={f.ubic} onCambio={v => setF({ ...f, ubic: v as UbicNivel[] })}
              opciones={opcUbic} />
            <Multi id="p6-rem-subc" todos="Any subcontractor" plural="subcontractors" titulo="Subcontractor (11.SubC)" valor={f.subc} onCambio={v => setF({ ...f, subc: v })}
              opciones={valores.subc.map(([v, n]) => ({ v, etq: v, n }))} />
            <Multi id="p6-rem-scap" todos="Any SCAP" plural="SCAP" titulo="SCAP (07.SCAP)" valor={f.scap} onCambio={v => setF({ ...f, scap: v })}
              opciones={valores.scap.map(([v, n]) => ({ v, etq: v, n }))} />
            <input id="p6-rem-texto" value={borrador} onChange={e => setBorrador(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); setF({ ...f, texto: borrador.trim() }); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setBorrador(f.texto); } }}
              placeholder="Activity ID or name (Enter)" title="Contains, not case-sensitive; several separated by commas = any. Press Enter to apply, Esc to undo the typing"
              className={`${sel} w-[190px] ${borrador.trim() !== f.texto ? '!bg-amber-50 !border-amber-400' : f.texto ? '!bg-[#FFF8C5]' : ''}`} />
            {f.texto && <button id="p6-rem-texto-quitar" onClick={() => { setF({ ...f, texto: '' }); setBorrador(''); }} className="p-0.5 hover:bg-white rounded cursor-pointer" title="Clear text"><X className="w-3.5 h-3.5" /></button>}
            <label className="flex items-center gap-1 cursor-pointer" title="Leave out the WBS «D» (items pending confirmation by the Engineer, provisional dates 30-Apr-27)">
              <input id="p6-rem-sin-d" type="checkbox" checked={f.sinD} onChange={e => setF({ ...f, sinD: e.target.checked })} /> Without «D» items
            </label>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold">Group by:</span>
            {f.agrupar.map((k, n) => (
              <span key={n} data-rem-nivel={n} className="flex items-center gap-0.5">
                {n > 0 && <span className="text-[#5A6A74] mr-0.5">›</span>}
                <select id={n ? `p6-rem-agrupar-${n}` : 'p6-rem-agrupar'} value={k} className={sel}
                  onChange={e => { const a2 = [...f.agrupar]; a2[n] = e.target.value as CampoAgrupacion; setF({ ...f, agrupar: a2 }); }}>
                  {CAMPOS_AGRUPACION.filter(c => c.k === k || !f.agrupar.includes(c.k)).map(c => <option key={c.k} value={c.k}>{c.etq}</option>)}
                </select>
                {f.agrupar.length > 1 && (
                  <button data-rem-nivel-quitar={n} onClick={() => setF({ ...f, agrupar: f.agrupar.filter((_, j) => j !== n) })} className="p-0.5 hover:bg-white rounded cursor-pointer" title="Remove this level">
                    <X className="w-3 h-3" />
                  </button>
                )}
              </span>
            ))}
            {f.agrupar.length < 4 && (
              <select id="p6-rem-agrupar-mas" value="" className={`${sel} text-[#5A6A74]`} title="Add a grouping level (the first level stacks the charts)"
                onChange={e => { if (e.target.value) setF({ ...f, agrupar: [...f.agrupar, e.target.value as CampoAgrupacion] }); }}>
                <option value="">+ level</option>
                {CAMPOS_AGRUPACION.filter(c => !f.agrupar.includes(c.k)).map(c => <option key={c.k} value={c.k}>{c.etq}</option>)}
              </select>
            )}
            {f.agrupar.length > 1 && (
              <div id="p6-rem-barras" className="flex items-center border border-[#D5DEE2] rounded overflow-hidden bg-white" title={`Clustered: one bar per ${etq2} in each period, stacked by ${CAMPOS_AGRUPACION.find(c => c.k === f.agrupar[0])?.etq ?? f.agrupar[0]}`}>
                {(['agrupadas', 'apiladas'] as const).map(k => (
                  <button key={k} data-rem-barras={k} onClick={() => setF({ ...f, barras: k })}
                    className={`px-2 py-1 cursor-pointer ${f.barras === k ? 'bg-[#312E81] text-white' : 'hover:bg-[#EEF0FB]'}`}>{k === 'agrupadas' ? `Clustered by ${etq2}` : 'Stacked'}</button>
                ))}
              </div>
            )}
            <div className="flex items-center border border-[#D5DEE2] rounded overflow-hidden bg-white">
              {ESCALAS.map(([k, etq]) => (
                <button key={k} data-rem-escala={k} onClick={() => setF({ ...f, escala: k })}
                  className={`px-2 py-1 cursor-pointer ${f.escala === k ? 'bg-[#312E81] text-white' : 'hover:bg-[#EEF0FB]'}`}>{etq}</button>
              ))}
            </div>
            <div className="flex items-center border border-[#D5DEE2] rounded overflow-hidden bg-white" title="Personnel = crews × people per crew of its SubC (or installation man-hours in 04.Precom_Eq), as Activity Usage › Resources; crew sizes from «Crew size»">
              {(['personnel', 'crews'] as const).map(k => (
                <button key={k} data-rem-vista={k} onClick={() => setF({ ...f, vista: k })}
                  className={`px-2 py-1 cursor-pointer ${f.vista === k ? 'bg-[#0F766E] text-white' : 'hover:bg-[#E6F4F1]'}`}>{k === 'personnel' ? 'Personnel' : 'Crews'}</button>
              ))}
            </div>
            <span className="text-[#5A6A74]">
              Data Date {fCorta(m.fechaDatos)} · {num(conjunto.length, 0)} activities not completed{sinTrabajo ? ` (${num(sinTrabajo, 0)} without remaining units or crew)` : ''}
              {matriz.cargando ? ' · loading personnel matrix…' : ''}
            </span>
            <button id="p6-rem-exportar" onClick={exportar} disabled={!grupos.length}
              className="ml-auto px-2 py-1 border border-[#B5B5B5] rounded bg-white hover:bg-[#F5F8F9] cursor-pointer flex items-center gap-1 disabled:opacity-50">
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#2B7F52]" /> Export Excel
            </button>
          </div>
          <div className="text-[#5A6A74] text-[10.5px]">
            Remaining Units of the material assignment (load them with «Units &amp; attributes ← Master») spread over the working time of each activity from its remaining start to its early finish; {etqPers.toLowerCase()} as Activity Usage › Resources (Installation and Construction activities; 04.Precom_Eq from installation man-hours). Nothing is changed in the schedule.
          </div>
          <div id="p6-rem-graficos" className="min-h-0 flex-1 flex gap-2 overflow-hidden">
            {grupos.length ? (
              <>
                <div id="p6-rem-resumen" className="w-[190px] shrink-0 bg-white border border-[#8A8FC9] rounded p-2 flex flex-col gap-2 overflow-y-auto">
                  <div className="text-[#5A6A74] text-[10.5px] leading-[1.45]">
                    <div><b className="text-[#1E1B4B] text-[12px]">{num(visiblesG.reduce((a, x) => a + x.acts.length, 0), 0)}</b> activities</div>
                    <div><b className="text-[#14212A] text-[12px]">{num(visiblesG.reduce((a, x) => a + x.remU, 0), 1)}</b> remaining units{unidadesVis.length ? ` (${unidadesVis.join(', ')})` : ''}</div>
                    <div>peak <b className="text-[#14212A] text-[12px]">{num(Math.max(0, ...totP), 1)}</b> {etqPers.toLowerCase()}</div>
                    {f.vista === 'personnel' && <div><b className="text-[#14212A] text-[12px]">{num(totP.reduce((a, v) => a + v, 0), 1)}</b> person-{per}s</div>}
                    {ocultos.size > 0 && <div className="text-amber-700">{ocultos.size} hidden</div>}
                  </div>
                  <div id="p6-rem-leyenda-chips" className="flex flex-col gap-0.5 text-[10.5px] border-t border-[#E2E6E9] pt-1.5">
                    {grupos.map(x => {
                      const oculto = ocultos.has(x.clave);
                      return (
                        <button key={x.clave} data-rem-chip={x.clave} onClick={() => setOcultos(o => { const n = new Set(o); if (n.has(x.clave)) n.delete(x.clave); else n.add(x.clave); return n; })}
                          className={`flex items-center gap-1.5 cursor-pointer text-left hover:bg-[#F7F8FC] rounded px-0.5 ${oculto ? 'opacity-45 line-through' : ''}`} title={oculto ? 'Show in the charts' : 'Hide from the charts'}>
                          <span className="inline-block w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: oculto ? 'transparent' : colorDe.get(x.clave), border: `1.5px solid ${colorDe.get(x.clave)}` }} />
                          <span className="truncate">{x.clave}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div ref={refGraf} id="p6-rem-col-graficos" className="flex-1 min-w-[380px] bg-white border border-[#8A8FC9] rounded p-2 flex flex-col gap-2 overflow-hidden">
                  {agrupadas ? (
                    <>
                      <Agrupadas id="p6-rem-graf-units" titulo={`Remaining Units per ${per}${unidadesVis.length > 1 ? ` (mixed: ${unidadesVis.join(', ')})` : unidadesVis.length ? ` (${unidadesVis[0]})` : ''} · by ${etq2}`} racimos={racimos('units')} etiquetas={etiquetas} ancho={tamGraf.w} alto={Math.max(200, Math.floor((tamGraf.h - 2 * 16 - 8) / 2))} />
                      <Agrupadas id="p6-rem-graf-pers" titulo={`${etqPers} required (average per ${per}) · by ${etq2}`} racimos={racimos('pers')} etiquetas={etiquetas} ancho={tamGraf.w} alto={Math.max(200, Math.floor((tamGraf.h - 2 * 16 - 8) / 2))} />
                    </>
                  ) : (
                    <>
                      <Apiladas id="p6-rem-graf-units" titulo={`Remaining Units per ${per}${unidadesVis.length > 1 ? ` (mixed: ${unidadesVis.join(', ')})` : unidadesVis.length ? ` (${unidadesVis[0]})` : ''}`} series={series('units')} totales={totU} etiquetas={etiquetas} ancho={tamGraf.w} alto={Math.max(170, Math.floor((tamGraf.h - 2 * 16 - 8) / 2))} />
                      <Apiladas id="p6-rem-graf-pers" titulo={`${etqPers} required (average per ${per})`} series={series('pers')} totales={totP} etiquetas={etiquetas} ancho={tamGraf.w} alto={Math.max(170, Math.floor((tamGraf.h - 2 * 16 - 8) / 2))} />
                    </>
                  )}
                </div>
                <div className="min-w-0 min-h-0 shrink" style={{ width: anchoTabla + 16, maxWidth: '62%' }}>{tablaGrupos()}</div>
              </>
            ) : <div className="px-2 py-6 text-center text-[#5A6A74] bg-white border border-[#E2E6E9] rounded">No remaining work with this selection.</div>}
          </div>
        </div>
      </div>
    </div>
  );
};

/** Barras apiladas por período: un segmento por grupo (con su valor dentro si cabe) y el total encima. */
const Apiladas: React.FC<{ id: string; titulo: string; series: { clave: string; color: string; vals: Float64Array }[]; totales: Float64Array; etiquetas: string[]; ancho?: number; alto?: number }> = ({ id, titulo, series, totales, etiquetas, ancho: anchoDisp = 440, alto = 205 }) => {
  const n = totales.length;
  const max = Math.max(1e-9, ...totales);
  // Compacto (decisión del 9-dic-2026: resumen a la izquierda y tabla a la derecha): ~420 px de barras
  const w = Math.max(12, Math.min(160, (anchoDisp - 12) / Math.max(1, n)));
  const M = 6, ancho = 2 * M + n * w, pie = 16, cab = 14;
  const esc = (alto - pie - cab) / max;
  const bw = Math.max(4, Math.min(90, w <= 30 ? w - 6 : w * 0.62));
  const fs = bw >= 50 ? 10.5 : 8.5; // tamaño del valor dentro del segmento
  const salto = Math.ceil(34 / w); // etiquetas de período: una de cada «salto» si no caben
  const f1 = (v: number) => (v >= 100 ? v.toFixed(0) : v.toFixed(1));
  return (
    <div id={id} className="min-w-0">
      <div className="text-[10.5px] font-semibold mb-0.5 text-center">{titulo}</div>
      <div className="overflow-x-auto">
        <svg width={ancho} height={alto} className="block mx-auto">
          {Array.from({ length: n }, (_, k) => {
            const x = M + k * w + (w - bw) / 2;
            let base = alto - pie;
            return (
              <g key={k} data-rem-barra={etiquetas[k]}>
                <rect x={M + k * w} y={cab} width={w} height={alto - pie - cab} fill="transparent"><title>{`${etiquetas[k]}: ${totales[k].toLocaleString('en-US', { maximumFractionDigits: 2 })}`}</title></rect>
                {series.map(s => {
                  const v = s.vals[k];
                  if (v <= 1e-9) return null;
                  const h = v * esc;
                  base -= h;
                  return (
                    <g key={s.clave} data-rem-segmento={s.clave}>
                      <rect x={x} y={base} width={bw} height={h} fill={s.color} stroke="#fff" strokeWidth={h > 2 ? 0.6 : 0}><title>{`${etiquetas[k]} · ${s.clave}: ${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`}</title></rect>
                      {h >= fs + 3 && bw >= 22 && <text x={x + bw / 2} y={base + h / 2 + fs / 2 - 1} fontSize={fs} textAnchor="middle" fill="#fff" pointerEvents="none">{f1(v)}</text>}
                    </g>
                  );
                })}
                {totales[k] > 0.05 && w >= 22 && <text x={x + bw / 2} y={base - 3} fontSize={bw >= 50 ? 11.5 : 9.5} textAnchor="middle" fill="#14212A" fontWeight="bold">{f1(totales[k])}</text>}
                {k % salto === 0 && <text x={M + k * w + w / 2} y={alto - 4} fontSize={w >= 60 ? 10.5 : 9} textAnchor="middle" fill="#14212A">{etiquetas[k]}</text>}
              </g>
            );
          })}
          <line x1={M - 2} x2={ancho - M + 2} y1={alto - pie} y2={alto - pie} stroke="#9AA6AD" />
        </svg>
      </div>
    </div>
  );
};

/**
 * Barras agrupadas por período (decisión del 9-dic-2026): una barra por valor del 2º nivel de agrupación
 * (mismo orden en todos los períodos), apilada por los grupos del 1º nivel; su nombre debajo, girado, y el
 * total encima; el período bajo su grupo de barras. Si no caben, el gráfico se desplaza en horizontal.
 */
const Agrupadas: React.FC<{ id: string; titulo: string; racimos: { clave: string; segs: { clave: string; color: string; vals: Float64Array }[] }[]; etiquetas: string[]; ancho?: number; alto?: number }> = ({ id, titulo, racimos, etiquetas, ancho: anchoDisp = 440, alto = 240 }) => {
  const n = etiquetas.length;
  const tot = racimos.map(r => Float64Array.from({ length: n }, (_, k) => r.segs.reduce((a, s) => a + (s.vals[k] > 0 ? s.vals[k] : 0), 0)));
  const max = Math.max(1e-9, ...tot.flatMap(t => Array.from(t)));
  // En cada período solo las barras con valor (mismo orden en todos): el ancho del período depende de cuántas tiene
  const conValor = Array.from({ length: n }, (_, k) => racimos.map((_, j) => j).filter(j => tot[j][k] > 0.005));
  const nBarras = conValor.reduce((a, l) => a + Math.max(1, l.length), 0);
  const M = 6, sep = 8; // margen y hueco entre períodos
  const bw = Math.max(8, Math.min(46, (anchoDisp - 2 * M - n * sep) / Math.max(1, nBarras) - 1));
  const anchos = conValor.map(l => Math.max(1, l.length) * (bw + 1) + sep);
  const xs = anchos.reduce<number[]>((a, w2, k) => { a.push(k ? a[k - 1] + anchos[k - 1] : M); return a; }, []);
  const ancho = 2 * M + anchos.reduce((a, w2) => a + w2, 0), cab = 14;
  const largoEtq = Math.min(14, Math.max(...racimos.map(r => r.clave.length), 4));
  const pieEtq = Math.round(largoEtq * 5.2) + 6, pie = pieEtq + 16;
  const esc = (alto - pie - cab - 10) / max;
  const fs = bw >= 30 ? 9.5 : 8;
  const f1 = (v: number) => (v >= 100 ? v.toFixed(0) : v.toFixed(1));
  const corto = (t: string) => (t.length > largoEtq ? t.slice(0, largoEtq - 1) + '…' : t);
  return (
    <div id={id} className="min-w-0">
      <div className="text-[10.5px] font-semibold mb-0.5 text-center">{titulo}</div>
      <div className="overflow-x-auto">
        <svg width={ancho} height={alto} className="block mx-auto">
          {Array.from({ length: n }, (_, k) => {
            const x0 = xs[k] + sep / 2;
            return (
              <g key={k} data-rem-barra={etiquetas[k]}>
                {k > 0 && <line x1={xs[k]} x2={xs[k]} y1={cab} y2={alto - pie + pieEtq} stroke="#E2E6E9" />}
                {conValor[k].map((j, q) => {
                  const r = racimos[j];
                  const x = x0 + q * (bw + 1);
                  let base = alto - pie;
                  return (
                    <g key={r.clave} data-rem-racimo={r.clave}>
                      <rect x={x} y={cab} width={bw} height={alto - pie - cab} fill="transparent"><title>{`${etiquetas[k]} · ${r.clave}: ${tot[j][k].toLocaleString('en-US', { maximumFractionDigits: 2 })}`}</title></rect>
                      {r.segs.map(s => {
                        const v = s.vals[k];
                        if (!(v > 1e-9)) return null;
                        const h = v * esc;
                        base -= h;
                        return (
                          <g key={s.clave} data-rem-segmento={s.clave}>
                            <rect x={x} y={base} width={bw} height={h} fill={s.color} stroke="#fff" strokeWidth={h > 2 ? 0.6 : 0}><title>{`${etiquetas[k]} · ${r.clave} · ${s.clave}: ${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`}</title></rect>
                            {h >= fs + 3 && bw >= 22 && <text x={x + bw / 2} y={base + h / 2 + fs / 2 - 1} fontSize={fs} textAnchor="middle" fill="#fff" pointerEvents="none">{f1(v)}</text>}
                          </g>
                        );
                      })}
                      {tot[j][k] > 0.05 && (bw >= 16 || tot[j][k] >= max * 0.2) && <text x={x + bw / 2} y={base - 3} fontSize={bw >= 22 ? 9.5 : 7.5} textAnchor="middle" fill="#14212A" fontWeight="bold">{f1(tot[j][k])}</text>}
                      <text transform={`translate(${x + bw / 2 + 3}, ${alto - pie + 4}) rotate(-90)`} fontSize={bw >= 11 ? 8.5 : 7.5} textAnchor="end" fill="#5A6A74">{corto(r.clave)}<title>{r.clave}</title></text>
                    </g>
                  );
                })}
                <text x={xs[k] + anchos[k] / 2} y={alto - 4} fontSize={10.5} textAnchor="middle" fill="#14212A" fontWeight="bold">{etiquetas[k]}</text>
              </g>
            );
          })}
          <line x1={M - 2} x2={ancho - M + 2} y1={alto - pie} y2={alto - pie} stroke="#9AA6AD" />
        </svg>
      </div>
    </div>
  );
};

/** Desplegable con casillas: varios valores a la vez (ninguno = cualquiera). Menú en posición fija, búsqueda si hay muchos. */
const Multi: React.FC<{
  id: string; todos: string; plural: string; titulo: string; valor: string[]; onCambio: (v: string[]) => void;
  opciones: { v: string; etq: string; n?: number }[];
}> = ({ id, todos, plural, titulo, valor, onCambio, opciones }) => {
  const [abierto, setAbierto] = React.useState(false);
  const [pos, setPos] = React.useState({ x: 0, y: 0 });
  const [buscar, setBuscar] = React.useState('');
  const refBtn = React.useRef<HTMLButtonElement>(null);
  const refMenu = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => { if (!refMenu.current?.contains(e.target as Node) && !refBtn.current?.contains(e.target as Node)) setAbierto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setAbierto(false); } };
    document.addEventListener('mousedown', fuera); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', esc, true); };
  }, [abierto]);
  // Los elegidos que ya no están en la lista (p. ej. otro tipo) se siguen mostrando para poder quitarlos
  const lista = [...opciones, ...valor.filter(v => !opciones.some(o => o.v === v)).map(v => ({ v, etq: v, n: 0 }))];
  const q = buscar.trim().toLowerCase();
  const vistas = q ? lista.filter(o => o.etq.toLowerCase().includes(q)) : lista;
  const alternar = (v: string) => onCambio(valor.includes(v) ? valor.filter(x => x !== v) : [...valor, v]);
  const texto = !valor.length ? todos : valor.length === 1 ? (lista.find(o => o.v === valor[0])?.etq ?? valor[0]) : `${valor.length} ${plural}`;
  return (
    <>
      <button ref={refBtn} id={id} title={valor.length ? `${titulo}\n${valor.map(v => lista.find(o => o.v === v)?.etq ?? v).join('\n')}` : titulo}
        onClick={() => { const r = refBtn.current!.getBoundingClientRect(); setPos({ x: r.left, y: r.bottom + 2 }); setAbierto(a => !a); setBuscar(''); }}
        className={`border rounded px-1.5 py-1 flex items-center gap-1 cursor-pointer max-w-[230px] ${valor.length ? 'bg-[#FFF8C5] border-[#E3C14A]' : 'bg-white border-[#D5DEE2]'}`}>
        <span className="truncate">{texto}</span><ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#5A6A74]" />
      </button>
      {abierto && (
        <div ref={refMenu} id={`${id}-menu`} className="fixed z-[90] bg-white border border-[#9A9A9A] shadow-xl rounded text-[11.5px] min-w-[220px] max-w-[360px] flex flex-col"
          style={{ left: Math.min(pos.x, window.innerWidth - 370), top: pos.y, maxHeight: Math.max(200, window.innerHeight - pos.y - 16) }}>
          {lista.length > 10 && (
            <input autoFocus value={buscar} onChange={e => setBuscar(e.target.value)} placeholder="Search…" className="m-1.5 mb-1 border border-[#D5DEE2] rounded px-1.5 py-0.5" />
          )}
          <button data-multi-todos onClick={() => onCambio([])} className={`text-left px-2 py-1 hover:bg-[#EEF0FB] cursor-pointer flex items-center gap-1.5 border-b border-[#E2E6E9] ${!valor.length ? 'font-semibold' : ''}`}>
            <input type="checkbox" readOnly checked={!valor.length} className="pointer-events-none" /> {todos}
          </button>
          <div className="overflow-y-auto">
            {vistas.map(o => (
              <label key={o.v} data-multi-opcion={o.v} className="px-2 py-0.5 hover:bg-[#EEF0FB] cursor-pointer flex items-center gap-1.5">
                <input type="checkbox" checked={valor.includes(o.v)} onChange={() => alternar(o.v)} />
                <span className="truncate flex-1" title={o.etq}>{o.etq}</span>
                {o.n != null && <span className="text-[#5A6A74] tabular-nums">{o.n}</span>}
              </label>
            ))}
            {!vistas.length && <div className="px-2 py-1 text-[#5A6A74]">No matches</div>}
          </div>
        </div>
      )}
    </>
  );
};
