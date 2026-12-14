import { Component, computed, inject } from '@angular/core';

import { ContextoService } from '../../contexto/contexto.service';
import { AuthService } from '../auth/auth.service';
import { inicialesUsuario, nombreCompleto } from './nombre-usuario';

/** Mi cuenta: datos personales de la sesión, solo lectura por ahora. */
@Component({
  selector: 'app-cuenta',
  templateUrl: './cuenta.component.html',
  styleUrl: './cuenta.component.css',
})
export class CuentaComponent {
  private readonly auth = inject(AuthService);
  readonly contexto = inject(ContextoService);
  readonly usuario = this.auth.currentUser;
  readonly nombre = computed(() => nombreCompleto(this.usuario()));
  readonly iniciales = computed(() => inicialesUsuario(this.usuario()));
}
