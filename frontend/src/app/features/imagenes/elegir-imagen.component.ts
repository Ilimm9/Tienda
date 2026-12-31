import { afterNextRender, Component, ElementRef, inject, input, OnInit, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';

import { ModalComponent } from '../../shared/ui/modal/modal.component';
import { CarpetaEnArbol, enArbol, ImagenCatalogo, ImagenElegida } from './imagenes.models';
import { ImagenesProductoService } from './imagenes-producto.service';

/** Ventana para elegir una imagen publicada del catálogo de Stockion. */
@Component({
  selector: 'app-elegir-imagen',
  imports: [FormsModule, ModalComponent],
  template: `
    <app-modal titulo="Elegir del catálogo" variante="st" tamano="grande" [completoEnMovil]="true" (cerrar)="cerrar.emit()">
      <div class="elegir">
        <div class="elegir__barra">
          <label class="st-buscador elegir__buscador">
            <i class="pi pi-search" aria-hidden="true"></i>
            <span class="st-oculto">Buscar por nombre o código</span>
            <input type="search" placeholder="Nombre o código" [ngModel]="busqueda()" (ngModelChange)="buscar($event)" (keydown.enter)="$event.preventDefault()" />
          </label>
          @if (carpetas().length) {
            <select class="st-control elegir__carpeta" aria-label="Carpeta" [ngModel]="carpeta()" (ngModelChange)="carpeta.set($event); cargar(1)">
              <option value="">Todas las carpetas</option>
              @for (c of carpetas(); track c.id) {
                <option [value]="c.id">{{ c.ruta }} ({{ c.imagenes }})</option>
              }
            </select>
          }
        </div>
        @if (error()) {
          <p class="st-aviso st-aviso--guinda" role="alert">{{ error() }}</p>
        }
        <p class="st-oculto" role="status">{{ cargando() ? '' : total() + (total() === 1 ? ' imagen' : ' imágenes') }}</p>
        <ul class="elegir__rejilla" role="list" [class.elegir__rejilla--espera]="cargando()">
          @for (imagen of imagenes(); track imagen.id) {
            <li>
              <button type="button" class="elegir__opcion" (click)="elegir(imagen)">
                <img [src]="imagen.mediana_url" alt="" width="128" height="128" loading="lazy" decoding="async" />
                <span>{{ imagen.descripcion }}</span>
              </button>
            </li>
          }
        </ul>
        @if (!cargando() && !imagenes().length && !error()) {
          <p class="elegir__vacio">{{ busqueda() || carpeta() ? 'Ninguna imagen coincide.' : 'El catálogo todavía no tiene imágenes publicadas.' }}</p>
        }
        @if (cargando() && !imagenes().length) {
          <p class="elegir__vacio">Cargando imágenes…</p>
        }
        @if (imagenes().length < total()) {
          <button type="button" class="st-boton st-boton--secundario elegir__mas" [disabled]="cargando()" (click)="cargar(pagina() + 1)">Ver más</button>
        }
      </div>
      <button modal-pie type="button" class="st-boton st-boton--secundario" (click)="cerrar.emit()">Cancelar</button>
    </app-modal>
  `,
  styleUrl: './rejilla-imagenes.css',
  // Se abre sobre la ventana del producto: Esc cierra solo esta.
  host: { '(keydown.escape)': 'alEscapar($event)' },
})
export class ElegirImagenComponent implements OnInit {
  private readonly servicio = inject(ImagenesProductoService);
  private readonly modal = viewChild.required(ModalComponent);
  readonly negocioId = input.required<string>();
  readonly elegida = output<ImagenElegida>();
  readonly cerrar = output<void>();
  readonly busqueda = signal('');
  readonly carpeta = signal('');
  readonly carpetas = signal<CarpetaEnArbol[]>([]);
  readonly imagenes = signal<ImagenCatalogo[]>([]);
  readonly total = signal(0);
  readonly pagina = signal(1);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  private consulta?: Subscription;
  private espera?: ReturnType<typeof setTimeout>;

  constructor() {
    // Fuera de la ventana del producto, para que su desplazamiento no la recorte.
    const anfitrion = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterNextRender(() => {
      document.body.append(anfitrion);
      // Mover el elemento le quita el foco.
      this.modal().enfocarInicio();
    });
  }

  alEscapar(evento: Event): void {
    evento.stopPropagation();
    evento.preventDefault();
    this.cerrar.emit();
  }

  ngOnInit(): void {
    this.servicio.carpetas(this.negocioId()).subscribe({
      next: (carpetas) => this.carpetas.set(enArbol(carpetas).filter((c) => c.imagenes > 0)),
      // Sin carpetas todavía se puede buscar.
      error: () => this.carpetas.set([]),
    });
    this.cargar(1);
  }

  buscar(texto: string): void {
    this.busqueda.set(texto);
    clearTimeout(this.espera);
    this.espera = setTimeout(() => this.cargar(1), 300);
  }

  cargar(pagina: number): void {
    this.consulta?.unsubscribe();
    this.cargando.set(true);
    this.error.set(null);
    this.consulta = this.servicio.listar(this.negocioId(), { q: this.busqueda(), carpeta_id: this.carpeta(), pagina }).subscribe({
      next: (respuesta) => {
        this.imagenes.update((actuales) => (pagina === 1 ? respuesta.items : [...actuales, ...respuesta.items]));
        this.total.set(respuesta.total);
        this.pagina.set(pagina);
        this.cargando.set(false);
      },
      error: () => {
        this.error.set('No fue posible cargar el catálogo de imágenes.');
        this.cargando.set(false);
      },
    });
  }

  elegir(imagen: ImagenCatalogo): void {
    this.elegida.emit({ origen: 'CATALOGO', id: imagen.id, url: imagen.url, miniatura_url: imagen.miniatura_url });
  }
}
