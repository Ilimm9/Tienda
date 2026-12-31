import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { AnuncioArchivo, FirmaSubida } from '../../shared/archivos/archivos.service';
import { parametros } from './catalogo-imagenes.service';
import { CarpetaImagenes, FiltroImagenes, ImagenElegida, ImagenSugerida, PaginaImagenes, VistaAsignacion } from './imagenes.models';

/** Lo que un negocio puede hacer con imágenes: elegir publicadas, subir las suyas y asignar por código. */
@Injectable({ providedIn: 'root' })
export class ImagenesProductoService {
  private readonly http = inject(HttpClient);
  private base(negocioId: string): string {
    return `${environment.apiUrl}/negocios/${negocioId}/catalogo/imagenes`;
  }

  listar(negocioId: string, filtro: FiltroImagenes): Observable<PaginaImagenes> {
    return this.http.get<PaginaImagenes>(this.base(negocioId), { params: parametros(filtro) });
  }
  carpetas(negocioId: string): Observable<CarpetaImagenes[]> {
    return this.http.get<{ items: CarpetaImagenes[] }>(`${this.base(negocioId)}/carpetas`).pipe(map(({ items }) => items));
  }
  porCodigo(negocioId: string, codigo: string): Observable<ImagenSugerida | null> {
    return this.http.get<{ imagen: ImagenSugerida | null }>(`${this.base(negocioId)}/por-codigo/${codigo}`).pipe(map(({ imagen }) => imagen));
  }
  firmar(negocioId: string, archivos: AnuncioArchivo[]): Observable<{ firmas: FirmaSubida[] }> {
    return this.http.post<{ firmas: FirmaSubida[] }>(`${this.base(negocioId)}/firmas`, { archivos });
  }
  confirmar(negocioId: string, id: string): Observable<ImagenElegida> {
    return this.http.post<ImagenElegida>(`${this.base(negocioId)}/${id}/confirmar`, {});
  }
  vistaPrevia(negocioId: string): Observable<VistaAsignacion> {
    return this.http.get<VistaAsignacion>(`${this.base(negocioId)}/asignacion`);
  }
  asignar(negocioId: string, asignaciones: { producto_id: string; imagen_id: string }[]): Observable<{ asignadas: number }> {
    return this.http.post<{ asignadas: number }>(`${this.base(negocioId)}/asignacion`, { asignaciones });
  }
}
