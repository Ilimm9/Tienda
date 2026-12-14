import { computed, inject, Injectable, signal } from '@angular/core';
import { rxResource, toSignal } from '@angular/core/rxjs-interop';
import { interval, map } from 'rxjs';
import { ContextoService } from '../../contexto/contexto.service';
import { PERMISOS } from '../../contexto/permisos';
import { FeedbackService } from '../../shared/feedback/feedback.service';
import { RolService } from '../roles-permisos/rol.service';
import { EmpleadoService } from './empleado.service';
import { InvitacionResumen } from './invitacion.models';
import { InvitacionService } from './invitacion.service';

export const VENCIMIENTO = 'El enlace vence en 72 horas.';
export function horas(fecha: string, ahora: number) {
  return Math.max(0, Math.ceil((Date.parse(fecha) - ahora) / 3600000));
}
export function fechaCorta(fecha: string, hora = false) {
  const fechaLocal = new Date(fecha);
  const zona = { timeZone: 'America/Mexico_City' };
  // formatToParts evita depender del separador que use cada motor («02-dic», «02 dic.»).
  const partes = new Intl.DateTimeFormat('es-MX', { ...zona, day: '2-digit', month: 'short' })
    .formatToParts(fechaLocal)
    .reduce<Record<string, string>>((a, p) => ({ ...a, [p.type]: p.value }), {});
  const dia = `${partes['day']} ${partes['month'].replace('.', '')}`;
  return hora
    ? dia +
        ', ' +
        fechaLocal.toLocaleTimeString('es-MX', {
          ...zona,
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        })
    : dia;
}
export const sinAceptar = (i: InvitacionResumen) =>
  i.estado === 'pendiente' || i.estado === 'expirada';

/** Una carga por contexto para ambas pestañas y sus contadores. */
@Injectable()
export class EquipoDatos {
  readonly contexto = inject(ContextoService);
  private readonly personal = inject(EmpleadoService);
  private readonly enlaces = inject(InvitacionService);
  private readonly roles = inject(RolService);
  private readonly feedback = inject(FeedbackService);
  readonly ahora = toSignal(interval(30000).pipe(map(() => Date.now())), {
    initialValue: Date.now(),
  });
  readonly negocioId = computed(() => this.contexto.negocio()?.id);
  readonly enviando = signal(false);
  readonly error = signal('');
  readonly empleados = rxResource({
    params: () => (this.contexto.puede(PERMISOS.empleadoVer) ? this.negocioId() : undefined),
    stream: ({ params }) => this.personal.listar(params).pipe(map((r) => r.items)),
    defaultValue: [],
  });
  readonly invitaciones = rxResource({
    params: () => {
      const negocio = this.negocioId(),
        sucursalId = this.contexto.sucursal()?.id;
      return negocio && sucursalId && this.contexto.puede(PERMISOS.invitacionVer)
        ? { negocio, sucursalId }
        : undefined;
    },
    stream: ({ params }) =>
      this.enlaces
        .listar(params.negocio, { sucursalId: params.sucursalId })
        .pipe(map((r) => r.items)),
    defaultValue: [],
  });
  readonly catalogo = rxResource({
    params: () => (this.contexto.puede(PERMISOS.rolVer) ? this.negocioId() : undefined),
    stream: ({ params }) => this.roles.permisos(params).pipe(map((r) => r.items)),
    defaultValue: [],
  });
  readonly personas = computed(() => (this.empleados.error() ? [] : this.empleados.value()));
  readonly lista = computed(() => (this.invitaciones.error() ? [] : this.invitaciones.value()));
  readonly pendientes = computed(() => this.lista().filter(sinAceptar));
  readonly puedeEnviar = computed(() => this.contexto.puede(PERMISOS.invitacionEnviar));
  readonly puedeInvitar = computed(() =>
    this.contexto.puede([
      PERMISOS.invitacionVer,
      PERMISOS.invitacionEnviar,
      PERMISOS.empleadoVer,
      PERMISOS.rolVer,
    ]),
  );
  recargar() {
    this.empleados.reload();
    this.invitaciones.reload();
  }
  reenviar(i: InvitacionResumen) {
    const negocio = this.negocioId();
    if (
      !negocio ||
      !this.puedeEnviar() ||
      this.enviando() ||
      !sinAceptar(i) ||
      horas(i.expira_en, Date.now())
    )
      return;
    this.error.set('');
    this.enviando.set(true);
    this.enlaces.reenviar(negocio, i.id).subscribe({
      next: (r) => {
        this.enviando.set(false);
        this.recargar();
        if (r.correo_enviado)
          this.feedback.exito(
            'Invitación enviada',
            'Le llegará un correo para crear su acceso.',
            VENCIMIENTO,
          );
        else this.error.set('No se pudo enviar el correo de invitación.');
      },
      error: (e) => {
        this.enviando.set(false);
        this.error.set(e.error?.mensaje || 'No fue posible reenviar la invitación.');
        if (e.status === 409) this.recargar();
      },
    });
  }
}

export function accesoVigente(e: import('./empleado.models').EmpleadoResumen, ahora: number) {
  const i = e.ultima_invitacion;
  return i?.estado === 'pendiente' && horas(i.expira_en, ahora) > 0;
}
