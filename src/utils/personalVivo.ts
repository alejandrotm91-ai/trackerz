/**
 * Registros de personal compartidos entre pestañas.
 *
 * La pestaña Personal publica aquí lo que tiene cargado (de la nube o de un Excel nuevo)
 * cada vez que cambia, y el Resumen lo usa para su curva de tendencia. La matriz de la nube
 * se lee una vez por sesión (`cargarPersonalNube`) y la comparten Resumen, Personal y T₃.
 */
import { useSyncExternalStore } from 'react';
import type { PersonalRegistro } from '../types/personal';
import { loadLatestPersonalPlanFromCloud } from './cloudSync';
import { clasificarTipoPersonal, cleanEmpresaName, standardizeActividad, standardizeFrente } from './personalParser';

export interface PersonalVivo {
  registros: PersonalRegistro[];
  fileName: string;
  enNube: boolean;
}

let estado: PersonalVivo | null = null;
const oyentes = new Set<() => void>();

export function publicarPersonalVivo(nuevo: PersonalVivo) {
  estado = nuevo;
  oyentes.forEach(f => f());
}

function suscribir(f: () => void) {
  oyentes.add(f);
  return () => { oyentes.delete(f); };
}

export function usePersonalVivo(): PersonalVivo | null {
  return useSyncExternalStore(suscribir, () => estado, () => estado);
}

let pedido: Promise<PersonalVivo | null> | null = null;

/** Matriz de personal de la nube, una sola lectura para toda la app; null si no hay o no se pudo leer (se reintenta al volver a pedirla). */
export function cargarPersonalNube(): Promise<PersonalVivo | null> {
  return (pedido ??= loadLatestPersonalPlanFromCloud()
    .then(d => d && {
      registros: d.registros,
      fileName: d.planMeta?.fileName || 'Matriz_Personal_Nube.xlsx',
      enNube: true,
    })
    .catch(e => {
      console.warn('No se pudo leer la matriz de personal de la nube:', e);
      return null;
    })
    .then(r => { if (!r) pedido = null; return r; }));
}

/** Al cerrar sesión: la siguiente entrada vuelve a preguntar a la nube. */
export function olvidarPersonal() {
  pedido = null;
  estado = null;
  oyentes.forEach(f => f());
}

let normalizado: { de: PersonalRegistro[]; a: PersonalRegistro[] } | null = null;

/** Empresa, frente, actividad y tipo estandarizados. Resumen y Personal piden los mismos registros: se calcula una vez. */
export function normalizarPersonal(registros: PersonalRegistro[]): PersonalRegistro[] {
  if (normalizado?.de === registros) return normalizado.a;
  const a = registros.map(r => {
    const empresa = cleanEmpresaName(r.empresa);
    const frente = standardizeFrente(r.frente);
    const actividad = standardizeActividad(r.actividad);
    const tipo = clasificarTipoPersonal(frente, empresa, actividad);
    return r.empresa !== empresa || r.frente !== frente || r.actividad !== actividad || r.tipo !== tipo
      ? { ...r, empresa, frente, actividad, tipo }
      : r;
  });
  normalizado = { de: registros, a };
  return a;
}
