import { VentaPor } from '../../shared/medida';
import { compararCosto, pideConfirmar, ReglaPrecios } from './precio-sugerido';
import { PriceProposal } from './precios.service';

/** Renglón de Validar costos con los importes ya numéricos y lo que la sucursal edita. */
export interface Renglon {
  id: string;
  compraId: string;
  productoId: string;
  producto: string;
  codigo: string;
  nota: string;
  nuevo: boolean;
  ventaPor: VentaPor;
  /** Piezas o, a granel, el peso o medida que entró. */
  piezas: number;
  costo: number;
  costoAnterior: number | null;
  /** 0 si el producto aún no tiene precio en la sucursal. */
  precioAnterior: number;
  sugerido: number;
  /** Precio más bajo que se ofrece cuando el costo baja. */
  opcional: number | null;
  posterior: NonNullable<PriceProposal['posterior']>;
  /** Nulos mientras el campo está vacío. */
  margen: number | null;
  precio: number | null;
}

export interface Ticket {
  compraId: string;
  documento: string;
  proveedorId: string;
  proveedor: string;
  impuestos: string;
  fechaRecepcion: string;
  total: number;
  renglones: Renglon[];
}

/** Ya se validó una recepción más reciente: el precio de este renglón no se aplica ni se revisa. */
export function esFijo(r: Renglon): boolean {
  return r.posterior === 'VALIDADA';
}

export function sinPrecio(r: Renglon): boolean {
  return !esFijo(r) && !((r.precio ?? 0) >= 0.005);
}

export function bajoCosto(r: Renglon): boolean {
  return !esFijo(r) && !sinPrecio(r) && Math.round(r.precio! * 100) / 100 < r.costo;
}

/** El costo cambió tanto como el aviso de la sucursal, al subir o al bajar. */
export function costoPorConfirmar(r: Renglon, regla: ReglaPrecios): boolean {
  return !esFijo(r) && pideConfirmar(compararCosto(r.costo, r.costoAnterior), regla);
}

/** Lo que obliga a abrir «Revisa antes de validar». El servidor aplica las mismas reglas. */
export function pideRevision(r: Renglon, regla: ReglaPrecios): boolean {
  return sinPrecio(r) || bajoCosto(r) || costoPorConfirmar(r, regla);
}

/** Mismo costo, con precio sin cambiar y sin otra compra que le gane. */
export function sinCambios(r: Renglon): boolean {
  return (
    compararCosto(r.costo, r.costoAnterior).tipo === 'igual' && r.precioAnterior > 0 && r.precio === r.precioAnterior && r.posterior === ''
  );
}

/** «Subió $0.86 (5.9 %)», «Bajó…», «Sin cambio» o «Primer costo». */
export function textoCambio(r: Renglon): string {
  const cambio = compararCosto(r.costo, r.costoAnterior);
  const detalle = `$${Math.abs(cambio.diferencia).toFixed(2)} (${cambio.porcentaje.toFixed(1)} %)`;
  return { nuevo: 'Primer costo', igual: 'Sin cambio', sube: `Subió ${detalle}`, baja: `Bajó ${detalle}` }[cambio.tipo];
}
