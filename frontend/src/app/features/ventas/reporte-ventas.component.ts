import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { ContextoService } from '../../contexto/contexto.service';
import { FeedbackService } from '../../shared/feedback/feedback.service';
import { EncabezadoComponent } from '../../shared/ui/encabezado/encabezado.component';
import { FiltroPeriodo, PeriodoComponent } from '../../shared/ui/periodo/periodo.component';
import { guardarArchivo } from '../compras/compras.service';
import { hoyEnNegocio } from '../../shared/fecha-negocio';
import { textoCantidad } from '../../shared/medida';
import { medidasVendidas } from './venta-calculos';
import { ReporteVentas } from './ventas.models';
import { VentasService } from './ventas.service';

const formatoDinero = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

/** Qué vendió cada persona en el periodo, con sus productos y descarga a Excel. */
@Component({
  selector: 'app-reporte-ventas',
  standalone: true,
  imports: [EncabezadoComponent, PeriodoComponent],
  templateUrl: './reporte-ventas.component.html',
  styles: `
    .filtros {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    /* Contiene el texto oculto, que si no ensancha la página en móvil. */
    .st-tabla-desplazable,
    .filtros label {
      position: relative;
    }
    .st-cifra {
      flex-basis: 11rem;
    }
    .sucursal {
      width: auto;
      max-width: 100%;
    }
    .detalle {
      padding: 4px 0 12px;
    }
    .persona {
      text-align: left;
      white-space: nowrap;
    }
  `,
})
export class ReporteVentasComponent {
  private readonly service = inject(VentasService);
  private readonly contexto = inject(ContextoService);
  private readonly feedback = inject(FeedbackService);

  readonly sucursales = computed(() => this.contexto.negocio()?.sucursales ?? []);
  /** Vacía reúne todas las sucursales que la persona puede ver. */
  readonly sucursalId = signal(this.contexto.sucursal()?.id ?? '');
  readonly filtro = signal<FiltroPeriodo>({ periodo: 'hoy' });
  readonly reporte = signal<ReporteVentas | null>(null);
  readonly error = signal<string | null>(null);
  readonly descargando = signal(false);
  readonly abierta = signal<string | null>(null);
  readonly conUtilidad = computed(() => this.reporte()?.totales.utilidad !== undefined);
  readonly columnas = computed(() => (this.conUtilidad() ? 10 : 9));
  readonly medidas = medidasVendidas;
  readonly textoCantidad = textoCantidad;
  private peticion?: Subscription;

  constructor() {
    effect(() => {
      const listo = this.contexto.negocio();
      this.sucursalId();
      this.filtro();
      if (listo) untracked(() => this.cargar());
    });
  }

  cargar(): void {
    const negocio = this.contexto.negocio()?.id;
    if (!negocio) return;
    this.peticion?.unsubscribe();
    this.reporte.set(null);
    this.error.set(null);
    this.peticion = this.service.reporte(negocio, this.sucursalId(), this.filtro()).subscribe({
      next: (reporte) => this.reporte.set(reporte),
      error: (respuesta) =>
        this.error.set(respuesta.error?.mensaje ?? 'No fue posible cargar el reporte. Intenta de nuevo.'),
    });
  }

  descargar(): void {
    const negocio = this.contexto.negocio()?.id;
    if (!negocio || this.descargando()) return;
    this.descargando.set(true);
    this.service.exportarReporte(negocio, this.sucursalId(), this.filtro()).subscribe({
      next: (archivo) => {
        guardarArchivo(archivo, `ventas-${hoyEnNegocio(this.contexto.negocio()?.zona_horaria)}.xlsx`);
        this.descargando.set(false);
      },
      error: () => {
        this.descargando.set(false);
        this.feedback.error('No fue posible descargar el reporte');
      },
    });
  }

  alternar(usuarioId: string): void {
    this.abierta.update((actual) => (actual === usuarioId ? null : usuarioId));
  }

  dinero(pesos: number | undefined): string {
    return pesos === undefined ? '—' : formatoDinero.format(pesos);
  }
}
