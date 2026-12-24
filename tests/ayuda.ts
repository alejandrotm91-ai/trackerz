// Utilidades de las pruebas. Todos los datos son inventados: aquí no va nada del proyecto real.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import type { Xer } from '../src/utils/p6/xer';
import { leerXer } from '../src/utils/p6/xer';

/** Base D1 simulada en memoria con las migraciones reales del repositorio. */
export function d1() {
  const db = new DatabaseSync(':memory:');
  const dir = new URL('../migrations/', import.meta.url);
  for (const f of readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) db.exec(readFileSync(new URL(f, dir), 'utf8'));
  const prepare = (sql: string) => {
    // node:sqlite no enlaza «?1» por posición: se pasa a parámetro con nombre
    const numerada = /\?\d/.test(sql);
    const st = db.prepare(numerada ? sql.replace(/\?(\d+)/g, ':p$1') : sql);
    const con = (args: any[]) => {
      const p: any[] = numerada ? [Object.fromEntries(args.map((v, i) => [`p${i + 1}`, v]).filter(([k]) => new RegExp(`\\?${String(k).slice(1)}(?!\\d)`).test(sql)))] : args;
      return {
        bind: (...a: any[]) => con(a),
        first: async () => (st.get(...p) as any) ?? null,
        all: async () => ({ results: st.all(...p) as any[], success: true, meta: {} }),
        run: async () => ({ success: true, results: [], meta: { changes: Number(st.run(...p).changes) } }),
      };
    };
    return con([]);
  };
  return { prepare, sql: db };
}

const SEMANA = [2, 3, 4, 5, 6].map(d => `(0||${d}()((0||0(s|08:00|f|16:00)())))`).join('');
/** Calendario de lunes a viernes de 08:00 a 16:00; `feriados` = seriales de Excel. */
export const calendario = (feriados: number[] = []) =>
  `(0||CalendarData()((0||DaysOfWeek()((0||1()())${SEMANA}(0||7()())))(0||Exceptions()(${feriados.map((s, i) => `(0||${i}(d|${s})())`).join('')}))))`;

export interface Act { id: string; dias: number; estado?: 'TK_NotStart' | 'TK_Active' | 'TK_Complete'; rest?: number; ini?: string; fin?: string; tipo?: string; pct?: number }
export interface RelT { de: string; a: string; tipo?: 'FS' | 'SS' | 'FF' | 'SF'; lag?: number }

/** XER mínimo con las tablas que usa el motor. Duraciones y desfases en días de 8 h. */
export function textoXer({ corte, fin = '', acts, rels, feriados }: { corte: string; fin?: string; acts: Act[]; rels: RelT[]; feriados?: number[] }): string {
  const tabla = (n: string, filas: Record<string, string | number>[]) =>
    [`%T\t${n}`, `%F\t${Object.keys(filas[0]).join('\t')}`, ...filas.map(f => `%R\t${Object.values(f).join('\t')}`)];
  const num = new Map(acts.map((a, i) => [a.id, String(100 + i)]));
  return [
    'ERMHDR\t22.12\t2026-01-01\tProject\tprueba',
    ...tabla('PROJECT', [{ proj_id: 1, proj_short_name: 'demo', clndr_id: 1, last_recalc_date: corte, plan_start_date: '2026-01-05 08:00', plan_end_date: fin, scd_end_date: '' }]),
    ...tabla('CALENDAR', [{ clndr_id: 1, default_flag: 'Y', clndr_name: '5x8', day_hr_cnt: 8, clndr_data: calendario(feriados) }]),
    ...tabla('SCHEDOPTIONS', [{ schedoptions_id: 1, proj_id: 1, sched_lag_early_start_flag: 'Y', sched_retained_logic: 'Y', enable_multiple_longest_path_calc: 'N' }]),
    ...tabla('PROJWBS', [{ wbs_id: 10, proj_id: 1, seq_num: 1, proj_node_flag: 'Y', wbs_short_name: 'demo', wbs_name: 'Demostración', parent_wbs_id: '' }]),
    ...tabla('TASK', acts.map(a => {
      const e = a.estado || 'TK_NotStart';
      return {
        task_id: num.get(a.id)!, proj_id: 1, wbs_id: 10, clndr_id: 1, phys_complete_pct: a.pct ?? (e === 'TK_Complete' ? 100 : 0), complete_pct_type: 'CP_Phys',
        task_type: a.tipo || 'TT_Task', status_code: e, task_code: a.id, task_name: `Actividad ${a.id} ñ`, total_float_hr_cnt: '', free_float_hr_cnt: '',
        remain_drtn_hr_cnt: e === 'TK_Complete' ? 0 : (a.rest ?? a.dias) * 8, target_drtn_hr_cnt: a.dias * 8, cstr_date: '', cstr_type: '',
        act_start_date: a.ini || '', act_end_date: a.fin || '', late_start_date: '', late_end_date: '', early_start_date: '', early_end_date: '',
        restart_date: '', reend_date: '', target_start_date: '', target_end_date: '', suspend_date: '', resume_date: '', driving_path_flag: 'N', float_path: '', float_path_order: '',
      };
    })),
    ...tabla('TASKPRED', rels.map((r, i) => ({ task_pred_id: 500 + i, task_id: num.get(r.a)!, pred_task_id: num.get(r.de)!, proj_id: 1, pred_proj_id: 1, pred_type: `PR_${r.tipo || 'FS'}`, lag_hr_cnt: (r.lag || 0) * 8 }))),
    '%E',
  ].join('\r\n') + '\r\n';
}
export const xerDe = (p: Parameters<typeof textoXer>[0]): Xer => leerXer(textoXer(p));
