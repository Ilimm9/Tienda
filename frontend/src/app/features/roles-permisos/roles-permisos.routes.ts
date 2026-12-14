import { Routes } from '@angular/router';

import { contextoGuard } from '../../contexto/contexto.guard';
import { permisoChildGuard } from '../../contexto/permiso.guard';
import { PERMISOS } from '../../contexto/permisos';

export const ROLES_PERMISOS_ROUTES: Routes = [
  {
    path: 'puestos',
    canActivate: [contextoGuard, permisoChildGuard],
    data: { breadcrumb: 'Puestos', permiso: PERMISOS.empleadoVer },
    loadComponent: () => import('../equipo/puestos/puestos').then(m => m.Puestos),
  },
  {
    path: 'roles',
    canActivateChild: [contextoGuard, permisoChildGuard],
    data: { breadcrumb: 'Roles', permiso: PERMISOS.rolVer },
    children: [
      {
        path: 'miembros/:membresiaId',
        // Abre la ventana «Asignar roles» encima de la lista.
        data: { breadcrumb: 'Asignar roles', permiso: PERMISOS.rolAsignar },
        loadComponent: () =>
          import('./roles.component').then((module) => module.RolesComponent),
      },
      {
        path: '',
        loadComponent: () =>
          import('./roles.component').then((module) => module.RolesComponent),
        // Nuevo y editar rol se abren en modal sobre la lista.
        children: [
          {
            path: 'nuevo',
            data: { breadcrumb: 'Nuevo rol', permiso: PERMISOS.rolGestionar },
            loadComponent: () =>
              import('./rol-form.component').then((module) => module.RolFormComponent),
          },
          {
            path: ':rolId',
            data: { breadcrumb: 'Editar rol', permiso: PERMISOS.rolGestionar },
            loadComponent: () =>
              import('./rol-form.component').then((module) => module.RolFormComponent),
          },
        ],
      },
    ],
  },
];
