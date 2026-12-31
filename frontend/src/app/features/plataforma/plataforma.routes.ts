import { Routes } from '@angular/router';

import { consultaPlataformaGuard } from './plataforma.guard';

export const PLATAFORMA_ROUTES: Routes = [
  {
    path: '',
    loadComponent: () => import('./plataforma-shell.component').then((module) => module.PlataformaShellComponent),
    children: [
      { path: '', canActivate: [consultaPlataformaGuard], loadComponent: () => import('./plataforma-dashboard.component').then((module) => module.PlataformaDashboardComponent) },
      { path: 'imagenes', loadComponent: () => import('../imagenes/catalogo-imagenes.component').then((module) => module.CatalogoImagenesComponent) },
      { path: 'negocios', canActivate: [consultaPlataformaGuard], loadComponent: () => import('./plataforma-negocios.component').then((module) => module.PlataformaNegociosComponent) },
      { path: 'cuentas', canActivate: [consultaPlataformaGuard], loadComponent: () => import('./plataforma-cuentas.component').then((module) => module.PlataformaCuentasComponent) },
      { path: 'negocios/:negocioId', canActivate: [consultaPlataformaGuard], loadComponent: () => import('./plataforma-negocio-detalle.component').then((module) => module.PlataformaNegocioDetalleComponent) },
    ],
  },
];
