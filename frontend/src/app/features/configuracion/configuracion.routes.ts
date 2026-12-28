import { Routes } from '@angular/router';

import { contextoGuard } from '../../contexto/contexto.guard';
import { configuracionGuard } from './configuracion.guard';

export const CONFIGURACION_ROUTES: Routes = [
  { path: 'vistas', redirectTo: '/configuracion', pathMatch: 'full' },
  {
    path: '',
    canActivate: [contextoGuard, configuracionGuard],
    loadComponent: () => import('./configuracion.component').then((module) => module.ConfiguracionComponent),
  },
];
