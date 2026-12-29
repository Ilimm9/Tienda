import { CurrencyPipe } from '@angular/common';
import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ContextoService } from '../../contexto/contexto.service';
import { textoDocumento } from '../compras/compras.models';
import { VentanaCompraComponent } from '../compras/ventana-compra.component';
import { PreciosService, Validado, VistaDeshacer } from './precios.service';

/** «Deshacer validación»: dice a qué regresa el producto, o qué lo impide, antes de pedir el motivo. */
@Component({
  selector: 'app-deshacer-validacion',
  imports: [CurrencyPipe, FormsModule, VentanaCompraComponent],
  templateUrl: './deshacer-validacion.component.html',
  styleUrl: './ventanas-validados.css',
})
export class DeshacerValidacionComponent {
  private readonly service = inject(PreciosService);
  private readonly context = inject(ContextoService);
  readonly validado = input<Validado | null>(null);
  readonly cerrar = output<void>();
  readonly historial = output<Validado>();
  readonly deshecho = output<Validado>();
  /** Alguien más ya la deshizo: la lista debe recargarse. */
  readonly cambio = output<void>();

  readonly vista = signal<VistaDeshacer | null>(null);
  readonly motivo = signal('');
  readonly guardando = signal(false);
  readonly error = signal<string | null>(null);
  readonly subtitulo = computed(() => {
    const v = this.validado();
    return v ? `${v.producto} · ${textoDocumento(v)}` : '';
  });
  readonly efectos = computed(() => {
    const [v, vista] = [this.validado(), this.vista()];
    if (!v || !vista) return [];
    const documento = textoDocumento(v);
    const otros = vista.otros_validados;
    const efectos = ['Vuelve a «Por validar».'];
    if (vista.solo_reabre) efectos.push('El costo y el precio de hoy no cambian: vienen de una compra más reciente.');
    else if (!vista.precio_anterior) efectos.push('Queda sin precio y no aparece en Ventas hasta que lo valides otra vez.');
    efectos.push(
      otros
        ? `Para editar los productos de ${documento} falta deshacer ${otros} ${otros === 1 ? 'producto' : 'productos'} más.`
        : `Los productos de ${documento} se podrán editar otra vez.`,
    );
    if (vista.etiqueta_cambiada && vista.precio_anterior) efectos.push(`Regresa la etiqueta del anaquel a $${vista.precio_anterior.toFixed(2)}.`);
    efectos.push('Las ventas ya cobradas no cambian.');
    return efectos;
  });

  constructor() {
    effect((alLimpiar) => {
      const validado = this.validado();
      untracked(() => {
        this.vista.set(null);
        this.motivo.set('');
        this.error.set(null);
        const pedido = validado && this.revisar(validado);
        if (pedido) alLimpiar(() => pedido.unsubscribe());
      });
    });
  }

  private revisar(validado: Validado) {
    const negocio = this.context.negocio()?.id;
    if (!negocio) return null;
    return this.service.reviewUndo(negocio, validado.id).subscribe({
      next: (vista) => this.vista.set(vista),
      error: (response) => this.fallar(response, 'No fue posible revisar la validación. Intenta de nuevo.'),
    });
  }

  deshacer(): void {
    const negocio = this.context.negocio()?.id;
    const validado = this.validado();
    const motivo = this.motivo().trim();
    if (!negocio || !validado || !motivo || this.guardando()) return;
    this.guardando.set(true);
    this.error.set(null);
    this.service.undo(negocio, validado.id, motivo).subscribe({
      next: () => {
        this.guardando.set(false);
        this.deshecho.emit(validado);
      },
      error: (response) => {
        this.guardando.set(false);
        this.fallar(response, 'No fue posible deshacer la validación. Intenta de nuevo.');
      },
    });
  }

  private fallar(response: { error?: { codigo?: string; mensaje?: string } }, mensaje: string): void {
    const { codigo, mensaje: recibido } = response.error ?? {};
    const vista = this.vista();
    // El producto cambió con la ventana abierta: se explica igual que al abrirla.
    if (codigo === 'NO_DESHACER' && vista) this.vista.set({ ...vista, impedimento: recibido ?? mensaje });
    else this.error.set(recibido ?? mensaje);
    if (codigo === 'NO_VALIDADO') {
      this.vista.set(null);
      this.cambio.emit();
    }
  }
}
