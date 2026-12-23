import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ComprasSugeridas, PeriodoTablero, TableroAdministrador, TableroVendedor } from './tablero.models';

@Injectable({ providedIn: 'root' })
export class TableroService {
  private readonly http = inject(HttpClient);

  private base(negocioId: string): string {
    return `${environment.apiUrl}/negocios/${negocioId}/tablero`;
  }

  administrador(negocioId: string, sucursalId: string, periodo: PeriodoTablero): Observable<TableroAdministrador> {
    return this.http.get<TableroAdministrador>(`${this.base(negocioId)}/administrador`, {
      params: { sucursal_id: sucursalId, periodo },
    });
  }

  comprasSugeridas(negocioId: string, sucursalId: string): Observable<ComprasSugeridas> {
    return this.http.get<ComprasSugeridas>(`${this.base(negocioId)}/compras-sugeridas`, {
      params: { sucursal_id: sucursalId },
    });
  }

  vendedor(negocioId: string, sucursalId: string): Observable<TableroVendedor> {
    return this.http.get<TableroVendedor>(`${this.base(negocioId)}/vendedor`, {
      params: { sucursal_id: sucursalId },
    });
  }
}
