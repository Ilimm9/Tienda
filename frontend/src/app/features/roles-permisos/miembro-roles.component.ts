import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { forkJoin } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { FeedbackService } from '../../shared/feedback/feedback.service';
import { ModalComponent } from '../../shared/ui/modal/modal.component';
import { MiembroRoles, RolApiError, RolResumen } from './rol.models';
import { RolService } from './rol.service';

/** Ventana «Asignar roles»: elige persona (o llega fijada por ruta) y marca sus roles. */
@Component({
  selector: 'app-miembro-roles',
  imports: [ModalComponent],
  templateUrl: './miembro-roles.component.html',
  styleUrl: './miembro-roles.component.css',
})
export class MiembroRolesComponent implements OnInit {
  private readonly rolService = inject(RolService);
  private readonly feedback = inject(FeedbackService);
  private readonly contexto = inject(ContextoService);

  /** Membresía fija; `null` deja elegir la persona en la ventana. */
  readonly membresiaId = input<string | null>(null);
  readonly cerrar = output<void>();
  readonly guardado = output<void>();

  readonly roles = signal<RolResumen[]>([]);
  readonly miembros = signal<MiembroRoles[]>([]);
  readonly elegida = signal('');
  readonly seleccionados = signal<Set<string>>(new Set());
  private readonly originales = signal<Set<string>>(new Set());
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);

  readonly miembro = computed(
    () => this.miembros().find((m) => m.membresia_id === this.elegida()) ?? null,
  );
  readonly cambiado = computed(() => {
    const actual = this.seleccionados();
    const antes = this.originales();
    return actual.size !== antes.size || [...actual].some((id) => !antes.has(id));
  });

  ngOnInit(): void {
    this.cargar();
  }

  get negocioId(): string {
    return this.contexto.negocio()?.id ?? '';
  }

  /** El rol de sistema (propietario) no se asigna desde aquí. */
  bloqueado(rol: RolResumen): boolean {
    return rol.es_rol_sistema;
  }

  elegir(membresiaId: string): void {
    this.elegida.set(membresiaId);
    const roles = new Set(this.miembro()?.roles ?? []);
    this.seleccionados.set(roles);
    this.originales.set(new Set(roles));
  }

  alternar(rol: RolResumen): void {
    if (this.bloqueado(rol)) return;
    const copia = new Set(this.seleccionados());
    if (copia.has(rol.id)) copia.delete(rol.id);
    else copia.add(rol.id);
    this.seleccionados.set(copia);
  }

  guardar(): void {
    const persona = this.miembro();
    if (!persona || !this.seleccionados().size || this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    this.rolService
      .asignarRoles(this.negocioId, persona.membresia_id, [...this.seleccionados()])
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.contexto.recargar().subscribe();
          this.feedback.success(
            'Roles actualizados',
            `${persona.nombre || persona.correo} ya tiene sus nuevos permisos.`,
          );
          this.guardado.emit();
        },
        error: (response: HttpErrorResponse) => {
          this.saving.set(false);
          const apiError = response.error as RolApiError | null;
          this.error.set(apiError?.mensaje ?? 'No fue posible actualizar los roles.');
        },
      });
  }

  private cargar(): void {
    const negocioId = this.negocioId;
    if (!negocioId) {
      this.loading.set(false);
      this.error.set('Selecciona un negocio para administrar sus roles.');
      return;
    }
    forkJoin({
      roles: this.rolService.listar(negocioId, false),
      miembros: this.rolService.miembros(negocioId),
    }).subscribe({
      next: ({ roles, miembros }) => {
        this.roles.set(roles.items);
        this.miembros.set(miembros.items);
        this.loading.set(false);
        const fija = this.membresiaId();
        if (fija) {
          if (miembros.items.some((m) => m.membresia_id === fija)) this.elegir(fija);
          else this.error.set('No fue posible encontrar la membresía solicitada.');
        }
      },
      error: (response: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(
          response.status === 403
            ? 'No tienes permiso para asignar roles en este negocio.'
            : 'No fue posible cargar las personas.',
        );
      },
    });
  }
}
