import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';

import { FeedbackService } from '../../shared/feedback/feedback.service';
import { ModalComponent } from '../../shared/ui/modal/modal.component';
import { AsignacionImagen, VistaAsignacion } from './imagenes.models';
import { ImagenesProductoService } from './imagenes-producto.service';

/** Pone imagen a los productos que no tienen y cuyo código coincide. Nada cambia hasta confirmar. */
@Component({
  selector: 'app-asignar-imagenes',
  imports: [ModalComponent],
  template: `
    <app-modal #modal titulo="Asignar imágenes" subtitulo="Productos sin imagen cuyo código coincide con el catálogo de Stockion." variante="st" tamano="mediano" [completoEnMovil]="true" [ocupado]="guardando()" (cerrar)="cerrar.emit()">
      @if (error()) {
        <p class="st-aviso st-aviso--guinda" role="alert">{{ error() }}</p>
      }
      @if (cargando()) {
        <p class="asignar__vacio" role="status">Buscando coincidencias…</p>
      } @else if (vista(); as v) {
        @if (v.items.length) {
          <div class="asignar__resumen">
            <p role="status">
              Recibirán imagen: <strong>{{ elegidos().size }} de {{ v.items.length }}</strong>.
              @if (v.sin_imagen > v.items.length) {
                Sin coincidencia: {{ v.sin_imagen - v.items.length }}.
              }
              @if (v.dudosos) {
                Con variantes de imagen distinta: {{ v.dudosos }}; empiezan sin marcar.
              }
            </p>
            <button type="button" class="st-enlace" (click)="alternarTodos()">{{ elegidos().size === v.items.length ? 'Quitar todos' : 'Elegir todos' }}</button>
          </div>
          <ul class="asignar__lista" role="list">
            @for (item of v.items; track item.producto_id) {
              <li>
                <label class="asignar__fila">
                  <input class="st-check" type="checkbox" [checked]="elegidos().has(item.producto_id)" (change)="alternar(item)" />
                  <img [src]="item.miniatura_url" alt="" width="44" height="44" loading="lazy" decoding="async" />
                  <span class="asignar__textos">
                    <strong>{{ item.producto }}</strong>
                    <span>{{ item.imagen }} · <span class="st-mono">{{ item.codigo }}</span></span>
                    @if (item.distintas > 1) {
                      <span>Sus variantes tienen {{ item.distintas }} imágenes; se usará esta para todo el producto.</span>
                    }
                  </span>
                </label>
              </li>
            }
          </ul>
        } @else {
          <p class="asignar__vacio">{{ v.sin_imagen ? 'Ningún producto sin imagen coincide con el catálogo.' : 'Todos los productos ya tienen imagen.' }}</p>
        }
      }
      <button modal-pie type="button" class="st-boton st-boton--secundario" [disabled]="guardando()" (click)="modal.solicitarCierre()">Cancelar</button>
      <button modal-pie type="button" class="st-boton st-boton--primario" [disabled]="guardando() || !elegidos().size" (click)="aplicar()">
        {{ guardando() ? 'Asignando…' : 'Asignar ' + elegidos().size }}
      </button>
    </app-modal>
  `,
  styles: `
    .asignar__resumen { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem 1rem; color: var(--st-texto-sec); font-size: 0.875rem; }
    .asignar__resumen p { margin: 0; }
    .asignar__lista { margin: 0; padding: 0; list-style: none; }
    .asignar__lista li { border-top: 0.0625rem solid var(--st-linea-suave); }
    .asignar__fila { display: flex; min-height: 3.5rem; align-items: center; gap: 0.75rem; padding: 0.375rem 0; cursor: pointer; }
    .asignar__fila img { flex: 0 0 auto; object-fit: contain; }
    .asignar__textos { display: grid; min-width: 0; gap: 0.125rem; color: var(--st-texto-sec); font-size: 0.8125rem; overflow-wrap: anywhere; }
    .asignar__textos strong { color: var(--st-tinta); font-size: 0.875rem; font-weight: 600; }
    .asignar__vacio { margin: 0; padding: 2rem 1rem; color: var(--st-texto-sec); text-align: center; }
  `,
})
export class AsignarImagenesComponent implements OnInit {
  private readonly servicio = inject(ImagenesProductoService);
  private readonly feedback = inject(FeedbackService);
  readonly negocioId = input.required<string>();
  readonly asignadas = output<number>();
  readonly cerrar = output<void>();
  readonly vista = signal<VistaAsignacion | null>(null);
  readonly quitados = signal<ReadonlySet<string>>(new Set());
  readonly elegidos = computed(() => new Set((this.vista()?.items ?? []).map((i) => i.producto_id).filter((id) => !this.quitados().has(id))));
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.servicio.vistaPrevia(this.negocioId()).subscribe({
      next: (vista) => {
        // Una sola imagen no representa a todos los sabores: la persona la acepta a propósito.
        this.quitados.set(new Set(vista.items.filter((i) => i.distintas > 1).map((i) => i.producto_id)));
        this.vista.set(vista);
        this.cargando.set(false);
      },
      error: (r) => {
        this.error.set(r.error?.mensaje ?? 'No fue posible buscar coincidencias.');
        this.cargando.set(false);
      },
    });
  }

  alternar(item: AsignacionImagen): void {
    this.quitados.update((actual) => {
      const siguiente = new Set(actual);
      if (!siguiente.delete(item.producto_id)) siguiente.add(item.producto_id);
      return siguiente;
    });
  }

  alternarTodos(): void {
    const items = this.vista()?.items ?? [];
    this.quitados.set(this.elegidos().size === items.length ? new Set(items.map((i) => i.producto_id)) : new Set());
  }

  aplicar(): void {
    const elegidos = this.elegidos();
    const asignaciones = (this.vista()?.items ?? []).filter((i) => elegidos.has(i.producto_id)).map(({ producto_id, imagen_id }) => ({ producto_id, imagen_id }));
    if (!asignaciones.length || this.guardando()) return;
    this.guardando.set(true);
    this.error.set(null);
    this.servicio.asignar(this.negocioId(), asignaciones).subscribe({
      next: ({ asignadas }) => {
        this.guardando.set(false);
        this.feedback.success(asignadas === 1 ? '1 producto recibió imagen' : `${asignadas} productos recibieron imagen`);
        this.asignadas.emit(asignadas);
      },
      error: (r) => {
        this.guardando.set(false);
        this.error.set(r.error?.mensaje ?? 'No fue posible asignar las imágenes.');
      },
    });
  }
}
