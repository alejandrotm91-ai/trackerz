/**
 * Export Excel de la tabla de T₃ tal como se ve (decisión del 3-dic-2026; botón «Excel» `#p6-exportar-excel`):
 * las mismas filas (bandas desplegadas o plegadas, actividades, rubros M₃ only, filtros y orden) y las mismas
 * columnas, en su orden y con el texto de la pantalla, sin las barras del Gantt. Aquí, convertir lo que dibuja
 * cada celda (un nodo de React) en un valor de Excel.
 */
import React from 'react';

const COLORES: Record<string, string> = { 'text-red-600': 'DC2626', 'text-red-700': 'B91C1C' };

/** Texto plano de un nodo de React y el color de texto que lleve (clase `text-[#RRGGBB]` o `text-red-600`). */
export function textoDeNodo(n: React.ReactNode): { texto: string; color: string | null; cursiva: boolean } {
  const acc = { texto: '', color: null as string | null, cursiva: false };
  const ver = (x: React.ReactNode) => {
    if (x == null || typeof x === 'boolean') return;
    if (typeof x === 'string' || typeof x === 'number') { acc.texto += String(x); return; }
    if (Array.isArray(x)) { x.forEach(ver); return; }
    if (React.isValidElement(x)) {
      const p = x.props as { className?: string; children?: React.ReactNode };
      const cls = typeof p.className === 'string' ? p.className : '';
      const hex = /(?:^|\s)text-\[#([0-9A-Fa-f]{6})\]/.exec(cls)?.[1];
      const nombre = cls.split(/\s+/).find(c => COLORES[c]);
      if (hex) acc.color = hex.toUpperCase();
      else if (nombre) acc.color = COLORES[nombre];
      if (/(?:^|\s)italic(?:\s|$)/.test(cls)) acc.cursiva = true;
      ver(p.children);
    }
  };
  ver(n);
  acc.texto = acc.texto.replace(/ /g, ' ').trim();
  return acc;
}

const MESES: Record<string, number> = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };

/**
 * Valor de Excel de una celda NUMÉRICA o de FECHA (columnas alineadas a la derecha) con el formato que tenía en
 * pantalla: fechas dd-MMM-yy (solo la fecha, sin « A» ni «*»), números con miles y los mismos decimales, «+n» con
 * signo, porcentajes. Lo que no se reconoce queda como texto.
 */
export function valorExcel(texto: string): { v: string | number | Date | null; fmt?: string } {
  const t = texto.trim();
  if (!t) return { v: null };
  // Fechas solo como fecha (decisión del 11-dic-2026: para poder compararlas en Excel): sin « A» de las reales ni «*»
  const f = /^(\d{2})-([A-Z][a-z]{2})-(\d{2})(?:\s*A)?\s*\*?$/.exec(t);
  if (f && MESES[f[2]] != null) {
    return { v: new Date(Date.UTC(2000 + Number(f[3]), MESES[f[2]], Number(f[1]))), fmt: 'dd-mmm-yy' };
  }
  const pc = /^(-?[\d,]*\.?\d+)%$/.exec(t);
  if (pc) {
    const dec = pc[1].split('.')[1]?.length ?? 0;
    return { v: Number(pc[1].replace(/,/g, '')) / 100, fmt: dec ? `0.${'0'.repeat(dec)}%` : '0%' };
  }
  const nm = /^([+-]?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?$/.exec(t);
  if (nm) {
    const dec = nm[3]?.length ?? 0;
    const base = `#,##0${dec ? `.${'0'.repeat(dec)}` : ''}`;
    const v = Number(`${nm[1] === '-' ? '-' : ''}${nm[2].replace(/,/g, '')}${dec ? `.${nm[3]}` : ''}`);
    // Con signo en pantalla («+3» / «-5»): el mismo formato con signo
    return { v, fmt: nm[1] ? `+${base};-${base};0` : base };
  }
  return { v: t };
}
