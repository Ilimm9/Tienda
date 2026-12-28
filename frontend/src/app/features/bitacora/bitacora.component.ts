import { Component, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { ContextoService } from '../../contexto/contexto.service';
import { PERMISOS } from '../../contexto/permisos';
import { FechaMexicoPipe } from '../../shared/fecha-mexico.pipe';
import { EncabezadoComponent } from '../../shared/ui/encabezado/encabezado.component';
import { FiltroPeriodo, PeriodoComponent } from '../../shared/ui/periodo/periodo.component';
import { cambiosALaVista, detalleDe, dinero, fraseDe, GRUPOS_BITACORA, valorDe } from './bitacora-textos';
import { AccionBitacora, BitacoraService, FiltroBitacora, PersonaBitacora } from './bitacora.service';

/** Todo lo que se hizo en el negocio, quién y cuándo, de lo más reciente a lo más antiguo. */
@Component({
  selector: 'app-bitacora',
  standalone: true,
  imports: [EncabezadoComponent, FechaMexicoPipe, PeriodoComponent, RouterLink],
  templateUrl: './bitacora.component.html',
  styles: `
    .filtros {
      display: flex;
      align-items: center;
      gap: 8px;
      /* Siempre una línea: si no cabe, se desliza. El relleno deja ver el contorno de foco. */
      overflow-x: auto;
      margin: -4px;
      padding: 4px;
    }
    .filtros > * {
      flex: none;
    }
    .filtros > label {
      flex: 1 1 8rem;
      min-width: 8rem;
      max-width: 14rem;
    }
    .st-tabla-desplazable,
    .filtros label {
      position: relative;
    }
    .filtros select {
      width: 100%;
      text-overflow: ellipsis;
    }
    .fecha {
      white-space: nowrap;
    }
    .que {
      min-width: 15rem;
      overflow-wrap: anywhere;
    }
    .st-pastilla {
      margin-left: 6px;
    }
    .cambios {
      margin: 6px 0 0;
      padding: 0;
      list-style: none;
      font-size: 13px;
    }
    .mas {
      align-self: center;
    }
    /* En celular cada acción se apila: primero qué se hizo y debajo quién, cuándo y dónde. */
    @media (max-width: 640px) {
      thead {
        display: none;
      }
      .accion {
        display: flex;
        flex-wrap: wrap;
        gap: 4px 12px;
        padding: 12px 16px;
        border-bottom: 1px solid var(--st-linea);
      }
      .accion td {
        height: auto;
        padding: 0;
        border: 0;
        font-size: 13px;
      }
      .accion .que {
        order: -1;
        flex: 1 0 100%;
        font-size: 14px;
      }
      .accion .sin-importe {
        display: none;
      }
    }
  `,
})
export class BitacoraComponent {
  private readonly service = inject(BitacoraService);
  private readonly contexto = inject(ContextoService);

  readonly grupos = GRUPOS_BITACORA;
  readonly frase = fraseDe;
  readonly detalle = detalleDe;
  readonly valor = valorDe;
  readonly dinero = dinero;
  readonly cambiosALaVista = cambiosALaVista;

  readonly sucursales = computed(() => this.contexto.negocio()?.sucursales ?? []);
  readonly verTickets = computed(() => this.contexto.puede(PERMISOS.ventaVer));
  readonly periodo = signal<FiltroPeriodo>({ periodo: 'hoy' });
  /** Vacía reúne todas las sucursales y los cambios generales del negocio. */
  readonly sucursalId = signal('');
  readonly grupo = signal('');
  readonly usuarioId = signal('');
  readonly revisar = signal(false);

  readonly hayFiltros = computed(() => {
    const periodo = this.periodo();
    const esHoy = 'periodo' in periodo && periodo.periodo === 'hoy';
    return !esHoy || !!this.sucursalId() || !!this.grupo() || !!this.usuarioId() || this.revisar();
  });
  private readonly selectorPeriodo = viewChild.required(PeriodoComponent);

  readonly items = signal<AccionBitacora[]>([]);
  readonly personas = signal<PersonaBitacora[]>([]);
  readonly siguiente = signal('');
  readonly cargando = signal(false);
  readonly error = signal<string | null>(null);
  readonly abierta = signal<string | null>(null);
  private peticion?: Subscription;
  private negocioId = '';

  constructor() {
    effect(() => {
      const negocio = this.contexto.negocio()?.id;
      this.filtro();
      if (!negocio) return;
      untracked(() => {
        if (this.negocioId && this.negocioId !== negocio) {
          // La sucursal y la persona elegidas son del negocio anterior.
          this.sucursalId.set('');
          this.usuarioId.set('');
          this.personas.set([]);
        }
        this.negocioId = negocio;
        this.cargar();
      });
    });
  }

  private readonly filtro = computed<FiltroBitacora>(() => ({
    periodo: this.periodo(),
    sucursalId: this.sucursalId(),
    grupo: this.grupo(),
    usuarioId: this.usuarioId(),
    revisar: this.revisar(),
  }));

  limpiar(): void {
    this.sucursalId.set('');
    this.grupo.set('');
    this.usuarioId.set('');
    this.revisar.set(false);
    // Borra también el rango del calendario y avisa el cambio por `cambio`.
    this.selectorPeriodo().elegir('hoy');
  }

  cargar(): void {
    this.items.set([]);
    this.siguiente.set('');
    this.abierta.set(null);
    this.pedir('');
  }

  /** Reintenta desde donde se quedó: si falló «Cargar más», lo ya mostrado se conserva. */
  pedir(cursor: string): void {
    this.peticion?.unsubscribe();
    this.error.set(null);
    this.cargando.set(true);
    this.peticion = this.service.listar(this.negocioId, this.filtro(), cursor).subscribe({
      next: (listado) => {
        this.items.update((actuales) => [...actuales, ...listado.items]);
        this.siguiente.set(listado.siguiente ?? '');
        if (!cursor) this.personas.set(listado.personas);
        this.cargando.set(false);
      },
      error: (respuesta) => {
        this.cargando.set(false);
        this.error.set(respuesta.error?.mensaje ?? 'No fue posible cargar la bitácora. Intenta de nuevo.');
      },
    });
  }

  alternar(id: string): void {
    this.abierta.update((actual) => (actual === id ? null : id));
  }
}
