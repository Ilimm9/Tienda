import { CurrencyPipe } from '@angular/common';
import { Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { VentanaCompraComponent } from '../compras/ventana-compra.component';
import { ReglaPrecios } from './precio-sugerido';
import { bajoCosto, costoPorConfirmar, Renglon, sinPrecio, textoCambio } from './precios.models';

const OTRO = 'Otro';

/** «Revisa antes de validar»: reúne en una sola ventana lo que falta corregir, explicar o confirmar. */
@Component({
  selector: 'app-revision-costos',
  imports: [CurrencyPipe, FormsModule, VentanaCompraComponent],
  templateUrl: './revision-costos.component.html',
  styleUrls: ['./campo-numero.css', './revision-costos.component.css'],
})
export class RevisionCostosComponent {
  readonly abierta = input(false);
  readonly subtitulo = input('');
  /** Todos los renglones que se van a validar, también los que no piden revisión. */
  readonly renglones = input.required<Renglon[]>();
  readonly regla = input.required<ReglaPrecios>();
  readonly guardando = input(false);
  readonly error = input<string | null>(null);
  readonly precio = output<{ renglon: Renglon; precio: number | null }>();
  /** Motivo de vender bajo costo; vacío si ninguno queda por debajo. */
  readonly confirmar = output<string>();
  readonly cerrar = output<void>();

  readonly motivos = ['Caducidad cercana', 'Promoción', 'Igualar otro precio', OTRO];
  readonly cambio = textoCambio;
  readonly motivo = signal('');
  readonly nota = signal('');
  readonly confirmados = signal(new Set<string>());
  /** Se fijan al abrir: el renglón no desaparece mientras se corrige su precio. */
  private readonly idsSinPrecio = signal(new Set<string>());
  private readonly idsBajoCosto = signal(new Set<string>());

  readonly sinPrecio = computed(() => this.renglones().filter((r) => this.idsSinPrecio().has(r.id)));
  readonly bajoCosto = computed(() => this.renglones().filter((r) => this.idsBajoCosto().has(r.id)));
  readonly grandes = computed(() => this.renglones().filter((r) => costoPorConfirmar(r, this.regla())));
  readonly pideMotivo = computed(() => this.renglones().some(bajoCosto));
  readonly tituloCosto = computed(() => {
    const aviso = Math.round(this.regla().aviso_costo * 10000) / 100;
    return aviso > 0 ? `El costo cambió ${aviso} % o más` : 'El costo cambió';
  });
  readonly textoMotivo = computed(() => {
    const [motivo, nota] = [this.motivo(), this.nota().trim()];
    if (motivo === OTRO) return nota;
    return motivo && nota ? `${motivo}: ${nota}` : motivo;
  });
  readonly bloqueado = computed(
    () =>
      this.guardando() ||
      this.renglones().some(sinPrecio) ||
      (this.pideMotivo() && !this.textoMotivo()) ||
      this.grandes().some((r) => !this.confirmados().has(r.id)),
  );

  constructor() {
    effect(() => {
      if (!this.abierta()) return;
      untracked(() => {
        const ids = (filtro: (r: Renglon) => boolean) => new Set(this.renglones().filter(filtro).map((r) => r.id));
        this.idsSinPrecio.set(ids(sinPrecio));
        this.idsBajoCosto.set(ids(bajoCosto));
        this.confirmados.set(new Set());
        this.motivo.set('');
        this.nota.set('');
      });
    });
  }

  ganancia(r: Renglon): number {
    return Math.round(((r.precio ?? 0) - r.costo) * 10000) / 10000;
  }
  esBajoCosto(r: Renglon): boolean {
    return bajoCosto(r);
  }
  absoluto(valor: number): number {
    return Math.abs(valor);
  }
  alternar(r: Renglon, marcar: boolean): void {
    this.confirmados.update((actual) => {
      const siguiente = new Set(actual);
      if (marcar) siguiente.add(r.id);
      else siguiente.delete(r.id);
      return siguiente;
    });
  }
  aceptar(): void {
    if (!this.bloqueado()) this.confirmar.emit(this.pideMotivo() ? this.textoMotivo() : '');
  }
}
