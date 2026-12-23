import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';

const pesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
export const moneda = (valor: number) => pesos.format(valor);
type Punto = [number, number, number];
function proyectar(x: number, y: number, z: number) {
  return { x: x * 0.97 - y * 0.5, y: x * 0.18 + y * 0.35 - z };
}
/** Tapa con luz, frente con el color puro y lado en sombra. */
const caras = (color: string, lado = `color-mix(in srgb, var(--st-accion-activa) 35%, ${color})`) => [
  `color-mix(in srgb, var(--st-superficie) 35%, ${color})`,
  color,
  lado,
];
function poligono(...vertices: Punto[]) {
  return vertices
    .map((p) => {
      const { x, y } = proyectar(...p);
      return x.toFixed(1) + ',' + y.toFixed(1);
    })
    .join(' ');
}

@Component({
  selector: 'app-barras-3d',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="-73.3 -220 646.3 360.2" role="img" [attr.aria-label]="descripcion()">
      <polygon [attr.points]="piso" fill="var(--st-superficie-suave)" />
      @for (guia of guias; track $index) {
        <line
          [attr.x1]="guia.a.x"
          [attr.y1]="guia.a.y"
          [attr.x2]="guia.b.x"
          [attr.y2]="guia.b.y"
          stroke="var(--st-linea)"
        />
      }
      @for (b of barras(); track $index; let i = $index) {
        <g class="barra" [style.animation-delay.ms]="i * 60" (click)="eleccion.set(i)">
          <polygon [attr.points]="b.frente" [attr.fill]="b.colores[1]" />
          <polygon [attr.points]="b.lado" [attr.fill]="b.colores[2]" />
          <polygon [attr.points]="b.tapa" [attr.fill]="b.colores[0]" />
        </g>
        <text [attr.x]="b.pie.x" [attr.y]="b.pie.y + 4" fill="var(--st-texto-tenue)" font-size="12" text-anchor="middle">
          {{ b.etiqueta }}
        </text>
      }
      @if (barras()[elegido()]; as b) {
        <g [attr.transform]="'translate(' + b.centro.x + ' ' + (b.centro.y - 52) + ')'">
          <rect x="-48" width="96" height="30" rx="15" fill="var(--barra-suave)" />
          <text y="20" text-anchor="middle" font-size="13" font-weight="600" fill="var(--barra-texto)">
            {{ b.monto }}
          </text>
        </g>
      }
    </svg>
    <div class="dias" role="group" aria-label="Elegir día">
      @for (b of barras(); track $index; let i = $index) {
        <button
          type="button"
          [attr.aria-pressed]="elegido() === i"
          [attr.aria-label]="b.etiqueta + ' ' + b.monto"
          (click)="eleccion.set(i)"
        >
          <span>{{ b.etiqueta }}</span
          ><strong>{{ b.corto }}</strong>
        </button>
      }
    </div>
    @if (vacio()) {
      <span class="st-estado st-estado--neutro">{{
        tono() === 'ventas' ? 'Sin ventas todavía' : 'Sin compras esta semana'
      }}</span>
    }
  `,
  host: { '[class.azul]': "tono() === 'ventas'" },
  styles: `
    :host {
      display: block;
      min-width: 0;
      --barra-suave: var(--st-acento-suave);
      --barra-texto: var(--st-accion-hover);
    }
    /* Lo vendido va en azul; las compras siguen en malva. */
    :host(.azul) {
      --barra-suave: var(--st-graf-azul-suave);
      --barra-texto: var(--st-graf-azul-lado);
    }
    /* Escala con la tarjeta (el alto sigue la proporción del viewBox) hasta 24rem de alto,
       para que en pantallas anchas no crezcan de más las letras ni la tarjeta. */
    svg {
      display: block;
      width: 100%;
      height: auto;
      max-height: 24rem;
    }
    .barra {
      cursor: pointer;
      transform-box: fill-box;
      transform-origin: 50% 100%;
      animation: crece 0.8s cubic-bezier(0.2, 0.8, 0.2, 1) both;
    }
    .barra:hover polygon {
      filter: brightness(1.06);
    }
    @keyframes crece {
      from {
        transform: scaleY(0.04);
        opacity: 0.2;
      }
      to {
        transform: scaleY(1);
        opacity: 1;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .barra {
        animation: none;
      }
    }
    .dias {
      display: grid;
      grid-template-columns: repeat(7, minmax(0, 1fr));
      gap: 4px;
    }
    button {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 2px;
      min-height: 48px;
      padding: 6px 0;
      border: 0;
      border-radius: 14px;
      background: transparent;
      color: var(--st-texto-sec);
      font: inherit;
      font-size: 12px;
      cursor: pointer;
    }
    button:hover {
      background: var(--st-superficie-suave);
      color: var(--st-tinta);
    }
    button[aria-pressed='true'] {
      background: var(--barra-suave);
      color: var(--barra-texto);
    }
    strong {
      font-weight: 500;
    }
    .st-estado {
      display: block;
      margin-top: 0.5rem;
      color: var(--st-texto-sec);
    }
  `,
})
export class Barras3dComponent {
  readonly dias = input.required<{ etiqueta: string; valor: number }[]>();
  readonly tono = input.required<'ventas' | 'compras'>();
  readonly vacio = input.required<boolean>();
  protected readonly eleccion = signal<number | null>(null);
  /** Día elegido: hoy (la última barra) hasta que la persona elige otro. */
  readonly elegido = computed(() => this.eleccion() ?? this.dias().length - 1);
  readonly descripcion = computed(
    () =>
      (this.tono() === 'ventas' ? 'Ventas' : 'Compras') +
      ' por día. ' +
      this.dias()
        .map((d) => d.etiqueta + ' ' + moneda(d.valor))
        .join(', '),
  );
  readonly piso = poligono([-24, -24, 0], [568, -24, 0], [568, 80, 0], [-24, 80, 0]);
  readonly guias = Array.from({ length: 7 }, (_, i) => {
    const x = -24 + (i * 592) / 6;
    return { a: proyectar(x, -24, 0), b: proyectar(x, 80, 0) };
  });
  readonly barras = computed(() => {
    const max = Math.max(...this.dias().map((d) => d.valor)) || 1;
    return this.dias().map(({ etiqueta, valor }, i) => {
      const h = this.vacio() ? 4 : Math.max(4, (valor / max) * 170);
      const x = i * 84;
      const fin = x + 40;
      const colores = this.vacio()
        ? caras('var(--st-linea)', 'var(--st-linea-fuerte)')
        : this.tono() === 'ventas'
          ? i === this.elegido()
            ? caras('var(--st-graf-azul)', 'var(--st-graf-azul-lado)')
            : caras('var(--st-graf-azul-barra)', 'var(--st-graf-azul-barra-lado)')
          : i === this.elegido()
            ? caras('var(--st-graf-1)', 'var(--st-graf-1-lado)')
            : caras('var(--st-graf-barra)');
      return {
        etiqueta,
        colores,
        monto: moneda(valor),
        corto: valor >= 1000 ? '$' + (valor / 1000).toFixed(1) + 'k' : '$' + Math.round(valor),
        pie: proyectar(x + 20, 64, 0),
        centro: proyectar(x + 20, 20, h),
        tapa: poligono([x, 0, h], [fin, 0, h], [fin, 40, h], [x, 40, h]),
        frente: poligono([x, 40, 0], [fin, 40, 0], [fin, 40, h], [x, 40, h]),
        lado: poligono([fin, 0, 0], [fin, 40, 0], [fin, 40, h], [fin, 0, h]),
      };
    });
  });
}
