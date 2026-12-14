import { Component, computed, inject, input, output } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { PERMISOS } from '../../contexto/permisos';
import { ModalComponent } from '../../shared/ui/modal/modal.component';
import { RolService } from '../roles-permisos/rol.service';
import { seccionesPermisos } from '../roles-permisos/secciones';
import { EquipoDatos } from './equipo-datos';

@Component({
  selector: 'app-ventana-rol',
  imports: [ModalComponent, RouterLink],
  template: ` <app-modal
    variante="st"
    [titulo]="rol.error() ? 'Rol' : (rol.value()?.nombre ?? 'Cargando…')"
    (cerrar)="cerrar.emit()"
  >
    <span modal-contexto class="st-etiqueta">Rol</span>
    @if (rol.error() || datos.catalogo.error()) {
      <p role="alert">No fue posible consultar el rol.</p>
    } @else if (rol.value(); as r) {
      @if (r.descripcion) {
        <p>{{ r.descripcion }}</p>
      }
      <div>
        @for (fila of filas(); track fila.nombre) {
          @if (fila.acciones) {
            <div class="permiso-rol">
              <strong>{{ fila.nombre }}</strong
              ><span>{{ fila.acciones }}</span>
            </div>
          }
        }
      </div>
      @if (sinAcceso()) {
        <span class="st-etiqueta">Sin acceso a {{ sinAcceso() }}</span>
      }
    }
    @if (!rol.error() && rol.value(); as r) {
      <span modal-pie class="st-etiqueta personas"
        >{{ r.total_miembros }}
        {{ r.total_miembros === 1 ? 'persona tiene' : 'personas tienen' }} este rol</span
      >
    }
    @if (puede()) {
      <a modal-pie class="st-boton st-boton--secundario" routerLink="/permisos/roles"
        >Ver en Permisos</a
      >
    }
    <button modal-pie type="button" class="st-boton st-boton--primario" (click)="cerrar.emit()">
      Listo
    </button>
  </app-modal>`,
  styles: [
    `
      p {
        margin: 0;
        color: var(--st-texto-2);
      }
      .permiso-rol {
        display: flex;
        justify-content: space-between;
        gap: 1rem;
        padding: 0.75rem 0;
      }
      .permiso-rol + .permiso-rol {
        border-top: 0.0625rem solid var(--st-linea-suave);
      }
      .permiso-rol span {
        text-align: right;
        color: var(--st-texto-2);
      }
      strong {
        font-weight: 500;
      }
      .personas {
        margin-right: auto;
      }
    `,
  ],
})
export class VentanaRolComponent {
  readonly datos = inject(EquipoDatos);
  private readonly servicio = inject(RolService);
  readonly id = input.required<string>();
  readonly cerrar = output<void>();
  readonly puede = computed(() => this.datos.contexto.puede(PERMISOS.rolVer));
  readonly rol = rxResource({
    params: () => (this.puede() ? { id: this.id(), negocio: this.datos.negocioId()! } : undefined),
    stream: ({ params }) => this.servicio.obtener(params.negocio, params.id),
  });
  readonly filas = computed(() => {
    const ids = new Set(this.rol.value()?.permisos);
    return seccionesPermisos(this.datos.catalogo.value()).map((s) => ({
      nombre: s.nombre,
      acciones: [s.ver, ...s.acciones]
        .filter((p) => p && ids.has(p.id))
        .map((p) => p!.texto)
        .join(' · '),
    }));
  });
  readonly sinAcceso = computed(() =>
    new Intl.ListFormat('es').format(
      this.filas()
        .filter((s) => !s.acciones)
        .map((s) => s.nombre),
    ),
  );
}
