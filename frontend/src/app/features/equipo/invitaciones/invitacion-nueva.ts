import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { PERMISOS } from '../../../contexto/permisos';
import { FeedbackService } from '../../../shared/feedback/feedback.service';
import { ModalComponent } from '../../../shared/ui/modal/modal.component';
import { RolResumen } from '../../roles-permisos/rol.models';
import { RolService } from '../../roles-permisos/rol.service';
import { EquipoDatos, VENCIMIENTO, accesoVigente } from '../equipo-datos';
import { InvitacionService } from '../invitacion.service';
import { Puesto } from '../puesto.models';
import { PuestoService } from '../puesto.service';

@Component({
  selector: 'app-invitacion-nueva',
  imports: [ModalComponent, FormsModule, RouterLink],
  templateUrl: './invitacion-nueva.html',
  styles: ['.st-control{min-height:2.75rem;border-radius:.625rem} b{color:var(--st-guinda-texto)}'],
})
export class InvitacionNueva {
  readonly datos = inject(EquipoDatos);
  private readonly servicio = inject(InvitacionService);
  private readonly router = inject(Router);
  private readonly feedback = inject(FeedbackService);
  private readonly parametros = inject(ActivatedRoute).snapshot.queryParamMap;
  readonly sucursal = computed(
    () =>
      this.datos.contexto
        .negocio()
        ?.sucursales.find((s) => s.id === this.parametros.get('sucursal')) ??
      this.datos.contexto.sucursal(),
  );
  readonly puedeCrearRol = computed(() => this.datos.contexto.puede(PERMISOS.rolGestionar));
  readonly puestos = signal<Puesto[]>([]);
  readonly roles = signal<RolResumen[]>([]);
  readonly error = signal('');
  readonly saving = signal(false);
  readonly invitables = computed(() =>
    this.datos
      .personas()
      .filter(
        (e) =>
          e.correo &&
          !e.tiene_cuenta &&
          !['suspendido', 'terminado'].includes(e.estado) &&
          !accesoVigente(e, this.datos.ahora()),
      ),
  );
  readonly empleadoId = signal(this.parametros.get('empleado') ?? '');
  readonly empleado = computed(() => this.invitables().find((e) => e.id === this.empleadoId()));
  readonly sugerido = computed(() => {
    const puesto = this.puestos().find((p) => p.id === this.empleado()?.puesto_id);
    return this.roles().find((r) => r.id === puesto?.rol_sugerido_id);
  });
  readonly rolId = linkedSignal(() => {
    this.empleadoId();
    return this.sugerido()?.id ?? '';
  });
  constructor() {
    const id = this.datos.negocioId()!;
    forkJoin({
      roles: inject(RolService).listar(id, false, true),
      puestos: inject(PuestoService).listar(id),
    }).subscribe({
      next: (r) => {
        this.roles.set(
          r.roles.items.filter((x) => x.activo && x.codigo.toUpperCase() !== 'PROPIETARIO'),
        );
        this.puestos.set(r.puestos.items);
      },
      error: () => this.error.set('No fue posible cargar los puestos y roles.'),
    });
  }
  cerrar() {
    return this.router.navigate(['/equipo/invitaciones'], { replaceUrl: true });
  }
  emitir() {
    const e = this.empleado(),
      s = this.sucursal(),
      rol = this.rolId();
    if (!e || !s || !rol || this.saving()) return;
    this.saving.set(true);
    this.servicio
      .crear(this.datos.negocioId()!, {
        empleado_id: e.id,
        sucursal_id: s.id,
        rol_predeterminado_id: rol,
      })
      .subscribe({
        next: async (r) => {
          this.datos.recargar();
          await this.cerrar();
          if (r.correo_enviado)
            this.feedback.exito(
              'Invitación enviada',
              'Le llegará un correo para crear su acceso.',
              VENCIMIENTO,
            );
          else this.feedback.error('No se pudo enviar el correo de invitación.');
        },
        error: (e) => {
          this.error.set(e.error?.mensaje || 'No fue posible enviar la invitación.');
          this.saving.set(false);
        },
      });
  }
}
