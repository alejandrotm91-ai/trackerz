/**
 * Export PDF A3 de T₃ (decisión del 4-dic-2026; botón «PDF» `#p6-exportar-pdf`): la tabla tal como se ve —las mismas
 * filas (bandas desplegadas o plegadas, actividades, rubros M₃ only, filtros y orden) y las mismas columnas con el
 * texto de la pantalla— y, a su derecha, el diagrama de Gantt dibujado en vectores (barras real / restante / crítica,
 * hitos, barras resumen de las bandas, línea base, fecha de datos y Must Finish By), paginado en A3 con la cabecera
 * de columnas y la escala de tiempo en cada página. El componente resuelve las filas a texto (`FilaPdf`); aquí solo
 * se dibuja.
 */
import { jsPDF } from 'jspdf';

export interface CeldaPdf { texto: string; color: string | null; cursiva: boolean }
export interface ColPdf { titulo: string; ancho: number; der: boolean }
export interface ResumenPdf { ini: number | null; fin: number | null; realIni: number | null; realFin: number | null; restIni: number | null; restFin: number | null; roja: boolean; lbIni: number | null; lbFin: number | null }

export type FilaPdf =
  | { tipo: 'banda'; nivel: number; fondo: string; texto: string; etiqueta: string; criticas: string; colorCriticas: string; desdeCol: number; celdas: CeldaPdf[]; sangria: number; resumen: ResumenPdf | null; abierta: boolean; etqBarra: string }
  | { tipo: 'act'; celdas: CeldaPdf[]; hito: boolean; hitoFin: boolean; completa: boolean; iniA: boolean; ini: number | null; fin: number | null; resto: number | null; critica: boolean; lb: [number, number] | null }
  | { tipo: 'master'; celdas: CeldaPdf[]; ini: number | null; fin: number | null };

export interface OpcPdf {
  titulo: string;
  subtitulo: string;
  cols: ColPdf[];
  filas: FilaPdf[];
  desde: number; // minutos (inicio de la escala)
  hasta: number; // minutos (fin de la escala)
  fechaDatos: number;
  finProyecto: number | null;
  lineaBase: boolean;
  horizontal: boolean;
  archivo: string;
}

const MESES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Caracteres que las fuentes estándar del PDF (WinAnsi) sí tienen además de Latin-1
const CP1252 = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
const CAMBIOS: Record<string, string> = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', '→': '->', '←': '<-', '≥': '>=', '≤': '<=', '−': '-', '✓': 'v', '✕': 'x', '▲': '^', '▼': 'v', '↕': '', '★': '*', 'Σ': 'Sum ', 'Δ': 'D', '\u00a0': ' ', '\u202f': ' ', '\u2009': ' ', '\u200b': '' };

/** Texto que la fuente estándar del PDF puede escribir (₃ → 3, → → ->, …). */
export function textoPdf(s: string): string {
  let out = '';
  for (const ch of s) {
    if (CAMBIOS[ch] != null) out += CAMBIOS[ch];
    else if (ch.charCodeAt(0) < 256 || CP1252.has(ch)) out += ch;
    else out += '?';
  }
  return out;
}

const rgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
};

const fDia = (t: number) => {
  const d = new Date(t * 60000);
  return `${String(d.getUTCDate()).padStart(2, '0')}-${MESES[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`;
};

/** Dibuja y descarga el PDF. Devuelve el número de páginas. */
export function generarPdfGantt(o: OpcPdf): number {
  const doc = new jsPDF({ orientation: o.horizontal ? 'landscape' : 'portrait', unit: 'mm', format: 'a3', compress: true });
  const PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight();
  const M = 8;
  const W = PW - 2 * M;
  const Y_TIT = M, H_TIT = 11, H_ENC = 10, H_PIE = 7;
  const yEnc = Y_TIT + H_TIT, yCuerpo = yEnc + H_ENC, yPie = PH - M - H_PIE;
  // Escala de la tabla (mm por px de pantalla): ~0,2 mm/px; la tabla ocupa como mucho el 58 % del ancho
  const anchoPx = o.cols.reduce((a, c) => a + c.ancho, 0) || 1;
  const k = Math.min(0.2, (0.58 * W) / anchoPx);
  const fuente = Math.max(4.2, Math.min(6.5, (6.5 * k) / 0.2));
  const hF = Math.max(3, Math.min(4.4, fuente * 0.66));
  const anchoTabla = anchoPx * k;
  const xG = M + anchoTabla, anchoG = W - anchoTabla;
  const nFilas = Math.max(1, Math.floor((yPie - 1 - yCuerpo) / hF));
  const dias = Math.max(1, (o.hasta - o.desde) / 1440);
  const xDe = (t: number) => xG + ((t - o.desde) / 1440 / dias) * anchoG;
  const PAD = 0.8;

  const corta = (txt: string, ancho: number) => {
    const t = textoPdf(txt);
    if (doc.getTextWidth(t) <= ancho) return t;
    let lo = 0, hi = t.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (doc.getTextWidth(t.slice(0, mid) + '…') <= ancho) lo = mid; else hi = mid - 1; }
    return lo > 0 ? t.slice(0, lo) + '…' : '';
  };
  const fill = (hex: string) => doc.setFillColor(...rgb(hex));
  const draw = (hex: string) => doc.setDrawColor(...rgb(hex));
  const color = (hex: string) => doc.setTextColor(...rgb(hex));
  const fuenteDe = (negrita: boolean, cursiva: boolean) => doc.setFont('helvetica', negrita ? (cursiva ? 'bolditalic' : 'bold') : cursiva ? 'italic' : 'normal');

  // Meses y años de la escala
  const meses: { t: number; fin: number; mes: number; anio: number }[] = [];
  {
    const d = new Date(o.desde * 60000);
    let y = d.getUTCFullYear(), mo = d.getUTCMonth();
    for (;;) {
      const t = Date.UTC(y, mo, 1) / 60000;
      if (t >= o.hasta) break;
      mo++; if (mo > 11) { mo = 0; y++; }
      meses.push({ t, fin: Date.UTC(y, mo, 1) / 60000, mes: (mo + 11) % 12, anio: mo === 0 ? y - 1 : y });
    }
  }
  const anchoMes = (30.4 / dias) * anchoG;

  const encabezado = () => {
    // Título
    fuenteDe(true, false); doc.setFontSize(11); color('#312E81');
    doc.text(textoPdf(o.titulo), M, Y_TIT + 4.2);
    fuenteDe(false, false); doc.setFontSize(7); color('#5A6A74');
    doc.text(corta(o.subtitulo, W - 40), M, Y_TIT + 8.4);
    // Cabecera de columnas
    fill('#F5F8F9'); doc.rect(M, yEnc, W, H_ENC, 'F');
    fuenteDe(true, false); doc.setFontSize(Math.min(6, fuente)); color('#5A6A74');
    let x = M;
    for (const c of o.cols) {
      const w = c.ancho * k;
      const lineas = doc.splitTextToSize(textoPdf(c.titulo), Math.max(1, w - 2 * PAD)).slice(0, 3) as string[];
      const lh = Math.min(6, fuente) * 0.42;
      lineas.forEach((ln, j) => {
        const yy = yEnc + H_ENC - 1.2 - (lineas.length - 1 - j) * lh;
        if (c.der) doc.text(ln, x + w - PAD, yy, { align: 'right' }); else doc.text(ln, x + PAD, yy);
      });
      x += w;
    }
    // Escala de tiempo: años arriba; meses (o trimestres) abajo
    doc.saveGraphicsState();
    doc.rect(xG, yEnc, anchoG, H_ENC, null); doc.clip(); doc.discardPath();
    draw('#D5DEE2'); doc.setLineWidth(0.15);
    doc.setFontSize(6.5); color('#14212A'); fuenteDe(true, false);
    meses.forEach((mo, j) => {
      if (mo.mes === 0 || j === 0) {
        const x0 = Math.max(xG, xDe(mo.t));
        doc.line(xDe(mo.t), yEnc, xDe(mo.t), yEnc + H_ENC);
        const finAnio = Date.UTC(mo.anio + 1, 0, 1) / 60000;
        if (xDe(Math.min(finAnio, o.hasta)) - x0 > 7) doc.text(String(mo.anio), x0 + 0.8, yEnc + 3.4);
      }
    });
    doc.line(xG, yEnc + 4.6, xG + anchoG, yEnc + 4.6);
    fuenteDe(false, false); doc.setFontSize(5.5); color('#5A6A74');
    for (const mo of meses) {
      const trimestral = anchoMes < 6;
      if (trimestral && mo.mes % 3 !== 0) continue;
      const x0 = xDe(mo.t);
      if (mo.mes !== 0) doc.line(x0, yEnc + 4.6, x0, yEnc + H_ENC);
      const etq = trimestral ? (anchoMes * 3 >= 4 ? `Q${mo.mes / 3 + 1}` : '') : MESES[mo.mes];
      if (etq) doc.text(etq, x0 + 0.6, yEnc + H_ENC - 1.4);
    }
    doc.restoreGraphicsState();
    draw('#9AA6AD'); doc.setLineWidth(0.2);
    doc.line(M, yEnc + H_ENC, M + W, yEnc + H_ENC);
  };

  const pie = () => {
    const y = yPie + 4.2;
    doc.setFontSize(6); fuenteDe(false, false);
    let x = M;
    const item = (dibujar: (x: number) => number, etq: string) => {
      const w = dibujar(x);
      color('#5A6A74'); doc.text(etq, x + w + 1, y);
      x += w + 1 + doc.getTextWidth(etq) + 4;
    };
    const barra = (hex: string, alto = 1.8) => (x0: number) => { fill(hex); doc.rect(x0, y - 1.5 - (alto - 1.8) / 2, 5, alto, 'F'); return 5; };
    item(barra('#2C67A6'), 'Actual Work');
    item(barra('#2B7F52'), 'Remaining Work');
    item(barra('#CD0000'), 'Critical Remaining Work');
    item(x0 => { fill('#14212A'); doc.rect(x0, y - 1.2, 5, 0.6, 'F'); doc.triangle(x0 - 0.6, y - 1.2, x0 + 0.6, y - 1.2, x0, y - 0.2, 'F'); doc.triangle(x0 + 4.4, y - 1.2, x0 + 5.6, y - 1.2, x0 + 5, y - 0.2, 'F'); return 5.6; }, 'Summary');
    item(x0 => { fill('#14212A'); const c = x0 + 1.1, cy = y - 0.6; doc.triangle(c - 1.1, cy, c, cy - 1.1, c + 1.1, cy, 'F'); doc.triangle(c - 1.1, cy, c, cy + 1.1, c + 1.1, cy, 'F'); return 2.2; }, 'Milestone');
    if (o.lineaBase) item(barra('#E3B505', 0.9), 'Baseline');
    item(x0 => { draw('#CD0000'); doc.setLineWidth(0.35); doc.line(x0 + 1, y - 2, x0 + 1, y + 0.4); return 2; }, `Data Date ${fDia(o.fechaDatos)}`);
    if (o.finProyecto != null) item(x0 => { draw('#7C3AED'); doc.setLineWidth(0.35); doc.setLineDashPattern([0.6, 0.4], 0); doc.line(x0 + 1, y - 2, x0 + 1, y + 0.4); doc.setLineDashPattern([], 0); return 2; }, `Must Finish By ${fDia(o.finProyecto)}`);
  };

  const paginas = Math.max(1, Math.ceil(o.filas.length / nFilas));
  for (let p = 0; p < paginas; p++) {
    if (p > 0) doc.addPage('a3', o.horizontal ? 'landscape' : 'portrait');
    encabezado();
    const filas = o.filas.slice(p * nFilas, (p + 1) * nFilas);
    const altoCuerpo = filas.length * hF;
    // Rejilla de la escala (años más marcados)
    doc.setLineWidth(0.1);
    for (const mo of meses) {
      if (mo.t <= o.desde) continue;
      if (mo.mes === 0) draw('#C9D2D7'); else if (anchoMes >= 4 || mo.mes % 3 === 0) draw('#EEF1F3'); else continue;
      doc.line(xDe(mo.t), yCuerpo, xDe(mo.t), yCuerpo + altoCuerpo);
    }
    filas.forEach((fl, j) => {
      const y = yCuerpo + j * hF;
      const yTxt = y + hF * 0.68;
      doc.setFontSize(fuente);
      let x = M;
      if (fl.tipo === 'banda') {
        fill(fl.fondo); doc.rect(M, y, anchoTabla, hF, 'F');
        const anchoEtq = o.cols.slice(0, fl.desdeCol).reduce((a, c) => a + c.ancho * k, 0);
        fuenteDe(true, false); color(fl.texto);
        let anchoCrit = 0;
        if (fl.criticas) {
          doc.setFontSize(fuente * 0.9); color(fl.colorCriticas);
          anchoCrit = doc.getTextWidth(fl.criticas) + 1;
          doc.text(fl.criticas, M + anchoEtq - PAD, yTxt, { align: 'right' });
          doc.setFontSize(fuente); color(fl.texto);
        }
        doc.text(corta(fl.etiqueta, anchoEtq - fl.sangria * k - PAD - anchoCrit), M + fl.sangria * k, yTxt);
        x = M + anchoEtq;
        fl.celdas.forEach((c, q) => {
          const col = o.cols[fl.desdeCol + q], w = col.ancho * k;
          if (c.texto) {
            color(c.color ? `#${c.color}` : fl.texto); fuenteDe(true, c.cursiva);
            const t = corta(c.texto, w - 2 * PAD);
            if (col.der) doc.text(t, x + w - PAD, yTxt, { align: 'right' }); else doc.text(t, x + PAD, yTxt);
          }
          x += w;
        });
      } else {
        if (fl.tipo === 'master') { fill('#FAFAF7'); doc.rect(M, y, anchoTabla, hF, 'F'); }
        o.cols.forEach((col, q) => {
          const c = fl.celdas[q], w = col.ancho * k;
          if (c?.texto) {
            const master = fl.tipo === 'master';
            color(c.color ? `#${c.color}` : master ? '#7A868D' : '#14212A'); fuenteDe(false, c.cursiva || master);
            const t = corta(c.texto, w - 2 * PAD);
            if (col.der) doc.text(t, x + w - PAD, yTxt, { align: 'right' }); else doc.text(t, x + PAD, yTxt);
          }
          x += w;
        });
      }
      draw('#E6EAEC'); doc.setLineWidth(0.1);
      doc.line(M, y + hF, M + W, y + hF);
    });
    // Barras (recortadas al área del Gantt)
    doc.saveGraphicsState();
    doc.rect(xG, yCuerpo, anchoG, altoCuerpo, null); doc.clip(); doc.discardPath();
    filas.forEach((fl, j) => {
      const y = yCuerpo + j * hF;
      const barra = (a: number, b: number, yy: number, alto: number, hex: string) => { fill(hex); doc.rect(xDe(a), yy, Math.max(0.4, xDe(b) - xDe(a)), alto, 'F'); };
      if (fl.tipo === 'banda') {
        const r = fl.resumen;
        if (!r || r.ini == null || r.fin == null) return;
        if (o.lineaBase && r.lbIni != null && r.lbFin != null) barra(r.lbIni, r.lbFin, y + hF * 0.72, hF * 0.14, '#E3B505');
        const x0 = xDe(r.ini), x1 = xDe(r.fin), yb = y + hF * 0.3, t = hF * 0.2;
        fill('#14212A'); doc.rect(x0, yb, Math.max(0.4, x1 - x0), hF * 0.16, 'F');
        doc.triangle(x0 - t, yb, x0 + t, yb, x0, yb + t * 1.5, 'F');
        doc.triangle(x1 - t, yb, x1 + t, yb, x1, yb + t * 1.5, 'F');
        if (!fl.abierta) {
          if (r.realIni != null && r.realFin != null) barra(r.realIni, r.realFin, y + hF * 0.25, hF * 0.45, '#1F4FE0');
          if (r.restIni != null && r.restFin != null) barra(r.restIni, r.restFin, y + hF * 0.25, hF * 0.45, r.roja ? '#E8211B' : '#2B7F52');
          const xf = Math.max(x1, r.restFin != null ? xDe(r.restFin) : x1);
          fuenteDe(false, false); doc.setFontSize(fuente * 0.9); color('#14212A');
          // La etiqueta va a la derecha de la barra; si no cabe antes del borde, a la izquierda del inicio; si no, recortada
          const etq = textoPdf(fl.etqBarra), we = doc.getTextWidth(etq);
          const libreDer = xG + anchoG - (xf + 1.5), libreIzq = x0 - t - 1.5 - xG;
          if (we <= libreDer) doc.text(etq, xf + 1.5, y + hF * 0.68);
          else if (we <= libreIzq) doc.text(etq, x0 - t - 1.5, y + hF * 0.68, { align: 'right' });
          else if (libreDer >= libreIzq) doc.text(corta(etq, libreDer), xf + 1.5, y + hF * 0.68);
          else doc.text(corta(etq, libreIzq), x0 - t - 1.5, y + hF * 0.68, { align: 'right' });
        }
      } else if (fl.tipo === 'master') {
        if (fl.ini == null || fl.fin == null) return;
        fill('#EEF0F2'); draw('#9AA6AD'); doc.setLineWidth(0.15); doc.setLineDashPattern([0.6, 0.4], 0);
        doc.rect(xDe(fl.ini), y + hF * 0.27, Math.max(0.8, xDe(fl.fin) - xDe(fl.ini)), hF * 0.45, 'FD');
        doc.setLineDashPattern([], 0);
      } else {
        const yb = fl.lb && o.lineaBase ? y + hF * 0.14 : y + hF * 0.27, alto = hF * 0.45;
        if (o.lineaBase && fl.lb) {
          if (fl.hito) { const c = xDe(fl.hitoFin ? fl.lb[1] : fl.lb[0]), cy = y + hF * 0.78, s = hF * 0.16; fill('#E3B505'); doc.triangle(c - s, cy, c, cy - s, c + s, cy, 'F'); doc.triangle(c - s, cy, c, cy + s, c + s, cy, 'F'); }
          else barra(fl.lb[0], fl.lb[1], y + hF * 0.68, hF * 0.2, '#E3B505');
        }
        if (fl.hito) {
          if (fl.ini == null) return;
          const c = xDe(fl.ini), cy = yb + alto / 2, s = alto * 0.62;
          fill(fl.completa ? '#2C67A6' : fl.critica ? '#CD0000' : '#14212A');
          doc.triangle(c - s, cy, c, cy - s, c + s, cy, 'F'); doc.triangle(c - s, cy, c, cy + s, c + s, cy, 'F');
          return;
        }
        if (fl.iniA && fl.ini != null) barra(fl.ini, fl.completa ? fl.fin ?? fl.ini : o.fechaDatos, yb, alto, '#2C67A6');
        const desde = fl.resto ?? fl.ini;
        if (!fl.completa && desde != null && fl.fin != null) barra(desde, fl.fin, yb, alto, fl.critica ? '#CD0000' : '#2B7F52');
      }
    });
    // Fecha de datos y Must Finish By
    draw('#CD0000'); doc.setLineWidth(0.35);
    doc.line(xDe(o.fechaDatos), yCuerpo, xDe(o.fechaDatos), yCuerpo + altoCuerpo);
    if (o.finProyecto != null) {
      draw('#7C3AED'); doc.setLineDashPattern([0.8, 0.6], 0);
      doc.line(xDe(o.finProyecto), yCuerpo, xDe(o.finProyecto), yCuerpo + altoCuerpo);
      doc.setLineDashPattern([], 0);
    }
    doc.restoreGraphicsState();
    // Separación tabla | Gantt y marco
    draw('#9AA6AD'); doc.setLineWidth(0.2);
    doc.line(xG, yEnc, xG, yCuerpo + altoCuerpo);
    doc.rect(M, yEnc, W, H_ENC + altoCuerpo, 'S');
    pie();
  }
  // Número de página
  const impreso = new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    fuenteDe(false, false); doc.setFontSize(6.5); color('#5A6A74');
    doc.text(`Page ${p} of ${paginas}`, M + W, Y_TIT + 4.2, { align: 'right' });
    doc.text(textoPdf(`Printed ${impreso} · Trakciona T3`), M + W, yPie + 4.2, { align: 'right' });
  }
  doc.save(o.archivo);
  return paginas;
}
