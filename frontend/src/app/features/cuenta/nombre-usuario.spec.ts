import { inicialesUsuario, nombreCompleto, nombreCorto } from './nombre-usuario';

describe('nombre-usuario', () => {
  const base = { id: '1', correo: 'ana@ejemplo.com', roles_plataforma: [] };

  it('arma nombre e iniciales desde el perfil', () => {
    const usuario = { ...base, nombres: 'Ana María', primer_apellido: 'Ruiz', segundo_apellido: 'Paz' };
    expect(nombreCorto(usuario)).toBe('Ana María Ruiz');
    expect(nombreCompleto(usuario)).toBe('Ana María Ruiz Paz');
    expect(inicialesUsuario(usuario)).toBe('AR');
  });

  it('sin perfil usa la inicial del correo', () => {
    expect(nombreCorto(base)).toBe('');
    expect(inicialesUsuario(base)).toBe('A');
    expect(inicialesUsuario(null)).toBe('');
  });
});
