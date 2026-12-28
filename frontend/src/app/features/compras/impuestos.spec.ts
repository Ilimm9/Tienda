import { calcularImpuestos, desglosar } from './impuestos';

describe('calcularImpuestos', () => {
  it('cada producto lleva su IEPS e IVA', () => {
    const [gomilocas, leche] = calcularImpuestos([
      { subtotal: 240, piezas: 12, tasaIeps: 8, tasaIva: 16 },
      { subtotal: 264, piezas: 12, tasaIeps: 0, tasaIva: 0 },
    ]);
    expect(gomilocas.ieps).toBe(19.2);
    expect(gomilocas.iva).toBe(41.47);
    expect(gomilocas.costoPieza).toBe(25.0558);
    expect(leche.costoPieza).toBe(22);
  });

  it('reparte el ajuste del ticket solo entre productos con IEPS y cuadra', () => {
    const filas = calcularImpuestos(
      [
        { subtotal: 100, piezas: 1, tasaIeps: 8, tasaIva: 16 },
        { subtotal: 500, piezas: 1, tasaIeps: 0, tasaIva: 16 },
        { subtotal: 200, piezas: 1, tasaIeps: 8, tasaIva: 0 },
      ],
      25.01,
    );
    expect(filas.map((f) => f.ieps)).toEqual([8.34, 0, 16.67]);
    expect(desglosar(filas, 'ieps')).toEqual([{ tasa: 8, base: 300, productos: 2, monto: 25.01 }]);
    expect(desglosar(filas, 'iva').map((d) => d.tasa)).toEqual([16, 0]);
  });

  // Los mismos casos que `TestImpuestosIncluidosYAparte` del backend.
  it.each([
    ['Mondelez, IVA incluido', true, false, { subtotal: 87, piezas: 1, tasaIeps: 0, tasaIva: 16 }, [0, 12, 0, 87]],
    ['Barcel, IEPS aparte', true, false, { subtotal: 142.69, piezas: 10, tasaIeps: 8, tasaIva: 0 }, [11.42, 0, 11.42, 15.411]],
    ['IVA incluido e IEPS aparte', true, false, { subtotal: 116, piezas: 1, tasaIeps: 8, tasaIva: 16 }, [9.28, 16, 9.28, 125.28]],
    ['ambos incluidos', true, true, { subtotal: 125.28, piezas: 1, tasaIeps: 8, tasaIva: 16 }, [8, 17.28, 0, 125.28]],
    ['IEPS incluido e IVA aparte', false, true, { subtotal: 108, piezas: 1, tasaIeps: 8, tasaIva: 16 }, [8, 17.28, 17.28, 125.28]],
    ['ambos aparte', false, false, { subtotal: 100, piezas: 1, tasaIeps: 8, tasaIva: 16 }, [8, 17.28, 25.28, 125.28]],
  ])('%s', (_nombre, ivaIncluido, iepsIncluido, renglon, esperado) => {
    const [fila] = calcularImpuestos([renglon], null, { ivaIncluido, iepsIncluido });
    expect([fila.ieps, fila.iva, fila.sumado, fila.costoPieza]).toEqual(esperado);
  });

  it('un IEPS incluido no se ajusta', () => {
    const [fila] = calcularImpuestos([{ subtotal: 108, piezas: 1, tasaIeps: 8, tasaIva: 0 }], 5, { ivaIncluido: false, iepsIncluido: true });
    expect(fila.ieps).toBe(8);
  });
});
