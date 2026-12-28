import { compararCosto, margenDePrecio, pideConfirmar, precioConMargen, precioSugerido, REGLA_INICIAL, ReglaPrecios } from './precio-sugerido';

const con = (cambios: Partial<ReglaPrecios>): ReglaPrecios => ({ ...REGLA_INICIAL, ...cambios });

describe('precioSugerido', () => {
  it('de 14.55 a 15.41 con precio de 18 sugiere 19 en pesos y 20 en porcentaje', () => {
    expect(precioSugerido(REGLA_INICIAL, 15.411, 14.55, 18)).toBe(19);
    expect(precioSugerido(con({ conservar: 'PORCENTAJE' }), 15.411, 14.55, 18)).toBe(20);
    expect(precioSugerido(con({ redondeo: 'NINGUNO' }), 15.411, 14.55, 18)).toBe(18.86);
    expect(precioSugerido(con({ redondeo: 'CINCUENTA' }), 14.95, 14.55, 18)).toBe(18.5);
  });

  it('conserva el precio si el costo se mantiene o baja', () => {
    expect(precioSugerido(REGLA_INICIAL, 41.33, 41.33, 50)).toBe(50);
    expect(precioSugerido(con({ conservar: 'PORCENTAJE' }), 41.33, 41.33, 50)).toBe(50);
    expect(precioSugerido(REGLA_INICIAL, 14.2049, 14.2, 18.5)).toBe(18.5);
    expect(precioSugerido(REGLA_INICIAL, 12, 14, 18.5)).toBe(18.5);
  });

  it('sin precio suma el porcentaje inicial y sin costo anterior deja el vigente', () => {
    expect(precioSugerido(con({ margen_inicial: 0.1 }), 10, null, 0)).toBe(11);
    expect(precioSugerido(REGLA_INICIAL, 25.0558, null, 0)).toBe(33);
    expect(precioSugerido(REGLA_INICIAL, 12, null, 15)).toBe(15);
  });

  it('calcula el margen siempre sobre el costo', () => {
    expect(margenDePrecio(10, 15)).toBe(50);
    expect(margenDePrecio(0, 25)).toBe(0);
    expect(precioConMargen(REGLA_INICIAL, 10, 10)).toBe(11);
  });

  it('compara a centavos y pide confirmar desde el aviso, al subir o bajar', () => {
    expect(compararCosto(15.41, 14.55)).toMatchObject({ tipo: 'sube', diferencia: 0.86 });
    expect(compararCosto(10.004, 10).tipo).toBe('igual');
    expect(compararCosto(10, null).tipo).toBe('nuevo');
    expect(pideConfirmar(compararCosto(11.5, 10), REGLA_INICIAL)).toBe(true);
    expect(pideConfirmar(compararCosto(8.5, 10), REGLA_INICIAL)).toBe(true);
    expect(pideConfirmar(compararCosto(11.49, 10), REGLA_INICIAL)).toBe(false);
    expect(pideConfirmar(compararCosto(10, 10), con({ aviso_costo: 0 }))).toBe(false);
  });
});
