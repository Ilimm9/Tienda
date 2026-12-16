import '@angular/common/locales/global/es-MX';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { FeedbackService } from '../../shared/feedback/feedback.service';
import { CajaComponent } from './caja.component';
import { CajasAbiertas, SesionCaja } from './caja.models';
import { CajaService } from './caja.service';

const basica: SesionCaja = {
  id: 's1',
  caja_id: 'c1',
  caja: 'Caja 1',
  sucursal_id: 'suc1',
  estado: 'ABIERTA',
  abierta_en: '2026-12-15T15:00:00Z',
  abierta_por: 'Laura',
};
const completa: SesionCaja = {
  ...basica,
  fondo: 500,
  ventas_efectivo: 2300,
  entradas: 0,
  salidas: 1000,
  esperado: 1800,
};

describe('CajaComponent', () => {
  const feedback = { success: vi.fn(), error: vi.fn(), confirmDanger: vi.fn() };
  let service: Record<string, ReturnType<typeof vi.fn>>;

  async function crear(administra: boolean, abiertas: CajasAbiertas): Promise<ComponentFixture<CajaComponent>> {
    TestBed.resetTestingModule();
    feedback.success.mockClear();
    const cerrada = { ...completa, estado: 'CERRADA' as const, contado: 1780, diferencia: -20 };
    service = {
      abiertas: vi.fn(() => of(abiertas)),
      cajas: vi.fn(() => of({ items: [], personas: [] })),
      cortes: vi.fn(() => of({ items: [cerrada] })),
      abrir: vi.fn(() => of(completa)),
      abrirCajon: vi.fn(() => of(null)),
      cerrar: vi.fn(() => of(administra ? cerrada : basica)),
    };
    await TestBed.configureTestingModule({
      imports: [CajaComponent],
      providers: [
        provideRouter([]),
        { provide: CajaService, useValue: service },
        { provide: FeedbackService, useValue: feedback },
        {
          provide: ContextoService,
          useValue: {
            puede: () => administra,
            negocio: signal({ id: 'n1', nombre_comercial: 'Tienda' }),
            sucursal: signal({ id: 'suc1', nombre: 'Centro' }),
          },
        },
      ],
    }).compileComponents();
    const fixture = TestBed.createComponent(CajaComponent);
    fixture.detectChanges();
    return fixture;
  }

  const texto = (f: ComponentFixture<CajaComponent>) => (f.nativeElement as HTMLElement).textContent ?? '';
  function pulsar(f: ComponentFixture<CajaComponent>, etiqueta: string): void {
    const botones = Array.from(f.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
    botones.filter((boton) => boton.textContent?.trim() === etiqueta).at(-1)!.click();
    f.detectChanges();
  }
  function escribir(f: ComponentFixture<CajaComponent>, posicion: number, valor: string): void {
    const campo = f.nativeElement.querySelectorAll('app-modal input')[posicion] as HTMLInputElement;
    campo.value = valor;
    campo.dispatchEvent(new Event('input'));
    f.detectChanges();
  }

  it('quien administra ve lo que debería haber, lo que sobra del fondo y los cortes', async () => {
    const f = await crear(true, { items: [completa], sin_caja: { ventas: 2, efectivo: 90 } });
    expect(texto(f)).toContain('$1,800.00');
    expect(texto(f)).toContain('$1,300.00 sobre el fondo');
    expect(texto(f)).toContain('Faltan $20.00');
    expect(texto(f)).toContain('hoy se cobraron $90.00');
    pulsar(f, 'Contar y cerrar');
    escribir(f, 0, '1780');
    pulsar(f, 'Cerrar caja');
    expect(service['cerrar']).toHaveBeenCalledWith('n1', 's1', '1780.00', '');
    expect(feedback.success).toHaveBeenCalledWith('Caja 1 cerrada', 'Faltan $20.00');
  });

  it('el cajero cuenta sin ver importes ni cortes', async () => {
    const f = await crear(false, { items: [basica] });
    expect(texto(f)).not.toContain('$');
    expect(texto(f)).not.toContain('Cortes');
    expect(texto(f)).not.toContain('Retiro');
    expect(service['cajas']).not.toHaveBeenCalled();
    expect(service['cortes']).not.toHaveBeenCalled();
    pulsar(f, 'Contar y cerrar');
    escribir(f, 0, '1780');
    pulsar(f, 'Cerrar caja');
    expect(feedback.success).toHaveBeenCalledWith('Caja 1 cerrada', 'Tu conteo quedó guardado.');
  });

  it('la primera caja se abre al dejar el fondo, sin configurar nada', async () => {
    const f = await crear(true, { items: [] });
    pulsar(f, 'Dejar fondo y abrir');
    escribir(f, 0, '500');
    pulsar(f, 'Abrir caja');
    expect(service['abrir']).toHaveBeenCalledWith('n1', 'suc1', undefined, '500.00');
  });

  it('abrir el cajón sin venta exige motivo e imprime el comprobante', async () => {
    const imprimir = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const f = await crear(false, { items: [basica] });
    pulsar(f, 'Abrir cajón');
    pulsar(f, 'Abrir cajón');
    expect(service['abrirCajon']).not.toHaveBeenCalled();
    escribir(f, 0, 'Dar cambio');
    pulsar(f, 'Abrir cajón');
    expect(service['abrirCajon']).toHaveBeenCalledWith('n1', 's1', 'Dar cambio');
    expect(f.nativeElement.querySelector('.ticket-imprimible').textContent).toContain('Dar cambio');
    await new Promise((resolver) => setTimeout(resolver, 5));
    expect(imprimir).toHaveBeenCalledTimes(1);
    imprimir.mockRestore();
  });
});
