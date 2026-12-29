import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { ContextoService } from '../../contexto/contexto.service';
import { PERMISOS } from '../../contexto/permisos';
import { FeedbackService } from '../../shared/feedback/feedback.service';
import { FechaMexicoPipe } from '../../shared/fecha-mexico.pipe';
import { hoyEnNegocio } from '../../shared/fecha-negocio';
import { EncabezadoComponent } from '../../shared/ui/encabezado/encabezado.component';
import { FiltroPeriodo, PeriodoComponent } from '../../shared/ui/periodo/periodo.component';
import { guardarArchivo } from '../compras/compras.service';
import { AccionCaja, CajaVentanaComponent } from './caja-ventana.component';
import { Caja, CajasAbiertas, MovimientoCaja, SesionCaja } from './caja.models';
import { CajaService } from './caja.service';

const formatoDinero = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
const MOVIMIENTOS = {
  ENTRADA: 'Entrada',
  RETIRO: 'Retiro',
  CANCELACION: 'Cancelación',
  APERTURA_CAJON: 'Cajón abierto sin venta',
};

@Component({
  selector: 'app-caja',
  standalone: true,
  imports: [RouterLink, FechaMexicoPipe, EncabezadoComponent, PeriodoComponent, CajaVentanaComponent],
  templateUrl: './caja.component.html',
  styleUrls: ['../ventas/ticket-impreso.component.css', './caja.css'],
})
export class CajaComponent {
  private readonly service = inject(CajaService);
  private readonly contexto = inject(ContextoService);
  private readonly feedback = inject(FeedbackService);

  readonly negocio = this.contexto.negocio;
  readonly sucursal = this.contexto.sucursal;
  readonly administra = computed(() => this.contexto.puede(PERMISOS.cajaAdministrar));
  readonly abiertas = signal<CajasAbiertas | null>(null);
  readonly cajas = signal<Caja[] | null>(null);
  readonly error = signal<string | null>(null);
  readonly cortes = signal<SesionCaja[] | null>(null);
  readonly errorCortes = signal<string | null>(null);
  readonly filtro = signal<FiltroPeriodo>({ periodo: 'hoy' });
  readonly descargando = signal(false);
  readonly ventana = signal<{ accion: AccionCaja; sesion: SesionCaja | null } | null>(null);
  /** Comprobante que se imprime para que la impresora abra el cajón. */
  readonly comprobante = signal<{ caja: string; motivo: string; fecha: string } | null>(null);

  readonly porAbrir = computed(() => (this.cajas() ?? []).filter((caja) => caja.activa && !caja.abierta));
  /** Sin ninguna caja también se puede: la primera se crea al dejar el fondo. */
  readonly puedeAbrir = computed(
    () => this.administra() && this.cajas() !== null && (!this.cajas()!.length || !!this.porAbrir().length),
  );

  private peticiones = new Subscription();
  private peticionCortes?: Subscription;

  constructor() {
    effect(() => {
      const listo = this.negocio() && this.sucursal();
      this.administra();
      if (listo) untracked(() => this.cargar(true));
    });
    effect(() => {
      const listo = this.negocio() && this.sucursal() && this.administra();
      this.filtro();
      if (listo) untracked(() => this.cargarCortes());
    });
  }

  cargar(limpiar = false): void {
    const negocio = this.negocio()?.id;
    const sucursal = this.sucursal()?.id;
    if (!negocio || !sucursal) return;
    this.peticiones.unsubscribe();
    this.peticiones = new Subscription();
    this.error.set(null);
    if (limpiar) {
      this.abiertas.set(null);
      this.cajas.set(null);
      this.ventana.set(null);
    }
    const fallo = () => this.error.set('No fue posible cargar la caja. Intenta de nuevo.');
    this.peticiones.add(
      this.service.abiertas(negocio, sucursal).subscribe({ next: (datos) => this.abiertas.set(datos), error: fallo }),
    );
    if (this.administra())
      this.peticiones.add(
        this.service.cajas(negocio, sucursal).subscribe({ next: ({ items }) => this.cajas.set(items), error: fallo }),
      );
  }

  cargarCortes(): void {
    const negocio = this.negocio()?.id;
    const sucursal = this.sucursal()?.id;
    if (!negocio || !sucursal) return;
    this.peticionCortes?.unsubscribe();
    this.cortes.set(null);
    this.errorCortes.set(null);
    this.peticionCortes = this.service.cortes(negocio, sucursal, this.filtro()).subscribe({
      next: ({ items }) => this.cortes.set(items),
      error: () => this.errorCortes.set('No fue posible cargar los cortes. Intenta de nuevo.'),
    });
  }

  descargar(): void {
    const negocio = this.negocio()?.id;
    const sucursal = this.sucursal()?.id;
    if (!negocio || !sucursal || this.descargando()) return;
    this.descargando.set(true);
    this.service.exportarCortes(negocio, sucursal, this.filtro()).subscribe({
      next: (archivo) => {
        guardarArchivo(archivo, `cortes-de-caja-${hoyEnNegocio(this.negocio()?.zona_horaria)}.xlsx`);
        this.descargando.set(false);
      },
      error: () => {
        this.descargando.set(false);
        this.feedback.error('No fue posible descargar los cortes');
      },
    });
  }

  abrirVentana(accion: AccionCaja, sesion: SesionCaja | null = null): void {
    this.comprobante.set(null);
    this.ventana.set({ accion, sesion });
  }

  alTerminar({ sesion, motivo }: { sesion?: SesionCaja; motivo: string }): void {
    const ventana = this.ventana();
    this.ventana.set(null);
    if (!ventana) return;
    if (ventana.accion === 'cajon') {
      this.comprobante.set({ caja: ventana.sesion?.caja ?? '', motivo, fecha: new Date().toISOString() });
      setTimeout(() => window.print());
    } else if (ventana.accion === 'cerrar') {
      this.feedback.success(
        `${ventana.sesion?.caja} cerrada`,
        sesion?.diferencia === undefined ? 'Tu conteo quedó guardado.' : this.textoDiferencia(sesion.diferencia),
      );
      if (this.administra()) this.cargarCortes();
    }
    this.cargar();
  }

  dinero(pesos: number | undefined): string {
    return formatoDinero.format(pesos ?? 0);
  }

  /** Lo que hay además del fondo, en pesos con dos decimales exactos. */
  sobreFondo(sesion: SesionCaja): number {
    return Math.round(((sesion.esperado ?? 0) - (sesion.fondo ?? 0)) * 100) / 100;
  }

  textoDiferencia(diferencia: number): string {
    if (!diferencia) return 'Cuadra';
    return `${diferencia < 0 ? 'Faltan' : 'Sobran'} ${this.dinero(Math.abs(diferencia))}`;
  }

  textoMovimiento(movimiento: MovimientoCaja): string {
    return MOVIMIENTOS[movimiento.tipo];
  }
}
