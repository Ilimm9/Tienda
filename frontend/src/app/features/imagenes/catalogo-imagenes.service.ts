import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { FirmaSubida } from '../../shared/archivos/archivos.service';
import { DatosImagen, ImagenPorSubir } from './leer-catalogo';
import { CarpetaImagenes, EstadoImagen, FiltroImagenes, ImagenCatalogo, PaginaImagenes } from './imagenes.models';

export type ResultadoImagen = 'SUBIR' | 'NUEVA' | 'VERSION' | 'IGUAL' | 'ACTUALIZADA' | 'REPETIDA' | 'RECHAZADA';

export interface ImagenPreparada {
  nombre: string;
  resultado: ResultadoImagen;
  mensaje?: string;
  reintentable: boolean;
  id?: string;
  firmas?: FirmaSubida[];
}

export interface AnuncioImagen extends DatosImagen {
  archivos: { tipo: string; tamano: number; medida: number; huella: string }[];
}

export function parametros(filtro: FiltroImagenes): HttpParams {
  let params = new HttpParams().set('pagina', filtro.pagina ?? 1);
  if (filtro.carpeta_id) params = params.set('carpeta_id', filtro.carpeta_id);
  if (filtro.q?.trim()) params = params.set('q', filtro.q.trim());
  if (filtro.estado) params = params.set('estado', filtro.estado);
  if (filtro.sin_codigo) params = params.set('sin_codigo', true);
  return params;
}

/** Administración del catálogo de imágenes de Stockion. */
@Injectable({ providedIn: 'root' })
export class CatalogoImagenesService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/plataforma/imagenes`;

  carpetas(): Observable<{ items: CarpetaImagenes[]; carga_disponible: boolean }> {
    return this.http.get<{ items: CarpetaImagenes[]; carga_disponible: boolean }>(`${this.url}/carpetas`);
  }
  listar(filtro: FiltroImagenes): Observable<PaginaImagenes> {
    return this.http.get<PaginaImagenes>(this.url, { params: parametros(filtro) });
  }
  crearCarpeta(nombre: string, padre_id: string | null): Observable<CarpetaImagenes> {
    return this.http.post<CarpetaImagenes>(`${this.url}/carpetas`, { nombre, padre_id });
  }
  /** `padre_id: null` la lleva al inicio; sin el campo no cambia de lugar. */
  cambiarCarpeta(id: string, cambio: { nombre?: string; padre_id?: string | null }): Observable<CarpetaImagenes> {
    return this.http.patch<CarpetaImagenes>(`${this.url}/carpetas/${id}`, cambio);
  }
  eliminarCarpeta(id: string): Observable<void> {
    return this.http.delete<void>(`${this.url}/carpetas/${id}`);
  }
  editar(id: string, descripcion: string, codigos: string[]): Observable<ImagenCatalogo> {
    return this.http.patch<ImagenCatalogo>(`${this.url}/${id}`, { descripcion, codigos });
  }
  mover(ids: string[], carpeta_id: string | null): Observable<{ cambiadas: number }> {
    return this.http.post<{ cambiadas: number }>(`${this.url}/mover`, { ids, carpeta_id });
  }
  cambiarEstado(ids: string[], estado: EstadoImagen): Observable<{ cambiadas: number }> {
    return this.http.post<{ cambiadas: number }>(`${this.url}/estado`, { ids, estado });
  }
  preparar(imagenes: AnuncioImagen[]): Observable<{ items: ImagenPreparada[] }> {
    return this.http.post<{ items: ImagenPreparada[] }>(`${this.url}/cargas`, { imagenes });
  }
  confirmar(id: string, imagen: ImagenPorSubir, carpeta_id: string | null): Observable<ImagenPreparada> {
    return this.http.post<ImagenPreparada>(`${this.url}/cargas/${id}/confirmar`, { ...imagen.datos, carpeta_id });
  }
}
