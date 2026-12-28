import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { PERMISOS } from '../../contexto/permisos';
import { AuthService } from '../auth/auth.service';
import { VentasService } from '../ventas/ventas.service';
import { HomeComponent } from './home.component';
import { TableroAdministrador, TableroVendedor } from './tablero.models';
import { TableroService } from './tablero.service';

const cifras = { vendido: 0, tickets: 0, promedio: 0 };
const administrador: TableroAdministrador = {
  desde: '2026-12-23T06:00:00Z',
  hasta: '2026-12-23T20:00:00Z',
  actual: cifras,
  anterior: cifras,
  tendencia: [],
  semana: [],
  vendidos: [],
  sin_movimiento: [],
  horas: [],
  personas: [],
  con_caducidades: false,
};
const vendedor: TableroVendedor = { actual: cifras, hoy: [0], promedio: [], dias_promedio: 0, hora: 0 };
const tablero = {
  administrador: vi.fn(() => of(administrador)),
  comprasSugeridas: vi.fn(() => of({ dias: 10, items: [], sin_historial: [] })),
  vendedor: vi.fn(() => of(vendedor)),
};

async function crear(otorgados: string[], alta = 'listo', conNegocio = true) {
  await TestBed.configureTestingModule({
    imports: [HomeComponent],
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: { currentUser: signal({ nombres: 'María' }) } },
      { provide: TableroService, useValue: tablero },
      { provide: VentasService, useValue: { buscar: vi.fn() } },
      {
        provide: ContextoService,
        useValue: {
          negocio: signal(conNegocio ? { id: 'n1', nombre_comercial: 'Empresa THRS', tipo_miembro: 'miembro' } : null),
          sucursal: signal(conNegocio ? { id: 's1', nombre: 'Sucursal Reforma', codigo: 'SUC-001' } : null),
          puede: (codigo: string) => otorgados.includes(codigo),
          puedeVerNegocios: signal(false),
          estadoAlta: signal(alta),
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(HomeComponent);
  fixture.detectChanges();
  return fixture;
}

describe('HomeComponent', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => TestBed.resetTestingModule());

  it('con ventas.ver muestra el tablero del administrador y cambia de periodo', async () => {
    const fixture = await crear([PERMISOS.ventaVer, PERMISOS.ventaRegistrar]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('h1')?.textContent).toMatch(/^Buen(os|as) (días|tardes|noches), María$/);
    expect(el.querySelector('.st-encabezado__contexto')?.textContent).toContain('· Sucursal Reforma');
    expect(el.querySelector('app-tablero-administrador')).not.toBeNull();
    expect(el.querySelector('app-tablero-vendedor')).toBeNull();
    expect(tablero.administrador).toHaveBeenCalledWith('n1', 's1', 'hoy');
    expect(tablero.comprasSugeridas).not.toHaveBeenCalled();

    const periodos = el.querySelectorAll<HTMLButtonElement>('.st-encabezado__acciones .st-segmentado button');
    expect([...periodos].map((b) => b.textContent?.trim())).toEqual(['Hoy', '7 días', '30 días']);
    periodos[2].click();
    fixture.detectChanges();
    expect(tablero.administrador).toHaveBeenLastCalledWith('n1', 's1', '30');
  });

  it('con ventas.registrar sin ventas.ver muestra el tablero del vendedor, sin periodos', async () => {
    const fixture = await crear([PERMISOS.ventaRegistrar]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-tablero-vendedor')).not.toBeNull();
    expect(el.querySelector('app-tablero-administrador')).toBeNull();
    expect(el.querySelector('.st-encabezado__acciones .st-segmentado')).toBeNull();
    expect(tablero.vendedor).toHaveBeenCalledWith('n1', 's1');
    expect(tablero.administrador).not.toHaveBeenCalled();
    const boton = el.querySelector('.st-encabezado__acciones a.boton') as HTMLAnchorElement;
    expect(boton.getAttribute('href')).toBe('/ventas/nueva');
    expect(boton.textContent).toContain('F2');
  });

  it('sin permisos de ventas no consulta tableros ni ofrece «Nueva venta»', async () => {
    const fixture = await crear([PERMISOS.compraVer]);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.st-encabezado__acciones a.boton')).toBeNull();
    expect(el.textContent).toContain('Usa el menú');
    expect(tablero.administrador).not.toHaveBeenCalled();
    expect(tablero.vendedor).not.toHaveBeenCalled();
  });

  it('sin empresa invita a crear el espacio y no consulta tableros', async () => {
    const fixture = await crear([PERMISOS.ventaVer], 'requiere_empresa', false);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Crea tu espacio de trabajo');
    expect(el.querySelector('app-aviso-espacio a')?.getAttribute('href')).toBe('/configuracion-inicial');
    expect(el.querySelector('app-tablero-administrador')).toBeNull();
    expect(tablero.administrador).not.toHaveBeenCalled();
  });

  it('retoma en la sucursal cuando la empresa ya existe', async () => {
    const fixture = await crear([], 'requiere_sucursal', false);
    const aviso = fixture.nativeElement.querySelector('app-aviso-espacio') as HTMLElement;
    expect(aviso.textContent).toContain('Falta tu primera sucursal');
    expect(aviso.querySelector('a')?.textContent).toContain('Crear sucursal');
  });

  it('a un invitado sin sucursal le pide solicitar una asignación, sin asistente', async () => {
    const fixture = await crear([], 'sin_asignacion', false);
    expect(fixture.nativeElement.textContent).toContain('Pide al administrador que te asigne una sucursal');
    expect(fixture.nativeElement.querySelector('a[href="/configuracion-inicial"]')).toBeNull();
  });
});
