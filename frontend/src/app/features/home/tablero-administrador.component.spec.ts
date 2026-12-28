import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { PERMISOS } from '../../contexto/permisos';
import { ESTADO_COMPRA_PREPARADA } from '../compras/compras.models';
import { TableroAdministradorComponent } from './tablero-administrador.component';
import { ComprasSugeridas, TableroAdministrador } from './tablero.models';
import { TableroService } from './tablero.service';

const datos: TableroAdministrador = {
  desde: '2026-12-23T06:00:00Z',
  hasta: '2026-12-23T20:30:00Z',
  actual: { vendido: 1100, tickets: 10, promedio: 110, utilidad: 300 },
  anterior: { vendido: 1000, tickets: 10, promedio: 100, utilidad: 300 },
  tendencia: [
    { inicio: '2026-12-23T15:00:00Z', vendido: 500, tickets: 5, utilidad: 100 },
    { inicio: '2026-12-23T16:00:00Z', vendido: 600, tickets: 5, utilidad: 200 },
  ],
  semana: [
    { fecha: '2026-12-17', ventas: 100, compras: 50 },
    { fecha: '2026-12-23', ventas: 1100, compras: 0 },
  ],
  vendidos: [{ producto_negocio_id: 'p1', nombre: 'Leche', venta_por: 'PIEZA', cantidad: 20, importe: 600 }],
  ganancia: [{ producto_negocio_id: 'p1', nombre: 'Leche', venta_por: 'PIEZA', cantidad: 20, importe: 120 }],
  sin_movimiento: [{ producto_negocio_id: 'p9', nombre: 'Atún', venta_por: 'PIEZA', existencia: 12, valor: 240 }],
  horas: [{ dia: 3, hora: 13, promedio: 450 }],
  personas: [{ usuario_id: 'u1', nombre: 'Ana', tickets: 10, vendido: 1100 }],
  mermas: { registros: 2, perdido: 35, mayor: { producto: 'Jamón', venta_por: 'KILO', cantidad: 0.35 } },
  faltante: { caja: 'Caja 1', persona: 'Ana', diferencia: -50, cerrada_en: '2026-12-22T23:00:00Z' },
  cajas: [{ caja: 'Caja 2', persona: 'Luis', abierta_en: '2026-12-23T14:02:00Z', esperado: 1500 }],
  costos_por_validar: 3,
  con_caducidades: true,
  lotes: [
    { id: 'l1', producto: 'Yogur', venta_por: 'PIEZA', recibido: 24, caducidad: '2026-12-25', dias: 2 },
    { id: 'l2', producto: 'Queso', numero_lote: 'A7', venta_por: 'KILO', recibido: 3, caducidad: '2027-01-15', dias: 23 },
  ],
};

const sugeridas: ComprasSugeridas = {
  dias: 10,
  items: [
    { producto_negocio_id: 'p1', nombre: 'Leche', venta_por: 'PIEZA', existencia: 0, venta_diaria: 7, dias_restantes: 0, comprar: 70, proveedor_id: 'v1', proveedor: 'Lala', costo: 20 },
    { producto_negocio_id: 'p2', nombre: 'Jamón', venta_por: 'KILO', existencia: 1.2, venta_diaria: 0.795, dias_restantes: 1.5, comprar: 6.75, proveedor_id: 'v2', proveedor: 'Sigma', costo: 150 },
    { producto_negocio_id: 'p3', nombre: 'Pan', venta_por: 'PIEZA', existencia: 4, venta_diaria: 2.5, dias_restantes: 1.6, comprar: 21 },
  ],
  sin_historial: [{ producto_negocio_id: 'p4', nombre: 'Café', dias: 3 }],
};

const servicio = {
  administrador: vi.fn(() => of(datos)),
  comprasSugeridas: vi.fn(() => of(sugeridas)),
};

async function crear(otorgados: string[]) {
  await TestBed.configureTestingModule({
    imports: [TableroAdministradorComponent],
    providers: [
      provideRouter([]),
      { provide: TableroService, useValue: servicio },
      {
        provide: ContextoService,
        useValue: {
          negocio: signal({ id: 'n1' }),
          sucursal: signal({ id: 's1' }),
          puede: (codigo: string) => otorgados.includes(codigo),
        },
      },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(TableroAdministradorComponent);
  fixture.componentRef.setInput('periodo', 'hoy');
  fixture.detectChanges();
  return fixture;
}

const texto = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

describe('TableroAdministradorComponent', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => TestBed.resetTestingModule());

  it('muestra cifras, comparación, avisos, lotes, horas, personas y cajas', async () => {
    const fixture = await crear([PERMISOS.compraVer, PERMISOS.compraRegistrar]);
    const el = fixture.nativeElement as HTMLElement;
    const cifras = [...el.querySelectorAll('.cifras .st-cifra')];
    expect(cifras.map((c) => texto(c.querySelector('h2')))).toEqual(['Vendido', 'Utilidad', 'Ticket promedio', 'Tickets']);
    expect(texto(cifras[0])).toContain('$1,100.00');
    expect(texto(cifras[0].querySelector('.comparacion'))).toBe('10.0 % más que ayer a esta hora');
    expect(texto(cifras[1].querySelector('.comparacion'))).toBe('Igual que ayer a esta hora');
    expect(el.querySelectorAll('.cifras app-tendencia')).toHaveLength(4);

    const avisos = [...el.querySelectorAll('.atencion .aviso strong')].map(texto);
    expect(avisos).toEqual([
      'Leche está agotado',
      'Faltaron $50.00 en el corte de Caja 1',
      '1 lote caducado o por caducar',
      '3 costos por validar',
    ]);
    expect(texto(el.querySelector('#lotes'))).toContain('En 2 días');
    expect(texto(el.querySelector('#lotes'))).toContain('Lote A7');
    expect(el.querySelectorAll('.mapa__celda[data-nivel="5"]:not(.leyenda__muestra)')).toHaveLength(1);
    expect(texto(el.querySelector('.horas .nota'))).toContain('El miércoles a las 13:00');
    expect(texto(el.querySelector('.personas'))).toContain('Ana');
    expect(texto(el.querySelector('.mermas'))).toContain('Jamón, 0.350 kg');
    expect(texto(el.querySelector('.cajas'))).toContain('$1,500.00');
  });

  it('cambia la serie y la pestaña de productos', async () => {
    const fixture = await crear([PERMISOS.compraVer]);
    const el = fixture.nativeElement as HTMLElement;
    expect(texto(el.querySelector('.semana .importe'))).toBe('$1,200.00');
    (el.querySelectorAll('.semana .st-segmentado button')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(texto(el.querySelector('#titulo-semana'))).toBe('Compras, últimos 7 días');
    expect(texto(el.querySelector('.semana .importe'))).toBe('$50.00');

    const pestanas = el.querySelectorAll<HTMLButtonElement>('.productos .st-segmentado button');
    expect([...pestanas].map(texto)).toEqual(['Vendidos', 'Ganancia', 'Sin movimiento']);
    pestanas[2].click();
    fixture.detectChanges();
    expect(texto(el.querySelector('.productos'))).toContain('Atún');
    expect(texto(el.querySelector('.productos'))).toContain('$240.00');
  });

  it('en «Qué comprar» suma el costo de lo elegido y prepara una compra por proveedor', async () => {
    const fixture = await crear([PERMISOS.compraVer, PERMISOS.compraRegistrar]);
    const el = fixture.nativeElement as HTMLElement;
    const router = TestBed.inject(Router);
    const navegar = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const filas = el.querySelectorAll('.tabla-compra tbody tr');
    expect(filas).toHaveLength(3);
    expect(texto(filas[0])).toContain('Agotado');
    expect(texto(el.querySelector('.total-compra'))).toContain('$2,412.50');
    expect(texto(el.querySelector('.total-compra'))).toContain('3 productos elegidos de 3 proveedores. 1 producto sin costo no suma al total');
    expect(texto(el.querySelector('.comprar > .nota:last-child'))).toContain('Café');

    // Quitar el pan y comprar 7.5 kg de jamón.
    (filas[2].querySelector('input[type=checkbox]') as HTMLInputElement).click();
    const jamon = filas[1].querySelector('input[type=number]') as HTMLInputElement;
    jamon.value = '7.5';
    jamon.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(texto(el.querySelector('.total-compra'))).toContain('$2,525.00');

    const preparar = el.querySelector('.total-compra button') as HTMLButtonElement;
    expect(texto(preparar)).toBe('Preparar 2 compras');
    preparar.click();
    fixture.detectChanges();
    const grupos = document.querySelectorAll('.grupos li');
    expect([...grupos].map((g) => texto(g.querySelector('strong')))).toEqual(['Lala', 'Sigma']);
    (grupos[1].querySelector('button') as HTMLButtonElement).click();
    expect(navegar).toHaveBeenCalledWith(['/compras/nueva'], {
      state: {
        [ESTADO_COMPRA_PREPARADA]: {
          proveedor_id: 'v2',
          renglones: [{ producto_negocio_id: 'p2', nombre: 'Jamón', venta_por: 'KILO', cantidad: 7.5 }],
        },
      },
    });
  });

  it('sin compras.ver no consulta ni muestra «Qué comprar»; sin compras.registrar no prepara', async () => {
    let fixture = await crear([]);
    expect(servicio.comprasSugeridas).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('#comprar')).toBeNull();
    TestBed.resetTestingModule();
    fixture = await crear([PERMISOS.compraVer]);
    expect(fixture.nativeElement.querySelector('#comprar')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.total-compra button')).toBeNull();
  });

  it('si falla la carga ofrece reintentar', async () => {
    servicio.administrador.mockReturnValueOnce(throwError(() => new Error('red')));
    const fixture = await crear([]);
    const el = fixture.nativeElement as HTMLElement;
    expect(texto(el.querySelector('[role=alert]'))).toContain('No fue posible cargar el inicio');
    (el.querySelector('[role=alert] button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(servicio.administrador).toHaveBeenCalledTimes(2);
    expect(el.querySelector('.cifras')).not.toBeNull();
  });
});
