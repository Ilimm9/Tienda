import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { VentaPor } from '../../shared/medida';
import { FiltroPeriodo } from '../../shared/ui/periodo/periodo.component';

export interface CambioBitacora {
  campo: string;
  antes: string;
  despues: string;
}

export interface AccionBitacora {
  id: string;
  creado_en: string;
  grupo: string;
  accion: string;
  usuario: string;
  sucursal: string;
  /** Lo afectado: folio, producto, caja o persona. */
  referencia: string;
  detalle: string;
  /** Falta cuando la acción no tiene importe o quien consulta no puede ver costos. */
  importe?: number;
  /** Positiva si sobró dinero al cerrar la caja, negativa si faltó. */
  diferencia?: number;
  cantidad?: number;
  venta_por?: VentaPor;
  venta_id?: string;
  revisar: boolean;
  cambios: CambioBitacora[];
}

export interface PersonaBitacora {
  id: string;
  nombre: string;
}

export interface ListadoBitacora {
  items: AccionBitacora[];
  /** Solo llega en la primera página. */
  personas: PersonaBitacora[];
  siguiente?: string;
}

export interface FiltroBitacora {
  periodo: FiltroPeriodo;
  sucursalId: string;
  grupo: string;
  usuarioId: string;
  revisar: boolean;
}

@Injectable({ providedIn: 'root' })
export class BitacoraService {
  private readonly http = inject(HttpClient);

  listar(negocioId: string, filtro: FiltroBitacora, cursor = ''): Observable<ListadoBitacora> {
    return this.http.get<ListadoBitacora>(`${environment.apiUrl}/negocios/${negocioId}/bitacora`, {
      params: {
        ...filtro.periodo,
        ...(filtro.sucursalId && { sucursal_id: filtro.sucursalId }),
        ...(filtro.grupo && { grupo: filtro.grupo }),
        ...(filtro.usuarioId && { usuario_id: filtro.usuarioId }),
        ...(filtro.revisar && { revisar: true }),
        ...(cursor && { cursor }),
      },
    });
  }
}
