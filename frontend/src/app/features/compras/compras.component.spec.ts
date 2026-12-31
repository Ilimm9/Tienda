import '@angular/common/locales/global/es-MX';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { Select } from 'primeng/select';
import { of, Subject, throwError } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { REGLA_INICIAL } from '../precios/precio-sugerido';
import { ComprasComponent } from './compras.component';
import { ComprasService } from './compras.service';
import { ArchivosService } from '../../shared/archivos/archivos.service';

const archivosStub = { disponibles: () => of({ comprobantes: false, imagenes: false }) };

// jsdom no implementa la ventana modal nativa.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute('open', '');
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute('open');
  this.dispatchEvent(new Event('close'));
};

describe('ComprasComponent', () => {
  const service = {
    regla: vi.fn(() => of(REGLA_INICIAL)),
    providers: vi.fn(() => of([])),
    branches: vi.fn(() => of([{ id: 'sucursal-1', nombre: 'Matriz' }])),
    units: vi.fn(() => of([{ id: 'caja-1', nombre: 'Caja', tipo: 'EMPAQUE', factor_a_base: 12 }])),
    list: vi.fn(() => of({ items: [], total: 0 })),
    codigoOcupado: vi.fn(() => of({ ocupado: true })),
    variantes: vi.fn(() =>
      of({
        familia: { id: 'fam', nombre: 'Paleta mini' },
        atributos: ['Sabor'],
        precio_referencia: 15,
        variantes: ['Coco', 'Chamoy'].map((nombre) => ({
          nombre,
          producto_negocio_id: nombre,
          costo_vigente: 9.5,
          precio_venta: 15,
          atributos: [{ nombre: 'Sabor', valor: nombre }],
        })),
      }),
    ),
    products: vi.fn(() => of([])),
    create: vi.fn(),
    createUnit: vi.fn(),
    createProvider: vi.fn(() => of(undefined)),
  };

  async function createFixture(): Promise<ComponentFixture<ComprasComponent>> {
    await TestBed.configureTestingModule({
      imports: [ComprasComponent],
      providers: [
        { provide: ArchivosService, useValue: archivosStub },
        { provide: ComprasService, useValue: service },
        {
          provide: ContextoService,
          useValue: { puede: () => true, negocio: signal({ id: 'negocio-1' }), sucursal: signal({ id: 'sucursal-1' }) },
        },
        { provide: ActivatedRoute, useValue: { snapshot: { data: { mode: 'create' } } } },
        { provide: Router, useValue: { navigate: vi.fn(), currentNavigation: () => null } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ComprasComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('muestra la fecha de recepción como fecha civil en la tabla', async () => {
    service.list.mockReturnValueOnce(
      of({
        items: [
          {
            id: 'compra-1',
            fecha_recepcion: '2026-10-21T00:00:00Z',
            tipo_documento: 'TICKET',
            folio_documento: 'A1',
            forma_pago: 'EFECTIVO',
            total: 100,
            importe_pagado: 100,
          },
        ],
        total: 1,
      }) as never,
    );
    await TestBed.configureTestingModule({
      imports: [ComprasComponent],
      providers: [
        { provide: ArchivosService, useValue: archivosStub },
        { provide: ComprasService, useValue: service },
        {
          provide: ContextoService,
          useValue: { puede: () => true, negocio: signal({ id: 'negocio-1' }), sucursal: signal({ id: 'sucursal-1' }) },
        },
        { provide: ActivatedRoute, useValue: { snapshot: { data: {} } } },
        { provide: Router, useValue: { navigate: vi.fn(), currentNavigation: () => null } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ComprasComponent);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('h1')).toHaveLength(1);
    expect(el.querySelector('h1')?.textContent).toBe('Compras');
    expect(el.querySelector('.st-encabezado__acciones input[type=search]')).toBeTruthy();
    expect(el.querySelector('.st-encabezado__acciones')?.textContent).toContain('Descargar Excel');

    const celda = fixture.nativeElement.querySelector('.compras-tabla td.compras-num') as HTMLElement;
    expect(celda.textContent?.trim()).toBe('21 oct 2026');
  });

  it('abre el detalle de la compra que llega en ?compra=', async () => {
    service.list.mockReturnValueOnce(
      of({
        items: [
          {
            id: 'compra-9',
            fecha_recepcion: '2026-10-21T00:00:00Z',
            tipo_documento: 'TICKET',
            folio_documento: 'A9',
            forma_pago: 'EFECTIVO',
            total: 100,
            importe_pagado: 100,
          },
        ],
        total: 1,
      }) as never,
    );
    await TestBed.configureTestingModule({
      imports: [ComprasComponent],
      providers: [
        { provide: ArchivosService, useValue: archivosStub },
        { provide: ComprasService, useValue: { ...service, view: vi.fn(() => new Subject()) } },
        {
          provide: ContextoService,
          useValue: { puede: () => true, negocio: signal({ id: 'negocio-1' }), sucursal: signal({ id: 'sucursal-1' }) },
        },
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { data: {}, queryParamMap: convertToParamMap({ compra: 'compra-9' }) } },
        },
        { provide: Router, useValue: { navigate: vi.fn(), currentNavigation: () => null } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ComprasComponent);
    fixture.detectChanges();
    expect(fixture.componentInstance.accion()).toMatchObject({ tipo: 'ver', compra: { id: 'compra-9' } });
  });

  it.each([
    ['America/Mexico_City', '2026-12-30T01:00:00Z'],
    ['America/Tijuana', '2026-12-30T03:00:00Z'],
    ['America/Cancun', '2026-12-30T00:00:00Z'],
  ])('a las 19:00 de %s propone hoy en documento y recepción', async (zona_horaria, instante) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(instante) });
    try {
      await TestBed.configureTestingModule({
        imports: [ComprasComponent],
        providers: [
        { provide: ArchivosService, useValue: archivosStub },
          { provide: ComprasService, useValue: service },
          {
            provide: ContextoService,
            useValue: { puede: () => true, negocio: signal({ id: 'negocio-1', zona_horaria }), sucursal: signal({ id: 'sucursal-1' }) },
          },
          { provide: ActivatedRoute, useValue: { snapshot: { data: { modo: 'crear' } } } },
          { provide: Router, useValue: { navigate: vi.fn(), currentNavigation: () => null } },
        ],
      }).compileComponents();
      const { fecha_documento, fecha_recepcion } = TestBed.createComponent(ComprasComponent).componentInstance.form.getRawValue();
      expect([fecha_documento, fecha_recepcion]).toEqual(['2026-12-29', '2026-12-29']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('lista las compras de la sucursal activa y recarga al cambiarla', async () => {
    const sucursal = signal({ id: 'sucursal-1' });
    await TestBed.configureTestingModule({
      imports: [ComprasComponent],
      providers: [
        { provide: ArchivosService, useValue: archivosStub },
        { provide: ComprasService, useValue: service },
        { provide: ContextoService, useValue: { puede: () => true, negocio: signal({ id: 'negocio-1' }), sucursal } },
        { provide: ActivatedRoute, useValue: { snapshot: { data: {} } } },
        { provide: Router, useValue: { navigate: vi.fn(), currentNavigation: () => null } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ComprasComponent);
    fixture.detectChanges();
    expect(service.list).toHaveBeenLastCalledWith('negocio-1', 'sucursal-1');
    const llamadas = service.list.mock.calls.length;

    sucursal.set({ id: 'sucursal-2' });
    fixture.detectChanges();
    expect(service.list).toHaveBeenLastCalledWith('negocio-1', 'sucursal-2');
    expect(service.list).toHaveBeenCalledTimes(llamadas + 1);
  });

  // Sin esto el almacenamiento simulado se queda para las pruebas de otros archivos.
  afterEach(() => vi.unstubAllGlobals());
  beforeEach(() => {
    let modo = '';
    vi.stubGlobal('localStorage', { getItem: () => modo, setItem: (_: string, v: string) => (modo = v) });
    service.create.mockClear();
  });
  /** Ambos impuestos se suman al final. */
  const aparte = (c: ComprasComponent) => c.form.patchValue({ iva_incluido: false, ieps_incluido: false });
  function agregar(c: ComprasComponent, importe: number, ieps = false, iva = 0, otro = false) {
    c.abrirProducto();
    c.borrador.patchValue({
      producto_negocio_id: 'p',
      unidad_medida_id: 'caja-1',
      importe_renglon: importe,
      aplica_ieps: ieps,
      tasa_iva: iva,
    });
    c.aceptarProducto(otro);
  }
  it('agrega, sigue capturando y edita sin mutar al cancelar', async () => {
    const f = await createFixture(),
      c = f.componentInstance;
    aparte(c);
    expect(f.nativeElement.textContent).toContain('Sin productos');
    c.abrirProducto();
    f.detectChanges();
    expect(f.nativeElement.querySelector('dialog[open]').textContent).toContain('Elige o crea el producto.');
    agregar(c, 240, true, 16, true);
    f.detectChanges();
    expect(c.ventana()).toBe('producto');
    expect(c.borrador.value.importe_renglon).toBeNull();
    agregar(c, 264);
    f.detectChanges();
    expect(f.nativeElement.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(c.ieps()).toBe(19.2);
    expect(c.iva()).toBe(41.47);
    expect(c.total()).toBe(564.67);
    expect(c.costoPieza(0)).toBe(25.0558);
    expect(c.desgloseIva().map((t) => t.tasa)).toEqual([16, 0]);
    c.abrirProducto(0);
    c.borrador.patchValue({ importe_renglon: 100 });
    c.cerrarVentana();
    expect(c.total()).toBe(564.67);
    c.abrirProducto(0);
    c.borrador.patchValue({ importe_renglon: 120 });
    c.aceptarProducto();
    expect(c.subtotal()).toBe(384);
    c.removeDetail(0);
    c.removeDetail(0);
    expect(c.total()).toBe(0);
  });
  it('bloquea una diferencia de un centavo y permite ajustar el IEPS', async () => {
    const f = await createFixture(),
      c = f.componentInstance;
    c.form.patchValue({ proveedor_id: 'prov', folio_documento: 'A1', total_documento: 259.21 });
    agregar(c, 240, true);
    f.detectChanges();
    const guardar = f.nativeElement.querySelector('aside button[type=submit]');
    expect(guardar.disabled).toBe(true);
    expect(c.diferencia()).toBe(-0.01);
    c.submit();
    expect(service.create).not.toHaveBeenCalled();
    c.form.controls.total_documento.setValue(259.19);
    expect(c.diferencia()).toBe(0.01);
    c.aplicarSugerencia();
    f.detectChanges();
    expect(guardar.disabled).toBe(false);
    service.create.mockReturnValueOnce(of({}));
    c.submit();
    expect(service.create.mock.calls[0][1]).toMatchObject({
      total_documento: 259.19,
      ieps_ajustado: 19.19,
      detalles: [{ importe_renglon: 240, tasa_ieps: 0.08, tasa_iva: 0 }],
    });
  });
  it('sin comprobante no pide folio ni impuestos y los recupera al volver a ticket', async () => {
    const f = await createFixture(),
      c = f.componentInstance;
    aparte(c);
    c.form.patchValue({ proveedor_id: 'prov', folio_documento: 'A1', total_documento: 900 });
    agregar(c, 900, true, 16);
    expect(c.cuadra()).toBe(false);
    c.form.controls.tipo_documento.setValue('SIN_COMPROBANTE');
    c.abrirProducto(0);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    expect(el.querySelector('[formcontrolname="folio_documento"]')).toBeNull();
    expect(el.querySelector('[formcontrolname="tasa_iva"]')).toBeNull();
    expect(el.textContent).toContain('El sistema asigna el folio al guardar.');
    expect(el.textContent).toContain('Total pagado');
    expect(el.textContent).toContain('Fecha de compra');
    c.cerrarVentana();
    expect(c.total()).toBe(900);
    expect(c.costoPieza(0)).toBe(75);
    f.detectChanges();
    expect((el.querySelector('aside button[type=submit]') as HTMLButtonElement).disabled).toBe(false);

    c.form.controls.tipo_documento.setValue('TICKET');
    expect(c.form.controls.folio_documento.value).toBe('A1');
    expect([c.ieps(), c.iva()]).toEqual([72, 155.52]);
    c.form.controls.folio_documento.setValue('');
    expect(c.form.invalid).toBe(true);

    c.form.controls.tipo_documento.setValue('SIN_COMPROBANTE');
    expect(c.form.valid).toBe(true);
    service.create.mockReturnValueOnce(of({}));
    c.submit();
    expect(service.create.mock.calls[0][1]).toMatchObject({
      tipo_documento: 'SIN_COMPROBANTE',
      folio_documento: '',
      total_documento: 900,
      ieps_ajustado: null,
      detalles: [{ importe_renglon: 900, tasa_ieps: 0, tasa_iva: 0 }],
    });
  });
  it('crea un producto en línea y recuerda el precio por empaque', async () => {
    const f = await createFixture(),
      c = f.componentInstance;
    c.abrirProducto();
    c.selectProduct('', true);
    c.borrador.patchValue({ cantidad_empaques: 42, importe_renglon: 1220, unidad_medida_id: 'caja-1' });
    expect(c.motivoBloqueo()).toContain('Elige');
    c.borrador.patchValue({ nombre_producto_nuevo: 'Pan Tostado' });
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('29.0476');
    c.aceptarProducto();
    expect(c.subtotal()).toBe(1220);
    c.abrirProducto(0);
    c.cambiarModo();
    expect(c.borrador.value.costo_empaque).toBe(29.05);
    c.abrirProducto();
    expect(c.borrador.value.por_precio).toBe(true);
    c.cambiarModo();
    expect(c.borrador.value.por_precio).toBe(false);
  });
  it('cierra la ventana con Esc o clic en el fondo', async () => {
    const fixture = await createFixture();
    const component = fixture.componentInstance;
    component.abrirProveedor();
    fixture.detectChanges();
    const ventana: HTMLDialogElement = fixture.nativeElement.querySelector('dialog');
    expect(ventana.open).toBe(true);

    ventana.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    fixture.detectChanges();

    expect(ventana.open).toBe(false);
    expect(component.ventana()).toBeNull();
  });

  it('preselecciona Pieza y muestra las piezas que entran', async () => {
    service.units.mockReturnValueOnce(
      of([
        { id: 'caja-1', nombre: 'Caja 12', tipo: 'EMPAQUE', factor_a_base: 12 },
        { id: 'pieza-1', nombre: 'Pieza', tipo: 'EMPAQUE', factor_a_base: 1 },
        { id: 'kilo-1', nombre: 'Kilo', tipo: 'CANTIDAD', factor_a_base: 1 },
      ]) as never,
    );
    const fixture = await createFixture();
    const component = fixture.componentInstance;

    component.abrirProducto();
    fixture.detectChanges();
    expect(component.borrador.get('unidad_medida_id')?.value).toBe('pieza-1');
    expect(component.unitOptions().map((unit) => unit.etiqueta)).toEqual(['Caja 12 (12 piezas)', 'Pieza (1 pieza)']);
    const empaques: HTMLInputElement = fixture.nativeElement.querySelector('[formcontrolname="cantidad_empaques"]');
    empaques.value = '8';
    empaques.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.ticket-entrada')?.textContent).toContain('8 piezas');

    component.abrirProducto();
    expect(component.borrador.get('unidad_medida_id')?.value).toBe('pieza-1');
    component.borrador.patchValue({ unidad_medida_id: 'caja-1', cantidad_empaques: 2 });
    expect(component.pieces(component.borrador)).toBe(24);
  });

  it('pide número de cuenta solo para transferencia o tarjeta y lo limpia al cambiar', async () => {
    const fixture = await createFixture();
    const component = fixture.componentInstance;
    const cuenta = () => fixture.nativeElement.querySelector('[formcontrolname="numero_cuenta"]');

    expect(cuenta()).toBeNull();
    component.form.controls.forma_pago.setValue('TRANSFERENCIA');
    fixture.detectChanges();
    expect(cuenta()).not.toBeNull();

    component.form.controls.numero_cuenta.setValue('012345678901234567');
    component.form.controls.forma_pago.setValue('EFECTIVO');
    fixture.detectChanges();
    expect(cuenta()).toBeNull();
    expect(component.form.controls.numero_cuenta.value).toBe('');
  });

  it('solo habilita el alta rápida de proveedor después de escribir su nombre', async () => {
    const component = (await createFixture()).componentInstance;

    component.abrirProveedor();
    expect(component.ventana()).toBe('proveedor');
    expect(component.providerForm.invalid).toBe(true);

    component.providerForm.controls.nombre.setValue('Distribuidora Norte');
    expect(component.providerForm.valid).toBe(true);
  });

  it('crea una unidad de empaque sin código y la selecciona en el detalle', async () => {
    const component = (await createFixture()).componentInstance;
    service.createUnit.mockReturnValue(of(undefined));
    service.units.mockReturnValue(
      of([
        { id: 'caja-1', nombre: 'Caja', tipo: 'EMPAQUE', factor_a_base: 12 },
        { id: 'paquete-24', nombre: 'Paquete', tipo: 'EMPAQUE', factor_a_base: 24 },
      ]),
    );

    component.abrirProducto();
    component.startUnit();
    component.unitForm.patchValue({ nombre: 'Paquete', simbolo: 'paq', factor_a_base: 24 });
    component.createUnit();

    expect(service.createUnit).toHaveBeenCalledWith('negocio-1', {
      nombre: 'Paquete',
      simbolo: 'paq',
      tipo: 'EMPAQUE',
      factor_a_base: 24,
      decimales: 0,
    });
    expect(component.borrador.get('unidad_medida_id')?.value).toBe('paquete-24');
    expect(component.unidadAbierta()).toBe(false);
  });
  it('agrupa todos los productos con los del proveedor primero y avisa si se ligará al guardar', async () => {
    service.products.mockReturnValueOnce(
      of([
        { id: 'pn-1', nombre: 'Arroz', sku: null, codigo_barras: null, del_proveedor: true },
        { id: 'pn-2', nombre: 'Zanahoria', sku: 'Z1', codigo_barras: '750', del_proveedor: false },
      ]) as never,
    );
    const fixture = await createFixture();
    const component = fixture.componentInstance;
    component.form.controls.proveedor_id.setValue('proveedor-1');
    component.loadProducts();

    const groups = component.productOptions();
    expect(groups.map((group) => group.label)).toEqual(['De este proveedor', 'Otros productos']);
    expect(groups[0].items.map((item) => item.id)).toEqual(['pn-1']);
    expect(groups[1].items.map((item) => item.id)).toEqual(['pn-2']);

    component.abrirProducto();
    component.selectProduct('pn-1');
    expect(!component.productoElegido?.del_proveedor).toBe(false);
    component.borrador.patchValue({ producto_negocio_id: 'pn-2' });
    expect(!component.productoElegido?.del_proveedor).toBe(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Se ligará a este proveedor al guardar.');
  });

  it('omite los grupos vacíos', async () => {
    const component = (await createFixture()).componentInstance;
    expect(component.productOptions()).toEqual([]);
  });
  it('usa scroll virtual en el selector de productos para catálogos grandes', async () => {
    const fixture = await createFixture();
    fixture.componentInstance.abrirProducto();
    fixture.detectChanges();
    const select = fixture.debugElement
      .queryAll(By.directive(Select))
      .find((item) => item.attributes['formControlName'] === 'producto_negocio_id')?.componentInstance as Select;
    expect(select.virtualScroll()).toBe(true);
    expect(select.virtualScrollItemSize()).toBe(38);
  });

  it('reparte una caja, valida sabores, conserva la copia y manda un solo renglón', async () => {
    const f = await createFixture(),
      c = f.componentInstance;
    c.products.set([
      {
        id: 'Coco',
        nombre: 'Paleta mini',
        familia_producto_id: 'fam',
        familia_nombre: 'Paleta mini',
        codigo_barras: null,
        del_proveedor: true,
        sku: null,
      },
    ]);
    c.form.patchValue({ proveedor_id: 'p', folio_documento: 'F', total_documento: 240 });
    c.abrirProducto();
    c.selectProduct('Coco');
    c.borrador.patchValue({
      unidad_medida_id: 'caja-1',
      cantidad_empaques: 2,
      importe_renglon: 240,
      tasa_iva: 0,
      surtida: true,
    });
    c.activarCaja();
    const sabores = c.borrador.controls.sabores;
    sabores.value[0].piezas = 10;
    sabores.value[1].piezas = 8;
    expect(c.motivoBloqueo()).toBe('Faltan 6 piezas por repartir.');
    c.agregarSabor();
    const nuevo = sabores.value[2];
    nuevo.piezas = 7;
    expect(nuevo.variante_nueva?.precio_venta).toBe(15);
    const attr = nuevo.variante_nueva!.atributos[0];
    attr.valor = ' coco ';
    expect(c.motivoBloqueo()).toContain('combinación');
    attr.valor = 'Mango';
    expect(c.motivoBloqueo()).toContain('Sobran 1');
    nuevo.piezas = 6;
    c.verificarCodigo(nuevo, '12345678');
    expect(c.motivoBloqueo()).toContain('ya existe');
    c.verificarCodigo(nuevo, '');
    c.agregarSabor();
    sabores.value[3].variante_nueva!.atributos[0].valor = 'MANGO';
    expect(c.motivoBloqueo()).toContain('combinación');
    c.quitarSabor(sabores.value[3]);
    expect(c.reparto(c.borrador, 10).filas.map((f) => f.importe)).toEqual([100, 80, 60]);
    c.aceptarProducto();
    f.detectChanges();
    expect(f.nativeElement.textContent).toContain('3 sabores, 1 nuevo');
    c.abrirProducto(0);
    c.borrador.controls.sabores.value[0].piezas = 0;
    c.cerrarVentana();
    expect(c.details.at(0).controls.sabores.value[0].piezas).toBe(10);
    service.create.mockReturnValueOnce(of({}));
    c.submit();
    const filas = service.create.mock.calls[0][1].detalles;
    expect(filas).toHaveLength(1);
    expect(filas[0].reparto).toHaveLength(3);
    expect(filas[0].reparto[2]).toMatchObject({
      piezas: 6,
      variante_nueva: { precio_venta: 15, atributos: [{ nombre: 'Sabor', valor: 'Mango' }] },
    });
  });

  it('a granel pide los kilos recibidos y calcula el costo por kg', async () => {
    service.products.mockReturnValueOnce(
      of([{ id: 'jitomate', nombre: 'Jitomate', venta_por: 'KILO', del_proveedor: true, tasa_iva: 0 }]) as never,
    );
    service.create.mockReturnValueOnce(of({}));
    const fixture = await createFixture();
    const c = fixture.componentInstance;
    c.form.patchValue({ proveedor_id: 'prov', folio_documento: 'A1', total_documento: 900 });
    c.loadProducts();
    c.abrirProducto();
    c.selectProduct('jitomate');
    c.borrador.patchValue({ por_precio: false, importe_renglon: 900 });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[formcontrolname="unidad_medida_id"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[formcontrolname="cantidad_empaques"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[formcontrolname="piezas_danadas"]')).toBeNull();
    expect(c.motivoBloqueo()).toBe('Captura los kilos recibidos.');
    const recibida: HTMLInputElement = fixture.nativeElement.querySelector('[formcontrolname="cantidad_recibida"]');
    recibida.value = '48.5';
    recibida.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(c.motivoBloqueo()).toBe('');
    expect(c.calculoBorrador().costoPieza).toBe(18.5567);
    expect(fixture.nativeElement.querySelector('.ticket-entrada')?.textContent).toContain('48.500 kg');
    // Precio por kilo: conserva el importe al ir y volver, y al guardar se manda el importe.
    fixture.nativeElement.querySelector('.compra-modo button').click();
    expect(c.borrador.value.costo_empaque).toBe(18.5567);
    expect(c.bruto(c.borrador)).toBe(900);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Precio por kilo');
    c.aceptarProducto();
    expect(c.totalRecibido()).toBe('48.500 kg');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-titulo="Cantidad"]')?.textContent).toContain('A granel');
    c.submit();
    const [, compra] = service.create.mock.lastCall as [string, { detalles: Record<string, unknown>[] }];
    expect(compra.detalles[0]).toMatchObject({
      unidad_medida_id: 'caja-1',
      cantidad_empaques: 1,
      cantidad_recibida: 48.5,
      importe_renglon: 900,
      costo_empaque: 900,
    });
    expect(compra.detalles[0]['venta_por']).toBeUndefined();
  });

  it('recuerda el tipo de documento de la última compra al proveedor y respeta el elegido a mano', async () => {
    service.list.mockReturnValueOnce(
      of({
        items: [
          { proveedor_id: 'parakilos', tipo_documento: 'TICKET', estado: 'SUSPENDIDA' },
          { proveedor_id: 'parakilos', tipo_documento: 'SIN_COMPROBANTE', estado: 'ACTIVA' },
          { proveedor_id: 'parakilos', tipo_documento: 'FACTURA', estado: 'ACTIVA' },
        ],
        total: 3,
      }) as never,
    );
    const f = await createFixture(),
      c = f.componentInstance,
      tipo = c.form.controls.tipo_documento;
    const elegir = (id: string) => {
      c.form.controls.proveedor_id.setValue(id);
      c.loadProducts();
      f.detectChanges();
    };
    elegir('parakilos');
    expect(tipo.value).toBe('SIN_COMPROBANTE');
    expect(f.nativeElement.textContent).toContain('Como en su última compra');
    elegir('nuevo');
    expect(tipo.value).toBe('TICKET');
    const select: HTMLSelectElement = f.nativeElement.querySelector('[formcontrolname="tipo_documento"]');
    select.value = 'FACTURA';
    select.dispatchEvent(new Event('change'));
    elegir('parakilos');
    expect(tipo.value).toBe('FACTURA');
    expect(f.nativeElement.textContent).not.toContain('Como en su última compra');
  });

  it('aplica el tipo recordado aunque la lista llegue después, y sin lista sigue en ticket', async () => {
    const lista = new Subject<never>();
    service.list.mockReturnValueOnce(lista as never);
    const c = (await createFixture()).componentInstance;
    c.form.controls.proveedor_id.setValue('parakilos');
    c.loadProducts();
    expect(c.form.controls.tipo_documento.value).toBe('TICKET');
    lista.next({ items: [{ proveedor_id: 'parakilos', tipo_documento: 'SIN_COMPROBANTE' }], total: 1 } as never);
    expect(c.form.controls.tipo_documento.value).toBe('SIN_COMPROBANTE');

    TestBed.resetTestingModule();
    service.list.mockReturnValueOnce(throwError(() => new Error('sin red')) as never);
    const otra = (await createFixture()).componentInstance;
    expect(otra.error()).toBeNull();
    expect(otra.loading()).toBe(false);
    expect(otra.form.controls.tipo_documento.value).toBe('TICKET');
  });

  it('el alta de proveedor está junto al campo', async () => {
    const f = await createFixture();
    const boton: HTMLButtonElement = f.nativeElement.querySelector('.ticket-proveedor button');
    expect(boton.textContent?.trim()).toBe('Nuevo proveedor');
  });

  it('abre la compra preparada en el inicio con cantidades y sin importe, y no guarda sin él', async () => {
    service.providers.mockReturnValueOnce(of([{ id: 'prov', nombre: 'Lala' }]) as never);
    service.products.mockReturnValueOnce(
      of([
        { id: 'leche', nombre: 'Leche', venta_por: 'PIEZA', del_proveedor: true, tasa_iva: 0 },
        { id: 'jamon', nombre: 'Jamón', venta_por: 'KILO', del_proveedor: true, tasa_iva: 0 },
      ]) as never,
    );
    const preparada = {
      proveedor_id: 'prov',
      renglones: [
        { producto_negocio_id: 'leche', nombre: 'Leche', venta_por: 'PIEZA', cantidad: 70 },
        { producto_negocio_id: 'jamon', nombre: 'Jamón', venta_por: 'KILO', cantidad: 6.75 },
        { producto_negocio_id: 'otro', nombre: 'Café', venta_por: 'PIEZA', cantidad: 3 },
      ],
    };
    await TestBed.configureTestingModule({
      imports: [ComprasComponent],
      providers: [
        { provide: ArchivosService, useValue: archivosStub },
        { provide: ComprasService, useValue: service },
        {
          provide: ContextoService,
          useValue: { puede: () => true, negocio: signal({ id: 'negocio-1' }), sucursal: signal({ id: 'sucursal-1' }) },
        },
        { provide: ActivatedRoute, useValue: { snapshot: { data: { mode: 'create' } } } },
        {
          provide: Router,
          useValue: { navigate: vi.fn(), currentNavigation: () => ({ extras: { state: { compraPreparada: preparada } } }) },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ComprasComponent);
    fixture.detectChanges();
    const c = fixture.componentInstance;
    expect(c.form.controls.proveedor_id.value).toBe('prov');
    expect(c.details.length).toBe(2);
    expect(c.details.at(0).getRawValue()).toMatchObject({ producto_negocio_id: 'leche', cantidad_empaques: 70, importe_renglon: null });
    expect(c.details.at(1).getRawValue()).toMatchObject({ producto_negocio_id: 'jamon', cantidad_empaques: 1, cantidad_recibida: 6.75 });
    expect(c.preparadosFaltantes()).toEqual(['Café']);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Falta el importe');
    expect(fixture.nativeElement.textContent).toContain('No están en el catálogo de este proveedor');
    c.submit();
    expect(service.create).not.toHaveBeenCalled();
    expect(c.error()).toBe('Captura el importe de cada producto antes de guardar.');
  });

  describe('impuestos del ticket, costo y precio', () => {
    const takis = { id: 'tak', nombre: 'Takis Fuego 62 g', sku: 'TK', codigo_barras: '7501030459941', del_proveedor: true, tasa_ieps: 0.08, tasa_iva: 0, costo_vigente: 14.55, precio_venta: 18 };
    const corona = { id: 'cor', nombre: 'Corona Mega', sku: null, codigo_barras: '7501064191435', del_proveedor: false, tasa_ieps: 0, tasa_iva: 0, costo_vigente: 41.33, precio_venta: 50 };
    const trident = { id: 'tri', nombre: 'Tridént Menta', sku: null, codigo_barras: '7622210254849', del_proveedor: true, tasa_iva: 0.16, costo_vigente: 7.25, precio_venta: 10 };

    async function capturar(proveedor: Record<string, unknown> = {}) {
      service.units.mockReturnValueOnce(
        of([
          { id: 'pieza-1', nombre: 'Pieza', tipo: 'EMPAQUE', factor_a_base: 1 },
          { id: 'caja-10', nombre: 'Caja 10', tipo: 'EMPAQUE', factor_a_base: 10 },
          { id: 'caja-12', nombre: 'Caja 12', tipo: 'EMPAQUE', factor_a_base: 12 },
        ]) as never,
      );
      service.providers.mockReturnValueOnce(of([{ id: 'barcel', nombre: 'Barcel', ...proveedor }]) as never);
      service.products.mockReturnValueOnce(of([takis, trident, corona]) as never);
      const f = await createFixture();
      const c = f.componentInstance;
      c.form.patchValue({ proveedor_id: 'barcel', folio_documento: 'B-1' });
      c.loadProducts();
      f.detectChanges();
      return { f, c, el: f.nativeElement as HTMLElement };
    }
    const buscar = (f: ComponentFixture<ComprasComponent>, texto: string, enter = true) => {
      const campo: HTMLInputElement = f.nativeElement.querySelector('.compra-buscar input');
      campo.value = texto;
      campo.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
      campo.dispatchEvent(new Event('input'));
      if (enter) campo.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      f.detectChanges();
    };

    it('empieza con IVA incluido e IEPS aparte y recuerda lo del proveedor', async () => {
      const { c } = await capturar();
      expect(c.ticket()).toEqual({ ivaIncluido: true, iepsIncluido: false });
      TestBed.resetTestingModule();
      const otro = await capturar({ iva_incluido: false, ieps_incluido: true });
      expect(otro.c.ticket()).toEqual({ ivaIncluido: false, iepsIncluido: true });
    });

    it('Barcel: IEPS 11.42 aparte, costo 15.41, sugiere 19 y el vigente sigue en 18', async () => {
      const { f, c, el } = await capturar();
      buscar(f, '7501030459941');
      expect(c.borrador.value.producto_negocio_id).toBe('tak');
      const panel = () => el.querySelector('.compra-pieza')!.textContent!;
      expect(panel()).toContain('$14.55');
      expect(panel()).toContain('$18.00');
      c.borrador.patchValue({ unidad_medida_id: 'caja-10', importe_renglon: 142.69 });
      f.detectChanges();
      expect(panel()).toContain('$15.41');
      expect(panel()).toContain('$19.00');
      expect(panel()).toContain('El costo subió $0.86 (5.9 %)');
      expect(el.querySelector('dialog[open]')!.textContent).toContain('Se suma: $11.42');
      c.aceptarProducto();
      f.detectChanges();
      const renglon = el.querySelector('.compra-renglon')!.textContent!;
      expect(renglon).toContain('+ IEPS $11.42');
      expect(renglon).toContain('$18.00');
      expect(renglon).toContain('Sugerido $19.00');
      expect([c.ieps(), c.total()]).toEqual([11.42, 154.11]);
      c.regla.set({ ...REGLA_INICIAL, conservar: 'PORCENTAJE' });
      expect(c.comparacionRenglon(0).sugerido).toBe(20);
    });

    it('Mondelez: el IVA incluido no se suma al total ni al costo, y así se envía', async () => {
      const { f, c, el } = await capturar();
      c.form.controls.total_documento.setValue(87);
      buscar(f, 'trident');
      c.borrador.patchValue({ unidad_medida_id: 'caja-12', importe_renglon: 87 });
      f.detectChanges();
      expect(el.querySelector('dialog[open]')!.textContent).toContain('Ya incluido: $12.00');
      c.aceptarProducto();
      f.detectChanges();
      expect([c.iva(), c.total(), c.costoPieza(0)]).toEqual([12, 87, 7.25]);
      expect(el.querySelector('aside')!.textContent).toContain('Ya incluido, no se suma');
      expect(el.querySelector('.compra-renglon')!.textContent).toContain('Se mantuvo');
      service.create.mockReturnValueOnce(of({}));
      c.submit();
      expect(service.create.mock.calls[0][1]).toMatchObject({ iva_incluido: true, ieps_incluido: false, detalles: [{ tasa_iva: 0.16, tasa_ieps: 0, ieps_cuota: false }] });
    });

    it('Corona Mega sin cambio de costo se queda en 50', async () => {
      const { f, c, el } = await capturar();
      buscar(f, 'corona');
      c.borrador.patchValue({ importe_renglon: 41.33 });
      c.aceptarProducto();
      f.detectChanges();
      expect(el.querySelector('.compra-renglon')!.textContent).toContain('Sin cambio');
      expect(c.comparacionRenglon(0)).toMatchObject({ precio: 50, sugerido: 50 });
    });

    it('si el costo llega al aviso no deja agregar sin confirmar, y cambiar un dato vuelve a pedirlo', async () => {
      const { f, c, el } = await capturar();
      buscar(f, 'takis');
      const boton = () => [...el.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find((b) => b.textContent?.trim() === 'Agregar producto')!;
      const casilla = () => el.querySelector<HTMLInputElement>('.compra-alerta input')!;
      c.borrador.patchValue({ unidad_medida_id: 'caja-10', importe_renglon: 200 });
      f.detectChanges();
      expect(el.textContent).toContain('Cambió 15 % o más');
      expect(boton().disabled).toBe(true);
      casilla().click();
      f.detectChanges();
      expect(boton().disabled).toBe(false);
      const importe: HTMLInputElement = el.querySelector('[formcontrolname=importe_renglon]')!;
      importe.value = '210';
      importe.dispatchEvent(new Event('input'));
      f.detectChanges();
      expect(casilla().checked).toBe(false);
      expect(boton().disabled).toBe(true);
      c.aceptarProducto();
      expect(c.details.length).toBe(0);
      c.confirmarCosto(true);
      c.aceptarProducto();
      expect(c.details.length).toBe(1);
      c.abrirProducto(0);
      expect(c.costoConfirmado()).toBe(true);
      c.borrador.patchValue({ importe_renglon: 100 });
      expect(c.motivoBloqueo()).toBe('Confirma que el costo es correcto.');
    });

    it('refresco: el IEPS por litro ya va en el importe, sin tasa', async () => {
      const { f, c, el } = await capturar();
      buscar(f, 'trident');
      c.elegirIeps('cuota');
      c.borrador.patchValue({ unidad_medida_id: 'caja-12', importe_renglon: 87 });
      f.detectChanges();
      expect(el.querySelector('dialog[open]')!.textContent).toContain('Ya va en el importe');
      expect(c.calculoBorrador()).toMatchObject({ ieps: 0, costoPieza: 7.25 });
      c.elegirIeps(8);
      expect(c.borrador.getRawValue()).toMatchObject({ ieps_cuota: false, aplica_ieps: true, tasa_ieps: 8 });
    });

    it('busca sin acentos, muestra costo y venta, y ofrece crear', async () => {
      const { f, c, el } = await capturar();
      buscar(f, 'TRIDENT', false);
      const hallados = () => [...el.querySelectorAll('.compra-hallados button')].map((b) => b.textContent!.replace(/\s+/g, ' ').trim());
      expect(hallados()).toEqual(['Tridént MentaCosto $7.25 · Venta $10.00', 'Crear «TRIDENT»']);
      buscar(f, 'Galleta nueva');
      expect(c.borrador.value).toMatchObject({ producto_nuevo: true, nombre_producto_nuevo: 'Galleta nueva' });
      c.cerrarVentana();
      f.detectChanges();
      // Un código escaneado que no existe no abre otro parecido.
      buscar(f, '75010304');
      expect(c.borrador.value).toMatchObject({ producto_nuevo: true, codigo_barras_nuevo: '75010304', nombre_producto_nuevo: '' });
    });

    it('sin almacén configurado no se ofrece la carga y se puede guardar', async () => {
      const { el } = await capturar();
      expect(el.querySelector('.compra-foto')).toBeNull();
      expect(el.querySelector('input[type=file]')).toBeNull();
    });
  });
});
