import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { FiltroPeriodo } from '../../shared/ui/periodo/periodo.component';
import { Caja, CajasAbiertas, GuardarCaja, PersonaCaja, SesionCaja } from './caja.models';

@Injectable({ providedIn: 'root' })
export class CajaService {
  private readonly http = inject(HttpClient);

  private base(negocioId: string): string {
    return `${environment.apiUrl}/negocios/${negocioId}/cajas`;
  }

  /** Sin sucursal trae las de todas las sucursales de la persona. */
  cajas(negocioId: string, sucursalId?: string): Observable<{ items: Caja[]; personas: PersonaCaja[] }> {
    return this.http.get<{ items: Caja[]; personas: PersonaCaja[] }>(this.base(negocioId), {
      params: sucursalId ? { sucursal_id: sucursalId } : {},
    });
  }

  crear(negocioId: string, caja: GuardarCaja): Observable<Caja> {
    return this.http.post<Caja>(this.base(negocioId), caja);
  }

  actualizar(negocioId: string, cajaId: string, caja: GuardarCaja): Observable<Caja> {
    return this.http.patch<Caja>(`${this.base(negocioId)}/${cajaId}`, caja);
  }

  abiertas(negocioId: string, sucursalId: string): Observable<CajasAbiertas> {
    return this.http.get<CajasAbiertas>(`${this.base(negocioId)}/sesiones`, {
      params: { sucursal_id: sucursalId },
    });
  }

  /** Sin `cajaId` usa la única caja de la sucursal o crea la primera. */
  abrir(negocioId: string, sucursalId: string, cajaId: string | undefined, fondo: string): Observable<SesionCaja> {
    return this.http.post<SesionCaja>(`${this.base(negocioId)}/sesiones`, {
      sucursal_id: sucursalId,
      caja_id: cajaId,
      fondo,
    });
  }

  mover(negocioId: string, sesionId: string, tipo: 'ENTRADA' | 'RETIRO', importe: string, motivo: string): Observable<SesionCaja> {
    return this.http.post<SesionCaja>(`${this.base(negocioId)}/sesiones/${sesionId}/movimientos`, {
      tipo,
      importe,
      motivo,
    });
  }

  abrirCajon(negocioId: string, sesionId: string, motivo: string): Observable<void> {
    return this.http.post<void>(`${this.base(negocioId)}/sesiones/${sesionId}/abrir-cajon`, { motivo });
  }

  cerrar(negocioId: string, sesionId: string, contado: string, nota: string): Observable<SesionCaja> {
    return this.http.post<SesionCaja>(`${this.base(negocioId)}/sesiones/${sesionId}/cerrar`, { contado, nota });
  }

  cortes(negocioId: string, sucursalId: string, filtro: FiltroPeriodo): Observable<{ items: SesionCaja[] }> {
    return this.http.get<{ items: SesionCaja[] }>(`${this.base(negocioId)}/cortes`, {
      params: { ...filtro, sucursal_id: sucursalId },
    });
  }

  exportarCortes(negocioId: string, sucursalId: string, filtro: FiltroPeriodo): Observable<Blob> {
    return this.http.get(`${this.base(negocioId)}/cortes/exportar`, {
      params: { ...filtro, sucursal_id: sucursalId },
      responseType: 'blob',
    });
  }
}
