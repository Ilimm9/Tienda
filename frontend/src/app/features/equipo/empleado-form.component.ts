import { ModalComponent } from '../../shared/ui/modal/modal.component';
import { EquipoDatos, VENCIMIENTO } from './equipo-datos';
import { VentanaRolComponent } from './ventana-rol.component';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom, forkJoin, of } from 'rxjs';

import { CambiosPendientesService } from '../../contexto/cambios-pendientes.service';
import { ContextoService } from '../../contexto/contexto.service';
import { PERMISOS } from '../../contexto/permisos';
import { FeedbackService } from '../../shared/feedback/feedback.service';
import {
  enfocarPrimerInvalido,
  fechaNoFutura,
  sinSoloEspacios,
} from '../../shared/formularios/formulario';
import { RolResumen } from '../roles-permisos/rol.models';
import { RolService } from '../roles-permisos/rol.service';
import { AsignacionResumen } from './asignacion.models';
import { AsignacionService } from './asignacion.service';
import { EmpleadoApiError, EmpleadoDetalle } from './empleado.models';
import { EmpleadoService } from './empleado.service';
import { InvitacionService } from './invitacion.service';
import { digitosTelefono, formatoTelefono, siguienteNumero } from './numero-empleado';
import { CREAR_NUEVO } from './presentacion';
import { Puesto } from './puesto.models';
import { PuestoService } from './puesto.service';

type CampoEmpleado =
  | 'nombre'
  | 'segundo_nombre'
  | 'primer_apellido'
  | 'segundo_apellido'
  | 'correo'
  | 'telefono'
  | 'puesto_id'
  | 'numero_empleado'
  | 'contratado_en';

const MENSAJES: Record<CampoEmpleado, string> = {
  nombre: 'Usa entre 2 y 100 caracteres.',
  segundo_nombre: 'Usa hasta 100 caracteres.',
  primer_apellido: 'Usa entre 2 y 100 caracteres.',
  segundo_apellido: 'Usa hasta 100 caracteres.',
  correo: 'Escribe un correo válido, como nombre@correo.mx.',
  telefono: 'Escribe 10 dígitos, sin lada.',
  puesto_id: 'Elige un puesto activo del catálogo.',
  numero_empleado: 'Usa hasta 40 caracteres: letras, números, guion o guion bajo.',
  contratado_en: 'La fecha no puede ser posterior a hoy.',
};

// El rol propietario nunca se delega por invitación; el servidor también lo rechaza.
const CODIGO_ROL_PROPIETARIO = 'PROPIETARIO';

@Component({
  selector: 'app-empleado-form',
  imports: [ModalComponent, ReactiveFormsModule, VentanaRolComponent],
  styleUrl: './empleado-form.component.css',
  templateUrl: './empleado-form.component.html',
})
export class EmpleadoFormComponent {
  private readonly empleadoService = inject(EmpleadoService);
  private readonly puestoService = inject(PuestoService);
  private readonly asignacionService = inject(AsignacionService);
  private readonly invitacionService = inject(InvitacionService);
  private readonly rolService = inject(RolService);
  private readonly feedback = inject(FeedbackService);
  private readonly contexto = inject(ContextoService);
  private readonly cambiosPendientes = inject(CambiosPendientesService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly campos = Object.keys(MENSAJES) as CampoEmpleado[];
  readonly rotulos: Record<CampoEmpleado, string> = {
    nombre: 'Nombre',
    segundo_nombre: 'Segundo nombre',
    primer_apellido: 'Apellidos',
    segundo_apellido: 'Segundo apellido',
    telefono: 'Teléfono',
    correo: 'Correo',
    puesto_id: 'Puesto',
    contratado_en: 'Fecha de contratación',
    numero_empleado: 'Código',
  };
  readonly empleadoId = this.route.snapshot.paramMap.get('empleadoId') ?? '';
  readonly editing = Boolean(this.empleadoId);
  readonly empleado = signal<EmpleadoDetalle | null>(null);
  readonly loading = signal(this.editing);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly fieldErrors = signal<Record<string, string>>({});

  private readonly datos = inject(EquipoDatos);
  readonly invitar = signal(false);
  readonly verRol = signal(false);
  readonly puestos = signal<Puesto[]>([]);
  readonly asignaciones = signal<AsignacionResumen[]>([]);
  readonly seleccion = signal<string[]>([]);
  readonly roles = signal<RolResumen[]>([]);
  readonly rolId = signal('');
  readonly rol = computed(() => this.roles().find((r) => r.id === this.rolId()));
  readonly sucursales = computed(() => this.contexto.negocio()?.sucursales ?? []);
  readonly principal = computed(() => this.sucursales().find((s) => s.id === this.seleccion()[0]));
  readonly puedeAsignar = computed(() => this.contexto.puede(PERMISOS.asignacionEditar));
  readonly puedeVerSucursales = computed(() => this.contexto.puede(PERMISOS.asignacionVer));
  readonly puedeInvitar = computed(
    () =>
      !this.editing &&
      this.puedeAsignar() &&
      this.contexto.puede([PERMISOS.invitacionEnviar, PERMISOS.rolVer]),
  );
  readonly puedeCrearPuesto = computed(() => this.contexto.puede(PERMISOS.empleadoGestionar));
  readonly puedeCrearRol = computed(() => this.contexto.puede(PERMISOS.rolGestionar));
  readonly CREAR_NUEVO = CREAR_NUEVO;
  /** Último puesto elegido a mano; null mientras solo esté el cargado del empleado. */
  private puestoAnterior: string | null = null;
  readonly opcionesPuesto = computed(() =>
    this.puestos().filter((p) => p.activo || p.id === this.empleado()?.puesto_id),
  );
  readonly form = this.fb.nonNullable.group({
    // Los límites repiten los del backend (`empleado_service.go`) para avisar antes de enviar.
    numero_empleado: ['', Validators.pattern(/^\s*[A-Za-z0-9][A-Za-z0-9_-]{0,39}\s*$/)],
    nombre: [
      '',
      [Validators.required, sinSoloEspacios, Validators.minLength(2), Validators.maxLength(100)],
    ],
    segundo_nombre: ['', Validators.maxLength(100)],
    primer_apellido: [
      '',
      [Validators.required, sinSoloEspacios, Validators.minLength(2), Validators.maxLength(100)],
    ],
    segundo_apellido: ['', Validators.maxLength(100)],
    correo: ['', [Validators.email, Validators.maxLength(254)]],
    telefono: ['', [Validators.required, Validators.pattern(/^\d{2} \d{4} \d{4}$/)]],
    puesto_id: [''],
    contratado_en: ['', fechaNoFutura],
  });

  readonly valores = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  readonly puesto = computed(() => this.puestos().find((p) => p.id === this.valores().puesto_id));
  readonly sugerido = computed(() =>
    this.roles().find((r) => r.id === this.puesto()?.rol_sugerido_id),
  );
  readonly bloqueado = computed(
    () =>
      this.loading() ||
      this.saving() ||
      (this.editing && !this.empleado()) ||
      (this.invitar() && (!this.valores().correo?.trim() || !this.rol() || !this.principal())),
  );

  constructor() {
    const id = this.negocioId;
    this.invitar.set(this.puedeInvitar());
    const activa = this.contexto.sucursal();
    if (!this.editing && activa && this.puedeAsignar()) this.seleccion.set([activa.id]);
    this.loading.set(true);
    forkJoin({
      puestos: this.puestoService.listar(id),
      empleado: this.editing ? this.empleadoService.obtener(id, this.empleadoId) : of(null),
      asignaciones:
        this.editing && this.puedeVerSucursales()
          ? this.asignacionService.listar(id, this.empleadoId)
          : of({ items: [] }),
    }).subscribe({
      next: ({ puestos, empleado, asignaciones }) => {
        this.puestos.set(puestos.items);
        if (empleado) {
          this.empleado.set(empleado);
          this.asignaciones.set(asignaciones.items);
          this.seleccion.set(
            [...asignaciones.items]
              .sort((a, b) => Number(b.es_principal) - Number(a.es_principal))
              .map((a) => a.sucursal_id),
          );
          this.form.patchValue({
            numero_empleado: empleado.numero_empleado ?? '',
            nombre: empleado.nombre,
            segundo_nombre: empleado.segundo_nombre ?? '',
            primer_apellido: empleado.primer_apellido,
            segundo_apellido: empleado.segundo_apellido ?? '',
            correo: empleado.correo ?? '',
            telefono: formatoTelefono(empleado.telefono),
            puesto_id: empleado.puesto_id ?? '',
            contratado_en: empleado.contratado_en?.slice(0, 10) ?? '',
          });
        }
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set('No fue posible cargar los datos del empleado.');
      },
    });
    if (this.puedeInvitar())
      this.rolService.listar(id, false, true).subscribe({
        next: (r) => {
          this.roles.set(
            r.items.filter((x) => x.activo && x.codigo.toUpperCase() !== CODIGO_ROL_PROPIETARIO),
          );
          this.rolId.set(this.sugerido()?.id ?? '');
        },
        error: () => this.error.set('No fue posible cargar los roles.'),
      });
    inject(DestroyRef).onDestroy(
      this.cambiosPendientes.registrar(() => this.form.dirty && !this.saving()),
    );
  }
  /** «+ Crear nuevo puesto…» lleva a Puestos; si hay datos sin guardar, pide confirmación. */
  async alElegirPuesto(): Promise<void> {
    const control = this.form.controls.puesto_id;
    if (control.value !== CREAR_NUEVO) {
      this.puestoAnterior = control.value;
      this.rolId.set(this.sugerido()?.id ?? '');
      return;
    }
    control.setValue(this.puestoAnterior ?? this.empleado()?.puesto_id ?? '');
    const pendientes = Object.entries(this.form.controls).some(
      ([campo, item]) => campo !== 'puesto_id' && item.dirty,
    );
    const salir =
      !pendientes ||
      (await this.feedback.confirmDanger({
        titulo: '¿Salir para crear un puesto?',
        descripcion: 'Lo que capturaste en este formulario no se guardará.',
        textoConfirmar: 'Ir a Puestos',
        tono: 'neutro',
        textoCancelar: 'Seguir aquí',
      }));
    if (salir) void this.router.navigate(['/permisos/puestos']);
  }

  async elegirRol(valor: string) {
    if (valor === CREAR_NUEVO) {
      if (
        !this.form.dirty ||
        (await this.feedback.confirmDanger({
          titulo: '¿Salir para crear un rol?',
          descripcion: 'Lo que capturaste no se guardará.',
          textoConfirmar: 'Ir a Roles',
          tono: 'neutro',
        }))
      )
        void this.router.navigate(['/permisos/roles/nuevo']);
    } else this.rolId.set(valor);
  }

  /** Mantiene el teléfono como `55 1234 5678` mientras se escribe. */
  formatearTelefono(): void {
    const control = this.form.controls.telefono;
    control.setValue(formatoTelefono(control.value));
  }

  /** Propone el siguiente número con las iniciales de la sucursal elegida (o la del contexto). */
  generarNumero(): void {
    const sucursalId = this.principal()?.id || this.contexto.sucursal()?.id;
    const sucursal =
      this.sucursales().find((item) => item.id === sucursalId) ?? this.contexto.sucursal();
    const control = this.form.controls.numero_empleado;
    control.setValue(
      siguienteNumero(
        sucursal?.nombre ?? '',
        this.datos.personas().map((e) => e.numero_empleado),
      ),
    );
    control.markAsDirty();
  }

  get negocioId(): string {
    return this.contexto.negocio()?.id ?? '';
  }

  hasError(control: CampoEmpleado): boolean {
    const field = this.form.controls[control];
    return (field.touched && field.invalid) || Boolean(this.fieldErrors()[control]);
  }

  /** El mensaje del servidor tiene prioridad: describe un rechazo que el formulario no puede anticipar. */
  mensaje(control: CampoEmpleado): string {
    return this.fieldErrors()[control] || MENSAJES[control];
  }

  alternarSucursal(id: string, marcada: boolean) {
    this.seleccion.update((ids) => (marcada ? [...ids, id] : ids.filter((x) => x !== id)));
    this.form.markAsDirty();
  }
  cerrar() {
    return this.router.navigate(['/equipo/empleados'], { replaceUrl: true });
  }
  async suspender() {
    if (
      this.saving() ||
      !(await this.feedback.confirmDanger({
        titulo: '¿Suspender empleado?',
        descripcion: 'Se suspenderá su acceso al negocio.',
        textoConfirmar: 'Suspender',
      }))
    )
      return;
    this.saving.set(true);
    try {
      await firstValueFrom(
        this.empleadoService.actualizar(this.negocioId, this.empleadoId, { estado: 'suspendido' }),
      );
      this.datos.recargar();
      await this.cerrar();
      this.feedback.success('Empleado suspendido');
    } catch {
      this.error.set('No fue posible suspender al empleado.');
      this.saving.set(false);
    }
  }

  private async guardarSucursales(negocio: string, id: string, seleccion: string[]) {
    if (!this.puedeAsignar() || (this.editing && !this.puedeVerSucursales())) return;
    const actuales = this.asignaciones();
    for (const sucursal_id of seleccion) {
      const previa = actuales.find((a) => a.sucursal_id === sucursal_id);
      const es_principal = seleccion[0] === sucursal_id;
      if (!previa)
        await firstValueFrom(
          this.asignacionService.asignar(negocio, id, { sucursal_id, es_principal }),
        );
      else if (es_principal && !previa.es_principal)
        await firstValueFrom(this.asignacionService.establecerPrincipal(negocio, id, previa.id));
    }
    for (const a of actuales) {
      if (!seleccion.includes(a.sucursal_id))
        await firstValueFrom(this.asignacionService.finalizar(negocio, id, a.id));
    }
  }
  async submit() {
    if (this.bloqueado()) return;
    this.form.markAllAsTouched();
    this.error.set(null);
    this.fieldErrors.set({});
    if (this.form.invalid) {
      enfocarPrimerInvalido(this.host.nativeElement);
      return;
    }
    const value = this.form.getRawValue();
    const payload = {
      numero_empleado: this.opcional(value.numero_empleado),
      nombre: value.nombre.trim(),
      segundo_nombre: this.opcional(value.segundo_nombre),
      primer_apellido: value.primer_apellido.trim(),
      segundo_apellido: this.opcional(value.segundo_apellido),
      correo: this.opcional(value.correo),
      telefono: this.opcional(digitosTelefono(value.telefono)),
      puesto_id: value.puesto_id || null,
      contratado_en: this.opcional(value.contratado_en),
    };
    const negocio = this.negocioId;
    const principal = this.principal(),
      rol = this.rol(),
      invitar = this.invitar(),
      seleccion = this.seleccion();
    this.saving.set(true);
    let empleado: EmpleadoDetalle;
    try {
      empleado = await firstValueFrom(
        this.editing
          ? this.empleadoService.actualizar(negocio, this.empleadoId, payload)
          : this.empleadoService.crear(negocio, payload),
      );
    } catch (e) {
      const api = (e as HttpErrorResponse).error as EmpleadoApiError;
      this.fieldErrors.set(api?.campos ?? {});
      this.error.set(api?.mensaje ?? 'No fue posible guardar el empleado.');
      this.saving.set(false);
      return;
    }
    this.form.markAsPristine();
    let fallo = '';
    try {
      await this.guardarSucursales(negocio, empleado.id, seleccion);
    } catch {
      fallo = 'Empleado guardado, pero no se pudieron actualizar las sucursales.';
    }
    if (!fallo && invitar && principal && rol) {
      try {
        const respuesta = await firstValueFrom(
          this.invitacionService.crear(negocio, {
            empleado_id: empleado.id,
            rol_predeterminado_id: rol.id,
            sucursal_id: principal.id,
          }),
        );
        if (!respuesta.correo_enviado)
          fallo = 'Empleado guardado, pero no se pudo enviar la invitación';
      } catch {
        fallo = 'Empleado guardado, pero no se pudo enviar la invitación';
      }
    }
    this.datos.recargar();
    await this.cerrar();
    if (fallo) this.feedback.error(fallo);
    else if (this.editing)
      this.feedback.exito(
        'Cambios guardados',
        'Se actualizaron los datos de ' + empleado.nombre_completo + '.',
      );
    else if (invitar && principal && rol)
      this.feedback.exito(
        'Empleado guardado',
        'Le enviamos la invitación a ' +
          payload.correo +
          ' como ' +
          rol.nombre +
          ' en ' +
          principal.nombre +
          '.',
        VENCIMIENTO,
      );
    else this.feedback.exito('Empleado guardado', 'Puedes invitarlo después desde Equipo.');
  }
  private opcional(valor: string) {
    return valor.trim() || null;
  }
}
