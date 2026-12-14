import { Component, input, model } from '@angular/core';

@Component({
  selector: 'app-paginador-equipo',
  template: `@if (total() > 10) {
    <nav aria-label="Paginación" class="st-tabla__pie">
      <span>{{ (pagina() - 1) * 10 + 1 }}–{{ min(pagina() * 10, total()) }} de {{ total() }}</span>
      <span>
        <button
          class="st-boton st-boton--icono"
          aria-label="Página anterior"
          [disabled]="pagina() === 1"
          (click)="pagina.set(pagina() - 1)"
        >
          <i class="pi pi-chevron-left"></i>
        </button>
        <button
          class="st-boton st-boton--icono"
          aria-label="Página siguiente"
          [disabled]="pagina() * 10 >= total()"
          (click)="pagina.set(pagina() + 1)"
        >
          <i class="pi pi-chevron-right"></i>
        </button>
      </span>
    </nav>
  }`,
  styles: ['nav { border-top:.0625rem solid var(--st-linea-suave) }'],
})
export class PaginadorEquipo {
  readonly total = input.required<number>();
  readonly pagina = model(1);
  readonly min = Math.min;
}
