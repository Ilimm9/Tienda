import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const tapas = [1, 2, 3, 4].map((n) => `var(--st-graf-${n})`);
const lados = [1, 2, 3, 4].map((n) => `var(--st-graf-${n}-lado)`);
const circunferencia = 2 * Math.PI * 86;

@Component({
  selector: 'app-dona-3d',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="dona">
      <svg viewBox="0 0 280 200" role="img" aria-label="Productos por categoría">
        <ellipse cx="140" cy="128" rx="112" ry="22" fill="var(--st-superficie-suave)" />
        @for (capa of capas; track capa) {
          <g [attr.transform]="'translate(140 ' + (100 + capa * 1.6) + ') scale(1 0.5)'">
            @for (r of arcos(); track $index) {
              <circle
                r="86"
                fill="none"
                [attr.stroke]="capa ? r.lado : r.tapa"
                stroke-width="44"
                [attr.stroke-dasharray]="r.dash"
                [attr.stroke-dashoffset]="r.inicio"
                transform="rotate(-90)"
              />
            }
          </g>
        }
      </svg>
      @if (mayor(); as r) {
        <span class="centro"
          ><strong>{{ r.porcentaje }} %</strong><span>{{ r.nombre }}</span></span
        >
      }
    </div>
    @if (mayor()) {
      <ul>
        @for (r of arcos(); track $index) {
          <li>
            <i [style.background]="r.tapa"></i><span>{{ r.nombre }}</span
            ><span>{{ r.porcentaje }} %</span>
          </li>
        }
      </ul>
    } @else {
      <p>Aún no hay productos</p>
    }
  `,
  styles: `
    .dona {
      display: grid;
      place-items: center;
      position: relative;
    }
    svg {
      display: block;
      width: 100%;
      max-width: 320px;
    }
    .centro {
      position: absolute;
      /* Sobre el piso claro del hueco: la parte alta del hueco muestra la pared interior. */
      top: 57%;
      left: 50%;
      transform: translate(-50%, -50%);
      display: flex;
      flex-direction: column;
      align-items: center;
      max-width: 44%;
      font-size: 12px;
      color: var(--st-texto-sec);
    }
    .centro span {
      max-width: 100%;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    strong {
      color: var(--st-tinta);
      font-size: 19px;
      font-weight: 600;
      line-height: 1.1;
      letter-spacing: -0.02em;
    }
    ul {
      margin: 12px 0 0;
      padding: 0;
      list-style: none;
    }
    li {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 40px;
      border-top: 1px solid var(--st-linea-suave);
    }
    li span:first-of-type {
      flex: 1;
      overflow-wrap: anywhere;
    }
    li i {
      width: 10px;
      height: 10px;
      border-radius: 3px;
    }
    p {
      text-align: center;
      font-size: 13px;
      color: var(--st-texto-sec);
    }
  `,
})
export class Dona3dComponent {
  readonly rebanadas = input.required<{ nombre: string; valor: number }[]>();
  readonly capas = Array.from({ length: 15 }, (_, i) => 14 - i);
  readonly arcos = computed(() => {
    const datos = this.rebanadas().filter((r) => r.valor > 0);
    const total = datos.reduce((suma, r) => suma + r.valor, 0);
    if (!total)
      return [
        { nombre: '', valor: 0, porcentaje: 0, tapa: 'var(--st-linea)', lado: 'var(--st-linea-fuerte)', dash: 'none', inicio: 0 },
      ];
    // Los arcos usan conteos exactos; los enteros de la leyenda se reparten por mayor resto.
    const cuotas = datos.map((r) => (r.valor * 100) / total);
    const porcentajes = cuotas.map(Math.floor);
    const restantes = 100 - porcentajes.reduce((a, b) => a + b, 0);
    const restos = cuotas.map((cuota, i) => ({ i, resto: cuota - porcentajes[i] }));
    for (const { i } of restos.sort((a, b) => b.resto - a.resto).slice(0, restantes)) porcentajes[i]++;
    let acumulado = 0;
    return datos.map((r, i) => {
      const inicio = (-circunferencia * acumulado) / total;
      acumulado += r.valor;
      return {
        ...r,
        porcentaje: porcentajes[i],
        inicio,
        dash: (circunferencia * r.valor) / total + ' ' + circunferencia,
        tapa: tapas[i],
        lado: lados[i],
      };
    });
  });
  readonly mayor = computed(() => {
    const mayor = this.arcos().reduce((a, b) => (a.valor >= b.valor ? a : b));
    return mayor.valor ? mayor : null;
  });
}
