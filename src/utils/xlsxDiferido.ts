/**
 * SheetJS solo cuando hace falta: pesa ~0,4 MB y se usa al leer o exportar un Excel. Quien abre el archivo o exporta
 * espera primero a `cargarXlsx()`; desde ahí `XLSX` ya tiene la librería en todos los módulos.
 */
export let XLSX: typeof import('xlsx');

export async function cargarXlsx(): Promise<typeof import('xlsx')> {
  XLSX ??= await import('xlsx');
  return XLSX;
}
