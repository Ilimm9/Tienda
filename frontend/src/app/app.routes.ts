import { Routes } from '@angular/router';

import { authGuard } from './features/auth/auth.guard';
import { invitadoGuard } from './features/auth/invitado.guard';
import { altaInicialGuard, asistenteGuard } from './contexto/alta-inicial.guard';
import { contextoGuard } from './contexto/contexto.guard';
import { permisoGuard } from './contexto/permiso.guard';
import { PERMISOS } from './contexto/permisos';
import { fueraDePlataformaGuard, plataformaGuard } from './features/plataforma/plataforma.guard';

export const routes: Routes = [
  { path: '', redirectTo: 'inicio', pathMatch: 'full' },
  {
    // Todas las pantallas de acceso comparten el shell con mosaico.
    path: '',
    loadComponent: () =>
      import('./features/auth/auth-shell/auth-shell.component').then(
        (module) => module.AuthShellComponent,
      ),
    children: [
      {
        path: '',
        // Con sesión activa (en esta u otra pestaña) login, registro y recuperar regresan a la app.
        canActivate: [invitadoGuard],
        children: [
          {
            path: 'login',
            data: { titulo: 'Iniciar sesión' },
            loadComponent: () =>
              import('./features/auth/login/login.component').then(
                (module) => module.LoginComponent,
              ),
          },
          {
            path: 'registro',
            data: { titulo: 'Crear cuenta' },
            loadComponent: () =>
              import('./features/auth/register/register.component').then(
                (module) => module.RegisterComponent,
              ),
          },
          {
            path: 'recuperar-contrasena',
            data: { titulo: 'Recupera tu contraseña' },
            loadComponent: () =>
              import('./features/auth/recover-password/recover-password.component').then(
                (module) => module.RecoverPasswordComponent,
              ),
          },
        ],
      },
      {
        path: 'verificar-correo',
        data: { titulo: 'Verifica tu correo' },
        loadComponent: () =>
          import('./features/auth/verification/verification.component').then(
            (module) => module.VerificationComponent,
          ),
      },
      {
        path: 'restablecer-contrasena',
        data: { titulo: 'Crea una nueva contraseña' },
        loadComponent: () =>
          import('./features/auth/reset-password/reset-password.component').then(
            (module) => module.ResetPasswordComponent,
          ),
      },
    ],
  },
  {
    // La aceptación de invitación vive fuera del shell autenticado: el invitado puede no tener cuenta.
    path: 'invitacion/:token',
    loadComponent: () =>
      import('./features/invitacion/aceptar-invitacion').then((module) => module.AceptarInvitacion),
  },
  {
    // El asistente de alta inicial es una pantalla enfocada: sin menú lateral ni selector de contexto.
    path: 'configuracion-inicial',
    canActivate: [authGuard, fueraDePlataformaGuard, asistenteGuard],
    loadComponent: () =>
      import('./features/alta-inicial/alta-inicial').then((module) => module.AltaInicial),
  },
  {
    path: 'administracion-plataforma',
    canActivate: [authGuard, plataformaGuard],
    loadChildren: () =>
      import('./features/plataforma/plataforma.routes').then((module) => module.PLATAFORMA_ROUTES),
  },
  {
    path: '',
    canActivate: [fueraDePlataformaGuard],
    canActivateChild: [authGuard],
    loadComponent: () =>
      import('./layout/shell/app-shell.component').then((module) => module.AppShellComponent),
    children: [
      {
        path: 'inicio',
        canActivate: [altaInicialGuard],
        data: { breadcrumb: 'Inicio' },
        loadComponent: () =>
          import('./features/home/home.component').then((module) => module.HomeComponent),
      },
      {
        path: 'negocios',
        loadChildren: () =>
          import('./features/negocios/negocios.routes').then((module) => module.NEGOCIOS_ROUTES),
      },
      {
        path: 'seleccionar-negocio',
        loadComponent: () =>
          import('./contexto/seleccionar-negocio.component').then(
            (module) => module.SeleccionarNegocioComponent,
          ),
      },
      {
        path: 'sucursales',
        canActivate: [contextoGuard],
        loadChildren: () =>
          import('./features/sucursales/sucursales.routes').then(
            (module) => module.SUCURSALES_ROUTES,
          ),
      },
      {
        path: 'ventas',
        canActivate: [contextoGuard],
        data: { breadcrumb: 'Ventas' },
        loadChildren: () =>
          import('./features/ventas/ventas.routes').then((module) => module.VENTAS_ROUTES),
      },
      {
        path: 'productos',
        redirectTo: 'catalogo/productos',
        pathMatch: 'full',
      },
      {
        path: 'catalogo',
        loadChildren: () =>
          import('./features/catalogo/catalogo.routes').then((module) => module.CATALOGO_ROUTES),
      },
      {
        path: 'proveedores',
        canActivate: [contextoGuard, permisoGuard],
        data: { breadcrumb: 'Proveedores', section: 'proveedores', permiso: PERMISOS.catalogoVer },
        loadComponent: () =>
          import('./features/proveedores/proveedores.component').then(
            (module) => module.ProveedoresComponent,
          ),
      },
      {
        path: 'proveedores/nuevo',
        canActivate: [contextoGuard, permisoGuard],
        data: {
          breadcrumb: 'Agregar proveedor',
          section: 'proveedores',
          mode: 'create',
          permiso: PERMISOS.catalogoGestionar,
        },
        loadComponent: () =>
          import('./features/proveedores/proveedores.component').then(
            (module) => module.ProveedoresComponent,
          ),
      },
      {
        path: 'proveedores/importar',
        canActivate: [contextoGuard, permisoGuard],
        data: {
          breadcrumb: 'Importar proveedores',
          section: 'proveedores',
          mode: 'import',
          permiso: PERMISOS.catalogoGestionar,
        },
        loadComponent: () =>
          import('./features/proveedores/proveedores.component').then(
            (module) => module.ProveedoresComponent,
          ),
      },
      {
        path: 'proveedores/:id/editar',
        canActivate: [contextoGuard, permisoGuard],
        data: {
          breadcrumb: 'Editar proveedor',
          section: 'proveedores',
          mode: 'edit',
          permiso: PERMISOS.catalogoGestionar,
        },
        loadComponent: () =>
          import('./features/proveedores/proveedores.component').then(
            (module) => module.ProveedoresComponent,
          ),
      },
      {
        path: 'inventario/mermas',
        canActivate: [contextoGuard, permisoGuard],
        data: { breadcrumb: 'Mermas', permiso: PERMISOS.inventarioAjustar },
        loadComponent: () =>
          import('./features/inventario/mermas.component').then((module) => module.MermasComponent),
      },
      {
        path: 'compras',
        canActivate: [contextoGuard, permisoGuard],
        data: { breadcrumb: 'Compras', permiso: PERMISOS.compraVer },
        loadComponent: () =>
          import('./features/compras/compras.component').then((module) => module.ComprasComponent),
      },
      {
        path: 'compras/nueva',
        canActivate: [contextoGuard, permisoGuard],
        data: { breadcrumb: 'Nueva compra', mode: 'create', permiso: PERMISOS.compraRegistrar },
        loadComponent: () =>
          import('./features/compras/compras.component').then((module) => module.ComprasComponent),
      },
      {
        path: 'precios/validaciones',
        canActivate: [contextoGuard, permisoGuard],
        data: { breadcrumb: 'Validar costos y precios', permiso: PERMISOS.precioVer },
        loadComponent: () =>
          import('./features/precios/precios.component').then((module) => module.PreciosComponent),
      },
      {
        path: 'bitacora',
        canActivate: [contextoGuard, permisoGuard],
        data: { breadcrumb: 'Bitácora', permiso: PERMISOS.bitacoraVer },
        loadComponent: () =>
          import('./features/bitacora/bitacora.component').then((module) => module.BitacoraComponent),
      },
      {
        path: 'cuenta',
        data: { breadcrumb: 'Mi cuenta' },
        loadComponent: () =>
          import('./features/cuenta/cuenta.component').then((module) => module.CuentaComponent),
      },
      {
        path: 'sin-acceso',
        data: { breadcrumb: 'Sin acceso' },
        loadComponent: () => import('./contexto/sin-acceso').then((module) => module.SinAcceso),
      },
      {
        path: 'equipo/puestos', redirectTo: 'permisos/puestos', pathMatch: 'full',
      },
      {
        path: 'equipo',
        loadChildren: () =>
          import('./features/equipo/equipo.routes').then((module) => module.EQUIPO_ROUTES),
      },
      {
        path: 'configuracion',
        data: { breadcrumb: 'Configuración' },
        loadChildren: () =>
          import('./features/configuracion/configuracion.routes').then(
            (module) => module.CONFIGURACION_ROUTES,
          ),
      },
      { path: 'roles-permisos', redirectTo: 'permisos/roles', pathMatch: 'full' },
      { path: 'roles-permisos/nuevo', redirectTo: 'permisos/roles/nuevo', pathMatch: 'full' },
      { path: 'roles-permisos/miembros/:membresiaId', redirectTo: 'permisos/roles/miembros/:membresiaId', pathMatch: 'full' },
      { path: 'roles-permisos/:rolId', redirectTo: 'permisos/roles/:rolId', pathMatch: 'full' },
      {
        path: 'permisos',
        loadChildren: () =>
          import('./features/roles-permisos/roles-permisos.routes').then(
            (module) => module.ROLES_PERMISOS_ROUTES,
          ),
      },
    ],
  },
  { path: '**', redirectTo: 'inicio' },
];
