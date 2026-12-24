import test from 'node:test';
import assert from 'node:assert/strict';
import { textoXer, xerDe, type Act, type RelT } from './ayuda';
import { codificarXer, decodificarXer, escribirXer, leerXer, celda } from '../src/utils/p6/xer';
import { crearModelo, programarModelo } from '../src/utils/p6/modelo';
import { agregarRelacion, normalizarHitos, programarYEscribir } from '../src/utils/p6/edicion';
import { calcularPrograma, crearHalfStep, finSeguimiento } from '../src/utils/p6/mip34';

// A(5) → B(3) → D(1), A → C(2) → D. Calendario L–V de 8 h; el 5-ene-2026 es lunes.
const ACTS: Act[] = [{ id: 'A', dias: 5 }, { id: 'B', dias: 3 }, { id: 'C', dias: 2 }, { id: 'D', dias: 1 }];
const RELS: RelT[] = [{ de: 'A', a: 'B' }, { de: 'A', a: 'C' }, { de: 'B', a: 'D' }, { de: 'C', a: 'D' }];
const LUNES = '2026-01-05 08:00';

function programa(p: Partial<Parameters<typeof textoXer>[0]>) {
  const m = crearModelo(xerDe({ corte: LUNES, acts: ACTS, rels: RELS, ...p }));
  const r = programarYEscribir(m);
  const de = (id: string) => {
    const f = m.task.filas.find(x => celda(m.task, x, 'task_code') === id)!;
    const c = (k: string) => celda(m.task, f, k);
    return { ini: c('early_start_date'), fin: c('early_end_date'), tf: c('total_float_hr_cnt') === '' ? null : Number(c('total_float_hr_cnt')) / 8, lp: c('driving_path_flag'), estado: c('status_code') };
  };
  return { m, r, de };
}

test('XER: leer y volver a escribir deja el archivo idéntico', () => {
  const t = textoXer({ corte: LUNES, acts: ACTS, rels: RELS, feriados: [46034] });
  assert.equal(escribirXer(leerXer(t)), t);
  assert.equal(decodificarXer(codificarXer(t)), t); // Windows-1252, con ñ
});

test('CPM: fechas, holguras y ruta más larga', () => {
  const { de, r } = programa({});
  assert.deepEqual(de('A'), { ini: '2026-01-05 08:00', fin: '2026-01-09 16:00', tf: 0, lp: 'Y', estado: 'TK_NotStart' });
  assert.deepEqual(de('B'), { ini: '2026-01-12 08:00', fin: '2026-01-14 16:00', tf: 0, lp: 'Y', estado: 'TK_NotStart' });
  assert.deepEqual(de('C'), { ini: '2026-01-12 08:00', fin: '2026-01-13 16:00', tf: 1, lp: 'N', estado: 'TK_NotStart' });
  assert.deepEqual(de('D'), { ini: '2026-01-15 08:00', fin: '2026-01-15 16:00', tf: 0, lp: 'Y', estado: 'TK_NotStart' });
  assert.equal(r.criticas, 3);
  assert.equal(r.bucles.length, 0);
});

test('CPM: un feriado desplaza lo que sigue', () => {
  const { de } = programa({ feriados: [46034] }); // 12-ene-2026
  assert.equal(de('B').ini, '2026-01-13 08:00');
  assert.equal(de('D').fin, '2026-01-16 16:00');
});

test('CPM: Must Finish By anterior al fin deja holgura negativa', () => {
  const { de } = programa({ fin: '2026-01-14 16:00' });
  assert.equal(de('D').tf, -1);
  assert.equal(de('A').tf, -1);
  assert.equal(de('C').tf, 0);
  assert.equal(de('D').lp, 'Y');
});

test('CPM: relaciones SS y FF con desfase', () => {
  const { de } = programa({ rels: [{ de: 'A', a: 'B', tipo: 'SS', lag: 2 }, { de: 'A', a: 'C', tipo: 'FF', lag: 1 }] });
  assert.equal(de('B').ini, '2026-01-07 08:00');
  assert.equal(de('C').fin, '2026-01-12 16:00');
});

test('CPM: lo que está en curso sigue desde la fecha de datos', () => {
  const { de } = programa({ corte: '2026-01-07 16:00', acts: [{ id: 'A', dias: 5, estado: 'TK_Active', ini: LUNES, rest: 4 }, ...ACTS.slice(1)] });
  assert.equal(de('A').fin, '2026-01-13 16:00');
  assert.equal(de('B').ini, '2026-01-14 08:00');
});

test('CPM: volver a programar no cambia nada', () => {
  const { m } = programa({});
  const antes = escribirXer(m.xer);
  programarYEscribir(m);
  assert.equal(escribirXer(m.xer), antes);
});

test('Lógica: no se puede cerrar un bucle y, si el XER lo trae, se detecta', () => {
  const m = crearModelo(xerDe({ corte: LUNES, acts: ACTS, rels: RELS }));
  assert.match(agregarRelacion(m, 'D', 0, 'PR_FS', 0, []) || '', /[Cc]ircular/);
  assert.equal(m.pred.filas.length, RELS.length);
  const b = crearModelo(xerDe({ corte: LUNES, acts: ACTS, rels: [...RELS, { de: 'D', a: 'A' }] }));
  assert.equal(programarModelo(b).res.bucles.length, 1);
});

test('Hitos: uno de inicio con fecha real queda terminado, como en P6', () => {
  const m = crearModelo(xerDe({ corte: '2026-01-07 16:00', acts: [{ id: 'H', dias: 0, tipo: 'TT_Mile', estado: 'TK_Active', ini: LUNES }, ...ACTS], rels: RELS }));
  assert.equal(normalizarHitos(m, []).length, 1);
  assert.equal(celda(m.task, m.task.filas[0], 'status_code'), 'TK_Complete');
  assert.equal(celda(m.task, m.task.filas[0], 'act_end_date'), LUNES);
});

test('MIP 3.4: avance + revisiones = diferencia entre los dos cortes', () => {
  const corte2 = '2026-01-09 16:00';
  const enCurso: Act = { id: 'A', dias: 5, estado: 'TK_Active', ini: LUNES, rest: 2 }; // debía terminar el 9: 2 días de retraso
  const n = xerDe({ corte: LUNES, acts: ACTS, rels: RELS });
  const n1 = xerDe({ corte: corte2, acts: [enCurso, { id: 'B', dias: 1 }, ...ACTS.slice(2)], rels: RELS }); // B pasa de 3 a 1 día
  const fin = (x: typeof n) => finSeguimiento(calcularPrograma(x), null)! / 1440;
  const h = crearHalfStep(n, n1).xer;
  assert.equal(fin(h) - fin(n), 4); // 15-ene (jue) → 19-ene (lun)
  assert.equal(fin(n1) - fin(h), -3); // C (2 días) pasa a mandar: 16-ene (vie)
});
