import { CommonModule } from '@angular/common';
import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { ContextoService } from '../../contexto/contexto.service';
import { PERMISOS } from '../../contexto/permisos';
import { PuedeDirective } from '../../contexto/puede.directive';
import { aMilesimas, esGranel, resumenCantidades, simboloVenta, textoCantidad } from '../../shared/medida';
import { money, TASAS_IEPS, TASAS_IVA } from './impuestos';
import {
  EditPurchaseRequest,
  esSinComprobante,
  PurchaseRow,
  PurchaseView,
  PurchaseViewRow,
  textoDocumento,
  textoTotalDocumento,
  TIPOS_DOCUMENTO,
} from './compras.models';
import { ComprasService, guardarArchivo } from './compras.service';
import { CompraComprobantesComponent } from './compra-comprobantes.component';
import { VentanaCompraComponent } from './ventana-compra.component';

export type TipoAccion = 'ver' | 'editar' | 'suspender' | 'reactivar';
export interface AccionCompra {
  tipo: TipoAccion;
  compra: PurchaseRow;
}

/** Renglón editable: empaques, costo e impuestos (en %); lo demás se conserva tal cual. */
interface RenglonEditable {
  fila: PurchaseViewRow;
  empaques: number;
  /** Peso o medida recibida; solo a granel. */
  recibida: number | null;
  costo: number;
  porPrecio: boolean;
  ieps: number | 'cuota';
  iva: number;
}

const ETIQUETAS_COSTO: Record<string, string> = {
  PENDIENTE: 'Por validar',
  AUTORIZADA: 'Validado',
  CANCELADA: 'Cancelado',
};

/** Ventanas Detalle, Editar, Suspender y Reactivar de una compra (tablero 07, formato del tablero 12). */
@Component({
  selector: 'app-compra-ventanas',
  standalone: true,
  imports: [CommonModule, CompraComprobantesComponent, FormsModule, PuedeDirective, RouterLink, VentanaCompraComponent],
  templateUrl: './compra-ventanas.component.html',
})
export class CompraVentanasComponent {
  readonly P = PERMISOS;
  readonly tasasIeps = TASAS_IEPS;
  readonly tasasIva = TASAS_IVA;
  readonly tiposDocumento = TIPOS_DOCUMENTO;
  readonly textoTotalDocumento = textoTotalDocumento;
  readonly paymentMethods = ['EFECTIVO', 'TRANSFERENCIA', 'TARJETA', 'CREDITO', 'OTRO'];
  private readonly service = inject(ComprasService);
  private readonly context = inject(ContextoService);
  readonly accion = input<AccionCompra | null>(null);
  readonly cerrar = output<void>();
  /** Cambiaron los comprobantes: la lista se actualiza sin cerrar la ventana. */
  readonly comprobantesCambiados = output<void>();
  /** Se emite después de editar, suspender o reactivar para recargar la lista. */
  readonly cambio = output<string>();
  readonly tipo = signal<TipoAccion | null>(null);
  readonly compra = signal<PurchaseView | null>(null);
  readonly cargando = signal(false);
  readonly guardando = signal(false);
  readonly error = signal<string | null>(null);
  readonly motivo = signal('');
  readonly encabezado = signal({
    tipo_documento: 'TICKET',
    folio_documento: '',
    fecha_documento: '',
    fecha_recepcion: '',
    forma_pago: 'EFECTIVO',
    numero_cuenta: '',
    observaciones: '',
  });
  readonly documento = signal<number | null>(null);
  readonly productosModificados = signal(false);
  readonly renglones = signal<RenglonEditable[]>([]);

  readonly tieneCaja = computed(() => this.renglones().some((r) => !!r.fila.caja_surtida_id));
  readonly suspendida = computed(() => this.compra()?.estado === 'SUSPENDIDA');
  readonly pendientes = computed(
    () => this.compra()?.renglones.filter((r) => r.estado_costo === 'PENDIENTE').length ?? 0,
  );
  readonly validados = computed(
    () => this.compra()?.renglones.filter((r) => r.estado_costo === 'AUTORIZADA').length ?? 0,
  );
  readonly cancelados = computed(
    () => this.compra()?.renglones.filter((r) => r.estado_costo === 'CANCELADA').length ?? 0,
  );
  readonly esGranel = esGranel;
  readonly simboloVenta = simboloVenta;
  /** «12 piezas · 48.500 kg». */
  readonly recibido = computed(() =>
    resumenCantidades(
      (this.compra()?.renglones ?? []).map((r) => ({
        cantidad: r.cantidad_recibida ?? r.piezas_buenas,
        ventaPor: r.venta_por,
      })),
    ),
  );
  /** Cómo vienen los impuestos en este ticket; se corrige junto con los productos. */
  readonly ivaIncluido = signal(false);
  readonly iepsIncluido = signal(false);
  /** Con algún costo validado los productos quedan bloqueados; solo se corrige el documento. */
  readonly bloqueada = computed(() => this.validados() > 0);
  /** El tipo elegido al editar: sin comprobante no hay folio que escribir ni impuestos. */
  readonly sinComprobante = computed(() => esSinComprobante(this.encabezado().tipo_documento));
  readonly quitaImpuestos = computed(() => {
    const compra = this.compra();
    return this.sinComprobante() && !this.bloqueada() && Number(compra?.ieps ?? 0) + Number(compra?.iva ?? 0) > 0;
  });
  readonly titulo = computed(() => {
    const compra = this.compra();
    const documento = compra ? textoDocumento(compra) : 'Compra';
    switch (this.tipo()) {
      case 'editar':
        return `Editar ${documento}`;
      case 'suspender':
        return `Suspender ${documento}`;
      case 'reactivar':
        return `Reactivar ${documento}`;
      default:
        return documento;
    }
  });
  readonly subtitulo = computed(() => {
    const compra = this.compra();
    if (!compra) return '';
    return `${compra.proveedor ?? ''} · recibida ${compra.fecha_recepcion.slice(0, 10).split('-').reverse().join('/')}`;
  });

  constructor() {
    effect(() => {
      const accion = this.accion();
      untracked(() => (accion ? this.abrir(accion) : this.tipo.set(null)));
    });
  }

  private abrir(accion: AccionCompra): void {
    const negocio = this.context.negocio()?.id;
    if (!negocio) return;
    this.tipo.set(accion.tipo);
    this.error.set(null);
    this.motivo.set('');
    this.cargando.set(true);
    this.compra.set(null);
    this.service.view(negocio, accion.compra.id).subscribe({
      next: (compra) => {
        this.compra.set(compra);
        this.prepararEdicion(compra);
        this.cargando.set(false);
      },
      error: () => {
        this.error.set('No fue posible cargar la compra.');
        this.cargando.set(false);
      },
    });
  }
  /** Vuelve a leer la compra sin quitarla de la vista. */
  recargar(): void {
    const negocio = this.context.negocio()?.id;
    const actual = this.compra();
    if (!negocio || !actual) return;
    this.comprobantesCambiados.emit();
    this.service.view(negocio, actual.id).subscribe({
      next: (compra) => {
        if (this.compra()?.id === compra.id) this.compra.set(compra);
      },
      error: () => this.error.set('No fue posible actualizar la compra.'),
    });
  }
  private prepararEdicion(compra: PurchaseView): void {
    this.documento.set(compra.total_documento ?? null);
    this.productosModificados.set(false);
    this.ivaIncluido.set(!!compra.iva_incluido);
    this.iepsIncluido.set(!!compra.ieps_incluido);
    this.encabezado.set({
      tipo_documento: compra.tipo_documento,
      folio_documento: compra.folio_documento,
      fecha_documento: compra.fecha_documento.slice(0, 10),
      fecha_recepcion: compra.fecha_recepcion.slice(0, 10),
      forma_pago: compra.forma_pago,
      numero_cuenta: compra.numero_cuenta ?? '',
      observaciones: compra.observaciones ?? '',
    });
    this.renglones.set(
      compra.renglones.map((fila) => ({
        fila,
        empaques: Number(fila.cantidad_empaques),
        recibida: fila.cantidad_recibida ?? null,
        costo: Number(fila.importe_renglon ?? fila.costo_empaque),
        porPrecio: fila.importe_renglon == null,
        // Compra anterior sin tasas por renglón: arranca sin IEPS e IVA 16 %, lo más común.
        ieps: fila.ieps_cuota ? 'cuota' : fila.impuestos_por_renglon ? Math.round(Number(fila.tasa_ieps) * 1000) / 10 : 0,
        iva: fila.impuestos_por_renglon ? Math.round(Number(fila.tasa_iva) * 100) : 16,
      })),
    );
  }

  /** A granel capturado solo con lo recibido y su importe. Con varias cajas o precio por empaque se ven los empaques. */
  soloMedida(fila: PurchaseViewRow): boolean {
    return esGranel(fila.venta_por) && Number(fila.cantidad_empaques) === 1 && fila.importe_renglon != null;
  }

  /** Lo que entró del renglón: «24» piezas o «48.500 kg». */
  entrada(fila: PurchaseViewRow): string {
    return esGranel(fila.venta_por)
      ? textoCantidad(fila.cantidad_recibida ?? 0, fila.venta_por)
      : `${fila.piezas_buenas}`;
  }

  ir(tipo: TipoAccion): void {
    this.error.set(null);
    this.motivo.set('');
    this.tipo.set(tipo);
  }
  cerrarVentana(): void {
    this.tipo.set(null);
    this.cerrar.emit();
  }
  /** Tono del estado del costo: por validar en amarillo, validado en verde, cancelado neutro. */
  tonoCosto(estado: string): 'aviso' | 'verde' | 'neutro' {
    return estado === 'PENDIENTE' ? 'aviso' : estado === 'AUTORIZADA' ? 'verde' : 'neutro';
  }
  etiquetaCosto(estado: string): string {
    return ETIQUETAS_COSTO[estado] ?? 'Sin costo';
  }
  cambiarEncabezado(campo: string, valor: string): void {
    this.encabezado.update((actual) => ({ ...actual, [campo]: valor }));
  }
  cambiarTipo(tipo: string): void {
    this.cambiarEncabezado('tipo_documento', tipo);
    const compra = this.compra();
    // El folio interno no es el impreso: al pasar a ticket o factura se escribe el del papel.
    if (
      compra &&
      esSinComprobante(compra.tipo_documento) &&
      !esSinComprobante(tipo) &&
      this.encabezado().folio_documento === compra.folio_documento
    )
      this.cambiarEncabezado('folio_documento', '');
  }
  cambiarRenglon(indice: number, cambios: Partial<RenglonEditable>): void {
    if (this.renglones()[indice]?.fila.caja_surtida_id || this.bloqueada()) return;
    this.productosModificados.set(true);
    this.renglones.update((renglones) => renglones.map((r, i) => (i === indice ? { ...r, ...cambios } : r)));
  }

  cambiarIncluido(impuesto: 'iva' | 'ieps', incluido: boolean): void {
    if (this.bloqueada() || this.tieneCaja()) return;
    (impuesto === 'iva' ? this.ivaIncluido : this.iepsIncluido).set(incluido);
    this.productosModificados.set(true);
  }
  alternarModo(i: number, r: RenglonEditable) {
    if (r.empaques > 0)
      this.cambiarRenglon(i, {
        porPrecio: !r.porPrecio,
        costo: money(r.porPrecio ? r.costo * r.empaques : r.costo / r.empaques),
      });
  }
  guardarEdicion(): void {
    const compra = this.compra();
    const negocio = this.context.negocio()?.id;
    if (!compra || !negocio || this.guardando()) return;
    const encabezado = this.encabezado();
    const sinComprobante = this.sinComprobante();
    if (!sinComprobante && !encabezado.folio_documento.trim()) {
      this.error.set('El folio es obligatorio.');
      return;
    }
    const request: EditPurchaseRequest = {
      ...encabezado,
      folio_documento: sinComprobante ? '' : encabezado.folio_documento,
      total_documento: this.documento(),
      numero_cuenta: encabezado.numero_cuenta || null,
      observaciones: encabezado.observaciones || null,
      motivo: this.motivo().trim() || null,
    };
    if ((compra.total_documento != null || this.documento() != null) && !(Number(this.documento()) > 0)) {
      this.error.set(sinComprobante ? 'Captura el total pagado.' : 'Captura el total del ticket.');
      return;
    }
    if (!this.bloqueada() && (this.productosModificados() || this.quitaImpuestos())) {
      const sinMedida = this.renglones().find(
        ({ fila, recibida }) =>
          esGranel(fila.venta_por) && !(Number(recibida) > 0 && aMilesimas(Number(recibida)) / 1000 === Number(recibida)),
      );
      if (sinMedida) {
        this.error.set(
          `Revisa lo recibido de ${sinMedida.fila.producto}: debe ser mayor a 0 y con hasta 3 decimales.`,
        );
        return;
      }
      request.iva_incluido = !sinComprobante && this.ivaIncluido();
      request.ieps_incluido = !sinComprobante && this.iepsIncluido();
      request.detalles = this.renglones()
        .filter((r) => !r.fila.caja_surtida_id)
        .map(({ fila, empaques, recibida, costo, porPrecio, ieps, iva }) => ({
          id: fila.id,
          producto_negocio_id: fila.producto_negocio_id,
          unidad_medida_id: fila.unidad_medida_id,
          cantidad_empaques: Number(empaques),
          cantidad_recibida: esGranel(fila.venta_por) ? Number(recibida) : undefined,
          por_precio_empaque: porPrecio,
          importe_renglon: porPrecio ? null : Number(costo),
          costo_empaque: porPrecio ? Number(costo) : money(costo / empaques),
          descuento: Number(fila.descuento),
          piezas_danadas: fila.piezas_danadas,
          piezas_faltantes: fila.piezas_faltantes,
          numero_lote: fila.numero_lote,
          fecha_caducidad: fila.fecha_caducidad ? fila.fecha_caducidad.slice(0, 10) : null,
          producto_nuevo: false,
          nombre_producto_nuevo: '',
          codigo_barras_nuevo: '',
          ieps_cuota: !sinComprobante && ieps === 'cuota',
          tasa_ieps: sinComprobante || ieps === 'cuota' ? 0 : Number(ieps) / 100,
          tasa_iva: sinComprobante ? 0 : Number(iva) / 100,
        }));
    }
    this.ejecutar(this.service.edit(negocio, compra.id, request), 'Compra actualizada.');
  }
  confirmarSuspension(): void {
    const compra = this.compra();
    const negocio = this.context.negocio()?.id;
    if (!compra || !negocio || !this.motivo().trim()) return;
    this.ejecutar(this.service.suspend(negocio, compra.id, this.motivo().trim()), 'Compra suspendida.');
  }
  confirmarReactivacion(): void {
    const compra = this.compra();
    const negocio = this.context.negocio()?.id;
    if (!compra || !negocio) return;
    this.ejecutar(this.service.reactivate(negocio, compra.id, this.motivo().trim()), 'Compra reactivada.');
  }
  private ejecutar(peticion: ReturnType<ComprasService['edit']>, mensaje: string): void {
    if (this.guardando()) return;
    this.guardando.set(true);
    this.error.set(null);
    peticion.subscribe({
      next: () => {
        this.guardando.set(false);
        this.tipo.set(null);
        this.cambio.emit(mensaje);
        this.cerrar.emit();
      },
      error: (respuesta) => {
        this.guardando.set(false);
        this.error.set(respuesta.error?.mensaje ?? 'No fue posible guardar los cambios.');
      },
    });
  }
  descargarExcel(): void {
    const compra = this.compra();
    const negocio = this.context.negocio()?.id;
    const sucursal = this.context.sucursal()?.id;
    if (!compra || !negocio || !sucursal) return;
    this.service
      .exportar(negocio, {
        sucursal_id: sucursal,
        compra_id: [compra.id],
        comprobacion: true,
        incluir_suspendidas: true,
      })
      .subscribe({
        next: (archivo) => guardarArchivo(archivo, `compra-${compra.folio_documento}.xlsx`),
        error: () => this.error.set('No fue posible generar el Excel.'),
      });
  }
}
