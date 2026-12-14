import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';

import { ContextoService } from '../../../contexto/contexto.service';
import { PERMISOS } from '../../../contexto/permisos';
import { FeedbackService } from '../../../shared/feedback/feedback.service';
import { ModalComponent } from '../../../shared/ui/modal/modal.component';
import { RolResumen } from '../../roles-permisos/rol.models';
import { RolService } from '../../roles-permisos/rol.service';
import { EmpleadoService } from '../empleado.service';
import { CREAR_NUEVO } from '../presentacion';
import { Puesto } from '../puesto.models';
import { PuestoService } from '../puesto.service';

/** Datos del modal: `id` vacío al crear. */
interface Edicion {
  id: string;
  nombre: string;
  rol: string;
  activo: boolean;
}

@Component({
  selector: 'app-puestos',
  imports: [ModalComponent],
  templateUrl: './puestos.html',
  styleUrl: './puestos.css',
})
export class Puestos {
  private readonly puestoService = inject(PuestoService);
  private readonly empleadoService = inject(EmpleadoService);
  private readonly rolService = inject(RolService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);
  readonly contexto = inject(ContextoService);

  readonly puestos = signal<Puesto[]>([]);
  readonly roles = signal<RolResumen[]>([]);
  /** Empleados por puesto (sin contar terminados). */
  readonly conteo = signal<Record<string, number>>({});
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal<string | null>(null);
  readonly errorModal = signal<string | null>(null);
  readonly buscar = signal('');
  readonly vista = signal<'activo' | 'inactivo'>('activo');
  readonly edicion = signal<Edicion | null>(null);

  readonly negocioId = computed(() => this.contexto.negocio()?.id ?? '');
  readonly puedeGestionar = computed(() => this.contexto.puede(PERMISOS.empleadoGestionar));
  readonly puedeVerRoles = computed(() => this.contexto.puede(PERMISOS.rolVer));
  readonly puedeCrearRol = computed(() => this.contexto.puede(PERMISOS.rolGestionar));
  readonly CREAR_NUEVO = CREAR_NUEVO;

  readonly vistas = computed(() =>
    (
      [
        ['activo', 'Activos'],
        ['inactivo', 'Inactivos'],
      ] as const
    ).map(([valor, texto]) => ({
      valor,
      texto,
      total: this.puestos().filter((p) => p.activo === (valor === 'activo')).length,
    })),
  );
  readonly visibles = computed(() => {
    const q = normalizar(this.buscar());
    return this.puestos().filter(
      (p) => p.activo === (this.vista() === 'activo') && normalizar(p.nombre).includes(q),
    );
  });

  /** Aviso inmediato; el servidor vuelve a comprobarlo sin distinguir mayúsculas. */
  readonly duplicado = computed(() => {
    const e = this.edicion();
    const nombre = normalizar(e?.nombre ?? '');
    return (
      Boolean(nombre) &&
      this.puestos().some((p) => p.id !== e?.id && normalizar(p.nombre) === nombre)
    );
  });

  /** «Cajera» frente a «Cajero»: mismo inicio, distinto nombre. Solo sugiere, no bloquea. */
  readonly parecido = computed<string | null>(() => {
    const e = this.edicion();
    const nombre = normalizar(e?.nombre ?? '');
    if (nombre.length < 4 || this.duplicado()) return null;
    const raiz = nombre.slice(0, 4);
    return (
      this.puestos().find((p) => p.id !== e?.id && normalizar(p.nombre).startsWith(raiz))
        ?.nombre ?? null
    );
  });

  readonly sucio = computed(() => {
    const e = this.edicion();
    if (!e) return false;
    const p = this.puestos().find((x) => x.id === e.id);
    return p
      ? p.nombre !== e.nombre || (p.rol_sugerido_id ?? '') !== e.rol || p.activo !== e.activo
      : Boolean(e.nombre.trim() || e.rol);
  });

  constructor() {
    this.cargar();
  }

  nombreRol(id: string | null): string {
    return this.roles().find((rol) => rol.id === id)?.nombre ?? '';
  }

  abrir(p?: Puesto): void {
    this.errorModal.set(null);
    this.edicion.set(
      p
        ? { id: p.id, nombre: p.nombre, rol: p.rol_sugerido_id ?? '', activo: p.activo }
        : { id: '', nombre: '', rol: '', activo: true },
    );
  }

  cambiar(cambios: Partial<Edicion>): void {
    this.edicion.update((e) => (e ? { ...e, ...cambios } : e));
    this.errorModal.set(null);
  }

  /** «+ Crear nuevo rol…» lleva a Roles. */
  elegirRol(valor: string): void {
    if (valor === CREAR_NUEVO) void this.router.navigate(['/permisos/roles/nuevo']);
    else this.cambiar({ rol: valor });
  }

  guardar(): void {
    const e = this.edicion();
    if (!e || this.saving() || this.duplicado()) return;
    const nombre = e.nombre.trim();
    if (nombre.length < 2) {
      this.errorModal.set('Usa entre 2 y 120 caracteres.');
      return;
    }
    this.saving.set(true);
    const rol = e.rol || null;
    const peticion = e.id
      ? this.puestoService.actualizar(this.negocioId(), e.id, {
          nombre,
          rol_sugerido_id: rol,
          activo: e.activo,
        })
      : this.puestoService.crear(this.negocioId(), { nombre, rol_sugerido_id: rol });
    peticion.subscribe({
      next: (puesto) => {
        this.saving.set(false);
        this.puestos.update((items) =>
          [...items.filter((p) => p.id !== puesto.id), puesto].sort((a, b) =>
            a.nombre.localeCompare(b.nombre),
          ),
        );
        this.edicion.set(null);
        this.feedback.success(e.id ? 'Puesto actualizado' : 'Puesto agregado');
      },
      error: (response: HttpErrorResponse) => {
        this.saving.set(false);
        this.errorModal.set(this.mensaje(response));
      },
    });
  }

  private cargar(): void {
    const negocioId = this.negocioId();
    if (!negocioId) {
      this.loading.set(false);
      this.error.set('Selecciona un negocio para administrar sus puestos.');
      return;
    }
    this.puestoService.listar(negocioId).subscribe({
      next: ({ items }) => {
        this.puestos.set(items);
        this.loading.set(false);
      },
      error: (response: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(
          response.status === 403
            ? 'No tienes permiso para ver los puestos.'
            : 'No fue posible cargar los puestos.',
        );
      },
    });
    this.empleadoService.listar(negocioId).subscribe({
      next: ({ items }) => {
        const conteo: Record<string, number> = {};
        for (const e of items)
          if (e.puesto_id && e.estado !== 'terminado')
            conteo[e.puesto_id] = (conteo[e.puesto_id] ?? 0) + 1;
        this.conteo.set(conteo);
      },
    });
    if (this.puedeVerRoles()) {
      this.rolService.listar(negocioId).subscribe({
        next: ({ items }) =>
          this.roles.set(
            items.filter((rol) => rol.activo && rol.codigo.toUpperCase() !== 'PROPIETARIO'),
          ),
      });
    }
  }

  private mensaje(response: HttpErrorResponse): string {
    const cuerpo = response.error as { mensaje?: string; campos?: Record<string, string> } | null;
    return cuerpo?.campos?.['nombre']
      ? `El nombre ${cuerpo.campos['nombre']}.`
      : (cuerpo?.mensaje ?? 'No fue posible guardar el puesto.');
  }
}

function normalizar(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('es')
    .replace(/\s+/g, ' ')
    .trim();
}
