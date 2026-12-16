import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { ContextoService } from '../../contexto/contexto.service';
import { FechaMexicoPipe } from '../../shared/fecha-mexico.pipe';
import { textoCantidad } from '../../shared/medida';
import { EncabezadoComponent } from '../../shared/ui/encabezado/encabezado.component';
import { FiltroPeriodo, PeriodoComponent } from '../../shared/ui/periodo/periodo.component';
import { ListadoMermas, MermasService } from './mermas.service';

const formatoDinero = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

/** Mercancía perdida en la sucursal activa y lo que costó. */
@Component({
  selector: 'app-mermas',
  standalone: true,
  imports: [EncabezadoComponent, FechaMexicoPipe, PeriodoComponent, RouterLink],
  template: `
    <main class="st-pagina">
      <div class="st-pagina__contenido">
        <app-encabezado titulo="Mermas" />
        <p class="st-ayuda nota">
          Lo que se perdió en {{ sucursal()?.nombre }}. Para registrar una, usa «Registrar merma» en
          <a class="st-enlace" routerLink="/catalogo/productos">Productos</a>.
        </p>
        <app-periodo (cambio)="filtro.set($event)" />
        @if (error(); as mensaje) {
          <p class="st-aviso st-aviso--guinda" role="alert">
            {{ mensaje }} <button type="button" class="st-enlace" (click)="cargar()">Reintentar</button>
          </p>
        } @else {
          @if (conDinero()) {
            <section class="st-cifras" aria-label="Total del periodo">
              <div class="st-cifra">
                <span class="st-cifra__rotulo">Perdido a costo</span>
                <span class="st-cifra__valor">{{ dinero(listado()?.perdido) }}</span>
                @if (listado()?.sin_costo; as sinCosto) {
                  <span class="st-cifra__nota">
                    {{ sinCosto }} {{ sinCosto === 1 ? 'merma sin costo no se suma' : 'mermas sin costo no se suman' }}
                  </span>
                }
              </div>
            </section>
          }
          <div class="st-tarjeta st-tabla-desplazable">
            <table class="st-tabla">
              <thead>
                <tr>
                  <th scope="col">Fecha</th>
                  <th scope="col">Producto</th>
                  <th scope="col" class="st-tabla__num">Cantidad</th>
                  <th scope="col">Motivo</th>
                  <th scope="col">Registró</th>
                  @if (conDinero()) {
                    <th scope="col" class="st-tabla__num">Perdido</th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (merma of listado()?.items; track merma.id) {
                  <tr>
                    <td class="fecha">{{ merma.creado_en | fechaMexico: 'dd/MM/yyyy HH:mm' }}</td>
                    <td class="st-tabla__fuerte">{{ merma.producto }}</td>
                    <td class="st-tabla__num">{{ cantidad(merma.cantidad, merma.venta_por) }}</td>
                    <td>{{ merma.motivo }}</td>
                    <td>{{ merma.usuario }}</td>
                    @if (conDinero()) {
                      <td class="st-tabla__num">{{ merma.perdido === undefined ? 'Sin costo' : dinero(merma.perdido) }}</td>
                    }
                  </tr>
                } @empty {
                  <tr>
                    <td class="st-tabla__vacia" [attr.colspan]="conDinero() ? 6 : 5">
                      {{ listado() ? 'No hay mermas en este periodo.' : 'Cargando mermas…' }}
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      </div>
    </main>
  `,
  styles: `
    .nota {
      margin: 0;
    }
    .fecha {
      white-space: nowrap;
    }
    .st-tabla-desplazable {
      position: relative;
    }
  `,
})
export class MermasComponent {
  private readonly service = inject(MermasService);
  private readonly contexto = inject(ContextoService);
  readonly cantidad = textoCantidad;
  readonly sucursal = this.contexto.sucursal;
  readonly filtro = signal<FiltroPeriodo>({ periodo: 'hoy' });
  readonly listado = signal<ListadoMermas | null>(null);
  readonly error = signal<string | null>(null);
  /** La API omite el dinero a quien no puede ver costos. */
  readonly conDinero = computed(() => this.listado()?.perdido !== undefined);
  private peticion?: Subscription;

  constructor() {
    effect(() => {
      const listo = this.contexto.negocio() && this.contexto.sucursal();
      this.filtro();
      if (listo) untracked(() => this.cargar());
    });
  }

  cargar(): void {
    const negocio = this.contexto.negocio()?.id;
    const sucursal = this.contexto.sucursal()?.id;
    if (!negocio || !sucursal) return;
    this.peticion?.unsubscribe();
    this.listado.set(null);
    this.error.set(null);
    this.peticion = this.service.listar(negocio, sucursal, this.filtro()).subscribe({
      next: (listado) => this.listado.set(listado),
      error: (respuesta) =>
        this.error.set(respuesta.error?.mensaje ?? 'No fue posible cargar las mermas. Intenta de nuevo.'),
    });
  }

  dinero(pesos: number | undefined): string {
    return pesos === undefined ? '—' : formatoDinero.format(pesos);
  }
}
