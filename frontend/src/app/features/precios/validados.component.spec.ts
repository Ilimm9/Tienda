import '@angular/common/locales/global/es-MX';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { PaginaValidados, PreciosService, PriceHistoryItem, Validado, VistaDeshacer } from './precios.service';
import { ValidadosComponent } from './validados.component';

function validado(id: string, cambios: Partial<Validado> = {}): Validado {
  return {
    id, producto_negocio_id: `p-${id}`, producto: `Producto ${id}`, codigo: `750${id}`, venta_por: 'PIEZA', compra_id: 'c1', tipo_documento: 'FACTURA', folio_documento: 'F-1',
    proveedor: 'Ricolino', costo: 24, costo_anterior: 21, precio: 30, precio_anterior: 27, precio_vigente: 30, sin_efecto: false, motivo: null, usuario: 'Mariana',
    validado_en: '2026-12-29T01:05:00Z', etiqueta: 'PENDIENTE', etiqueta_en: null, etiqueta_por: '', ...cambios,
  };
}
const pagina = (items: Validado[], cambios: Partial<PaginaValidados> = {}): PaginaValidados => ({
  items, total: items.length, todos: items.length, pagina: 1, por_pagina: 50, pendientes: items.filter((v) => v.etiqueta === 'PENDIENTE').map((v) => v.id),
  proveedores: [{ id: 'prov-1', nombre: 'Ricolino' }], ...cambios,
});
const vista: VistaDeshacer = { producto: 'Producto a', impedimento: '', costo: 24, costo_anterior: 21, precio: 30, precio_anterior: 27, solo_reabre: false, otros_validados: 0, etiqueta_cambiada: false };

describe('ValidadosComponent', () => {
  const service = { validated: vi.fn(), markLabels: vi.fn(), exportLabels: vi.fn(), reviewUndo: vi.fn(), undo: vi.fn(), history: vi.fn() };
  let permisos: string[];

  beforeEach(() => {
    vi.clearAllMocks();
    permisos = ['precios.autorizar', 'precios.deshacer'];
    service.markLabels.mockReturnValue(of(null));
    service.undo.mockReturnValue(of({}));
    service.reviewUndo.mockReturnValue(of(vista));
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.open = true; };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event('close')); };
  });
  afterEach(() => vi.useRealTimers());

  async function crear(respuesta: PaginaValidados, q?: string): Promise<ComponentFixture<ValidadosComponent>> {
    service.validated.mockReturnValue(of(respuesta));
    await TestBed.configureTestingModule({
      imports: [ValidadosComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: convertToParamMap(q ? { q } : {}) } } },
        { provide: PreciosService, useValue: service },
        { provide: ContextoService, useValue: { puede: (p: string) => permisos.includes(p), negocio: signal({ id: 'n1', zona_horaria: 'America/Mexico_City' }), sucursal: signal({ id: 's1', nombre: 'Oaxaca Centro' }) } },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ValidadosComponent);
    fixture.detectChanges();
    return fixture;
  }
  const texto = (f: ComponentFixture<unknown>) => (f.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  const boton = (f: ComponentFixture<unknown>, nombre: string) =>
    [...(f.nativeElement as HTMLElement).querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent!.trim()) === nombre);

  it('muestra antes, después, quién, documento y etiqueta', async () => {
    const f = await crear(pagina([
      validado('a'),
      validado('b', { precio: 20, precio_vigente: 20, motivo: 'Promoción' }),
      validado('c', { costo_anterior: null, precio_anterior: null, etiqueta: 'CAMBIADA', etiqueta_en: '2026-12-29T18:00:00Z', etiqueta_por: 'Laura' }),
      validado('d', { precio_anterior: 30, etiqueta: 'SIN_CAMBIO' }),
      validado('e', { precio_vigente: 33, etiqueta: 'REEMPLAZADA' }),
      validado('f', { sin_efecto: true, costo_anterior: null, precio_anterior: null, precio_vigente: 40, etiqueta: 'SIN_CAMBIO' }),
      validado('g', { costo_anterior: null, precio_anterior: null, etiqueta: 'SIN_REGISTRO' }),
    ]));
    const filas = [...f.nativeElement.querySelectorAll('tbody tr')].map((tr) => (tr as HTMLElement).textContent!.replace(/\s+/g, ' '));
    // 01:05 UTC del 29 es todavía el 28 en México.
    for (const parte of ['750a', 'Factura F-1', '$21.00', '$24.00', 'Subió $3.00', '$27.00', '$30.00', 'Mariana', '28 dic 2026', 'Pendiente']) expect(filas[0]).toContain(parte);
    expect(filas[1]).toContain('Bajo costo · Promoción');
    expect(filas[2]).toContain('Primer costo');
    expect(filas[2]).toContain('Primer precio');
    expect(filas[2]).toContain('Laura · 29 dic 2026');
    expect(filas[3]).toContain('Mismo precio');
    expect(filas[4]).toContain('Hoy $33.00');
    expect(filas[4]).toContain('Ya no aplica');
    expect(filas[5]).toContain('No se aplicó');
    expect(filas[5]).not.toContain('Hoy $40.00');
    expect(filas[6]).toContain('Sin registro');
    expect(filas[6]).not.toContain('Primer');
    expect(texto(f)).toContain('7 productos validados');
  });

  it('abre filtrado por el folio que llega en la dirección', async () => {
    await crear(pagina([]), 'F-77');
    expect(service.validated).toHaveBeenCalledWith('n1', 's1', { q: 'F-77', pagina: 1 });
  });

  it('filtra y pagina en el servidor', async () => {
    const f = await crear(pagina([validado('a')], { total: 120, todos: 120, pagina: 2 }));
    expect(texto(f)).toContain('51 a 51 de 120 productos validados');
    boton(f, 'Siguiente')!.click();
    expect(service.validated.mock.lastCall![2].pagina).toBe(3);
    f.componentInstance.filtrar({ proveedor_id: 'prov-1' });
    expect(service.validated.mock.lastCall![2]).toMatchObject({ proveedor_id: 'prov-1', pagina: 1 });
    f.componentInstance.verEtiquetas(true);
    expect(service.validated.mock.lastCall![2]).toMatchObject({ etiqueta: 'pendiente', pagina: 1 });
  });

  it('al escribir espera y solo pide la última búsqueda', async () => {
    const f = await crear(pagina([]));
    vi.useFakeTimers();
    service.validated.mockClear();
    f.componentInstance.filtrar({ q: 'le' });
    f.componentInstance.filtrar({ q: 'leche' });
    vi.advanceTimersByTime(400);
    expect(service.validated).toHaveBeenCalledTimes(1);
    expect(service.validated.mock.lastCall![2].q).toBe('leche');
  });

  it('una respuesta atrasada no reemplaza a la del filtro actual', async () => {
    const f = await crear(pagina([]));
    const [lenta, rapida] = [new Subject<PaginaValidados>(), new Subject<PaginaValidados>()];
    service.validated.mockReturnValueOnce(lenta).mockReturnValueOnce(rapida);
    f.componentInstance.filtrar({ desde: '2026-12-01' });
    f.componentInstance.filtrar({ desde: '2026-12-20' });
    rapida.next(pagina([validado('b')]));
    lenta.next(pagina([validado('a')]));
    expect(f.componentInstance.pagina().items.map((v) => v.id)).toEqual(['b']);
  });

  it('marca una etiqueta o todas las del filtro, también las de otras páginas', async () => {
    const f = await crear(pagina([validado('a')], { pendientes: ['a', 'z'] }));
    const avisos: (string | null)[] = [];
    f.componentInstance.aviso.subscribe((a) => avisos.push(a));
    (f.nativeElement.querySelector('tbody input') as HTMLInputElement).click();
    expect(service.markLabels).toHaveBeenLastCalledWith('n1', ['a'], true);
    boton(f, 'Marcar las 2 como cambiadas')!.click();
    expect(service.markLabels).toHaveBeenLastCalledWith('n1', ['a', 'z'], true);
    expect(avisos.at(-1)).toBe('2 etiquetas marcadas como cambiadas.');
  });

  it('si falla, la casilla queda como estaba y el mensaje no se borra al recargar', async () => {
    const f = await crear(pagina([validado('a')]));
    service.markLabels.mockReturnValue(throwError(() => ({ error: { codigo: 'NO_VALIDADO', mensaje: 'la lista cambió' } })));
    const casilla = f.nativeElement.querySelector('tbody input') as HTMLInputElement;
    casilla.click();
    f.detectChanges();
    expect(casilla.checked).toBe(false);
    expect(service.validated).toHaveBeenCalledTimes(2);
    expect(texto(f)).toContain('la lista cambió');
  });

  it('sin permisos no deja marcar ni deshacer, pero sí ver el historial', async () => {
    permisos = [];
    const f = await crear(pagina([validado('a')]));
    expect((f.nativeElement.querySelector('tbody input') as HTMLInputElement).disabled).toBe(true);
    expect(texto(f)).not.toContain('Marcar como cambiada');
    expect(boton(f, 'Deshacer la validación de Producto a')).toBeUndefined();
    expect(boton(f, 'Historial de Producto a')).toBeDefined();
  });

  it('deshace con motivo y explica qué va a pasar', async () => {
    service.reviewUndo.mockReturnValue(of({ ...vista, precio_anterior: 0, costo_anterior: 0, otros_validados: 2 }));
    const f = await crear(pagina([validado('a')]));
    const deshechos: string[] = [];
    f.componentInstance.deshecho.subscribe((m) => deshechos.push(m));
    boton(f, 'Deshacer la validación de Producto a')!.click();
    f.detectChanges();
    for (const parte of ['Sin precio', 'Sin costo', 'no aparece en Ventas', 'falta deshacer 2 productos más', 'Las ventas ya cobradas no cambian.']) expect(texto(f)).toContain(parte);
    expect(boton(f, 'Deshacer validación')!.disabled).toBe(true);
    const motivo = f.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
    motivo.value = ' Costo mal capturado ';
    motivo.dispatchEvent(new Event('input'));
    f.detectChanges();
    boton(f, 'Deshacer validación')!.click();
    expect(service.undo).toHaveBeenCalledWith('n1', 'a', 'Costo mal capturado');
    expect(deshechos).toEqual(['Validación deshecha. Producto a volvió a «Por validar».']);
  });

  it('si algo lo impide lo explica y lleva al historial', async () => {
    service.reviewUndo.mockReturnValue(of({ ...vista, impedimento: 'Laura cambió el precio a $33.00' }));
    const items: PriceHistoryItem[] = [
      { id: '2', origen: 'AJUSTE_PRECIO_MANUAL', precio_nuevo: 33, motivo: 'competencia', creado_en: '2026-12-29T18:00:00Z', usuario: 'Laura' },
      { id: '1', origen: 'COMPRA_AUTORIZADA', costo_nuevo: 24, precio_nuevo: 20, motivo: 'Promoción', creado_en: '2026-12-28T18:00:00Z', tipo_documento: 'FACTURA', folio_documento: 'F-1' },
    ];
    service.history.mockReturnValue(of({ items }));
    const f = await crear(pagina([validado('a')]));
    boton(f, 'Deshacer la validación de Producto a')!.click();
    f.detectChanges();
    expect(texto(f)).toContain('No se puede deshacer');
    expect(boton(f, 'Deshacer validación')).toBeUndefined();
    boton(f, 'Ver historial')!.click();
    f.detectChanges();
    f.detectChanges();
    expect(service.history).toHaveBeenCalledWith('n1', 's1', 'p-a');
    const filas = [...f.nativeElement.querySelectorAll('.validados-historial tbody tr')].map((tr) => (tr as HTMLElement).textContent!.replace(/\s+/g, ' '));
    // El cambio manual no trae costo: se muestra el que seguía vigente.
    expect(filas[0]).toContain('Cambio manual');
    expect(filas[0]).toContain('$24.00');
    expect(filas[1]).toContain('Factura F-1 · Bajo costo: Promoción');
  });

  it('un cambio mientras la ventana está abierta se explica sin perderla', async () => {
    const f = await crear(pagina([validado('a')]));
    service.undo.mockReturnValue(throwError(() => ({ error: { codigo: 'NO_DESHACER', mensaje: 'Laura cambió el precio' } })));
    boton(f, 'Deshacer la validación de Producto a')!.click();
    f.detectChanges();
    const motivo = f.nativeElement.querySelector('textarea') as HTMLTextAreaElement;
    motivo.value = 'x';
    motivo.dispatchEvent(new Event('input'));
    f.detectChanges();
    boton(f, 'Deshacer validación')!.click();
    f.detectChanges();
    expect(texto(f)).toContain('No se puede deshacer');
    expect(texto(f)).toContain('Laura cambió el precio');
  });

  it('descarga el Excel con el filtro puesto', async () => {
    const f = await crear(pagina([validado('a')]), 'F-1');
    service.exportLabels.mockReturnValue(of(new Blob()));
    URL.createObjectURL ??= () => '';
    URL.revokeObjectURL ??= () => undefined;
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockReturnValue(undefined);
    const avisos: (string | null)[] = [];
    f.componentInstance.aviso.subscribe((a) => avisos.push(a));
    f.componentInstance.descargar();
    expect(service.exportLabels).toHaveBeenCalledWith('n1', 's1', { q: 'F-1' });
    expect(avisos[0]).toMatch(/^Descargamos etiquetas-oaxaca-centro-\d{4}-\d\d-\d\d\.xlsx con 1 precio\.$/);
    vi.restoreAllMocks();
  });
});
