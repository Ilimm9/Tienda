import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AnuncioArchivo, FirmaSubida } from '../../shared/archivos/archivos.service';
import { ReglaPrecios } from '../precios/precio-sugerido';
import {
  CatalogOption,
  CompraCreada,
  FamiliaCompra,
  CreatePurchaseRequest,
  EditPurchaseRequest,
  ExportFilter,
  PurchaseView,
  PackagingUnit,
  PurchaseListResponse,
  PurchaseProduct,
  PurchaseProvider,
} from './compras.models';

@Injectable({ providedIn: 'root' })
export class ComprasService {
  private readonly revision = signal(0);
  readonly revisionPendientes = this.revision.asReadonly();
  private readonly http = inject(HttpClient);
  private base(id: string): string {
    return `${environment.apiUrl}/negocios/${id}`;
  }
  list(id: string, branchId: string): Observable<PurchaseListResponse> {
    return this.http.get<PurchaseListResponse>(`${this.base(id)}/compras`, {
      params: { sucursal_id: branchId },
    });
  }
  providers(id: string): Observable<PurchaseProvider[]> {
    return this.http.get<PurchaseProvider[]>(`${this.base(id)}/catalogo/proveedores`);
  }
  /** Cómo sugiere precios la sucursal y desde qué cambio de costo pide confirmar. */
  regla(id: string, sucursal: string): Observable<ReglaPrecios> {
    return this.http.get<ReglaPrecios>(`${this.base(id)}/precios/configuracion/${sucursal}`);
  }
  createProvider(id: string, request: { nombre: string }): Observable<void> {
    return this.http.post<void>(`${this.base(id)}/catalogo/proveedores`, request);
  }
  branches(id: string): Observable<CatalogOption[]> {
    return this.http.get<CatalogOption[]>(`${this.base(id)}/sucursales`);
  }
  units(id: string): Observable<PackagingUnit[]> {
    return this.http.get<PackagingUnit[]>(`${this.base(id)}/catalogo/unidades-medida`);
  }
  products(id: string, providerId: string, sucursal_id: string): Observable<PurchaseProduct[]> {
    return this.http.get<PurchaseProduct[]>(`${this.base(id)}/compras/productos`, {
      params: { proveedor_id: providerId, sucursal_id },
    });
  }
  variantes(id: string, familia: string, sucursal_id: string) {
    return this.http.get<FamiliaCompra>(this.base(id) + '/compras/familias/' + familia + '/variantes', {
      params: { sucursal_id },
    });
  }
  codigoOcupado(id: string, codigo: string) {
    return this.http.get<{ ocupado: boolean }>(this.base(id) + '/compras/codigo-ocupado', { params: { codigo } });
  }
  create(id: string, request: CreatePurchaseRequest): Observable<CompraCreada> {
    return this.http
      .post<CompraCreada>(`${this.base(id)}/compras`, request)
      .pipe(tap(() => this.revision.update((valor) => valor + 1)));
  }
  createUnit(
    id: string,
    request: {
      nombre: string;
      simbolo: string;
      tipo: string;
      factor_a_base: number;
      decimales: number;
    },
  ): Observable<void> {
    return this.http.post<void>(`${this.base(id)}/compras/unidades`, request);
  }
  view(id: string, purchaseId: string): Observable<PurchaseView> {
    return this.http.get<PurchaseView>(`${this.base(id)}/compras/${purchaseId}`);
  }
  edit(id: string, purchaseId: string, request: EditPurchaseRequest): Observable<unknown> {
    return this.http
      .patch(`${this.base(id)}/compras/${purchaseId}`, request)
      .pipe(tap(() => this.revision.update((valor) => valor + 1)));
  }
  suspend(id: string, purchaseId: string, motivo: string): Observable<unknown> {
    return this.http
      .post(`${this.base(id)}/compras/${purchaseId}/suspender`, { motivo })
      .pipe(tap(() => this.revision.update((valor) => valor + 1)));
  }
  reactivate(id: string, purchaseId: string, motivo: string): Observable<unknown> {
    return this.http
      .post(`${this.base(id)}/compras/${purchaseId}/reactivar`, { motivo })
      .pipe(tap(() => this.revision.update((valor) => valor + 1)));
  }
  /** Sin compra es durante la captura; con ella, el servidor exige poder editarla. */
  firmarComprobante(id: string, anuncio: AnuncioArchivo, purchaseId?: string): Observable<{ firmas: FirmaSubida[] }> {
    const ruta = purchaseId ? `compras/${purchaseId}/comprobantes` : 'compras/comprobantes';
    return this.http.post<{ firmas: FirmaSubida[] }>(`${this.base(id)}/${ruta}/firmas`, { archivos: [anuncio] });
  }
  confirmarComprobante(id: string, archivoId: string): Observable<unknown> {
    return this.http.post(`${this.base(id)}/compras/comprobantes/${archivoId}/confirmar`, {});
  }
  agregarComprobante(id: string, purchaseId: string, archivoId: string): Observable<unknown> {
    return this.http.put(`${this.base(id)}/compras/${purchaseId}/comprobantes/${archivoId}`, {});
  }
  quitarComprobante(id: string, purchaseId: string, archivoId: string): Observable<unknown> {
    return this.http.delete(`${this.base(id)}/compras/${purchaseId}/comprobantes/${archivoId}`);
  }
  /** Descarga el .xlsx de compras (hoja 1 y COMPROBACIÓN). */
  exportar(id: string, filtro: ExportFilter): Observable<Blob> {
    let params = new HttpParams()
      .set('sucursal_id', filtro.sucursal_id)
      .set('comprobacion', filtro.comprobacion)
      .set('incluir_suspendidas', filtro.incluir_suspendidas);
    for (const compra of filtro.compra_id ?? []) params = params.append('compra_id', compra);
    for (const key of ['proveedor_id', 'desde', 'hasta'] as const) {
      const value = filtro[key];
      if (value) params = params.set(key, value);
    }
    return this.http.get(`${this.base(id)}/compras/exportar`, { params, responseType: 'blob' });
  }
}

/** Guarda un archivo descargado con un enlace temporal. */
export function guardarArchivo(archivo: Blob, nombre: string): void {
  const url = URL.createObjectURL(archivo);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  URL.revokeObjectURL(url);
}
