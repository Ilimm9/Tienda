import { filtrarNavegacion, NAVIGATION_ITEMS } from './navigation.config';

describe('NAVIGATION_ITEMS', () => {
  it('contains every administrative destination', () => {
    const routes = NAVIGATION_ITEMS.flatMap((item) => [
      ...(item.route ? [item.route] : []),
      ...(item.children?.flatMap((child) => (child.route ? [child.route] : [])) ?? []),
    ]);

    expect(routes).toEqual([
      '/inicio',
      '/negocios',
      '/ventas',
      '/ventas/caja',
      '/catalogo/productos',
      '/inventario/mermas',
      '/catalogo/marcas',
      '/catalogo/categorias',
      '/catalogo/unidades-medida',
      '/proveedores',
      '/compras',
      '/precios/validaciones',
      '/bitacora',
      '/equipo',
      '/permisos/roles',
      '/permisos/puestos',
      '/configuracion',
    ]);
  });

  it('shows Proveedores as a root entry instead of a Catálogo child', () => {
    const catalogo = NAVIGATION_ITEMS.find((item) => item.label === 'Catálogo');
    const proveedores = NAVIGATION_ITEMS.find((item) => item.label === 'Proveedores');

    expect(catalogo?.children?.some((item) => item.label === 'Proveedores')).toBe(false);
    expect(proveedores).toMatchObject({ route: '/proveedores', icon: 'pi pi-truck' });
  });

  it('oculta lo que el rol no permite y retira los grupos vacíos', () => {
    const otorgados = ['catalogo.ver', 'equipo.invitaciones.ver'];
    const visibles = filtrarNavegacion(NAVIGATION_ITEMS, (item) =>
      !item.soloPropietario && (!item.algunPermiso || item.algunPermiso.some(c => otorgados.includes(c))) && [item.permiso ?? []].flat().every((codigo) => otorgados.includes(codigo)),
    );

    expect(visibles.map((item) => item.label)).toEqual([
      'Inicio', 'Negocios', 'Ventas', 'Catálogo', 'Proveedores', 'Equipo',
    ]);
    expect(visibles.find((item) => item.label === 'Equipo')?.route).toBe('/equipo');
  });

  it('muestra todo el menú con todos los permisos', () => {
    expect(filtrarNavegacion(NAVIGATION_ITEMS, () => true)).toHaveLength(NAVIGATION_ITEMS.length);
  });

  it('oculta Negocios a quien solo fue invitado y no tiene negocios.ver', () => {
    const visibles = filtrarNavegacion(NAVIGATION_ITEMS, (item) => item.acceso !== 'ver-negocios');

    expect(visibles.some((item) => item.label === 'Negocios')).toBe(false);
    expect(visibles.some((item) => item.label === 'Inicio')).toBe(true);
  });

  it('Configuración es del propietario o de quien configura precios', () => {
    const configuracion = NAVIGATION_ITEMS.find((item) => item.label === 'Configuración');
    expect(configuracion).toMatchObject({ soloPropietario: true, oPermiso: 'precios.configurar' });
    expect(configuracion?.route).toBe('/configuracion');
    expect(configuracion?.children).toBeUndefined();
    const empleado = filtrarNavegacion(NAVIGATION_ITEMS, (item) => !item.soloPropietario);
    expect(empleado.some((item) => item.label === 'Configuración')).toBe(false);
  });

  it('retira del menú las secciones ocultas en Vistas', () => {
    const ocultas = new Set(['categorias', 'marcas']);
    const visibles = filtrarNavegacion(NAVIGATION_ITEMS, (item) => !item.vista || !ocultas.has(item.vista));
    expect(visibles.find((item) => item.label === 'Catálogo')?.children?.map((item) => item.label)).toEqual([
      'Productos', 'Mermas', 'Unidades de medida',
    ]);
  });
});
