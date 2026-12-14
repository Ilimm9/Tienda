import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink, RouterOutlet } from '@angular/router';
import { catchError, forkJoin, map, of } from 'rxjs';
import { PERMISOS } from '../../contexto/permisos';
import { InvitacionService } from './invitacion.service';
import { AsignacionService } from './asignacion.service';
import { EmpleadoResumen } from './empleado.models';
import { EquipoDatos, fechaCorta, horas } from './equipo-datos';
import { formatoTelefono } from './numero-empleado';
import { PaginadorEquipo } from './paginador-equipo';
import { iniciales, ETIQUETA_ESTADO_EMPLEADO } from './presentacion';
import { VentanaRolComponent } from './ventana-rol.component';

export function accesoEmpleado(e: EmpleadoResumen, ahora: number) {
  const invitacion = e.ultima_invitacion;
  if (e.tiene_cuenta)
    return {
      grupo: 'cuenta',
      texto: 'Con cuenta',
      nota: invitacion?.aceptada_en ? 'Aceptó el ' + fechaCorta(invitacion.aceptada_en) : '',
    };
  if (invitacion && ['pendiente', 'expirada'].includes(invitacion.estado)) {
    const h = horas(invitacion.expira_en, ahora);
    if (h) return { grupo: 'espera', texto: 'Invitación enviada', nota: 'Reenviar en ' + h + ' h' };
    return {
      grupo: 'enviar',
      texto: 'Invitación vencida',
      nota: 'Venció el ' + fechaCorta(invitacion.expira_en),
      accion: 'Reenviar',
    };
  }
  return e.correo
    ? { grupo: 'enviar', texto: 'Sin invitar', accion: 'Invitar' }
    : { grupo: 'otro', texto: 'Sin correo', accion: 'Agregar correo' };
}

@Component({
  selector: 'app-empleados',
  imports: [RouterLink, RouterOutlet, VentanaRolComponent, PaginadorEquipo],
  templateUrl: './empleados.component.html',
  styleUrl: './listas-equipo.css',
})
export class EmpleadosComponent {
  readonly datos = inject(EquipoDatos);
  private readonly asignaciones = inject(AsignacionService);
  readonly puedeEditar = computed(() => this.datos.contexto.puede(PERMISOS.empleadoGestionar));
  readonly puedeVerRol = computed(() => this.datos.contexto.puede(PERMISOS.rolVer));
  readonly rol = signal('');
  readonly iniciales = iniciales;
  readonly telefono = formatoTelefono;
  readonly etiquetas = { ...ETIQUETA_ESTADO_EMPLEADO, terminado: 'Terminado' };
  readonly estado = signal('');
  readonly acceso = signal('');
  readonly buscar = signal('');
  // La pestaña de invitaciones solo lista la sucursal activa. Aquí también
  // hacen falta los roles de invitaciones de otras sucursales del negocio.
  private readonly invitaciones = inject(InvitacionService);
  private readonly pendientesNegocio = rxResource({
    params: () => {
      const id = this.datos.negocioId();
      if (!id || !this.datos.contexto.puede(PERMISOS.invitacionVer)) return undefined;
      const falta = this.datos
        .personas()
        .some(
          (e) =>
            e.ultima_invitacion &&
            ['pendiente', 'expirada'].includes(e.ultima_invitacion.estado) &&
            !this.datos
              .pendientes()
              .some(
                (i) =>
                  i.empleado_id === e.id &&
                  Date.parse(i.expira_en) === Date.parse(e.ultima_invitacion!.expira_en),
              ),
        );
      return falta && !this.datos.invitaciones.isLoading() ? id : undefined;
    },
    stream: ({ params }) =>
      this.invitaciones.listar(params, { sinAceptar: true }).pipe(map((r) => r.items)),
    defaultValue: [],
  });
  readonly filas = computed(() => {
    const ahora = this.datos.ahora();
    const pendientes = [
      ...this.datos.pendientes(),
      ...(this.pendientesNegocio.error() ? [] : this.pendientesNegocio.value()),
    ];
    return this.datos.personas().map((e) => {
      const i = pendientes.find(
        (i) =>
          i.empleado_id === e.id &&
          Date.parse(i.expira_en) === Date.parse(e.ultima_invitacion?.expira_en ?? ''),
      );
      const roles = e.tiene_cuenta
        ? (e.roles ?? [])
        : i?.rol_predeterminado_id
          ? [{ id: i.rol_predeterminado_id, nombre: i.nombre_rol }]
          : [];
      return { e, i, roles, acceso: accesoEmpleado(e, ahora) };
    });
  });
  readonly estados = computed(() =>
    [
      ['', 'Todos'],
      ['activo', 'Activos'],
      ['pendiente', 'Pendientes'],
      ['suspendido', 'Suspendidos'],
      ['terminado', 'Terminados'],
    ].map(([valor, texto]) => ({
      valor,
      texto,
      total: this.datos.personas().filter((e) => !valor || e.estado === valor).length,
    })),
  );
  readonly accesos = computed(() =>
    [
      ['', 'Todos los accesos'],
      ['cuenta', 'Con cuenta'],
      ['espera', 'Esperando respuesta'],
      ['enviar', 'Puedes invitar o reenviar'],
    ].map(([valor, texto]) => ({
      valor,
      texto,
      total: this.filas().filter((x) => !valor || x.acceso.grupo === valor).length,
    })),
  );
  readonly filtrados = computed(() => {
    const q = this.buscar().trim().toLowerCase();
    return this.filas().filter(
      ({ e, acceso }) =>
        (!this.estado() || e.estado === this.estado()) &&
        (!this.acceso() || acceso.grupo === this.acceso()) &&
        [e.nombre_completo, e.numero_empleado, e.correo].join(' ').toLowerCase().includes(q),
    );
  });
  readonly pagina = linkedSignal(() => {
    this.buscar();
    this.estado();
    this.acceso();
    this.datos.personas();
    return 1;
  });
  readonly visibles = computed(() =>
    this.filtrados().slice((this.pagina() - 1) * 10, this.pagina() * 10),
  );
  // La API de asignaciones opera por empleado. Solo consultamos la página visible.
  private readonly idsVisibles = computed(() =>
    this.visibles()
      .map((x) => x.e.id)
      .join(','),
  );
  readonly sucursales = rxResource({
    params: () => {
      const negocio = this.datos.negocioId();
      const ids = this.idsVisibles();
      return negocio && ids && this.datos.contexto.puede(PERMISOS.asignacionVer)
        ? { negocio, ids }
        : undefined;
    },
    stream: ({ params }) =>
      forkJoin(
        Object.fromEntries(
          params.ids.split(',').map((id) => [
            id,
            this.asignaciones.listar(params.negocio, id).pipe(
              map(
                (r) => (r.items.find((a) => a.es_principal) ?? r.items[0])?.nombre_sucursal ?? null,
              ),
              catchError(() => of(null)),
            ),
          ]),
        ),
      ) as import('rxjs').Observable<Record<string, string | null>>,
    defaultValue: {} as Record<string, string | null>,
  });
}
