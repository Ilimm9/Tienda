import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { VentaPor } from '../../shared/medida';
import { ReglaPrecios } from './precio-sugerido';

export interface PriceProposal {
  id: string;
  producto_negocio_id: string;
  producto: string;
  piezas_buenas: number | string;
  venta_por?: VentaPor;
  /** Piezas o, a granel, el peso o medida que entró. */
  cantidad_recibida?: number | string;
  costo_capturado: number | string;
  costo_anterior: number | string | null;
  precio_anterior: number | string;
  margen_sugerido: number | string;
  precio_sugerido: number | string;
  /** Precio más bajo que daría la regla cuando el costo baja; solo se ofrece. */
  precio_opcional?: number | string | null;
  /** Otro costo del producto que le gana: gana la recepción más reciente. */
  posterior?: '' | 'VALIDADA' | 'PENDIENTE' | 'MISMO_TICKET';
  compra_id: string;
  tipo_documento: string;
  folio_documento: string;
  proveedor_id: string;
  proveedor: string;
  fecha_documento: string;
  fecha_recepcion: string;
  total_compra: number | string;
  codigo_barras: string | null;
  nota: string;
  impuestos_por_renglon: boolean;
  tasa_ieps: number | string;
  tasa_iva: number | string;
  producto_nuevo: boolean;
}
export interface PriceHistoryItem {
  id: string;
  origen: 'ALTA_INICIAL' | 'COMPRA_AUTORIZADA' | 'AJUSTE_PRECIO_MANUAL' | 'CARGA_MASIVA' | 'VALIDACION_DESHECHA';
  /** Nulo cuando el cambio no tocó el costo. */
  costo_anterior?: number | null;
  costo_nuevo?: number | null;
  precio_anterior?: number | null;
  precio_nuevo?: number | null;
  motivo?: string | null;
  creado_en: string;
  usuario?: string;
  tipo_documento?: string;
  folio_documento?: string;
}
/** SIN_REGISTRO: validado antes de que se guardara el precio que había. SIN_CAMBIO: quedó el mismo precio. REEMPLAZADA: otro precio ocupó su lugar antes de cambiar la etiqueta. */
export type Etiqueta = 'SIN_CAMBIO' | 'PENDIENTE' | 'CAMBIADA' | 'REEMPLAZADA' | 'SIN_REGISTRO';
export interface Validado {
  id: string;
  producto_negocio_id: string;
  producto: string;
  codigo: string;
  venta_por: VentaPor;
  compra_id: string;
  tipo_documento: string;
  folio_documento: string;
  proveedor: string;
  costo: number;
  costo_anterior: number | null;
  precio: number;
  precio_anterior: number | null;
  /** El precio de hoy: pudo cambiar después de validar. */
  precio_vigente: number;
  /** Ya se había validado una compra más reciente: lo vigente no cambió. */
  sin_efecto: boolean;
  motivo: string | null;
  usuario: string;
  validado_en: string | null;
  etiqueta: Etiqueta;
  etiqueta_en: string | null;
  etiqueta_por: string;
}
export interface PaginaValidados {
  items: Validado[];
  total: number;
  /** Lo que pasa el filtro sin contar «Etiqueta pendiente». */
  todos: number;
  pagina: number;
  por_pagina: number;
  /** Todas las etiquetas pendientes del filtro, también las de otras páginas. */
  pendientes: string[];
  proveedores: { id: string; nombre: string }[];
}
export interface FiltroValidados extends FiltroPendientes {
  etiqueta?: 'pendiente';
  pagina?: number;
}
/** Lo que pasaría al deshacer; `impedimento` vacío si se puede. */
export interface VistaDeshacer {
  producto: string;
  impedimento: string;
  costo: number;
  costo_anterior: number;
  precio: number;
  precio_anterior: number;
  solo_reabre: boolean;
  otros_validados: number;
  etiqueta_cambiada: boolean;
}
export interface FiltroPendientes { q?: string; proveedor_id?: string; desde?: string; hasta?: string; }
/** `costo` es el que se vio en pantalla: el servidor usa el suyo y avisa si cambió. */
export interface Autorizacion {
  costo: number;
  precio_venta: number;
  /** Acepta vender por debajo del costo; exige `motivo`, que queda en el historial. */
  confirmar_bajo_costo?: true;
  motivo?: string;
  /** El cambio de costo llega al aviso de Configuración > Precios y es correcto. */
  confirmar_costo?: true;
}

@Injectable({ providedIn: 'root' })
export class PreciosService {
  private readonly revision = signal(0);
  readonly revisionPendientes = this.revision.asReadonly();
  private readonly http = inject(HttpClient);
  private base(businessId: string) { return `${environment.apiUrl}/negocios/${businessId}/precios`; }
  private parametros(branchId: string, filtro: FiltroValidados): HttpParams {
    let params = new HttpParams().set('sucursal_id', branchId);
    for (const [key, value] of Object.entries(filtro)) if (value) params = params.set(key, value);
    return params;
  }
  pending(businessId: string, branchId: string, filtro: FiltroPendientes = {}): Observable<{ items: PriceProposal[]; regla?: ReglaPrecios; validados?: number }> {
    return this.http.get<{ items: PriceProposal[]; regla?: ReglaPrecios; validados?: number }>(`${this.base(businessId)}/propuestas`, { params: this.parametros(branchId, filtro) });
  }
  validated(businessId: string, branchId: string, filtro: FiltroValidados = {}): Observable<PaginaValidados> {
    return this.http.get<PaginaValidados>(`${this.base(businessId)}/validados`, { params: this.parametros(branchId, filtro) });
  }
  /** Excel con todas las etiquetas pendientes del filtro. */
  exportLabels(businessId: string, branchId: string, filtro: FiltroPendientes = {}): Observable<Blob> {
    return this.http.get(`${this.base(businessId)}/validados/etiquetas/exportar`, { params: this.parametros(branchId, filtro), responseType: 'blob' });
  }
  /** Marca o desmarca todas o ninguna. */
  markLabels(businessId: string, propuestas: string[], cambiada: boolean): Observable<unknown> {
    return this.http.patch(`${this.base(businessId)}/validados/etiquetas`, { propuestas, cambiada });
  }
  reviewUndo(businessId: string, id: string): Observable<VistaDeshacer> {
    return this.http.get<VistaDeshacer>(`${this.base(businessId)}/propuestas/${id}/deshacer`);
  }
  undo(businessId: string, id: string, motivo: string): Observable<unknown> {
    return this.http.post(`${this.base(businessId)}/propuestas/${id}/deshacer`, { motivo }).pipe(
      tap(() => this.revision.update(valor => valor + 1)),
    );
  }
  authorize(businessId: string, id: string, value: Autorizacion): Observable<unknown> {
    return this.http.patch(`${this.base(businessId)}/propuestas/${id}/autorizar`, value).pipe(
      tap(() => this.revision.update(valor => valor + 1)),
    );
  }
  /** Valida varios renglones de un ticket en una sola transacción. */
  authorizePurchase(businessId: string, purchaseId: string, renglones: (Autorizacion & { propuesta_id: string })[]): Observable<unknown> {
    return this.http.patch(`${this.base(businessId)}/compras/${purchaseId}/autorizar`, { renglones }).pipe(
      tap(() => this.revision.update(valor => valor + 1)),
    );
  }
  /** Valida renglones de varios tickets en una petición, en orden de recepción: todos o ninguno. */
  authorizeSelection(businessId: string, renglones: (Autorizacion & { propuesta_id: string })[]): Observable<unknown> {
    return this.http.patch(`${this.base(businessId)}/seleccion/autorizar`, { renglones }).pipe(
      tap(() => this.revision.update(valor => valor + 1)),
    );
  }
  regla(businessId: string, branchId: string): Observable<ReglaPrecios> {
    return this.http.get<ReglaPrecios>(`${this.base(businessId)}/configuracion/${branchId}`);
  }
  guardarRegla(businessId: string, branchId: string, regla: ReglaPrecios): Observable<ReglaPrecios> {
    return this.http.put<ReglaPrecios>(`${this.base(businessId)}/configuracion/${branchId}`, regla);
  }
  history(businessId: string, branchId: string, productId: string): Observable<{items: PriceHistoryItem[]}> { return this.http.get<{items: PriceHistoryItem[]}>(`${this.base(businessId)}/historial`, { params: { sucursal_id: branchId, producto_negocio_id: productId } }); }
  adjust(businessId: string, productId: string, value: {sucursal_id: string; precio_venta: number; motivo: string}): Observable<PriceHistoryItem> { return this.http.patch<PriceHistoryItem>(`${this.base(businessId)}/productos/${productId}`, value); }
}
