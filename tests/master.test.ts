import test from 'node:test';
import assert from 'node:assert/strict';
import { actualizarArbol, buildMasterHierarchyTree, calcularVenta, completarVentasSemanales, ventaSemanal, type ArbolMaster } from '../src/utils/masterCdoHierarchy';
import { rebuildAggregatedDates } from '../src/hooks/useMasterPlan';
import type { MasterCdoItem, MasterCdoWeek } from '../src/types/masterCdo';
import type { Actividad } from '../src/types';

const SEMANAS: MasterCdoWeek[] = ['2026-01-04', '2026-01-11'].map(f => ({ id: f, fecha: f, label: f }));
const item = (id: string, wbs: string, cant: number, precio: number, sem: Record<string, number>, step = 1): MasterCdoItem => ({
  id, wbs, idOrig: id, activityId: id, descripcion: `Partida ${id}`, unidad: 'u', cantidadPresupuesto: cant, precio, step,
  venta: calcularVenta(cant, precio, step), subcontratista: 'Demo', esItemHoja: true, cantidadesSemanales: sem,
  ventasSemanales: Object.fromEntries(Object.entries(sem).map(([w, q]) => [w, ventaSemanal(q, precio, step)])),
} as MasterCdoItem);
const ITEMS = () => [
  item('a', 'p.90.1.2', 10, 100, { '2026-01-04': 2, '2026-01-11': 3 }),
  item('b', 'p.90.1.2', 4, 50.5, { '2026-01-11': 1 }),
  item('c', 'p.90.2', 8, 25, {}, 0.5),
  item('d', 'p.91.1', 1, 1000, { '2026-01-04': 0.25 }),
];
const raices = (a: ArbolMaster) => a.rootKeys.map(k => a.nodeMap.get(k)!);
const suma = (a: ArbolMaster, k: 'venta' | 'avanceEcon') => raices(a).reduce((s, n) => s + n[k], 0);

test('M₃: venta de una partida y de una semana, con las fórmulas del cdo', () => {
  assert.equal(calcularVenta(3, 0.335, 1), 1.01);
  assert.equal(calcularVenta(10, 5, ''), 50); // Step vacío = 1
  assert.equal(calcularVenta(10, 5, 0), 0); // Step 0 es un valor real
  assert.equal(ventaSemanal(2, 10.005, 0.5), 10.01);
  assert.equal(ventaSemanal('x', 10, 1), 0);
});

test('M₃: completar ventas semanales no pisa las guardadas', () => {
  const it = { precio: 10, step: 1, cantidadesSemanales: { s1: 2, s2: 3 }, ventasSemanales: { s1: 99 } };
  assert.deepEqual(completarVentasSemanales([it])[0].ventasSemanales, { s1: 99, s2: 30 });
});

test('M₃: los niveles suman sus partidas', () => {
  const arbol = buildMasterHierarchyTree(ITEMS(), SEMANAS);
  assert.equal(suma(arbol, 'venta'), 1000 + 202 + 100 + 1000);
  assert.equal(suma(arbol, 'avanceEcon'), 500 + 50.5 + 250);
  assert.equal(raices(arbol).reduce((s, n) => s + n.totalLeavesCount, 0), 4);
  for (const n of arbol.nodeMap.values()) {
    if (n.esHoja) continue;
    const hijos = n.directChildrenKeys.map(k => arbol.nodeMap.get(k)!);
    assert.ok(Math.abs(n.venta - hijos.reduce((s, h) => s + h.venta, 0)) < 0.005, n.wbs);
  }
});

test('M₃: rehacer solo lo editado da lo mismo que armar todo el árbol', () => {
  const antes = ITEMS();
  const ahora = antes.map(i => i.id === 'b' ? { ...i, cantidadesSemanales: { ...i.cantidadesSemanales, '2026-01-04': 2 }, ventasSemanales: { ...i.ventasSemanales, '2026-01-04': 101 } } : i);
  const parcial = actualizarArbol(buildMasterHierarchyTree(antes, SEMANAS), antes, ahora, SEMANAS)!;
  const entero = buildMasterHierarchyTree(ahora, SEMANAS);
  assert.ok(parcial);
  assert.deepEqual([...parcial.nodeMap.keys()].sort(), [...entero.nodeMap.keys()].sort());
  for (const [k, n] of entero.nodeMap) assert.deepEqual(parcial.nodeMap.get(k), n, k);
  assert.equal(actualizarArbol(parcial, ahora, ahora.map((i, k) => k ? i : { ...i, descripcion: 'otra' }), SEMANAS), null);
});

test('Cronograma: cada nivel toma el inicio más temprano y el fin más tardío de lo que cuelga', () => {
  const act = (wbs: string, nivel: number, hoja: boolean, s?: string, f?: string) => ({
    id: `${wbs}|${s}`, wbs, activityId: hoja ? `${wbs}|${s}` : null, nivel, esItemHoja: hoja, partidas: '',
    start: s ? new Date(s) : null, finish: f ? new Date(f) : null, blStart: s ? new Date(s) : null, blFinish: f ? new Date(f) : null,
  }) as unknown as Actividad;
  const r = rebuildAggregatedDates([
    act('p.90', 1, false),
    act('p.90.1', 2, false), act('p.90.1', 3, true, '2026-02-10', '2026-03-01'), act('p.90.1', 3, true, '2026-02-01', '2026-02-20'),
    act('p.90.2', 2, false), act('p.90.2', 3, true, '2026-01-15', '2026-01-20'),
  ]);
  const dia = (d: Date | null) => d?.toISOString().slice(0, 10);
  const de = (w: string) => { const a = r.find(x => x.wbs === w && !x.esItemHoja)!; return [dia(a.start), dia(a.finish), dia(a.blStart), dia(a.blFinish)]; };
  assert.deepEqual(de('p.90.1'), ['2026-02-01', '2026-03-01', '2026-02-01', '2026-03-01']);
  assert.deepEqual(de('p.90.2'), ['2026-01-15', '2026-01-20', '2026-01-15', '2026-01-20']);
  assert.deepEqual(de('p.90'), ['2026-01-15', '2026-03-01', '2026-01-15', '2026-03-01']);
});
