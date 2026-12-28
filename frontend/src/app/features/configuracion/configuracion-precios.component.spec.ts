import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { VistasService } from '../../contexto/vistas.service';
import { REGLA_INICIAL } from '../precios/precio-sugerido';
import { PreciosService } from '../precios/precios.service';
import { ConfiguracionComponent } from './configuracion.component';

describe('Configuración > Precios', () => {
  const service = { regla: vi.fn(), guardarRegla: vi.fn() };
  const sucursal = signal({ id: 's-1', nombre: 'Oaxaca' });

  function crear(tipo_miembro = 'propietario') {
    sucursal.set({ id: 's-1', nombre: 'Oaxaca' });
    service.regla.mockReset().mockReturnValue(of(REGLA_INICIAL));
    service.guardarRegla.mockReset().mockImplementation((_n, _s, regla) => of(regla));
    TestBed.configureTestingModule({
      imports: [ConfiguracionComponent],
      providers: [
        { provide: PreciosService, useValue: service },
        { provide: VistasService, useValue: { asegurar: () => of(undefined), ocultas: signal(new Set()), guardar: vi.fn() } },
        { provide: ContextoService, useValue: { puede: () => true, negocio: signal({ id: 'n-1', nombre_comercial: 'Empresa THRS', tipo_miembro }), sucursal } },
      ],
    });
    const fixture = TestBed.createComponent(ConfiguracionComponent);
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    return {
      fixture,
      root,
      boton: (texto: string) => [...root.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === texto)!,
      escribir: (selector: string, valor: string) => {
        const campo = root.querySelector<HTMLInputElement>(selector)!;
        campo.value = valor;
        campo.dispatchEvent(new Event('input'));
        fixture.detectChanges();
      },
    };
  }

  it('abre en Precios y conserva Catálogo en la otra pestaña', () => {
    const { root, boton, fixture } = crear();
    const paneles = root.querySelectorAll<HTMLElement>('[role=tabpanel]');
    expect(root.textContent).toContain('Empresa THRS');
    expect([paneles[0].hidden, paneles[1].hidden]).toEqual([false, true]);
    boton('Catálogo').click();
    fixture.detectChanges();
    expect([paneles[0].hidden, paneles[1].hidden]).toEqual([true, false]);
    expect(paneles[1].textContent).toContain('Unidades de medida');
  });

  it('quien no es propietario solo ve Precios', () => {
    const { root } = crear('empleado');
    expect([...root.querySelectorAll('[role=tab]')].map((t) => t.textContent?.trim())).toEqual(['Precios']);
  });

  it('«Pruébalo» sugiere 19 en pesos y 20 en porcentaje al momento', () => {
    const { root, fixture } = crear();
    const sugerido = () => root.querySelector('.precios-config-sugerido strong')!.textContent;
    expect(sugerido()).toBe('$19.00');
    expect(root.textContent).toContain('El costo subió $0.86 (5.9 %)');
    expect(root.textContent).toContain('En el ejemplo sugiere $20.00');
    root.querySelectorAll<HTMLInputElement>('[name=config-conservar]')[1].click();
    fixture.detectChanges();
    expect(sugerido()).toBe('$20.00');
  });

  it('guarda para la sucursal activa y avisa', () => {
    const { root, boton, escribir, fixture } = crear();
    expect(boton('Guardar cambios').disabled).toBe(true);
    escribir('#config-inicial', '');
    expect(boton('Guardar cambios').disabled).toBe(true);
    escribir('#config-inicial', '0');
    escribir('#config-aviso', '5.5');
    root.querySelectorAll<HTMLInputElement>('[name=config-redondeo]')[1].click();
    fixture.detectChanges();
    boton('Guardar cambios').click();
    fixture.detectChanges();
    expect(service.guardarRegla).toHaveBeenCalledWith('n-1', 's-1', { conservar: 'PESOS', redondeo: 'CINCUENTA', margen_inicial: 0, aviso_costo: 0.055 });
    expect(root.querySelector('[role=status]')?.textContent).toContain('Cambios guardados');
    expect(boton('Guardar cambios').disabled).toBe(true);
  });

  it('muestra el error al guardar y recarga al cambiar de sucursal', () => {
    const { root, boton, escribir, fixture } = crear();
    service.guardarRegla.mockReturnValueOnce(throwError(() => ({ error: { mensaje: 'sin permiso' } })));
    escribir('#config-aviso', '20');
    boton('Guardar cambios').click();
    fixture.detectChanges();
    expect(root.querySelector('[role=alert]')?.textContent).toContain('sin permiso');
    sucursal.set({ id: 's-2', nombre: 'Valle' });
    fixture.detectChanges();
    expect(service.regla).toHaveBeenLastCalledWith('n-1', 's-2');
    expect(root.querySelector<HTMLInputElement>('#config-aviso')!.value).toBe('15');
    expect(root.textContent).toContain('Solo para la sucursal Valle.');
  });
});
