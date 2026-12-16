import { Component, computed, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePicker } from 'primeng/datepicker';
import { Popover } from 'primeng/popover';

/** Parámetros que entiende la API: un periodo con nombre o dos fechas AAAA-MM-DD, ambas incluidas. */
export type FiltroPeriodo =
  { periodo: 'hoy' | 'semana' | 'mes' } | { desde: string; hasta: string };

/** Con la fecha local: `toISOString` recorrería el día por la zona horaria. */
function aTexto(fecha: Date): string {
  const dos = (numero: number) => `${numero}`.padStart(2, '0');
  return `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}`;
}

/** Selector de hoy, semana, mes o un rango elegido en el calendario. Empieza en «hoy» sin emitir. */
@Component({
  selector: 'app-periodo',
  standalone: true,
  imports: [DatePicker, FormsModule, Popover],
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
      <button
        type="button"
        class="st-segmentado__opcion"
        aria-haspopup="dialog"
        [attr.aria-expanded]="abierto()"
        [attr.aria-pressed]="elegido() === 'fechas'"
        (click)="calendario.toggle($event)"
      >
        <i class="pi pi-calendar" aria-hidden="true"></i> {{ textoFechas() }}
      </button>
    </div>
    <p-popover #calendario ariaLabel="Elegir fechas" (onShow)="abierto.set(true)" (onHide)="alCerrar()">
      <p class="ayuda">{{ faltaFinal() ? 'Ahora elige el último día.' : 'Elige el primer día y el último.' }}</p>
      <p-datepicker
        selectionMode="range"
        [inline]="true"
        [maxDate]="hoy"
        [ngModel]="fechas()"
        (ngModelChange)="alElegirFechas($event)"
      />
    </p-popover>
  `,
  styles: `
    :host {
      display: inline-flex;
      max-width: 100%;
    }
    .ayuda {
      margin: 0 0 8px;
      color: var(--st-texto-2);
      font-size: 13px;
    }
  `,
})
export class PeriodoComponent {
  readonly opciones = [
    { valor: 'hoy', texto: 'Hoy' },
    { valor: 'semana', texto: 'Semana' },
    { valor: 'mes', texto: 'Mes' },
  ] as const;
  readonly elegido = signal<'hoy' | 'semana' | 'mes' | 'fechas'>('hoy');
  readonly cambio = output<FiltroPeriodo>();

  readonly hoy = new Date();
  readonly abierto = signal(false);
  /** Lo marcado en el calendario; el final es nulo mientras falta elegirlo. */
  readonly fechas = signal<(Date | null)[] | null>(null);
  readonly faltaFinal = computed(() => !!this.fechas()?.[0] && !this.fechas()?.[1]);
  /** El último rango completo, que es el que está aplicado. */
  private readonly rango = signal<[Date, Date] | null>(null);
  private readonly calendario = viewChild.required<Popover>('calendario');

  readonly textoFechas = computed(() => {
    const rango = this.rango();
    if (!rango) return 'Fechas';
    const otroAnio = rango.some((fecha) => fecha.getFullYear() !== this.hoy.getFullYear());
    return new Intl.DateTimeFormat('es-MX', {
      day: 'numeric',
      month: 'short',
      ...(otroAnio && { year: 'numeric' }),
    }).formatRange(...rango);
  });

  elegir(valor: 'hoy' | 'semana' | 'mes'): void {
    this.elegido.set(valor);
    this.rango.set(null);
    this.fechas.set(null);
    this.cambio.emit({ periodo: valor });
  }

  alElegirFechas(fechas: (Date | null)[] | null): void {
    this.fechas.set(fechas);
    const [desde, hasta] = fechas ?? [];
    if (!desde || !hasta) return;
    this.rango.set([desde, hasta]);
    this.elegido.set('fechas');
    this.cambio.emit({ desde: aTexto(desde), hasta: aTexto(hasta) });
    this.calendario().hide();
  }

  /** Cerrar a medias deja marcado lo que sigue aplicado. */
  alCerrar(): void {
    this.abierto.set(false);
    this.fechas.set(this.rango());
  }
}
