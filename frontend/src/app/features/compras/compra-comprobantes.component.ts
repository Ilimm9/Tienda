import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, input, OnDestroy, output, signal, untracked } from '@angular/core';

import { environment } from '../../../environments/environment';
import { ContextoService } from '../../contexto/contexto.service';
import { PERMISOS } from '../../contexto/permisos';
import { ArchivosService } from '../../shared/archivos/archivos.service';
import { CargaArchivosComponent } from '../../shared/archivos/carga-archivos.component';
import { ColaComprobantes } from '../../shared/archivos/cola-comprobantes';
import { MAXIMO_COMPROBANTES, PurchaseView } from './compras.models';
import { ComprasService } from './compras.service';

/** Comprobantes de una compra registrada: verlos, agregar y quitar. */
@Component({
  selector: 'app-compra-comprobantes',
  imports: [CargaArchivosComponent, DatePipe],
  template: `
    @if (compra().comprobantes?.length || puedeAgregar()) {
      <section class="st-ventana-seccion" aria-labelledby="compra-comprobantes-titulo">
        <h3 id="compra-comprobantes-titulo" tabindex="-1" class="st-ventana-seccion__titulo">Comprobantes</h3>
        @if (compra().comprobantes?.length) {
          <ul class="comprobantes" role="list">
            @for (comprobante of compra().comprobantes; track comprobante.id; let i = $index) {
              <li>
                <i class="pi" [class.pi-file-pdf]="comprobante.tipo === 'application/pdf'" [class.pi-image]="comprobante.tipo !== 'application/pdf'" aria-hidden="true"></i>
                <span class="comprobantes__nombre">{{ comprobante.tipo === 'application/pdf' ? 'PDF' : 'Foto' }} {{ i + 1 }}<small>{{ comprobante.creado_en | date: 'dd/MM/yyyy' }}</small></span>
                <a class="st-enlace comprobantes__accion" [href]="direccion(comprobante.id)" target="_blank" rel="noopener">Ver<span class="st-oculto"> comprobante {{ i + 1 }} en otra pestaña</span></a>
                @if (puedeEditar() && porQuitar() !== comprobante.id) {
                  <button type="button" class="st-enlace comprobantes__accion" (click)="preguntar(comprobante.id)">Quitar<span class="st-oculto"> comprobante {{ i + 1 }}</span></button>
                }
                @if (porQuitar() === comprobante.id) {
                  <div class="comprobantes__confirmar" role="group" [attr.aria-label]="'Quitar comprobante ' + (i + 1)">
                    <p>¿Quitarlo de la compra? Queda en el historial.</p>
                    <button type="button" class="st-boton" id="comprobante-conservar" [disabled]="quitando()" (click)="conservar()">Conservar</button>
                    <button type="button" class="st-boton st-boton--peligro" [disabled]="quitando()" (click)="quitar(comprobante.id)">Quitar</button>
                  </div>
                }
              </li>
            }
          </ul>
        } @else {
          <p class="comprobantes__vacio">Esta compra no tiene comprobantes.</p>
        }
        @if (error()) {
          <p class="comprobantes__error" role="alert">{{ error() }}</p>
        }
        @if (puedeAgregar()) {
          <app-carga-archivos
            aceptar="image/*,application/pdf"
            ayuda="Foto o PDF, hasta 5 por compra."
            [camara]="true"
            [multiple]="true"
            [elementos]="cola.elementos()"
            [bloqueado]="libres() <= 0"
            (elegidos)="agregar($event)"
            (quitar)="cola.quitar($event)"
            (reintentar)="cola.reintentar($event)"
          />
        }
      </section>
    }
  `,
  styles: `
    .comprobantes { display: flex; flex-direction: column; margin: 0; padding: 0; list-style: none; }
    .comprobantes li { display: flex; flex-wrap: wrap; align-items: center; gap: 0.625rem; padding: 0.375rem 0; border-bottom: 0.0625rem solid var(--st-linea-suave); font-size: 0.875rem; }
    .comprobantes .pi { color: var(--st-texto-sec); }
    .comprobantes__nombre { flex: 1; color: var(--st-tinta); font-weight: 600; }
    .comprobantes__nombre small { margin-left: 0.5rem; color: var(--st-texto-sec); font-size: 0.8125rem; font-weight: 400; }
    .comprobantes__accion { display: inline-flex; min-height: 2.25rem; align-items: center; padding: 0 0.5rem; }
    .comprobantes__vacio { margin: 0; color: var(--st-texto-sec); font-size: 0.875rem; }
    .comprobantes__confirmar { display: flex; flex: 1 1 100%; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 0.5rem; }
    .comprobantes__confirmar p { flex: 1 1 100%; margin: 0; color: var(--st-texto-sec); }
    .comprobantes__error { margin: 0; color: var(--st-guinda); font-size: 0.875rem; }
    @media (pointer: coarse) { .comprobantes__accion { min-height: 2.75rem; } }
  `,
})
export class CompraComprobantesComponent implements OnDestroy {
  private readonly service = inject(ComprasService);
  private readonly context = inject(ContextoService);
  private readonly archivos = inject(ArchivosService);
  readonly compra = input.required<PurchaseView>();
  /** Se agregó o quitó un comprobante: hay que volver a leer la compra. */
  readonly cambio = output<void>();
  readonly disponible = signal(false);
  readonly quitando = signal(false);
  /** La confirmación va en el renglón: una alerta quedaría detrás de la ventana de la compra. */
  readonly porQuitar = signal<string | null>(null);
  readonly error = signal('');

  readonly puedeEditar = computed(() => this.context.puede(PERMISOS.compraEditar) && this.compra().estado !== 'SUSPENDIDA');
  readonly puedeAgregar = computed(() => this.disponible() && this.puedeEditar());
  readonly cola = new ColaComprobantes(this.archivos, {
    firmar: (anuncio) => this.service.firmarComprobante(this.negocio(), anuncio, this.compra().id),
    terminar: (id) => this.service.agregarComprobante(this.negocio(), this.compra().id, id),
    alTerminar: (id) => {
      this.cola.quitar(id);
      this.cambio.emit();
    },
  });
  readonly libres = computed(() => MAXIMO_COMPROBANTES - (this.compra().comprobantes?.length ?? 0) - this.cola.elementos().length);

  constructor() {
    effect((alLimpiar) => {
      const negocio = this.context.negocio()?.id;
      if (!negocio) return;
      const consulta = untracked(() => this.archivos.disponibles(negocio).subscribe((d) => this.disponible.set(d.comprobantes)));
      alLimpiar(() => consulta.unsubscribe());
    });
  }

  ngOnDestroy(): void {
    this.cola.vaciar();
  }

  private negocio(): string {
    return this.context.negocio()?.id ?? '';
  }

  /** El servidor revisa el acceso y redirige a una dirección que vence en 5 minutos. */
  direccion(archivoId: string): string {
    return `${environment.apiUrl}/negocios/${this.negocio()}/compras/${this.compra().id}/comprobantes/${archivoId}`;
  }

  agregar(archivos: File[]): void {
    const libres = Math.max(0, this.libres());
    this.error.set(archivos.length > libres ? 'Hasta 5 comprobantes por compra.' : '');
    this.cola.agregar(archivos.slice(0, libres));
  }

  preguntar(archivoId: string): void {
    this.error.set('');
    this.porQuitar.set(archivoId);
    this.enfocar('comprobante-conservar');
  }

  conservar(): void {
    this.porQuitar.set(null);
    this.enfocar('compra-comprobantes-titulo');
  }

  quitar(archivoId: string): void {
    this.quitando.set(true);
    this.service.quitarComprobante(this.negocio(), this.compra().id, archivoId).subscribe({
      next: () => {
        this.quitando.set(false);
        this.conservar();
        this.cambio.emit();
      },
      error: (r) => {
        this.quitando.set(false);
        this.error.set(r.error?.mensaje ?? 'No se quitó el comprobante. Intenta de nuevo.');
      },
    });
  }

  private enfocar(id: string): void {
    setTimeout(() => document.getElementById(id)?.focus());
  }
}
