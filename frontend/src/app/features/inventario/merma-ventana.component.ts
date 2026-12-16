import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, output, signal } from '@angular/core';
import { aMilesimas, esGranel, medidaEnMilesimas, simboloVenta, textoCantidad } from '../../shared/medida';
import { ModalComponent } from '../../shared/ui/modal/modal.component';
import { MermasService, MOTIVOS_MERMA, MotivoMerma, ProductoMerma } from './mermas.service';

/** Descuenta del inventario lo que se perdió, con su motivo. */
@Component({
  selector: 'app-merma-ventana',
  standalone: true,
  imports: [ModalComponent],
  template: `
    <app-modal
      variante="st"
      titulo="Registrar merma"
      [subtitulo]="producto().nombre + ' · hay ' + texto(producto().existencia)"
      [ocupado]="guardando()"
      (cerrar)="cerrar.emit()"
    >
      <form id="formulario-merma" class="formulario" (submit)="$event.preventDefault(); guardar()">
        <label class="st-campo">
          <span class="st-etiqueta">Cantidad perdida en {{ simbolo() }}</span>
          <input
            #campo
            class="st-control"
            type="text"
            inputmode="decimal"
            autocomplete="off"
            [placeholder]="granel() ? '0.000' : '0'"
            [attr.aria-invalid]="!!errorCantidad()"
            (input)="escrito.set(campo.value)"
          />
        </label>
        @if (errorCantidad(); as mensaje) {
          <p class="st-aviso st-aviso--guinda" role="alert">{{ mensaje }}</p>
        }
        <label class="st-campo">
          <span class="st-etiqueta">Motivo</span>
          <select #elegido class="st-control" (change)="elegirMotivo(elegido.value)">
            <option value="">Elige un motivo</option>
            @for (opcion of motivos; track opcion.valor) {
              <option [value]="opcion.valor">{{ opcion.texto }}</option>
            }
          </select>
        </label>
        <label class="st-campo">
          <span class="st-etiqueta">{{ motivo() === 'OTRO' ? 'Explica qué pasó' : 'Detalle (opcional)' }}</span>
          <input
            #nota
            class="st-control"
            type="text"
            maxlength="300"
            autocomplete="off"
            (input)="detalle.set(nota.value)"
          />
        </label>
        @if (error(); as mensaje) {
          <p class="st-aviso st-aviso--guinda" role="alert">{{ mensaje }}</p>
        }
      </form>
      <button modal-pie type="button" class="st-boton st-boton--secundario" [disabled]="guardando()" (click)="cerrar.emit()">
        Cancelar
      </button>
      <button modal-pie type="submit" form="formulario-merma" class="st-boton st-boton--primario" [disabled]="!valido() || guardando()">
        {{ guardando() ? 'Guardando…' : 'Registrar merma' }}
      </button>
    </app-modal>
  `,
  styles: `
    .formulario {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .formulario p {
      margin: 0;
    }
  `,
})
export class MermaVentanaComponent {
  private readonly service = inject(MermasService);
  readonly motivos = MOTIVOS_MERMA;
  readonly negocioId = input.required<string>();
  readonly sucursalId = input.required<string>();
  readonly producto = input.required<ProductoMerma>();
  readonly cerrar = output<void>();
  readonly listo = output<void>();

  readonly escrito = signal('');
  readonly motivo = signal<MotivoMerma | null>(null);
  readonly detalle = signal('');
  readonly guardando = signal(false);
  readonly error = signal<string | null>(null);
  readonly granel = computed(() => esGranel(this.producto().ventaPor));
  readonly simbolo = computed(() => simboloVenta(this.producto().ventaPor));
  private readonly milesimas = computed(() => medidaEnMilesimas(this.escrito()));
  readonly errorCantidad = computed(() => {
    const milesimas = this.milesimas();
    if (!/[1-9]/.test(this.escrito())) return null;
    if (milesimas === null) return 'Escribe solo números, con hasta 3 decimales.';
    if (!this.granel() && milesimas % 1000) return 'Este producto se vende por pieza: escribe un número entero.';
    if (milesimas > aMilesimas(this.producto().existencia))
      return `Solo hay ${this.texto(this.producto().existencia)} en el inventario.`;
    return null;
  });
  readonly valido = computed(
    () =>
      this.milesimas() !== null &&
      !this.errorCantidad() &&
      !!this.motivo() &&
      (this.motivo() !== 'OTRO' || !!this.detalle().trim()),
  );

  texto(cantidad: number): string {
    return textoCantidad(cantidad, this.producto().ventaPor);
  }

  elegirMotivo(valor: string): void {
    this.motivo.set((valor || null) as MotivoMerma | null);
  }

  guardar(): void {
    const motivo = this.motivo();
    if (!this.valido() || !motivo || this.guardando()) return;
    this.guardando.set(true);
    this.error.set(null);
    const producto = this.producto();
    this.service
      .registrar(this.negocioId(), producto.id, {
        sucursal_id: this.sucursalId(),
        variante_id: producto.varianteId,
        cantidad: (this.milesimas() ?? 0) / 1000,
        motivo,
        detalle: this.detalle().trim(),
      })
      .subscribe({
        next: () => this.listo.emit(),
        error: (respuesta: HttpErrorResponse) => {
          this.guardando.set(false);
          this.error.set(respuesta.error?.mensaje ?? 'No fue posible guardar. Revisa tu conexión e intenta de nuevo.');
        },
      });
  }
}
