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

async function crear(otorgados: string[]) {
  await TestBed.configureTestingModule({
    imports: [SidebarComponent],
    providers: [
      provideRouter([]),
      { provide: LayoutStateService, useValue: { sidebarCollapsed: () => false } },
      {
        provide: ContextoService,
        useValue: {
          puede: (codigo?: string) => !codigo || otorgados.includes(codigo),
          puedeVerNegocios: signal(false),
          negocio: signal(null),
          sucursal: signal(null),
        },
      },
      { provide: VistasService, useValue: { visible: () => true } },
      { provide: PreciosService, useValue: { pending: () => of({ items: [] }), revisionPendientes: () => 0 } },
      { provide: ComprasService, useValue: { revisionPendientes: () => 0 } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(SidebarComponent);
  fixture.detectChanges();
  return fixture;
}

describe('SidebarComponent', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('muestra «Nueva venta» con F2 arriba del menú a quien puede vender', async () => {
    const fixture = await crear(['ventas.registrar']);
    const nav = fixture.nativeElement.querySelector('nav') as HTMLElement;
    const boton = nav.firstElementChild as HTMLAnchorElement;
    expect(boton.classList).toContain('nueva-venta');
    expect(boton.getAttribute('href')).toBe('/ventas/nueva');
    expect(boton.getAttribute('aria-keyshortcuts')).toBe('F2');
    expect(boton.textContent).toContain('F2');
  });

  it('sin permiso de vender no muestra el botón', async () => {
    const fixture = await crear([]);
    expect(fixture.nativeElement.querySelector('.nueva-venta')).toBeNull();
  });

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
});
