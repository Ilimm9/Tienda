import '@angular/common/locales/global/es-MX';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, convertToParamMap, Router } from '@angular/router';
import { Select } from 'primeng/select';
import { of, Subject, throwError } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { ComprasComponent } from './compras.component';
import { ComprasService } from './compras.service';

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

  it('lista las compras de la sucursal activa y recarga al cambiarla', async () => {
    const sucursal = signal({ id: 'sucursal-1' });
    await TestBed.configureTestingModule({
      imports: [ComprasComponent],
      providers: [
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
    fixture.nativeElement.querySelector('.st-compras-ticket-precio button').click();
    expect(c.borrador.value.costo_empaque).toBe(18.5567);
    expect(c.bruto(c.borrador)).toBe(900);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Precio por kilo');
    c.aceptarProducto();
    expect(c.totalRecibido()).toBe('48.500 kg');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-titulo="Empaque"]')?.textContent).toContain('A granel');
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

  it('el botón de proveedor solo muestra el icono', async () => {
    const f = await createFixture();
    const boton: HTMLButtonElement = f.nativeElement.querySelector('.ticket-proveedor button');
    expect(boton.textContent?.trim()).toBe('');
    expect(boton.getAttribute('aria-label')).toBe('Nuevo proveedor');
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
});
