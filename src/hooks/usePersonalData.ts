/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useMemo } from 'react';
import { PersonalRegistro } from '../types/personal';
import { cargarPersonalNube, normalizarPersonal, usePersonalVivo } from '../utils/personalVivo';

export function usePersonalData() {
  const [registros, setRegistros] = useState<PersonalRegistro[]>([]);
  const [currentFileName, setCurrentFileName] = useState<string>('');
  const [isCloudLoaded, setIsCloudLoaded] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    let isMounted = true;
    cargarPersonalNube().then(nube => {
      if (!isMounted) return;
      setRegistros(nube?.registros || []);
      setCurrentFileName(nube?.fileName || '');
      setIsCloudLoaded(!!nube);
      setIsLoading(false);
    });
    return () => { isMounted = false; };
  }, []);

  // Si la pestaña Personal ya tiene datos (nube o Excel nuevo), se usan esos: así el Resumen
  // muestra siempre lo mismo que Personal, también tras cargar un archivo.
  const vivo = usePersonalVivo();
  const fuente = vivo ? vivo.registros : registros;

  const normalizedRegistros = useMemo(() => normalizarPersonal(fuente), [fuente]);

  const availableMeses: [string, string][] = useMemo(() => {
    const map = new Map<string, string>();
    normalizedRegistros.forEach(r => {
      if (r.mesKey && r.mesLabel) map.set(r.mesKey, r.mesLabel);
    });
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [normalizedRegistros]);

  const availableSemanas: [string, string][] = useMemo(() => {
    const map = new Map<string, string>();
    normalizedRegistros.forEach(r => {
      if (r.semanaKey && r.semanaLabel) map.set(r.semanaKey, r.semanaLabel);
    });
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [normalizedRegistros]);

  return {
    registros,
    setRegistros,
    normalizedRegistros,
    availableMeses,
    availableSemanas,
    currentFileName: vivo ? vivo.fileName : currentFileName,
    setCurrentFileName,
    isCloudLoaded: vivo ? vivo.enNube : isCloudLoaded,
    setIsCloudLoaded,
    isLoading
  };
}
