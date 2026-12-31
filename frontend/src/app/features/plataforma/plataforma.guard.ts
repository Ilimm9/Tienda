import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';

import { AuthService, esCuentaPlataforma, inicioPlataforma } from '../auth/auth.service';

export const plataformaGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.asegurarSesion().pipe(
    map((usuario) =>
      esCuentaPlataforma(usuario)
        ? true
        : router.createUrlTree(['/sin-acceso']),
    ),
    catchError(() => of(router.createUrlTree(['/login']))),
  );
};

/** Resumen, Tiendas y Cuentas son de ADMIN_LECTURA; una cuenta que solo administra imágenes va a Imágenes. */
export const consultaPlataformaGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.asegurarSesion().pipe(
    map((usuario) => usuario.roles_plataforma?.includes('ADMIN_LECTURA') || router.createUrlTree([inicioPlataforma(usuario)])),
    catchError(() => of(router.createUrlTree(['/login']))),
  );
};

/** Una cuenta de plataforma no opera tiendas: fuera del panel siempre vuelve a él. */
export const fueraDePlataformaGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return auth.me().pipe(
    map(({ usuario }) =>
      esCuentaPlataforma(usuario)
        ? router.createUrlTree([inicioPlataforma(usuario)])
        : true,
    ),
    // Sin sesión decide authGuard, que manda a /login.
    catchError(() => of(true)),
  );
};
