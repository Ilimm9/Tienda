import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, computed, DestroyRef, effect, ElementRef, inject, signal, untracked, viewChild } from '@angular/core';
import { FormControl, FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { InputTextModule } from 'primeng/inputtext';
import { SelectModule } from 'primeng/select';
import { forkJoin } from 'rxjs';
import { ArchivosService } from '../../shared/archivos/archivos.service';
import { CargaArchivosComponent } from '../../shared/archivos/carga-archivos.component';
import { ColaComprobantes } from '../../shared/archivos/cola-comprobantes';
import { FeedbackService } from '../../shared/feedback/feedback.service';
import { hoyEnNegocio } from '../../shared/fecha-negocio';
import { EncabezadoComponent } from '../../shared/ui/encabezado/encabezado.component';
import { aMilesimas, esGranel, FORMAS_VENTA, resumenCantidades, simboloVenta, textoCantidad, unidadesVenta, VentaPor } from '../../shared/medida';
import { ContextoService } from '../../contexto/contexto.service';
import {
  CambioCosto,
  compararCosto,
  pideConfirmar,
  precioSugerido,
  REGLA_INICIAL,
  ReglaPrecios,
} from '../precios/precio-sugerido';
import { calcularReparto, claveSabor, SaborCompra, saboresFamilia, textoCambio } from './caja-surtida';
import {
  FamiliaCompra,
  PackagingUnit,
  PurchaseProduct,
  PurchaseProductGroup,
  PurchaseProvider,
  PurchaseRow,
  esSinComprobante,
  textoTotalDocumento,
  TipoDocumento,
  TIPOS_DOCUMENTO,
  MAXIMO_COMPROBANTES,
  CompraPreparada,
  ESTADO_COMPRA_PREPARADA,
} from './compras.models';
import { ComprasService } from './compras.service';
import { PERMISOS } from '../../contexto/permisos';
import { PuedeDirective } from '../../contexto/puede.directive';
import { VentanaCompraComponent } from './ventana-compra.component';
import { ComprasListaComponent } from './compras-lista.component';
import { CompraVentanasComponent } from './compra-ventanas.component';
import { calcularImpuestos, desglosar, IMPUESTOS_INICIALES, money, money4, TASAS_IEPS } from './impuestos';

/** Lo que se espera a una foto al guardar; después la compra sigue sin ella. */
const ESPERA_COMPROBANTES_MS = 20_000;

@Component({
  selector: 'app-compras',
  standalone: true,
  imports: [
    CargaArchivosComponent,
    EncabezadoComponent,
    PuedeDirective,
    VentanaCompraComponent,
    ComprasListaComponent,
    CompraVentanasComponent,
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    InputTextModule,
    SelectModule,
  ],
  templateUrl: './compras.component.html',
  styleUrl: './compras.component.css',
})
export class ComprasComponent {
  readonly P = PERMISOS;
  private readonly service = inject(ComprasService);
  private readonly context = inject(ContextoService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly archivos = inject(ArchivosService);
  private readonly feedback = inject(FeedbackService);
  /** Suben mientras se captura; si fallan, la compra se guarda igual. */
  readonly comprobantes = new ColaComprobantes(this.archivos, {
    firmar: (anuncio) => this.service.firmarComprobante(this.businessId, anuncio),
    terminar: (id) => this.service.confirmarComprobante(this.businessId, id),
  });
  readonly cargaDisponible = signal(false);
  readonly comprobantesLlenos = computed(() => this.comprobantes.elementos().length >= MAXIMO_COMPROBANTES);
  /** Productos que llegan de «Qué comprar»; se ponen al cargar los productos del proveedor. */
  private preparada: CompraPreparada | null =
    (this.router.currentNavigation()?.extras.state?.[ESTADO_COMPRA_PREPARADA] as CompraPreparada | undefined) ?? null;
  /** Productos preparados que no están en el catálogo de la sucursal. */
  readonly preparadosFaltantes = signal<string[]>([]);
  readonly createMode = this.route.snapshot.data['mode'] === 'create';
  readonly purchases = signal<PurchaseRow[]>([]);
  readonly lista = viewChild(ComprasListaComponent);
  /** Compra abierta en Ver, Editar, Suspender o Reactivar. */
  readonly accion = signal<{ tipo: 'ver' | 'editar' | 'suspender' | 'reactivar'; compra: PurchaseRow } | null>(null);
  /** Mensaje tras editar, suspender o reactivar. */
  readonly aviso = signal<string | null>(null);
  readonly providers = signal<PurchaseProvider[]>([]);

  readonly units = signal<PackagingUnit[]>([]);
  readonly products = signal<PurchaseProduct[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  readonly ventana = signal<'proveedor' | 'producto' | null>(null);
  readonly productoIndex = signal<number | null>(null);
  readonly unitError = signal<string | null>(null);
  readonly providerSaving = signal(false);
  readonly providerError = signal<string | null>(null);
  readonly unidadAbierta = signal(false);

  readonly unitSaving = signal(false);

  readonly tasasIeps = TASAS_IEPS;
  readonly paymentMethods = ['EFECTIVO', 'TRANSFERENCIA', 'TARJETA', 'CREDITO', 'OTRO'];
  private readonly calculationVersion = signal(0);
  readonly form = this.fb.nonNullable.group({
    proveedor_id: ['', Validators.required],
    sucursal_id: ['', Validators.required],
    tipo_documento: ['TICKET' as TipoDocumento, Validators.required],
    folio_documento: ['', Validators.required],
    numero_cuenta: [''],
    fecha_documento: [this.today(), Validators.required],
    fecha_recepcion: [this.today(), Validators.required],
    forma_pago: ['EFECTIVO', Validators.required],
    iva_incluido: [IMPUESTOS_INICIALES.ivaIncluido],
    ieps_incluido: [IMPUESTOS_INICIALES.iepsIncluido],
    incluye_ieps: [false],
    ieps: [0, Validators.min(0)],
    incluye_iva: [false],
    ajustar_ieps: [false],
    ieps_ajustado: [0, Validators.min(0)],
    observaciones: [''],
    total_documento: new FormControl<number | null>(null, [Validators.required, Validators.min(0.01)]),
    detalles: this.fb.array<ReturnType<ComprasComponent['newDetail']>>([]),
  });
  readonly unitForm = this.fb.nonNullable.group({
    nombre: ['', Validators.required],
    simbolo: ['', Validators.required],
    tipo: ['EMPAQUE', Validators.required],
    factor_a_base: [1, [Validators.required, Validators.min(1), Validators.pattern('^[0-9]+$')]],
    decimales: [0, [Validators.required, Validators.min(0), Validators.max(6)]],
  });
  readonly providerForm = this.fb.nonNullable.group({ nombre: ['', Validators.required] });

  /** Atajos de la ventana de unidad: solo prellenan nombre, símbolo y piezas. */
  readonly unitPresets = [
    { nombre: 'Pieza', simbolo: 'pz', factor_a_base: 1 },
    { nombre: 'Caja 6', simbolo: 'cj6', factor_a_base: 6 },
    { nombre: 'Caja 12', simbolo: 'cj12', factor_a_base: 12 },
    { nombre: 'Caja 24', simbolo: 'cj24', factor_a_base: 24 },
  ];
  /** El número de cuenta solo aplica a pagos que salen de una cuenta. */
  readonly pideCuenta = computed(() => {
    this.calculationVersion();
    return ['TRANSFERENCIA', 'TARJETA'].includes(this.form.controls.forma_pago.value);
  });
  readonly tiposDocumento = TIPOS_DOCUMENTO;
  /** Tipo de documento de la última compra a cada proveedor: quien no da ticket abre «Sin comprobante». */
  private readonly ultimoTipo = new Map<string, TipoDocumento>();
  private tipoElegido = false;
  /** El tipo se puso solo con la última compra al proveedor. */
  readonly tipoRecordado = signal(false);
  /** Compra sin papel: folio del sistema y sin impuestos. Las tasas capturadas se conservan por si se cambia el tipo. */
  readonly sinComprobante = computed(() => {
    this.calculationVersion();
    return esSinComprobante(this.form.controls.tipo_documento.value);
  });
  readonly totalEtiqueta = computed(() => {
    this.calculationVersion();
    return textoTotalDocumento(this.form.controls.tipo_documento.value);
  });
  readonly packagingUnits = computed(() =>
    this.units().filter(
      (unit) => unit.tipo === 'EMPAQUE' && Number.isInteger(Number(unit.factor_a_base)) && unit.factor_a_base >= 1,
    ),
  );
  // Todos los productos del negocio: primero los que surte el proveedor elegido.
  readonly productOptions = computed<PurchaseProductGroup[]>(() => {
    const products = this.products();
    const groups: PurchaseProductGroup[] = [
      { label: 'De este proveedor', items: products.filter((product) => product.del_proveedor) },
      { label: 'Otros productos', items: products.filter((product) => !product.del_proveedor) },
    ];
    return groups.filter((group) => group.items.length > 0);
  });
  readonly unitOptions = computed(() =>
    this.packagingUnits().map((unit) => {
      const piezas = Number(unit.factor_a_base);
      return { ...unit, etiqueta: `${unit.nombre} (${piezas} ${piezas === 1 ? 'pieza' : 'piezas'})` };
    }),
  );
  /** Unidad por omisión de un renglón nuevo: «Pieza», o la primera de una pieza. */
  readonly piezaId = computed(() => {
    const unidades = this.packagingUnits().filter((unit) => Number(unit.factor_a_base) === 1);
    return (unidades.find((unit) => unit.nombre.trim().toLowerCase() === 'pieza') ?? unidades[0])?.id ?? '';
  });
  readonly sucursalNombre = computed(() => this.context.sucursal()?.nombre ?? 'la sucursal');
  /** Contexto pequeño del encabezado. */
  readonly sucursalEtiqueta = computed(() => this.context.sucursal()?.nombre ?? '');
  /** Texto del buscador del encabezado; la lista filtra con él. */
  readonly busqueda = signal('');
  /** «12 piezas · 48.500 kg». */
  readonly totalRecibido = computed(() => {
    this.calculationVersion();
    return resumenCantidades(
      this.details.controls.map((d) => ({ cantidad: this.pieces(d), ventaPor: d.controls.venta_por.value })),
    );
  });
  readonly formasVenta = FORMAS_VENTA;
  readonly esGranel = esGranel;
  readonly simboloVenta = simboloVenta;
  readonly unidadesVenta = unidadesVenta;
  readonly textoCantidad = textoCantidad;
  readonly subtotal = computed(() => {
    this.calculationVersion();
    return money(this.details.controls.reduce((n, d) => n + this.detailSubtotal(d), 0));
  });
  readonly bases = computed(() => {
    this.calculationVersion();
    return this.details.controls.map((d) => this.base(d));
  });
  /** Sin comprobante no hay impuestos que separar. */
  readonly ticket = computed(() => {
    this.calculationVersion();
    const { iva_incluido, ieps_incluido } = this.form.controls;
    const aparte = this.sinComprobante();
    return { ivaIncluido: !aparte && iva_incluido.value, iepsIncluido: !aparte && ieps_incluido.value };
  });
  readonly filasImpuestos = computed(() => {
    this.calculationVersion();
    const ajuste = this.form.controls.ajustar_ieps.value ? Number(this.form.controls.ieps_ajustado.value) : null;
    return calcularImpuestos(this.bases(), ajuste, this.ticket());
  });
  readonly iepsCalculado = computed(() => money(calcularImpuestos(this.bases(), null, this.ticket()).reduce((n, d) => n + d.ieps, 0)));
  readonly ieps = computed(() => money(this.filasImpuestos().reduce((total, fila) => total + fila.ieps, 0)));
  readonly iva = computed(() => money(this.filasImpuestos().reduce((total, fila) => total + fila.iva, 0)));
  readonly desgloseIeps = computed(() => desglosar(this.filasImpuestos(), 'ieps', this.ticket()));
  readonly desgloseIva = computed(() => desglosar(this.filasImpuestos(), 'iva', this.ticket()));
  readonly iepsInvalido = computed(() => this.filasImpuestos().some((d) => d.ieps < 0));
  readonly diferenciaIeps = computed(() => money(this.ieps() - this.iepsCalculado()));
  readonly total = computed(() => money(this.subtotal() + this.filasImpuestos().reduce((total, fila) => total + fila.sumado, 0)));
  readonly documento = computed(() => {
    this.calculationVersion();
    return money(Number(this.form.controls.total_documento.value));
  });
  readonly diferencia = computed(() => money(this.total() - this.documento()));
  readonly cuadra = computed(() => this.documento() > 0 && this.bases().length > 0 && this.diferencia() === 0);
  readonly proveedor = computed(() => {
    this.calculationVersion();
    return this.providers().find((x) => x.id === this.form.controls.proveedor_id.value)?.nombre;
  });
  readonly sugerencia = computed(() => {
    const dif = this.diferencia();
    if (this.ticket().iepsIncluido) return null;
    if (!dif || Math.abs(dif) > 0.1 || !this.desgloseIeps().length || this.documento() <= 0) return null;
    // El IVA también puede cambiar un centavo al variar la base con IEPS.
    for (let i = 1; i <= 10; i++) {
      const valor = money(this.ieps() - (Math.sign(dif) * i) / 100);
      if (valor < 0) break;
      const filas = calcularImpuestos(this.bases(), valor, this.ticket());
      if (
        filas.every((f) => f.ieps >= 0) &&
        money(filas.reduce((s, f) => s + f.subtotal + f.sumado, 0)) === this.documento()
      )
        return valor;
    }
    return null;
  });
  readonly abs = Math.abs;
  get details() {
    return this.form.controls.detalles;
  }
  borrador = this.newDetail();
  constructor() {
    this.form.valueChanges.subscribe(() => this.calculationVersion.update((value) => value + 1));
    this.form.controls.forma_pago.valueChanges.subscribe((forma) => {
      if (!['TRANSFERENCIA', 'TARJETA'].includes(forma)) this.form.controls.numero_cuenta.setValue('');
    });
    // Deshabilitado no se valida, y conserva lo escrito si se regresa a ticket o factura.
    this.form.controls.tipo_documento.valueChanges.subscribe((tipo) => {
      const folio = this.form.controls.folio_documento;
      if (esSinComprobante(tipo)) folio.disable();
      else folio.enable();
    });
    inject(DestroyRef).onDestroy(() => this.comprobantes.vaciar());
    if (this.createMode) {
      this.archivos.disponibles(this.businessId).subscribe((d) => this.cargaDisponible.set(d.comprobantes));
      this.loadForm();
    } else {
      // Solo un cambio real de negocio o sucursal recarga; la revalidación del contexto
      // reemplaza los objetos con los mismos IDs.
      const contextoLista = computed(() => `${this.businessId}:${this.context.sucursal()?.id ?? ''}`);
      effect(() => {
        contextoLista();
        untracked(() => this.loadList());
      });
    }
  }
  private get businessId(): string {
    return this.context.negocio()?.id ?? '';
  }
  private today(): string {
    return hoyEnNegocio(this.context.negocio()?.zona_horaria);
  }
  private prefierePrecio() {
    try {
      return window.localStorage?.getItem('compras-modo') === 'precio';
    } catch {
      return false;
    }
  }
  private newDetail() {
    return this.fb.nonNullable.group({
      producto_negocio_id: [''],
      unidad_medida_id: ['', Validators.required],
      cantidad_empaques: [1, [Validators.required, Validators.min(1)]],
      surtida: false,
      familia: new FormControl<FamiliaCompra | null>(null),
      sabores: this.fb.nonNullable.control<SaborCompra[]>([]),
      por_precio: [this.prefierePrecio()],
      importe_renglon: new FormControl<number | null>(null),
      costo_empaque: new FormControl<number | null>(null),
      descuento: [0, Validators.min(0)],

      piezas_danadas: [0, Validators.min(0)],
      piezas_faltantes: [0, Validators.min(0)],
      numero_lote: [''],
      fecha_caducidad: [''],
      producto_nuevo: [false],
      venta_por: ['PIEZA' as VentaPor],
      cantidad_recibida: new FormControl<number | null>(null),
      nombre_producto_nuevo: [''],
      codigo_barras_nuevo: [''],
      ieps_cuota: [false],
      aplica_ieps: [false],
      tasa_ieps: [8],
      tasa_iva: [16],
    });
  }
  abrirAccion(accion: { tipo: 'ver' | 'editar' | 'suspender' | 'reactivar'; compra: PurchaseRow }): void {
    this.accion.set(accion);
  }
  recargar(mensaje?: string): void {
    this.aviso.set(mensaje ?? null);
    this.loadList();
  }
  /** «Ver compra» desde Validar costos llega con `?compra=<id>`. */
  private abrirDesdeEnlace(compras: PurchaseRow[]): void {
    const id = this.route.snapshot.queryParamMap?.get('compra');
    if (!id || this.accion()) return;
    const compra = compras.find((c) => c.id === id);
    if (compra) this.accion.set({ tipo: 'ver', compra });
  }
  /** En silencio no quita la lista de la vista: la ventana abierta sigue ahí. */
  loadList(enSilencio = false): void {
    const branchId = this.context.sucursal()?.id;
    if (!branchId) {
      this.purchases.set([]);
      this.loading.set(false);
      return;
    }
    this.loading.set(!enSilencio);
    this.error.set(null);
    this.service.list(this.businessId, branchId).subscribe({
      next: (r) => {
        this.purchases.set(r.items);
        this.loading.set(false);
        this.abrirDesdeEnlace(r.items);
        if (!r.items.length) this.cargarListo();
      },
      error: () => {
        this.error.set('No fue posible cargar las compras.');
        this.loading.set(false);
      },
    });
  }
  /** Sin compras: muestra lo que el negocio ya tiene listo (lo sembrado o lo que haya creado). */
  private cargarListo(): void {
    forkJoin({
      units: this.service.units(this.businessId),
      providers: this.service.providers(this.businessId),
    }).subscribe({
      next: (r) => {
        this.units.set(r.units);
        this.providers.set(r.providers);
      },
      error: () => undefined,
    });
  }
  /** Si falla, la compra se captura igual y empieza en «Ticket». */
  private cargarUltimosTipos(): void {
    const sucursal = this.context.sucursal()?.id;
    if (!sucursal) return;
    this.service.list(this.businessId, sucursal).subscribe({
      next: ({ items }) => {
        // Llegan de la más reciente a la más antigua.
        for (const compra of items) {
          const tipo = TIPOS_DOCUMENTO.find((t) => t.valor === compra.tipo_documento)?.valor;
          if (tipo && compra.estado !== 'SUSPENDIDA' && !this.ultimoTipo.has(compra.proveedor_id))
            this.ultimoTipo.set(compra.proveedor_id, tipo);
        }
        this.recordarTipo();
      },
      error: () => undefined,
    });
  }
  elegirTipo(): void {
    this.tipoElegido = true;
    this.tipoRecordado.set(false);
  }
  /** Respeta el tipo elegido a mano y el folio ya escrito, que indica que sí hay papel. */
  private recordarTipo(): void {
    this.tipoRecordado.set(false);
    const { proveedor_id, folio_documento, tipo_documento } = this.form.controls;
    if (!proveedor_id.value || this.tipoElegido || folio_documento.value.trim()) return;
    const tipo = this.ultimoTipo.get(proveedor_id.value);
    tipo_documento.setValue(tipo ?? 'TICKET');
    this.tipoRecordado.set(!!tipo);
  }
  /** Propone cómo vienen los impuestos en los tickets del proveedor. */
  private recordarImpuestos(): void {
    const proveedor = this.providers().find((p) => p.id === this.form.controls.proveedor_id.value);
    if (!proveedor) return;
    this.form.patchValue({
      iva_incluido: proveedor.iva_incluido ?? IMPUESTOS_INICIALES.ivaIncluido,
      ieps_incluido: proveedor.ieps_incluido ?? IMPUESTOS_INICIALES.iepsIncluido,
    });
    this.limpiarAjuste();
  }
  elegirIncluido(campo: 'iva_incluido' | 'ieps_incluido', incluido: boolean): void {
    this.form.controls[campo].setValue(incluido);
    this.limpiarAjuste();
  }
  /** Si falla se usa la regla inicial: solo cambia lo que se muestra, el servidor sugiere con la suya. */
  private cargarRegla(): void {
    const sucursal = this.context.sucursal()?.id;
    if (sucursal) this.service.regla(this.businessId, sucursal).subscribe({ next: (r) => this.regla.set(r), error: () => undefined });
  }
  private loadForm(): void {
    this.cargarRegla();
    this.cargarUltimosTipos();
    forkJoin({
      providers: this.service.providers(this.businessId),
      branches: this.service.branches(this.businessId),
      units: this.service.units(this.businessId),
    }).subscribe({
      next: (r) => {
        this.providers.set(r.providers);

        this.units.set(r.units);
        const activeBranch = r.branches.find((branch) => branch.id === this.context.sucursal()?.id);
        if (!activeBranch) {
          this.error.set('No se encontró la sucursal seleccionada en el contexto actual.');
          this.loading.set(false);
          return;
        }
        this.form.controls.sucursal_id.setValue(activeBranch.id);
        const proveedor = this.preparada?.proveedor_id;
        if (proveedor && r.providers.some((p) => p.id === proveedor)) {
          this.form.controls.proveedor_id.setValue(proveedor);
          this.loadProducts();
        }

        this.loading.set(false);
      },
      error: () => {
        this.error.set('No fue posible cargar los catálogos.');
        this.loading.set(false);
      },
    });
  }
  loadProducts(): void {
    this.recordarTipo();
    this.recordarImpuestos();
    const providerId = this.form.controls.proveedor_id.value;
    this.products.set([]);
    if (!providerId) return;
    this.service.products(this.businessId, providerId, this.form.controls.sucursal_id.value).subscribe({
      next: (items) => {
        this.products.set(items);
        this.ponerPreparados(items);
      },
      error: () => this.error.set('No fue posible cargar los productos.'),
    });
  }
  abrirProveedor(): void {
    this.providerForm.reset({ nombre: '' });
    this.providerError.set(null);
    this.ventana.set('proveedor');
  }
  cerrarVentana(): void {
    if (this.ventana() === 'producto') setTimeout(() => this.buscador()?.nativeElement.focus());
    this.ventana.set(null);
    this.productoIndex.set(null);
  }
  createProvider(): void {
    this.providerForm.markAllAsTouched();
    if (this.providerForm.invalid || this.providerSaving()) return;
    const nombre = this.providerForm.controls.nombre.value.trim();
    const previousIDs = new Set(this.providers().map((provider) => provider.id));
    this.providerSaving.set(true);
    this.providerError.set(null);
    this.service.createProvider(this.businessId, { nombre }).subscribe({
      next: () =>
        this.service.providers(this.businessId).subscribe({
          next: (providers) => {
            this.providers.set(providers);
            const created =
              providers.find((provider) => !previousIDs.has(provider.id)) ??
              providers.find((provider) => provider.nombre.trim().toLowerCase() === nombre.toLowerCase());
            if (!created) {
              this.providerSaving.set(false);
              this.providerError.set('El proveedor fue creado, pero no fue posible seleccionarlo.');
              return;
            }
            this.form.controls.proveedor_id.setValue(created.id);
            this.ventana.set(null);
            this.providerSaving.set(false);
            this.loadProducts();
          },
          error: () => {
            this.providerSaving.set(false);
            this.providerError.set('El proveedor fue creado, pero no fue posible recargarlo.');
          },
        }),
      error: (response) => {
        this.providerSaving.set(false);
        this.providerError.set(response.error?.mensaje ?? 'No fue posible crear el proveedor.');
      },
    });
  }
  abrirProducto(index: number | null = null): void {
    this.confirmado.set(null);
    this.errorFamilia.set(null);
    this.borrador = this.newDetail();
    if (index === null) this.borrador.controls.unidad_medida_id.setValue(this.piezaId());
    else this.borrador.setValue(structuredClone(this.details.at(index).getRawValue()));
    // Al editar, el costo que ya se había confirmado sigue confirmado hasta que algo cambie.
    if (index !== null && this.confirmados.get(this.details.at(index)) === this.huella()) this.confirmado.set(this.huella());
    this.productoIndex.set(index);
    this.ventana.set('producto');
    this.enfocarCaptura();
  }
  aceptarProducto(otro = false): void {
    if (this.motivoBloqueo()) return;
    const index = this.productoIndex();
    const confirmado = this.confirmado();
    if (confirmado) this.confirmados.set(this.borrador, confirmado);
    if (index === null) this.details.push(this.borrador);
    else this.details.setControl(index, this.borrador);
    this.limpiarAjuste();
    if (otro) this.abrirProducto();
    else this.cerrarVentana();
  }
  // ---------- Buscador de la tarjeta Productos ----------
  readonly buscado = signal('');
  readonly buscadorActivo = signal(false);
  private readonly buscador = viewChild<ElementRef<HTMLInputElement>>('buscador');
  private readonly raiz = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Hasta 8 productos que coinciden por nombre, SKU o código; primero los del proveedor. */
  readonly hallados = computed(() => {
    const palabras = sinAcentos(this.buscado()).split(/\s+/).filter(Boolean);
    if (!palabras.length) return [];
    return this.products()
      .filter((p) => {
        const texto = sinAcentos([p.nombre, p.sku, p.codigo_barras].filter(Boolean).join(' '));
        return palabras.every((palabra) => texto.includes(palabra));
      })
      .slice(0, 8);
  });
  cerrarHallados(evento: FocusEvent): void {
    if (!(evento.currentTarget as HTMLElement).contains(evento.relatedTarget as Node | null)) this.buscadorActivo.set(false);
  }
  /** Enter, también el que manda el escáner: código exacto, si no el primero de la lista y si no hay, crear. */
  buscarEnter(evento: Event): void {
    evento.preventDefault();
    const texto = this.buscado().trim();
    if (!texto || !this.form.controls.proveedor_id.value) return;
    const exacto = this.products().find((p) => p.codigo_barras === texto || p.sku?.toLowerCase() === texto.toLowerCase());
    // Un código completo que no existe no debe abrir otro que solo se parece.
    const producto = exacto ?? (/^[0-9]{8,14}$/.test(texto) ? undefined : this.hallados()[0]);
    if (producto) this.agregarBuscado(producto.id);
    else this.crearBuscado();
  }
  agregarBuscado(id: string): void {
    this.abrirProducto();
    this.selectProduct(id);
    this.enfocarCaptura();
    this.limpiarBusqueda();
  }
  crearBuscado(): void {
    const texto = this.buscado().trim();
    this.abrirProducto();
    this.selectProduct('', true);
    this.borrador.patchValue(/^[0-9]{6,}$/.test(texto) ? { codigo_barras_nuevo: texto } : { nombre_producto_nuevo: texto });
    this.enfocarCaptura();
    this.limpiarBusqueda();
  }
  private limpiarBusqueda(): void {
    this.buscado.set('');
    this.buscadorActivo.set(false);
  }
  /** Lleva el foco a lo que sigue: la cantidad si ya hay producto, si no el producto. */
  private enfocarCaptura(): void {
    setTimeout(() => {
      const d = this.borrador.getRawValue();
      const campo =
        d.producto_nuevo && !d.nombre_producto_nuevo
          ? 'input[formcontrolname=nombre_producto_nuevo]'
          : d.producto_nuevo || d.producto_negocio_id
            ? esGranel(d.venta_por)
              ? 'input[formcontrolname=cantidad_recibida]'
              : 'input[formcontrolname=cantidad_empaques]'
            : '[formcontrolname=producto_negocio_id] [role=combobox]';
      const control = this.raiz.nativeElement.querySelector<HTMLInputElement>(`dialog[open] ${campo}`);
      control?.focus();
      if (control instanceof HTMLInputElement) control.select();
    });
  }

  // ---------- Costo y precio por pieza ----------
  readonly regla = signal<ReglaPrecios>(REGLA_INICIAL);
  readonly textoCambio = textoCambio;
  /** Compara el costo capturado con el vigente y calcula el precio que se sugerirá al validar. */
  private comparar(costo: number, anterior: number | null | undefined, precio: number | null | undefined) {
    const vigente = Number(precio) || 0;
    const cambio: CambioCosto = compararCosto(costo, anterior);
    const sugerido = costo > 0 ? precioSugerido(this.regla(), costo, anterior || null, vigente) : null;
    return { costo, anterior: anterior || null, precio: vigente || null, cambio, sugerido, alerta: costo > 0 && pideConfirmar(cambio, this.regla()) };
  }
  /** Antes y ahora del producto de la ventana. */
  comparacionBorrador() {
    const producto = this.borrador.controls.producto_nuevo.value ? undefined : this.productoElegido;
    return this.comparar(this.calculoBorrador().costoPieza, producto?.costo_vigente, producto?.precio_venta);
  }
  comparacionRenglon(i: number) {
    const d = this.details.at(i).getRawValue();
    const producto = d.producto_nuevo ? undefined : this.products().find((p) => p.id === d.producto_negocio_id);
    return this.comparar(this.costoPieza(i), producto?.costo_vigente, producto?.precio_venta);
  }
  /** Un sabor nuevo entra con el precio que se le escribe. */
  comparacionSabor(sabor: SaborCompra, costo: number) {
    const nuevo = sabor.variante_nueva;
    const comparacion = this.comparar(costo, sabor.anterior, nuevo ? nuevo.precio_venta : sabor.precio);
    return nuevo?.precio_venta ? { ...comparacion, sugerido: nuevo.precio_venta } : comparacion;
  }
  /** Datos del renglón al marcar «El costo es correcto»: si algo cambia, se vuelve a pedir. */
  private readonly confirmado = signal<string | null>(null);
  private readonly confirmados = new WeakMap<object, string>();
  private huella(): string {
    return JSON.stringify([this.borrador.getRawValue(), this.ticket()], (clave, valor) => (clave === 'familia' || clave === 'codigoEstado' ? undefined : valor));
  }
  costoConfirmado(): boolean {
    const confirmado = this.confirmado();
    return confirmado !== null && confirmado === this.huella();
  }
  confirmarCosto(correcto: boolean): void {
    this.confirmado.set(correcto ? this.huella() : null);
  }
  /** El costo de la pieza, o el de algún sabor de la caja, llega al aviso de la sucursal. */
  alertaCosto(): boolean {
    const { surtida, sabores } = this.borrador.getRawValue();
    if (!surtida) return this.comparacionBorrador().alerta;
    const { costoPieza } = this.calculoBorrador();
    return sabores.some((s) => s.piezas > 0 && !s.variante_nueva && this.comparacionSabor(s, costoPieza).alerta);
  }
  avisoPorcentaje(): number {
    return Math.round(this.regla().aviso_costo * 10000) / 100;
  }

  removeDetail(index: number): void {
    this.details.removeAt(index);
    this.limpiarAjuste();
  }
  private limpiarAjuste() {
    if (!this.desgloseIeps().length || this.ticket().iepsIncluido) this.form.patchValue({ ajustar_ieps: false, ieps_ajustado: 0 });
  }
  get productoElegido() {
    return this.products().find((p) => p.id === this.borrador.controls.producto_negocio_id.value);
  }
  selectProduct(id: string, nuevo = false): void {
    this.borrador.patchValue(this.datosProducto(id, this.products().find((p) => p.id === id), nuevo));
  }
  /** A granel no se capturan empaques; la API pide una unidad, pero no usa su conversión. */
  private empaqueGranel(ventaPor: VentaPor) {
    if (!esGranel(ventaPor)) return {};
    return { unidad_medida_id: this.piezaId() || (this.packagingUnits()[0]?.id ?? ''), cantidad_empaques: 1 };
  }
  private datosProducto(id: string, product: PurchaseProduct | undefined, nuevo = false) {
    const ieps = Number(product?.tasa_ieps ?? 0) * 100;
    const venta_por = product?.venta_por ?? ('PIEZA' as VentaPor);
    return {
      ...this.empaqueGranel(venta_por),
      surtida: false,
      familia: null,
      sabores: [],
      producto_negocio_id: id,
      producto_nuevo: nuevo,
      venta_por,
      cantidad_recibida: null,
      nombre_producto_nuevo: '',
      codigo_barras_nuevo: '',
      ieps_cuota: !!product?.ieps_cuota,
      aplica_ieps: ieps > 0,
      tasa_ieps: ieps > 0 ? Math.round(ieps * 10) / 10 : 8,
      tasa_iva: Math.round((product?.tasa_iva ?? 0.16) * 100),
    };
  }
  /** Agrega los productos preparados una sola vez, con la cantidad y sin importe: se captura al recibir. */
  private ponerPreparados(items: PurchaseProduct[]): void {
    const preparada = this.preparada;
    if (!preparada) return;
    this.preparada = null;
    const faltantes: string[] = [];
    for (const renglon of preparada.renglones) {
      const product = items.find((p) => p.id === renglon.producto_negocio_id);
      if (!product) {
        faltantes.push(renglon.nombre);
        continue;
      }
      const detalle = this.newDetail();
      const granel = esGranel(product.venta_por);
      detalle.patchValue({
        ...this.datosProducto(product.id, product),
        ...(granel
          ? {}
          : { unidad_medida_id: this.piezaId(), cantidad_empaques: Math.max(1, Math.round(renglon.cantidad)) }),
        cantidad_recibida: granel ? renglon.cantidad : null,
        por_precio: false,
        importe_renglon: null,
      });
      this.details.push(detalle);
    }
    this.preparadosFaltantes.set(faltantes);
  }
  /** Renglón preparado que aún no tiene importe. */
  sinImporte(detail: DetalleCompra): boolean {
    return !(this.bruto(detail) > 0);
  }
  /** Lo dañado o faltante a granel ya no viene en el peso recibido. */
  cambiarVentaPor(): void {
    this.borrador.patchValue({
      ...this.empaqueGranel(this.borrador.controls.venta_por.value),
      cantidad_recibida: null,
      piezas_danadas: 0,
      piezas_faltantes: 0,
    });
  }
  readonly conObservaciones = signal(false);
  readonly impuestosDelTicket = [
    { campo: 'iva_incluido', nombre: 'IVA' },
    { campo: 'ieps_incluido', nombre: 'IEPS' },
  ] as const;
  readonly opcionesIncluido = [
    { incluido: true, texto: 'Ya viene en los importes' },
    { incluido: false, texto: 'Se suma al final' },
  ];
  readonly errorFamilia = signal<string | null>(null);
  activarCaja(): void {
    const detail = this.borrador;
    const id = this.productoElegido?.familia_producto_id;
    this.errorFamilia.set(null);
    if (!id || !detail.controls.surtida.value || detail.controls.familia.value) return;
    this.service.variantes(this.businessId, id, this.form.controls.sucursal_id.value).subscribe({
      next: (familia) => {
        if (detail !== this.borrador || this.productoElegido?.familia_producto_id !== id) return;
        detail.patchValue({ familia, sabores: saboresFamilia(familia) });
        this.cambios.markForCheck();
      },
      error: () => {
        if (detail === this.borrador)
          this.errorFamilia.set('No fue posible cargar la familia. Desmarca y vuelve a marcar la caja.');
      },
    });
  }
  agregarSabor() {
    const { familia, sabores } = this.borrador.getRawValue();
    if (!familia) return;
    const atributos = familia.atributos.map((nombre) => ({ nombre, valor: '' }));
    this.borrador.controls.sabores.setValue([
      ...sabores,
      {
        piezas: 0,
        producto_negocio_id: '',
        anterior: null,
        atributos,
        variante_nueva: { atributos, precio_venta: familia.precio_referencia, codigo_barras: null },
      },
    ]);
  }
  quitarSabor(sabor: SaborCompra) {
    const sabores = this.borrador.controls.sabores;
    sabores.setValue(sabores.value.filter((v) => v !== sabor));
  }
  verificarCodigo(sabor: SaborCompra, codigo: string) {
    const nueva = sabor.variante_nueva;
    if (!nueva) return;
    codigo = codigo.trim();
    nueva.codigo_barras = codigo || null;
    sabor.codigoEstado = undefined;
    if (!/^[0-9]{8,14}$/.test(codigo)) return;
    sabor.codigoEstado = 'consultando';
    this.service.codigoOcupado(this.businessId, codigo).subscribe({
      next: (r) => {
        if (nueva.codigo_barras === codigo) sabor.codigoEstado = r.ocupado ? 'ocupado' : 'libre';
        this.cambios.markForCheck();
      },
      error: () => {
        if (nueva.codigo_barras === codigo) sabor.codigoEstado = 'error';
        this.cambios.markForCheck();
      },
    });
  }
  private readonly cambios = inject(ChangeDetectorRef);
  reparto(detail: DetalleCompra, costo: number) {
    const d = detail.getRawValue();
    return calcularReparto(
      d.sabores,
      d.cantidad_empaques * Number(this.selectedUnit(detail)?.factor_a_base ?? 0),
      this.detailSubtotal(detail),
      costo,
    );
  }
  validarCaja() {
    const d = this.borrador.getRawValue();
    if (d.piezas_danadas || d.piezas_faltantes) return 'Captura las dañadas y faltantes en otro renglón.';
    if (!d.familia) return this.errorFamilia() ?? 'Cargando variantes…';
    const claves = new Set(d.familia.variantes.map((v) => claveSabor(v.atributos)));
    const codigos = new Set(this.products().map((p) => p.codigo_barras));
    this.details.controls.forEach((control, i) => {
      if (i === this.productoIndex()) return;
      const otro = control.getRawValue();
      if (otro.producto_nuevo) codigos.add(otro.codigo_barras_nuevo);
      if (otro.surtida)
        for (const v of otro.sabores) {
          if (!v.variante_nueva || !v.piezas) continue;
          codigos.add(v.variante_nueva.codigo_barras);
          if (otro.familia?.familia.id === d.familia?.familia.id) claves.add(claveSabor(v.variante_nueva.atributos));
        }
    });
    for (const v of d.sabores) {
      if (v.piezas && (!Number.isInteger(v.piezas) || v.piezas < 0)) return 'Captura piezas enteras.';
      const n = v.variante_nueva;
      if (!n) continue;
      const codigo = n.codigo_barras;
      if (codigo) {
        if (!/^[0-9]{8,14}$/.test(codigo)) return 'El código de barras debe tener de 8 a 14 dígitos.';
        if (codigos.has(codigo) || v.codigoEstado === 'ocupado') return 'El código de barras ya existe en el negocio.';
        if (v.codigoEstado === 'error') return 'No fue posible verificar el código. Vuelve a capturarlo.';
        if (v.codigoEstado === 'consultando') return 'Comprobando el código de barras…';
        codigos.add(codigo);
      }
      if (n.atributos.some((a) => !a.valor.trim())) return 'Escribe el nombre del sabor nuevo.';
      const clave = claveSabor(n.atributos);
      if (claves.has(clave)) return 'Ya existe esa combinación de atributos.';
      claves.add(clave);
      if (n.precio_venta < 0) return 'Revisa el precio de venta.';
      if (!v.piezas) return 'Captura las piezas del sabor nuevo.';
    }
    const { pendientes, filas } = this.reparto(this.borrador, 0);
    if (pendientes > 0) return 'Faltan ' + pendientes + ' piezas por repartir.';
    if (pendientes < 0) return 'Sobran ' + -pendientes + ' piezas en el reparto.';
    if (filas.some((v) => v.sabor.piezas && v.importe <= 0)) return 'El importe de cada variante debe ser positivo.';
    return '';
  }
  cambiarModo(): void {
    const d = this.borrador.getRawValue();
    const importe = this.bruto(this.borrador);
    const granel = esGranel(d.venta_por);
    const cantidad = granel ? Number(d.cantidad_recibida) : d.cantidad_empaques;
    // Por kilo se guardan 4 decimales para que precio × kilos regrese al mismo importe.
    const redondear = granel ? money4 : money;
    this.borrador.patchValue(
      d.por_precio
        ? { por_precio: false, importe_renglon: importe || null }
        : {
            por_precio: true,
            costo_empaque: cantidad > 0 && importe ? redondear(importe / cantidad) : null,
          },
    );
    try {
      window.localStorage?.setItem('compras-modo', d.por_precio ? 'importe' : 'precio');
    } catch {
      /* Puede estar desactivado en el navegador. */
    }
  }
  motivoBloqueo(): string {
    return this.datosIncompletos() || (this.alertaCosto() && !this.costoConfirmado() ? 'Confirma que el costo es correcto.' : '');
  }
  private datosIncompletos(): string {
    const d = this.borrador.getRawValue();
    if (d.producto_nuevo ? !d.nombre_producto_nuevo.trim() : !d.producto_negocio_id) return 'Elige o crea el producto.';
    if (!d.unidad_medida_id) return 'Elige la unidad de empaque.';
    if (!Number.isInteger(d.cantidad_empaques) || d.cantidad_empaques <= 0) return 'Captura los empaques.';
    if (!(this.bruto(this.borrador) > 0)) return 'Captura el importe del renglón.';
    if (d.descuento < 0 || this.detailSubtotal(this.borrador) <= 0) return 'Revisa el descuento.';
    if (d.surtida) return this.validarCaja();
    if (esGranel(d.venta_por)) {
      const recibida = Number(d.cantidad_recibida);
      if (!(recibida > 0)) return `Captura los ${unidadesVenta(d.venta_por).toLowerCase()} recibidos.`;
      if (aMilesimas(recibida) / 1000 !== recibida) return 'Usa hasta 3 decimales en lo recibido.';
      return this.borrador.invalid ? 'Revisa los datos del producto.' : '';
    }
    if (
      ![d.piezas_danadas || 0, d.piezas_faltantes || 0].every((n) => Number.isInteger(n) && n >= 0) ||
      !this.pieces(this.borrador)
    )
      return 'Debe entrar al menos una pieza buena.';
    return this.borrador.invalid ? 'Revisa los datos del producto.' : '';
  }
  alternarAjusteIeps(): void {
    this.form.patchValue({ ajustar_ieps: !this.form.controls.ajustar_ieps.value, ieps_ajustado: this.iepsCalculado() });
  }
  aplicarSugerencia() {
    const ajuste = this.sugerencia();
    if (ajuste !== null) this.form.patchValue({ ajustar_ieps: true, ieps_ajustado: ajuste });
  }
  usarPreset(preset: { nombre: string; simbolo: string; factor_a_base: number }): void {
    this.unitForm.patchValue(preset);
  }
  startUnit(): void {
    this.unitError.set(null);
    this.unidadAbierta.set(true);
    this.unitForm.reset({
      nombre: '',
      simbolo: '',
      tipo: 'EMPAQUE',
      factor_a_base: 1,
      decimales: 0,
    });
  }
  createUnit(): void {
    const detail = this.borrador;
    this.unitForm.markAllAsTouched();
    if (!this.unidadAbierta() || this.unitForm.invalid || this.unitSaving()) return;
    const value = this.unitForm.getRawValue();
    this.unitSaving.set(true);
    this.service.createUnit(this.businessId, value).subscribe({
      next: () =>
        this.service.units(this.businessId).subscribe({
          next: (items) => {
            this.units.set(items);
            const added = items.find((item) => item.nombre.toLowerCase() === value.nombre.trim().toLowerCase());
            if (added) detail.controls.unidad_medida_id.setValue(added.id);
            this.unitSaving.set(false);
            this.unidadAbierta.set(false);
          },
          error: () => {
            this.unitSaving.set(false);
            this.unitError.set('La unidad fue creada, pero no fue posible recargarla.');
          },
        }),
      error: (r) => {
        this.unitSaving.set(false);
        this.unitError.set(r.error?.mensaje ?? 'No fue posible crear la unidad.');
      },
    });
  }
  selectedUnit(detail: DetalleCompra) {
    return this.units().find((u) => u.id === detail.controls.unidad_medida_id.value);
  }
  /** Lo que entra al inventario: piezas buenas o, a granel, el peso o medida recibida. */
  pieces(detail: DetalleCompra) {
    const d = detail.getRawValue();
    if (esGranel(d.venta_por)) return Math.max(0, Number(d.cantidad_recibida) || 0);
    return Math.max(
      0,
      (d.cantidad_empaques || 0) * Number(this.selectedUnit(detail)?.factor_a_base ?? 0) -
        (d.piezas_danadas || 0) -
        (d.piezas_faltantes || 0),
    );
  }
  bruto(detail: DetalleCompra) {
    const d = detail.getRawValue();
    // A granel el precio es por kilo, litro o metro.
    if (d.por_precio && esGranel(d.venta_por)) return money(Number(d.costo_empaque) * Number(d.cantidad_recibida));
    return money(d.por_precio ? d.cantidad_empaques * money(Number(d.costo_empaque)) : Number(d.importe_renglon));
  }
  detailSubtotal(detail: DetalleCompra) {
    return Math.max(0, money(this.bruto(detail) - (detail.controls.descuento.value || 0)));
  }
  base(detail: DetalleCompra) {
    const d = detail.getRawValue();
    return {
      subtotal: this.detailSubtotal(detail),
      piezas: this.pieces(detail),
      tasaIeps: d.aplica_ieps && !this.sinComprobante() ? d.tasa_ieps : 0,
      tasaIva: this.sinComprobante() ? 0 : d.tasa_iva,
    };
  }
  calculoBorrador() {
    return calcularImpuestos([this.base(this.borrador)], null, this.ticket())[0];
  }
  /** Valor del selector de IEPS: 0 no lleva, «cuota» refresco o la tasa. */
  iepsElegido(): number | 'cuota' {
    const { ieps_cuota, aplica_ieps, tasa_ieps } = this.borrador.getRawValue();
    return ieps_cuota ? 'cuota' : aplica_ieps ? tasa_ieps : 0;
  }
  elegirIeps(valor: number | 'cuota'): void {
    this.borrador.patchValue({
      ieps_cuota: valor === 'cuota',
      aplica_ieps: valor !== 'cuota' && valor > 0,
      tasa_ieps: valor === 'cuota' || !valor ? 8 : valor,
    });
  }
  /** «+ IEPS $11.42 · IVA incluido» bajo el importe del renglón. */
  textoImpuestos(i: number): string {
    const fila = this.filasImpuestos()[i];
    const { ivaIncluido, iepsIncluido } = this.ticket();
    return [
      fila.tasaIeps ? (iepsIncluido ? 'IEPS incluido' : `+ IEPS $${fila.ieps.toFixed(2)}`) : '',
      fila.tasaIva ? (ivaIncluido ? 'IVA incluido' : `+ IVA $${fila.iva.toFixed(2)}`) : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  notaImpuesto(monto: number, incluido: boolean): string {
    return !monto ? 'Ningún producto lleva' : incluido ? 'Ya incluido, no se suma' : 'Se suma al final';
  }
  costoPieza(i: number) {
    return this.filasImpuestos()[i].costoPieza;
  }
  nota(detail: DetalleCompra) {
    const d = detail.getRawValue();
    const sabores = d.sabores.filter((s) => s.piezas);
    const nuevos = sabores.filter((s) => s.variante_nueva).length;
    const caja = d.surtida
      ? 'Caja surtida · ' +
        sabores.length +
        (sabores.length === 1 ? ' sabor' : ' sabores') +
        (nuevos ? ', ' + nuevos + (nuevos === 1 ? ' nuevo' : ' nuevos') : '')
      : '';
    return [
      caja,
      d.producto_nuevo ? 'Producto nuevo' : '',
      d.piezas_danadas ? d.piezas_danadas + (d.piezas_danadas === 1 ? ' dañada' : ' dañadas') : '',
      d.piezas_faltantes ? d.piezas_faltantes + (d.piezas_faltantes === 1 ? ' faltante' : ' faltantes') : '',
      d.descuento ? 'descuento $' + d.descuento.toFixed(2) : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
  nombreProducto(detail: DetalleCompra) {
    const d = detail.getRawValue();
    return d.surtida
      ? d.familia?.familia.nombre
      : d.producto_nuevo
        ? d.nombre_producto_nuevo
        : this.products().find((p) => p.id === d.producto_negocio_id)?.nombre;
  }
  agregarComprobantes(archivos: File[]): void {
    const libres = MAXIMO_COMPROBANTES - this.comprobantes.elementos().length;
    if (archivos.length > libres) this.feedback.warning('Hasta 5 comprobantes por compra');
    this.comprobantes.agregar(archivos.slice(0, libres));
  }

  submit(): void {
    this.form.markAllAsTouched();
    if (this.details.controls.some((d) => this.sinImporte(d))) {
      this.error.set('Captura el importe de cada producto antes de guardar.');
      return;
    }
    if (this.form.invalid || !this.cuadra() || this.saving() || this.iepsInvalido()) return;
    const value = this.form.getRawValue();
    const { ajustar_ieps, ieps_ajustado, ...rest } = value;
    const sinComprobante = this.sinComprobante();
    this.saving.set(true);
    this.error.set(null);
    const guardar = () => this.service
      .create(this.businessId, {
        ...rest,
        comprobantes: this.comprobantes.listos(),
        folio_documento: sinComprobante ? '' : value.folio_documento,
        total_documento: this.documento(),
        // Las casillas globales quedan en el modelo por compatibilidad; los impuestos van por renglón.
        iva_incluido: !sinComprobante && value.iva_incluido,
        ieps_incluido: !sinComprobante && value.ieps_incluido,
        incluye_ieps: false,
        ieps: 0,
        incluye_iva: false,
        ieps_ajustado: ajustar_ieps && !sinComprobante ? money(Number(ieps_ajustado)) : null,
        numero_cuenta: value.numero_cuenta || null,
        observaciones: value.observaciones || null,
        detalles: value.detalles.map(
          ({ surtida, familia, sabores, por_precio, aplica_ieps, tasa_ieps, tasa_iva, ...d }, i) => ({
            ...d,
            venta_por: d.producto_nuevo ? d.venta_por : undefined,
            cantidad_recibida: esGranel(d.venta_por) ? Number(d.cantidad_recibida) : undefined,
            reparto: surtida
              ? sabores
                  .filter((v) => v.piezas > 0)
                  .map(({ producto_negocio_id, piezas, variante_nueva }) => ({
                    producto_negocio_id,
                    piezas,
                    variante_nueva,
                  }))
              : undefined,
            // El precio por kilo solo ayuda a capturar: a granel siempre se manda el importe.
            importe_renglon: por_precio && !esGranel(d.venta_por) ? null : this.bruto(this.details.at(i)),
            costo_empaque:
              por_precio && !esGranel(d.venta_por)
                ? money(Number(d.costo_empaque))
                : money(this.bruto(this.details.at(i)) / d.cantidad_empaques),
            nombre_producto_nuevo: d.nombre_producto_nuevo.trim(),
            codigo_barras_nuevo: d.codigo_barras_nuevo.trim(),
            ieps_cuota: d.ieps_cuota && !sinComprobante,
            tasa_ieps: aplica_ieps && !sinComprobante ? Number(tasa_ieps) / 100 : 0,
            tasa_iva: sinComprobante ? 0 : Number(tasa_iva) / 100,
            numero_lote: d.numero_lote || null,
            fecha_caducidad: d.fecha_caducidad || null,
          }),
        ),
      })
      .subscribe({
        next: (creada) => {
          if (creada?.comprobantes_sin_guardar || this.comprobantes.pendientes() || this.comprobantes.conError()) {
            this.feedback.warning('Compra guardada, pero faltó un comprobante', 'Agrégalo desde el detalle de la compra.');
          }
          void this.router.navigate(['/compras']);
        },
        error: (r) => {
          this.saving.set(false);
          this.error.set(r.error?.mensaje ?? 'No fue posible confirmar la compra.');
        },
      });
    if (this.comprobantes.pendientes()) void this.comprobantes.esperar(ESPERA_COMPROBANTES_MS).then(guardar);
    else guardar();
  }
}

type DetalleCompra = ComprasComponent['borrador'];

const sinAcentos = (texto: string): string =>
  texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
