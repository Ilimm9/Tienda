import { Routes } from '@angular/router';

import { contextoGuard } from '../../contexto/contexto.guard';
import { soloPropietarioGuard } from '../productos/solo-propietario.guard';

export const CONFIGURACION_ROUTES: Routes = [
  { path: 'vistas', redirectTo: '/configuracion', pathMatch: 'full' },
  {
    path: '',
    canActivate: [contextoGuard, soloPropietarioGuard],
    loadComponent: () => import('./vistas.component').then((module) => module.VistasComponent),
  },
];
