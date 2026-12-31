import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { ArchivosService } from '../../shared/archivos/archivos.service';
import { CompraComprobantesComponent } from './compra-comprobantes.component';
import { ComprasService } from './compras.service';

describe('CompraComprobantesComponent', () => {
  const quitarComprobante = vi.fn((..._ids: string[]) => of(undefined));
  const crear = (permiso: boolean, estado = 'ACTIVA', cuantos = 1) => {
    TestBed.configureTestingModule({
      providers: [
        { provide: ContextoService, useValue: { negocio: signal({ id: 'negocio' }), puede: () => permiso } },
        { provide: ArchivosService, useValue: { disponibles: () => of({ comprobantes: true, imagenes: false }) } },
        { provide: ComprasService, useValue: { quitarComprobante } },
      ],
    });
    const fixture = TestBed.createComponent(CompraComprobantesComponent);
    const comprobantes = Array.from({ length: cuantos }, (_, i) => ({ id: `archivo-${i}`, tipo: 'image/webp', creado_en: '2026-12-30T12:00:00Z' }));
    fixture.componentRef.setInput('compra', { id: 'compra', estado, comprobantes });
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const pulsar = (texto: string) => {
      [...el.querySelectorAll('button')].find((b) => b.textContent!.trim().startsWith(texto))!.click();
      fixture.detectChanges();
    };
    return { fixture, el, pulsar };
  };
  beforeEach(() => vi.clearAllMocks());

  it('pregunta en el renglón antes de quitar', () => {
    const { fixture, el, pulsar } = crear(true);
    const cambio = vi.fn();
    fixture.componentInstance.cambio.subscribe(cambio);
    pulsar('Quitar');
    expect(el.querySelector('[role=group]')!.textContent).toContain('¿Quitarlo');
    pulsar('Conservar');
    expect(quitarComprobante).not.toHaveBeenCalled();
    pulsar('Quitar');
    pulsar('Quitar');
    expect(quitarComprobante).toHaveBeenCalledWith('negocio', 'compra', 'archivo-0');
    expect(cambio).toHaveBeenCalled();
  });

  it('explica la falla sin cerrar la pregunta', () => {
    quitarComprobante.mockReturnValueOnce(throwError(() => ({ error: { mensaje: 'Sin permiso' } })) as never);
    const { el, pulsar } = crear(true);
    pulsar('Quitar');
    pulsar('Quitar');
    expect(el.querySelector('[role=alert]')!.textContent).toContain('Sin permiso');
  });

  it('sin permiso o suspendida solo se consulta', () => {
    for (const [permiso, estado] of [[false, 'ACTIVA'], [true, 'SUSPENDIDA']] as const) {
      const { el } = crear(permiso, estado);
      expect(el.querySelector('a')!.getAttribute('target')).toBe('_blank');
      expect(el.querySelector('button')).toBeNull();
      TestBed.resetTestingModule();
    }
  });

  it('con cinco no acepta otro', () => {
    const { fixture } = crear(true, 'ACTIVA', 5);
    fixture.componentInstance.agregar([new File(['x'], 'x.pdf', { type: 'application/pdf' })]);
    expect(fixture.componentInstance.cola.elementos()).toEqual([]);
    expect(fixture.componentInstance.error()).toContain('Hasta 5');
  });
});
