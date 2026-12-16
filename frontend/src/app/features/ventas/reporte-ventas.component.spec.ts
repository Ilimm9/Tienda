import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { FeedbackService } from '../../shared/feedback/feedback.service';
import { PeriodoComponent } from '../../shared/ui/periodo/periodo.component';
import { ReporteVentasComponent } from './reporte-ventas.component';
import { ReporteVentas, TotalesReporte } from './ventas.models';
import { VentasService } from './ventas.service';

const totales: TotalesReporte = {
  tickets: 2,
  piezas: 5,
  vendido: 300,
  efectivo: 300,
  tarjeta: 0,
  transferencia: 0,
  promedio: 150,
  cancelaciones: 1,
};

describe('ReporteVentasComponent', () => {
  const feedback = { error: vi.fn() };
  let service: Record<string, ReturnType<typeof vi.fn>>;

  async function crear(utilidad?: number): Promise<ComponentFixture<ReporteVentasComponent>> {
    TestBed.resetTestingModule();
    feedback.error.mockClear();
    const reporte: ReporteVentas = {
      desde: '2026-12-15T06:00:00Z',
      hasta: '2026-12-16T06:00:00Z',
      totales: { ...totales, utilidad },
      personas: [
        {
          ...totales,
          utilidad,
          usuario_id: 'ana',
          nombre: 'Ana',
          productos: [{ producto_negocio_id: 'p1', nombre: 'Refresco', cantidad: 5, vendido: 300, utilidad }],
        },
      ],
    };
    service = {
      reporte: vi.fn(() => of(reporte)),
      exportarReporte: vi.fn(() => throwError(() => new Error('sin red'))),
    };
    await TestBed.configureTestingModule({
      imports: [ReporteVentasComponent],
      providers: [
        provideRouter([]),
        { provide: VentasService, useValue: service },
        { provide: FeedbackService, useValue: feedback },
        {
          provide: ContextoService,
          useValue: {
            negocio: signal({
              id: 'n1',
              sucursales: [
                { id: 's1', nombre: 'Centro' },
                { id: 's2', nombre: 'Norte' },
              ],
            }),
            sucursal: signal({ id: 's1', nombre: 'Centro' }),
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(ReporteVentasComponent);
    fixture.detectChanges();
    return fixture;
  }

  const texto = (f: ComponentFixture<ReporteVentasComponent>) => (f.nativeElement as HTMLElement).textContent ?? '';
  function pulsar(f: ComponentFixture<ReporteVentasComponent>, etiqueta: string): void {
    const botones = Array.from(f.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
    botones.find((boton) => boton.textContent?.trim() === etiqueta)!.click();
    f.detectChanges();
  }
  function poner(campo: HTMLInputElement | HTMLSelectElement, valor: string): void {
    campo.value = valor;
    campo.dispatchEvent(new Event('change'));
  }

  it('abre a una persona para ver sus productos y sin permiso no muestra utilidad', async () => {
    const f = await crear();
    expect(service['reporte']).toHaveBeenCalledWith('n1', 's1', { periodo: 'hoy' });
    expect(texto(f)).not.toContain('Refresco');
    pulsar(f, 'Ana');
    expect(texto(f)).toContain('Refresco');
    expect(texto(f)).not.toContain('Utilidad');
  });

  it('muestra la utilidad cuando la API la envía', async () => {
    expect(texto(await crear(120))).toContain('$120.00');
  });

  it('consulta todas las sucursales y solo fechas completas', async () => {
    const f = await crear();
    poner(f.nativeElement.querySelector('select'), '');
    f.detectChanges();
    expect(service['reporte']).toHaveBeenLastCalledWith('n1', '', { periodo: 'hoy' });
    service['reporte'].mockClear();
    const periodo = f.debugElement.query(By.directive(PeriodoComponent)).componentInstance as PeriodoComponent;
    periodo.alElegirFechas([new Date(2026, 11, 10), null]);
    f.detectChanges();
    expect(service['reporte']).not.toHaveBeenCalled();
    periodo.alElegirFechas([new Date(2026, 11, 10), new Date(2026, 11, 12)]);
    f.detectChanges();
    expect(service['reporte']).toHaveBeenCalledWith('n1', '', { desde: '2026-12-10', hasta: '2026-12-12' });
  });

  it('avisa si la descarga falla y permite reintentar', async () => {
    const f = await crear();
    pulsar(f, 'Descargar Excel');
    expect(service['exportarReporte']).toHaveBeenCalledWith('n1', 's1', { periodo: 'hoy' });
    expect(feedback.error).toHaveBeenCalled();
    expect(f.componentInstance.descargando()).toBe(false);
  });

  it('muestra los kilos aparte de las piezas', async () => {
    const f = await crear();
    const reporte = f.componentInstance.reporte()!;
    const granel = { ...reporte.totales, kilos: 3.2, litros: 0 };
    f.componentInstance.reporte.set({
      ...reporte,
      totales: granel,
      personas: [
        {
          ...reporte.personas[0],
          ...granel,
          productos: [{ producto_negocio_id: 'j', nombre: 'Jitomate', venta_por: 'KILO', cantidad: 3.2, vendido: 102.4 }],
        },
      ],
    });
    f.detectChanges();
    pulsar(f, 'Ana');
    expect(texto(f)).toContain('A granel: 3.200 kg');
    expect(texto(f)).not.toContain('0.000 L');
    expect(f.nativeElement.querySelector('.detalle')?.textContent).toContain('3.200 kg');
  });
});
