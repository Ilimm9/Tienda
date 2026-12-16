import '@angular/common/locales/global/es-MX';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { ContextoService } from '../../contexto/contexto.service';
import { BitacoraComponent } from './bitacora.component';
import { AccionBitacora, BitacoraService } from './bitacora.service';

const accion = (cambios: Partial<AccionBitacora>): AccionBitacora => ({
  id: '1',
  creado_en: '2026-12-10T18:00:00Z',
  grupo: 'ventas',
  accion: 'venta_cobrada',
  usuario: 'Ana',
  sucursal: 'Centro',
  referencia: 'V-000001',
  detalle: 'EFECTIVO',
  revisar: false,
  cambios: [],
  ...cambios,
});

describe('BitacoraComponent', () => {
  const service = { listar: vi.fn() };
  const negocio = (id: string) => ({ id, sucursales: [{ id: 's1', nombre: 'Centro' }, { id: 's2', nombre: 'Norte' }] });
  const actual = signal(negocio('n1'));

  beforeEach(() => {
    actual.set(negocio('n1'));
    service.listar.mockReset().mockReturnValue(of({ items: [], personas: [{ id: 'u1', nombre: 'Ana' }] }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: BitacoraService, useValue: service },
        { provide: ContextoService, useValue: { negocio: actual, puede: () => true } },
      ],
    });
  });

  function crear(): ComponentFixture<BitacoraComponent> {
    const fixture = TestBed.createComponent(BitacoraComponent);
    fixture.detectChanges();
    return fixture;
  }
  const texto = (f: ComponentFixture<unknown>) =>
    ((f.nativeElement as HTMLElement).textContent ?? '').replace(/\s+/g, ' ');
  function pulsar(f: ComponentFixture<unknown>, etiqueta: string): void {
    const botones = Array.from(f.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
    botones.find((boton) => boton.textContent?.trim() === etiqueta)!.click();
    f.detectChanges();
  }

  it('cuenta cada acción en lenguaje claro y marca lo que hay que revisar', () => {
    service.listar.mockReturnValue(
      of({
        personas: [],
        items: [
          accion({ importe: 50, venta_id: 'v1' }),
          accion({ id: '2', grupo: 'caja', accion: 'caja_cerrada', referencia: 'Caja 1', detalle: '', diferencia: -10, revisar: true }),
          accion({ id: '3', grupo: 'precios', accion: 'precio_cambiado', referencia: 'Refresco', detalle: '', cambios: [{ campo: 'Precio', antes: '7.00', despues: '6.50' }] }),
          accion({ id: '4', grupo: 'personal', accion: 'rol_editado', referencia: 'Encargado', detalle: '', sucursal: '', cambios: [{ campo: 'Permisos', antes: '', despues: 'Ver ventas' }] }),
        ],
      }),
    );
    const f = crear();
    expect(texto(f)).toContain('Cobró la venta V-000001Efectivo');
    expect(f.nativeElement.querySelector('a[href="/ventas/v1"]')).not.toBeNull();
    expect(texto(f)).toContain('Cerró la caja Caja 1Por revisarFaltaron $10.00');
    expect(texto(f)).toContain('Precio: $7.00 → $6.50');
    expect(f.nativeElement.querySelectorAll('.st-pastilla--guinda')).toHaveLength(1);
    expect(texto(f)).not.toContain('Ver ventas');
    pulsar(f, 'Ver qué cambió');
    expect(texto(f)).toContain('Permisos: vacío → Ver ventas');
  });

  it('filtra, vuelve a la primera página y limpia los filtros al cambiar de negocio', () => {
    const f = crear();
    expect(texto(f)).toContain('No hay acciones con estos filtros.');
    pulsar(f, 'Por revisar');
    f.componentInstance.sucursalId.set('s2');
    f.componentInstance.usuarioId.set('u1');
    f.detectChanges();
    expect(service.listar).toHaveBeenLastCalledWith(
      'n1',
      { periodo: { periodo: 'hoy' }, sucursalId: 's2', grupo: '', usuarioId: 'u1', revisar: true },
      '',
    );
    expect(texto(f)).toContain('No hay nada por revisar');
    actual.set(negocio('n2'));
    f.detectChanges();
    expect(service.listar).toHaveBeenLastCalledWith('n2', expect.objectContaining({ sucursalId: '', usuarioId: '' }), '');
  });

  it('limpia todos los filtros con una sola consulta', () => {
    const f = crear();
    const selects = () => Array.from(f.nativeElement.querySelectorAll('select')) as HTMLSelectElement[];
    expect(texto(f)).not.toContain('Limpiar');
    for (const [i, valor] of ['s2', 'caja', 'u1'].entries()) {
      selects()[i].value = valor;
      selects()[i].dispatchEvent(new Event('change'));
    }
    pulsar(f, 'Por revisar');
    pulsar(f, 'Semana');
    expect(service.listar).toHaveBeenLastCalledWith(
      'n1',
      { periodo: { periodo: 'semana' }, sucursalId: 's2', grupo: 'caja', usuarioId: 'u1', revisar: true },
      '',
    );
    expect(texto(f)).toContain('Limpiar filtros');
    service.listar.mockClear();
    pulsar(f, 'Limpiar');
    expect(service.listar).toHaveBeenCalledExactlyOnceWith(
      'n1',
      { periodo: { periodo: 'hoy' }, sucursalId: '', grupo: '', usuarioId: '', revisar: false },
      '',
    );
    expect(selects().map((select) => select.value)).toEqual(['', '', '']);
    const marcados = Array.from(f.nativeElement.querySelectorAll('[aria-pressed="true"]')) as HTMLElement[];
    expect(marcados.map((boton) => boton.textContent?.trim())).toEqual(['Hoy']);
    expect(texto(f)).not.toContain('Limpiar');
  });

  it('carga más sin perder lo mostrado, aunque falle y se reintente', () => {
    service.listar.mockReturnValueOnce(of({ items: [accion({})], personas: [], siguiente: 'c1' }));
    const f = crear();
    service.listar.mockReturnValueOnce(throwError(() => ({})));
    pulsar(f, 'Cargar más');
    expect(texto(f)).toContain('No fue posible cargar la bitácora');
    expect(texto(f)).toContain('V-000001');
    service.listar.mockReturnValueOnce(of({ items: [accion({ id: '2', referencia: 'V-000002' })], personas: [] }));
    pulsar(f, 'Reintentar');
    expect(service.listar).toHaveBeenLastCalledWith('n1', expect.anything(), 'c1');
    expect(texto(f)).toContain('V-000001');
    expect(texto(f)).toContain('V-000002');
    expect(texto(f)).not.toContain('Cargar más');
  });
});
