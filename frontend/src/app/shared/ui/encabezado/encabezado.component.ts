import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-encabezado',
  standalone: true,
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="st-encabezado">
      <div class="st-encabezado__titulos">
        @if (regreso(); as enlace) {
          <a class="st-encabezado__regreso" [routerLink]="enlace.ruta">
            <span aria-hidden="true">‹</span>{{ enlace.texto }}
          </a>
        }
        @if (contexto(); as texto) {
          <span class="st-encabezado__contexto">{{ texto }}</span>
        }
        <h1 class="st-encabezado__titulo" [class.st-encabezado__titulo--chico]="tamano() === 'chico'">{{ titulo() }}</h1>
      </div>
      <div class="st-encabezado__acciones"><ng-content select="[acciones]" /></div>
    </header>
  `,
})
export class EncabezadoComponent {
  readonly titulo = input.required<string>();
  readonly contexto = input<string | null>(null);
  readonly regreso = input<{ ruta: string; texto: string } | null>(null);
  readonly tamano = input<'normal' | 'chico'>('normal');
}
