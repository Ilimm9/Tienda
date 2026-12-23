import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-tendencia',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg viewBox="0 0 300 64" preserveAspectRatio="none" aria-hidden="true">
      <path
        [attr.d]="trazo().linea + ' L300 64 L0 64 Z'"
        [attr.fill]="relleno()"
      />
      <path
        [attr.d]="trazo().linea"
        fill="none"
        [attr.stroke]="color()"
        stroke-width="2"
        vector-effect="non-scaling-stroke"
      />
      <circle
        cx="300"
        [attr.cy]="trazo().fin"
        r="4"
        fill="var(--st-superficie)"
        [attr.stroke]="color()"
        stroke-width="2"
        vector-effect="non-scaling-stroke"
      />
    </svg>
  `,
  styles: `
    svg {
      display: block;
      width: 100%;
      height: 64px;
      margin-top: 8px;
      overflow: visible;
    }
  `,
})
export class TendenciaComponent {
  readonly valores = input.required<number[]>();
  readonly tono = input.required<'accion' | 'aviso' | 'azul'>();
  readonly color = computed(
    () => ({ accion: 'var(--st-accion)', aviso: 'var(--st-aviso-texto)', azul: 'var(--st-graf-azul)' })[this.tono()],
  );
  readonly relleno = computed(
    () =>
      ({ accion: 'var(--st-acento-suave)', aviso: 'var(--st-aviso-suave)', azul: 'var(--st-graf-azul-suave)' })[
        this.tono()
      ],
  );
  readonly trazo = computed(() => {
    const valores = this.valores().length > 1 ? this.valores() : [0, 0];
    const minimo = Math.min(...valores);
    const rango = Math.max(...valores) - minimo || 1;
    const alturas = valores.map((v) => 56 - ((v - minimo) / rango) * 48);
    const linea = alturas
      .map((y, i) => (i ? 'L' : 'M') + (300 * i) / (alturas.length - 1) + ' ' + y)
      .join(' ');
    return { linea, fin: alturas[alturas.length - 1] };
  });
}
