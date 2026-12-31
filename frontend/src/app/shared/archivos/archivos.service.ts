import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, Observable, of, shareReplay, throwError } from 'rxjs';

import { environment } from '../../../environments/environment';

/** Lo que el navegador anuncia antes de subir; la firma solo admite ese tipo y ese peso exactos. */
export interface AnuncioArchivo {
  tipo: string;
  tamano: number;
  medida?: number;
}

/** Permiso de 5 minutos para subir un archivo directo al almacén. */
export interface FirmaSubida {
  id: string;
  medida?: number;
  url: string;
  tipo: string;
}

export interface ArchivosDisponibles {
  comprobantes: boolean;
  imagenes: boolean;
}

/** Problema al subir, con un mensaje para la persona y si vale la pena repetir. */
export class ErrorCarga extends Error {
  constructor(
    mensaje: string,
    readonly reintentable = false,
  ) {
    super(mensaje);
  }
}

const SIN_RESPUESTA_MS = 180_000;

@Injectable({ providedIn: 'root' })
export class ArchivosService {
  private readonly http = inject(HttpClient);
  private readonly porNegocio = new Map<string, Observable<ArchivosDisponibles>>();

  /** Si el servidor no tiene almacén configurado, las pantallas ocultan la carga y todo lo demás funciona. */
  disponibles(negocioId: string): Observable<ArchivosDisponibles> {
    let consulta = this.porNegocio.get(negocioId);
    if (!consulta) {
      consulta = this.http.get<ArchivosDisponibles>(`${environment.apiUrl}/negocios/${negocioId}/archivos/disponibles`).pipe(
        catchError((error: unknown) => {
          this.porNegocio.delete(negocioId);
          return throwError(() => error);
        }),
        shareReplay(1),
      );
      this.porNegocio.set(negocioId, consulta);
    }
    return consulta.pipe(catchError(() => of({ comprobantes: false, imagenes: false })));
  }

  /**
   * Sube directo a R2. No usa HttpClient: el interceptor agrega las credenciales de Stockion,
   * que no deben salir hacia otro dominio.
   */
  subir(firma: FirmaSubida, contenido: Blob, alAvanzar?: (fraccion: number) => void, senal?: AbortSignal): Promise<void> {
    return new Promise((resolver, rechazar) => {
      const peticion = new XMLHttpRequest();
      const cancelar = () => peticion.abort();
      const terminar = (error?: Error) => {
        senal?.removeEventListener('abort', cancelar);
        if (error) rechazar(error);
        else resolver();
      };
      if (senal?.aborted) return rechazar(new ErrorCarga('Carga detenida.', true));
      senal?.addEventListener('abort', cancelar);
      peticion.open('PUT', firma.url);
      peticion.setRequestHeader('Content-Type', firma.tipo);
      peticion.timeout = SIN_RESPUESTA_MS;
      peticion.upload.onprogress = (evento) => {
        if (evento.lengthComputable && evento.total) alAvanzar?.(evento.loaded / evento.total);
      };
      peticion.onload = () =>
        terminar(peticion.status >= 200 && peticion.status < 300 ? undefined : new ErrorCarga('No se pudo subir el archivo.', true));
      peticion.onerror = () => terminar(new ErrorCarga('No se pudo subir. Revisa tu conexión.', true));
      peticion.ontimeout = () => terminar(new ErrorCarga('La subida tardó demasiado.', true));
      peticion.onabort = () => terminar(new ErrorCarga('Carga detenida.', true));
      peticion.send(contenido);
    });
  }
}

/** Convierte cualquier falla en un mensaje claro. Sin respuesta del servidor o con error interno se puede repetir. */
export function comoErrorCarga(error: unknown): ErrorCarga {
  if (error instanceof ErrorCarga) return error;
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) return new ErrorCarga('Sin conexión con Stockion.', true);
    const cuerpo = error.error as { mensaje?: string; reintentable?: boolean } | null;
    return new ErrorCarga(cuerpo?.mensaje ?? 'No fue posible subir el archivo.', cuerpo?.reintentable ?? error.status >= 500);
  }
  return new ErrorCarga('No fue posible subir el archivo.', true);
}
