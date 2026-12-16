import '@angular/common/locales/global/es-MX';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ContextoService } from '../../contexto/contexto.service';
import { MermaVentanaComponent } from './merma-ventana.component';
import { MermasComponent } from './mermas.component';
import { ListadoMermas, MermasService, ProductoMerma } from './mermas.service';

describe('Mermas', () => {
  const service = { registrar: vi.fn(), listar: vi.fn() };
  const jitomate: ProductoMerma = { id: 'p1', varianteId: null, nombre: 'Jitomate', ventaPor: 'KILO', existencia: 2.5 };

  beforeEach(() => {
    service.registrar.mockReset().mockReturnValue(of(undefined));
    service.listar.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: MermasService, useValue: service },
        {
          provide: ContextoService,
          useValue: { negocio: signal({ id: 'n1' }), sucursal: signal({ id: 's1', nombre: 'Centro' }) },
        },
      ],
    });
  });

  function abrir(producto: ProductoMerma) {
    const fixture = TestBed.createComponent(MermaVentanaComponent);
    fixture.componentRef.setInput('negocioId', 'n1');
    fixture.componentRef.setInput('sucursalId', 's1');
    fixture.componentRef.setInput('producto', producto);
    fixture.detectChanges();
    return fixture;
  }

  it('pide motivo, no pasa de lo que hay y manda los kilos', () => {
    const c = abrir(jitomate).componentInstance;
    const listo = vi.fn();
    c.listo.subscribe(listo);
    c.escrito.set('2.6');
    c.elegirMotivo('CADUCO');
    expect(c.errorCantidad()).toBe('Solo hay 2.500 kg en el inventario.');
    c.escrito.set('0,75');
    c.elegirMotivo('OTRO');
    expect(c.valido()).toBe(false);
    c.detalle.set(' Se cayó ');
    c.guardar();
    expect(service.registrar).toHaveBeenCalledWith('n1', 'p1', {
      sucursal_id: 's1',
      variante_id: null,
      cantidad: 0.75,
      motivo: 'OTRO',
      detalle: 'Se cayó',
    });
    expect(listo).toHaveBeenCalled();
  });

  it('por pieza solo acepta enteros y muestra el error de la API', () => {
    service.registrar.mockReturnValue(throwError(() => ({ error: { mensaje: 'Solo hay 1 pz en el inventario' } })));
    const c = abrir({ ...jitomate, ventaPor: 'PIEZA', existencia: 3 }).componentInstance;
    c.elegirMotivo('DANADO');
    c.escrito.set('1.5');
    expect(c.valido()).toBe(false);
    c.escrito.set('2');
    c.guardar();
    expect(c.error()).toContain('Solo hay 1 pz');
    expect(c.guardando()).toBe(false);
  });

  it('lista las mermas y oculta el dinero si la API no lo manda', () => {
    const item = { id: 'm1', producto: 'Jitomate', venta_por: 'KILO', cantidad: 0.75, motivo: 'Se dañó', usuario: 'Ana', creado_en: '2026-12-16T18:00:00Z' };
    const ver = (listado: unknown) => {
      service.listar.mockReturnValue(of(listado as ListadoMermas));
      const fixture = TestBed.createComponent(MermasComponent);
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).textContent ?? '';
    };
    const sin = ver({ items: [item], sin_costo: 0 });
    expect(service.listar).toHaveBeenCalledWith('n1', 's1', { periodo: 'hoy' });
    expect(sin).toContain('0.750 kg');
    expect(sin).not.toContain('Perdido');
    const con = ver({ items: [{ ...item, perdido: 13.92 }, { ...item, id: 'm2' }], perdido: 13.92, sin_costo: 1 });
    expect(con).toContain('$13.92');
    expect(con).toContain('1 merma sin costo no se suma');
  });
});
