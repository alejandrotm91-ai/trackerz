/**
 * Export PDF A3 de T₃ (decisión del 4-dic-2026; botón «PDF» `#p6-exportar-pdf`): la tabla tal como se ve —las mismas
 * filas (bandas desplegadas o plegadas, actividades, rubros M₃ only, filtros y orden) y las mismas columnas con el
 * texto de la pantalla— y, a su derecha, el diagrama de Gantt dibujado en vectores, paginado en A3.
 *
 * Formato de impresión de Primavera P6 (decisión del 4-dic-2026, según la muestra «PM» impresa desde P6): marco
 * negro; recuadro de título con el nombre del proyecto; cabecera gris con los títulos arriba a la izquierda y la
 * escala en dos filas (Qtr n, aaaa › meses); bandas con los colores de P6 por nivel (azul / amarillo, verde / negro,
 * amarillo / azul, azul / blanco…; opcional, si no los de Group & Sort) y franjas de anidación a la izquierda con el
 * color de cada banda superior; icono de estado en cada actividad (azul terminada, azul y verde en curso, verde sin
 * iniciar); rejilla gris clara; en el Gantt, líneas de mes punteadas y una línea punteada cada 5 filas, barras con
 * contorno negro —trabajo real azul, restante verde claro, restante crítico rojo—, hitos en rombo negro, barras
 * resumen negras con triángulos, etiqueta a la derecha (actividades: el nombre; bandas: «fin, código nombre»),
 * relaciones (rojas si unen dos críticas) y fecha de datos; pie con la leyenda, «Page n of N» y los filtros.
 * El componente resuelve las filas a texto (`FilaPdf`); aquí solo se dibuja.
 */
import { jsPDF } from 'jspdf';

export interface CeldaPdf { texto: string; color: string | null; cursiva: boolean }
export interface ColPdf { titulo: string; ancho: number; der: boolean }
export interface ResumenPdf { ini: number | null; fin: number | null; realIni: number | null; realFin: number | null; restIni: number | null; restFin: number | null; roja: boolean; lbIni: number | null; lbFin: number | null;
  /** Tramos [inicio, fin, …] con actividades: con la banda plegada la barra deja ver los huecos. */
  tramos?: number[][] }

export type FilaPdf =
  | { tipo: 'banda'; nivel: number; fondo: string; texto: string; etiqueta: string; criticas: string; colorCriticas: string; desdeCol: number; celdas: CeldaPdf[]; sangria: number; resumen: ResumenPdf | null; abierta: boolean; etqBarra: string }
  | { tipo: 'act'; nivel: number; etq: string; celdas: CeldaPdf[]; hito: boolean; hitoFin: boolean; completa: boolean; iniA: boolean; ini: number | null; fin: number | null; resto: number | null; critica: boolean; lb: [number, number] | null }
  | { tipo: 'master'; nivel: number; etq: string; celdas: CeldaPdf[]; ini: number | null; fin: number | null };

/** Relación entre dos filas del PDF (índices en `filas`). */
export interface RelPdf { de: number; a: number; tipo: string; critica: boolean }

export interface OpcPdf {
  /** Nombre del proyecto (recuadro de título). */
  titulo: string;
  /** Agrupación, ámbito, filtros y recuento (recuadro derecho del pie). */
  subtitulo: string;
  cols: ColPdf[];
  filas: FilaPdf[];
  relaciones: RelPdf[] | null;
  desde: number; // minutos (inicio de la escala)
  hasta: number; // minutos (fin de la escala)
  fechaDatos: number;
  finProyecto: number | null;
  lineaBase: boolean;
  /** Colores de banda de la impresión de P6 por nivel; si no, los de Group & Sort de la pantalla. */
  coloresP6: boolean;
  horizontal: boolean;
  archivo: string;
}

const MESES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Caracteres que las fuentes estándar del PDF (WinAnsi) sí tienen además de Latin-1
const CP1252 = new Set('€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ');
const CAMBIOS: Record<string, string> = { '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9', '→': '->', '←': '<-', '≥': '>=', '≤': '<=', '−': '-', '✓': 'v', '✕': 'x', '▲': '^', '▼': 'v', '↕': '', '★': '*', 'Σ': 'Sum ', 'Δ': 'D', ' ': ' ', ' ': ' ', ' ': ' ', '​': '' };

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

/** Colores de banda [fondo, texto] de la impresión de P6 por nivel (el 0 es el proyecto); del 4 en adelante se repiten 1–3. */
export const BANDAS_P6: [string, string][] = [['#0000FF', '#FFFF00'], ['#80FF80', '#000000'], ['#FFFF00', '#0000FF'], ['#0000FF', '#FFFFFF']];
export const bandaP6 = (nivel: number): [string, string] => (nivel < BANDAS_P6.length ? BANDAS_P6[nivel] : BANDAS_P6[1 + ((nivel - 1) % 3)]);

// Colores de las barras de la impresión de P6
const C_REAL = '#0000FF', C_REST = '#80FF80', C_CRIT = '#FF0000', C_LB = '#E3B505', C_DD = '#FF0000', C_MFB = '#7C3AED';

const rgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16) || 0, parseInt(h.slice(2, 4), 16) || 0, parseInt(h.slice(4, 6), 16) || 0];
};

const oscuro = (hex: string) => { const [r, g, b] = rgb(hex); return 0.299 * r + 0.587 * g + 0.114 * b < 140; };
const rojizo = (hex: string) => { const [r, g] = rgb(hex); return r > g; };

const fDia = (t: number) => {
  const d = new Date(t * 60000);
  return `${String(d.getUTCDate()).padStart(2, '0')}-${MESES[d.getUTCMonth()]}-${String(d.getUTCFullYear()).slice(2)}`;
};

/** Dibuja y descarga el PDF. Devuelve el número de páginas. */
export function generarPdfGantt(o: OpcPdf): number {
  const doc = new jsPDF({ orientation: o.horizontal ? 'landscape' : 'portrait', unit: 'mm', format: 'a3', compress: true });
  const PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight();
  const M = 10;
  const W = PW - 2 * M;
  const H_TIT = 7, H_ENC = 4.6, H_PIE = 11;
  const yTit = M, yEnc = yTit + H_TIT, yCuerpo = yEnc + H_ENC, yPie = PH - M - H_PIE;
  // Escala de la tabla (mm por px de pantalla): ~0,18 mm/px; la tabla ocupa como mucho el 55 % del ancho
  const anchoPx = o.cols.reduce((a, c) => a + c.ancho, 0) || 1;
  const k = Math.min(0.18, (0.55 * W) / anchoPx);
  const esc = k / 0.18;
  const fAct = Math.max(3.6, 5 * esc); // pt
  const hAct = Math.max(1.9, 2.45 * Math.min(1, esc + 0.15)); // mm
  const altoFila = (fl: FilaPdf) => (fl.tipo === 'banda' && fl.nivel <= 1 ? hAct * 1.25 : hAct);
  const fuenteBanda = (nivel: number) => (nivel === 0 ? fAct * 1.4 : nivel === 1 ? fAct * 1.3 : fAct * 1.04);
  const anchoTabla = anchoPx * k;
  const xG = M + anchoTabla, anchoG = W - anchoTabla;
  const dias = Math.max(1, (o.hasta - o.desde) / 1440);
  const xDe = (t: number) => xG + ((t - o.desde) / 1440 / dias) * anchoG;
  const PAD = 0.6;
  const TIRA = 0.6; // franja de anidación por nivel (mm)

  const corta = (txt: string, ancho: number) => {
    const t = textoPdf(txt);
    if (doc.getTextWidth(t) <= ancho) return t;
    let lo = 0, hi = t.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (doc.getTextWidth(t.slice(0, mid)) <= ancho) lo = mid; else hi = mid - 1; }
    return t.slice(0, lo);
  };
  const fill = (hex: string) => doc.setFillColor(...rgb(hex));
  const draw = (hex: string) => doc.setDrawColor(...rgb(hex));
  const color = (hex: string) => doc.setTextColor(...rgb(hex));
  const fuenteDe = (negrita: boolean, cursiva: boolean) => doc.setFont('helvetica', negrita ? (cursiva ? 'bolditalic' : 'bold') : cursiva ? 'italic' : 'normal');
  const colorBanda = (fl: Extract<FilaPdf, { tipo: 'banda' }>): [string, string] => (o.coloresP6 ? bandaP6(fl.nivel) : [fl.fondo, fl.texto]);
  const rombo = (c: number, cy: number, s: number) => { doc.triangle(c - s, cy, c, cy - s, c + s, cy, 'F'); doc.triangle(c - s, cy, c, cy + s, c + s, cy, 'F'); };

  // ── Paginación (filas de alto variable) ──
  const pag: number[] = new Array(o.filas.length), yFila: number[] = new Array(o.filas.length);
  const paginasFilas: number[][] = [];
  {
    let p = 0, y = yCuerpo, lista: number[] = [];
    o.filas.forEach((fl, j) => {
      const h = altoFila(fl);
      if (y + h > yPie - 0.3 && lista.length) { paginasFilas.push(lista); lista = []; p++; y = yCuerpo; }
      pag[j] = p; yFila[j] = y; lista.push(j); y += h;
    });
    paginasFilas.push(lista);
  }
  const paginas = paginasFilas.length;

  // Colores de las bandas superiores de cada fila (franjas de anidación)
  const tiras: string[][] = new Array(o.filas.length);
  {
    const pila: string[] = [];
    o.filas.forEach((fl, j) => {
      const nivel = fl.nivel;
      pila.length = Math.min(pila.length, nivel);
      tiras[j] = pila.slice(0, nivel);
      if (fl.tipo === 'banda') pila[nivel] = colorBanda(fl)[0];
    });
  }

  // ── Escala: meses, trimestres y años ──
  const meses: { t: number; fin: number; mes: number; anio: number }[] = [];
  {
    const d = new Date(o.desde * 60000);
    let y = d.getUTCFullYear(), mo = d.getUTCMonth();
    for (;;) {
      const t = Date.UTC(y, mo, 1) / 60000;
      if (t >= o.hasta) break;
      const m0 = mo, y0 = y;
      mo++; if (mo > 11) { mo = 0; y++; }
      meses.push({ t, fin: Date.UTC(y, mo, 1) / 60000, mes: m0, anio: y0 });
    }
  }
  const anchoMes = (30.44 / dias) * anchoG;
  // Fila inferior: meses si caben; si no, trimestres; si tampoco, años. La superior: trimestres o años.
  const modo: 'mes' | 'trim' | 'anio' = anchoMes >= 4.5 ? 'mes' : anchoMes * 3 >= 4.5 ? 'trim' : 'anio';
  const inferiores = meses.filter(mo => modo === 'mes' || (modo === 'trim' ? mo.mes % 3 === 0 : mo.mes === 0) || mo === meses[0]);
  const finDe = (mo: typeof meses[number], meses_: number) => Math.min(o.hasta, Date.UTC(mo.anio, mo.mes + meses_, 1) / 60000);

  const encabezado = () => {
    // Recuadro de título: nombre del proyecto; a la derecha, fecha de datos y Must Finish By
    fuenteDe(false, false); doc.setFontSize(13); color('#000000');
    doc.text(corta(o.titulo, W * 0.6), M + 3, yTit + H_TIT - 1.8);
    doc.setFontSize(6.5);
    doc.text(textoPdf(`Data Date ${fDia(o.fechaDatos)}${o.finProyecto != null ? `   ·   Must Finish By ${fDia(o.finProyecto)}` : ''}`), M + W - 3, yTit + H_TIT - 2, { align: 'right' });
    // Cabecera de columnas (gris, títulos arriba a la izquierda como P6)
    fill('#F0F0F0'); doc.rect(M, yEnc, W, H_ENC, 'F');
    draw('#000000'); doc.setLineWidth(0.12);
    fuenteDe(false, false); const fEnc = Math.min(4.8, fAct); doc.setFontSize(fEnc); color('#000000');
    let x = M;
    for (const c of o.cols) {
      const w = c.ancho * k;
      const lineas = doc.splitTextToSize(textoPdf(c.titulo), Math.max(1, w - 2 * PAD)).slice(0, 2) as string[];
      const lh = fEnc * 0.4;
      lineas.forEach((ln, j) => {
        const yy = yEnc + 1.75 + j * lh;
        if (c.der) doc.text(ln, x + w - PAD, yy, { align: 'right' }); else doc.text(ln, x + PAD, yy);
      });
      x += w;
      if (x < xG - 0.01) doc.line(x, yEnc, x, yEnc + H_ENC);
    }
    // Escala de tiempo en dos filas
    const yMed = yEnc + H_ENC / 2;
    doc.saveGraphicsState();
    doc.rect(xG, yEnc, anchoG, H_ENC, null); doc.clip(); doc.discardPath();
    doc.line(xG, yMed, xG + anchoG, yMed);
    doc.setFontSize(fEnc);
    const centrado = (txt: string, a: number, b: number, yy: number) => {
      const x0 = Math.max(xG, xDe(a)), x1 = Math.min(xG + anchoG, xDe(b));
      if (x1 - x0 < 1.5) return;
      const t = corta(txt, x1 - x0 - 0.6);
      if (t) doc.text(t, (x0 + x1) / 2, yy, { align: 'center' });
    };
    // Fila superior
    for (const mo of meses) {
      const arriba = modo === 'mes' ? mo.mes % 3 === 0 || mo === meses[0] : mo.mes === 0 || mo === meses[0];
      if (!arriba) continue;
      const desdeMes = modo === 'mes' ? 3 - (mo.mes % 3) : 12 - mo.mes;
      const fin = finDe(mo, desdeMes);
      if (mo !== meses[0]) doc.line(xDe(mo.t), yEnc, xDe(mo.t), yMed);
      const ancho = xDe(fin) - xDe(mo.t);
      const etq = modo === 'mes' ? (ancho >= 14 ? `Qtr ${Math.floor(mo.mes / 3) + 1}, ${mo.anio}` : `Q${Math.floor(mo.mes / 3) + 1} ${String(mo.anio).slice(2)}`) : String(mo.anio);
      centrado(etq, mo.t, fin, yMed - 0.6);
    }
    // Fila inferior
    inferiores.forEach((mo, j) => {
      const fin = j + 1 < inferiores.length ? inferiores[j + 1].t : o.hasta;
      if (j > 0) doc.line(xDe(mo.t), yMed, xDe(mo.t), yEnc + H_ENC);
      const etq = modo === 'mes' ? MESES[mo.mes] : modo === 'trim' ? `Q${Math.floor(mo.mes / 3) + 1}` : String(mo.anio);
      centrado(etq, mo.t, fin, yEnc + H_ENC - 0.6);
    });
    doc.restoreGraphicsState();
    doc.setLineWidth(0.25);
    doc.line(M, yEnc, M + W, yEnc);
    doc.line(M, yCuerpo, M + W, yCuerpo);
  };

  const pie = (p: number) => {
    const xDiv = M + W * (o.horizontal ? 0.54 : 0.62);
    draw('#000000'); doc.setLineWidth(0.35);
    doc.line(M, yPie, M + W, yPie);
    doc.line(xDiv, yPie, xDiv, yPie + H_PIE);
    // Leyenda en dos filas (como la impresión de P6)
    fuenteDe(false, false); doc.setFontSize(7.5); color('#000000');
    const y1 = yPie + 4, y2 = yPie + 8.6;
    const caja = (x0: number, yy: number, hex: string) => { fill(hex); draw('#000000'); doc.setLineWidth(0.15); doc.rect(x0, yy - 2.2, 7, 1.8, 'FD'); };
    const item = (x0: number, yy: number, dibujar: (x0: number, yy: number) => void, etq: string) => { dibujar(x0, yy); doc.text(textoPdf(etq), x0 + 9, yy); };
    // Columnas de la leyenda repartidas en el recuadro (deja sitio a «Page n of N» a la derecha)
    const disp = xDiv - M - 30;
    const col = [0, 0.27, 0.6, 0.8].map(f => M + 3 + f * disp);
    item(col[0], y1, (x0, yy) => caja(x0, yy, C_REAL), 'Actual Work');
    item(col[0], y2, (x0, yy) => caja(x0, yy, C_REST), 'Remaining Work');
    item(col[1], y1, (x0, yy) => caja(x0, yy, C_CRIT), 'Critical Remaining Work');
    item(col[1], y2, (x0, yy) => { fill('#000000'); doc.rect(x0, yy - 2.1, 7, 0.75, 'F'); doc.triangle(x0 - 0.5, yy - 2.1, x0 + 1, yy - 2.1, x0 + 0.25, yy - 0.9, 'F'); doc.triangle(x0 + 6, yy - 2.1, x0 + 7.5, yy - 2.1, x0 + 6.75, yy - 0.9, 'F'); }, 'Summary');
    item(col[2], y1, (x0, yy) => { fill('#000000'); rombo(x0 + 3.5, yy - 1.3, 1); }, 'Milestone');
    item(col[2], y2, (x0, yy) => { draw(C_DD); doc.setLineWidth(0.4); doc.line(x0 + 3.5, yy - 2.6, x0 + 3.5, yy + 0.3); }, 'Data Date');
    if (o.lineaBase) item(col[3], y1, (x0, yy) => { fill(C_LB); doc.rect(x0, yy - 1.6, 7, 0.8, 'F'); }, 'Baseline');
    if (o.relaciones) item(col[3], y2, (x0, yy) => { draw('#000000'); doc.setLineWidth(0.15); doc.line(x0, yy - 2.2, x0 + 2, yy - 2.2); doc.line(x0 + 2, yy - 2.2, x0 + 2, yy - 1); doc.line(x0 + 2, yy - 1, x0 + 6.4, yy - 1); fill('#000000'); doc.triangle(x0 + 6.2, yy - 1.5, x0 + 6.2, yy - 0.5, x0 + 7, yy - 1, 'F'); }, 'Relationship');
    // Número de página, a la derecha del recuadro de la leyenda
    doc.setFontSize(9);
    doc.text(`Page ${p + 1} of ${paginas}`, xDiv - 3, yPie + 4.4, { align: 'right' });
    // Recuadro derecho: agrupación y filtros; abajo, el programa y la fecha de impresión
    doc.setFontSize(6.5);
    const lineas = (doc.splitTextToSize(textoPdf(o.subtitulo), M + W - xDiv - 6) as string[]).slice(0, 2);
    lineas.forEach((ln, j) => doc.text(ln, xDiv + 3, yPie + 3.4 + j * 2.6));
    doc.setFontSize(7.5);
    doc.text(textoPdf(`Trakciona T3  ·  Printed ${impreso}`), M + W - 3, yPie + H_PIE - 1.8, { align: 'right' });
  };
  const impreso = new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });

  // Extremos de una fila en el Gantt (para relaciones)
  const extremos = (fl: FilaPdf): [number, number] | null => {
    if (fl.tipo === 'banda') return null;
    const a = fl.ini ?? fl.fin, b = fl.fin ?? fl.ini;
    return a == null || b == null ? null : [a, b];
  };
  const relsPorPagina: RelPdf[][] = Array.from({ length: paginas }, () => []);
  if (o.relaciones) for (const r of o.relaciones) {
    if (!extremos(o.filas[r.de]) || !extremos(o.filas[r.a])) continue;
    const pa = pag[r.de], pb = pag[r.a];
    relsPorPagina[pa].push(r);
    if (pb !== pa) relsPorPagina[pb].push(r);
  }

  for (let p = 0; p < paginas; p++) {
    if (p > 0) doc.addPage('a3', o.horizontal ? 'landscape' : 'portrait');
    encabezado();
    const lista = paginasFilas[p];
    const yFin = lista.length ? yFila[lista[lista.length - 1]] + altoFila(o.filas[lista[lista.length - 1]]) : yCuerpo;

    // ── Rejilla del Gantt: meses (o la unidad inferior) punteados; una línea punteada cada 5 filas ──
    draw('#000000'); doc.setLineWidth(0.1); doc.setLineDashPattern([0.25, 0.45], 0);
    inferiores.forEach((mo, j) => { if (j > 0) doc.line(xDe(mo.t), yCuerpo, xDe(mo.t), yFin); });
    draw('#7F7F7F');
    lista.forEach((j, q) => { if ((q + 1) % 5 === 0 && q < lista.length - 1) { const y = yFila[j] + altoFila(o.filas[j]); doc.line(xG, y, xG + anchoG, y); } });
    doc.setLineDashPattern([], 0);

    // ── Tabla ──
    for (const j of lista) {
      const fl = o.filas[j], y = yFila[j], h = altoFila(fl);
      const yTxt = y + h * 0.72;
      const tir = tiras[j];
      tir.forEach((c, q) => { fill(c); doc.rect(M + q * TIRA, y, TIRA, h, 'F'); });
      const x0 = M + tir.length * TIRA;
      if (fl.tipo === 'banda') {
        const [fondo, texto] = colorBanda(fl);
        fill(fondo); doc.rect(x0, y, xG - x0, h, 'F');
        const anchoEtq = o.cols.slice(0, fl.desdeCol).reduce((a, c) => a + c.ancho * k, 0);
        // Icono de WBS (dos carpetas superpuestas)
        const s = Math.min(1.5, h * 0.5), xi = x0 + 0.8, yi = y + (h - s * 1.3) / 2;
        fill('#2B3FD6'); doc.rect(xi, yi, s, s, 'F'); fill('#7B8CFF'); doc.rect(xi + s * 0.35, yi + s * 0.3, s, s, 'F');
        draw('#00106E'); doc.setLineWidth(0.08); doc.rect(xi + s * 0.35, yi + s * 0.3, s, s, 'S');
        const fB = fuenteBanda(fl.nivel);
        let anchoCrit = 0;
        if (fl.criticas) {
          fuenteDe(true, false); doc.setFontSize(fAct * 0.95);
          color(o.coloresP6 ? (oscuro(fondo) ? '#FFD2D2' : '#B30000') : fl.colorCriticas);
          anchoCrit = doc.getTextWidth(fl.criticas) + 1;
          doc.text(fl.criticas, M + anchoEtq - PAD, yTxt, { align: 'right' });
        }
        fuenteDe(true, false); doc.setFontSize(fB); color(texto);
        const xe = xi + s * 1.35 + 0.8;
        doc.text(corta(fl.etiqueta, M + anchoEtq - xe - PAD - anchoCrit), xe, yTxt);
        let x = M + anchoEtq;
        doc.setFontSize(fAct * 1.04);
        draw('#FFFFFF'); doc.setLineWidth(0.1);
        fl.celdas.forEach((c, q) => {
          const col = o.cols[fl.desdeCol + q], w = col.ancho * k;
          doc.line(x, y, x, y + h);
          if (c.texto) {
            // En los fondos oscuros de P6 el rojo / verde de la pantalla no se lee: tonos claros
            color(!c.color ? texto : o.coloresP6 && oscuro(fondo) ? (rojizo(c.color) ? '#FFD2D2' : '#C8FFD4') : `#${c.color}`);
            fuenteDe(false, c.cursiva);
            const t = corta(c.texto, w - 2 * PAD);
            if (col.der) doc.text(t, x + w - PAD, yTxt, { align: 'right' }); else doc.text(t, x + PAD, yTxt);
          }
          x += w;
        });
      } else {
        fill(fl.tipo === 'master' ? '#F7F7F2' : '#FFFFFF'); doc.rect(x0, y, xG - x0, h, 'F');
        // Icono de estado en la primera columna
        const wi = Math.min(2.2, h * 0.95), hi = Math.min(0.95, h * 0.42), xi = x0 + 0.8, yi = y + (h - hi) / 2;
        if (fl.tipo === 'act') {
          const azul = '#1F6FE0', verde = '#3DBA4E';
          if (fl.completa || (fl.iniA && !fl.completa)) { fill(azul); doc.roundedRect(xi, yi, wi, hi, 0.3, 0.3, 'F'); }
          if (!fl.completa) { fill(verde); if (fl.iniA) doc.rect(xi + wi / 2, yi, wi / 2, hi, 'F'); else doc.roundedRect(xi, yi, wi, hi, 0.3, 0.3, 'F'); }
        } else { draw('#9A9A9A'); doc.setLineWidth(0.1); doc.setLineDashPattern([0.4, 0.3], 0); doc.roundedRect(xi, yi, wi, hi, 0.3, 0.3, 'S'); doc.setLineDashPattern([], 0); }
        const dentro = (x0 - M) + wi + 1.4; // lo que ocupan franjas e icono dentro de la primera columna
        doc.setFontSize(fAct);
        let x = M;
        draw('#BFBFBF'); doc.setLineWidth(0.08);
        o.cols.forEach((col, q) => {
          const c = fl.celdas[q], w = col.ancho * k;
          if (q > 0) doc.line(x, y, x, y + h);
          if (c?.texto) {
            const master = fl.tipo === 'master';
            color(c.color ? `#${c.color}` : master ? '#7A7A7A' : '#000000'); fuenteDe(false, c.cursiva || master);
            const xi0 = q === 0 ? x + dentro : x + PAD;
            const t = corta(c.texto, (q === 0 ? w - dentro : w - PAD) - PAD);
            if (col.der) doc.text(t, x + w - PAD, yTxt, { align: 'right' }); else doc.text(t, xi0, yTxt);
          }
          x += w;
        });
        doc.line(x0, y + h, xG, y + h);
      }
    }

    // ── Gantt (recortado a su área) ──
    doc.saveGraphicsState();
    doc.rect(xG, yCuerpo, anchoG, yFin - yCuerpo, null); doc.clip(); doc.discardPath();
    doc.setFontSize(fAct); fuenteDe(false, false); color('#000000');
    const etiqueta = (txt: string, xIzq: number, xDer: number, yy: number) => {
            const e = textoPdf(txt), we = doc.getTextWidth(e);
      const libreDer = xG + anchoG - (xDer + 1), libreIzq = xIzq - 1 - xG;
      // Como P6: a la derecha, recortada en el borde si hace falta; a la izquierda solo si a la derecha no hay sitio
      if (we <= libreDer || libreDer >= 25) doc.text(we <= libreDer ? e : corta(e, libreDer), xDer + 1, yy);
      else if (we <= libreIzq) doc.text(e, xIzq - 1, yy, { align: 'right' });
      else if (libreDer >= libreIzq) doc.text(corta(e, libreDer), xDer + 1, yy);
      else doc.text(corta(e, libreIzq), xIzq - 1, yy, { align: 'right' });
    };
    const barra = (a: number, b: number, yy: number, alto: number, hex: string, borde = true) => {
      fill(hex);
      if (borde) { draw('#000000'); doc.setLineWidth(0.1); }
      doc.rect(xDe(a), yy, Math.max(0.35, xDe(b) - xDe(a)), alto, borde ? 'FD' : 'F');
    };
    for (const j of lista) {
      const fl = o.filas[j], y = yFila[j], h = altoFila(fl);
      const yTxt = y + h * 0.72;
      if (fl.tipo === 'banda') {
        const r = fl.resumen;
        if (!r || r.ini == null || r.fin == null) continue;
        if (o.lineaBase && r.lbIni != null && r.lbFin != null) barra(r.lbIni, r.lbFin, y + h * 0.66, h * 0.13, C_LB, false);
        const x0 = xDe(r.ini), x1 = xDe(r.fin), grosor = Math.max(0.45, h * 0.26), yb = y + h * 0.5 - grosor / 2 - 0.15, t = grosor * 0.95;
        fill('#000000');
        if (!fl.abierta && r.tramos?.length) {
          // Plegada: solo donde hay actividades (huecos de menos de 0,5 mm se juntan)
          let ua = -1, ub = -1;
          const tramo = () => { if (ua >= 0) doc.rect(ua, yb, Math.max(0.35, ub - ua), grosor, 'F'); };
          for (const [a, b] of r.tramos) {
            const xa = xDe(a), xb = xDe(b);
            if (ua >= 0 && xa - ub < 0.5) ub = Math.max(ub, xb); else { tramo(); ua = xa; ub = xb; }
          }
          tramo();
        } else doc.rect(x0, yb, Math.max(0.35, x1 - x0), grosor, 'F');
        doc.triangle(x0 - t * 0.6, yb, x0 + t * 0.6, yb, x0, yb + grosor + t * 0.7, 'F');
        doc.triangle(x1 - t * 0.6, yb, x1 + t * 0.6, yb, x1, yb + grosor + t * 0.7, 'F');
        if (fl.etqBarra) etiqueta(fl.etqBarra, x0 - t, x1 + t, yTxt);
      } else if (fl.tipo === 'master') {
        if (fl.ini == null || fl.fin == null) continue;
        fill('#EEEEEE'); draw('#8A8A8A'); doc.setLineWidth(0.1); doc.setLineDashPattern([0.5, 0.35], 0);
        const xa = xDe(fl.ini), xb = xa + Math.max(0.6, xDe(fl.fin) - xa);
        doc.rect(xa, y + h * 0.3, xb - xa, h * 0.4, 'FD');
        doc.setLineDashPattern([], 0);
        color('#7A7A7A'); fuenteDe(false, true); etiqueta(fl.etq, xa, xb, yTxt); fuenteDe(false, false); color('#000000');
      } else {
        const conLb = o.lineaBase && !!fl.lb;
        const alto = h * 0.4, yb = conLb ? y + h * 0.14 : y + (h - alto) / 2;
        if (conLb && fl.lb) {
          if (fl.hito) { fill(C_LB); rombo(xDe(fl.hitoFin ? fl.lb[1] : fl.lb[0]), y + h * 0.8, h * 0.15); }
          else barra(fl.lb[0], fl.lb[1], y + h * 0.66, h * 0.18, C_LB, false);
        }
        if (fl.hito) {
          if (fl.ini == null) continue;
          const c = xDe(fl.ini), s = alto * 0.75;
          fill('#000000'); rombo(c, yb + alto / 2, s);
          etiqueta(fl.etq, c - s, c + s, yTxt);
          continue;
        }
        let xIzq = Infinity, xDer = -Infinity;
        if (fl.iniA && fl.ini != null) {
          const fin = fl.completa ? fl.fin ?? fl.ini : Math.max(fl.ini, fl.resto ?? o.fechaDatos);
          barra(fl.ini, fin, yb, alto, C_REAL);
          xIzq = xDe(fl.ini); xDer = Math.max(xDer, xDe(fin));
        }
        const desde = fl.iniA ? fl.resto ?? o.fechaDatos : fl.ini;
        if (!fl.completa && desde != null && fl.fin != null) {
          barra(Math.min(desde, fl.fin), fl.fin, yb, alto, fl.critica ? C_CRIT : C_REST);
          xIzq = Math.min(xIzq, xDe(Math.min(desde, fl.fin))); xDer = Math.max(xDer, xDe(fl.fin));
        }
        if (isFinite(xIzq) && fl.etq) etiqueta(fl.etq, xIzq, xDer, yTxt);
      }
    }

    // ── Relaciones (rojas si unen dos críticas); las que salen o llegan de otra página van hasta el borde ──
    const rels = relsPorPagina[p];
    if (rels.length) {
      doc.setLineWidth(0.1);
      const centro = (j: number) => yFila[j] + altoFila(o.filas[j]) / 2;
      for (const r of rels) {
        const [ia, fa] = extremos(o.filas[r.de])!, [ib, fb] = extremos(o.filas[r.a])!;
        const desdeInicio = r.tipo === 'SS' || r.tipo === 'SF', haciaFin = r.tipo === 'FF' || r.tipo === 'SF';
        const x1 = xDe(desdeInicio ? ia : fa), x2 = xDe(haciaFin ? fb : ib);
        const enA = pag[r.de] === p, enB = pag[r.a] === p;
        const y1 = enA ? centro(r.de) : pag[r.de] < p ? yCuerpo : yFin;
        const y2 = enB ? centro(r.a) : pag[r.a] < p ? yCuerpo : yFin;
        const hex = r.critica ? C_CRIT : '#000000';
        draw(hex); fill(hex);
        const sube = y2 < y1 ? -1 : 1;
        const pts: [number, number][] = [];
        if (haciaFin) {
          const xr = Math.max(x1, x2) + 1.2;
          pts.push([x1, y1], [xr, y1], [xr, y2], [x2, y2]);
        } else {
          const xs = desdeInicio ? x1 - 1 : x1 + 1;
          if (x2 - 1.2 >= xs) pts.push([x1, y1], [xs, y1], [xs, y2], [x2, y2]);
          else { const ym = y2 - sube * Math.min(hAct / 2, Math.abs(y2 - y1) / 2); pts.push([x1, y1], [xs, y1], [xs, ym], [x2 - 1.2, ym], [x2 - 1.2, y2], [x2, y2]); }
        }
        // Tramos en esta página: si la predecesora está en otra, se empieza en el borde (vertical); si la sucesora, se acaba en él
        let seg = pts;
        if (!enA) { const k2 = seg.findIndex(([, yy], q) => q > 0 && seg[q - 1][0] === seg[q][0] && yy !== seg[q - 1][1]); seg = k2 > 0 ? [[seg[k2][0], y1], ...seg.slice(k2)] : seg; }
        if (!enB) { const k2 = seg.findIndex(([, yy], q) => q > 0 && seg[q - 1][0] === seg[q][0] && yy !== seg[q - 1][1]); seg = k2 > 0 ? [...seg.slice(0, k2), [seg[k2][0], y2]] : seg; }
        for (let q = 1; q < seg.length; q++) doc.line(seg[q - 1][0], seg[q - 1][1], seg[q][0], seg[q][1]);
        if (enB) {
          const [xa, ya] = seg[seg.length - 1], dir = haciaFin ? -1 : 1, s = 0.55;
          doc.triangle(xa, ya, xa - dir * s * 1.3, ya - s * 0.6, xa - dir * s * 1.3, ya + s * 0.6, 'F');
        }
      }
    }

    // Fecha de datos y Must Finish By
    draw(C_DD); doc.setLineWidth(0.3);
    doc.line(xDe(o.fechaDatos), yCuerpo, xDe(o.fechaDatos), yFin);
    if (o.finProyecto != null) {
      draw(C_MFB); doc.setLineDashPattern([0.8, 0.6], 0);
      doc.line(xDe(o.finProyecto), yCuerpo, xDe(o.finProyecto), yFin);
      doc.setLineDashPattern([], 0);
    }
    doc.restoreGraphicsState();

    // Separación tabla | Gantt y marco exterior (título, cuerpo y pie)
    draw('#000000'); doc.setLineWidth(0.25);
    doc.line(xG, yEnc, xG, yFin);
    doc.line(M, yFin, M + W, yFin);
    doc.setLineWidth(0.4);
    doc.rect(M, yTit, W, PH - 2 * M, 'S');
    pie(p);
  }
  doc.save(o.archivo);
  return paginas;
}
