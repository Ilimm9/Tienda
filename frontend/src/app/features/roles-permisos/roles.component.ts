import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink, RouterOutlet } from '@angular/router';
import { forkJoin } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { PERMISOS } from '../../contexto/permisos';
import { MiembroRolesComponent } from './miembro-roles.component';
import { RolResumen } from './rol.models';
import { RolService } from './rol.service';

@Component({
  selector: 'app-roles',
  imports: [RouterLink, RouterOutlet, MiembroRolesComponent],
  templateUrl: './roles.component.html',
  styleUrl: './roles.component.css',
})
export class RolesComponent {
  private readonly rolService = inject(RolService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly contexto = inject(ContextoService);

  readonly roles = signal<RolResumen[]>([]);
  readonly totalPermisos = signal(0);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);

  readonly negocioId = computed(() => this.contexto.negocio()?.id ?? '');
  readonly puedeGestionar = computed(() => this.contexto.puede(PERMISOS.rolGestionar));
  readonly puedeAsignar = computed(() => this.contexto.puede(PERMISOS.rolAsignar));

  /** `''` abre «Asignar roles» eligiendo persona; un id la abre con esa membresía (ruta miembros/:id). */
  readonly asignando = signal<string | null>(
    this.route.snapshot.paramMap?.get('membresiaId') ?? null,
  );
  private readonly entroPorRuta = Boolean(this.asignando());

  constructor() {
    this.cargar();
  }

  /** Lo llama el modal del rol al guardar. */
  recargar(): void {
    this.cargar();
  }

  cerrarAsignacion(recargar = false): void {
    this.asignando.set(null);
    if (recargar) this.cargar();
    if (this.entroPorRuta) void this.router.navigate(['/permisos/roles'], { replaceUrl: true });
  }

  private cargar(): void {
    const negocioId = this.negocioId();
    if (!negocioId) {
      this.loading.set(false);
      this.error.set('Selecciona un negocio para administrar sus roles.');
      return;
    }
    this.loading.set(true);
    this.error.set(null);
    forkJoin({
      roles: this.rolService.listar(negocioId, true),
      permisos: this.rolService.permisos(negocioId),
    }).subscribe({
      next: ({ roles, permisos }) => {
        this.roles.set(roles.items);
        this.totalPermisos.set(permisos.items.length);
        this.loading.set(false);
      },
      error: (response: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(
          response.status === 403
            ? 'No tienes permiso para ver los roles de este negocio.'
            : 'No fue posible cargar los roles.',
        );
      },
    });
  }
}
