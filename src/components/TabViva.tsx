import React from 'react';
import { LimiteDeError } from '../utils/cargaDiferida';

/**
 * Pestaña que sigue montada al salir de ella (conserva filtros, scroll y lo desplegado). Mientras está oculta no se
 * vuelve a dibujar: conserva el último contenido que mostró y se pone al día al volver a abrirla.
 */
export function TabViva({ activa, nombre, id, children }: { activa: boolean; nombre: string; id?: string; children: React.ReactNode }) {
  const ultimo = React.useRef<React.ReactNode>(children);
  if (activa) ultimo.current = children;
  return (
    <div id={id} className="ht-theme" style={{ display: activa ? 'block' : 'none' }}>
      <LimiteDeError nombre={nombre}>
        <React.Suspense fallback={<div className="py-16 text-center text-xs text-[#5A6A74]">Cargando {nombre}…</div>}>
          {ultimo.current}
        </React.Suspense>
      </LimiteDeError>
    </div>
  );
}
