import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { ModalComponent } from '../../shared/ui/modal/modal.component';
import { recibidoEnCentavos } from '../ventas/venta-calculos';
import { Caja, SesionCaja } from './caja.models';
import { CajaService } from './caja.service';

export type AccionCaja = 'abrir' | 'entrada' | 'retiro' | 'cajon' | 'cerrar';

const TEXTOS: Record<AccionCaja, { titulo: string; subtitulo: string; importe?: string; nota?: string; boton: string }> = {
  abrir: { titulo: 'Dejar fondo y abrir', subtitulo: 'El dinero con el que empieza la caja para dar cambio.', importe: 'Fondo', boton: 'Abrir caja' },
  entrada: { titulo: 'Entrada de dinero', subtitulo: 'Suma a lo que debería haber en la caja.', importe: 'Importe', nota: 'Motivo', boton: 'Registrar entrada' },
  retiro: { titulo: 'Retiro de dinero', subtitulo: 'Resta de lo que debería haber en la caja.', importe: 'Importe', nota: 'Motivo', boton: 'Registrar retiro' },
  cajon: { titulo: 'Abrir cajón sin venta', subtitulo: 'Queda registrado con tu nombre y la hora. Imprime un comprobante para que la impresora abra el cajón.', nota: 'Motivo', boton: 'Abrir cajón' },
  cerrar: { titulo: 'Contar y cerrar', subtitulo: 'Cuenta todos los billetes y monedas, incluido el fondo. Al cerrar, el conteo ya no se puede cambiar.', importe: 'Dinero contado', nota: 'Nota (opcional)', boton: 'Cerrar caja' },
};

/** Ventana única para las acciones de caja: cambia textos y campos según la acción. */
@Component({
  selector: 'app-caja-ventana',
  standalone: true,
  imports: [ModalComponent],
  styleUrl: './caja.css',
  template: `
    <app-modal
      variante="st"
      [titulo]="textos().titulo"
      [subtitulo]="textos().subtitulo"
      [ocupado]="guardando()"
      (cerrar)="cerrar.emit()"
    >
      <form id="formulario-caja" class="formulario" (submit)="$event.preventDefault(); guardar()">
        @if (accion() === 'abrir' && cajas().length) {
          <label class="st-campo">
            <span class="st-etiqueta">Caja</span>
            <select #elegir class="st-control" (change)="elegirCaja(elegir.value)">
              @for (caja of cajas(); track caja.id) {
                <option [value]="caja.id">{{ caja.nombre }}</option>
              }
            </select>
          </label>
        }
        @if (textos().importe; as etiqueta) {
          <label class="st-campo">
            <span class="st-etiqueta">{{ etiqueta }}</span>
            <input
              #campo
              class="st-control"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              placeholder="0.00"
              [value]="importe()"
              (input)="importe.set(campo.value)"
            />
          </label>
        }
        @if (textos().nota; as etiqueta) {
          <label class="st-campo">
            <span class="st-etiqueta">{{ etiqueta }}</span>
            <input
              #texto
              class="st-control"
              type="text"
              autocomplete="off"
              [attr.maxlength]="accion() === 'cerrar' ? 300 : 200"
              (input)="nota.set(texto.value)"
            />
          </label>
        }
        @if (error(); as mensaje) {
          <p class="st-aviso st-aviso--guinda" role="alert">{{ mensaje }}</p>
        }
      </form>
      <button modal-pie type="button" class="st-boton st-boton--secundario" [disabled]="guardando()" (click)="cerrar.emit()">
        Cancelar
      </button>
      <button modal-pie type="submit" form="formulario-caja" class="st-boton st-boton--primario" [disabled]="!valido() || guardando()">
        {{ guardando() ? 'Guardando…' : textos().boton }}
      </button>
    </app-modal>
  `,
})
export class CajaVentanaComponent implements OnInit {
  private readonly service = inject(CajaService);
  readonly accion = input.required<AccionCaja>();
  readonly negocioId = input.required<string>();
  readonly sucursalId = input.required<string>();
  readonly sesion = input<SesionCaja | null>(null);
  /** Cajas que se pueden abrir. */
  readonly cajas = input<Caja[]>([]);
  readonly cerrar = output<void>();
  /** Sesión resultante; al abrir el cajón solo lleva el motivo. */
  readonly listo = output<{ sesion?: SesionCaja; motivo: string }>();

  readonly cajaId = signal<string | undefined>(undefined);
  readonly importe = signal('');
  readonly nota = signal('');
  readonly guardando = signal(false);
  readonly error = signal<string | null>(null);
  readonly textos = computed(() => TEXTOS[this.accion()]);
  private readonly centavos = computed(() => recibidoEnCentavos(this.importe()));
  readonly valido = computed(() => {
    const accion = this.accion();
    if (this.textos().importe && this.centavos() === null) return false;
    if ((accion === 'entrada' || accion === 'retiro') && !this.centavos()) return false;
    return accion === 'abrir' || accion === 'cerrar' || !!this.nota().trim();
  });

  ngOnInit(): void {
    const primera = this.cajas()[0];
    if (this.accion() === 'abrir' && primera) this.elegirCaja(primera.id);
  }

  elegirCaja(id: string): void {
    this.cajaId.set(id);
    const fondo = this.cajas().find((caja) => caja.id === id)?.fondo_sugerido;
    this.importe.set(fondo ? fondo.toFixed(2) : '');
  }

  guardar(): void {
    if (!this.valido() || this.guardando()) return;
    this.guardando.set(true);
    this.error.set(null);
    this.peticion().subscribe({
      next: (sesion) => this.listo.emit({ sesion: sesion || undefined, motivo: this.nota().trim() }),
      error: (respuesta: HttpErrorResponse) => {
        this.guardando.set(false);
        this.error.set(respuesta.error?.mensaje ?? 'No fue posible guardar. Revisa tu conexión e intenta de nuevo.');
      },
    });
  }

  private peticion(): Observable<SesionCaja | void> {
    const negocio = this.negocioId();
    const importe = ((this.centavos() ?? 0) / 100).toFixed(2);
    const sesion = this.sesion()?.id ?? '';
    switch (this.accion()) {
      case 'abrir':
        return this.service.abrir(negocio, this.sucursalId(), this.cajaId(), importe);
      case 'cajon':
        return this.service.abrirCajon(negocio, sesion, this.nota());
      case 'cerrar':
        return this.service.cerrar(negocio, sesion, importe, this.nota());
      default:
        return this.service.mover(negocio, sesion, this.accion() === 'entrada' ? 'ENTRADA' : 'RETIRO', importe, this.nota());
    }
  }
}
