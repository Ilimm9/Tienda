import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { VentaPor } from '../../shared/medida';
import { FiltroPeriodo } from '../../shared/ui/periodo/periodo.component';

export type MotivoMerma = 'CADUCO' | 'DANADO' | 'DIFERENCIA_PESO' | 'OTRO';

export const MOTIVOS_MERMA: readonly { valor: MotivoMerma; texto: string }[] = [
  { valor: 'CADUCO', texto: 'Se echó a perder' },
  { valor: 'DANADO', texto: 'Se dañó' },
  { valor: 'DIFERENCIA_PESO', texto: 'Diferencia de peso' },
  { valor: 'OTRO', texto: 'Otro' },
];

/** Lo que se va a descontar: un producto simple o una de sus variantes. */
export interface ProductoMerma {
  id: string;
  varianteId: string | null;
  nombre: string;
  ventaPor: VentaPor;
  existencia: number;
}

export interface RegistrarMermaRequest {
  sucursal_id: string;
  variante_id: string | null;
  cantidad: number;
  motivo: MotivoMerma;
  detalle: string;
}

export interface Merma {
  id: string;
  producto: string;
  venta_por: VentaPor;
  cantidad: number;
  motivo: string;
  usuario: string;
  creado_en: string;
  /** Solo con permiso de ver costos y si el producto tenía costo. */
  perdido?: number;
}

export interface ListadoMermas {
  items: Merma[];
  perdido?: number;
  sin_costo: number;
}

@Injectable({ providedIn: 'root' })
export class MermasService {
  private readonly http = inject(HttpClient);

  registrar(negocioId: string, productoId: string, request: RegistrarMermaRequest): Observable<void> {
    return this.http.post<void>(
      `${environment.apiUrl}/negocios/${negocioId}/catalogo/productos/${productoId}/merma`,
      request,
    );
  }

  listar(negocioId: string, sucursalId: string, filtro: FiltroPeriodo): Observable<ListadoMermas> {
    return this.http.get<ListadoMermas>(`${environment.apiUrl}/negocios/${negocioId}/inventario/mermas`, {
      params: { ...filtro, sucursal_id: sucursalId },
    });
  }
}
