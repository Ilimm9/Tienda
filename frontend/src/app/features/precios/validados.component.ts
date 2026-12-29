import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { catchError, debounce, of, Subject, switchMap, tap, timer } from 'rxjs';
import { ContextoService } from '../../contexto/contexto.service';
import { PERMISOS } from '../../contexto/permisos';
import { fechaEnNegocio, hoyEnNegocio } from '../../shared/fecha-negocio';
import { esGranel, simboloVenta } from '../../shared/medida';
import { textoDocumento } from '../compras/compras.models';
import { guardarArchivo } from '../compras/compras.service';
import { DeshacerValidacionComponent } from './deshacer-validacion.component';
import { HistorialPreciosComponent } from './historial-precios.component';
import { compararCosto } from './precio-sugerido';
import { FiltroPendientes, FiltroValidados, PaginaValidados, PreciosService, Validado } from './precios.service';

const VACIA: PaginaValidados = { items: [], total: 0, todos: 0, pagina: 1, por_pagina: 50, pendientes: [], proveedores: [] };
const ESPERA_TEXTO = 300;

/** Pestaña «Validados»: lo que ya se validó, las etiquetas por cambiar y el camino para deshacer. */
@Component({
  selector: 'app-validados',
  imports: [CurrencyPipe, DeshacerValidacionComponent, FormsModule, HistorialPreciosComponent],
  templateUrl: './validados.component.html',
  styleUrls: ['./lista-costos.css', './validados.component.css'],
})
export class ValidadosComponent {
  private readonly service = inject(PreciosService);
  private readonly context = inject(ContextoService);
  /** Mensaje de algo que se guardó. */
  readonly aviso = output<string | null>();
  readonly deshecho = output<string>();

  readonly sinEtiqueta = { SIN_CAMBIO: 'Mismo precio', REEMPLAZADA: 'Ya no aplica', SIN_REGISTRO: 'Sin registro' };
  readonly autoriza = computed(() => this.context.puede(PERMISOS.precioAutorizar));
  readonly deshace = computed(() => this.context.puede(PERMISOS.precioDeshacer));
  readonly sucursal = computed(() => this.context.sucursal()?.nombre ?? '');
  readonly filtro = signal<FiltroPendientes>({ q: inject(ActivatedRoute).snapshot.queryParamMap.get('q') ?? '' });
  readonly soloPendientes = signal(false);
  readonly pagina = signal<PaginaValidados>(VACIA);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly guardando = signal(false);
  readonly descargando = signal(false);
  readonly paraDeshacer = signal<Validado | null>(null);
  readonly paraHistorial = signal<Validado | null>(null);
  readonly pendientes = computed(() => this.pagina().pendientes);
  readonly puedeDescargar = computed(() => this.pendientes().length > 0 && !this.descargando());
  readonly conFiltro = computed(() => this.soloPendientes() || Object.values(this.filtro()).some(Boolean));
  readonly resumen = computed(() => {
    const { items, total, pagina, por_pagina } = this.pagina();
    const productos = total === 1 ? 'producto validado' : 'productos validados';
    if (total <= por_pagina) return `${total} ${productos}`;
    const desde = (pagina - 1) * por_pagina;
    return `${desde + 1} a ${desde + items.length} de ${total} ${productos}`;
  });
  readonly hayMas = computed(() => this.pagina().pagina * this.pagina().por_pagina < this.pagina().total);

  private readonly pedidos = new Subject<{ pagina: number; espera: number }>();

  constructor() {
    this.pedidos
      .pipe(
        tap(() => this.cargando.set(true)),
        debounce(({ espera }) => (espera ? timer(espera) : of(0))),
        // Una respuesta atrasada nunca reemplaza a la del filtro actual.
        switchMap(({ pagina }) => {
          const negocio = this.context.negocio()?.id;
          const sucursal = this.context.sucursal()?.id;
          if (!negocio || !sucursal) {
            this.error.set('Selecciona una sucursal para ver los costos validados.');
            return of(null);
          }
          const filtro: FiltroValidados = { ...this.filtro(), pagina, ...(this.soloPendientes() && { etiqueta: 'pendiente' as const }) };
          return this.service.validated(negocio, sucursal, filtro).pipe(
            catchError((response) => {
              this.error.set(response.error?.mensaje ?? 'No fue posible cargar los costos validados.');
              return of(null);
            }),
          );
        }),
        takeUntilDestroyed(),
      )
      .subscribe((pagina) => {
        if (pagina) this.pagina.set(pagina);
        this.cargando.set(false);
      });
    this.cargar(1);
  }

  cargar(pagina = this.pagina().pagina, espera = 0): void {
    this.error.set(null);
    this.pedidos.next({ pagina, espera });
  }
  filtrar(cambios: Partial<FiltroPendientes>): void {
    this.filtro.update((actual) => ({ ...actual, ...cambios }));
    this.cargar(1, 'q' in cambios ? ESPERA_TEXTO : 0);
  }
  verEtiquetas(soloPendientes: boolean): void {
    this.soloPendientes.set(soloPendientes);
    this.cargar(1);
  }
  limpiar(): void {
    this.filtro.set({});
    this.verEtiquetas(false);
  }

  documento(v: Validado): string {
    return textoDocumento(v);
  }
  porUnidad(v: Validado): string {
    return esGranel(v.venta_por) ? `/${simboloVenta(v.venta_por)}` : '';
  }
  cambioCosto(v: Validado): { tipo: string; texto: string } {
    if (v.etiqueta === 'SIN_REGISTRO') return { tipo: 'igual', texto: '' };
    if (v.sin_efecto) return { tipo: 'igual', texto: 'No se aplicó' };
    const { tipo, diferencia } = compararCosto(v.costo, v.costo_anterior);
    const importe = `$${Math.abs(diferencia).toFixed(2)}`;
    return { tipo, texto: { nuevo: 'Primer costo', igual: 'Sin cambio', sube: `Subió ${importe}`, baja: `Bajó ${importe}` }[tipo] };
  }
  bajoCosto(v: Validado): boolean {
    return !v.sin_efecto && v.precio < v.costo;
  }
  cambioPrecio(v: Validado): string {
    if (v.sin_efecto) return 'Había una compra más reciente';
    if (this.bajoCosto(v)) return v.motivo ? `Bajo costo · ${v.motivo}` : 'Bajo costo';
    if (v.etiqueta === 'SIN_REGISTRO') return '';
    if (!v.precio_anterior) return 'Primer precio';
    const diferencia = Math.round((v.precio - v.precio_anterior) * 100) / 100;
    return diferencia === 0 ? 'Sin cambio' : `${diferencia > 0 ? 'Subió' : 'Bajó'} $${Math.abs(diferencia).toFixed(2)}`;
  }
  /** El precio cambió después de validar: la etiqueta debe decir el de hoy. */
  precioDeHoy(v: Validado): boolean {
    return !v.sin_efecto && v.precio_vigente !== v.precio;
  }
  fecha(valor: string | null, conHora = false): string {
    return fechaEnNegocio(valor, this.context.negocio()?.zona_horaria, conHora);
  }

  marcar(v: Validado, casilla: HTMLInputElement): void {
    const cambiada = casilla.checked;
    // La casilla muestra lo guardado: cambia al llegar la respuesta.
    casilla.checked = !cambiada;
    this.guardarEtiquetas([v.id], cambiada, cambiada ? `Etiqueta de ${v.producto} cambiada.` : `Etiqueta de ${v.producto} pendiente otra vez.`);
  }
  marcarTodas(): void {
    const ids = this.pendientes();
    this.guardarEtiquetas(ids, true, ids.length === 1 ? '1 etiqueta marcada como cambiada.' : `${ids.length} etiquetas marcadas como cambiadas.`);
  }
  private guardarEtiquetas(ids: string[], cambiada: boolean, mensaje: string): void {
    const negocio = this.context.negocio()?.id;
    if (!negocio || !ids.length || this.guardando()) return;
    this.guardando.set(true);
    this.aviso.emit(null);
    this.service.markLabels(negocio, ids, cambiada).subscribe({
      next: () => {
        this.guardando.set(false);
        this.aviso.emit(mensaje);
        this.cargar();
      },
      error: (response) => {
        this.guardando.set(false);
        if (response.error?.codigo === 'NO_VALIDADO') this.cargar();
        this.error.set(response.error?.mensaje ?? 'No fue posible guardar la etiqueta. Intenta de nuevo.');
      },
    });
  }

  descargar(): void {
    const negocio = this.context.negocio();
    const sucursal = this.context.sucursal();
    if (!negocio || !sucursal || !this.puedeDescargar()) return;
    this.descargando.set(true);
    this.error.set(null);
    const cuantas = this.pendientes().length;
    const lugar = sucursal.nombre.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const nombre = `etiquetas-${lugar}-${hoyEnNegocio(negocio.zona_horaria)}.xlsx`;
    this.service.exportLabels(negocio.id, sucursal.id, this.filtro()).subscribe({
      next: (archivo) => {
        guardarArchivo(archivo, nombre);
        this.descargando.set(false);
        this.aviso.emit(`Descargamos ${nombre} con ${cuantas} ${cuantas === 1 ? 'precio' : 'precios'}.`);
      },
      error: () => {
        this.descargando.set(false);
        this.error.set('No fue posible generar el Excel. Intenta de nuevo.');
      },
    });
  }

  alDeshacer(v: Validado): void {
    this.paraDeshacer.set(null);
    this.deshecho.emit(`Validación deshecha. ${v.producto} volvió a «Por validar».`);
    this.cargar();
  }
  verHistorial(v: Validado): void {
    this.paraDeshacer.set(null);
    this.paraHistorial.set(v);
  }
}
