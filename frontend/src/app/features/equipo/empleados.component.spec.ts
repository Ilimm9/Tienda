import { accesoEmpleado } from './empleados.component';
import { EmpleadoResumen } from './empleado.models';
const ahora = Date.parse('2026-12-09T15:00:00Z');
const e = { correo: 'prueba@example.test', tiene_cuenta: false } as EmpleadoResumen;

describe('Acceso del empleado', () => {
  it('distingue correo ausente, alta sin invitación y cuenta vinculada', () => {
    expect(accesoEmpleado({ ...e, correo: null }, ahora).accion).toBe('Agregar correo');
    expect(accesoEmpleado(e, ahora).accion).toBe('Invitar');
    expect(accesoEmpleado({ ...e, tiene_cuenta: true }, ahora).grupo).toBe('cuenta');
  });
  it('habilita el reenvío a partir del instante exacto de vencimiento', () => {
    const persona = {
      ...e,
      ultima_invitacion: {
        estado: 'pendiente' as const,
        expira_en: '2026-12-09T15:00:00Z',
        aceptada_en: null,
      },
    };
    expect(accesoEmpleado(persona, ahora - 23 * 3600000).nota).toBe('Reenviar en 23 h');
    expect(accesoEmpleado(persona, ahora - 1).accion).toBeUndefined();
    expect(accesoEmpleado(persona, ahora).accion).toBe('Reenviar');
  });
});
