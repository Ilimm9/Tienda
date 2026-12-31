import { ImagenElegida, ImagenSugerida } from '../imagenes/imagenes.models';
import { VentaPor } from '../../shared/medida';

export type ProductStatus = 'En stock' | 'Agotado' | 'Bajo stock';

export interface ProductRow {
  id: string;
  nombre: string;
  imagen_url: string | null;
  /** Versión de 88 px; las consultas externas no la tienen. */
  miniatura_url?: string | null;
  imagen_origen?: 'CATALOGO' | 'PROPIA' | null;
  sku: string | null;
  /** A granel el precio y el stock son por kg, L o m. */
  venta_por?: VentaPor;
  precio: number;
  stock: number;
  categoria: string | null;
  categoria_id: string | null;
  marca: string | null;
  marca_id: string | null;
  proveedor: string | null;
  proveedor_id: string | null;
  descripcion: string | null;
  presentacion: string | null;
  contenido: number | null;
  unidad_contenido: string | null;
  unidad_medida: string | null;
  unidad_medida_id: string | null;
  codigo_barras: string | null;
  inventario: ProductBranchStock[];
  estado: ProductStatus;
  variantes: ProductVariantRow[];
}

export interface ProductVariantAttribute {
  nombre: string;
  valor: string;
}

export interface ProductVariantRow {
  id: string;
  sku: string | null;
  precio: number;
  stock: number;
  codigo_barras: string | null;
  atributos: ProductVariantAttribute[];
  inventario?: ProductBranchStock[];
}

export interface UpdateProductVariantRequest {
  id: string | null;
  atributos: ProductVariantAttribute[];
  precio_venta: number;
  codigo_barras: string | null;
}

export interface CreateProductVariantRequest {
  atributos: ProductVariantAttribute[];
  sku_interno: string;
  generar_sku_interno: boolean;
  precio_venta: number;
  stock_inicial: number;
  codigo_barras: string | null;
}

export interface ProductBranchStock {
  sucursal_id: string;
  sucursal: string;
  stock: number;
}

export interface ProductListResponse {
  items: ProductRow[];
  total: number;
}

export interface CatalogOption {
  id: string;
  nombre: string;
}

export interface UnitOption extends CatalogOption {
  simbolo: string;
}

export interface CreateUnitRequest {
  nombre: string;
  simbolo: string;
  tipo: string;
  factor_a_base: number;
  permite_fraccion: boolean;
  decimales: number;
}

export interface CreateProductRequest {
  /** Sin él, un producto nuevo es por pieza y uno existente no cambia. */
  venta_por?: VentaPor;
  nombre: string;
  sku_interno: string;
  generar_sku_interno: boolean;
  marca_id: string | null;
  proveedor_id: string | null;
  categoria_id: string | null;
  sucursal_id: string;
  descripcion: string | null;
  contenido: number | null;
  unidad_contenido: string | null;
  unidad_medida_id?: string | null;
  presentacion: string | null;
  precio_venta: number;
  costo_proveedor: number;
  stock_inicial: number;
  codigo_barras: string | null;
  imagen_url: string | null;
  /** Solo si la persona o el catálogo pusieron una imagen distinta. */
  imagen?: Pick<ImagenElegida, 'origen' | 'id'>;
  variantes?: CreateProductVariantRequest[];
}

export interface UpdateProductRequest {
  /** Sin él, un producto nuevo es por pieza y uno existente no cambia. */
  venta_por?: VentaPor;
  nombre: string;
  marca_id: string | null;
  proveedor_id: string | null;
  categoria_id: string | null;
  descripcion: string | null;
  contenido: number | null;
  unidad_contenido: string | null;
  unidad_medida_id?: string | null;
  presentacion: string | null;
  precio_venta: number;
  /** Sucursal activa donde aplica el precio de venta. */
  sucursal_id: string;
  /** Opcional; si falta, el historial guarda «Edición del producto». */
  motivo_precio?: string;
  codigo_barras: string | null;
  imagen_url: string | null;
  /** Solo si la persona o el catálogo pusieron una imagen distinta. */
  imagen?: Pick<ImagenElegida, 'origen' | 'id'>;
  variantes: UpdateProductVariantRequest[];
}

export interface AdjustInventoryRequest {
  sucursal_id: string;
  variante_id?: string | null;
  stock: number;
}

export interface ProductLookup {
  codigo_barras: string;
  nombre: string | null;
  descripcion: string | null;
  marca: string | null;
  categoria: string | null;
  precio_sugerido: number | null;
  contenido: number | null;
  unidad_contenido: string | null;
  imagen_url: string | null;
  imagen_catalogo?: ImagenSugerida | null;
  fuentes: string[];
}

export interface ProductImportIssue {
  fila: number;
  nombre?: string;
  campo?: string;
  motivo: string;
}

export interface ProductImportResult {
  procesadas: number;
  creadas: number;
  omitidas: number;
  invalidas: number;
  skus_generados: number;
  productos_simples_creados: number;
  productos_base_creados: number;
  productos_base_reutilizados: number;
  variantes_creadas: number;
  costos_faltantes: number;
  /** Surtido por sucursal (28): productos existentes agregados a la sucursal o actualizados. */
  agregadas_sucursal?: number;
  actualizadas?: number;
  errores: ProductImportIssue[];
  advertencias: ProductImportIssue[];
}

export interface ProductImportPreview extends ProductImportResult {
  insertables: number;
  catalogos_nuevos: ProductImportCatalogProposal[];
  filas_correctas: ProductImportValidRow[];
  filas_agregar_sucursal?: ProductImportValidRow[];
  filas_actualizar?: ProductImportValidRow[];
}

/** Producto del negocio que aún no está en la sucursal (28). */
export interface BranchCatalogProduct {
  id: string;
  nombre: string;
  presentacion: string | null;
  sku: string | null;
  codigo_barras: string | null;
  categoria: string | null;
  variantes_faltantes: number;
}

export interface AddProductToBranchRequest {
  sucursal_id: string;
  precio_venta: number;
  costo: number;
  stock_inicial: number;
}

export interface ProductImportValidRow {
  fila: number;
  nombre: string;
  categoria: string;
  precio_venta: number;
  costo: number;
  stock_inicial: number;
}

export interface ProductImportCatalogProposal {
  tipo: string;
  nombre: string;
  productos: number;
}

export interface ProductImportJob {
  id: string;
  estado: 'pendiente' | 'procesando' | 'completada' | 'fallida';
  etapa: string;
  porcentaje: number;
  mensaje_error: string | null;
  resultado: ProductImportResult | null;
}
