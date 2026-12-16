import { aMilesimas, esGranel, medidaEnMilesimas, resumenCantidades, textoCantidad } from './medida';

describe('medida', () => {
  it('acepta punto o coma y hasta tres decimales', () => {
    expect(medidaEnMilesimas('0.350')).toBe(350);
    expect(medidaEnMilesimas('0,35')).toBe(350);
    expect(medidaEnMilesimas(' .5 ')).toBe(500);
    expect(medidaEnMilesimas('48')).toBe(48000);
    for (const malo of ['', '0', '.', '-1', '1.2345', '1,000.5', 'abc', '7501055303038'])
      expect(medidaEnMilesimas(malo)).toBeNull();
  });

  it('trata lo guardado sin forma de venta como pieza', () => {
    expect(esGranel(undefined)).toBe(false);
    expect(textoCantidad(3, undefined)).toBe('3 pz');
    expect(textoCantidad(0.35, 'KILO')).toBe('0.350 kg');
    expect(aMilesimas(0.1 + 0.2)).toBe(300);
  });

  it('no mezcla piezas con kilos al sumar', () => {
    expect(
      resumenCantidades([{ cantidad: 12 }, { cantidad: 48.5, ventaPor: 'KILO' }, { cantidad: 0.1, ventaPor: 'KILO' }]),
    ).toBe('12 piezas · 48.600 kg');
    expect(resumenCantidades([])).toBe('0 piezas');
  });
});
