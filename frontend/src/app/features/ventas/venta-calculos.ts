import { aMilesimas, esGranel, simboloVenta, textoCantidad } from '../../shared/medida';
import { LineaVenta, NivelMargen, ProductoVendible, TotalesReporte, VentaLineaRegistrada } from './ventas.models';

/** Convierte pesos de la API (máximo dos decimales) a centavos enteros. */
export function aCentavos(pesos: number): number {
  return Math.round(pesos * 100);
}

const formatoRecibido = /^\d{1,9}(\.\d{1,2})?$/;

/** Convierte el texto capturado («100», «100.5») a centavos sin pasar por flotantes; null si no es válido. */
export function recibidoEnCentavos(texto: string): number | null {
  const limpio = texto.trim().replace(/^\$/, '').replace(/,/g, '');
  if (!formatoRecibido.test(limpio)) return null;
  const [pesos, fraccion = ''] = limpio.split('.');
  return Number(pesos) * 100 + Number(fraccion.padEnd(2, '0'));
}

export function aPesos(centavos: number): number {
  return centavos / 100;
}

/** Misma regla que el backend: subtotal = round(total ÷ 1.16) con IVA incluido. */
export function desgloseIVA(totalCentavos: number): { subtotal: number; iva: number } {
  const subtotal = Math.floor((totalCentavos * 100 + 58) / 116);
  return { subtotal, iva: totalCentavos - subtotal };
}

/** Misma regla que `Cantidad.Importe` del backend: al centavo, con la mitad hacia arriba. */
export function importeDe(precioCentavos: number, cantidad: number): number {
  return Math.floor((precioCentavos * aMilesimas(cantidad) + 500) / 1000);
}

export interface ResumenVenta {
  productos: number;
  piezas: number;
  subtotal: number;
  iva: number;
  total: number;
}

export function resumir(lineas: readonly LineaVenta[]): ResumenVenta {
  const total = lineas.reduce((suma, linea) => suma + importeDe(linea.precioCentavos, linea.cantidad), 0);
  // Cada renglón a granel cuenta como una pieza, igual que en el ticket guardado.
  const piezas = lineas.reduce(
    (suma, linea) => suma + (esGranel(linea.ventaPor) ? 1 : linea.cantidad),
    0,
  );
  return { productos: lineas.length, piezas, total, ...desgloseIVA(total) };
}

/** Margen sobre el costo, (precio − costo) ÷ costo, igual que en Precios y Productos; null sin costo o sin precio. */
export function margen(precioCentavos: number, costoCentavos: number | null): number | null {
  if (costoCentavos === null || costoCentavos <= 0 || precioCentavos <= 0) return null;
  return (precioCentavos - costoCentavos) / costoCentavos;
}

export function nivelMargen(
  precioCentavos: number,
  costoCentavos: number | null,
): NivelMargen | null {
  if (costoCentavos === null || precioCentavos <= 0) return null;
  if (costoCentavos > precioCentavos) return 'negativo';
  if ((precioCentavos - costoCentavos) * 100 < precioCentavos * 20) return 'bajo';
  return 'ok';
}

export function lineaDesdeProducto(producto: ProductoVendible): LineaVenta {
  return {
    productoNegocioId: producto.producto_negocio_id,
    nombre: producto.nombre,
    codigoBarras: producto.codigo_barras,
    precioCentavos: aCentavos(producto.precio),
    costoCentavos: producto.costo === undefined ? null : aCentavos(producto.costo),
    existencia: producto.existencia,
    existenciaBaja: producto.existencia_baja,
    ventaPor: producto.venta_por ?? 'PIEZA',
    cantidad: 1,
  };
}

/** Cantidad de un renglón vendido: «2» o «0.350 kg». */
export function cantidadVendida(linea: VentaLineaRegistrada): string {
  return esGranel(linea.venta_por)
    ? textoCantidad(linea.cantidad_medida ?? 0, linea.venta_por)
    : `${linea.cantidad}`;
}

/** Precio de un renglón vendido: «$32.00» o «$32.00/kg». */
export function precioVendido(linea: VentaLineaRegistrada, precio: string): string {
  return esGranel(linea.venta_por) ? `${precio}/${simboloVenta(linea.venta_por)}` : precio;
}

/** Medidas vendidas a granel: «3.200 kg · 1.500 L»; vacío si no hubo. */
export function medidasVendidas(totales: TotalesReporte): string {
  return [
    totales.kilos ? textoCantidad(totales.kilos, 'KILO') : '',
    totales.litros ? textoCantidad(totales.litros, 'LITRO') : '',
    totales.metros ? textoCantidad(totales.metros, 'METRO') : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Un texto de solo dígitos con 6 o más se trata como lectura del lector de códigos. */
export function esCodigoEscaneado(texto: string): boolean {
  return /^\d{6,}$/.test(texto);
}
