import {
  agruparPorProveedor,
  alcance,
  cantidadValida,
  comparacion,
  diaCorto,
  fechaCorta,
  nivelCalor,
  rangoHoras,
  saludo,
} from './tablero-calculos';
import { Sugerencia } from './tablero.models';

const sugerencia = (nombre: string, proveedor?: string): Sugerencia => ({
  producto_negocio_id: nombre,
  nombre,
  venta_por: 'PIEZA',
  existencia: 1,
  venta_diaria: 1,
  dias_restantes: 1,
  comprar: 9,
  ...(proveedor ? { proveedor_id: proveedor, proveedor: `Proveedor ${proveedor}` } : {}),
});

describe('cálculos del tablero', () => {
  it('compara contra el periodo anterior a la misma hora', () => {
    expect(comparacion(110, 100, 'hoy')).toEqual({ texto: '10.0 % más que ayer a esta hora', tono: 'exito' });
    expect(comparacion(90, 100, '7')).toEqual({ texto: '10.0 % menos que los 7 días anteriores', tono: 'peligro' });
    expect(comparacion(100, 100, '30').texto).toBe('Igual que los 30 días anteriores');
    expect(comparacion(50, 0, 'hoy')).toEqual({ texto: 'Sin datos del periodo anterior', tono: 'neutro' });
  });

  it('lee las fechas de calendario sin depender de la zona del navegador', () => {
    expect(diaCorto('2026-12-23')).toBe('Mié');
    expect(fechaCorta('2026-12-23T00:00:00Z')).toBe('23 dic');
  });

  it('marca lo que se acaba antes y limita la barra a los días que cubre la compra', () => {
    expect(alcance(0, 10)).toEqual({ texto: 'Agotado', tono: 'peligro', ancho: 0 });
    expect(alcance(1.6, 10)).toEqual({ texto: 'Menos de 2 días', tono: 'peligro', ancho: 16 });
    expect(alcance(3, 10).tono).toBe('aviso');
    expect(alcance(25, 10)).toEqual({ texto: '25 días', tono: 'neutro', ancho: 100 });
  });

  it('acepta piezas enteras y medidas con hasta tres decimales', () => {
    expect(cantidadValida(3, 'PIEZA')).toBe(true);
    expect(cantidadValida(2.5, 'PIEZA')).toBe(false);
    expect(cantidadValida(6.75, 'KILO')).toBe(true);
    expect(cantidadValida(0.0001, 'LITRO')).toBe(false);
    expect(cantidadValida(0, 'KILO')).toBe(false);
  });

  it('arma una compra por proveedor y deja al final lo que no tiene proveedor', () => {
    const grupos = agruparPorProveedor([
      { sugerencia: sugerencia('Pan'), cantidad: 4 },
      { sugerencia: sugerencia('Leche', 'b'), cantidad: 70 },
      { sugerencia: sugerencia('Jamón', 'a'), cantidad: 6.75 },
      { sugerencia: sugerencia('Queso', 'b'), cantidad: 2 },
    ]);
    expect(grupos.map((g) => g.proveedor)).toEqual(['Proveedor a', 'Proveedor b', 'Sin proveedor']);
    expect(grupos[1].compra).toEqual({
      proveedor_id: 'b',
      renglones: [
        { producto_negocio_id: 'Leche', nombre: 'Leche', venta_por: 'PIEZA', cantidad: 70 },
        { producto_negocio_id: 'Queso', nombre: 'Queso', venta_por: 'PIEZA', cantidad: 2 },
      ],
    });
    expect(grupos[2].compra.proveedor_id).toBeNull();
  });

  it('muestra en el mapa al menos de 8 a 20 y lo que haya fuera', () => {
    expect(rangoHoras([])).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
    expect(rangoHoras([{ dia: 1, hora: 7, promedio: 5 }, { dia: 1, hora: 22, promedio: 1 }])[0]).toBe(7);
    expect(rangoHoras([{ dia: 1, hora: 22, promedio: 1 }]).at(-1)).toBe(22);
    expect([0, 10, 30, 50, 70, 100].map((v) => nivelCalor(v, 100))).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('saluda según la hora', () => {
    expect([8, 12, 18, 19].map(saludo)).toEqual(['Buenos días', 'Buenas tardes', 'Buenas tardes', 'Buenas noches']);
  });
});
