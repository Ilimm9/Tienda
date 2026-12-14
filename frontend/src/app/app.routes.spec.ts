import { contextoGuard } from './contexto/contexto.guard';
import { permisoGuard } from './contexto/permiso.guard';
import { PERMISOS } from './contexto/permisos';
import { CATALOGO_ROUTES } from './features/catalogo/catalogo.routes';
import { routes } from './app.routes';
import { authGuard } from './features/auth/auth.guard';
import { invitadoGuard } from './features/auth/invitado.guard';
import { plataformaGuard } from './features/plataforma/plataforma.guard';

describe('rutas principales', () => {
  const authShell = () =>
    routes.find(
      (route) =>
        route.path === '' &&
        route.children?.some((child) => child.children?.some((nieto) => nieto.path === 'login')),
    );
  const visitantes = () => authShell()?.children?.find((route) => route.path === '');

  it('redirige los enlaces anteriores conservando los parámetros', () => {
    const destinos = routes.find(r => r.canActivateChild)?.children ?? [];
    for (const [anterior, actual] of [
      ['equipo/puestos', 'permisos/puestos'],
      ['roles-permisos', 'permisos/roles'],
      ['roles-permisos/nuevo', 'permisos/roles/nuevo'],
      ['roles-permisos/:rolId', 'permisos/roles/:rolId'],
      ['roles-permisos/miembros/:membresiaId', 'permisos/roles/miembros/:membresiaId'],
    ]) {
      expect(destinos.find(r => r.path === anterior)).toMatchObject({redirectTo: actual, pathMatch: 'full'});
    }
  });

  it('agrupa todas las pantallas de acceso bajo el shell persistente', () => {
    expect(authShell()?.loadComponent).toBeDefined();
    expect(visitantes()?.children?.map((route) => route.path)).toEqual([
      'login',
      'registro',
      'recuperar-contrasena',
    ]);
    expect(authShell()?.children?.map((route) => route.path)).toEqual([
      '',
      'verificar-correo',
      'restablecer-contrasena',
    ]);
    expect(visitantes()?.children?.every((route) => route.loadComponent !== undefined)).toBe(true);
  });

  it('protege las pantallas de visitante para que una sesión activa vuelva a la app', () => {
    expect(authShell()?.canActivate).toBeUndefined();
    expect(visitantes()?.canActivate).toEqual([invitadoGuard]);
    for (const publica of ['restablecer-contrasena', 'verificar-correo']) {
      expect(
        authShell()?.children?.find((route) => route.path === publica)?.canActivate,
      ).toBeUndefined();
    }
    expect(routes.find((route) => route.path === 'invitacion/:token')?.canActivate).toBeUndefined();
  });

  it('declara Proveedores como sección independiente protegida por contexto', () => {
    const shell = routes.find((route) => route.path === '' && route.canActivateChild !== undefined);
    const proveedores = shell?.children?.find((route) => route.path === 'proveedores');

    expect(proveedores).toMatchObject({
      path: 'proveedores',
      canActivate: [contextoGuard, permisoGuard],
      data: { breadcrumb: 'Proveedores', section: 'proveedores', permiso: PERMISOS.catalogoVer },
    });
    expect(proveedores?.loadComponent).toBeDefined();
  });

  it('elimina Proveedores de las rutas de Catálogo', () => {
    expect(CATALOGO_ROUTES.some((route) => route.path === 'proveedores')).toBe(false);
  });

  it('declara páginas protegidas para crear, editar e importar proveedores', () => {
    const shell = routes.find((route) => route.path === '' && route.canActivateChild !== undefined);
    const providerPaths = shell?.children
      ?.filter((route) => route.path?.startsWith('proveedores'))
      .map((route) => route.path);

    expect(providerPaths).toEqual([
      'proveedores',
      'proveedores/nuevo',
      'proveedores/importar',
      'proveedores/:id/editar',
    ]);
  });

  it('declara el backoffice fuera del shell tenant y con guard global', () => {
    const plataforma = routes.find((route) => route.path === 'administracion-plataforma');
    expect(plataforma).toMatchObject({
      path: 'administracion-plataforma',
      canActivate: [authGuard, plataformaGuard],
    });
    expect(plataforma?.loadChildren).toBeDefined();
  });
});
