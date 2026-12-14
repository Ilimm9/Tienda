import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Observable, forkJoin } from 'rxjs';
import { ContextoService } from '../../contexto/contexto.service';
import { CodigoPermiso, PERMISOS } from '../../contexto/permisos';
import { FeedbackService } from '../../shared/feedback/feedback.service';
import { NegocioResumen } from '../negocios/negocio.models';
import { SucursalResumen } from './sucursal.models';
import { SucursalService } from './sucursal.service';

@Component({
  selector: 'app-sucursales',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sucursales.component.html',
  styleUrl: './sucursales.component.css',
})
export class SucursalesComponent implements OnInit {
  readonly negocio = input.required<NegocioResumen>();
  private readonly servicio = inject(SucursalService);
  private readonly contexto = inject(ContextoService);
  private readonly feedback = inject(FeedbackService);
  readonly P = PERMISOS;
  readonly estado = signal<'activo' | 'archivado'>('activo');
  readonly buscar = signal('');
  readonly estados = [{ valor: 'activo', etiqueta: 'Activas' }, { valor: 'archivado', etiqueta: 'Archivadas' }] as const;
  readonly grupos = signal<{ activo: SucursalResumen[]; archivado: SucursalResumen[] }>({ activo: [], archivado: [] });
  readonly visibles = computed(() => {
    const texto = this.buscar().trim().toLocaleLowerCase();
    return this.grupos()[this.estado()].filter(s => [s.nombre, s.codigo].some(v => v.toLocaleLowerCase().includes(texto)));
  });
  readonly loading = signal(true);
  readonly error = signal('');
  readonly procesando = signal(false);

  ngOnInit(): void { this.cargar(); }

  puede(permiso: CodigoPermiso): boolean {
    const n = this.negocio();
    return n.estado === 'activo' && this.contexto.puedeEn(n.id, permiso, n.tipo_miembro === 'propietario');
  }

  async cambiarEstado(s: SucursalResumen): Promise<void> {
    if (this.procesando() || !this.puede(PERMISOS.negocioArchivar)) return;
    const activa = s.estado === 'activo';
    if (activa && !await this.feedback.confirmDanger({ titulo: 'Archivar ' + s.nombre, descripcion: 'Se conservarán sus datos.', textoConfirmar: 'Sí, archivar' })) return;
    this.procesando.set(true);
    const id = this.negocio().id;
    const peticion: Observable<unknown> = activa ? this.servicio.archivar(id, s.id) : this.servicio.restaurar(id, s.id);
    peticion.subscribe({
      next: () => {
        this.procesando.set(false);
        this.feedback.success(activa ? 'Sucursal archivada' : 'Sucursal restaurada');
        this.contexto.recargar().subscribe();
        this.cargar();
      },
      error: e => {
        this.procesando.set(false);
        this.feedback.error(e.error?.mensaje ?? 'No fue posible cambiar el estado de la sucursal.');
      },
    });
  }

  private cargar(): void {
    const id = this.negocio().id;
    this.loading.set(true);
    forkJoin({ activo: this.servicio.listar(id, 'activo'), archivado: this.servicio.listar(id, 'archivado') }).subscribe({
      next: ({ activo, archivado }) => {
        this.grupos.set({ activo: activo.items, archivado: archivado.items });
        this.loading.set(false);
      },
      error: e => {
        this.error.set(e.error?.mensaje ?? 'No fue posible cargar las sucursales.');
        this.loading.set(false);
      },
    });
  }
}
