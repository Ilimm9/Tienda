import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { Caja } from './caja.models';
import { CajaService } from './caja.service';
import { CajasComponent } from './cajas.component';

const caja: Caja = {
  id: 'c1',
  sucursal_id: 's1',
  nombre: 'Caja 1',
  fondo_sugerido: 500,
  activa: true,
  usuarios: ['ana', 'quien-se-fue'],
  abierta: true,
};

describe('CajasComponent', () => {
  let service: Record<string, ReturnType<typeof vi.fn>>;

  async function crear(): Promise<ComponentFixture<CajasComponent>> {
    TestBed.resetTestingModule();
    const personas = [
      { id: 'ana', nombre: 'Ana' },
      { id: 'beto', nombre: 'Beto' },
    ];
    service = {
      cajas: vi.fn(() => of({ items: [caja], personas })),
      crear: vi.fn(() => of(caja)),
      actualizar: vi.fn(() => of(caja)),
    };
    await TestBed.configureTestingModule({
      imports: [CajasComponent],
      providers: [
        provideRouter([]),
        { provide: CajaService, useValue: service },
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
    const fixture = TestBed.createComponent(CajasComponent);
    fixture.detectChanges();
    return fixture;
  }

  const texto = (f: ComponentFixture<CajasComponent>) => (f.nativeElement as HTMLElement).textContent ?? '';
  function pulsar(f: ComponentFixture<CajasComponent>, etiqueta: string): void {
    const botones = Array.from(f.nativeElement.querySelectorAll('button')) as HTMLButtonElement[];
    botones.find((boton) => boton.textContent?.trim() === etiqueta)!.click();
    f.detectChanges();
  }

  it('muestra sucursal, personas, fondo y estado', async () => {
    const f = await crear();
    for (const dato of ['Caja 1', 'Centro', 'Ana', '$500.00', 'Abierta']) expect(texto(f)).toContain(dato);
  });

  it('agrega una caja en otra sucursal', async () => {
    const f = await crear();
    pulsar(f, 'Agregar caja');
    const sucursal = f.nativeElement.querySelector('app-modal select') as HTMLSelectElement;
    sucursal.value = 's2';
    sucursal.dispatchEvent(new Event('change'));
    f.detectChanges();
    pulsar(f, 'Guardar caja');
    expect(service['crear']).toHaveBeenCalledWith('n1', {
      nombre: 'Caja 2',
      fondo_sugerido: '0.00',
      usuarios: [],
      sucursal_id: 's2',
    });
    expect(f.nativeElement.querySelector('app-modal')).toBeNull();
  });

  it('al editar asigna personas, retira a quien ya no está y no deja desactivar una abierta', async () => {
    const f = await crear();
    pulsar(f, 'Editar');
    const casillas = Array.from(
      f.nativeElement.querySelectorAll('app-modal input[type="checkbox"]'),
    ) as HTMLInputElement[];
    expect(casillas.map((casilla) => casilla.checked)).toEqual([true, false, true]);
    expect(casillas[2].disabled).toBe(true);
    casillas[1].click();
    f.detectChanges();
    pulsar(f, 'Guardar caja');
    expect(service['actualizar']).toHaveBeenCalledWith('n1', 'c1', {
      nombre: 'Caja 1',
      fondo_sugerido: '500.00',
      usuarios: ['ana', 'beto'],
      activa: true,
    });
  });

  it('si el nombre ya existe conserva la ventana y explica el error', async () => {
    const f = await crear();
    service['crear'].mockReturnValue(
      throwError(() => new HttpErrorResponse({ status: 409, error: { mensaje: 'Ya hay una caja con ese nombre' } })),
    );
    pulsar(f, 'Agregar caja');
    pulsar(f, 'Guardar caja');
    expect(f.nativeElement.querySelector('app-modal [role="alert"]').textContent).toContain('Ya hay una caja');
  });
});
