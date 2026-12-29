import { CurrencyPipe } from '@angular/common';
import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { ContextoService } from '../../contexto/contexto.service';
import { fechaEnNegocio } from '../../shared/fecha-negocio';
import { textoDocumento } from '../compras/compras.models';
import { VentanaCompraComponent } from '../compras/ventana-compra.component';
import { PriceHistoryItem, PreciosService } from './precios.service';

const TIPOS: Record<PriceHistoryItem['origen'], string> = {
  ALTA_INICIAL: 'Alta del producto',
  COMPRA_AUTORIZADA: 'Validación de compra',
  AJUSTE_PRECIO_MANUAL: 'Cambio manual',
  CARGA_MASIVA: 'Carga masiva',
  VALIDACION_DESHECHA: 'Validación deshecha',
};

/** «Historial de costo y precio» de un producto en la sucursal, del cambio más reciente al más viejo. */
@Component({
  selector: 'app-historial-precios',
  imports: [CurrencyPipe, VentanaCompraComponent],
  templateUrl: './historial-precios.component.html',
  styleUrl: './ventanas-validados.css',
})
export class HistorialPreciosComponent {
  private readonly service = inject(PreciosService);
  private readonly context = inject(ContextoService);
  readonly producto = input<{ producto_negocio_id: string; producto: string } | null>(null);
  readonly sucursal = input('');
  readonly cerrar = output<void>();

  readonly eventos = signal<PriceHistoryItem[] | null>(null);
  readonly error = signal<string | null>(null);
  readonly subtitulo = computed(() => [this.producto()?.producto, this.sucursal()].filter(Boolean).join(' · '));
  readonly filas = computed(() => {
    const zona = this.context.negocio()?.zona_horaria;
    let costo: number | null = null;
    // Un cambio manual solo toca el precio: el costo de ese momento es el del cambio anterior.
    return [...(this.eventos() ?? [])]
      .reverse()
      .map((e) => {
        costo = e.costo_nuevo ?? costo;
        return { id: e.id, fecha: fechaEnNegocio(e.creado_en, zona, true), tipo: TIPOS[e.origen] ?? e.origen, nota: this.nota(e), costo, precio: e.precio_nuevo ?? null, usuario: e.usuario || '—' };
      })
      .reverse();
  });

  constructor() {
    effect((alLimpiar) => {
      const producto = this.producto();
      untracked(() => {
        this.eventos.set(null);
        this.error.set(null);
        const negocio = this.context.negocio()?.id;
        const sucursal = this.context.sucursal()?.id;
        if (!producto || !negocio || !sucursal) return;
        const pedido = this.service.history(negocio, sucursal, producto.producto_negocio_id).subscribe({
          next: ({ items }) => this.eventos.set(items),
          error: () => this.error.set('No fue posible cargar el historial. Intenta de nuevo.'),
        });
        alLimpiar(() => pedido.unsubscribe());
      });
    });
  }

  private nota(e: PriceHistoryItem): string {
    const documento = e.folio_documento ? textoDocumento({ tipo_documento: e.tipo_documento ?? '', folio_documento: e.folio_documento }) : '';
    // En una validación el motivo solo se pide al vender bajo costo.
    const motivo = e.motivo && e.origen === 'COMPRA_AUTORIZADA' ? `Bajo costo: ${e.motivo}` : e.motivo;
    return [documento, motivo].filter(Boolean).join(' · ');
  }
}
