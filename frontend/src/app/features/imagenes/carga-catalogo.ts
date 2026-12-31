import { computed, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { ArchivosService, comoErrorCarga, ErrorCarga, FirmaSubida } from '../../shared/archivos/archivos.service';
import { AnuncioImagen, CatalogoImagenesService, ImagenPreparada, ResultadoImagen } from './catalogo-imagenes.service';
import { ImagenPorSubir, LecturaCatalogo } from './leer-catalogo';

/** 16 imágenes por petición: 48 firmas, que vencen en 5 minutos. */
const POR_LOTE = 16;
const A_LA_VEZ = 5;

export interface FallaCarga {
  nombre: string;
  mensaje: string;
  /** Se conserva para «Reintentar fallidas»; sin ella la imagen debe corregirse. */
  imagen?: ImagenPorSubir;
}

export interface ResumenCarga {
  nuevas: number;
  versiones: number;
  actualizadas: number;
  iguales: number;
  repetidas: number;
}

const CONTADOR: Partial<Record<ResultadoImagen, keyof ResumenCarga>> = {
  NUEVA: 'nuevas',
  VERSION: 'versiones',
  ACTUALIZADA: 'actualizadas',
  IGUAL: 'iguales',
  REPETIDA: 'repetidas',
};
const VACIO: ResumenCarga = { nuevas: 0, versiones: 0, actualizadas: 0, iguales: 0, repetidas: 0 };

/** Carga masiva del catálogo. El error de una imagen no detiene a las demás. */
export class CargaCatalogo {
  readonly total = signal(0);
  readonly hechas = signal(0);
  readonly resumen = signal<ResumenCarga>(VACIO);
  readonly fallas = signal<FallaCarga[]>([]);
  readonly avisos = signal<{ nombre: string; mensaje: string }[]>([]);
  readonly activa = signal(false);
  readonly reintentables = computed(() => this.fallas().filter((falla) => falla.imagen).length);
  private corte = new AbortController();
  private carpetaId: string | null = null;

  constructor(
    private readonly servicio: CatalogoImagenesService,
    private readonly archivos: ArchivosService,
  ) {}

  async iniciar(lectura: LecturaCatalogo, carpetaId: string | null): Promise<void> {
    if (this.activa()) return;
    this.carpetaId = carpetaId;
    this.resumen.set(VACIO);
    this.avisos.set([]);
    this.fallas.set(lectura.incompletas);
    this.total.set(lectura.imagenes.length);
    this.hechas.set(0);
    await this.subirTodas(lectura.imagenes);
  }

  async reintentar(): Promise<void> {
    if (this.activa()) return;
    const imagenes = this.fallas().flatMap((falla) => (falla.imagen ? [falla.imagen] : []));
    this.fallas.update((fallas) => fallas.filter((falla) => !falla.imagen));
    this.total.set(imagenes.length);
    this.hechas.set(0);
    await this.subirTodas(imagenes);
  }

  detener(): void {
    this.corte.abort();
  }

  private async subirTodas(imagenes: ImagenPorSubir[]): Promise<void> {
    this.corte = new AbortController();
    this.activa.set(true);
    try {
      for (let inicio = 0; inicio < imagenes.length; inicio += POR_LOTE) {
        const lote = imagenes.slice(inicio, inicio + POR_LOTE);
        if (this.corte.signal.aborted) {
          for (const imagen of lote) this.fallo(imagen, new ErrorCarga('Carga detenida.', true));
          continue;
        }
        await this.subirLote(lote);
      }
    } finally {
      this.activa.set(false);
    }
  }

  private async subirLote(lote: ImagenPorSubir[]): Promise<void> {
    const legibles: ImagenPorSubir[] = [];
    const anuncios: AnuncioImagen[] = [];
    for (const imagen of lote) {
      try {
        anuncios.push(await anunciar(imagen));
        legibles.push(imagen);
      } catch {
        this.fallo(imagen, new ErrorCarga('No se pudo leer el archivo.', true));
      }
    }
    if (!legibles.length) return;
    let preparadas: ImagenPreparada[];
    try {
      preparadas = (await firstValueFrom(this.servicio.preparar(anuncios))).items;
    } catch (error) {
      for (const imagen of legibles) this.fallo(imagen, comoErrorCarga(error));
      return;
    }
    // Las cinco subidas a la vez se reparten entre las imágenes del lote.
    const turno = turnos(A_LA_VEZ);
    await Promise.all(legibles.map((imagen, i) => this.subirUna(imagen, preparadas[i], turno)));
  }

  private async subirUna(imagen: ImagenPorSubir, preparada: ImagenPreparada, turno: Turno): Promise<void> {
    try {
      if (preparada.resultado === 'RECHAZADA') throw new ErrorCarga(mayuscula(preparada.mensaje) || 'No se aceptó la imagen.', preparada.reintentable);
      let final = preparada;
      if (preparada.resultado === 'SUBIR') {
        // Se espera a las tres aunque una falle: así no queda ninguna subida suelta.
        const subidas = await Promise.allSettled(preparada.firmas!.map((firma) => turno(() => this.subirArchivo(firma, imagen))));
        const mala = subidas.find((subida) => subida.status === 'rejected');
        if (mala) throw mala.reason;
        final = await turno(() => firstValueFrom(this.servicio.confirmar(preparada.id!, imagen, this.carpetaId)));
      }
      const contador = CONTADOR[final.resultado];
      if (contador) this.resumen.update((r) => ({ ...r, [contador]: r[contador] + 1 }));
      if (final.mensaje) this.avisos.update((avisos) => [...avisos, { nombre: imagen.datos.nombre, mensaje: mayuscula(final.mensaje) }]);
      this.hechas.update((n) => n + 1);
    } catch (error) {
      this.fallo(imagen, comoErrorCarga(error));
    }
  }

  private async subirArchivo(firma: FirmaSubida, imagen: ImagenPorSubir): Promise<void> {
    const { archivo } = imagen.archivos.find((a) => a.medida === firma.medida)!;
    try {
      await this.archivos.subir(firma, archivo, undefined, this.corte.signal);
    } catch (error) {
      if (this.corte.signal.aborted) throw error;
      // Un tropiezo de red se repite una vez antes de contarlo como falla.
      await this.archivos.subir(firma, archivo, undefined, this.corte.signal);
    }
  }

  private fallo(imagen: ImagenPorSubir, error: ErrorCarga): void {
    this.hechas.update((n) => n + 1);
    this.fallas.update((fallas) => [...fallas, { nombre: imagen.datos.nombre, mensaje: error.message, imagen: error.reintentable ? imagen : undefined }]);
  }
}

async function anunciar(imagen: ImagenPorSubir): Promise<AnuncioImagen> {
  const archivos = await Promise.all(
    imagen.archivos.map(async ({ medida, archivo }) => ({ medida, tipo: 'image/webp', tamano: archivo.size, huella: await huella(archivo) })),
  );
  return { ...imagen.datos, archivos };
}

async function huella(archivo: File): Promise<string> {
  const suma = await crypto.subtle.digest('SHA-256', await archivo.arrayBuffer());
  return Array.from(new Uint8Array(suma), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const mayuscula = (texto?: string): string => (texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : '');

type Turno = <T>(tarea: () => Promise<T>) => Promise<T>;

/** Deja pasar `maximo` tareas a la vez. */
function turnos(maximo: number): Turno {
  let libres = maximo;
  const espera: (() => void)[] = [];
  return async (tarea) => {
    if (libres > 0) libres--;
    else await new Promise<void>((seguir) => espera.push(seguir));
    try {
      return await tarea();
    } finally {
      const siguiente = espera.shift();
      if (siguiente) siguiente();
      else libres++;
    }
  };
}
