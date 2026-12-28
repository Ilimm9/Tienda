/** Cómo sugiere precios la sucursal (Configuración > Precios). Espejo de `domain/precio/sugerido.go`. */
export interface ReglaPrecios {
  /** Qué se conserva cuando sube el costo. */
  conservar: 'PESOS' | 'PORCENTAJE';
  redondeo: 'PESO' | 'CINCUENTA' | 'NINGUNO';
  /** Fracción que se suma al costo de los productos sin precio (0.30 = 30 %). */
  margen_inicial: number;
  /** Cambio de costo, al subir o bajar, que pide confirmación (0.15 = 15 %). */
  aviso_costo: number;
}

export const REGLA_INICIAL: ReglaPrecios = { conservar: 'PESOS', redondeo: 'PESO', margen_inicial: 0.3, aviso_costo: 0.15 };

const round2 = (valor: number): number => Math.round(valor * 100) / 100;

/** Redondeo a 4 decimales para quitar el error de punto flotante antes de subir al peso. */
export function round4(valor: number): number {
  return Math.round(valor * 10000) / 10000;
}

export function redondearPrecio(valor: number, redondeo: ReglaPrecios['redondeo']): number {
  const limpio = round4(valor);
  if (redondeo === 'CINCUENTA') return Math.ceil(limpio * 2) / 2;
  if (redondeo === 'NINGUNO') return round2(limpio);
  return Math.ceil(limpio);
}

/** Precio que propone la regla. Con el costo igual o menor conserva el vigente. */
export function precioSugerido(regla: ReglaPrecios, costoNuevo: number, costoAnterior: number | null, precioVigente: number): number {
  if (!(precioVigente > 0)) return redondearPrecio(costoNuevo * (1 + regla.margen_inicial), regla.redondeo);
  if (!costoAnterior || costoAnterior <= 0) return precioVigente;
  const diferencia = compararCosto(costoNuevo, costoAnterior).diferencia;
  if (diferencia <= 0) return precioVigente;
  return redondearPrecio(
    regla.conservar === 'PORCENTAJE' ? (costoNuevo * precioVigente) / costoAnterior : precioVigente + diferencia,
    regla.redondeo,
  );
}

/** Precio con un margen elegido a mano, con el redondeo de la sucursal. */
export function precioConMargen(regla: ReglaPrecios, costo: number, margenPorcentaje: number): number {
  return redondearPrecio(costo * (1 + margenPorcentaje / 100), regla.redondeo);
}

/** Margen sobre el costo (en %) que deja un precio. Mismo significado en Precios, Productos y Ventas. */
export function margenDePrecio(costo: number, precio: number): number {
  return costo > 0 ? Math.round(((precio - costo) / costo) * 10000) / 100 : 0;
}

export type TipoCambioCosto = 'nuevo' | 'sube' | 'baja' | 'igual';

export interface CambioCosto {
  tipo: TipoCambioCosto;
  /** En pesos, a centavos; negativa si bajó. */
  diferencia: number;
  /** Porcentaje del costo anterior, siempre positivo. */
  porcentaje: number;
}

/** Compara a centavos: una diferencia menor cuenta como «se mantuvo». */
export function compararCosto(nuevo: number, anterior: number | null | undefined): CambioCosto {
  if (!anterior || anterior <= 0) return { tipo: 'nuevo', diferencia: 0, porcentaje: 0 };
  const diferencia = round2(round2(nuevo) - round2(anterior));
  return {
    tipo: diferencia > 0 ? 'sube' : diferencia < 0 ? 'baja' : 'igual',
    diferencia,
    porcentaje: (Math.abs(diferencia) / anterior) * 100,
  };
}

/** El cambio llega al aviso de la sucursal: hay que confirmar el costo. */
export function pideConfirmar(cambio: CambioCosto, regla: ReglaPrecios): boolean {
  return (cambio.tipo === 'sube' || cambio.tipo === 'baja') && round4(cambio.porcentaje) >= round4(regla.aviso_costo * 100);
}
