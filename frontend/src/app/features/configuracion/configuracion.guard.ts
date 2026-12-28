import { inject } from '@angular/core';
import { CanActivateFn, RedirectCommand, Router } from '@angular/router';
import { map } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { nombreDeSeccion } from '../../contexto/permiso.guard';
import { PERMISOS } from '../../contexto/permisos';

/** Entra el propietario o quien puede configurar precios; cada uno ve sus pestañas. La API sigue autorizando. */
export const configuracionGuard: CanActivateFn = (route) => {
  const contexto = inject(ContextoService);
  const router = inject(Router);
  return contexto.asegurarInicializado().pipe(
    map((estado) => {
      if (estado === 'error' || contexto.negocio()?.tipo_miembro === 'propietario' || contexto.puede(PERMISOS.precioConfigurar)) return true;
      return new RedirectCommand(router.createUrlTree(['/sin-acceso'], { queryParams: { seccion: nombreDeSeccion(route) } }), {
        skipLocationChange: true,
      });
    }),
  );
};
