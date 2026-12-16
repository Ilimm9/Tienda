import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { aMilesimas, esGranel } from '../../shared/medida';
import { FiltroPeriodo } from '../../shared/ui/periodo/periodo.component';
import {
  LineaVenta,
  ListadoVentas,
  MotivoCancelacion,
  PeriodoVentas,
  RegistrarVentaRequest,
  ReporteVentas,
  ResultadoBusqueda,
  VentaRegistrada,
} from './ventas.models';

@Injectable({ providedIn: 'root' })
export class VentasService {
  private readonly http = inject(HttpClient);
  private readonly storage = typeof localStorage === 'undefined' ? undefined : localStorage;

  private base(id: string): string {
    return `${environment.apiUrl}/negocios/${id}`;
  }

  buscar(negocioId: string, sucursalId: string, q: string): Observable<ResultadoBusqueda> {
    return this.http.get<ResultadoBusqueda>(`${this.base(negocioId)}/ventas/productos`, {
      params: { sucursal_id: sucursalId, q },
    });
  }

  registrar(negocioId: string, request: RegistrarVentaRequest): Observable<VentaRegistrada> {
    return this.http.post<VentaRegistrada>(`${this.base(negocioId)}/ventas`, request);
  }

  listar(negocioId: string, sucursalId: string, periodo: PeriodoVentas): Observable<ListadoVentas> {
    return this.http.get<ListadoVentas>(`${this.base(negocioId)}/ventas`, {
      params: { sucursal_id: sucursalId, periodo },
    });
  }

  /** Sin sucursal incluye todas las que la persona puede ver. */
  reporte(negocioId: string, sucursalId: string, filtro: FiltroPeriodo): Observable<ReporteVentas> {
    return this.http.get<ReporteVentas>(`${this.base(negocioId)}/ventas/reporte`, {
      params: { ...filtro, ...(sucursalId ? { sucursal_id: sucursalId } : {}) },
    });
  }

  exportarReporte(negocioId: string, sucursalId: string, filtro: FiltroPeriodo): Observable<Blob> {
    return this.http.get(`${this.base(negocioId)}/ventas/reporte/exportar`, {
      params: { ...filtro, ...(sucursalId ? { sucursal_id: sucursalId } : {}) },
      responseType: 'blob',
    });
  }

  obtener(negocioId: string, ventaId: string): Observable<VentaRegistrada> {
    return this.http.get<VentaRegistrada>(`${this.base(negocioId)}/ventas/${ventaId}`);
  }

  cancelar(
    negocioId: string,
    ventaId: string,
    motivo: MotivoCancelacion,
    detalle: string,
  ): Observable<VentaRegistrada> {
    return this.http.post<VentaRegistrada>(`${this.base(negocioId)}/ventas/${ventaId}/cancelar`, {
      motivo,
      detalle,
    });
  }

  /** La venta en captura sobrevive a una recarga accidental; se guarda por negocio y sucursal. */
  leerBorrador(negocioId: string, sucursalId: string): LineaVenta[] {
    try {
      const lineas: unknown = JSON.parse(
        this.storage?.getItem(this.claveBorrador(negocioId, sucursalId)) ?? '[]',
      );
      return Array.isArray(lineas) ? lineas.filter(esLineaValida) : [];
    } catch {
      // Sin almacenamiento disponible o con datos dañados se empieza con la lista vacía.
      return [];
    }
  }

  guardarBorrador(negocioId: string, sucursalId: string, lineas: readonly LineaVenta[]): void {
    try {
      const clave = this.claveBorrador(negocioId, sucursalId);
      if (lineas.length) this.storage?.setItem(clave, JSON.stringify(lineas));
      else this.storage?.removeItem(clave);
    } catch {
      // Sin almacenamiento la lista sigue en memoria mientras la pantalla esté abierta.
    }
  }

  private claveBorrador(negocioId: string, sucursalId: string): string {
    return `tienda.venta.borrador.${negocioId}.${sucursalId}`;
  }
}

function esLineaValida(valor: unknown): valor is LineaVenta {
  const linea = valor as LineaVenta;
  return (
    typeof linea?.productoNegocioId === 'string' &&
    typeof linea.nombre === 'string' &&
    Number.isInteger(linea.precioCentavos) &&
    linea.cantidad > 0 &&
    (esGranel(linea.ventaPor)
      ? aMilesimas(linea.cantidad) / 1000 === linea.cantidad && Number.isFinite(linea.existencia)
      : Number.isInteger(linea.cantidad) && Number.isInteger(linea.existencia))
  );
}
