import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ContextoService } from '../../contexto/contexto.service';

/** Cubo isométrico: tapa, cara izquierda y cara derecha a partir del vértice superior. */
function cubo(x: number, y: number, a: number) {
  const p = (...v: number[]) => v.join(' ');
  return {
    tapa: p(x, y, x + a, y + a / 2, x, y + a, x - a, y + a / 2),
    izq: p(x - a, y + a / 2, x, y + a, x, y + 2 * a, x - a, y + 1.5 * a),
    der: p(x, y + a, x + a, y + a / 2, x + a, y + 1.5 * a, x, y + 2 * a),
  };
}

/**
 * Aviso para quien todavía no termina el alta: invita al asistente (empresa y primera sucursal).
 * A un invitado sin sucursal solo le explica a quién pedirla.
 */
@Component({
  selector: 'app-aviso-espacio',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="espacio" aria-labelledby="aviso-espacio-titulo">
      <svg class="cajas" viewBox="2 -2 128 110" aria-hidden="true">
        @for (c of cajas; track $index) {
          <g [class]="c.clase">
            <polygon [attr.points]="c.izq" class="izq" />
            <polygon [attr.points]="c.der" class="der" />
            <polygon [attr.points]="c.tapa" class="tapa" />
          </g>
        }
      </svg>
      <div class="texto">
        <h2 id="aviso-espacio-titulo">{{ mensaje().titulo }}</h2>
        <p>{{ texto() || mensaje().texto }}</p>
      </div>
      @if (mensaje().boton; as boton) {
        <a class="st-boton st-boton--primario" routerLink="/configuracion-inicial">{{ boton }}</a>
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
      color: var(--st-tinta);
    }
    .espacio {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 1.25rem 2rem;
      padding: 1.5rem 2rem 1.5rem 1.5rem;
      border-radius: var(--st-radio-tarjeta);
      background: var(--st-superficie);
    }
    .cajas {
      flex: none;
      width: 6.5rem;
      height: auto;
    }
    .texto {
      flex: 1 1 18rem;
      min-width: 0;
    }
    h2 {
      margin: 0 0 0.375rem;
      font-size: 1.5rem;
      font-weight: 600;
      letter-spacing: -0.02em;
      line-height: 1.15;
    }
    p {
      margin: 0;
      max-width: 42rem;
      color: var(--st-texto-sec);
      font-size: 0.9375rem;
      line-height: 1.5;
    }
    .st-boton {
      flex: none;
    }
    .fuerte .tapa { fill: var(--st-graf-2); }
    .fuerte .izq { fill: var(--st-graf-1); }
    .fuerte .der { fill: var(--st-graf-1-lado); }
    .gris .tapa { fill: var(--st-linea-suave); }
    .gris .izq { fill: var(--st-linea-fuerte); }
    .gris .der { fill: var(--st-graf-3-lado); }
    .claro .tapa { fill: var(--st-graf-3); }
    .claro .izq { fill: var(--st-graf-barra); }
    .claro .der { fill: var(--st-graf-3-lado); }
    .hueco polygon {
      fill: none;
      stroke: var(--st-texto-tenue);
      stroke-width: 1.25;
      stroke-dasharray: 4 3;
      stroke-linejoin: round;
    }
    .hueco .tapa { fill: var(--st-acento-suave); }
    @media (width < 40rem) {
      .espacio {
        padding: 1.375rem;
      }
      .st-boton {
        width: 100%;
      }
    }
  `,
})
export class AvisoEspacioComponent {
  private readonly contexto = inject(ContextoService);
  /** Reemplaza el texto según la pantalla; el título y el botón dependen del estado del alta. */
  readonly texto = input('');

  // Dos cajas al fondo, una al frente y el hueco punteado de la que falta: tu espacio.
  readonly cajas = [
    { ...cubo(66, 30, 30), clase: 'gris' },
    { ...cubo(96, 45, 30), clase: 'fuerte' },
    { ...cubo(66, 0, 30), clase: 'hueco' },
    { ...cubo(36, 45, 30), clase: 'claro' },
  ];

  readonly mensaje = computed(() => {
    switch (this.contexto.estadoAlta()) {
      case 'requiere_sucursal':
        return {
          titulo: 'Falta tu primera sucursal',
          texto: 'Agrégala para empezar a registrar compras, ventas e inventario.',
          boton: 'Crear sucursal',
        };
      case 'sin_asignacion':
        return {
          titulo: 'Aún no tienes una sucursal asignada',
          texto: `Tu cuenta ya pertenece a ${this.contexto.negocio()?.nombre_comercial ?? 'un negocio'}. Pide al administrador que te asigne una sucursal.`,
          boton: '',
        };
      default:
        return {
          titulo: 'Crea tu espacio de trabajo',
          texto: 'Registra tu negocio y su primera sucursal para ver aquí tus compras, ventas e inventario.',
          boton: 'Crear espacio',
        };
    }
  });
}
