import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, ElementRef, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom, forkJoin, of } from 'rxjs';

import { CambiosPendientesService } from '../../contexto/cambios-pendientes.service';
import { ContextoService } from '../../contexto/contexto.service';
import { FeedbackService } from '../../shared/feedback/feedback.service';
import { enfocarPrimerInvalido, sinSoloEspacios } from '../../shared/formularios/formulario';
import { ModalComponent } from '../../shared/ui/modal/modal.component';
import { RolesComponent } from './roles.component';
import { completarDependencias, Permiso, RolApiError, RolDetalle } from './rol.models';
import { RolService } from './rol.service';
import { seccionesPermisos } from './secciones';

@Component({
  selector: 'app-rol-form',
  imports: [ReactiveFormsModule, ModalComponent],
  templateUrl: './rol-form.component.html',
  styleUrl: './rol-form.component.css',
})
export class RolFormComponent {
  private readonly rolService = inject(RolService);
  private readonly feedback = inject(FeedbackService);
  private readonly contexto = inject(ContextoService);
  private readonly cambiosPendientes = inject(CambiosPendientesService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly fb = inject(FormBuilder);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** La lista de Roles queda detrás del modal; se recarga al guardar. */
  private readonly lista = inject(RolesComponent, { optional: true });

  readonly rolId = this.route.snapshot.paramMap.get('rolId') ?? '';
  readonly editing = Boolean(this.rolId);
  readonly catalogo = signal<Permiso[]>([]);
  readonly secciones = computed(() => seccionesPermisos(this.catalogo()));
  readonly seleccionados = signal<Set<string>>(new Set());
  readonly rol = signal<RolDetalle | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly fieldErrors = signal<Record<string, string>>({});

  readonly form = this.fb.nonNullable.group({
    // Mismo formato que valida el backend; se envía en mayúsculas.
    codigo: [
      '',
      [Validators.required, Validators.pattern(/^\s*[A-Za-z0-9][A-Za-z0-9_-]{1,59}\s*$/)],
    ],
    nombre: [
      '',
      [Validators.required, sinSoloEspacios, Validators.minLength(2), Validators.maxLength(120)],
    ],
    descripcion: [''],
    activo: [true],
  });

  constructor() {
    this.cargar();
    const baja = this.cambiosPendientes.registrar(() => this.form.dirty && !this.saving());
    inject(DestroyRef).onDestroy(baja);
  }

  get negocioId(): string {
    return this.contexto.negocio()?.id ?? '';
  }

  marcado(permiso: Permiso | undefined): boolean {
    return Boolean(permiso && this.seleccionados().has(permiso.id));
  }

  /** Apagar «Ver» apaga sus acciones; encenderlo solo enciende la lectura. */
  alternarVer(seccion: ReturnType<typeof seccionesPermisos>[number]): void {
    const ver = seccion.ver;
    if (!ver) return;
    if (this.marcado(ver)) this.quitar([ver.id, ...seccion.acciones.map((a) => a.id)]);
    else this.agregar([ver.id]);
  }

  /** Marcar una acción enciende «Ver» de su sección (y lo que el catálogo exija). */
  alternarAccion(seccion: ReturnType<typeof seccionesPermisos>[number], accion: Permiso): void {
    if (this.marcado(accion)) this.quitar([accion.id]);
    else this.agregar(seccion.ver ? [accion.id, seccion.ver.id] : [accion.id]);
  }

  private agregar(ids: string[]): void {
    const copia = new Set(this.seleccionados());
    ids.forEach((id) => copia.add(id));
    this.seleccionados.set(completarDependencias(copia, this.catalogo()));
    this.form.markAsDirty();
  }

  /** Quita los permisos y, en cascada, los que dependían de ellos. */
  private quitar(ids: string[]): void {
    const copia = new Set(this.seleccionados());
    const quitados = new Set(ids);
    ids.forEach((id) => copia.delete(id));
    let cambio = true;
    while (cambio) {
      cambio = false;
      for (const permiso of this.catalogo()) {
        if (!copia.has(permiso.id)) continue;
        const requeridos = completarDependencias(new Set([permiso.id]), this.catalogo());
        if ([...quitados].some((id) => requeridos.has(id))) {
          copia.delete(permiso.id);
          quitados.add(permiso.id);
          cambio = true;
        }
      }
    }
    this.seleccionados.set(copia);
    this.form.markAsDirty();
  }

  hasError(control: 'codigo' | 'nombre'): boolean {
    const field = this.form.controls[control];
    return (field.touched && field.invalid) || Boolean(this.fieldErrors()[control]);
  }

  cerrar(): Promise<boolean> {
    return this.router.navigate(['/permisos/roles'], { replaceUrl: true });
  }

  /** «Desactivar» / «Activar» guarda de inmediato con el resto de los datos. */
  async alternarActivo(): Promise<void> {
    const activar = !this.form.controls.activo.value;
    if (
      !activar &&
      !(await this.feedback.confirmDanger({
        titulo: `¿Desactivar ${this.rol()?.nombre}?`,
        descripcion: 'Ya no podrá asignarse ni elegirse al invitar.',
        textoConfirmar: 'Desactivar',
      }))
    )
      return;
    this.form.controls.activo.setValue(activar);
    await this.submit();
  }

  async eliminar(): Promise<void> {
    const rol = this.rol();
    if (
      !rol ||
      this.saving() ||
      !(await this.feedback.confirmDanger({
        titulo: `Eliminar ${rol.nombre}`,
        descripcion: 'El rol dejará de estar disponible para asignarse a nuevos miembros.',
        textoConfirmar: 'Sí, eliminar',
      }))
    )
      return;
    this.saving.set(true);
    try {
      await firstValueFrom(this.rolService.eliminar(this.negocioId, rol.id));
      this.terminar('Rol eliminado');
    } catch (e) {
      this.saving.set(false);
      this.error.set(
        ((e as HttpErrorResponse).error as RolApiError | null)?.mensaje ??
          'No fue posible eliminar el rol.',
      );
    }
  }

  async submit(): Promise<void> {
    this.form.markAllAsTouched();
    this.error.set(null);
    this.fieldErrors.set({});
    if (this.form.invalid || !this.seleccionados().size) {
      enfocarPrimerInvalido(this.host.nativeElement);
      return;
    }
    if (this.saving()) return;

    const value = this.form.getRawValue();
    const permisos = [...this.seleccionados()];
    let autorizarDependencias = false;
    const anteriores = new Set(this.rol()?.permisos ?? []);
    const faltantes = [...completarDependencias(anteriores, this.catalogo())].filter(
      (id) => !anteriores.has(id),
    );
    if (this.editing && faltantes.some((id) => this.seleccionados().has(id))) {
      autorizarDependencias = await this.feedback.confirmDanger({
        titulo: 'Autorizar ampliación de este rol existente',
        descripcion: `Se completarán lecturas que antes no tenía. Afecta a ${this.rol()?.total_miembros ?? 0} personas.`,
        textoConfirmar: 'Autorizar esta ampliación',
        tono: 'neutro',
      });
      if (!autorizarDependencias) return;
    }
    this.saving.set(true);
    const request = this.editing
      ? this.rolService.actualizar(this.negocioId, this.rolId, {
          nombre: value.nombre.trim(),
          descripcion: value.descripcion.trim() || null,
          activo: value.activo,
          permisos,
          autorizar_dependencias_existentes: autorizarDependencias,
        })
      : this.rolService.crear(this.negocioId, {
          codigo: value.codigo.trim().toUpperCase(),
          nombre: value.nombre.trim(),
          descripcion: value.descripcion.trim() || null,
          permisos,
        });

    request.subscribe({
      next: () => this.terminar(this.editing ? 'Rol actualizado' : 'Rol registrado'),
      error: (response: HttpErrorResponse) => {
        this.saving.set(false);
        const apiError = response.error as RolApiError | null;
        this.error.set(apiError?.mensaje ?? 'No fue posible guardar el rol.');
        this.fieldErrors.set(apiError?.campos ?? {});
      },
    });
  }

  private terminar(mensaje: string): void {
    this.saving.set(false);
    this.form.markAsPristine();
    this.contexto.recargar().subscribe();
    this.lista?.recargar();
    this.feedback.success(mensaje);
    void this.cerrar();
  }

  private cargar(): void {
    const negocioId = this.negocioId;
    if (!negocioId) {
      this.loading.set(false);
      this.error.set('Selecciona un negocio para administrar sus roles.');
      return;
    }
    forkJoin({
      permisos: this.rolService.permisos(negocioId),
      rol: this.editing ? this.rolService.obtener(negocioId, this.rolId) : of(null),
    }).subscribe({
      next: ({ permisos, rol }) => {
        this.catalogo.set(permisos.items);
        if (rol) {
          this.rol.set(rol);
          this.form.patchValue({
            codigo: rol.codigo,
            nombre: rol.nombre,
            descripcion: rol.descripcion ?? '',
            activo: rol.activo,
          });
          this.form.controls.codigo.disable();
          this.seleccionados.set(new Set(rol.permisos));
        }
        this.loading.set(false);
      },
      error: (response: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(
          response.status === 403
            ? 'No tienes permiso para administrar roles en este negocio.'
            : 'No fue posible cargar el rol.',
        );
      },
    });
  }
}
