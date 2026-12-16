import { Component, output, signal } from '@angular/core';

/** Parámetros que entiende la API: un periodo con nombre o dos fechas AAAA-MM-DD, ambas incluidas. */
export type FiltroPeriodo =
  { periodo: 'hoy' | 'semana' | 'mes' } | { desde: string; hasta: string };

/** Selector de hoy, semana, mes o fechas elegidas. Empieza en «hoy» sin emitir. */
@Component({
  selector: 'app-periodo',
  standalone: true,
  template: `
    <div class="st-segmentado" role="group" aria-label="Periodo">
      @for (opcion of opciones; track opcion.valor) {
        <button
          type="button"
          class="st-segmentado__opcion"
          [attr.aria-pressed]="elegido() === opcion.valor"
          (click)="elegir(opcion.valor)"
        >
          {{ opcion.texto }}
        </button>
      }
    </div>
    @if (elegido() === 'fechas') {
      <label class="campo">
        <span class="st-etiqueta">Desde</span>
        <input
          #inicio
          class="st-control st-control--chico"
          type="date"
          [value]="desde()"
          (change)="desde.set(inicio.value); emitirFechas()"
        />
      </label>
      <label class="campo">
        <span class="st-etiqueta">Hasta</span>
        <input
          #fin
          class="st-control st-control--chico"
          type="date"
          [min]="desde()"
          [value]="hasta()"
          (change)="hasta.set(fin.value); emitirFechas()"
        />
      </label>
      @if (invalido()) {
        <span class="error" role="alert">La fecha final debe ser igual o posterior a la inicial.</span>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
    }
    .campo {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .error {
      color: var(--st-guinda-texto);
      font-size: 13px;
    }
  `,
})
export class PeriodoComponent {
  readonly opciones = [
    { valor: 'hoy', texto: 'Hoy' },
    { valor: 'semana', texto: 'Semana' },
    { valor: 'mes', texto: 'Mes' },
    { valor: 'fechas', texto: 'Fechas' },
  ] as const;
  readonly elegido = signal<'hoy' | 'semana' | 'mes' | 'fechas'>('hoy');
  readonly desde = signal('');
  readonly hasta = signal('');
  readonly cambio = output<FiltroPeriodo>();

  elegir(valor: 'hoy' | 'semana' | 'mes' | 'fechas'): void {
    this.elegido.set(valor);
    if (valor === 'fechas') this.emitirFechas();
    else this.cambio.emit({ periodo: valor });
  }

  invalido(): boolean {
    return !!this.desde() && !!this.hasta() && this.hasta() < this.desde();
  }

  emitirFechas(): void {
    if (this.desde() && this.hasta() && !this.invalido())
      this.cambio.emit({ desde: this.desde(), hasta: this.hasta() });
  }
}
