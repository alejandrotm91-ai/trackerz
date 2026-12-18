/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { toPng, getFontEmbedCSS } from 'html-to-image';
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
      // 1) modo A3 de la tarjeta (sin cabecera, márgenes compactos, título como nota al pie; mismo alto del gráfico);
      // 2) el gráfico toma justo el alto que deja la hoja (baja o sube), así no queda espacio en blanco abajo
      const altoSvg = svgPersonal.getBoundingClientRect().height;
      window.dispatchEvent(new CustomEvent('a3-personal-alto', { detail: altoSvg }));
      compactado = true;
      await esperar();
      const sobra2 = element.scrollHeight - cabe;
      const objetivo = Math.max(140, Math.floor(altoSvg - sobra2 - 2));
      if (objetivo !== Math.round(altoSvg)) {
        window.dispatchEvent(new CustomEvent('a3-personal-alto', { detail: objetivo }));
        await esperar();
      }
    }
  }

  // Convert DOM to high-res image using browser native SVG foreignObject (fully supports oklch, gradients, svgs)
  let imgData: string;
  const PIXEL_RATIO = 2.2;
  // Las fuentes de la app (servidas por ella misma) se incrustan en la captura, una sola vez para las dos capturas
  await document.fonts.ready;
  const fontEmbedCSS = await getFontEmbedCSS(element, { preferredFontFormat: 'woff2' }).catch(() => undefined);
  const capturar = () => toPng(element, {
    pixelRatio: PIXEL_RATIO,
    backgroundColor: '#f8fafc',
    filter: filter as any,
    cacheBust: true,
    fontEmbedCSS,
    preferredFontFormat: 'woff2',
  });
  try {
    imgData = await capturar();
    // La captura dibuja el Resumen algo más corto que la pantalla (fuentes) y deja abajo una franja de fondo:
    // el gráfico de personal crece eso, se vuelve a capturar y la franja se recorta, así llena la hoja A3
    // sin espacio en blanco abajo (decisión del 14-dic-2026)
    if (compactado && svgPersonal) {
      const hueco = Math.floor(await huecoInferior(imgData) / PIXEL_RATIO) - 2;
      if (hueco > 4) {
        const alto = svgPersonal.getBoundingClientRect().height;
        window.dispatchEvent(new CustomEvent('a3-personal-alto', { detail: Math.round(alto + hueco) }));
        await esperar();
        imgData = await capturar();
      }
      const sobrante = (await huecoInferior(imgData)) - Math.round(2 * PIXEL_RATIO);
      if (sobrante > 0) imgData = await recortarAbajo(imgData, sobrante);
    }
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

async function lienzo(dataUrl: string, recorte = 0) {
  const img = new Image();
  await new Promise<void>((ok, mal) => { img.onload = () => ok(); img.onerror = mal; img.src = dataUrl; });
  const w = img.naturalWidth, h = img.naturalHeight - recorte;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  ctx?.drawImage(img, 0, 0);
  return { cv, ctx, w, h };
}

/** La imagen sin sus últimos `px` píxeles de abajo */
async function recortarAbajo(dataUrl: string, px: number): Promise<string> {
  const { cv } = await lienzo(dataUrl, px);
  return cv.toDataURL('image/png');
}

/** Alto en px (de la imagen) de la franja inferior que es solo color de fondo */
async function huecoInferior(dataUrl: string): Promise<number> {
  const { ctx, w, h } = await lienzo(dataUrl);
  if (!ctx) return 0;
  const d = ctx.getImageData(0, 0, w, h).data;
  const fondo = (x: number, y: number) => { const i = (y * w + x) * 4; return d[i] === 248 && d[i + 1] === 250 && d[i + 2] === 252; };
  let y = h - 1;
  while (y > 0) {
    let vacia = true;
    for (let x = 0; x < w; x += 5) if (!fondo(x, y)) { vacia = false; break; }
    if (!vacia) break;
    y--;
  }
  return h - 1 - y;
}
