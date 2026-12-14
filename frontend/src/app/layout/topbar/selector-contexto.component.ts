import { Component, ElementRef, effect, inject, input, output, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

import { ContextoService } from '../../contexto/contexto.service';

/**
 * Modal para cambiar de sucursal o de empresa, sobre `<dialog>` nativo (Esc, foco atrapado y
 * fondo inerte los aporta el navegador). La topbar decide qué hacer con cada elección.
 */
@Component({
  selector: 'app-selector-contexto',
  imports: [RouterLink],
  templateUrl: './selector-contexto.component.html',
  styleUrl: './selector-contexto.component.css',
})
export class SelectorContextoComponent {
  readonly contexto = inject(ContextoService);
  readonly abierto = input(false);
  readonly cerrar = output<void>();
  readonly elegirNegocio = output<string>();
  readonly elegirSucursal = output<string>();

  private readonly dialogo = viewChild.required<ElementRef<HTMLDialogElement>>('dialogo');

  constructor() {
    effect(() => {
      const dialogo = this.dialogo().nativeElement;
      if (this.abierto() && !dialogo.open) dialogo.showModal();
      else if (!this.abierto() && dialogo.open) dialogo.close();
    });
  }

  /** Un clic en el velo cae sobre el propio `<dialog>`, fuera de su caja. */
  alClic(evento: MouseEvent): void {
    const dialogo = this.dialogo().nativeElement;
    if (evento.target === dialogo) dialogo.close();
  }
}
