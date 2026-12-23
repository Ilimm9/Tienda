import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { ESTADO_AGREGAR_PRODUCTO, ProductoVendible } from '../ventas/ventas.models';
import { VentasService } from '../ventas/ventas.service';
import { TableroVendedorComponent } from './tablero-vendedor.component';
import { TableroVendedor } from './tablero.models';
import { TableroService } from './tablero.service';

const acumulado = (valores: Record<number, number>, hasta: number) => {
  let suma = 0;
  return Array.from({ length: hasta + 1 }, (_, h) => (suma += valores[h] ?? 0));
};
const datos: TableroVendedor = {
  actual: { vendido: 1200, tickets: 12, promedio: 100 },
  hoy: acumulado({ 9: 400, 11: 800 }, 14),
  promedio: acumulado({ 9: 300, 11: 600, 18: 500 }, 23),
  dias_promedio: 20,
  hora: 14,
  caja: 'Caja 1',
  caja_desde: '2026-12-23T14:02:00Z',
};
const leche: ProductoVendible = {
  producto_negocio_id: 'p1',
  nombre: 'Leche entera 1 L',
  codigo_barras: '750',
  venta_por: 'PIEZA',
  precio: 28,
  existencia: 3,
  agotado: false,
  existencia_baja: true,
};
const ventas = { buscar: vi.fn(() => of({ items: [leche], por_codigo: false })) };

async function crear(respuesta: TableroVendedor = datos) {
  await TestBed.configureTestingModule({
    imports: [TableroVendedorComponent],
    providers: [
      provideRouter([]),
      { provide: TableroService, useValue: { vendedor: vi.fn(() => of(respuesta)) } },
      { provide: VentasService, useValue: ventas },
      { provide: ContextoService, useValue: { negocio: signal({ id: 'n1' }), sucursal: signal({ id: 's1' }) } },
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(TableroVendedorComponent);
  fixture.detectChanges();
  return fixture;
}

const texto = (el: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

describe('TableroVendedorComponent', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('muestra la caja, mi día y la diferencia contra mi promedio a esta hora', async () => {
    const fixture = await crear();
    const el = fixture.nativeElement as HTMLElement;
    expect(texto(el.querySelector('.caja'))).toBe('Caja 1 abierta desde las 8:02');
    expect(texto(el.querySelector('.vendido'))).toContain('$1,200.00');
    expect(texto(el.querySelector('.pares'))).toContain('12');
    expect(texto(el.querySelector('.contra'))).toBe('Vas $300.00 arriba de tu promedio a esta hora.');
    expect(el.querySelector('.linea-hoy')).not.toBeNull();
    expect(el.querySelector('.linea-promedio')).not.toBeNull();
    expect(el.querySelector('svg')?.getAttribute('aria-label')).toContain('A las 14:00 llevas $1,200.00');
  });

  it('sin días anteriores no compara ni dibuja el promedio', async () => {
    const fixture = await crear({ ...datos, promedio: [], dias_promedio: 0, caja: undefined, caja_desde: undefined });
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.contra')).toBeNull();
    expect(el.querySelector('.caja')).toBeNull();
    expect(el.querySelector('.linea-promedio')).toBeNull();
  });

  it('consulta el precio y abre Nueva venta con el producto', async () => {
    vi.useFakeTimers();
    const fixture = await crear();
    const el = fixture.nativeElement as HTMLElement;
    const navegar = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const campo = el.querySelector('#consultar-precio') as HTMLInputElement;
    campo.value = 'leche';
    campo.dispatchEvent(new Event('input'));
    vi.advanceTimersByTime(300);
    fixture.detectChanges();
    expect(ventas.buscar).toHaveBeenCalledWith('n1', 's1', 'leche');
    expect(texto(el.querySelector('.resultado'))).toContain('Poca existencia: 3 pz');
    expect(texto(el.querySelector('.resultado__precio'))).toBe('$28.00');
    (el.querySelector('.resultado button') as HTMLButtonElement).click();
    expect(navegar).toHaveBeenCalledWith(['/ventas/nueva'], { state: { [ESTADO_AGREGAR_PRODUCTO]: leche } });
  });
});
