import { Component, computed, input, output, signal } from '@angular/core';
import { aMilesimas, medidaEnMilesimas, simboloVenta, textoCantidad } from '../../shared/medida';
import { ModalComponent } from '../../shared/ui/modal/modal.component';
import { aPesos, importeDe } from './venta-calculos';
import { LineaVenta } from './ventas.models';

const formatoDinero = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

/** Pide el peso o la medida de un producto a granel y muestra el importe antes de agregarlo. */
@Component({
  selector: 'app-pesar-ventana',
  standalone: true,
  imports: [ModalComponent],
  template: `
    <app-modal
      variante="st"
      [titulo]="linea().nombre"
      [subtitulo]="precio() + ' por ' + simbolo() + ' · quedan ' + texto(linea().existencia)"
      (cerrar)="cerrar.emit()"
    >
      <form id="formulario-pesar" class="formulario" (submit)="$event.preventDefault(); aceptar()">
        <label class="st-campo">
          <span class="st-etiqueta">{{ etiqueta() }}</span>
          <input
            #campo
            class="st-control cantidad"
            type="text"
            inputmode="decimal"
            autocomplete="off"
            placeholder="0.000"
            [attr.aria-invalid]="!!error()"
            (input)="escrito.set(campo.value)"
          />
        </label>
        @if (llevas()) {
          <p class="st-ayuda">Ya llevas {{ texto(llevas()) }}; esto se suma al mismo renglón.</p>
        }
        @if (error(); as mensaje) {
          <p class="st-aviso st-aviso--guinda" role="alert">{{ mensaje }}</p>
        }
        <p class="importe" role="status">
          <span>Importe</span><strong>{{ importe() }}</strong>
        </p>
      </form>
      <button modal-pie type="button" class="st-boton st-boton--secundario" (click)="cerrar.emit()">
        Cancelar
      </button>
      <button
        modal-pie
        type="submit"
        form="formulario-pesar"
        class="st-boton st-boton--primario"
        [disabled]="!valido()"
      >
        {{ corregir() ? 'Corregir' : 'Agregar' }}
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
    .cantidad {
      font-size: 1.5rem;
      font-variant-numeric: tabular-nums;
    }
    .importe {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
    }
    .importe strong {
      font-size: 1.75rem;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class PesarVentanaComponent {
  /** Renglón por agregar o el que ya está en la lista, con su existencia actual. */
  readonly linea = input.required<LineaVenta>();
  /** Lo que ya está en la lista y se suma; 0 al corregir. */
  readonly llevas = input(0);
  readonly corregir = input(false);
  readonly cerrar = output<void>();
  /** Cantidad total del renglón. */
  readonly listo = output<number>();

  readonly escrito = signal('');
  readonly simbolo = computed(() => simboloVenta(this.linea().ventaPor));
  readonly precio = computed(() => formatoDinero.format(aPesos(this.linea().precioCentavos)));
  readonly etiqueta = computed(() => {
    const que = this.linea().ventaPor === 'KILO' ? 'Peso' : 'Cantidad';
    return `${this.corregir() ? `${que} correct${que === 'Peso' ? 'o' : 'a'}` : que} en ${this.simbolo()}`;
  });
  private readonly milesimas = computed(() => medidaEnMilesimas(this.escrito()));
  private readonly total = computed(() => (this.milesimas() ?? 0) + aMilesimas(this.llevas()));
  readonly importe = computed(() =>
    formatoDinero.format(
      aPesos(importeDe(this.linea().precioCentavos, (this.milesimas() ?? 0) / 1000)),
    ),
  );
  readonly error = computed(() => {
    if (!this.escrito().trim()) return null;
    const milesimas = this.milesimas();
    if (milesimas === null)
      return /^0*[.,]?0*$/.test(this.escrito().trim())
        ? null
        : 'Escribe solo números, con hasta 3 decimales. Ejemplo: 0.350';
    if (this.total() > aMilesimas(this.linea().existencia))
      return `Solo quedan ${this.texto(this.linea().existencia)}${this.llevas() ? `, contando los ${this.texto(this.llevas())} que ya llevas` : ''}.`;
    if (importeDe(this.linea().precioCentavos, this.total() / 1000) === 0)
      return 'Es muy poco para cobrarlo: el importe sale en $0.00.';
    return null;
  });
  readonly valido = computed(() => this.milesimas() !== null && !this.error());

  texto(cantidad: number): string {
    return textoCantidad(cantidad, this.linea().ventaPor);
  }

  aceptar(): void {
    if (this.valido()) this.listo.emit(this.total() / 1000);
  }
}
