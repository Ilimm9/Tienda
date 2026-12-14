import { inject } from '@angular/core';
import { map } from 'rxjs';
import { ContextoService } from '../../contexto/contexto.service';
import { Routes } from '@angular/router';

import { contextoGuard } from '../../contexto/contexto.guard';
import { permisoChildGuard } from '../../contexto/permiso.guard';
import { PERMISOS } from '../../contexto/permisos';

export const EQUIPO_ROUTES: Routes = [
  {
    path: '',
    canActivateChild: [contextoGuard, permisoChildGuard],
    data: { breadcrumb: 'Equipo' },
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: () => {
          const contexto = inject(ContextoService);
          return contexto
            .asegurarInicializado()
            .pipe(map(() => (contexto.puede(PERMISOS.empleadoVer) ? 'empleados' : 'invitaciones')));
        },
      },
      {
        path: '',
        loadComponent: () => import('./equipo.component').then((m) => m.EquipoComponent),
        children: [
          {
            path: 'empleados',
            data: { permiso: PERMISOS.empleadoVer },
            loadComponent: () => import('./empleados.component').then((m) => m.EmpleadosComponent),
            children: [
              {
                path: 'nuevo',
                data: { breadcrumb: 'Nuevo empleado', permiso: PERMISOS.empleadoGestionar },
                loadComponent: () =>
                  import('./empleado-form.component').then(
                    (module) => module.EmpleadoFormComponent,
                  ),
              },
              {
                path: ':empleadoId/editar',
                data: { breadcrumb: 'Editar empleado', permiso: PERMISOS.empleadoGestionar },
                loadComponent: () =>
                  import('./empleado-form.component').then(
                    (module) => module.EmpleadoFormComponent,
                  ),
              },
            ],
          },
          {
            path: 'invitaciones',
            data: { permiso: PERMISOS.invitacionVer },
            loadComponent: () => import('./invitaciones/invitaciones').then((m) => m.Invitaciones),
            children: [
              {
                path: 'nueva',
                data: {
                  breadcrumb: 'Nueva invitación',
                  permiso: [PERMISOS.invitacionEnviar, PERMISOS.empleadoVer, PERMISOS.rolVer],
                },
                loadComponent: () =>
                  import('./invitaciones/invitacion-nueva').then(
                    (module) => module.InvitacionNueva,
                  ),
              },
            ],
          },
        ],
      },
      {
        path: 'empleados',
        data: { breadcrumb: 'Empleados', permiso: PERMISOS.empleadoVer },
        children: [
          {
            path: ':empleadoId',
            data: { breadcrumb: 'Detalle' },
            loadComponent: () =>
              import('./empleado-detalle.component').then(
                (module) => module.EmpleadoDetalleComponent,
              ),
          },
          {
            path: ':empleadoId/sucursales',
            data: { breadcrumb: 'Sucursales asignadas', permiso: PERMISOS.asignacionVer },
            loadComponent: () =>
              import('./empleado-sucursales.component').then(
                (module) => module.EmpleadoSucursalesComponent,
              ),
          },
        ],
      },
      {
        path: 'invitaciones',
        data: { breadcrumb: 'Invitaciones', permiso: PERMISOS.invitacionVer },
        children: [
          {
            path: ':invitacionId/corregir-correo',
            data: {
              breadcrumb: 'Corregir correo',
              permiso: [PERMISOS.invitacionEnviar, PERMISOS.empleadoGestionar],
            },
            loadComponent: () =>
              import('./invitaciones/corregir-correo').then((module) => module.CorregirCorreo),
          },
        ],
      },
    ],
  },
];
