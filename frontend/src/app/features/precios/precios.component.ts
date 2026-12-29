import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ContextoService } from '../../contexto/contexto.service';
import { PERMISOS } from '../../contexto/permisos';
import { PuedeDirective } from '../../contexto/puede.directive';
import { compararCosto, margenDePrecio, precioConMargen, REGLA_INICIAL, ReglaPrecios } from './precio-sugerido';
import { textoDocumento } from '../compras/compras.models';
import { ComprasService, guardarArchivo } from '../compras/compras.service';
import { hoyEnNegocio } from '../../shared/fecha-negocio';
import { esGranel, resumenCantidades, simboloVenta } from '../../shared/medida';
import { EncabezadoComponent } from '../../shared/ui/encabezado/encabezado.component';
import { VentanaCompraComponent } from '../compras/ventana-compra.component';
import { bajoCosto, costoPorConfirmar, esFijo, pideRevision, Renglon, sinCambios, sinPrecio, textoCambio, Ticket } from './precios.models';
import { RevisionCostosComponent } from './revision-costos.component';
import { ValidadosComponent } from './validados.component';
import { Autorizacion, FiltroPendientes, PriceHistoryItem, PriceProposal, PreciosService } from './precios.service';

/** Filtros por cambio de costo. */
type Cambio = 'todos' | 'sube' | 'baja' | 'igual' | 'nuevo' | 'sin-precio';
const CAMBIOS: { id: Cambio; texto: string; incluye: (r: Renglon) => boolean }[] = [
  { id: 'todos', texto: 'Todos', incluye: () => true },
  { id: 'sube', texto: 'Subió', incluye: (r) => tipoCambio(r) === 'sube' },
  { id: 'baja', texto: 'Bajó', incluye: (r) => tipoCambio(r) === 'baja' },
  { id: 'igual', texto: 'Igual', incluye: (r) => tipoCambio(r) === 'igual' },
  { id: 'nuevo', texto: 'Primer costo', incluye: (r) => tipoCambio(r) === 'nuevo' },
  { id: 'sin-precio', texto: 'Sin precio', incluye: (r) => !(r.precioAnterior > 0) },
];
interface GrupoVisible extends Ticket {
  /** Renglones del ticket que siguen por validar pero no pasan el filtro. */
  ocultos: number;
}
/** Lo que se quiere validar: un renglón, un ticket o una selección. */
interface Peticion {
  clave: string;
  ids: string[];
  /** Solo al validar un ticket: el servidor exige que los renglones sean de esa compra. */
  compraId?: string;
  mensaje: string;
}

const tipoCambio = (r: Renglon) => compararCosto(r.costo, r.costoAnterior).tipo;
const tamanoCambio = (r: Renglon) => compararCosto(r.costo, r.costoAnterior).porcentaje;
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const sinAcentos = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const numero = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};
const AVISOS_POSTERIOR: Record<Renglon['posterior'], string> = {
  '': '',
  VALIDADA: 'Ya se validó una compra más reciente: el costo y el precio vigentes no cambiarán.',
  PENDIENTE: 'Hay una compra más reciente por validar. Quedará el costo de esa.',
  MISMO_TICKET: 'El ticket trae este producto dos veces. Quedará el costo más alto.',
};
const TEXTOS_CONSERVAR = { PESOS: 'conserva la ganancia en pesos', PORCENTAJE: 'conserva el porcentaje sobre el costo' };
const TEXTOS_REDONDEO = { PESO: 'redondea hacia arriba al peso', CINCUENTA: 'redondea hacia arriba a 50 centavos', NINGUNO: 'no redondea' };

/** Rechazos que indican datos viejos en la pantalla. */
const RECARGAR = new Set(['COSTO_CAMBIADO', 'NO_PENDIENTE', 'PRECIO_EN_CERO', 'PRECIO_BAJO_COSTO', 'COSTO_POR_CONFIRMAR']);

const porcentaje = (tasa: number): string => `${Math.round(tasa * 1000) / 10} %`;

@Component({
  selector: 'app-precios',
  standalone: true,
  imports: [PuedeDirective, CommonModule, FormsModule, RouterLink, EncabezadoComponent, RevisionCostosComponent, ValidadosComponent, VentanaCompraComponent],
  templateUrl: './precios.component.html',
  styleUrls: ['./campo-numero.css', './lista-costos.css', './precios.component.css'],
})
export class PreciosComponent {
  readonly P = PERMISOS;
  readonly fijo = esFijo;
  readonly textoCambio = textoCambio;
  readonly plural = plural;
  private readonly service = inject(PreciosService);
  private readonly context = inject(ContextoService);
  private readonly compras = inject(ComprasService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly parametros = toSignal(this.route.queryParamMap);
  /** La pestaña va en la dirección: así «Ver en Validados» y el botón Atrás llegan a la correcta. */
  readonly enValidados = computed(() => this.parametros()?.get('vista') === 'validados');
  readonly validados = viewChild(ValidadosComponent);
  readonly totalValidados = signal(0);
  readonly sucursalNombre = computed(() => this.context.sucursal()?.nombre ?? null);
  readonly autoriza = computed(() => this.context.puede(PERMISOS.precioAutorizar));
  readonly regla = signal<ReglaPrecios>(REGLA_INICIAL);
  /** La regla de Configuración > Precios con la que se calculó el sugerido. */
  readonly textoRegla = computed(() => {
    const regla = this.regla();
    return `Si el costo sube, el sugerido ${TEXTOS_CONSERVAR[regla.conservar]} y ${TEXTOS_REDONDEO[regla.redondeo]}. Si baja o se mantiene, el precio se queda igual.`;
  });
  readonly renglones = signal<Renglon[]>([]);
  readonly tickets = signal<Ticket[]>([]);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly aviso = signal<string | null>(null);
  readonly saving = signal<string | null>(null);
  readonly seleccion = signal(new Set<string>());
  readonly plegados = signal(new Set<string>());
  readonly margenMasivo = signal(30);
  readonly filtro = signal<FiltroPendientes>({});
  readonly cambio = signal<Cambio>('todos');
  readonly orden = signal<'cambio' | 'fecha'>('cambio');
  readonly proveedores = computed(() =>
    [...new Map(this.tickets().map((t) => [t.proveedorId, t.proveedor]))]
      .map(([id, nombre]) => ({ id, nombre }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre)),
  );
  /** Renglones que pasan proveedor, fechas y texto; sobre ellos cuentan los filtros por cambio. */
  private readonly filtrados = computed(() => {
    const { q, proveedor_id, desde, hasta } = this.filtro();
    const texto = sinAcentos(q?.trim() ?? '');
    const tickets = new Map(
      this.tickets()
        .filter((t) => {
          const fecha = t.fechaRecepcion.slice(0, 10);
          return (!proveedor_id || t.proveedorId === proveedor_id) && (!desde || fecha >= desde) && (!hasta || fecha <= hasta);
        })
        .map((t) => [t.compraId, t]),
    );
    return this.renglones().filter((r) => {
      const ticket = tickets.get(r.compraId);
      return !!ticket && (!texto || sinAcentos([r.producto, r.producto.replaceAll(' · ', ' '), r.codigo, ticket.documento, ticket.proveedor].join('\n')).includes(texto));
    });
  });
  readonly cambios = computed(() => CAMBIOS.map(({ id, texto, incluye }) => ({ id, texto, cuenta: this.filtrados().filter(incluye).length })));
  readonly visibles = computed(() => this.filtrados().filter(CAMBIOS.find(({ id }) => id === this.cambio())!.incluye));
  readonly gruposVisibles = computed<GrupoVisible[]>(() => {
    const porTicket = (renglones: Renglon[]) => {
      const grupos = new Map<string, Renglon[]>();
      for (const r of renglones) grupos.set(r.compraId, [...(grupos.get(r.compraId) ?? []), r]);
      return grupos;
    };
    const todos = porTicket(this.renglones());
    const visibles = porTicket(this.visibles());
    const grupos = this.tickets()
      .filter((t) => visibles.has(t.compraId))
      .map((t) => {
        const renglones = visibles.get(t.compraId)!;
        return { ...t, renglones, ocultos: todos.get(t.compraId)!.length - renglones.length };
      });
    if (this.orden() === 'fecha') return grupos;
    for (const grupo of grupos) grupo.renglones = [...grupo.renglones].sort((a, b) => tamanoCambio(b) - tamanoCambio(a));
    return grupos.sort((a, b) => tamanoCambio(b.renglones[0]) - tamanoCambio(a.renglones[0]));
  });
  /** Cifras de todo lo pendiente, sin importar el filtro. */
  readonly ticketsPendientes = computed(() => new Set(this.renglones().map((r) => r.compraId)).size);
  readonly conCostoMasAlto = computed(() => this.renglones().filter((r) => tipoCambio(r) === 'sube').length);
  readonly notaCambios = computed(() => {
    const aviso = Math.round(this.regla().aviso_costo * 10000) / 100;
    const cuantos = this.renglones().filter((r) => this.cambioGrande(r)).length;
    return `${plural(cuantos, 'cambió', 'cambiaron')} ${aviso} % o más`;
  });
  readonly gananciaTotal = computed(() => this.renglones().reduce((total, r) => total + this.gananciaTotalRenglon(r), 0));
  /** Mismo costo y precio, sin una compra más reciente: se pueden validar juntos. */
  readonly iguales = computed(() => this.visibles().filter(sinCambios));
  /** Petición que espera en «Revisa antes de validar». */
  readonly revision = signal<Peticion | null>(null);
  readonly enRevision = computed(() => this.deIds(this.revision()?.ids ?? []));
  readonly subtituloRevision = computed(() => {
    const compras = new Set(this.enRevision().map((r) => r.compraId));
    const [ticket] = this.tickets().filter((t) => compras.has(t.compraId));
    return compras.size === 1 && ticket ? `${ticket.proveedor} · ${ticket.documento}` : `${compras.size} compras`;
  });
  readonly excelAbierto = signal(false);
  readonly excelAlcance = signal<'filtro' | 'seleccion'>('filtro');
  readonly excelComprobacion = signal(true);
  readonly descargando = signal(false);
  /** Tickets del Excel: los del filtro o los que tienen algún renglón seleccionado. */
  readonly ticketsExcel = computed(() => {
    const tickets = this.gruposVisibles();
    if (this.excelAlcance() === 'filtro') return tickets;
    return tickets.filter((ticket) => ticket.renglones.some((r) => this.seleccion().has(r.id)));
  });
  readonly pendientesExcel = computed(() => this.ticketsExcel().reduce((total, ticket) => total + ticket.renglones.length, 0));
  /** Solo lo que se ve: lo oculto por el filtro no se valida aunque siga marcado. */
  readonly seleccionados = computed(() => this.visibles().filter((r) => this.seleccion().has(r.id)));
  // El historial se ve en Validados; el ajuste manual sigue sin pantalla (2026-10-21) y conserva su lógica.
  readonly history = signal<PriceHistoryItem[]>([]);
  readonly historyProduct = signal<string | null>(null);
  readonly manualPrice = signal<number | null>(null);
  readonly manualReason = signal('');

  constructor() {
    this.load();
  }

  load(): void {
    const business = this.context.negocio()?.id;
    const branch = this.context.sucursal()?.id;
    if (!business || !branch) {
      this.error.set('Selecciona una sucursal para validar costos.');
      this.loading.set(false);
      return;
    }
    this.service.pending(business, branch).subscribe({
      next: (response) => {
        this.regla.set(response.regla ?? REGLA_INICIAL);
        this.margenMasivo.set(Math.round(this.regla().margen_inicial * 10000) / 100);
        this.cargar(response.items);
        this.totalValidados.set(response.validados ?? 0);
        this.loading.set(false);
      },
      error: (response) => {
        this.error.set(response.error?.mensaje ?? 'No fue posible cargar las propuestas.');
        this.loading.set(false);
      },
    });
  }

  private cargar(items: PriceProposal[]): void {
    const tickets = new Map<string, Ticket>();
    const renglones: Renglon[] = [];
    for (const item of items) {
      const costo = numero(item.costo_capturado);
      const sugerido = numero(item.precio_sugerido);
      const renglon: Renglon = {
        id: item.id,
        compraId: item.compra_id,
        productoId: item.producto_negocio_id,
        producto: item.producto,
        codigo: item.codigo_barras ?? '',
        nota: item.nota,
        nuevo: item.producto_nuevo,
        ventaPor: item.venta_por ?? 'PIEZA',
        piezas: numero(item.cantidad_recibida ?? item.piezas_buenas),
        costo,
        costoAnterior: item.costo_anterior === null || item.costo_anterior === undefined ? null : numero(item.costo_anterior),
        precioAnterior: numero(item.precio_anterior),
        sugerido,
        opcional: item.precio_opcional === null || item.precio_opcional === undefined ? null : numero(item.precio_opcional),
        posterior: item.posterior ?? '',
        margen: margenDePrecio(costo, sugerido),
        precio: sugerido,
      };
      renglones.push(renglon);
      let ticket = tickets.get(item.compra_id);
      if (!ticket) {
        ticket = {
          compraId: item.compra_id,
          documento: textoDocumento(item),
          proveedorId: item.proveedor_id,
          proveedor: item.proveedor,
          impuestos: '',
          fechaRecepcion: item.fecha_recepcion,
          total: numero(item.total_compra),
          renglones: [],
        };
        tickets.set(item.compra_id, ticket);
      }
      ticket.renglones.push(renglon);
    }
    for (const [compraId, ticket] of tickets) {
      const tasas = items.filter((item) => item.compra_id === compraId && item.impuestos_por_renglon);
      const ieps = [...new Set(tasas.map((item) => numero(item.tasa_ieps)).filter((t) => t > 0))];
      const iva = [...new Set(tasas.map((item) => numero(item.tasa_iva)).filter((t) => t > 0))];
      ticket.impuestos = [...ieps.map((t) => `IEPS ${porcentaje(t)}`), ...iva.map((t) => `IVA ${porcentaje(t)}`)].join(' · ');
    }
    this.renglones.set(renglones);
    this.tickets.set([...tickets.values()]);
    this.seleccion.set(new Set());
  }

  verPestana(validados: boolean): void {
    if (validados === this.enValidados()) return;
    this.aviso.set(null);
    this.error.set(null);
    void this.router.navigate([], { relativeTo: this.route, queryParams: validados ? { vista: 'validados' } : {} });
  }
  /** Lo deshecho vuelve a «Por validar», con el sugerido calculado otra vez. */
  alDeshacer(mensaje: string): void {
    this.aviso.set(mensaje);
    this.load();
  }

  /** Filtra lo ya cargado: así no se pierden los precios editados y se sabe cuánto queda oculto. */
  filtrar(cambios: Partial<FiltroPendientes>): void {
    this.filtro.update((actual) => ({ ...actual, ...cambios }));
  }
  elegirCambio(cambio: Cambio): void {
    this.cambio.set(cambio);
    this.quitarSeleccion();
  }
  quitarSeleccion(): void {
    this.seleccion.set(new Set());
  }
  limpiarFiltros(): void {
    this.filtro.set({});
    this.cambio.set('todos');
  }

  private actualizar(id: string, cambios: Partial<Renglon>): void {
    this.renglones.update((renglones) => renglones.map((r) => (r.id === id ? { ...r, ...cambios } : r)));
  }
  /** Cambiar el margen recalcula el precio con el redondeo de la sucursal. */
  cambiarMargen(renglon: Renglon, margen: number | null): void {
    if (margen === null) return this.actualizar(renglon.id, { margen });
    this.actualizar(renglon.id, { margen: numero(margen), precio: precioConMargen(this.regla(), renglon.costo, numero(margen)) });
  }
  /** Un precio escrito a mano se respeta y recalcula el margen. */
  cambiarPrecio(renglon: Renglon, precio: number | null): void {
    if (precio === null) return this.actualizar(renglon.id, { precio, margen: null });
    this.actualizar(renglon.id, { precio: numero(precio), margen: margenDePrecio(renglon.costo, numero(precio)) });
  }
  aplicarMargen(): void {
    const ids = new Set(this.seleccionados().map((r) => r.id));
    const margen = numero(this.margenMasivo());
    this.renglones.update((renglones) => renglones.map((r) => (ids.has(r.id) && !this.fijo(r) ? { ...r, margen, precio: precioConMargen(this.regla(), r.costo, margen) } : r)));
  }

  cambioGrande(r: Renglon): boolean {
    return costoPorConfirmar(r, this.regla());
  }
  /** Color del cambio de costo. */
  tonoCambio(r: Renglon): 'revisar' | ReturnType<typeof tipoCambio> {
    return this.cambioGrande(r) ? 'revisar' : tipoCambio(r);
  }
  cantidad(r: Renglon): string {
    return resumenCantidades([{ cantidad: r.piezas, ventaPor: r.ventaPor }]);
  }
  avisoPosterior(r: Renglon): string {
    return AVISOS_POSTERIOR[r.posterior];
  }

  /** «/kg» junto al costo y al precio; vacío por pieza. */
  porUnidad(r: Renglon): string {
    return esGranel(r.ventaPor) ? `/${simboloVenta(r.ventaPor)}` : '';
  }
  readonly faltaPrecio = sinPrecio;
  ganancia(r: Renglon): number {
    return Math.round(((r.precio ?? 0) - r.costo) * 100) / 100;
  }
  /** Sin precio todavía no hay ganancia ni pérdida que sumar. */
  gananciaTotalRenglon(r: Renglon): number {
    return sinPrecio(r) ? 0 : Math.round(this.ganancia(r) * r.piezas * 100) / 100;
  }
  gananciaTicket(ticket: Ticket): number {
    return ticket.renglones.reduce((total, r) => total + this.gananciaTotalRenglon(r), 0);
  }
  estaPlegado(ticket: Ticket): boolean {
    return this.plegados().has(ticket.compraId);
  }
  alternarPlegado(ticket: Ticket): void {
    this.plegados.update((actual) => {
      const siguiente = new Set(actual);
      if (!siguiente.delete(ticket.compraId)) siguiente.add(ticket.compraId);
      return siguiente;
    });
  }
  ticketCompleto(ticket: Ticket): boolean {
    return ticket.renglones.every((r) => this.seleccion().has(r.id));
  }
  alternarTicket(ticket: Ticket, marcar: boolean): void {
    this.seleccion.update((actual) => {
      const siguiente = new Set(actual);
      for (const r of ticket.renglones) if (marcar) siguiente.add(r.id); else siguiente.delete(r.id);
      return siguiente;
    });
  }
  alternarRenglon(r: Renglon, marcar: boolean): void {
    this.seleccion.update((actual) => {
      const siguiente = new Set(actual);
      if (marcar) siguiente.add(r.id); else siguiente.delete(r.id);
      return siguiente;
    });
  }

  private deIds(ids: string[]): Renglon[] {
    const elegidos = new Set(ids);
    return this.renglones().filter((r) => elegidos.has(r.id));
  }
  private autorizacion(r: Renglon, motivo: string): Autorizacion {
    return {
      costo: r.costo,
      precio_venta: r.precio ?? 0,
      ...(bajoCosto(r) && { confirmar_bajo_costo: true as const, motivo }),
      ...(this.cambioGrande(r) && { confirmar_costo: true as const }),
    };
  }
  private quitar(ids: string[], mensaje: string): void {
    const quitados = new Set(ids);
    this.renglones.update((renglones) => renglones.filter((r) => !quitados.has(r.id)));
    this.seleccion.update((actual) => new Set([...actual].filter((id) => !quitados.has(id))));
    this.aviso.set(mensaje);
  }
  /** Validar un producto cambia el costo vigente y el sugerido de sus otras compras pendientes. */
  private recargarRepetidos(validados: Renglon[]): void {
    const productos = new Set(validados.map((r) => r.productoId));
    if (this.renglones().some((r) => productos.has(r.productoId))) this.load();
  }
  validar(r: Renglon): void {
    this.intentar({ clave: r.id, ids: [r.id], mensaje: `${r.producto} validado.` });
  }
  /** Valida en una transacción los renglones visibles de un mismo ticket. */
  validarTicket(ticket: Ticket): void {
    this.intentar({
      clave: ticket.compraId,
      compraId: ticket.compraId,
      ids: ticket.renglones.map((r) => r.id),
      mensaje: `${ticket.documento}: ${plural(ticket.renglones.length, 'producto validado', 'productos validados')}.`,
    });
  }
  validarSeleccionados(): void {
    this.validarJuntos(this.seleccionados());
  }
  validarIguales(): void {
    this.validarJuntos(this.iguales());
  }
  private validarJuntos(renglones: Renglon[]): void {
    this.intentar({ clave: 'seleccion', ids: renglones.map((r) => r.id), mensaje: `${plural(renglones.length, 'producto validado', 'productos validados')}.` });
  }
  textoValidar(ticket: GrupoVisible): string {
    const n = ticket.renglones.length;
    if (!ticket.ocultos) return `Validar ticket (${n})`;
    return n === 1 ? 'Validar solo este' : `Validar solo estos ${n}`;
  }

  /** Si algo falta corregir o confirmar abre la ventana de revisión; si no, valida. */
  private intentar(peticion: Peticion): void {
    if (this.saving() || !peticion.ids.length) return;
    this.error.set(null);
    this.aviso.set(null);
    if (this.deIds(peticion.ids).some((r) => pideRevision(r, this.regla()))) this.revision.set(peticion);
    else this.enviar(peticion, '');
  }
  confirmarRevision(motivo: string): void {
    const peticion = this.revision();
    if (peticion && !this.saving()) this.enviar(peticion, motivo);
  }
  cerrarRevision(): void {
    this.revision.set(null);
    this.error.set(null);
  }
  /** Una sola petición: el servidor aplica las mismas reglas y valida todos o ninguno. */
  private enviar(peticion: Peticion, motivo: string): void {
    const business = this.context.negocio()?.id;
    const renglones = this.deIds(peticion.ids);
    if (!business || !renglones.length) return;
    this.error.set(null);
    this.saving.set(peticion.clave);
    const cuerpo = renglones.map((r) => ({ propuesta_id: r.id, ...this.autorizacion(r, motivo) }));
    const respuesta = peticion.compraId
      ? this.service.authorizePurchase(business, peticion.compraId, cuerpo)
      : peticion.clave === 'seleccion'
        ? this.service.authorizeSelection(business, cuerpo)
        : this.service.authorize(business, renglones[0].id, this.autorizacion(renglones[0], motivo));
    respuesta.subscribe({
      next: () => {
        this.revision.set(null);
        this.quitar(peticion.ids, peticion.mensaje);
        this.totalValidados.update((total) => total + peticion.ids.length);
        this.saving.set(null);
        this.recargarRepetidos(renglones);
      },
      error: (response) => this.fallar(response),
    });
  }
  /** Si la compra, el costo vigente o lo pendiente cambió con la pantalla abierta, avisa y recarga. */
  private fallar(response: { error?: { codigo?: string; mensaje?: string } }): void {
    this.error.set(response.error?.mensaje ?? 'No fue posible validar. Intenta de nuevo.');
    this.saving.set(null);
    if (!RECARGAR.has(response.error?.codigo ?? '')) return;
    this.revision.set(null);
    this.load();
  }

  abrirExcel(): void {
    this.excelAlcance.set(this.seleccionados().length ? 'seleccion' : 'filtro');
    this.excelAbierto.set(true);
  }
  descargarExcel(): void {
    const negocio = this.context.negocio()?.id;
    const sucursal = this.context.sucursal()?.id;
    const tickets = this.ticketsExcel();
    if (!negocio || !sucursal || !tickets.length || this.descargando()) return;
    this.descargando.set(true);
    this.compras
      .exportar(negocio, { sucursal_id: sucursal, compra_id: tickets.map((t) => t.compraId), comprobacion: this.excelComprobacion(), incluir_suspendidas: false })
      .subscribe({
        next: (archivo) => {
          guardarArchivo(archivo, `compras-${hoyEnNegocio(this.context.negocio()?.zona_horaria)}.xlsx`);
          this.descargando.set(false);
          this.excelAbierto.set(false);
        },
        error: () => {
          this.descargando.set(false);
          this.error.set('No fue posible generar el Excel.');
        },
      });
  }

  etiquetaOrigen(origen: PriceHistoryItem['origen']): string { return ETIQUETAS_ORIGEN[origen] ?? origen; }
  showHistory(r: Renglon): void { const business = this.context.negocio()?.id; const branch = this.context.sucursal()?.id; if (!business || !branch) return; this.historyProduct.set(r.productoId); this.manualPrice.set(r.precioAnterior); this.manualReason.set(''); this.service.history(business, branch, r.productoId).subscribe({ next: response => this.history.set(response.items), error: response => this.error.set(response.error?.mensaje ?? 'No fue posible cargar el historial.') }); }
  adjustPrice(): void { const business = this.context.negocio()?.id; const branch = this.context.sucursal()?.id; const product = this.historyProduct(); const price = this.manualPrice(); if (!business || !branch || !product || price === null || this.saving()) return; this.saving.set(product); this.service.adjust(business, product, { sucursal_id: branch, precio_venta: price, motivo: this.manualReason() }).subscribe({ next: item => { this.history.update(items => [item, ...items]); this.manualReason.set(''); this.saving.set(null); }, error: response => { this.error.set(response.error?.mensaje ?? 'No fue posible actualizar el precio.'); this.saving.set(null); } }); }
}

const ETIQUETAS_ORIGEN: Record<PriceHistoryItem['origen'], string> = {
  ALTA_INICIAL: 'Alta inicial',
  COMPRA_AUTORIZADA: 'Compra autorizada',
  AJUSTE_PRECIO_MANUAL: 'Ajuste manual',
  CARGA_MASIVA: 'Carga masiva',
  VALIDACION_DESHECHA: 'Validación deshecha',
};
