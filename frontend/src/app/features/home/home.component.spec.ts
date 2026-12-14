import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { PurchaseRow } from '../compras/compras.models';
import { ComprasService } from '../compras/compras.service';
import { AuthService } from '../auth/auth.service';
import { PERMISOS } from '../../contexto/permisos';
import { ProductosService } from '../productos/productos.service';
import { HomeComponent, agruparCompras, contarCategorias } from './home.component';

const lista = (total: number) => of({ items: [], total });
const productos = { listByBusiness: vi.fn(() => lista(0)) };
const compras = { list: vi.fn((): ReturnType<ComprasService['list']> => lista(0)) };

async function crear(
  otorgados: string[],
  verNegocios = true,
  alta = 'listo',
  tipo: 'propietario' | 'miembro' | null = null,
) {
  await TestBed.configureTestingModule({
    imports: [HomeComponent],
    providers: [
      provideRouter([]),
      { provide: ProductosService, useValue: productos },
      { provide: AuthService, useValue: { currentUser: signal({ nombres: 'María' }) } },
      { provide: ComprasService, useValue: compras },
      {
        provide: ContextoService,
        useValue: {
          negocio: signal(tipo ? { id: 'n1', nombre_comercial: 'Empresa THRS', tipo_miembro: tipo } : null),
          sucursal: signal(tipo ? { id: 's1', nombre: 'Sucursal Reforma', codigo: 'SUC-001' } : null),
          puede: (codigo: string) => otorgados.includes(codigo),
          puedeVerNegocios: signal(verNegocios),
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

  it('agrupa siete días de calendario y separa la semana anterior', () => {
    const compra = (fecha_recepcion: string, estado = 'ACTIVA') => ({
      fecha_recepcion,
      estado,
      total: 10.5,
      piezas: 2,
      costos_pendientes: 1,
    });
    const resumen = agruparCompras(
      [
        compra('2026-12-06'),
        compra('2026-12-06T19:00:00-06:00'),
        compra('2026-12-07'),
        compra('2026-12-13T23:59:59'),
        compra('2026-12-14'),
        compra('2026-11-29'),
        compra('2026-12-13', 'SUSPENDIDA'),
      ],
      new Date('2026-12-13T12:00:00Z'),
    );
    expect(resumen.dias.map((d) => d.valor)).toEqual([10.5, 0, 0, 0, 0, 0, 10.5]);
    expect(resumen.dias[0]).toEqual({ etiqueta: 'Lun', valor: 10.5, piezas: 2, costos: 1 });
    expect(resumen.anterior).toBe(21);
    expect(resumen.cantidad).toBe(2);
  });

  it('toma hoy en la zona de la tienda aunque en UTC ya sea el día siguiente', () => {
    // 19:50 del domingo 13 en Ciudad de México = 01:50 del lunes 14 en UTC.
    const resumen = agruparCompras(
      [{ fecha_recepcion: '2026-12-13T00:00:00Z', estado: 'ACTIVA', total: 5, piezas: 1, costos_pendientes: 0 }],
      new Date('2026-12-14T01:50:00Z'),
    );
    expect(resumen.dias.map((d) => d.etiqueta)).toEqual(['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']);
    expect(resumen.dias[6].valor).toBe(5);
  });

  it('con ventas.registrar ofrece «Nueva venta» en el encabezado', async () => {
    const fixture = await crear(['ventas.registrar'], false, 'listo', 'miembro');
    const boton = fixture.nativeElement.querySelector('.st-encabezado__acciones a.boton') as HTMLAnchorElement;
    expect(boton.getAttribute('href')).toBe('/ventas/nueva');
    expect(boton.textContent).toContain('Nueva venta');
    expect(boton.textContent).toContain('F2');
  });

  it('sin ventas.registrar no muestra «Nueva venta»', async () => {
    const fixture = await crear([], false, 'listo', 'miembro');
    expect(fixture.nativeElement.querySelector('.st-encabezado__acciones a.boton')).toBeNull();
  });

  it('agrupa el catálogo en las tres categorías principales y Otras', () => {
    const productos = [null, 'A', 'B', null, 'C', 'D', 'A', 'B', null].map((categoria) => ({ categoria }));
    expect(contarCategorias(productos)).toEqual([
      { nombre: 'Sin categoría', valor: 3 },
      { nombre: 'A', valor: 2 },
      { nombre: 'B', valor: 2 },
      { nombre: 'Otras', valor: 2 },
    ]);
  });

  it('muestra las gráficas vacías y consulta las listas permitidas para un miembro', async () => {
    const fixture = await crear([PERMISOS.compraVer, PERMISOS.catalogoVer], true, 'listo', 'miembro');
    const el = fixture.nativeElement;
    expect(el.querySelector('h1').textContent).toContain('Buenos días, María');
    expect(compras.list).toHaveBeenCalledWith('n1', 's1');
    expect(productos.listByBusiness).toHaveBeenCalledWith('n1', 's1');
    expect(el.textContent).toContain('Sin compras esta semana');
    expect(el.textContent).toContain('Aún no hay productos');
    expect(el.querySelectorAll('app-tendencia svg[aria-hidden=true]')).toHaveLength(3);
    expect(el.querySelector('.importe').textContent).toBe('$0.00');
    expect(el.querySelector('.variacion')).toBeNull();
    el.querySelectorAll('.st-segmentado button')[0].click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Sin ventas todavía');
    expect(el.querySelector('a[href="/precios/validaciones"]')).toBeNull();
  });

  it('respeta los permisos de cada consulta y del enlace', async () => {
    const fixture = await crear([PERMISOS.precioVer], true, 'listo', 'miembro');
    expect(compras.list).not.toHaveBeenCalled();
    expect(productos.listByBusiness).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('a[href="/precios/validaciones"]')).toBeTruthy();
  });

  it('conserva los indicadores y la comparación cuando falla el catálogo', async () => {
    productos.listByBusiness.mockReturnValueOnce(throwError(() => new Error('catálogo')));
    const dia = (dias: number) =>
      new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City' }).format(
        new Date(Date.now() - dias * 86_400_000),
      );
    compras.list.mockReturnValueOnce(
      of({
        total: 2,
        items: [
          { fecha_recepcion: dia(0), estado: 'ACTIVA', total: 15, piezas: 4, costos_pendientes: 1 },
          { fecha_recepcion: dia(7), estado: 'ACTIVA', total: 10 },
        ] as PurchaseRow[],
      }),
    );
    const fixture = await crear([PERMISOS.compraVer, PERMISOS.catalogoVer], true, 'listo', 'miembro');
    expect(fixture.nativeElement.textContent).toContain('+50.0 % contra la semana pasada');
    expect(fixture.nativeElement.textContent).toContain('Aún no hay productos');
    expect(fixture.componentInstance.indicadores().map((i) => i.cifra)).toEqual(['$15.00', '4', '1']);
  });

  it('sin empresa muestra el panel en cero e invita a crear el espacio', async () => {
    const fixture = await crear([], true, 'requiere_empresa');
    const el = fixture.nativeElement as HTMLElement;

    expect(el.textContent).toContain('Crea tu espacio de trabajo');
    expect(el.querySelector('app-barras-3d')).not.toBeNull();
    expect(fixture.componentInstance.indicadores().map((i) => i.cifra)).toEqual(['$0.00', '0', '0']);
    expect(el.querySelector('app-aviso-espacio a')?.getAttribute('href')).toBe('/configuracion-inicial');
    expect(productos.listByBusiness).not.toHaveBeenCalled();
    expect(compras.list).not.toHaveBeenCalled();
  });

  it('retoma en la sucursal cuando la empresa ya existe', async () => {
    const fixture = await crear([], true, 'requiere_sucursal');
    const aviso = fixture.nativeElement.querySelector('app-aviso-espacio') as HTMLElement;

    expect(aviso.textContent).toContain('Falta tu primera sucursal');
    expect(aviso.querySelector('a')?.textContent).toContain('Crear sucursal');
  });

  it('a un invitado sin sucursal le pide solicitar una asignación, sin asistente', async () => {
    const fixture = await crear([], false, 'sin_asignacion');

    expect(fixture.nativeElement.textContent).toContain('Pide al administrador que te asigne una sucursal');
    expect(fixture.nativeElement.querySelector('a[href="/configuracion-inicial"]')).toBeNull();
  });

  it('con el alta lista no muestra el aviso', async () => {
    const fixture = await crear([]);

    expect(fixture.nativeElement.querySelector('app-aviso-espacio')).toBeNull();
  });
});
