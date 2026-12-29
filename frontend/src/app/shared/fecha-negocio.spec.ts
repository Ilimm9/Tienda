import { fechaEnNegocio, hoyEnNegocio } from './fecha-negocio';

describe('hoyEnNegocio', () => {
  // Las 19:00 del 29 de diciembre en cada ciudad: en UTC ya es 30.
  it.each([
    ['America/Mexico_City', '2026-12-30T01:00:00Z'],
    ['America/Tijuana', '2026-12-30T03:00:00Z'],
    ['America/Cancun', '2026-12-30T00:00:00Z'],
  ])('a las 19:00 de %s sigue siendo hoy', (zona, instante) => {
    const ahora = new Date(instante);
    expect(ahora.toISOString().slice(0, 10)).toBe('2026-12-30');
    expect(hoyEnNegocio(zona, ahora)).toBe('2026-12-29');
  });

  it('el mismo instante puede ser otro día en cada ciudad', () => {
    const ahora = new Date('2026-12-30T05:30:00Z');
    expect(hoyEnNegocio('America/Cancun', ahora)).toBe('2026-12-30');
    expect(hoyEnNegocio('America/Mexico_City', ahora)).toBe('2026-12-29');
  });

  it('respeta el horario de verano de Tijuana', () => {
    expect(hoyEnNegocio('America/Tijuana', new Date('2026-07-02T06:30:00Z'))).toBe('2026-07-01');
    expect(hoyEnNegocio('America/Tijuana', new Date('2026-07-02T07:00:00Z'))).toBe('2026-07-02');
  });

  it.each([undefined, null, '', 'Zona/Inventada'])('sin zona válida (%s) usa la de México', (zona) => {
    expect(hoyEnNegocio(zona, new Date('2026-12-30T01:00:00Z'))).toBe('2026-12-29');
  });

  it('escribe la fecha y la hora del negocio, no las del navegador', () => {
    expect(fechaEnNegocio('2026-12-29T01:05:00Z', 'America/Mexico_City')).toBe('28 dic 2026');
    expect(fechaEnNegocio('2026-12-29T06:05:00Z', 'America/Mexico_City', true)).toContain('00:05');
    expect(fechaEnNegocio('2026-12-29T01:05:00Z', 'Zona/Rara')).toBe('28 dic 2026');
    expect(fechaEnNegocio(null, null)).toBe('');
  });
});
