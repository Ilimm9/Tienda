import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { FeedbackService } from '../../shared/feedback/feedback.service';
import { EncabezadoComponent } from '../../shared/ui/encabezado/encabezado.component';
import { SucursalesComponent } from '../sucursales/sucursales.component';
import { SucursalFormComponent } from '../sucursales/sucursal-form.component';
import { NegocioFormComponent } from './negocio-form.component';
import { ApiErrorResponse, NegocioResumen } from './negocio.models';
import { NegocioService } from './negocio.service';
import { ContextoService } from '../../contexto/contexto.service';
import { AvisoEspacioComponent } from '../alta-inicial/aviso-espacio.component';
import { CodigoPermiso, PERMISOS } from '../../contexto/permisos';

@Component({
  selector: 'app-negocios',
  imports: [CommonModule, EncabezadoComponent, AvisoEspacioComponent, SucursalesComponent, NegocioFormComponent, SucursalFormComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './negocios.component.html',
  styleUrl: './negocios.component.css',
})
export class NegociosComponent {
  private readonly negocioService = inject(NegocioService);
  private readonly feedback = inject(FeedbackService);
  private readonly router = inject(Router);

  readonly negocios = signal<NegocioResumen[]>([]);
  readonly loading = signal(true);
  readonly processingId = signal<string | null>(null);
  readonly error = signal<string | null>(null);
  private readonly ruta = inject(ActivatedRoute);
  readonly parametros = toSignal(this.ruta.paramMap, { initialValue: this.ruta.snapshot.paramMap });
  readonly modal = this.ruta.snapshot.data['modal'];
  private readonly filtro = signal<'activo' | 'archivado'>('activo');
  readonly solicitado = computed(() => this.parametros().get('negocioId'));
  readonly porId = computed(() => this.negocios().find(n => n.id === this.solicitado()));
  readonly estado = computed(() => this.porId()?.estado ?? (this.negocios().length === 1 ? this.negocios()[0].estado : this.filtro()));
  readonly visibles = computed(() => this.negocios().filter(n => n.estado === this.estado()));
  readonly elegido = computed(() => this.solicitado() ? this.porId() : this.visibles()[0]);
  readonly estados = [
    { valor: 'activo', etiqueta: 'Activos' },
    { valor: 'archivado', etiqueta: 'Archivados' },
  ] as const;
  private readonly contexto = inject(ContextoService);
  readonly P = PERMISOS;
  readonly puedeCrear = this.contexto.puedeCrearNegocio;

  /** Un negocio archivado no está en el contexto: ahí decide ser propietario. */
  puedeEn(business: NegocioResumen, codigo: CodigoPermiso): boolean {
    return this.contexto.puedeEn(business.id, codigo, business.tipo_miembro === 'propietario');
  }

  constructor() {
    if (this.ruta.snapshot.queryParamMap.get('estado') === 'archivado') this.filtro.set('archivado');
    this.load();
  }

  iniciales(nombre: string): string {
    return (
      nombre
        .trim()
        .split(/\s+/)
        .map((palabra) => palabra[0])
        .join('')
        .slice(0, 2)
        .toUpperCase() || 'N'
    );
  }

  setStatus(status: 'activo' | 'archivado'): void {
    this.filtro.set(status);
    if (this.solicitado()) {
      const primero = this.negocios().find(n => n.estado === status);
      void this.router.navigate(primero ? ['/negocios', primero.id] : ['/negocios'], { queryParams: { estado: status } });
    }
  }

  cantidad(estado: string): number {
    return this.negocios().filter(n => n.estado === estado).length;
  }

  async archive(business: NegocioResumen): Promise<void> {
    const confirmed = await this.feedback.confirmDanger({
      titulo: `Archivar ${business.nombre_comercial}`,
      descripcion:
        'El negocio dejará de estar disponible para operar, pero sus datos se conservarán.',
      textoConfirmar: 'Sí, archivar',
    });
    if (!confirmed) return;

    this.processingId.set(business.id);
    this.error.set(null);
    this.negocioService.archivar(business.id).subscribe({
      next: () => {
        this.processingId.set(null);
        this.contexto.recargar().subscribe();
        this.feedback.success('Negocio archivado');
        this.load();
      },
      error: (response: HttpErrorResponse) => {
        this.processingId.set(null);
        this.feedback.error(
          'No fue posible archivar el negocio',
          this.errorMessage(response, 'Intenta nuevamente.'),
        );
      },
    });
  }

  restore(business: NegocioResumen): void {
    this.processingId.set(business.id);
    this.error.set(null);
    this.negocioService.restaurar(business.id).subscribe({
      next: () => {
        this.processingId.set(null);
        this.contexto.recargar().subscribe();
        this.feedback.success('Negocio restaurado');
        this.load();
      },
      error: (response: HttpErrorResponse) => {
        this.processingId.set(null);
        this.feedback.error(
          'No fue posible restaurar el negocio',
          this.errorMessage(response, 'Intenta nuevamente.'),
        );
      },
    });
  }

  private load(): void {
    this.loading.set(true);
    this.error.set(null);
    forkJoin([this.negocioService.listar('activo'), this.negocioService.listar('archivado')]).subscribe({
      next: ([activos, archivados]) => {
        this.negocios.set([...activos.items, ...archivados.items]);
        this.loading.set(false);
      },
      error: (response: HttpErrorResponse) => {
        this.loading.set(false);
        this.error.set(this.errorMessage(response, 'No fue posible cargar tus negocios.'));
      },
    });
  }

  private errorMessage(response: HttpErrorResponse, fallback: string): string {
    return (response.error as ApiErrorResponse | null)?.mensaje ?? fallback;
  }
}
