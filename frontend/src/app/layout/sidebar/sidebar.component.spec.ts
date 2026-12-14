import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { PERMISOS } from '../../contexto/permisos';
import { VistasService } from '../../contexto/vistas.service';
import { ComprasService } from '../../features/compras/compras.service';
import { PreciosService } from '../../features/precios/precios.service';
import { LayoutStateService } from '../layout-state.service';
import { SidebarComponent } from './sidebar.component';

it('actualiza el conteo de la sucursal activa y respeta el permiso de precios', async () => {
  const sucursal = signal({ id: 'primera' });
  const verPrecios = signal(true);
  const revision = signal(0);
  const primera = new Subject<{ items: unknown[] }>();
  const pending = vi.fn((_negocio: string, id: string) =>
    id === 'primera' ? primera : of({ items: Array(revision() ? 0 : 2) }),
  );
  TestBed.configureTestingModule({
    imports: [SidebarComponent],
    providers: [
      provideRouter([]),
      { provide: LayoutStateService, useValue: { sidebarCollapsed: () => false } },
      { provide: VistasService, useValue: { visible: () => true } },
      { provide: ContextoService, useValue: {
        negocio: () => ({ id: 'negocio' }), sucursal, puedeVerNegocios: () => false,
        puede: (permiso: string) => permiso !== PERMISOS.precioVer || verPrecios(),
      } },
      { provide: PreciosService, useValue: { pending, revisionPendientes: revision } },
      { provide: ComprasService, useValue: { revisionPendientes: () => 0 } },
    ],
  });
  const fixture = TestBed.createComponent(SidebarComponent);
  const conteo = () => fixture.nativeElement.querySelector('.navigation-count')?.textContent;
  TestBed.tick();
  sucursal.set({ id: 'segunda' });
  await fixture.whenStable();
  primera.next({ items: [1] });
  expect(conteo()).toBe('2');
  expect(pending).toHaveBeenCalledWith('negocio', 'segunda');
  revision.set(1);
  await fixture.whenStable();
  expect(conteo()).toBeUndefined();
  verPrecios.set(false);
  sucursal.set({ id: 'privada' });
  await fixture.whenStable();
  expect(pending).not.toHaveBeenCalledWith('negocio', 'privada');
  expect(fixture.nativeElement.querySelector('a[href="/precios/validaciones"]')).toBeNull();
});
