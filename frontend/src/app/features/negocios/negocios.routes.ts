import { Routes } from '@angular/router';
import { permisoChildGuard } from '../../contexto/permiso.guard';
import { PERMISOS } from '../../contexto/permisos';

const vista = () => import('./negocios.component').then(m => m.NegociosComponent);

export const NEGOCIOS_ROUTES: Routes = [{
  path: '',
  data: { breadcrumb: 'Negocios' },
  canActivateChild: [permisoChildGuard],
  children: [
    { path: '', pathMatch: 'full', data: { title: 'Negocios', acceso: 'ver-negocios' }, loadComponent: vista },
    { path: 'nuevo', data: { title: 'Nuevo negocio', acceso: 'crear-negocio', modal: 'negocio' }, loadComponent: vista },
    { path: ':negocioId/editar', data: { title: 'Configurar negocio', permiso: PERMISOS.negocioEditar, modal: 'negocio' }, loadComponent: vista },
    { path: ':negocioId/sucursales/nueva', data: { title: 'Nueva sucursal', permiso: PERMISOS.negocioEditar, modal: 'sucursal' }, loadComponent: vista },
    { path: ':negocioId/sucursales/:sucursalId/editar', data: { title: 'Editar sucursal', permiso: PERMISOS.negocioEditar, modal: 'sucursal' }, loadComponent: vista },
    { path: ':negocioId/sucursales/:sucursalId', pathMatch: 'full', redirectTo: ':negocioId' },
    { path: ':negocioId/sucursales', pathMatch: 'full', redirectTo: ':negocioId' },
    { path: ':negocioId', data: { title: 'Negocios', permiso: PERMISOS.negocioVer }, loadComponent: vista },
  ],
}];
