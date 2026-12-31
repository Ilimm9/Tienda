import { CommonModule } from '@angular/common';
import { Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormArray,
  FormBuilder,
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { SelectModule } from 'primeng/select';

import { ArchivosService } from '../../shared/archivos/archivos.service';
import { AsignarImagenesComponent } from '../imagenes/asignar-imagenes.component';
import { ImagenProductoComponent } from '../imagenes/imagen-producto.component';
import { ImagenElegida, ImagenSugerida } from '../imagenes/imagenes.models';
import { ImagenesProductoService } from '../imagenes/imagenes-producto.service';
import { ContextoService } from '../../contexto/contexto.service';
import { VistasService } from '../../contexto/vistas.service';
import { AgregarCatalogoComponent } from './agregar-catalogo.component';
import { ImportReportComponent } from './import-report.component';
import { ModalComponent } from '../../shared/ui/modal/modal.component';
import { FeedbackService } from '../../shared/feedback/feedback.service';
import { esGranel, FORMAS_VENTA, simboloVenta, textoCantidad, unidadesVenta, VentaPor } from '../../shared/medida';
import { MermaVentanaComponent } from '../inventario/merma-ventana.component';
import { ProductoMerma } from '../inventario/mermas.service';
import {
  CatalogOption,
  CreateUnitRequest,
  ProductImportPreview,
  ProductImportResult,
  ProductLookup,
  ProductRow,
  ProductVariantRow,
  UnitOption,
} from './product.models';
import { ProductosService } from './productos.service';
import Swal from 'sweetalert2/dist/sweetalert2.esm.js';
import { forkJoin, of, switchMap } from 'rxjs';
import { PERMISOS } from '../../contexto/permisos';
import { PuedeDirective } from '../../contexto/puede.directive';

type VariantFormGroup = FormGroup<{
  id: FormControl<string>;
  atributos: FormControl<string>;
  sku_interno: FormControl<string>;
  generar_sku_interno: FormControl<boolean>;
  precio_venta: FormControl<number>;
  stock_inicial: FormControl<number>;
  codigo_barras: FormControl<string>;
}>;

interface VariantDimension {
  nombre: string;
  valores: string[];
  nuevoValor: string;
}

type VariantAttribute = { nombre: string; valor: string };

type PageMode = 'list' | 'create' | 'edit' | 'import' | 'agregar';

@Component({
  selector: 'app-productos',
  standalone: true,
  imports: [
    PuedeDirective,
    AsignarImagenesComponent,
    ImagenProductoComponent,
    ImportReportComponent,
    AgregarCatalogoComponent,
    MermaVentanaComponent,
    ModalComponent,
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    SelectModule,
  ],
  templateUrl: './productos.component.html',
  styleUrl: './productos.component.css',
})
export class ProductosComponent {
  readonly P = PERMISOS;
  private readonly productosService = inject(ProductosService);
  private readonly contexto = inject(ContextoService);
  private readonly vistas = inject(VistasService);
  /** Configuración > Vistas: un negocio puede ocultar Marcas y Categorías (sus datos se conservan). */
  readonly marcasVisibles = computed(() => this.vistas.visible('marcas'));
  readonly categoriasVisibles = computed(() => this.vistas.visible('categorias'));
  readonly columnasLista = computed(() => (this.categoriasVisibles() ? 7 : 6));
  // Cambiar el precio al editar requiere precios.autorizar; sin él se conserva el vigente.
  // Crear e importar productos es solo del propietario (capability 31).
  readonly esPropietario = computed(() => this.contexto.negocio()?.tipo_miembro === 'propietario');
  readonly puedeCambiarPrecio = computed(() => this.contexto.puede(PERMISOS.precioAutorizar));
  // Precios al abrir la edición: '' para el producto simple y el ID de cada variante existente.
  private preciosOriginales = new Map<string, number>();
  private readonly feedback = inject(FeedbackService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly router = inject(Router, { optional: true });

  /** La lista siempre se ve; el modo de la ruta decide qué ventana se abre encima. */
  readonly pageMode = (this.route?.snapshot.data['mode'] as PageMode | undefined) ?? 'list';

  readonly products = signal<ProductRow[]>([]);
  readonly productSearch = signal('');
  readonly productPageFirst = signal(0);
  readonly productCategoryFilter = signal<string | null>(null);
  readonly productBrandFilter = signal<string | null>(null);
  readonly productProviderFilter = signal<string | null>(null);
  readonly productStatusFilter = signal<string | null>(null);
  readonly productTypeFilter = signal<'all' | 'simple' | 'variants'>('all');
  readonly productCategoryOptions = computed(() =>
    this.filterOptions(this.products(), 'categoria'),
  );
  readonly productBrandOptions = computed(() => this.filterOptions(this.products(), 'marca'));
  readonly productProviderOptions = computed(() => [
    { id: '__sin_proveedor__', nombre: 'Sin proveedor' },
    ...this.providers(),
  ]);
  readonly productStatusOptions = [
    { id: 'En stock', nombre: 'En stock' },
    { id: 'Bajo stock', nombre: 'Bajo stock' },
    { id: 'Agotado', nombre: 'Agotado' },
  ];
  readonly productTypeOptions = [
    { id: 'all', nombre: 'Todos los tipos' },
    { id: 'simple', nombre: 'Productos simples' },
    { id: 'variants', nombre: 'Con variantes' },
  ];
  readonly filteredProducts = computed(() =>
    this.products().filter((product) => this.matchesProductFilters(product)),
  );
  readonly productRowsOptions = [10, 25, 50];
  readonly productRows = signal(10);
  readonly expandedProducts = signal<ReadonlySet<string>>(new Set());
  readonly paginatedProducts = computed(() =>
    this.filteredProducts().slice(this.productPageFirst(), this.productPageFirst() + this.productRows()),
  );
  readonly productPage = computed(() => Math.floor(this.productPageFirst() / this.productRows()));
  readonly productTotalPages = computed(() =>
    Math.max(1, Math.ceil(this.filteredProducts().length / this.productRows())),
  );
  readonly productRange = computed(() => {
    const total = this.filteredProducts().length;
    if (!total) return '0 de 0';
    const first = this.productPageFirst() + 1;
    return `${first}–${Math.min(total, this.productPageFirst() + this.productRows())} de ${total}`;
  });
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  /** Carga del producto que se edita (independiente de la lista de fondo). */
  readonly editLoading = signal(false);
  readonly editError = signal<string | null>(null);
  readonly categories = signal<CatalogOption[]>([]);
  readonly brands = signal<CatalogOption[]>([]);
  readonly categoryOptions = computed(() => [...this.categories(), { id: '__new_category__', nombre: 'Crear nueva…' }]);
  readonly brandOptions = computed(() => [
    ...this.brands(),
    { id: '__new_brand__', nombre: 'Crear nueva…' },
  ]);
  readonly providers = signal<CatalogOption[]>([]);
  readonly branches = signal<CatalogOption[]>([]);
  readonly units = signal<UnitOption[]>([]);
  readonly unitOptions = computed(() => [...this.units(), { id: '__new_unit__', nombre: 'Crear nueva…', simbolo: '' }]);
  readonly catalogLoadErrors = signal<string[]>([]);
  readonly branchReady = signal(false);
  readonly saving = signal(false);
  readonly brandCreating = signal(false);
  readonly brandCreationVisible = signal(false);
  readonly brandCreationError = signal<string | null>(null);
  readonly categoryCreating = signal(false);
  readonly categoryCreationVisible = signal(false);
  readonly categoryCreationError = signal<string | null>(null);
  readonly unitCreating = signal(false);
  readonly unitCreationVisible = signal(false);
  readonly unitCreationError = signal<string | null>(null);
  readonly imageLookupLoading = signal(false);
  readonly imageLookupError = signal<string | null>(null);
  readonly previewImageURL = signal<string | null>(null);
  /** Elección por guardar; nula si la imagen no cambió. */
  readonly imagenElegida = signal<ImagenElegida | null>(null);
  readonly notaImagen = signal<string | null>(null);
  readonly subiendoImagen = signal(false);
  readonly imagenesDisponibles = signal(false);
  readonly asignandoImagenes = signal(false);
  /** La persona decidió (eligió, subió o quitó): ninguna sugerencia la cambia. */
  private imagenDecidida = false;
  private readonly alDestruir = inject(DestroyRef);
  private esperaSugerencia?: ReturnType<typeof setTimeout>;
  private readonly imagenesProducto = inject(ImagenesProductoService);
  private readonly archivosService = inject(ArchivosService);
  readonly lookupSources = signal<string[]>([]);
  readonly catalogLookupWarnings = signal<string[]>([]);
  readonly failedProductImages = signal<ReadonlySet<string>>(new Set());
  // La carga masiva siempre usa la sucursal activa del contexto.
  readonly importSucursal = computed(() => this.contexto.sucursal());
  readonly downloadingImportErrors = signal(false);
  readonly importing = signal(false);
  readonly importError = signal<string | null>(null);
  readonly importResult = signal<ProductImportResult | null>(null);
  readonly importPreview = signal<ProductImportPreview | null>(null);
  readonly editingProduct = signal<ProductRow | null>(null);
  readonly variantDimensions = signal<VariantDimension[]>([]);
  /** Columnas de la tabla de variantes: solo las características que ya tienen valores. */
  readonly dimensionesTabla = computed(() => this.variantDimensions().filter((dimension) => dimension.valores.length > 0));
  readonly newDimensionName = signal('');
  readonly deletingProductId = signal<string | null>(null);
  readonly stockEditing = signal(false);
  private lastLookup: ProductLookup | null = null;
  /** Precio base antes del último cambio: las variantes con ese precio lo siguen. */
  private precioBaseAnterior = 0;
  private categoriesLoaded = false;
  private brandsLoaded = false;
  formError: string | null = null;
  // Surtido por sucursal (28): al crear un producto que ya existe en otra sucursal,
  // el formulario ofrece agregarlo a esta en lugar de duplicarlo.
  readonly productoEnOtraSucursal = signal<{ id: string; nombre: string } | null>(null);
  readonly agregandoASucursal = signal(false);
  importFile: File | null = null;
  importDropActive = false;

  get importBranchId(): string {
    return this.importSucursal()?.id ?? '';
  }

  readonly productForm = this.formBuilder.nonNullable.group({
    nombre: ['', [Validators.required, Validators.maxLength(255)]],
    sku_interno: ['', Validators.maxLength(120)],
    generar_sku_interno: [false],
    tiene_variantes: [false],
    variantes: this.formBuilder.array<VariantFormGroup>([]),
    codigo_barras: ['', Validators.pattern(/^\d{8,14}$/)],
    imagen_url: [''],
    marca_id: [''],
    proveedor_id: [''],
    categoria_id: [''],
    sucursal_id: ['', Validators.required],
    descripcion: ['', Validators.maxLength(2000)],
    contenido: this.formBuilder.control<number | null>(null, [Validators.min(0)]),
    unidad_contenido: ['', Validators.maxLength(30)],
    unidad_medida_id: [''],
    presentacion: ['', Validators.maxLength(100)],
    precio_venta: [0, [Validators.required, Validators.min(0)]],
    costo_proveedor: [0, [Validators.required, Validators.min(0)]],
    venta_por: ['PIEZA' as VentaPor],
    stock_inicial: [0, [Validators.required, Validators.min(0)]],
    motivo_precio: ['', Validators.maxLength(200)],
  });
  readonly brandForm = this.formBuilder.nonNullable.group({
    nombre: ['', [Validators.required, Validators.maxLength(180)]],
  });
  readonly categoryForm = this.formBuilder.nonNullable.group({ nombre: ['', [Validators.required, Validators.maxLength(180)]] });
  readonly unitForm = this.formBuilder.nonNullable.group({
    nombre: ['', [Validators.required, Validators.maxLength(100)]],
    simbolo: ['', [Validators.required, Validators.maxLength(20)]],
    tipo: ['VOLUMEN', Validators.required],
  });

  constructor() {
    this.productForm.controls.precio_venta.valueChanges.subscribe((precio) => this.onBasePriceChanged(precio));
    // La lista queda de fondo en todos los modos. Solo un cambio real de negocio o sucursal
    // recarga; la revalidación del contexto al recuperar el foco reemplaza los objetos con los mismos IDs.
    const contextoLista = computed(() => `${this.contexto.negocio()?.id ?? ''}:${this.contexto.sucursal()?.id ?? ''}`);
    effect(() => {
      contextoLista();
      untracked(() => {
        this.loadProducts();
        this.consultarImagenes();
      });
    });
    if (this.pageMode === 'create') {
      this.openCreateDialog();
    } else if (this.pageMode === 'import') {
      this.openImportDialog();
      // Una vista previa validada para otra sucursal no debe importarse en la nueva.
      const sucursalImportacion = computed(() => this.contexto.sucursal()?.id ?? '');
      effect(() => {
        sucursalImportacion();
        untracked(() => {
          this.importPreview.set(null);
          this.importResult.set(null);
        });
      });
    } else if (this.pageMode === 'edit') {
      this.loadProductForEdit();
    }
  }

  get negocioID(): string {
    return this.contexto.negocio()?.id ?? '';
  }
  private get sucursalID(): string { return this.contexto.sucursal()?.id ?? ''; }

  private cargaProductos = 0;

  loadProducts(): void {
    const carga = ++this.cargaProductos;
    const negocio = this.negocioID;
    const sucursal = this.contexto.sucursal()?.id;
    this.products.set([]);
    if (!negocio || !sucursal) { this.loading.set(false); this.error.set('Selecciona un negocio y una sucursal activa.'); return; }
    const vigente = () => carga === this.cargaProductos && negocio === this.negocioID && sucursal === this.contexto.sucursal()?.id;
    // Con una lista guardada se muestra de inmediato y se refresca en segundo plano.
    const guardada = this.productosService.listaGuardada(negocio, sucursal);
    if (guardada) this.products.set(guardada);
    this.loading.set(!guardada);
    this.error.set(null);
    this.productosService.listByBusiness(this.negocioID, this.sucursalID).subscribe({
      next: ({ items }) => {
        if (!vigente()) return;
        this.products.set(items ?? []);
        this.loading.set(false);
        this.openPendingEdit(items ?? []);
      },
      error: () => {
        if (!vigente()) return;
        if (guardada) this.feedback.error('No fue posible actualizar los productos.', 'Se muestra la última lista cargada.');
        else this.error.set('No fue posible cargar los productos.');
        this.loading.set(false);
        if (this.pendingEditId) {
          this.editLoading.set(false);
          this.editError.set('No fue posible cargar el producto.');
        }
      },
    });
    this.productosService.listProviders(this.negocioID).subscribe({
      next: (items) => this.providers.set(items),
      error: () => this.providers.set([]),
    });
  }

  isListPage(): boolean {
    return true;
  }

  isFormPage(): boolean {
    return this.pageMode === 'create' || this.pageMode === 'edit';
  }

  isImportPage(): boolean {
    return this.pageMode === 'import';
  }

  isAddFromCatalogPage(): boolean {
    return this.pageMode === 'agregar';
  }

  /** ID del producto que se abrirá en cuanto llegue la lista fresca de la sucursal. */
  private pendingEditId: string | null = null;

  private loadProductForEdit(): void {
    const productId = this.route?.snapshot.paramMap.get('productoId');
    if (!productId) {
      this.navigate(['/catalogo/productos']);
      return;
    }
    this.pendingEditId = productId;
    this.editLoading.set(true);
    this.editError.set(null);
    if (!this.negocioID || !this.sucursalID) {
      this.editLoading.set(false);
      this.editError.set('Selecciona un negocio y una sucursal activa.');
    }
  }

  /** La edición usa la misma respuesta fresca de la lista de fondo (sin pedirla dos veces). */
  private openPendingEdit(items: ProductRow[]): void {
    const productId = this.pendingEditId;
    if (!productId) return;
    this.pendingEditId = null;
    this.editLoading.set(false);
    const product = items.find((item) => item.id === productId);
    if (!product) {
      this.editError.set('No fue posible encontrar el producto solicitado.');
      return;
    }
    this.openEditDialog(product);
  }

  openCreateDialog(): void {
    const branchControl = this.productForm.controls.sucursal_id;
    this.productForm.reset({
      nombre: '',
      sku_interno: '',
      generar_sku_interno: true,
      tiene_variantes: false,
      marca_id: '',
      proveedor_id: '',
      categoria_id: '',
      sucursal_id: '',
      codigo_barras: '',
      imagen_url: '',
      descripcion: '',
      contenido: null,
      unidad_contenido: '',
      presentacion: '',
      unidad_medida_id: '',
      precio_venta: 0,
      costo_proveedor: 0,
      stock_inicial: 0,
    });
    this.productForm.controls.sucursal_id.enable();
    this.productForm.controls.stock_inicial.enable();
    this.productForm.controls.sku_interno.disable();
    this.onGenerateSKUChanged();
    this.productForm.controls.precio_venta.enable();
    this.productForm.controls.stock_inicial.enable();
    this.productForm.controls.variantes.clear();
    this.variantDimensions.set([]);
    this.precioBaseAnterior = 0;
    this.editingProduct.set(null);
    this.stockEditing.set(false);
    this.categories.set([]);
    this.brands.set([]);
    this.providers.set([]);
    this.branches.set([]);
    this.branchReady.set(false);
    this.imageLookupLoading.set(false);
    this.imageLookupError.set(null);
    this.prepararImagen(null);
    this.lookupSources.set([]);
    this.catalogLookupWarnings.set([]);
    this.catalogLoadErrors.set([]);
    this.lastLookup = null;
    this.categoriesLoaded = false;
    this.brandsLoaded = false;
    this.formError = null;
    this.resetBrandCreation();
    this.productosService.listCategories(this.negocioID).subscribe({
      next: (items) => {
        this.categories.set(items);
        this.categoriesLoaded = true;
        this.applyCatalogSuggestions();
      },
      error: () => this.addCatalogLoadError('No fue posible cargar las categorías.'),
    });
    this.productosService.listBrands(this.negocioID).subscribe({
      next: (items) => {
        this.brands.set(items);
        this.brandsLoaded = true;
        this.applyCatalogSuggestions();
      },
      error: () => this.addCatalogLoadError('No fue posible cargar las marcas.'),
    });
    this.productosService.listProviders(this.negocioID).subscribe({
      next: (items) => this.providers.set(items),
      error: () => this.addCatalogLoadError('No fue posible cargar los proveedores.'),
    });
    this.productosService.listBranches(this.negocioID).subscribe({
      next: (items) => {
        this.branches.set(items);
        if (items.length === 0) {
          this.formError = 'No se encontró una sucursal activa para registrar el inventario.';
          return;
        }
        const activa = this.contexto.sucursal()?.id;
        branchControl.setValue(items.find((item) => item.id === activa)?.id ?? items[0].id);
        this.branchReady.set(true);
      },
      error: () => {
        this.formError = 'No fue posible cargar las sucursales.';
      },
    });
    this.productosService.listUnits(this.negocioID).subscribe({
      next: (items) => this.units.set(items),
      error: () => this.addCatalogLoadError('No fue posible cargar las unidades de medida.'),
    });
  }

  openEditDialog(product: ProductRow): void {
    this.categories.set([]);
    this.brands.set([]);
    this.units.set([]);
    this.catalogLoadErrors.set([]);
    this.imageLookupLoading.set(false);
    this.imageLookupError.set(null);
    this.prepararImagen(product);
    this.lookupSources.set([]);
    this.catalogLookupWarnings.set([]);
    this.lastLookup = null;
    this.formError = null;
    this.resetBrandCreation();
    this.editingProduct.set(product);
    this.stockEditing.set(false);
    this.branchReady.set(true);
    const branchID = this.contexto.sucursal()?.id;
    const currentStock = product.inventario?.find((item) => item.sucursal_id === branchID)?.stock ?? product.stock;
    this.productForm.reset({
      nombre: product.nombre,
      sku_interno: product.sku ?? '',
      generar_sku_interno: false,
      tiene_variantes: product.variantes.length > 0,
      codigo_barras: product.codigo_barras ?? '',
      imagen_url: product.imagen_url ?? '',
      marca_id: product.marca_id ?? '',
      proveedor_id: product.proveedor_id ?? '',
      categoria_id: product.categoria_id ?? '',
      sucursal_id: '',
      descripcion: product.descripcion ?? '',
      contenido: product.contenido,
      unidad_contenido: product.unidad_contenido ?? '',
      unidad_medida_id: product.unidad_medida_id ?? '',
      presentacion: product.presentacion ?? '',
      precio_venta: product.precio,
      venta_por: product.venta_por ?? 'PIEZA',
      stock_inicial: currentStock,
      motivo_precio: '',
    });
    this.precioBaseAnterior = Number(product.precio) || 0;
    this.preciosOriginales = new Map([['', product.precio], ...product.variantes.map((variant) => [variant.id, variant.precio] as [string, number])]);
    this.productForm.controls.sucursal_id.disable();
    this.productForm.controls.stock_inicial.disable();
    this.productForm.controls.sku_interno.disable();
    this.productForm.controls.variantes.clear();
    this.variantDimensions.set([]);
    if (product.variantes.length > 0) {
      const dimensions = new Map<string, string[]>();
      product.variantes.forEach((variant) => variant.atributos.forEach((attribute) => {
        const values = dimensions.get(attribute.nombre) ?? [];
        if (!values.includes(attribute.valor)) values.push(attribute.valor);
        dimensions.set(attribute.nombre, values);
      }));
      this.variantDimensions.set([...dimensions.entries()].map(([nombre, valores]) => ({ nombre, valores, nuevoValor: '' })));
      product.variantes.forEach((variant) => {
        const control = this.createVariantForm();
        const variantStock = variant.inventario?.find((item) => item.sucursal_id === branchID)?.stock ?? variant.stock;
        control.patchValue({ id: variant.id, atributos: this.serializeVariantAttributes(variant.atributos), sku_interno: variant.sku ?? '', precio_venta: variant.precio, stock_inicial: variantStock, codigo_barras: variant.codigo_barras ?? '', generar_sku_interno: !variant.sku });
        control.controls.stock_inicial.disable();
        this.variantControls.push(control);
      });
      this.onVariantsChanged();
    }
    this.syncPriceEditing();
    this.productForm.markAsPristine();
    this.productForm.markAsUntouched();
    this.productosService.listCategories(this.negocioID).subscribe({
      next: (items) => this.categories.set(items),
      error: () => this.addCatalogLoadError('No fue posible cargar las categorías.'),
    });
    this.productosService.listBrands(this.negocioID).subscribe({
      next: (items) => this.brands.set(items),
      error: () => this.addCatalogLoadError('No fue posible cargar las marcas.'),
    });
    this.productosService.listProviders(this.negocioID).subscribe({
      next: (items) => this.providers.set(items),
      error: () => this.addCatalogLoadError('No fue posible cargar los proveedores.'),
    });
    this.productosService.listUnits(this.negocioID).subscribe({
      next: (items) => this.units.set(items),
      error: () => this.addCatalogLoadError('No fue posible cargar las unidades de medida.'),
    });
  }

  enableStockEditing(): void {
    if (!this.editingProduct()) return;
    if (!this.contexto.puede(PERMISOS.inventarioAjustar)) {
      void Swal.fire({
        icon: 'error',
        title: 'Sin permiso para ajustar inventario',
        text: 'Necesitas el permiso inventario.ajustar para modificar el stock.',
      });
      return;
    }
    Swal.fire({
      icon: 'warning',
      title: 'Ajustar existencias',
      text: 'Este cambio modificará el inventario de la sucursal activa y quedará registrado. ¿Deseas continuar?',
      showCancelButton: true,
      confirmButtonText: 'Sí, editar stock',
      cancelButtonText: 'Cancelar',
      reverseButtons: true,
    }).then((result) => {
      if (!result.isConfirmed) return;
      this.stockEditing.set(true);
      this.productForm.controls.stock_inicial.enable();
      this.syncVariantStockEditing();
    });
  }

  confirmDeactivate(product: ProductRow): void {
    if (
      this.deletingProductId() ||
      !window.confirm(
        `¿Deseas desactivar "${product.nombre}"? Podrás conservar su historial e inventario.`,
      )
    )
      return;
    this.deletingProductId.set(product.id);
    this.productosService.deactivate(this.negocioID, product.id).subscribe({
      next: () => {
        this.deletingProductId.set(null);
        this.loadProducts();
      },
      error: (response) => {
        this.deletingProductId.set(null);
        this.error.set(response.error?.mensaje ?? 'No fue posible desactivar el producto.');
      },
    });
  }

  navigateToCreate(): void {
    this.navigate(['/catalogo/productos/nuevo']);
  }

  navigateToEdit(product: ProductRow): void {
    this.navigate(['/catalogo/productos', product.id, 'editar']);
  }

  navigateToAddFromCatalog(): void {
    this.navigate(['/catalogo/productos/agregar-del-catalogo']);
  }

    navigateToImport(): void {
    this.navigate(['/catalogo/productos/importar']);
  }

  openImportDialog(): void {
    this.importFile = null;
    this.importDropActive = false;
    this.importError.set(null);
    this.importResult.set(null);
    this.importPreview.set(null);
  }

  onImportFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.setImportFile(input.files?.[0] ?? null);
    input.value = '';
  }

  openImportFilePicker(event: MouseEvent, input: HTMLInputElement): void {
    if (event.target !== input && !this.importing()) input.click();
  }

  onImportDragOver(event: DragEvent): void {
    event.preventDefault();
    if (!this.importing()) this.importDropActive = true;
  }

  onImportDragLeave(event: DragEvent): void {
    event.preventDefault();
    if (this.isMovingWithinDropzone(event)) return;
    this.importDropActive = false;
  }

  onImportDrop(event: DragEvent): void {
    event.preventDefault();
    this.importDropActive = false;
    if (!this.importing()) this.setImportFile(event.dataTransfer?.files?.[0] ?? null);
  }

  removeImportFile(event: MouseEvent, input: HTMLInputElement): void {
    event.stopPropagation();
    if (this.importing()) return;
    input.value = '';
    this.setImportFile(null);
  }

  private isMovingWithinDropzone(event: DragEvent): boolean {
    return (
      event.currentTarget instanceof HTMLElement &&
      event.relatedTarget instanceof Node &&
      event.currentTarget.contains(event.relatedTarget)
    );
  }

  private setImportFile(file: File | null): void {
    this.importFile = file;
    this.importError.set(null);
    this.importResult.set(null);
    this.importPreview.set(null);
  }

  validateProductImport(): void {
    if (!this.importFile || !this.importBranchId || this.importing()) return;
    this.importing.set(true);
    this.importError.set(null);
    this.importResult.set(null);
    this.importPreview.set(null);
    const file = this.importFile;
    const branchId = this.importBranchId;
    this.productosService.previewProductImport(this.negocioID, branchId, file).subscribe({
      next: (preview) => {
        this.importPreview.set(this.normalizeImportPreview(preview));
        this.importing.set(false);
      },
      error: (response) => {
        this.importing.set(false);
        this.importError.set(response.error?.mensaje ?? 'No fue posible validar el archivo.');
      },
    });
  }

  downloadImportErrors(): void {
    if (!this.importFile || !this.importBranchId || this.downloadingImportErrors()) return;
    const file = this.importFile;
    this.downloadingImportErrors.set(true);
    this.productosService.downloadProductImportErrors(this.negocioID, this.importBranchId, file).subscribe({
      next: (blob) => {
        this.downloadingImportErrors.set(false);
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `errores-${file.name}`;
        link.click();
        URL.revokeObjectURL(url);
      },
      error: () => {
        this.downloadingImportErrors.set(false);
        this.feedback.error('No fue posible descargar el archivo de errores.');
      },
    });
  }

  importExistingProducts(): void {
    if (
      !this.importFile ||
      !this.importBranchId ||
      !this.importPreview()?.insertables ||
      this.importing()
    )
      return;
    this.importing.set(true);
    this.importError.set(null);
    this.executeProductImport(
      this.importFile,
      this.importBranchId,
      (this.importPreview()!.catalogos_nuevos ?? []).length > 0,
    );
  }

  private executeProductImport(file: File, branchId: string, authorizeNewCatalogs: boolean): void {
    this.productosService.importProducts(this.negocioID, branchId, file, authorizeNewCatalogs).subscribe({
      next: (job) => {
        Swal.fire({
          title: 'Importando archivo',
          html: '<p id="import-progress-stage">Preparando importación</p><progress id="import-progress" value="0" max="100" style="width:100%"></progress><p id="import-progress-value">0%</p>',
          allowOutsideClick: false,
          allowEscapeKey: false,
          showConfirmButton: false,
        });
        this.pollProductImport(job.id);
      },
      error: (response) => {
        this.importing.set(false);
        this.importError.set(response.error?.mensaje ?? 'No fue posible importar el archivo.');
      },
    });
  }

  private pollProductImport(importId: string): void {
    this.productosService.productImportStatus(this.negocioID, importId).subscribe({
      next: (job) => {
        const stage = document.getElementById('import-progress-stage');
        const progress = document.getElementById('import-progress') as HTMLProgressElement | null;
        const value = document.getElementById('import-progress-value');
        if (stage) stage.textContent = job.etapa;
        if (progress) progress.value = job.porcentaje;
        if (value) value.textContent = `${job.porcentaje}%`;
        if (job.estado === 'pendiente' || job.estado === 'procesando') {
          window.setTimeout(() => this.pollProductImport(importId), 750);
          return;
        }
        this.importing.set(false);
        this.importPreview.set(null);
        if (job.estado === 'completada' && job.resultado) {
          const result = this.normalizeImportResult(job.resultado);
          this.importResult.set(result);
          if (result.creadas > 0) this.loadProducts();
          const partial =
            result.omitidas > 0 || result.invalidas > 0 || result.advertencias.length > 0;
          Swal.fire({
            icon: partial ? 'warning' : 'success',
            title: 'Importación terminada',
            text: `${result.creadas} filas importadas correctamente · ${result.productos_simples_creados ?? 0} productos simples · ${result.productos_base_creados} familias nuevas · ${result.productos_base_reutilizados} familias reutilizadas · ${result.variantes_creadas} variantes · ${result.omitidas} omitidas · ${result.invalidas} inválidas`,
            confirmButtonText: 'Ver registros',
          }).then(() => {
            this.navigate(['/catalogo/productos']);
          });
          return;
        }
        this.importError.set(job.mensaje_error ?? 'No fue posible importar el archivo.');
        Swal.fire({
          icon: 'error',
          title: 'No fue posible importar',
          text: job.mensaje_error ?? 'Ocurrió un error durante la importación.',
        });
      },
      error: () => {
        this.importing.set(false);
        this.importError.set('No fue posible consultar el progreso de importación.');
        Swal.close();
      },
    });
  }

  private normalizeImportResult(result: ProductImportResult): ProductImportResult {
    return {
      ...result,
      errores: result.errores ?? [],
      advertencias: result.advertencias ?? [],
    };
  }

  private normalizeImportPreview(preview: ProductImportPreview): ProductImportPreview {
    return {
      ...preview,
      errores: preview.errores ?? [],
      advertencias: preview.advertencias ?? [],
      catalogos_nuevos: preview.catalogos_nuevos ?? [],
      filas_correctas: preview.filas_correctas ?? [],
    };
  }

  productImportTemplateUrl(): string {
    return this.productosService.productImportTemplateUrl(this.negocioID);
  }

  onBranchSelected(): void {
    this.branchReady.set(!!this.productForm.controls.sucursal_id.value);
  }

  onUnitContentSelected(unitID: string): void {
    if (unitID === '__new_unit__') {
      this.productForm.controls.unidad_medida_id.setValue('');
      this.unitCreationVisible.set(true);
      this.unitCreationError.set(null);
      return;
    }
    const unit = this.units().find((item) => item.id === unitID);
    this.productForm.controls.unidad_contenido.setValue(unit?.simbolo ?? '');
  }

  onCategorySelected(categoryID: string): void {
    if (categoryID === '__new_category__') {
      this.productForm.controls.categoria_id.setValue('');
      this.categoryCreationVisible.set(true);
      this.categoryCreationError.set(null);
    }
  }

  createCategory(): void {
    this.categoryForm.markAllAsTouched();
    if (this.categoryForm.invalid || this.categoryCreating()) return;
    const nombre = this.categoryForm.controls.nombre.value.trim();
    this.categoryCreating.set(true);
    this.productosService.createCategory(this.negocioID, nombre).subscribe({
      next: () => this.productosService.listCategories(this.negocioID).subscribe({
        next: (items) => { this.categories.set(items); this.categoryCreating.set(false); const created = items.find((item) => this.normalizeCatalogText(item.nombre) === this.normalizeCatalogText(nombre)); if (!created) { this.categoryCreationError.set('La categoría fue creada, pero no fue posible seleccionarla.'); return; } this.productForm.controls.categoria_id.setValue(created.id); this.categoryCreationVisible.set(false); this.categoryForm.reset(); },
        error: () => { this.categoryCreating.set(false); this.categoryCreationError.set('La categoría fue creada, pero no fue posible recargarla.'); },
      }),
      error: (response) => { this.categoryCreating.set(false); this.categoryCreationError.set(response.error?.mensaje ?? 'No fue posible crear la categoría.'); },
    });
  }

  createUnit(): void {
    this.unitForm.markAllAsTouched();
    if (this.unitForm.invalid || this.unitCreating()) return;
    const value = this.unitForm.getRawValue();
    const simbolo = value.simbolo.trim();
    const payload: CreateUnitRequest = { ...value, nombre: value.nombre.trim(), simbolo, factor_a_base: 1, permite_fraccion: true, decimales: 2 };
    this.unitCreating.set(true);
    this.productosService.createUnit(this.negocioID, payload).subscribe({
      next: () => this.productosService.listUnits(this.negocioID).subscribe({
        next: (items) => { this.units.set(items); this.unitCreating.set(false); const created = items.find((item) => this.normalizeCatalogText(item.simbolo) === this.normalizeCatalogText(payload.simbolo)); if (!created) { this.unitCreationError.set('La unidad fue creada, pero no fue posible seleccionarla.'); return; } this.productForm.controls.unidad_medida_id.setValue(created.id); this.productForm.controls.unidad_contenido.setValue(created.simbolo); this.unitCreationVisible.set(false); this.unitForm.reset({ nombre: '', simbolo: '', tipo: 'VOLUMEN' }); },
        error: () => { this.unitCreating.set(false); this.unitCreationError.set('La unidad fue creada, pero no fue posible recargarla.'); },
      }),
      error: (response) => { this.unitCreating.set(false); this.unitCreationError.set(response.error?.mensaje ?? 'No fue posible crear la unidad.'); },
    });
  }

  onGenerateSKUChanged(): void {
    const controls = this.productForm.controls;
    if (controls.generar_sku_interno.value) {
      controls.sku_interno.setValue('');
      controls.sku_interno.disable();
      return;
    }
    if (this.editingProduct()) controls.sku_interno.disable();
    else controls.sku_interno.enable();
  }

  get variantControls(): FormArray<VariantFormGroup> {
    return this.productForm.controls.variantes;
  }

  onVariantsChanged(): void {
    const controls = this.productForm.controls;
    if (controls.tiene_variantes.value) {
      controls.sku_interno.disable();
      controls.stock_inicial.disable();
      controls.codigo_barras.setValue('');
      const editing = this.editingProduct();
      if (editing && editing.variantes.length === 0 && this.variantControls.length === 0) {
        this.variantDimensions.set([]);
      }
      this.syncVariantStockEditing();
      return;
    }
    if (this.editingProduct()) controls.sku_interno.disable();
    else controls.sku_interno.enable();
    controls.stock_inicial.enable();
    this.variantControls.clear();
    this.variantDimensions.set([]);
  }

  addVariant(): void {
    const control = this.createVariantForm();
    this.syncVariantControlPriceEditing(control);
    this.variantControls.push(control);
  }

  addDimension(): void {
    const nombre = this.newDimensionName().trim();
    if (!nombre || this.variantDimensions().some((dimension) => this.normalizeCatalogText(dimension.nombre) === this.normalizeCatalogText(nombre))) return;
    this.variantDimensions.update((items) => [...items, { nombre, valores: [], nuevoValor: '' }]);
    this.newDimensionName.set('');
    // Sin valores la tabla no cambia todavía.
    this.sincronizarCombinaciones();
  }

  removeDimension(index: number): void {
    this.variantDimensions.update((items) => items.filter((_, itemIndex) => itemIndex !== index));
    this.sincronizarCombinaciones();
  }

  setDimensionValue(index: number, value: string): void {
    this.variantDimensions.update((items) => items.map((item, itemIndex) => itemIndex === index ? { ...item, nuevoValor: value } : item));
  }

  addDimensionValue(index: number): void {
    const dimension = this.variantDimensions()[index];
    if (!dimension) return;
    const value = dimension.nuevoValor.trim();
    if (!value || dimension.valores.some((current) => this.normalizeCatalogText(current) === this.normalizeCatalogText(value))) return;
    const estabaVacia = dimension.valores.length === 0;
    this.variantDimensions.update((items) => items.map((item, itemIndex) =>
      itemIndex === index ? { ...item, valores: [...item.valores, value], nuevoValor: '' } : item,
    ));
    this.sincronizarCombinaciones({ nombre: dimension.nombre, valor: value, estabaVacia });
  }

  removeDimensionValue(dimensionIndex: number, valueIndex: number): void {
    this.variantDimensions.update((items) => items.map((item, itemIndex) => itemIndex === dimensionIndex ? { ...item, valores: item.valores.filter((_, index) => index !== valueIndex) } : item));
    this.sincronizarCombinaciones();
  }

  canGenerateCombinations(): boolean {
    return this.variantDimensions().length > 0 && this.variantDimensions().every((dimension) => dimension.valores.length > 0);
  }

  /** Vuelve a crear todas las combinaciones que falten (por ejemplo, filas borradas con su ✕). */
  generateCombinations(): void {
    if (!this.canGenerateCombinations()) return;
    const existing = new Set(this.variantControls.controls.map((control) => this.variantKey(this.parseVariantAttributes(control.controls.atributos.value))));
    for (const attributes of this.combinaciones(this.variantDimensions())) {
      if (!existing.has(this.variantKey(attributes))) this.variantControls.push(this.crearFilaVariante(attributes));
    }
  }

  /**
   * Deja la tabla de variantes igual a las características y valores actuales, al momento:
   * - conserva las filas que siguen existiendo, con su código, precio y stock;
   * - quita las que usan un valor borrado (las de edición, igual que su ✕);
   * - al quitar una característica, cada fila conserva sus datos con los valores que quedan;
   * - al agregar un valor, agrega sus combinaciones. Si es el primer valor de una característica
   *   nueva, completa las filas que ya había en lugar de duplicarlas.
   * Una característica sin valores todavía no cambia la tabla. Nunca desmarca «Con variantes».
   */
  sincronizarCombinaciones(nuevo?: VariantAttribute & { estabaVacia: boolean }): void {
    const dimensiones = this.dimensionesTabla();
    const norm = (value: string) => this.normalizeCatalogText(value);
    const combinaciones = this.combinaciones(dimensiones);
    const usadas = new Set<string>();
    const filasPrevias = this.variantControls.length;

    for (let index = 0; index < this.variantControls.length; ) {
      const control = this.variantControls.at(index);
      const actuales = new Map(this.parseVariantAttributes(control.controls.atributos.value).map((attribute) => [norm(attribute.nombre), attribute.valor]));
      let valida = true;
      const proyectada: (VariantAttribute | null)[] = dimensiones.map((dimension) => {
        const valor = actuales.get(norm(dimension.nombre));
        if (valor === undefined) return null;
        const vigente = dimension.valores.find((item) => norm(item) === norm(valor));
        if (!vigente) valida = false;
        return { nombre: dimension.nombre, valor: vigente ?? valor };
      });
      const destino = valida
        ? combinaciones.find((combinacion) =>
            !usadas.has(this.variantKey(combinacion)) &&
            combinacion.every((attribute, position) => !proyectada[position] || norm(proyectada[position]!.valor) === norm(attribute.valor)),
          )
        : undefined;
      if (!destino) {
        this.variantControls.removeAt(index);
        continue;
      }
      usadas.add(this.variantKey(destino));
      const serializada = this.serializeVariantAttributes(destino);
      if (control.controls.atributos.value !== serializada) control.controls.atributos.setValue(serializada);
      index++;
    }

    if (!nuevo || (nuevo.estabaVacia && filasPrevias > 0)) return;
    for (const combinacion of combinaciones) {
      const tieneNuevo = combinacion.some((attribute) => norm(attribute.nombre) === norm(nuevo.nombre) && norm(attribute.valor) === norm(nuevo.valor));
      if (tieneNuevo && !usadas.has(this.variantKey(combinacion))) {
        usadas.add(this.variantKey(combinacion));
        this.variantControls.push(this.crearFilaVariante(combinacion));
      }
    }
  }

  private combinaciones(dimensiones: VariantDimension[]): VariantAttribute[][] {
    if (!dimensiones.length) return [];
    return dimensiones.reduce<VariantAttribute[][]>(
      (rows, dimension) => rows.flatMap((row) => dimension.valores.map((valor) => [...row, { nombre: dimension.nombre, valor }])),
      [[]],
    );
  }

  /** Fila nueva: toma el precio base actual (sin permiso de precios en edición queda en 0). */
  private crearFilaVariante(attributes: VariantAttribute[]): VariantFormGroup {
    const control = this.createVariantForm();
    control.controls.atributos.setValue(this.serializeVariantAttributes(attributes));
    control.controls.precio_venta.setValue(this.precioBase());
    if (this.editingProduct()) this.syncVariantControlStockEditing(control);
    this.syncVariantControlPriceEditing(control);
    return control;
  }

  private precioBase(): number {
    const precio = Number(this.productForm.controls.precio_venta.value);
    return Number.isFinite(precio) && precio > 0 ? precio : 0;
  }

  /**
   * Al cambiar el precio base, lo siguen las variantes que no se editaron a mano: las nuevas
   * sin tocar o las que tienen el precio base anterior. Las editadas a mano se respetan.
   */
  private onBasePriceChanged(value: number | null): void {
    const anterior = this.precioBaseAnterior;
    const precio = Number(value);
    this.precioBaseAnterior = Number.isFinite(precio) ? precio : 0;
    if (!this.productForm.controls.tiene_variantes.value) return;
    this.variantControls.controls.forEach((control) => {
      const precioVariante = control.controls.precio_venta;
      if (precioVariante.disabled) return;
      const sigueBase = Number(precioVariante.value) === anterior || (precioVariante.pristine && !control.controls.id.value);
      if (sigueBase) precioVariante.setValue(this.precioBaseAnterior);
    });
  }

  variantAttributeValues(index: number): { nombre: string; valor: string }[] {
    return this.parseVariantAttributes(this.variantControls.at(index).controls.atributos.value);
  }

  /** Valor de una característica en una fila (vacío si la fila no la tiene). */
  variantAttributeValue(index: number, nombre: string): string {
    const buscado = this.normalizeCatalogText(nombre);
    return this.variantAttributeValues(index).find((attribute) => this.normalizeCatalogText(attribute.nombre) === buscado)?.valor ?? '';
  }

  private serializeVariantAttributes(attributes: { nombre: string; valor: string }[]): string {
    return attributes.map((attribute) => `${attribute.nombre}=${attribute.valor}`).join(';');
  }

  private createVariantForm(): VariantFormGroup {
    return this.formBuilder.nonNullable.group({
      id: [''],
      atributos: ['', Validators.required],
      sku_interno: ['', Validators.maxLength(120)],
      generar_sku_interno: [true],
      precio_venta: [0, [Validators.required, Validators.min(0)]],
      stock_inicial: [0, [Validators.required, Validators.min(0)]],
      codigo_barras: ['', Validators.pattern(/^\d{8,14}$/)],
    });
  }

  removeVariant(index: number): void {
    this.variantControls.removeAt(index);
    if (this.variantControls.length === 0) {
      this.productForm.controls.tiene_variantes.setValue(false);
      this.onVariantsChanged();
    }
  }

  private addCatalogLoadError(message: string): void {
    this.catalogLoadErrors.update((messages) =>
      messages.includes(message) ? messages : [...messages, message],
    );
  }

  canSubmitProduct(): boolean {
    if (this.subiendoImagen()) return false;
    if (this.saving()) return false;
    if (this.productForm.controls.tiene_variantes.value && !this.hasValidVariants()) return false;
    if (this.editingProduct()) return this.productForm.dirty;
    return this.branchReady();
  }

  canLookupProduct(): boolean {
    return (
      /^\d{8,14}$/.test(this.productForm.controls.codigo_barras.value.trim()) &&
      !this.imageLookupLoading()
    );
  }

  onBarcodeEnter(event: Event): void {
    event.preventDefault();
    if (this.canLookupProduct()) this.lookupProduct();
  }

  onBarcodeChanged(): void {
    if (this.lastLookup) {
      const controls = this.productForm.controls;
      if (controls.nombre.pristine) controls.nombre.setValue('');
      if (controls.sku_interno.pristine) controls.sku_interno.setValue('');
      if (controls.descripcion.pristine) controls.descripcion.setValue('');
      if (controls.precio_venta.pristine) controls.precio_venta.setValue(0);
      if (controls.contenido.pristine) controls.contenido.setValue(null);
      if (controls.unidad_contenido.pristine) controls.unidad_contenido.setValue('');
      if (controls.marca_id.pristine) controls.marca_id.setValue('');
      if (controls.categoria_id.pristine) controls.categoria_id.setValue('');
    }
    if (!this.imagenDecidida) this.quitarVistaImagen();
    this.lookupSources.set([]);
    this.imageLookupError.set(null);
    this.catalogLookupWarnings.set([]);
    this.lastLookup = null;
    this.sugerirPorCodigo();
  }

  private consultarImagenes(): void {
    const negocio = this.negocioID;
    if (!negocio || !this.contexto.puede(PERMISOS.catalogoGestionar)) return;
    this.archivosService.disponibles(negocio).subscribe((d) => {
      if (negocio === this.negocioID) this.imagenesDisponibles.set(d.imagenes);
    });
  }

  private prepararImagen(product: ProductRow | null): void {
    clearTimeout(this.esperaSugerencia);
    this.imagenElegida.set(null);
    this.notaImagen.set(null);
    this.subiendoImagen.set(false);
    this.previewImageURL.set(product?.imagen_url ?? null);
    // Una imagen elegida antes se respeta; la de una consulta externa sí se puede reemplazar.
    this.imagenDecidida = !!product?.imagen_url && !!product.imagen_origen;
  }

  private quitarVistaImagen(): void {
    this.productForm.controls.imagen_url.setValue('');
    this.previewImageURL.set(null);
    this.imagenElegida.set(null);
    this.notaImagen.set(null);
  }

  private ponerImagen(imagen: ImagenElegida, nota: string | null): void {
    this.imagenElegida.set(imagen);
    this.productForm.controls.imagen_url.setValue(imagen.url);
    this.previewImageURL.set(imagen.url);
    this.notaImagen.set(nota);
    this.imageLookupError.set(null);
  }

  elegirImagen(imagen: ImagenElegida): void {
    this.imagenDecidida = true;
    this.ponerImagen(imagen, null);
    this.productForm.controls.imagen_url.markAsDirty();
  }

  quitarImagen(): void {
    this.imagenDecidida = true;
    this.quitarVistaImagen();
    this.productForm.controls.imagen_url.markAsDirty();
  }

  /** Espera a que se termine de escribir o de leer el código. */
  private sugerirPorCodigo(): void {
    clearTimeout(this.esperaSugerencia);
    if (this.imagenDecidida || !this.imagenesDisponibles()) return;
    const codigo = this.productForm.controls.codigo_barras.value.trim();
    if (!/^\d{8,14}$/.test(codigo)) return;
    this.esperaSugerencia = setTimeout(() => {
      this.imagenesProducto.porCodigo(this.negocioID, codigo).pipe(takeUntilDestroyed(this.alDestruir)).subscribe({
        next: (imagen) => {
          if (imagen && this.productForm.controls.codigo_barras.value.trim() === codigo) this.aplicarSugerencia(imagen);
        },
        // Es solo una sugerencia: si falla, la persona puede elegir o buscar.
        error: () => undefined,
      });
    }, 400);
  }

  private aplicarSugerencia(imagen: ImagenSugerida): void {
    if (this.imagenDecidida || this.subiendoImagen()) return;
    this.ponerImagen(imagen, 'Sugerida por el código de barras.');
  }

  alAsignarImagenes(): void {
    this.asignandoImagenes.set(false);
    this.productosService.olvidarListas();
    this.loadProducts();
  }

  lookupProduct(): void {
    if (!this.canLookupProduct()) return;

    const barcode = this.productForm.controls.codigo_barras.value.trim();
    this.imageLookupLoading.set(true);
    this.imageLookupError.set(null);
    this.productosService.lookupProduct(this.negocioID, barcode).subscribe({
      next: (product) => {
        this.imageLookupLoading.set(false);
        if (this.productForm.controls.codigo_barras.value.trim() !== barcode) return;

        this.lastLookup = product;
        this.lookupSources.set(product.fuentes ?? []);
        this.applyProductSuggestions(product);
        this.applyCatalogSuggestions();

        if (product.imagen_catalogo) {
          this.aplicarSugerencia(product.imagen_catalogo);
          return;
        }
        if (this.imagenDecidida) return;
        if (!product.imagen_url) {
          this.imageLookupError.set(
            'El producto fue encontrado, pero no tiene una imagen disponible.',
          );
          this.quitarVistaImagen();
          return;
        }
        this.imagenElegida.set(null);
        this.notaImagen.set(null);
        this.productForm.controls.imagen_url.setValue(product.imagen_url);
        this.previewImageURL.set(product.imagen_url);
      },
      error: (response) => {
        this.imageLookupLoading.set(false);
        if (this.productForm.controls.codigo_barras.value.trim() !== barcode) return;
        this.imageLookupError.set(
          response.error?.mensaje ?? 'No fue posible buscar el producto en PrecioCheck.',
        );
      },
    });
  }

  private applyProductSuggestions(product: ProductLookup): void {
    const controls = this.productForm.controls;

    if (product.nombre && (controls.nombre.pristine || !controls.nombre.value.trim())) {
      controls.nombre.setValue(product.nombre);
    }
    if (
      product.descripcion &&
      (controls.descripcion.pristine || !controls.descripcion.value.trim())
    ) {
      controls.descripcion.setValue(product.descripcion);
    }
    if (product.precio_sugerido !== null && controls.precio_venta.pristine) {
      controls.precio_venta.setValue(product.precio_sugerido);
    }
    if (product.contenido !== null && controls.contenido.pristine) {
      controls.contenido.setValue(product.contenido);
    }
    if (
      product.unidad_contenido &&
      (controls.unidad_contenido.pristine || !controls.unidad_contenido.value.trim())
    ) {
      controls.unidad_contenido.setValue(product.unidad_contenido);
    }
  }

  private applyCatalogSuggestions(): void {
    const product = this.lastLookup;
    if (!product) return;

    const warnings: string[] = [];
    const brandControl = this.productForm.controls.marca_id;
    const categoryControl = this.productForm.controls.categoria_id;

    if (this.marcasVisibles() && product.marca && this.brandsLoaded && (brandControl.pristine || !brandControl.value)) {
      const brand = this.findCatalogMatch(this.brands(), product.marca);
      if (brand) brandControl.setValue(brand.id);
      else warnings.push(`La marca "${product.marca}" no existe en el catálogo local.`);
    }
    if (
      this.categoriasVisibles() &&
      product.categoria &&
      this.categoriesLoaded &&
      (categoryControl.pristine || !categoryControl.value)
    ) {
      const category = this.findCatalogMatch(this.categories(), product.categoria);
      if (category) categoryControl.setValue(category.id);
      else warnings.push(`La categoría "${product.categoria}" no existe en el catálogo local.`);
    }

    this.catalogLookupWarnings.set(warnings);
  }

  private findCatalogMatch(
    options: CatalogOption[],
    suggestion: string,
  ): CatalogOption | undefined {
    const normalizedSuggestion = this.normalizeCatalogText(suggestion);
    return options.find(
      (option) => this.normalizeCatalogText(option.nombre) === normalizedSuggestion,
    );
  }

  private normalizeCatalogText(value: string): string {
    return value
      .trim()
      .toLocaleLowerCase('es-MX')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  handlePreviewImageError(): void {
    this.quitarVistaImagen();
    this.imageLookupError.set('La imagen encontrada no está disponible.');
  }

  hasProductImageFailed(productId: string): boolean {
    return this.failedProductImages().has(productId);
  }

  hasVariants(product: ProductRow): boolean {
    return product.variantes.length > 0;
  }

  variantStockTotal(product: ProductRow): number {
    return product.variantes.reduce((total, variant) => total + variant.stock, 0);
  }

  variantAttributes(variant: ProductVariantRow): string {
    return variant.atributos
      .map((attribute) => `${attribute.nombre}: ${attribute.valor}`)
      .join(' · ');
  }

  setProductSearch(value: string): void {
    this.productSearch.set(value);
    this.resetProductPagination();
  }

  setProductCategoryFilter(value: string | null): void {
    this.productCategoryFilter.set(value);
    this.resetProductPagination();
  }

  setProductBrandFilter(value: string | null): void {
    this.productBrandFilter.set(value);
    this.resetProductPagination();
  }
  setProductProviderFilter(value: string | null): void {
    this.productProviderFilter.set(value);
    this.resetProductPagination();
  }

  setProductStatusFilter(value: string | null): void {
    this.productStatusFilter.set(value);
    this.resetProductPagination();
  }

  setProductTypeFilter(value: 'all' | 'simple' | 'variants' | null): void {
    this.productTypeFilter.set(value ?? 'all');
    this.resetProductPagination();
  }

  clearProductFilters(): void {
    this.productSearch.set('');
    this.productCategoryFilter.set(null);
    this.productBrandFilter.set(null);
    this.productProviderFilter.set(null);
    this.productStatusFilter.set(null);
    this.productTypeFilter.set('all');
    this.resetProductPagination();
  }

  onProductTablePage(first: number): void {
    this.productPageFirst.set(first);
  }

  setProductRows(rows: number | string): void {
    this.productRows.set(Number(rows) || 10);
    this.resetProductPagination();
  }

  goToProductPage(page: number): void {
    const last = this.productTotalPages() - 1;
    this.onProductTablePage(Math.min(Math.max(0, page), last) * this.productRows());
  }

  toggleVariants(product: ProductRow): void {
    const next = new Set(this.expandedProducts());
    if (next.has(product.id)) next.delete(product.id);
    else next.add(product.id);
    this.expandedProducts.set(next);
  }

  isExpanded(product: ProductRow): boolean {
    return this.expandedProducts().has(product.id);
  }

  /** Iniciales para la miniatura cuando el producto no tiene imagen. */
  productInitials(product: ProductRow): string {
    return product.nombre.trim().slice(0, 2).toUpperCase() || '—';
  }

  /** Tono fijo por producto para que la miniatura no cambie entre recargas. */
  productTone(product: ProductRow): string {
    const tones = ['salvia', 'durazno', 'mantequilla', 'lavanda'];
    return tones[product.nombre.length % tones.length];
  }

  statusPill(status: string | null | undefined): string {
    const pills: Record<string, string> = {
      'en-stock': 'pastilla--exito',
      'bajo-stock': 'pastilla--atencion',
      agotado: 'pastilla--peligro',
    };
    return pills[this.getStatusClass(status)] ?? 'pastilla--neutra';
  }

  private resetProductPagination(): void {
    this.productPageFirst.set(0);
  }

  private filterOptions(products: ProductRow[], field: 'categoria' | 'marca'): CatalogOption[] {
    const values = new Map<string, CatalogOption>();
    for (const product of products) {
      const value = product[field];
      const id = field === 'categoria' ? product.categoria_id : product.marca_id;
      if (value && id) values.set(id, { id, nombre: value });
    }
    return [...values.values()].sort((first, second) =>
      first.nombre.localeCompare(second.nombre, 'es'),
    );
  }

  private matchesProductFilters(product: ProductRow): boolean {
    const query = this.normalizeProductFilter(this.productSearch());
    const category = this.categoriasVisibles() ? this.productCategoryFilter() : null;
    const brand = this.marcasVisibles() ? this.productBrandFilter() : null;
    const provider = this.productProviderFilter();
    const status = this.productStatusFilter();
    const type = this.productTypeFilter();
    if (category && product.categoria_id !== category) return false;
    if (brand && product.marca_id !== brand) return false;
    if (provider === '__sin_proveedor__' && product.proveedor_id) return false;
    if (provider && provider !== '__sin_proveedor__' && product.proveedor_id !== provider)
      return false;
    if (status && product.estado !== status) return false;
    if (type === 'simple' && this.hasVariants(product)) return false;
    if (type === 'variants' && !this.hasVariants(product)) return false;
    if (!query) return true;
    const searchable = [
      product.nombre,
      product.presentacion,
      product.descripcion,
      product.marca,
      product.categoria,
      product.sku,
      product.codigo_barras,
      ...product.variantes.flatMap((variant) => [
        variant.sku,
        variant.codigo_barras,
        ...variant.atributos.flatMap((attribute) => [
          attribute.nombre,
          attribute.valor,
          `${attribute.nombre}=${attribute.valor}`,
        ]),
      ]),
    ];
    return searchable.some((value) => this.normalizeProductFilter(value).includes(query));
  }

  private normalizeProductFilter(value: string | null | undefined): string {
    return (value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLocaleLowerCase('es');
  }

  handleProductImageError(productId: string): void {
    this.failedProductImages.update((current) => new Set([...current, productId]));
  }

  closeCreateDialog(): void {
    if (!this.saving()) this.navigate(['/catalogo/productos']);
  }

  /** «Del catálogo del negocio» terminó: se vuelve a la lista, que se recarga. */
  onAddedFromCatalog(): void {
    this.navigate(['/catalogo/productos']);
  }

  /** Tarjetas «Producto simple / Con variantes»: usan el mismo control `tiene_variantes`. */
  tipoBloqueado(): boolean {
    return !!this.editingProduct()?.variantes.length;
  }

  elegirTipo(conVariantes: boolean): void {
    const control = this.productForm.controls.tiene_variantes;
    if (this.tipoBloqueado() || control.value === conVariantes) return;
    control.setValue(conVariantes);
    control.markAsDirty();
    this.onVariantsChanged();
  }

  readonly formasVenta = FORMAS_VENTA;
  readonly esGranel = esGranel;
  readonly simboloVenta = simboloVenta;

  /** El producto del formulario se vende por kilo, litro o metro. */
  granel(): boolean {
    const controls = this.productForm.controls;
    return !controls.tiene_variantes.value && esGranel(controls.venta_por.value);
  }

  /** « por kg» en las etiquetas de costo y precio; vacío por pieza. */
  porUnidad(): string {
    return this.granel() ? ` por ${simboloVenta(this.productForm.controls.venta_por.value)}` : '';
  }

  unidadesStock(): string {
    return this.granel() ? unidadesVenta(this.productForm.controls.venta_por.value) : 'Piezas';
  }

  /** Con existencias no se cambia: 50 piezas pasarían a ser 50 kilos. */
  ventaPorBloqueada(): boolean {
    const editing = this.editingProduct();
    return !!editing && (editing.stock !== 0 || (editing.inventario ?? []).some((item) => item.stock !== 0));
  }

  elegirVentaPor(ventaPor: VentaPor): void {
    const control = this.productForm.controls.venta_por;
    if (this.ventaPorBloqueada() || control.value === ventaPor) return;
    control.setValue(ventaPor);
    control.markAsDirty();
  }

  /** «12 und.» o «48.500 kg». */
  textoStock(product: ProductRow): string {
    return esGranel(product.venta_por) ? textoCantidad(product.stock, product.venta_por) : `${product.stock} und.`;
  }

  readonly merma = signal<ProductoMerma | null>(null);
  readonly negocioActivoId = computed(() => this.contexto.negocio()?.id ?? '');
  readonly sucursalActivaId = computed(() => this.contexto.sucursal()?.id ?? '');

  abrirMerma(product: ProductRow, variant?: ProductVariantRow): void {
    this.merma.set({
      id: product.id,
      varianteId: variant?.id ?? null,
      nombre: variant ? `${product.nombre} · ${this.variantAttributes(variant)}` : product.nombre,
      ventaPor: product.venta_por ?? 'PIEZA',
      existencia: variant?.stock ?? product.stock,
    });
  }

  mermaRegistrada(): void {
    this.merma.set(null);
    this.feedback.success('Merma registrada');
    this.loadProducts();
  }

  /** Margen con el precio base y el costo del proveedor (gris si falta un dato). */
  margen(): { tono: 'gana' | 'pierde' | 'falta'; porcentaje: string; texto: string } {
    const costo = Number(this.productForm.controls.costo_proveedor.value);
    const precio = Number(this.productForm.controls.precio_venta.value);
    if (!(costo > 0) || !(precio > 0)) {
      return { tono: 'falta', porcentaje: '—', texto: 'Captura costo y precio para calcularlo.' };
    }
    const porcentaje = `${(((precio - costo) / costo) * 100).toFixed(1)}%`;
    const diferencia = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(Math.abs(precio - costo));
    return precio >= costo
      ? { tono: 'gana', porcentaje, texto: `Ganas ${diferencia} por ${this.granel() ? simboloVenta(this.productForm.controls.venta_por.value) : 'pieza'}.` }
      : { tono: 'pierde', porcentaje, texto: `Vendes ${diferencia} por debajo del costo.` };
  }

  /** Obligatorios (*) que faltan o no son válidos, para la nota del pie. */
  datosFaltantes(): number {
    const controls = this.productForm.controls;
    const requeridos = [controls.nombre, controls.precio_venta, controls.costo_proveedor, controls.stock_inicial, controls.sucursal_id];
    const faltan = requeridos.filter((control) => control.enabled && control.invalid).length;
    const variantesIncompletas = controls.tiene_variantes.value && (!this.hasValidVariants() || this.variantControls.invalid) ? 1 : 0;
    return faltan + variantesIncompletas;
  }

  notaPieProducto(): string {
    const faltan = this.datosFaltantes();
    if (faltan > 0) return faltan === 1 ? 'Falta 1 dato obligatorio (*)' : `Faltan ${faltan} datos obligatorios (*)`;
    if (this.editingProduct() && !this.productForm.dirty) return 'Sin cambios por guardar';
    return 'Listo para guardar';
  }

  /** «Detalles opcionales» se abre solo cuando uno de sus campos tiene error. */
  detallesConError(): boolean {
    return this.hasError('marca_id') || this.hasError('sucursal_id') || this.hasError('descripcion');
  }

  resumenDetalles(): string {
    const partes = [this.marcasVisibles() ? 'Marca' : null, this.branches().length > 1 && !this.editingProduct() ? 'sucursal' : null, 'descripción'].filter(Boolean) as string[];
    const texto = partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}` : partes[0];
    return texto.charAt(0).toUpperCase() + texto.slice(1);
  }

  leyendaVariantes(): string {
    if (this.editingProduct() && !this.puedeCambiarPrecio()) {
      return 'Sin permiso para cambiar precios: las variantes existentes conservan su precio y las nuevas quedan sin precio.';
    }
    return 'Las variantes nuevas toman el precio base; puedes cambiarlo en cada una.';
  }

  /** Nombre del archivo de importación y nota del pie de Carga masiva. */
  notaPieImportacion(): string {
    const preview = this.importPreview();
    if (this.importResult()) return 'Importación terminada.';
    if (preview) return `Se importan ${preview.insertables} productos; las filas con error se omiten.`;
    return this.importFile ? 'Valida el archivo para revisar errores y advertencias.' : 'Elige un archivo XLSX para empezar.';
  }

  private navigate(commands: string[]): void {
    void this.router?.navigate(commands);
  }

  hasError(field: string): boolean {
    const control = this.productForm.get(field);
    return !!control && control.invalid && (control.dirty || control.touched);
  }

  onBrandSelected(value: string): void {
    if (value === '__new_brand__') {
      this.productForm.controls.marca_id.setValue('');
      this.brandCreationVisible.set(true);
      this.brandForm.reset();
      this.brandCreationError.set(null);
      return;
    }
    this.brandCreationVisible.set(false);
  }

  cancelBrandCreation(): void {
    if (this.brandCreating()) return;
    this.brandCreationVisible.set(false);
    this.brandForm.reset();
    this.brandCreationError.set(null);
  }

  createBrand(): void {
    this.brandForm.markAllAsTouched();
    if (this.brandForm.invalid || this.brandCreating()) return;

    const nombre = this.brandForm.controls.nombre.value.trim();
    this.brandCreating.set(true);
    this.brandCreationError.set(null);
    this.productosService.createBrand(this.negocioID, nombre).subscribe({
      next: () =>
        this.productosService.listBrands(this.negocioID).subscribe({
          next: (items) => {
            this.brands.set(items);
            const created = items.find(
              (brand) => brand.nombre.trim().toLocaleLowerCase() === nombre.toLocaleLowerCase(),
            );
            this.brandCreating.set(false);
            if (!created) {
              this.brandCreationError.set(
                'La marca fue creada, pero no fue posible encontrarla al recargar el catálogo.',
              );
              return;
            }
            this.productForm.controls.marca_id.setValue(created.id);
            this.brandCreationVisible.set(false);
            this.brandForm.reset();
          },
          error: () => {
            this.brandCreating.set(false);
            this.brandCreationError.set(
              'La marca fue creada, pero no fue posible recargar el catálogo.',
            );
          },
        }),
      error: (response) => {
        this.brandCreating.set(false);
        this.brandCreationError.set(response.error?.mensaje ?? 'No fue posible crear la marca.');
      },
    });
  }

  private resetBrandCreation(): void {
    this.brandCreating.set(false);
    this.brandCreationVisible.set(false);
    this.brandCreationError.set(null);
    this.brandForm.reset();
  }

  getStatusClass(status: string | null | undefined): string {
    return status?.trim().toLowerCase().replaceAll(' ', '-') ?? 'sin-estado';
  }

  saveProduct(): void {
    if (!this.canSubmitProduct()) {
      return;
    }

    if (this.productForm.invalid) {
      this.productForm.markAllAsTouched();
      return;
    }
    const editing = this.editingProduct();
    if (editing && editing.variantes.length === 0 && this.productForm.controls.tiene_variantes.value) {
      void Swal.fire({
        icon: 'warning',
        title: 'Convertir a producto con variantes',
        text: 'El stock, SKU y código de barras actuales no se copiarán. Deberás asignarlos manualmente a las nuevas variantes; el historial anterior se conservará.',
        showCancelButton: true,
        confirmButtonText: 'Convertir y guardar',
        cancelButtonText: 'Cancelar',
        reverseButtons: true,
      }).then((result) => {
        if (result.isConfirmed) this.persistProduct();
      });
      return;
    }
    this.persistProduct();
  }

  private persistProduct(): void {
    const elegida = this.imagenElegida();
    const imagen = elegida ? { origen: elegida.origen, id: elegida.id } : undefined;
    this.saving.set(true);
    this.formError = null;
    this.productoEnOtraSucursal.set(null);
    const value = this.productForm.getRawValue();
    const payload = {
      ...value,
      venta_por: value.tiene_variantes ? ('PIEZA' as const) : value.venta_por,
      marca_id: value.marca_id || null,
      proveedor_id: value.proveedor_id || null,
      categoria_id: value.categoria_id || null,
      descripcion: value.descripcion || null,
      contenido: value.contenido,
      unidad_contenido: value.unidad_contenido || null,
      unidad_medida_id: value.unidad_medida_id || null,
      presentacion: value.presentacion || null,
      codigo_barras: value.codigo_barras.trim() || null,
      imagen_url: value.imagen_url || null,
      ...(imagen && { imagen }),
      variantes: value.tiene_variantes
        ? value.variantes.map((variant) => ({
            id: variant.id || null,
            atributos: this.parseVariantAttributes(variant.atributos),
            sku_interno: variant.sku_interno.trim(),
            generar_sku_interno: variant.generar_sku_interno,
            precio_venta: variant.precio_venta,
            stock_inicial: variant.stock_inicial,
            codigo_barras: variant.codigo_barras.trim() || null,
          }))
        : undefined,
    };
    const editing = this.editingProduct();
    const request = editing
      ? this.productosService.update(this.negocioID, editing.id, {
          nombre: payload.nombre,
          venta_por: payload.venta_por,
          marca_id: payload.marca_id,
          proveedor_id: payload.proveedor_id,
          categoria_id: payload.categoria_id,
          descripcion: payload.descripcion,
          contenido: payload.contenido,
          unidad_contenido: payload.unidad_contenido,
          unidad_medida_id: payload.unidad_medida_id,
          presentacion: payload.presentacion,
          precio_venta: payload.precio_venta,
          sucursal_id: this.sucursalID,
          motivo_precio: this.mostrarMotivoPrecio() ? value.motivo_precio.trim() || undefined : undefined,
          codigo_barras: payload.codigo_barras,
          imagen_url: payload.imagen_url,
          ...(imagen && { imagen }),
          variantes: payload.tiene_variantes
            ? payload.variantes!.map((variant) => ({
                id: variant.id,
                atributos: variant.atributos,
                precio_venta: variant.precio_venta,
                codigo_barras: variant.codigo_barras,
              }))
            : [],
        })
      : this.productosService.create(this.negocioID, payload);
    const directStockRequests = this.stockEditing() && editing && !payload.tiene_variantes
      ? this.inventoryAdjustments(editing, payload)
      : [];
    const stockRequests$ = this.stockEditing() && editing
      ? payload.tiene_variantes
        ? this.inventoryAdjustmentsAfterSave(editing, payload)
        : (directStockRequests.length ? forkJoin(directStockRequests) : of([]))
      : of([]);
    request.pipe(
      switchMap(() => stockRequests$),
    ).subscribe({
      next: () => {
        this.saving.set(false);
        this.navigate(['/catalogo/productos']);
      },
      error: (response) => {
        this.saving.set(false);
        this.formError = this.productSaveError(response);
        const conflicto = response.error as { codigo?: string; producto_id?: string; nombre?: string } | null;
        if (!editing && response.status === 409 && conflicto?.codigo === 'PRODUCTO_EN_OTRA_SUCURSAL' && conflicto.producto_id) {
          this.productoEnOtraSucursal.set({ id: conflicto.producto_id, nombre: conflicto.nombre ?? '' });
        }
      },
    });
  }

  /** Agrega el producto existente a la sucursal activa con el precio, costo y stock capturados. */
  agregarExistenteASucursal(): void {
    const existente = this.productoEnOtraSucursal();
    if (!existente || this.agregandoASucursal()) return;
    const value = this.productForm.getRawValue();
    this.agregandoASucursal.set(true);
    this.formError = null;
    this.productosService.addProductToBranch(this.negocioID, existente.id, {
      sucursal_id: this.sucursalID,
      precio_venta: Number(value.precio_venta) || 0,
      costo: Number(value.costo_proveedor) || 0,
      stock_inicial: Number(value.stock_inicial) || 0,
    }).subscribe({
      next: () => {
        this.agregandoASucursal.set(false);
        this.productoEnOtraSucursal.set(null);
        this.navigate(['/catalogo/productos']);
      },
      error: (response) => {
        this.agregandoASucursal.set(false);
        this.formError = this.productSaveError(response);
      },
    });
  }

  private inventoryAdjustments(editing: ProductRow | null, payload: { stock_inicial: number; tiene_variantes: boolean; variantes?: Array<{ id: string | null; stock_inicial: number }> }) {
    if (!editing) return [];
    const branchID = this.contexto.sucursal()?.id;
    if (!branchID) return [];
    const requests = [] as ReturnType<ProductosService['adjustInventory']>[];
    if (!payload.tiene_variantes) {
      const current = editing.inventario?.find((item) => item.sucursal_id === branchID)?.stock ?? editing.stock;
      if (payload.stock_inicial !== current) requests.push(this.productosService.adjustInventory(this.negocioID, editing.id, { sucursal_id: branchID, stock: payload.stock_inicial }));
    } else {
      payload.variantes?.forEach((variant, index) => {
        const current = editing.variantes[index]?.inventario?.find((item) => item.sucursal_id === branchID)?.stock ?? editing.variantes[index]?.stock ?? 0;
        if (variant.id && variant.stock_inicial !== current) requests.push(this.productosService.adjustInventory(this.negocioID, editing.id, { sucursal_id: branchID, variante_id: variant.id, stock: variant.stock_inicial }));
      });
    }
    return requests;
  }

  private inventoryAdjustmentsAfterSave(
    editing: ProductRow,
    payload: { tiene_variantes: boolean; variantes?: Array<{ id: string | null; atributos: { nombre: string; valor: string }[]; stock_inicial: number }> },
  ) {
    const branchID = this.contexto.sucursal()?.id;
    if (!branchID || !payload.tiene_variantes) return of([]);
    return this.productosService.listByBusiness(this.negocioID, branchID).pipe(
      switchMap(({ items }) => {
        const saved = (items ?? []).find((product) => product.id === editing.id);
        if (!saved) throw new Error('No fue posible recargar las variantes del producto.');
        const requests = (payload.variantes ?? []).flatMap((variant) => {
          const savedVariant = variant.id
            ? saved.variantes.find((item) => item.id === variant.id)
            : saved.variantes.find((item) => this.variantKey(item.atributos) === this.variantKey(variant.atributos));
          if (!savedVariant) return [];
          const current = savedVariant.inventario?.find((item) => item.sucursal_id === branchID)?.stock ?? (variant.id ? savedVariant.stock : 0);
          if (variant.stock_inicial === current) return [];
          return [this.productosService.adjustInventory(this.negocioID, saved.id, {
            sucursal_id: branchID,
            variante_id: savedVariant.id,
            stock: variant.stock_inicial,
          })];
        });
        return requests.length ? forkJoin(requests) : of([]);
      }),
    );
  }

  private variantKey(attributes: { nombre: string; valor: string }[]): string {
    return attributes
      .map((attribute) => `${this.normalizeCatalogText(attribute.nombre)}=${this.normalizeCatalogText(attribute.valor)}`)
      .sort()
      .join(';');
  }

  private hasValidVariants(): boolean {
    if (this.variantControls.length === 0) return false;
    const keys = new Set<string>();
    return this.variantControls.controls.every((control) => {
      const attributes = this.parseVariantAttributes(control.controls.atributos.value);
      if (attributes.length === 0) return false;
      const names = new Set(attributes.map((attribute) => this.normalizeCatalogText(attribute.nombre)));
      if (names.size !== attributes.length) return false;
      const key = this.variantKey(attributes);
      if (keys.has(key)) return false;
      keys.add(key);
      return true;
    });
  }

  /** Hay un precio distinto del vigente al abrir la edición (o una variante nueva con precio). */
  precioCambiado(): boolean {
    if (!this.editingProduct()) return false;
    if (!this.productForm.controls.tiene_variantes.value) {
      return Number(this.productForm.controls.precio_venta.value) !== this.preciosOriginales.get('');
    }
    return this.variantControls.controls.some((control) => {
      const price = Number(control.controls.precio_venta.value);
      const id = control.controls.id.value;
      return id ? price !== this.preciosOriginales.get(id) : price > 0;
    });
  }

  mostrarMotivoPrecio(): boolean {
    return this.puedeCambiarPrecio() && this.precioCambiado();
  }

  private syncPriceEditing(): void {
    if (!this.editingProduct()) return;
    // Sin emitir: valueChanges del precio base reescribe el precio de todas las variantes.
    if (this.puedeCambiarPrecio()) this.productForm.controls.precio_venta.enable({ emitEvent: false });
    else this.productForm.controls.precio_venta.disable({ emitEvent: false });
    this.variantControls.controls.forEach((control) => this.syncVariantControlPriceEditing(control));
  }

  // Sin permiso, las variantes existentes conservan su precio y las nuevas quedan sin precio.
  private syncVariantControlPriceEditing(control: VariantFormGroup): void {
    if (!this.editingProduct() || this.puedeCambiarPrecio()) return;
    if (!control.controls.id.value) control.controls.precio_venta.setValue(0);
    control.controls.precio_venta.disable();
  }

  private syncVariantStockEditing(): void {
    this.variantControls.controls.forEach((control) => this.syncVariantControlStockEditing(control));
  }

  private syncVariantControlStockEditing(control: VariantFormGroup): void {
    if (!this.editingProduct()) return;
    if (this.stockEditing()) control.controls.stock_inicial.enable();
    else control.controls.stock_inicial.disable();
  }

  private productSaveError(response: { error?: unknown; message?: string }): string {
    const error = response.error;
    if (error && typeof error === 'object' && 'mensaje' in error) {
      const message = (error as { mensaje?: unknown }).mensaje;
      if (typeof message === 'string' && message.trim()) return message;
    }
    if (typeof error === 'string' && error.trim()) return error;
    return response.message?.trim() || 'No fue posible guardar el producto.';
  }

  private parseVariantAttributes(value: string): { nombre: string; valor: string }[] {
    return value
      .split(';')
      .map((item) => {
        const [nombre, ...valueParts] = item.split('=');
        return { nombre: nombre.trim(), valor: valueParts.join('=').trim() };
      })
      .filter((attribute) => attribute.nombre && attribute.valor);
  }
}
