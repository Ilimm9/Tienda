import { Component, computed, inject, input, OnDestroy, output, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';

import { ArchivosService, comoErrorCarga, ErrorCarga } from '../../shared/archivos/archivos.service';
import { CargaArchivosComponent, ElementoCarga } from '../../shared/archivos/carga-archivos.component';
import { prepararFotoProducto } from '../../shared/archivos/reducir-imagen';
import { ElegirImagenComponent } from './elegir-imagen.component';
import { ImagenElegida } from './imagenes.models';
import { ImagenesProductoService } from './imagenes-producto.service';

/** Imagen de un producto: elegir del catálogo, subir una propia o quitarla. */
@Component({
  selector: 'app-imagen-producto',
  imports: [CargaArchivosComponent, ElegirImagenComponent],
  template: `
    <div class="imagen-producto" role="group" aria-label="Imagen del producto">
      <span class="imagen-producto__marco">
        @if (url(); as direccion) {
          <img [src]="direccion" alt="Imagen del producto" (error)="fallo.emit()" />
        } @else {
          <i class="pi pi-image" aria-hidden="true"></i>
        }
      </span>
      <app-carga-archivos
        aceptar="image/*"
        textoElegir="Subir imagen"
        [ayuda]="nota() || 'Foto propia de hasta 15 MB; solo se ve en tu negocio.'"
        [camara]="true"
        [bloqueado]="ocupada()"
        [elementos]="elementos()"
        (elegidos)="subir($event[0])"
        (quitar)="descartar()"
        (reintentar)="subir(archivo!)"
      >
        <button type="button" class="st-boton st-boton--secundario" (click)="eligiendo.set(true)">
          <i class="pi pi-images" aria-hidden="true"></i>Elegir del catálogo
        </button>
        @if (url()) {
          <button despues type="button" class="st-boton st-boton--secundario st-boton--texto-peligro" [disabled]="ocupada()" (click)="quitada.emit()">Quitar<span class="st-oculto"> imagen</span></button>
        }
      </app-carga-archivos>
    </div>
    @if (eligiendo()) {
      <app-elegir-imagen [negocioId]="negocioId()" (elegida)="usar($event)" (cerrar)="eligiendo.set(false)" />
    }
  `,
  styles: `
    .imagen-producto { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 1rem; }
    .imagen-producto__marco { display: grid; width: 6rem; height: 6rem; place-items: center; overflow: hidden; border: 0.0625rem solid var(--st-linea); border-radius: 0.75rem; color: var(--st-texto-tenue); background: var(--st-superficie); }
    .imagen-producto__marco img { width: 100%; height: 100%; object-fit: contain; }
    .imagen-producto__marco .pi { font-size: 1.5rem; }
    @media (max-width: 40rem) { .imagen-producto { grid-template-columns: minmax(0, 1fr); } }
  `,
})
export class ImagenProductoComponent implements OnDestroy {
  private readonly servicio = inject(ImagenesProductoService);
  private readonly archivos = inject(ArchivosService);
  readonly negocioId = input.required<string>();
  readonly url = input<string | null>(null);
  /** De dónde salió la imagen propuesta. */
  readonly nota = input<string | null>(null);
  readonly elegida = output<ImagenElegida>();
  readonly quitada = output<void>();
  /** La dirección actual no se pudo mostrar. */
  readonly fallo = output<void>();
  /** Avisa mientras hay una foto subiendo, para no guardar sin ella. */
  readonly subiendo = output<boolean>();

  readonly eligiendo = signal(false);
  readonly elementos = signal<ElementoCarga[]>([]);
  readonly ocupada = computed(() => this.elementos().some((e) => e.estado !== 'error'));
  archivo: File | null = null;
  private corte: AbortController | null = null;

  ngOnDestroy(): void {
    this.corte?.abort();
  }

  usar(imagen: ImagenElegida): void {
    this.descartar();
    this.eligiendo.set(false);
    this.elegida.emit(imagen);
  }

  descartar(): void {
    this.corte?.abort();
    this.corte = null;
    this.elementos.set([]);
    this.subiendo.emit(false);
  }

  async subir(archivo: File): Promise<void> {
    this.corte?.abort();
    const corte = (this.corte = new AbortController());
    this.archivo = archivo;
    const elemento: ElementoCarga = { id: 'foto', nombre: archivo.name || 'Foto', estado: 'preparando', progreso: 0 };
    this.elementos.set([elemento]);
    this.subiendo.emit(true);
    try {
      const fotos = await prepararFotoProducto(archivo);
      const negocio = this.negocioId();
      const { firmas } = await firstValueFrom(
        this.servicio.firmar(negocio, fotos.map(({ medida, contenido }) => ({ medida, tipo: contenido.type, tamano: contenido.size }))),
      );
      if (corte.signal.aborted) return;
      this.elementos.set([{ ...elemento, estado: 'subiendo' }]);
      const avance = new Map<number, number>();
      const total = fotos.reduce((suma, foto) => suma + foto.contenido.size, 0);
      await Promise.all(
        firmas.map((firma) => {
          const contenido = fotos.find((foto) => foto.medida === firma.medida)?.contenido;
          if (!contenido) throw new ErrorCarga('No fue posible preparar la foto.', true);
          return this.archivos.subir(firma, contenido, (fraccion) => {
            avance.set(firma.medida!, fraccion * contenido.size);
            const progreso = [...avance.values()].reduce((suma, parte) => suma + parte, 0) / total;
            if (!corte.signal.aborted) this.elementos.set([{ ...elemento, estado: 'subiendo', progreso }]);
          }, corte.signal);
        }),
      );
      const imagen = await firstValueFrom(this.servicio.confirmar(negocio, firmas[0].id));
      if (corte.signal.aborted) return;
      this.elementos.set([]);
      this.subiendo.emit(false);
      this.elegida.emit(imagen);
    } catch (error) {
      if (corte.signal.aborted) return;
      const { message, reintentable } = comoErrorCarga(error);
      this.elementos.set([{ ...elemento, estado: 'error', mensaje: message, reintentable }]);
      this.subiendo.emit(false);
    }
  }
}
