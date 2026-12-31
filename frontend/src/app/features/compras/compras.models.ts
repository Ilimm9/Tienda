import { VentaPor } from '../../shared/medida';

export interface CatalogOption {
  id: string;
  nombre: string;
}
/** Cómo vienen los impuestos en sus tickets, según la última compra; null si aún no se sabe. */
export interface PurchaseProvider extends CatalogOption {
  iva_incluido?: boolean | null;
  ieps_incluido?: boolean | null;
}
export interface PurchaseProduct {
  id: string;
  nombre: string;
  sku: string | null;
  codigo_barras: string | null;
  venta_por?: VentaPor;
  familia_producto_id?: string | null;
  familia_nombre?: string;
  costo_vigente?: number | null;
  del_proveedor: boolean;
  /** Tasas recordadas del producto (fracción); null si nunca se capturaron. */
  tasa_ieps?: number | null;
  tasa_iva?: number | null;
  /** Refresco: el IEPS por litro ya va en el importe. */
  ieps_cuota?: boolean;
  precio_venta?: number | null;
  /** Fracción sobre el costo. */
  margen?: number | null;
}
export interface PurchaseProductGroup {
  label: string;
  items: PurchaseProduct[];
}
export interface PackagingUnit extends CatalogOption {
  tipo: string;
  factor_a_base: number;
}
export interface PurchaseDetail {
  /** Solo con producto nuevo. */
  venta_por?: VentaPor;
  /** Peso o medida real que entró; solo a granel. */
  cantidad_recibida?: number;
  reparto?: ParteCompra[];
  producto_negocio_id: string;
  unidad_medida_id: string;
  cantidad_empaques: number;
  importe_renglon?: number | null;
  costo_empaque: number;
  descuento: number;
  piezas_danadas: number;
  piezas_faltantes: number;
  numero_lote: string | null;
  fecha_caducidad: string | null;
  producto_nuevo: boolean;
  nombre_producto_nuevo: string;
  codigo_barras_nuevo: string;
  /** Fracción: 0.08 = 8 %. */
  tasa_ieps: number;
  tasa_iva: number;
  ieps_cuota: boolean;
}
/** «Sin comprobante» es una compra sin papel (mercado): el sistema asigna el folio y no lleva impuestos. */
export type TipoDocumento = 'TICKET' | 'FACTURA' | 'SIN_COMPROBANTE';
export const TIPOS_DOCUMENTO: { valor: TipoDocumento; texto: string }[] = [
  { valor: 'TICKET', texto: 'Ticket' },
  { valor: 'FACTURA', texto: 'Factura' },
  { valor: 'SIN_COMPROBANTE', texto: 'Sin comprobante' },
];
export const esSinComprobante = (tipo: string): boolean => tipo === 'SIN_COMPROBANTE';
export const textoTipoDocumento = (tipo: string): string =>
  TIPOS_DOCUMENTO.find((t) => t.valor === tipo)?.texto ?? 'Ticket';
/** «Ticket A1», «Sin comprobante SC-000001». */
export const textoDocumento = (compra: { tipo_documento: string; folio_documento: string }): string =>
  `${textoTipoDocumento(compra.tipo_documento)} ${compra.folio_documento}`;
/** Cómo se llama el total según el documento. */
export const textoTotalDocumento = (tipo: string): string =>
  esSinComprobante(tipo) ? 'Total pagado' : tipo === 'FACTURA' ? 'Total de la factura' : 'Total del ticket';

export interface CreatePurchaseRequest {
  /** El impuesto ya viene en los importes; si no, se suma al final. */
  iva_incluido: boolean;
  ieps_incluido: boolean;
  total_documento: number;
  proveedor_id: string;
  sucursal_id: string;
  tipo_documento: TipoDocumento;
  folio_documento: string;
  numero_cuenta: string | null;
  fecha_documento: string;
  fecha_recepcion: string;
  forma_pago: string;
  incluye_ieps: boolean;
  ieps: number;
  incluye_iva: boolean;
  /** Importe de IEPS del ticket; la diferencia se reparte entre los productos con IEPS. */
  ieps_ajustado: number | null;
  observaciones: string | null;
  detalles: PurchaseDetail[];
  /** Archivos ya subidos durante la captura. */
  comprobantes?: string[];
}
export interface PurchaseRow {
  iva_incluido?: boolean;
  ieps_incluido?: boolean;
  id: string;
  proveedor_id: string;
  sucursal_id: string;
  tipo_documento: string;
  folio_documento: string;
  fecha_documento?: string;
  fecha_recepcion: string;
  forma_pago: string;
  total_documento?: number | null;
  importe_pagado: number;
  total: number;
  subtotal?: number;
  ieps?: number;
  iva?: number;
  numero_cuenta?: string | null;
  observaciones?: string | null;
  /** ACTIVA | SUSPENDIDA. */
  estado?: string;
  motivo_suspension?: string | null;
  suspendido_en?: string | null;
  proveedor?: string;
  productos?: number;
  piezas?: number;
  costos_pendientes?: number;
  costos_validados?: number;
  costos_cancelados?: number;
  /** Cuántos comprobantes tiene; solo en la lista. */
  comprobantes?: number;
}
/** Fotos o PDF que admite cada compra. */
export const MAXIMO_COMPROBANTES = 5;
export interface Comprobante {
  id: string;
  tipo: string;
  tamano: number;
  creado_en: string;
}
export interface CompraCreada {
  id: string;
  /** La compra quedó guardada, pero sus archivos no se unieron. */
  comprobantes_sin_guardar?: boolean;
}
/** Filtro del Excel: compras elegidas o proveedor y fechas de recepción. */
export interface ExportFilter {
  sucursal_id: string;
  compra_id?: string[];
  proveedor_id?: string;
  desde?: string;
  hasta?: string;
  comprobacion: boolean;
  incluir_suspendidas: boolean;
}
export interface PurchaseListResponse {
  items: PurchaseRow[];
  total: number;
}

/** Renglón del detalle de una compra. */
export interface PurchaseViewRow {
  venta_por?: VentaPor;
  /** Peso o medida recibida; solo a granel, donde `piezas_buenas` son los empaques. */
  cantidad_recibida?: number;
  caja_surtida_id?: string | null;
  caja_empaques?: number | null;
  caja_piezas_por_empaque?: number | null;
  caja_subtotal?: number | null;
  producto_nuevo?: boolean;
  id: string;
  producto_negocio_id: string;
  unidad_medida_id: string;
  producto: string;
  unidad: string;
  cantidad_empaques: number;
  piezas_por_empaque: number;
  total_piezas: number;
  piezas_buenas: number;
  piezas_danadas: number;
  piezas_faltantes: number;
  importe_renglon?: number | null;
  costo_empaque: number;
  descuento: number;
  subtotal: number;
  ieps: number;
  iva: number;
  tasa_ieps: number;
  tasa_iva: number;
  ieps_cuota?: boolean;
  impuestos_por_renglon: boolean;
  numero_lote: string | null;
  fecha_caducidad: string | null;
  costo_final: number;
  /** PENDIENTE | AUTORIZADA | CANCELADA | ''. */
  estado_costo: string;
}
export interface PurchaseView extends Omit<PurchaseRow, 'comprobantes'> {
  comprobantes?: Comprobante[];
  fecha_documento: string;
  subtotal: number;
  ieps: number;
  iva: number;
  renglones: PurchaseViewRow[];
}
export interface EditPurchaseDetail {
  ieps_cuota?: boolean;
  cantidad_recibida?: number;
  por_precio_empaque?: boolean;
  id?: string;
  quitar?: boolean;
  producto_negocio_id: string;
  unidad_medida_id: string;
  cantidad_empaques: number;
  importe_renglon?: number | null;
  costo_empaque: number;
  descuento: number;
  piezas_danadas: number;
  piezas_faltantes: number;
  numero_lote: string | null;
  fecha_caducidad: string | null;
  producto_nuevo: boolean;
  nombre_producto_nuevo: string;
  codigo_barras_nuevo: string;
  tasa_ieps: number;
  tasa_iva: number;
}
export interface EditPurchaseRequest {
  /** Solo con `detalles`. Sin ellos la compra conserva los suyos. */
  iva_incluido?: boolean;
  ieps_incluido?: boolean;
  total_documento?: number | null;
  tipo_documento: string;
  folio_documento: string;
  numero_cuenta: string | null;
  fecha_documento: string;
  fecha_recepcion: string;
  forma_pago: string;
  observaciones: string | null;
  motivo: string | null;
  detalles?: EditPurchaseDetail[];
}

export interface AtributoCompra {
  nombre: string;
  valor: string;
}
export interface VarianteFamilia {
  producto_negocio_id: string;
  nombre: string;
  atributos: AtributoCompra[];
  codigo_barras: string | null;
  costo_vigente: number | null;
  precio_venta: number | null;
}
export interface FamiliaCompra {
  familia: CatalogOption;
  atributos: string[];
  precio_referencia: number;
  variantes: VarianteFamilia[];
}
export interface ParteCompra {
  producto_negocio_id: string;
  piezas: number;
  variante_nueva?: { atributos: AtributoCompra[]; codigo_barras: string | null; precio_venta: number };
}

/** Compra preparada desde «Qué comprar»: abre Registrar compra con estos productos, sin guardar nada. */
export interface CompraPreparada {
  proveedor_id: string | null;
  renglones: { producto_negocio_id: string; nombre: string; venta_por: VentaPor; cantidad: number }[];
}
export const ESTADO_COMPRA_PREPARADA = 'compraPreparada';
