import '@angular/common/locales/global/es-MX';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { CompraVentanasComponent } from './compra-ventanas.component';
import { PurchaseRow, PurchaseView, PurchaseViewRow } from './compras.models';
import { ComprasService } from './compras.service';
import { ArchivosService } from '../../shared/archivos/archivos.service';

const archivosStub = { disponibles: () => of({ comprobantes: false, imagenes: false }) };

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute('open', '');
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute('open');
};

const fila = (id: string, cambios: Partial<PurchaseViewRow> = {}): PurchaseViewRow => ({
  id,
  producto_negocio_id: `p-${id}`,
  unidad_medida_id: 'u-1',
  producto: `Producto ${id}`,
  unidad: 'Caja 12',
  cantidad_empaques: 2,
  piezas_por_empaque: 12,
  total_piezas: 24,
  piezas_buenas: 24,
  piezas_danadas: 0,
  piezas_faltantes: 0,
  costo_empaque: 120,
  descuento: 0,
  subtotal: 240,
  ieps: 19.2,
  iva: 41.47,
  tasa_ieps: 0.08,
  tasa_iva: 0.16,
  impuestos_por_renglon: true,
  numero_lote: null,
  fecha_caducidad: null,
  costo_final: 12.53,
  estado_costo: 'PENDIENTE',
  ...cambios,
});
const vista = (cambios: Partial<PurchaseView> = {}): PurchaseView => ({
  id: 'c-1',
  proveedor_id: 'prov-1',
  proveedor: 'Ricolino',
  sucursal_id: 's-1',
  tipo_documento: 'TICKET',
  folio_documento: 'T-77',
  fecha_documento: '2026-11-03T00:00:00Z',
  fecha_recepcion: '2026-11-03T00:00:00Z',
  forma_pago: 'EFECTIVO',
  importe_pagado: 601.34,
  total: 601.34,
  subtotal: 480,
  ieps: 38.4,
  iva: 82.94,
  estado: 'ACTIVA',
  renglones: [fila('1'), fila('2', { estado_costo: 'AUTORIZADA' })],
  ...cambios,
});

describe('CompraVentanasComponent', () => {
  const service = {
    view: vi.fn(() => of(vista())),
    edit: vi.fn(() => of({})),
    suspend: vi.fn(() => of(undefined)),
    reactivate: vi.fn(() => of(undefined)),
    exportar: vi.fn(() => of(new Blob())),
  };

  async function abrir(tipo: 'ver' | 'editar' | 'suspender' | 'reactivar', datos = vista()) {
    service.view.mockReturnValue(of(datos));
    await TestBed.configureTestingModule({
      imports: [CompraVentanasComponent],
      providers: [
        { provide: ArchivosService, useValue: archivosStub },
        provideRouter([]),
        { provide: ComprasService, useValue: service },
        {
          provide: ContextoService,
          useValue: { puede: () => true, negocio: signal({ id: 'n-1' }), sucursal: signal({ id: 's-1' }) },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(CompraVentanasComponent);
    fixture.componentRef.setInput('accion', { tipo, compra: { id: datos.id } as PurchaseRow });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  beforeEach(() => Object.values(service).forEach((f) => f.mockClear()));

  it('muestra el detalle con renglones, impuestos y estado de costo', async () => {
    const fixture = await abrir('ver');
    const texto = fixture.nativeElement.textContent as string;
    expect(service.view).toHaveBeenCalledWith('n-1', 'c-1');
    expect(fixture.componentInstance.titulo()).toBe('Ticket T-77');
    expect(texto).toContain('Producto 1');
    expect(texto).toContain('Por validar');
    expect(texto).toContain('Validado');
  });

  it('conserva cómo vienen los impuestos y deja corregirlos con los productos', async () => {
    const datos = vista({ iva_incluido: true, ieps_incluido: false, renglones: [fila('1', { ieps_cuota: true, tasa_ieps: 0, ieps: 0 })] });
    const fixture = await abrir('editar', datos);
    const component = fixture.componentInstance;
    component.cambiarIncluido('ieps', true);
    component.guardarEdicion();
    const [, , request] = service.edit.mock.lastCall as unknown as [string, string, Record<string, unknown>];
    expect(request).toMatchObject({ iva_incluido: true, ieps_incluido: true, detalles: [{ ieps_cuota: true, tasa_ieps: 0, tasa_iva: 0.16 }] });
  });

  it('con un costo validado bloquea productos y solo manda el documento', async () => {
    const fixture = await abrir('editar');
    const component = fixture.componentInstance;
    expect(component.bloqueada()).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('primero deshaz su validación');
    expect(fixture.nativeElement.querySelector('a.st-enlace').getAttribute('href')).toContain('/precios/validaciones?vista=validados&q=');
    component.cambiarEncabezado('folio_documento', 'T-78');
    component.guardarEdicion();
    const [, , request] = service.edit.mock.calls[0] as unknown as [
      string,
      string,
      { folio_documento: string; detalles?: unknown },
    ];
    expect(request.folio_documento).toBe('T-78');
    expect(request.detalles).toBeUndefined();
  });

  it('sin costos validados manda los renglones con tasas en fracción', async () => {
    const fixture = await abrir('editar', vista({ renglones: [fila('1'), fila('2')] }));
    const component = fixture.componentInstance;
    component.cambiarRenglon(0, { empaques: 3, ieps: 0 });
    component.guardarEdicion();
    const [, , request] = service.edit.mock.calls[0] as unknown as [
      string,
      string,
      { detalles: { id: string; cantidad_empaques: number; tasa_ieps: number; tasa_iva: number }[] },
    ];
    expect(request.detalles[0]).toMatchObject({ id: '1', cantidad_empaques: 3, tasa_ieps: 0, tasa_iva: 0.16 });
    expect(request.detalles[1]).toMatchObject({ id: '2', tasa_ieps: 0.08 });
  });

  it('suspender exige motivo y avisa del cambio', async () => {
    const fixture = await abrir('suspender');
    const component = fixture.componentInstance;
    const cambios: string[] = [];
    component.cambio.subscribe((m) => cambios.push(m));
    expect(fixture.nativeElement.textContent).toContain('48 piezas');
    component.confirmarSuspension();
    expect(service.suspend).not.toHaveBeenCalled();
    component.motivo.set('Proveedor recogió');
    component.confirmarSuspension();
    expect(service.suspend).toHaveBeenCalledWith('n-1', 'c-1', 'Proveedor recogió');
    expect(cambios).toEqual(['Compra suspendida.']);
    expect(component.tipo()).toBeNull();
  });

  it('reactivar cuenta los costos cancelados que regresan', async () => {
    const fixture = await abrir(
      'reactivar',
      vista({ estado: 'SUSPENDIDA', renglones: [fila('1', { estado_costo: 'CANCELADA' })] }),
    );
    expect(fixture.nativeElement.textContent).toContain('1 costo cancelado regresa');
    fixture.componentInstance.confirmarReactivacion();
    expect(service.reactivate).toHaveBeenCalledWith('n-1', 'c-1', '');
  });

  it('corrige el importe exacto y mantiene bloqueadas las variantes al editar', async () => {
    const f = await abrir(
      'editar',
      vista({
        total_documento: 601.34,
        renglones: [fila('1', { importe_renglon: 240 }), fila('2', { caja_surtida_id: 'grupo', importe_renglon: 240 })],
      }),
    );
    const c = f.componentInstance;
    expect(f.nativeElement.textContent).toContain('Para corregir una caja surtida');
    expect(
      [...f.nativeElement.querySelectorAll('.st-ventana-renglon')[1].querySelectorAll('input,select')].every(
        (el: any) => el.disabled,
      ),
    ).toBe(true);
    c.cambiarRenglon(1, { empaques: 999 });
    expect(c.renglones()[1].empaques).toBe(2);
    c.cambiarRenglon(0, { costo: 240.01 });
    c.documento.set(601.35);
    c.guardarEdicion();
    const req = (
      service.edit.mock.calls[0] as unknown as [string, string, { detalles: unknown[]; total_documento: number }]
    )[2];
    expect(req.total_documento).toBe(601.35);
    expect(req.detalles).toHaveLength(1);
    expect(req.detalles[0]).toMatchObject({ id: '1', importe_renglon: 240.01 });
  });
  it('deja sin total la compra anterior y no recalcula al editar solo el folio', async () => {
    const f = await abrir('editar', vista({ renglones: [fila('1')] }));
    f.componentInstance.cambiarEncabezado('folio_documento', 'NUEVO');
    f.componentInstance.guardarEdicion();
    expect(service.edit).toHaveBeenCalledWith(
      'n-1',
      'c-1',
      expect.objectContaining({ total_documento: null, folio_documento: 'NUEVO' }),
    );
  });

  it('cambia a sin comprobante: quita los impuestos y no manda folio', async () => {
    const fixture = await abrir('editar', vista({ total_documento: 601.34, renglones: [fila('1')] }));
    const component = fixture.componentInstance;
    component.cambiarTipo('SIN_COMPROBANTE');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('no se separan impuestos');
    expect(fixture.nativeElement.textContent).toContain('Total pagado');
    component.guardarEdicion();
    expect(service.edit).toHaveBeenCalledWith(
      'n-1',
      'c-1',
      expect.objectContaining({
        tipo_documento: 'SIN_COMPROBANTE',
        folio_documento: '',
        detalles: [expect.objectContaining({ tasa_ieps: 0, tasa_iva: 0 })],
      }),
    );
  });

  it('de sin comprobante a ticket pide el folio impreso', async () => {
    const compra = vista({ tipo_documento: 'SIN_COMPROBANTE', folio_documento: 'SC-000001', ieps: 0, iva: 0 });
    const component = (await abrir('editar', compra)).componentInstance;
    expect(component.titulo()).toBe('Editar Sin comprobante SC-000001');
    component.cambiarTipo('TICKET');
    component.guardarEdicion();
    expect(component.error()).toBe('El folio es obligatorio.');
    component.cambiarEncabezado('folio_documento', 'A-55');
    component.guardarEdicion();
    expect(service.edit).toHaveBeenCalledWith('n-1', 'c-1', expect.objectContaining({ folio_documento: 'A-55' }));
  });

  it('corrige los kilos recibidos y no los manda vacíos', async () => {
    const kilos = fila('1', { venta_por: 'KILO', cantidad_recibida: 48.5, cantidad_empaques: 1, piezas_buenas: 1 });
    const fixture = await abrir('editar', vista({ renglones: [kilos, fila('2')] }));
    const component = fixture.componentInstance;
    expect(component.recibido()).toBe('24 piezas · 48.500 kg');
    component.cambiarRenglon(0, { recibida: 0 });
    component.guardarEdicion();
    expect(service.edit).not.toHaveBeenCalled();
    expect(component.error()).toContain('Producto 1');
    component.cambiarRenglon(0, { recibida: 47.25 });
    component.guardarEdicion();
    const [, , request] = service.edit.mock.calls[0] as unknown as [string, string, { detalles: { cantidad_recibida?: number }[] }];
    expect(request.detalles.map((d) => d.cantidad_recibida)).toEqual([47.25, undefined]);
  });

  it('a granel sin cajas oculta los empaques, y con varias cajas los conserva', async () => {
    const kilos = { venta_por: 'KILO' as const, cantidad_recibida: 48.5, importe_renglon: 900 };
    const fixture = await abrir(
      'editar',
      vista({
        renglones: [fila('1', { ...kilos, cantidad_empaques: 1 }), fila('2', { ...kilos, cantidad_empaques: 3 })],
      }),
    );
    const [suelto, cajas] = [...fixture.nativeElement.querySelectorAll('.st-ventana-renglon')] as HTMLElement[];
    expect(suelto.textContent).toContain('A granel');
    expect(suelto.textContent).not.toContain('Empaques');
    expect(suelto.textContent).toContain('Recibido en kg');
    expect(cajas.textContent).toContain('Empaques');
  });
});
