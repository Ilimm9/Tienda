/** Cómo se vende un producto: por pieza entera o a granel, con precio, costo y stock por kilo, litro o metro. */
export type VentaPor = 'PIEZA' | 'KILO' | 'LITRO' | 'METRO';

export const FORMAS_VENTA: readonly { valor: VentaPor; texto: string }[] = [
  { valor: 'PIEZA', texto: 'Pieza' },
  { valor: 'KILO', texto: 'Kilo' },
  { valor: 'LITRO', texto: 'Litro' },
  { valor: 'METRO', texto: 'Metro' },
];

const SIMBOLOS: Record<VentaPor, string> = { PIEZA: 'pz', KILO: 'kg', LITRO: 'L', METRO: 'm' };
const PLURALES: Record<VentaPor, string> = { PIEZA: 'Piezas', KILO: 'Kilos', LITRO: 'Litros', METRO: 'Metros' };

/** Lo guardado antes de vender a granel llega sin forma de venta y es por pieza. */
export function esGranel(ventaPor: VentaPor | null | undefined): boolean {
  return !!ventaPor && ventaPor !== 'PIEZA';
}

export function simboloVenta(ventaPor: VentaPor | null | undefined): string {
  return SIMBOLOS[ventaPor ?? 'PIEZA'] ?? SIMBOLOS.PIEZA;
}

/** «Piezas», «Kilos», «Litros» o «Metros». */
export function unidadesVenta(ventaPor: VentaPor | null | undefined): string {
  return PLURALES[ventaPor ?? 'PIEZA'] ?? PLURALES.PIEZA;
}

/** «3 pz» o «0.350 kg». */
export function textoCantidad(cantidad: number, ventaPor: VentaPor | null | undefined): string {
  const numero = esGranel(ventaPor) ? Number(cantidad).toFixed(3) : `${cantidad}`;
  return `${numero} ${simboloVenta(ventaPor)}`;
}

/** Milésimas enteras de una cantidad de la API; evita acumular errores de flotantes. */
export function aMilesimas(cantidad: number): number {
  return Math.round(Number(cantidad) * 1000);
}

/** Convierte lo escrito («0.350», «0,35», «.5») a milésimas; null si no es válido o es cero. */
export function medidaEnMilesimas(texto: string): number | null {
  const partes = /^(\d{0,6})(?:[.,](\d{1,3}))?$/.exec(texto.trim());
  if (!partes) return null;
  return Number(partes[1] || 0) * 1000 + Number((partes[2] ?? '').padEnd(3, '0')) || null;
}

/** Suma por forma de venta: «12 piezas · 48.500 kg». */
export function resumenCantidades(filas: readonly { cantidad: number; ventaPor?: VentaPor | null }[]): string {
  const sumas = new Map<VentaPor, number>();
  for (const { cantidad, ventaPor } of filas) {
    const forma = ventaPor ?? 'PIEZA';
    sumas.set(forma, (sumas.get(forma) ?? 0) + aMilesimas(cantidad));
  }
  if (!sumas.size) sumas.set('PIEZA', 0);
  return FORMAS_VENTA.filter(({ valor }) => sumas.has(valor))
    .map(({ valor }) => {
      const cantidad = sumas.get(valor)! / 1000;
      return valor === 'PIEZA' ? `${cantidad} ${cantidad === 1 ? 'pieza' : 'piezas'}` : textoCantidad(cantidad, valor);
    })
    .join(' · ');
}
