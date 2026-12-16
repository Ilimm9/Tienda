import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router, Routes } from '@angular/router';
import { map } from 'rxjs';
import { ContextoService } from '../../contexto/contexto.service';
import { permisoGuard } from '../../contexto/permiso.guard';
import { PermisoRequerido, PERMISOS } from '../../contexto/permisos';

/** Abre la pantalla con cualquiera de los permisos; `permisoGuard` los exige todos. */
const algunPermisoGuard =
  (seccion: string, ...codigos: PermisoRequerido[]): CanActivateFn =>
  () => {
    const contexto = inject(ContextoService);
    const router = inject(Router);
    return contexto.asegurarInicializado().pipe(
      map((estado) => {
        if (estado !== 'listo' || contexto.puedeAlguno(...codigos)) return true;
        return new RedirectCommand(
          router.createUrlTree(['/sin-acceso'], { queryParams: { seccion } }),
          { skipLocationChange: true },
        );
      }),
    );
  };

/** El historial y los tickets se abren con `ventas.ver` o con `ventas.registrar` (solo ventas propias). */
export const ventasLecturaGuard = algunPermisoGuard(
  'Ventas',
  PERMISOS.ventaVer,
  PERMISOS.ventaRegistrar,
);

export const VENTAS_ROUTES: Routes = [
  {
    path: '',
    canActivate: [ventasLecturaGuard],
    loadComponent: () => import('./ventas.component').then((module) => module.VentasComponent),
  },
  {
    path: 'nueva',
    canActivate: [permisoGuard],
    data: { breadcrumb: 'Nueva venta', permiso: PERMISOS.ventaRegistrar },
    loadComponent: () =>
      import('./nueva-venta.component').then((module) => module.NuevaVentaComponent),
  },
  {
    path: 'reporte',
    canActivate: [permisoGuard],
    data: { breadcrumb: 'Ventas por persona', permiso: PERMISOS.ventaVer },
    loadComponent: () =>
      import('./reporte-ventas.component').then((module) => module.ReporteVentasComponent),
  },
  {
    path: 'caja',
    canActivate: [algunPermisoGuard('Caja', PERMISOS.cajaContar, PERMISOS.cajaAdministrar)],
    data: { breadcrumb: 'Caja' },
    loadComponent: () => import('../caja/caja.component').then((module) => module.CajaComponent),
  },
  {
    path: 'cajas',
    canActivate: [permisoGuard],
    data: { breadcrumb: 'Configurar cajas', permiso: PERMISOS.cajaAdministrar },
    loadComponent: () => import('../caja/cajas.component').then((module) => module.CajasComponent),
  },
  {
    path: ':ventaId',
    canActivate: [ventasLecturaGuard],
    data: { breadcrumb: 'Ticket' },
    loadComponent: () =>
      import('./ticket-venta.component').then((module) => module.TicketVentaComponent),
  },
];
