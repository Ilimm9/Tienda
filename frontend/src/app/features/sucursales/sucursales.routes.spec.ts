import { NEGOCIOS_ROUTES } from '../negocios/negocios.routes';
import { SUCURSALES_ROUTES } from './sucursales.routes';

describe('rutas de sucursales', () => {
  it('redirige ruta global al negocio activo', () => {
    expect(SUCURSALES_ROUTES[0]).toMatchObject({
      path: '',
      pathMatch: 'full',
    });
    expect(SUCURSALES_ROUTES[0].loadComponent).toBeDefined();
  });

  it('abre los cuatro formularios sobre la misma vista y conserva enlaces antiguos', () => {
    const rutas = NEGOCIOS_ROUTES[0].children!;
    const vista = rutas.find(r => r.path === '')!.loadComponent;
    for (const [path, modal] of [
      ['nuevo', 'negocio'], [':negocioId/editar', 'negocio'],
      [':negocioId/sucursales/nueva', 'sucursal'], [':negocioId/sucursales/:sucursalId/editar', 'sucursal'],
    ]) {
      const ruta = rutas.find(r => r.path === path);
      expect(ruta?.data?.['modal']).toBe(modal);
      expect(ruta?.loadComponent).toBe(vista);
    }
    expect(rutas.find(r => r.path === ':negocioId/sucursales')?.redirectTo).toBe(':negocioId');
  });
});
