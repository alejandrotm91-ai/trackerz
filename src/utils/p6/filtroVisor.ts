/**
 * Campos y valores de la ventana «Filters» de T₃ para el visor de la pestaña Cronograma (decisión del 11-dic-2026):
 * los mismos id de campo que la tabla de T₃ (`valorFiltro` en CronogramaP6), así los filtros guardados del usuario
 * (`/api/prefs/p6_filtros`) valen en los dos sitios. Solo los campos que se leen del XER sin cálculos de la tabla
 * (sin variaciones de línea base, Schedule / Planned %, comparación ni Earned Value).
 */
import { celda } from './xer';
import { aMinutos } from './calendario';
import type { ModeloP6 } from './modelo';
import { detallesRelaciones } from './detallesRelaciones';
import { catalogoColumnas, valoresUdf, NOMBRE_ESTADO, NOMBRE_RESTR, NOMBRE_TIPO } from '../../components/p6/columnasP6';
import type { CampoFiltro } from '../../components/p6/filtrosP6';
import type { TipoCampo, ValorFiltro } from './filtrosP6';
import { pctCosto } from './porcentajes';

const SOPORTADOS = new Set(['id', 'nombre', 'tipo', 'estado', 'calendario', 'wbs', 'wbsNombre', 'restr', 'restrFecha', 'lp', 'critica',
  'predDet', 'succDet', 'ini', 'fin', 'es', 'ef', 'ls', 'lf', 'as', 'af', 'ps', 'pf', 'expf', 'bls', 'blf', 'durO', 'durR', 'durA', 'durC',
  'tf', 'ff', 'fpath', 'fpord', 'avance', 'pctCost', 'qBud', 'qAct', 'qRem', 'qAtC', 'cBud', 'cAct', 'cRem', 'cAtC', 'uP', 'uA', 'uR']);
const FECHAS = new Set(['restrFecha', 'ini', 'fin', 'es', 'ef', 'ls', 'lf', 'as', 'af', 'ps', 'pf', 'bls', 'blf', 'expf']);

export interface FiltroVisor {
  campos: CampoFiltro[];
  tipo: (campo: string) => TipoCampo;
  /** Valor del campo para la actividad de la fila `i` de TASK. */
  valor: (campo: string, i: number) => ValorFiltro;
  /** Valores existentes de un campo de texto (más repetidos primero), para el editor. */
  opciones: (campo: string) => [string, number][];
}

export function crearFiltroVisor(m: ModeloP6, wbs: Map<string, { cod: string; nombre: string }>, lb: Record<string, [number | null, number | null]>): FiltroVisor {
  const t = m.task;
  const tipoUdf = new Map<string, string>();
  const tu = m.xer.tablas.get('UDFTYPE');
  for (const f of tu?.filas || []) tipoUdf.set(celda(tu!, f, 'udf_type_id'), celda(tu!, f, 'logical_data_type'));
  const campos: CampoFiltro[] = catalogoColumnas(m).filter(c => SOPORTADOS.has(c.id) || c.id.startsWith('udf:')).map(c => {
    let tipo: TipoCampo = FECHAS.has(c.id) ? 'fecha' : c.der ? 'numero' : 'texto';
    if (c.id.startsWith('udf:')) { const lt = tipoUdf.get(c.id.slice(4)) || ''; tipo = lt.includes('DATE') ? 'fecha' : lt === 'FT_TEXT' || lt === 'FT_STATICTYPE' ? 'texto' : 'numero'; }
    return { id: c.id, titulo: c.titulo, grupo: c.grupo, tipo };
  });
  const tipos = new Map(campos.map(c => [c.id, c.tipo]));
  const tipo = (id: string): TipoCampo => tipos.get(id) ?? 'texto';

  // Cálculos a demanda (solo si algún filtro usa el campo)
  let det: ReturnType<typeof detallesRelaciones> | null = null;
  let rsrc: Map<string, { b: number; a: number; r: number; cb: number; ca: number; cr: number }> | null = null;
  const udfs = new Map<string, Map<string, string>>();
  const unidades = () => {
    if (rsrc) return rsrc;
    rsrc = new Map();
    const de = (id: string) => rsrc!.get(id) ?? { b: 0, a: 0, r: 0, cb: 0, ca: 0, cr: 0 };
    const tr = m.xer.tablas.get('TASKRSRC');
    for (const f of tr?.filas || []) {
      const n = (c: string) => Number(celda(tr!, f, c)) || 0;
      const id = celda(tr!, f, 'task_id'), x = de(id);
      x.b += n('target_qty'); x.a += n('act_reg_qty') + n('act_ot_qty'); x.r += n('remain_qty');
      x.cb += n('target_cost'); x.ca += n('act_reg_cost') + n('act_ot_cost'); x.cr += n('remain_cost');
      rsrc.set(id, x);
    }
    const pc = m.xer.tablas.get('PROJCOST');
    for (const f of pc?.filas || []) {
      const n = (c: string) => Number(celda(pc!, f, c)) || 0;
      const id = celda(pc!, f, 'task_id'), x = de(id);
      x.cb += n('target_cost'); x.ca += n('act_cost'); x.cr += n('remain_cost');
      rsrc.set(id, x);
    }
    return rsrc;
  };

  const valor = (campo: string, i: number): ValorFiltro => {
    const f = t.filas[i];
    if (!f) return null;
    const g = (k: string) => celda(t, f, k);
    const fecha = (k: string) => aMinutos(g(k));
    const estado = g('status_code');
    const cal = m.calendarios.get(g('clndr_id'));
    const hd = cal?.horasDia || 8;
    const nd = (h: number | null) => (h == null ? null : Math.round(h / hd) || 0);
    const horas = (k: string) => (g(k) === '' || estado === 'TK_Complete' ? null : Number(g(k)));
    const u = () => unidades().get(g('task_id'));
    switch (campo) {
      case 'id': return g('task_code');
      case 'nombre': return g('task_name');
      case 'tipo': return NOMBRE_TIPO[g('task_type')] ?? g('task_type');
      case 'estado': return NOMBRE_ESTADO[estado] ?? estado;
      case 'calendario': return cal?.nombre ?? '';
      case 'wbs': return wbs.get(g('wbs_id'))?.cod ?? '';
      case 'wbsNombre': return wbs.get(g('wbs_id'))?.nombre ?? '';
      case 'restr': return g('cstr_type') ? NOMBRE_RESTR[g('cstr_type')] ?? g('cstr_type') : '';
      case 'restrFecha': return fecha('cstr_date');
      case 'lp': return g('driving_path_flag') === 'Y' ? 'Yes' : '';
      case 'critica': { const x = horas('total_float_hr_cnt'); return x != null && x <= 0 ? 'Yes' : ''; }
      case 'predDet': case 'succDet': det ??= detallesRelaciones(m); return (campo === 'predDet' ? det.pred[i] : det.succ[i]) ?? '';
      case 'ini': { const as = fecha('act_start_date'); return estado !== 'TK_NotStart' && as != null ? as : fecha('early_start_date'); }
      case 'fin': { const af = fecha('act_end_date'); return estado === 'TK_Complete' && af != null ? af : fecha('early_end_date'); }
      case 'es': return fecha('early_start_date');
      case 'ef': return fecha('early_end_date');
      case 'ls': return fecha('late_start_date');
      case 'lf': return fecha('late_end_date');
      case 'as': return fecha('act_start_date');
      case 'af': return fecha('act_end_date');
      case 'ps': return fecha('target_start_date');
      case 'pf': return fecha('target_end_date');
      case 'expf': return fecha('expect_end_date');
      case 'bls': return lb[g('task_code')]?.[0] ?? null;
      case 'blf': return lb[g('task_code')]?.[1] ?? null;
      case 'durO': return nd(Number(g('target_drtn_hr_cnt')) || 0);
      case 'durR': return nd(Number(g('remain_drtn_hr_cnt')) || 0);
      case 'durA': case 'durC': {
        const ini = fecha('act_start_date');
        const real = ini != null && cal ? cal.entre(ini, estado === 'TK_Complete' ? fecha('act_end_date') ?? ini : Math.max(ini, m.fechaDatos)) / 60 : 0;
        if (campo === 'durA') return ini == null ? null : nd(real);
        return nd(real + (estado === 'TK_Complete' ? 0 : Number(g('remain_drtn_hr_cnt')) || 0));
      }
      case 'tf': return nd(horas('total_float_hr_cnt'));
      case 'ff': return nd(horas('free_float_hr_cnt'));
      case 'fpath': return Number(g('float_path')) || null;
      case 'fpord': return Number(g('float_path_order')) || null;
      case 'avance': return Number(g('phys_complete_pct')) || 0;
      case 'pctCost': { const x = u(); return x ? pctCosto(x.ca, x.cb) : null; }
      case 'qBud': return u()?.b ?? null;
      case 'qAct': return u()?.a ?? null;
      case 'qRem': return u()?.r ?? null;
      case 'qAtC': { const x = u(); return x ? x.a + x.r : null; }
      case 'cBud': return u()?.cb ?? null;
      case 'cAct': return u()?.ca ?? null;
      case 'cRem': return u()?.cr ?? null;
      case 'cAtC': { const x = u(); return x ? x.ca + x.cr : null; }
      case 'uP': return g('target_work_qty') === '' ? null : Number(g('target_work_qty')) || 0;
      case 'uA': return g('act_work_qty') === '' ? null : Number(g('act_work_qty')) || 0;
      case 'uR': return g('remain_work_qty') === '' ? null : Number(g('remain_work_qty')) || 0;
    }
    if (campo.startsWith('udf:')) {
      const id = campo.slice(4);
      let mapa = udfs.get(id);
      if (!mapa) { mapa = valoresUdf(m, [campo]).get(id) ?? new Map(); udfs.set(id, mapa); }
      const v = mapa.get(g('task_id')) ?? '';
      const tp = tipo(campo);
      if (tp === 'fecha') return v ? aMinutos(v) : null;
      if (tp === 'numero') return v === '' ? null : Number(v) || 0;
      return v;
    }
    return null;
  };

  const opciones = (campo: string): [string, number][] => {
    if (tipo(campo) !== 'texto') return [];
    const n = new Map<string, number>();
    for (let i = 0; i < t.filas.length; i++) { const x = valor(campo, i); if (x != null && x !== '') n.set(String(x), (n.get(String(x)) ?? 0) + 1); }
    return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es', { numeric: true })).slice(0, 300);
  };
  return { campos, tipo, valor, opciones };
}
