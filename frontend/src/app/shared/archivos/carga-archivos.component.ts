import { Component, computed, ElementRef, input, output, signal, viewChild } from '@angular/core';

export type EstadoCarga = 'preparando' | 'subiendo' | 'listo' | 'error';

/** Un archivo en la lista de carga. */
export interface ElementoCarga {
  id: string;
  nombre: string;
  estado: EstadoCarga;
  /** De 0 a 1 mientras sube. */
  progreso: number;
  mensaje?: string;
  reintentable?: boolean;
  /** Dirección para verlo en grande. */
  ver?: string;
}

/**
 * Única zona de carga de Stockion: tomar foto, elegir o arrastrar, y el avance de cada archivo.
 * Solo muestra y avisa; quien la usa prepara y sube.
 */
@Component({
  selector: 'app-carga-archivos',
  template: `
    <div class="carga" [class.carga--marco]="marco()" [class.carga--encima]="encima()" (dragover)="alPasar($event)" (dragleave)="encima.set(false)" (drop)="alSoltar($event)">
      <ng-content select="[previo]" />
      <div class="carga__botones">
        <ng-content />
        @if (camara() && tactil) {
          <button type="button" class="st-boton st-boton--secundario carga__boton" [disabled]="bloqueado()" (click)="entradaCamara().nativeElement.click()">
            <i class="pi pi-camera" aria-hidden="true"></i>Tomar foto
          </button>
        }
        <button type="button" class="st-boton st-boton--secundario carga__boton" [disabled]="bloqueado()" [attr.aria-describedby]="ayuda() ? idAyuda : null" (click)="entrada().nativeElement.click()">
          <i class="pi pi-upload" aria-hidden="true"></i>{{ textoElegir() }}
        </button>
        <ng-content select="[despues]" />
      </div>
      <input #camaraInput type="file" hidden accept="image/*" capture="environment" (change)="alElegir($event)" />
      <input #archivoInput type="file" hidden [accept]="aceptar()" [multiple]="multiple()" (change)="alElegir($event)" />
      @if (ayuda()) {
        <p class="carga__ayuda" [id]="idAyuda">{{ ayuda() }}</p>
      }
      @if (elementos().length) {
        <ul class="carga__lista" role="list">
          @for (elemento of elementos(); track elemento.id) {
            <li class="carga__elemento">
              <span class="carga__nombre" [title]="elemento.nombre">{{ elemento.nombre }}</span>
              @switch (elemento.estado) {
                @case ('listo') {
                  <span class="st-estado st-estado--verde">Listo</span>
                }
                @case ('error') {
                  <span class="st-estado st-estado--guinda carga__error">{{ elemento.mensaje }}</span>
                }
                @case ('preparando') {
                  <span class="carga__avance">Preparando…</span>
                }
                @default {
                  <span class="carga__avance">
                    <progress max="1" [value]="elemento.progreso" [attr.aria-label]="'Subiendo ' + elemento.nombre"></progress>
                    <span aria-hidden="true">{{ porcentaje(elemento) }} %</span>
                  </span>
                }
              }
              <span class="carga__acciones">
                @if (elemento.ver) {
                  <a class="st-enlace carga__accion" [href]="elemento.ver" target="_blank" rel="noopener">Ver<span class="st-oculto"> {{ elemento.nombre }} en otra pestaña</span></a>
                }
                @if (elemento.estado === 'error' && elemento.reintentable) {
                  <button type="button" class="st-enlace carga__accion" (click)="reintentar.emit(elemento.id)">Reintentar<span class="st-oculto"> {{ elemento.nombre }}</span></button>
                }
                @if (puedeQuitar()) {
                  <button type="button" class="st-enlace carga__accion" (click)="quitar.emit(elemento.id)">Quitar<span class="st-oculto"> {{ elemento.nombre }}</span></button>
                }
              </span>
            </li>
          }
        </ul>
      }
      <p class="st-oculto" role="status">{{ anuncio() }}</p>
    </div>
  `,
  styleUrl: './carga-archivos.component.css',
})
export class CargaArchivosComponent {
  readonly aceptar = input('image/*');
  readonly textoElegir = input('Elegir archivo');
  readonly ayuda = input<string | null>(null);
  readonly multiple = input(false);
  readonly camara = input(false);
  /** Recuadro punteado, para cuando la carga va sola. */
  readonly marco = input(false);
  readonly bloqueado = input(false);
  readonly puedeQuitar = input(true);
  readonly elementos = input<ElementoCarga[]>([]);
  readonly elegidos = output<File[]>();
  readonly quitar = output<string>();
  readonly reintentar = output<string>();

  readonly entrada = viewChild.required<ElementRef<HTMLInputElement>>('archivoInput');
  readonly entradaCamara = viewChild.required<ElementRef<HTMLInputElement>>('camaraInput');
  readonly encima = signal(false);
  readonly idAyuda = `carga-ayuda-${siguiente++}`;
  /** En computadora `capture` se ignora y el botón repetiría al de elegir. */
  readonly tactil = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  /** Un solo aviso cuando termina todo, no uno por cada avance. */
  readonly anuncio = computed(() => {
    const todos = this.elementos();
    if (!todos.length || todos.some((e) => e.estado === 'preparando' || e.estado === 'subiendo')) return '';
    const fallidos = todos.filter((e) => e.estado === 'error').length;
    const listos = todos.length - fallidos;
    const texto = `${listos} ${listos === 1 ? 'archivo listo' : 'archivos listos'}`;
    return fallidos ? `${texto}, ${fallidos} con error` : texto;
  });

  porcentaje(elemento: ElementoCarga): number {
    return Math.round(elemento.progreso * 100);
  }

  alElegir(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivos = [...(entrada.files ?? [])];
    // Permite volver a elegir el mismo archivo.
    entrada.value = '';
    if (archivos.length) this.elegidos.emit(archivos);
  }

  alPasar(evento: DragEvent): void {
    if (this.bloqueado() || !evento.dataTransfer?.types.includes('Files')) return;
    evento.preventDefault();
    this.encima.set(true);
  }

  alSoltar(evento: DragEvent): void {
    if (!evento.dataTransfer?.files.length) return;
    evento.preventDefault();
    evento.stopPropagation();
    this.encima.set(false);
    if (this.bloqueado()) return;
    const archivos = [...evento.dataTransfer.files];
    this.elegidos.emit(this.multiple() ? archivos : archivos.slice(0, 1));
  }
}

let siguiente = 0;
