/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Actividad, PlanillaItem } from '../types';
import { getIdbItem, setIdbItems } from './idbStorage';

const STORAGE_KEY = 'control_tracker_plan_backup';

export interface LocalPlanBackup {
  actividades: Actividad[];
  planillaHojas: PlanillaItem[];
  planillaPartidas: PlanillaItem[];
  planillaCDOvsS: any;
  planillaTotales: any;
  planillaEnmiendas: any[];
  planillaTipRes: any[];
  planillaInfo: any;
  fileData: any;
  periodoSeleccionado: any;
  fechaCorteState: string;
  mapaColumnasMes: any;
  dataPlanificado?: any;
  dataPlanificadoPG004?: any;
  hojaPG004?: any;
}

const CLAVE_VERSION = `${STORAGE_KEY}_version`;

/**
 * Copia del plan en este navegador (IndexedDB) por si la nube no responde al entrar. `version` identifica el plan de
 * la nube: si la copia guardada ya es de esa versión no se vuelve a escribir (son ~30 MB). Sin versión (un Excel recién
 * cargado) se escribe siempre.
 */
export async function guardarCopiaPlan(data: LocalPlanBackup, version = ''): Promise<void> {
  try {
    if (version && (await getIdbItem<string>(CLAVE_VERSION)) === version) return;
    await setIdbItems({ [STORAGE_KEY]: data, [CLAVE_VERSION]: version });
  } catch (e) {
    console.warn('No se pudo guardar la copia local del plan:', e);
  }
}

export const leerCopiaPlan = () => getIdbItem<LocalPlanBackup>(STORAGE_KEY);
