/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { toPng } from 'html-to-image';
import { jsPDF } from 'jspdf';

export async function exportCaratulaToPdfA3(elementId: string = 'caratula-container'): Promise<void> {
  const element = document.getElementById(elementId);
  if (!element) {
    throw new Error(`Element #${elementId} not found`);
  }

  // A3 dimensions in mm (Landscape: 420mm x 297mm, Portrait: 297mm x 420mm)
  const A3_WIDTH_MM = 420;
  const A3_HEIGHT_MM = 297;
  const MARGIN_MM = 10;

  // Filter out elements with data-html2canvas-ignore="true" or pdf ignore
  const filter = (node: HTMLElement) => {
    if (!node || !node.getAttribute) return true;
    const ignore = node.getAttribute('data-html2canvas-ignore') === 'true' || node.getAttribute('data-pdf-ignore') === 'true';
    return !ignore;
  };

  // Decisión del 14-dic-2026: solo en el A3, si el Resumen no cabe en una hoja, el gráfico de personal (el último bloque)
  // baja su alto lo justo para que entre, sin el margen inferior del contenedor; después vuelve a su tamaño
  const svgPersonal = element.querySelector<SVGSVGElement>('#caratula-personal-trend-section svg[data-grafico-personal]');
  const padAntes = element.style.paddingBottom;
  const esperar = () => new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 60))));
  let compactado = false;
  if (svgPersonal) {
    element.style.paddingBottom = '0px';
    await esperar();
    const ancho = element.scrollWidth, alto = element.scrollHeight;
    // Hoja A3 apaisada (el Resumen es más ancho que alto) menos márgenes: el alto que cabe para este ancho
    const cabe = ancho * ((A3_HEIGHT_MM - MARGIN_MM * 2) / (A3_WIDTH_MM - MARGIN_MM * 2));
    const sobra = alto - cabe;
    if (ancho >= alto && sobra > 0) {
      // 1) márgenes internos de la tarjeta compactos (mismo alto del gráfico); 2) el gráfico baja lo que aún sobre
      const altoSvg = svgPersonal.getBoundingClientRect().height;
      window.dispatchEvent(new CustomEvent('a3-personal-alto', { detail: altoSvg }));
      compactado = true;
      await esperar();
      const sobra2 = element.scrollHeight - cabe;
      if (sobra2 > 0) {
        window.dispatchEvent(new CustomEvent('a3-personal-alto', { detail: Math.max(140, Math.floor(altoSvg - sobra2 - 8)) }));
        await esperar();
      }
    }
  }

  // Convert DOM to high-res image using browser native SVG foreignObject (fully supports oklch, gradients, svgs)
  let imgData: string;
  try {
    imgData = await toPng(element, {
      pixelRatio: 2.2,
      backgroundColor: '#f8fafc',
      filter: filter as any,
      cacheBust: true,
    });
  } finally {
    if (compactado) window.dispatchEvent(new CustomEvent('a3-personal-alto', { detail: null }));
    element.style.paddingBottom = padAntes;
  }

  // Create temporary image to obtain exact dimensions
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = (e) => reject(e);
    img.src = imgData;
  });

  const imgWidthPx = img.naturalWidth || img.width;
  const imgHeightPx = img.naturalHeight || img.height;
  const aspectRatio = imgWidthPx / imgHeightPx;

  // Choose orientation based on aspect ratio
  const isLandscape = aspectRatio >= 1;
  const orientation = isLandscape ? 'landscape' : 'portrait';
  const pageWidthMm = isLandscape ? A3_WIDTH_MM : A3_HEIGHT_MM;
  const pageHeightMm = isLandscape ? A3_HEIGHT_MM : A3_WIDTH_MM;

  const printableWidthMm = pageWidthMm - (MARGIN_MM * 2);
  const printableHeightMm = pageHeightMm - (MARGIN_MM * 2);

  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a3',
    compress: true
  });

  // Calculate scaled dimensions to fit or paginate nicely
  const scaledImgHeightMm = (printableWidthMm / imgWidthPx) * imgHeightPx;

  if (scaledImgHeightMm <= printableHeightMm) {
    // Single page fit with centered vertical layout
    const yOffset = MARGIN_MM + Math.max(0, (printableHeightMm - scaledImgHeightMm) / 4);
    pdf.addImage(imgData, 'PNG', MARGIN_MM, yOffset, printableWidthMm, scaledImgHeightMm, undefined, 'FAST');
  } else {
    // If it exceeds single page, paginate cleanly
    let heightLeftMm = scaledImgHeightMm;
    let positionMm = MARGIN_MM;

    pdf.addImage(imgData, 'PNG', MARGIN_MM, positionMm, printableWidthMm, scaledImgHeightMm, undefined, 'FAST');
    heightLeftMm -= printableHeightMm;

    while (heightLeftMm > 0) {
      positionMm = heightLeftMm - scaledImgHeightMm + MARGIN_MM;
      pdf.addPage('a3', orientation);
      pdf.addImage(imgData, 'PNG', MARGIN_MM, positionMm, printableWidthMm, scaledImgHeightMm, undefined, 'FAST');
      heightLeftMm -= printableHeightMm;
    }
  }

  const dateStr = new Date().toISOString().slice(0, 10);
  pdf.save(`Resumen_Proyecto_A3_${dateStr}.pdf`);
}
