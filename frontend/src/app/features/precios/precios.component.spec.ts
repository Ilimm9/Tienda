import '@angular/common/locales/global/es-MX';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { PreciosComponent } from './precios.component';
import { PriceProposal, PreciosService } from './precios.service';

function propuesta(id: string, compra: string, cambios: Partial<PriceProposal> = {}): PriceProposal {
  return {
    id, producto_negocio_id: `p-${id}`, producto: `Producto ${id}`, piezas_buenas: '12', costo_capturado: '25.0558', costo_anterior: '24',
    precio_anterior: '28', margen_sugerido: '0.3', precio_sugerido: '33', compra_id: compra, tipo_documento: 'FACTURA',
    folio_documento: `F-${compra}`, proveedor_id: 'prov-1', proveedor: 'Ricolino', fecha_documento: '2026-11-01', fecha_recepcion: '2026-11-03T00:00:00Z',
    total_compra: '564.67', codigo_barras: null, nota: '1 × Caja 12 · IEPS 8 % · IVA 16 %', impuestos_por_renglon: true, tasa_ieps: '0.08', tasa_iva: '0.16',
    producto_nuevo: false, ...cambios,
  };
}

describe('PreciosComponent', () => {
  const service = {
    pending: vi.fn(),
    authorize: vi.fn(() => of({})),
    authorizePurchase: vi.fn(() => of({})),
    authorizeSelection: vi.fn(() => of({})),
    history: vi.fn(),
    adjust: vi.fn(),
  };

  let autoriza = true;

  beforeEach(() => {
    autoriza = true;
    vi.clearAllMocks();
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    };
  });

  async function crear(items: PriceProposal[]) {
    service.pending.mockReturnValue(of({ items }));
    await TestBed.configureTestingModule({
      imports: [PreciosComponent],
      providers: [
        provideRouter([]),
        { provide: PreciosService, useValue: service },
        { provide: ContextoService, useValue: { puede: () => autoriza, negocio: signal({ id: 'negocio-1', zona_horaria: 'America/Tijuana' }), sucursal: signal({ id: 'sucursal-1', nombre: 'OAXACA' }) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(PreciosComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('agrupa las propuestas por compra con sus impuestos', async () => {
    const fixture = await crear([propuesta('a', 'c1'), propuesta('b', 'c1', { tasa_ieps: '0', costo_anterior: null }), propuesta('c', 'c2')]);
    const component = fixture.componentInstance;
    expect(component.gruposVisibles().map((t) => t.renglones.length)).toEqual([2, 1]);
    expect(component.tickets()[0].impuestos).toBe('IEPS 8 % · IVA 16 %');
    expect(component.textoCambio(component.renglones()[1])).toBe('Primer costo');
    expect(component.cambios().map((c) => c.cuenta)).toEqual([3, 2, 0, 0, 1, 0]);
    expect(fixture.nativeElement.querySelectorAll('.costos-ticket').length).toBe(2);
  });

  it('usa el precio sugerido del backend y redondea al peso al cambiar el margen', async () => {
    const component = (await crear([propuesta('a', 'c1', { costo_capturado: '10', precio_sugerido: '13' })])).componentInstance;
    const [renglon] = component.renglones();
    expect(renglon.precio).toBe(13);
    component.cambiarMargen(renglon, 10);
    expect(component.renglones()[0].precio).toBe(11);
  });

  it('respeta el precio manual y recalcula el margen y la ganancia', async () => {
    const component = (await crear([propuesta('a', 'c1', { costo_capturado: '20', precio_sugerido: '26' })])).componentInstance;
    component.cambiarPrecio(component.renglones()[0], 25);
    const renglon = component.renglones()[0];
    expect(renglon.precio).toBe(25);
    expect(renglon.margen).toBe(25);
    expect(component.ganancia(renglon)).toBe(5);
    expect(component.gananciaTotalRenglon(renglon)).toBe(60);
  });

  it('valida el ticket entero en una llamada con los precios de cada renglón', async () => {
    const component = (await crear([propuesta('a', 'c1'), propuesta('b', 'c1')])).componentInstance;
    component.validarTicket(component.gruposVisibles()[0]);
    expect(service.authorizePurchase).toHaveBeenCalledWith('negocio-1', 'c1', [
      { propuesta_id: 'a', costo: 25.0558, precio_venta: 33 },
      { propuesta_id: 'b', costo: 25.0558, precio_venta: 33 },
    ]);
    expect(component.renglones().length).toBe(0);
  });

  it('aplica el margen a los seleccionados', async () => {
    const component = (await crear([propuesta('a', 'c1', { costo_capturado: '20' }), propuesta('b', 'c2', { costo_capturado: '20' })])).componentInstance;
    component.alternarRenglon(component.renglones()[1], true);
    component.margenMasivo.set(10);
    component.aplicarMargen();
    expect(component.renglones().map((r) => r.precio)).toEqual([33, 22]);
  });

  it('valida la selección de varios tickets en una sola petición', async () => {
    const component = (await crear([propuesta('a', 'c1'), propuesta('b', 'c2')])).componentInstance;
    component.renglones().forEach((r) => component.alternarRenglon(r, true));
    component.validarSeleccionados();
    expect(service.authorizeSelection).toHaveBeenCalledWith('negocio-1', [
      { propuesta_id: 'a', costo: 25.0558, precio_venta: 33 },
      { propuesta_id: 'b', costo: 25.0558, precio_venta: 33 },
    ]);
  });

  it('si el costo cambió, avisa y recarga', async () => {
    const component = (await crear([propuesta('a', 'c1')])).componentInstance;
    service.authorize.mockReturnValueOnce(throwError(() => ({ error: { codigo: 'COSTO_CAMBIADO', mensaje: 'el costo cambió' } })));
    service.pending.mockClear();
    component.validar(component.renglones()[0]);
    expect(service.pending).toHaveBeenCalledTimes(1);
    expect(component.error()).toBe('el costo cambió');
  });

  it('muestra la regla, ofrece bajar el precio y bloquea lo que ya superó otra compra', async () => {
    const fixture = await crear([
      propuesta('a', 'c1', { costo_capturado: '12', costo_anterior: '14', precio_anterior: '18', precio_sugerido: '18', precio_opcional: '16' }),
      propuesta('b', 'c2', { posterior: 'VALIDADA' }),
    ]);
    const root: HTMLElement = fixture.nativeElement;
    expect(root.textContent).toContain('conserva la ganancia en pesos y redondea hacia arriba al peso');
    expect(root.textContent).toContain('Bajó $2.00 (14.3 %)');
    [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.includes('Bajar a'))!.click();
    expect(fixture.componentInstance.renglones()[0].precio).toBe(16);
    expect(root.textContent).toContain('Ya se validó una compra más reciente');
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector<HTMLInputElement>('[aria-label="Precio de Producto b"]')!.disabled).toBe(true);
  });

  it('muestra «Todo validado» sin pendientes', async () => {
    const fixture = await crear([]);
    expect(fixture.nativeElement.textContent).toContain('Todo validado');
  });

  it('a granel calcula la ganancia con los kilos recibidos, no con las cajas', async () => {
    const fixture = await crear([
      propuesta('a', 'c1', { venta_por: 'KILO', piezas_buenas: 1, cantidad_recibida: 48.5, costo_capturado: '18.5', precio_sugerido: '32' }),
    ]);
    const [renglon] = fixture.componentInstance.renglones();
    expect(fixture.componentInstance.gananciaTotalRenglon(renglon)).toBe(654.75);
    expect(fixture.nativeElement.textContent).toContain('48.500 kg');
    expect(fixture.nativeElement.textContent).toContain('$18.50/kg');
  });

  const boton = (root: HTMLElement, texto: string) =>
    [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === texto);

  describe('V-06: revisa antes de validar', () => {
    /** Ticket de 5: «c» se vende bajo costo. */
    const ticketDeCinco = () => ['a', 'b', 'c', 'd', 'e'].map((id) => propuesta(id, 'c1', id === 'c' ? { precio_sugerido: '20' } : {}));
    const ventana = (root: HTMLElement) => root.querySelector<HTMLDialogElement>('app-revision-costos dialog')!;

    it('ticket de 5 con uno bajo costo: explica cuál, pide motivo y valida los 5', async () => {
      const fixture = await crear(ticketDeCinco());
      const root: HTMLElement = fixture.nativeElement;
      boton(root, 'Validar ticket (5)')!.click();
      await fixture.whenStable();
      expect(service.authorizePurchase).not.toHaveBeenCalled();
      const dialogo = ventana(root);
      expect(dialogo.open).toBe(true);
      expect(dialogo.textContent).toContain('Ricolino · Factura F-c1');
      expect([...dialogo.querySelectorAll('tbody tr')].map((fila) => fila.querySelector('td')!.textContent)).toEqual(['Producto c']);
      expect(dialogo.textContent).toMatch(/Pierdes (MX)?\$5\.0558/);
      expect(dialogo.textContent).toContain('Se validan los 5 productos o ninguno.');
      const validar = boton(dialogo, 'Validar los 5 productos')!;
      expect(validar.disabled).toBe(true);

      const motivo = dialogo.querySelector('select')!;
      motivo.value = 'Otro';
      motivo.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      expect(validar.disabled).toBe(true);
      const nota = dialogo.querySelector<HTMLInputElement>('input[type=text]')!;
      nota.value = ' Empaque roto ';
      nota.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      validar.click();
      const [, , renglones] = service.authorizePurchase.mock.calls[0] as unknown as [string, string, { propuesta_id: string }[]];
      expect(renglones).toHaveLength(5);
      expect(renglones[2]).toEqual({ propuesta_id: 'c', costo: 25.0558, precio_venta: 20, confirmar_bajo_costo: true, motivo: 'Empaque roto' });
      expect(renglones[0]).toEqual({ propuesta_id: 'a', costo: 25.0558, precio_venta: 33 });
      await fixture.whenStable();
      expect(dialogo.open).toBe(false);
      expect(root.textContent).toContain('5 productos validados');
    });

    it.each([0, null])('con precio %s no deja validar y dice qué producto es, hasta corregirlo', async (precio) => {
      const fixture = await crear([propuesta('a', 'c1'), propuesta('b', 'c1')]);
      const component = fixture.componentInstance;
      component.cambiarPrecio(component.renglones()[1], precio);
      component.validarTicket(component.gruposVisibles()[0]);
      await fixture.whenStable();
      const dialogo = ventana(fixture.nativeElement);
      expect(dialogo.textContent).toContain('Falta el precio');
      expect(dialogo.querySelector('[aria-label="Precio de Producto b"]')).toBeTruthy();
      expect(dialogo.querySelector('[aria-label="Precio de Producto a"]')).toBeNull();
      const validar = boton(dialogo, 'Validar los 2 productos')!;
      expect(validar.disabled).toBe(true);

      // A medio escribir queda bajo costo: el campo sigue ahí y se pide el motivo.
      const campo = dialogo.querySelector<HTMLInputElement>('[aria-label="Precio de Producto b"]')!;
      const escribir = async (valor: string) => {
        campo.value = valor;
        campo.dispatchEvent(new Event('input'));
        await fixture.whenStable();
      };
      await escribir('3');
      expect(campo.isConnected).toBe(true);
      expect(dialogo.textContent).toContain('¿Por qué se vende así?');
      expect(validar.disabled).toBe(true);
      await escribir('33');
      expect(validar.disabled).toBe(false);
      validar.click();
      expect(service.authorizePurchase).toHaveBeenCalledTimes(1);
    });

    it('pide confirmar un cambio de 15 % y no uno menor', async () => {
      const fixture = await crear([
        propuesta('a', 'c1', { costo_capturado: '11.5', costo_anterior: '10', precio_sugerido: '20' }),
        propuesta('b', 'c2', { costo_capturado: '11.49', costo_anterior: '10', precio_sugerido: '20' }),
      ]);
      const component = fixture.componentInstance;
      component.validar(component.renglones()[1]);
      expect(service.authorize).toHaveBeenLastCalledWith('negocio-1', 'b', { costo: 11.49, precio_venta: 20 });
      component.validar(component.renglones()[0]);
      await fixture.whenStable();
      const dialogo = ventana(fixture.nativeElement);
      expect(dialogo.textContent).toContain('El costo cambió 15 % o más');
      const validar = boton(dialogo, 'Validar')!;
      expect(validar.disabled).toBe(true);
      dialogo.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
      await fixture.whenStable();
      validar.click();
      expect(service.authorize).toHaveBeenLastCalledWith('negocio-1', 'a', { costo: 11.5, precio_venta: 20, confirmar_costo: true });
    });

    it('lo que ya superó otra compra no pide revisión: no cambia lo vigente', async () => {
      const component = (await crear([propuesta('a', 'c1', { posterior: 'VALIDADA', costo_anterior: '10', precio_sugerido: '15' })])).componentInstance;
      component.validar(component.renglones()[0]);
      expect(service.authorize).toHaveBeenCalledTimes(1);
    });

    it('si otra persona validó primero, cierra la ventana, avisa y recarga', async () => {
      const fixture = await crear(ticketDeCinco());
      const component = fixture.componentInstance;
      component.validarTicket(component.gruposVisibles()[0]);
      service.authorizePurchase.mockReturnValueOnce(throwError(() => ({ error: { codigo: 'NO_PENDIENTE', mensaje: 'otra persona lo validó' } })));
      service.pending.mockClear();
      service.pending.mockReturnValue(of({ items: [] }));
      component.confirmarRevision('Promoción');
      await fixture.whenStable();
      expect(component.revision()).toBeNull();
      expect(service.pending).toHaveBeenCalledTimes(1);
      expect(fixture.nativeElement.querySelector('[role=alert]').textContent).toContain('otra persona lo validó');
    });
  });

  describe('V-08: por validar', () => {
    const variados = () => [
      propuesta('igual', 'c1', { costo_capturado: '20', costo_anterior: '20', precio_anterior: '28', precio_sugerido: '28' }),
      propuesta('sube', 'c1', { costo_capturado: '21', costo_anterior: '20', precio_sugerido: '29' }),
      propuesta('sin', 'c1', { costo_capturado: '20', costo_anterior: '20', precio_anterior: '0', precio_sugerido: '26' }),
      propuesta('baja', 'c2', { costo_capturado: '18', costo_anterior: '20', precio_sugerido: '28', proveedor_id: 'prov-2', proveedor: 'Limón' }),
      propuesta('nuevo', 'c2', { costo_anterior: null, precio_anterior: '0', proveedor_id: 'prov-2', proveedor: 'Limón' }),
      propuesta('reciente', 'c2', { costo_capturado: '20', costo_anterior: '20', precio_anterior: '28', precio_sugerido: '28', posterior: 'PENDIENTE', proveedor_id: 'prov-2', proveedor: 'Limón' }),
    ];

    it('cuenta cada cambio y ordena por el mayor o por fecha', async () => {
      const component = (await crear(variados())).componentInstance;
      expect(component.cambios().map(({ texto, cuenta }) => `${texto} ${cuenta}`)).toEqual(['Todos 6', 'Subió 1', 'Bajó 1', 'Igual 3', 'Primer costo 1', 'Sin precio 2']);
      expect(component.gruposVisibles().map((t) => t.compraId)).toEqual(['c2', 'c1']);
      expect(component.gruposVisibles()[1].renglones[0].id).toBe('sube');
      component.orden.set('fecha');
      expect(component.gruposVisibles().map((t) => t.compraId)).toEqual(['c1', 'c2']);
      component.filtrar({ q: 'limon' });
      expect(component.cambios()[0].cuenta).toBe(3);
    });

    it('con filtro, el botón dice cuántos valida, avisa los ocultos y no los manda', async () => {
      const fixture = await crear(variados());
      const component = fixture.componentInstance;
      component.renglones().forEach((r) => component.alternarRenglon(r, true));
      component.elegirCambio('sube');
      await fixture.whenStable();
      const root: HTMLElement = fixture.nativeElement;
      expect(root.querySelector('.costos-ticket')!.textContent).toContain('2 ocultos por el filtro');
      expect(component.seleccionados()).toEqual([]);
      boton(root, 'Validar solo este')!.click();
      expect(service.authorizePurchase).toHaveBeenCalledWith('negocio-1', 'c1', [{ propuesta_id: 'sube', costo: 21, precio_venta: 29 }]);
    });

    it('no valida lo seleccionado que ocultó la búsqueda', async () => {
      const component = (await crear(variados())).componentInstance;
      component.renglones().forEach((r) => component.alternarRenglon(r, true));
      component.filtrar({ q: 'producto sube' });
      component.validarSeleccionados();
      expect(service.authorizeSelection).toHaveBeenCalledWith('negocio-1', [{ propuesta_id: 'sube', costo: 21, precio_venta: 29 }]);
    });

    it('«los que no cambiaron» exige mismo costo, precio y que no haya compra más reciente', async () => {
      const fixture = await crear(variados());
      expect(fixture.nativeElement.textContent).toContain('1 producto conserva su costo y su precio.');
      boton(fixture.nativeElement, 'Validar el que no cambió')!.click();
      expect(service.authorizeSelection).toHaveBeenCalledWith('negocio-1', [{ propuesta_id: 'igual', costo: 20, precio_venta: 28 }]);
    });

    it('un precio vacío dice que falta, sin contarlo como pérdida', async () => {
      const fixture = await crear(variados());
      const component = fixture.componentInstance;
      const r = component.renglones().find((x) => x.id === 'sube')!;
      const total = component.gananciaTotal() - component.gananciaTotalRenglon(r);
      component.cambiarPrecio(r, null);
      fixture.detectChanges();
      expect(component.gananciaTotal()).toBeCloseTo(total, 2);
      expect(fixture.nativeElement.textContent).toContain('Falta el precio');
      expect(fixture.nativeElement.textContent).not.toContain('Pierdes');
    });

    it('sin permiso de autorizar solo consulta', async () => {
      autoriza = false;
      const fixture = await crear(variados());
      await fixture.whenStable();
      const root: HTMLElement = fixture.nativeElement;
      expect([...root.querySelectorAll('.st-pagina button')].filter((b) => b.textContent?.includes('Validar'))).toEqual([]);
      expect(root.querySelector<HTMLInputElement>('[aria-label="Precio de Producto sube"]')!.disabled).toBe(true);
    });
  });

  it('la pestaña Validados va en la dirección y cuenta lo que se valida', async () => {
    const pagina = { items: [], total: 0, todos: 0, pagina: 1, por_pagina: 50, pendientes: [], proveedores: [] };
    Object.assign(service, { validated: vi.fn(() => of(pagina)) });
    const fixture = await crear([propuesta('a', 'c1')]);
    const pestana = () => [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>('[role=tab]')];
    fixture.componentInstance.validarTicket(fixture.componentInstance.gruposVisibles()[0]);
    fixture.detectChanges();
    expect(pestana().map((p) => p.textContent!.trim())).toEqual(['Por validar 0', 'Validados 1']);
    pestana()[1].click();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/?vista=validados');
    expect(pestana()[1].getAttribute('aria-selected')).toBe('true');
    expect(fixture.nativeElement.querySelector('app-validados')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('app-encabezado button').disabled).toBe(true);
    service.pending.mockClear();
    fixture.componentInstance.alDeshacer('Validación deshecha.');
    expect(service.pending).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.aviso()).toBe('Validación deshecha.');
  });
});
