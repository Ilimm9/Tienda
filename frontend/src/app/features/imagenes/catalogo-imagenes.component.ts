import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom, Observable, Subscription } from 'rxjs';

import { AuthService } from '../auth/auth.service';
import { ArchivosService } from '../../shared/archivos/archivos.service';
import { FeedbackService } from '../../shared/feedback/feedback.service';
import { ModalComponent } from '../../shared/ui/modal/modal.component';
import { CargaCatalogo } from './carga-catalogo';
import { CatalogoImagenesService } from './catalogo-imagenes.service';
import { CarpetaImagenes, enArbol, EstadoImagen, ImagenCatalogo } from './imagenes.models';
import { ArchivoEnCarpeta, deArrastre, deEntrada, leerCatalogo } from './leer-catalogo';

type Ventana = 'nueva' | 'renombrar' | 'mover-carpeta' | 'mover' | 'imagen';

const ESTADOS: Record<EstadoImagen, { texto: string; tono: string }> = {
  POR_REVISAR: { texto: 'Por revisar', tono: 'aviso' },
  PUBLICADA: { texto: 'Publicada', tono: 'verde' },
  ARCHIVADA: { texto: 'Archivada', tono: 'neutro' },
};
const MAXIMO_SELECCION = 1000;

/** Catálogo de imágenes de Stockion, con carpetas. ADMIN_LECTURA solo consulta. */
@Component({
  selector: 'app-catalogo-imagenes',
  imports: [FormsModule, ModalComponent, NgTemplateOutlet],
  templateUrl: './catalogo-imagenes.component.html',
  styleUrl: './catalogo-imagenes.component.css',
  host: { '(window:beforeunload)': 'alSalir($event)' },
})
export class CatalogoImagenesComponent {
  private readonly servicio = inject(CatalogoImagenesService);
  private readonly feedback = inject(FeedbackService);
  private readonly entradaArchivos = viewChild<ElementRef<HTMLInputElement>>('entradaArchivos');
  private readonly entradaCarpeta = viewChild<ElementRef<HTMLInputElement>>('entradaCarpeta');
  readonly puedeEditar = inject(AuthService).puedeAdministrarImagenes;
  readonly carga = new CargaCatalogo(this.servicio, inject(ArchivosService));

  readonly carpetas = signal<CarpetaImagenes[]>([]);
  readonly cargaDisponible = signal(true);
  readonly carpetaId = signal<string | null>(null);
  readonly busqueda = signal('');
  readonly estado = signal<EstadoImagen | ''>('');
  readonly sinCodigo = signal(false);
  readonly imagenes = signal<ImagenCatalogo[]>([]);
  readonly total = signal(0);
  readonly pagina = signal(1);
  readonly cargando = signal(true);
  readonly error = signal<string | null>(null);
  readonly seleccion = signal<ReadonlySet<string>>(new Set());
  readonly encima = signal(false);
  readonly leyendo = signal(false);
  readonly verCarga = signal(false);
  readonly notaCarga = signal<string | null>(null);

  readonly ventana = signal<Ventana | null>(null);
  readonly guardando = signal(false);
  readonly errorVentana = signal<string | null>(null);
  readonly imagen = signal<ImagenCatalogo | null>(null);
  readonly nombre = signal('');
  readonly destino = signal('');
  readonly descripcion = signal('');
  readonly codigos = signal('');

  readonly estados: { id: EstadoImagen | ''; texto: string }[] = [
    { id: '', texto: 'Todas' },
    { id: 'POR_REVISAR', texto: 'Por revisar' },
    { id: 'PUBLICADA', texto: 'Publicadas' },
    { id: 'ARCHIVADA', texto: 'Archivadas' },
  ];
  /** Con filtros se busca también dentro de las subcarpetas. */
  readonly filtrando = computed(() => !!this.busqueda().trim() || !!this.estado() || this.sinCodigo());
  readonly subcarpetas = computed(() =>
    this.carpetas()
      .filter((c) => c.padre_id === this.carpetaId())
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
  );
  readonly actual = computed(() => this.carpetas().find((c) => c.id === this.carpetaId()) ?? null);
  readonly camino = computed(() => {
    const camino: CarpetaImagenes[] = [];
    let carpeta = this.actual();
    while (carpeta && camino.length < 10) {
      camino.unshift(carpeta);
      const padre: string | null = carpeta.padre_id;
      carpeta = this.carpetas().find((c) => c.id === padre) ?? null;
    }
    return camino;
  });
  readonly destinos = computed(() => enArbol(this.carpetas(), this.ventana() === 'mover-carpeta' ? (this.carpetaId() ?? undefined) : undefined));
  readonly elegidas = computed(() => this.imagenes().filter((i) => this.seleccion().has(i.id)));
  readonly porPublicar = computed(() => this.elegidas().some((i) => i.estado !== 'PUBLICADA'));
  readonly porArchivar = computed(() => this.elegidas().some((i) => i.estado !== 'ARCHIVADA'));
  readonly resumenCarga = computed(() => {
    const r = this.carga.resumen();
    const partes: [number, string, string][] = [
      [r.nuevas, 'nueva', 'nuevas'],
      [r.versiones, 'con dibujo nuevo', 'con dibujo nuevo'],
      [r.actualizadas, 'con datos nuevos', 'con datos nuevos'],
      [r.iguales, 'sin cambios', 'sin cambios'],
      [r.repetidas, 'repetida', 'repetidas'],
      [this.carga.fallas().length, 'con error', 'con error'],
    ];
    return partes.filter(([n]) => n).map(([n, una, varias]) => `${n} ${n === 1 ? una : varias}`).join(', ') || 'Nada por subir';
  });
  private consulta?: Subscription;
  private espera?: ReturnType<typeof setTimeout>;

  constructor() {
    this.leerCarpetas();
    this.cargar(1);
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.espera);
      this.consulta?.unsubscribe();
      this.carga.detener();
    });
  }

  textoEstado(imagen: ImagenCatalogo): { texto: string; tono: string } {
    return ESTADOS[imagen.estado];
  }

  alSalir(evento: BeforeUnloadEvent): void {
    if (this.carga.activa()) evento.preventDefault();
  }

  // Consulta

  private leerCarpetas(): void {
    this.servicio.carpetas().subscribe({
      next: ({ items, carga_disponible }) => {
        this.carpetas.set(items);
        this.cargaDisponible.set(carga_disponible);
      },
      error: () => this.error.set('No fue posible cargar las carpetas.'),
    });
  }

  private filtro(pagina: number) {
    return { carpeta_id: this.carpetaId(), q: this.busqueda(), estado: this.estado(), sin_codigo: this.sinCodigo(), pagina };
  }

  cargar(pagina: number): void {
    this.consulta?.unsubscribe();
    this.cargando.set(true);
    this.error.set(null);
    if (pagina === 1) this.seleccion.set(new Set());
    this.consulta = this.servicio.listar(this.filtro(pagina)).subscribe({
      next: (respuesta) => {
        this.imagenes.update((actuales) => (pagina === 1 ? respuesta.items : unir(actuales, respuesta.items)));
        this.total.set(respuesta.total);
        this.pagina.set(pagina);
        this.cargando.set(false);
      },
      error: () => {
        this.error.set('No fue posible cargar las imágenes.');
        this.cargando.set(false);
      },
    });
  }

  private refrescar(): void {
    this.leerCarpetas();
    this.cargar(1);
  }

  abrir(id: string | null): void {
    this.carpetaId.set(id);
    this.cargar(1);
  }

  buscar(texto: string): void {
    this.busqueda.set(texto);
    clearTimeout(this.espera);
    this.espera = setTimeout(() => this.cargar(1), 300);
  }

  filtrarEstado(estado: EstadoImagen | ''): void {
    this.estado.set(estado);
    this.cargar(1);
  }

  filtrarSinCodigo(activo: boolean): void {
    this.sinCodigo.set(activo);
    this.cargar(1);
  }

  // Selección

  alternar(id: string): void {
    this.seleccion.update((actual) => {
      const siguiente = new Set(actual);
      if (!siguiente.delete(id)) siguiente.add(id);
      return siguiente;
    });
  }

  /** Trae las páginas que faltan para que «todas» sean todas, no solo las visibles. */
  async elegirTodas(): Promise<void> {
    this.guardando.set(true);
    try {
      for (let pagina = this.pagina() + 1; this.imagenes().length < Math.min(this.total(), MAXIMO_SELECCION); pagina++) {
        const respuesta = await firstValueFrom(this.servicio.listar(this.filtro(pagina)));
        if (!respuesta.items.length) break;
        this.imagenes.update((actuales) => unir(actuales, respuesta.items));
        this.pagina.set(pagina);
      }
      this.seleccion.set(new Set(this.imagenes().slice(0, MAXIMO_SELECCION).map((i) => i.id)));
    } catch {
      this.feedback.error('No fue posible elegir todas');
    } finally {
      this.guardando.set(false);
    }
  }

  quitarSeleccion(): void {
    this.seleccion.set(new Set());
  }

  async cambiarEstado(ids: string[], estado: EstadoImagen): Promise<void> {
    if (estado === 'ARCHIVADA') {
      const confirmado = await this.feedback.confirmDanger({
        titulo: ids.length === 1 ? '¿Archivar la imagen?' : `¿Archivar ${ids.length} imágenes?`,
        descripcion: 'Deja de ofrecerse a las tiendas. Los productos que ya la usan la conservan.',
        textoConfirmar: 'Archivar',
      });
      if (!confirmado) return;
    }
    const hecho = { PUBLICADA: ['publicada', 'publicadas'], ARCHIVADA: ['archivada', 'archivadas'], POR_REVISAR: ['por revisar', 'por revisar'] }[estado];
    this.guardar(this.servicio.cambiarEstado(ids, estado), ({ cambiadas }) => {
      this.feedback.success(`${cambiadas} ${cambiadas === 1 ? 'imagen ' + hecho[0] : 'imágenes ' + hecho[1]}`);
      this.refrescar();
    });
  }

  // Ventanas

  abrirVentana(ventana: Ventana, imagen: ImagenCatalogo | null = null): void {
    this.errorVentana.set(null);
    this.imagen.set(imagen);
    this.nombre.set(ventana === 'renombrar' ? (this.actual()?.nombre ?? '') : '');
    this.destino.set(ventana === 'mover-carpeta' ? (this.actual()?.padre_id ?? '') : (this.carpetaId() ?? ''));
    this.descripcion.set(imagen?.descripcion ?? '');
    this.codigos.set(imagen?.codigos.join('\n') ?? '');
    this.ventana.set(ventana);
  }

  cerrarVentana(): void {
    this.ventana.set(null);
  }

  imagenSucia(): boolean {
    const imagen = this.imagen();
    return !!imagen && (this.descripcion() !== imagen.descripcion || this.codigos() !== imagen.codigos.join('\n'));
  }

  guardarCarpeta(): void {
    const nombre = this.nombre().trim();
    const id = this.carpetaId();
    if (!nombre) return this.errorVentana.set('Escribe el nombre de la carpeta.');
    if (this.ventana() === 'nueva') this.guardar(this.servicio.crearCarpeta(nombre, id), () => this.terminarCarpeta());
    else if (id) this.guardar(this.servicio.cambiarCarpeta(id, { nombre }), () => this.terminarCarpeta());
  }

  guardarDestino(): void {
    const destino = this.destino() || null;
    const id = this.carpetaId();
    if (this.ventana() === 'mover-carpeta' && id) {
      this.guardar(this.servicio.cambiarCarpeta(id, { padre_id: destino }), () => this.terminarCarpeta());
      return;
    }
    this.guardar(this.servicio.mover([...this.seleccion()], destino), ({ cambiadas }) => {
      this.cerrarVentana();
      this.feedback.success(cambiadas === 1 ? '1 imagen movida' : `${cambiadas} imágenes movidas`);
      this.refrescar();
    });
  }

  private terminarCarpeta(): void {
    this.cerrarVentana();
    this.leerCarpetas();
  }

  async eliminarCarpeta(): Promise<void> {
    const carpeta = this.actual();
    if (!carpeta) return;
    const confirmado = await this.feedback.confirmDanger({
      titulo: `¿Eliminar «${carpeta.nombre}»?`,
      descripcion: 'Solo se elimina si está vacía.',
      textoConfirmar: 'Eliminar',
    });
    if (!confirmado) return;
    this.guardar(this.servicio.eliminarCarpeta(carpeta.id), () => {
      this.carpetaId.set(carpeta.padre_id);
      this.refrescar();
    });
  }

  guardarImagen(): void {
    const imagen = this.imagen();
    if (!imagen) return;
    const codigos = this.codigos().split(/[\s,]+/).filter(Boolean);
    this.guardar(this.servicio.editar(imagen.id, this.descripcion(), codigos), (cambiada) => {
      this.imagenes.update((todas) => todas.map((i) => (i.id === cambiada.id ? cambiada : i)));
      this.cerrarVentana();
    });
  }

  estadoDesdeVentana(estado: EstadoImagen): void {
    const imagen = this.imagen();
    if (!imagen) return;
    this.cerrarVentana();
    void this.cambiarEstado([imagen.id], estado);
  }

  private guardar<T>(peticion: Observable<T>, alTerminar: (respuesta: T) => void): void {
    this.guardando.set(true);
    this.errorVentana.set(null);
    peticion.subscribe({
      next: (respuesta) => {
        this.guardando.set(false);
        alTerminar(respuesta);
      },
      error: (r) => {
        this.guardando.set(false);
        const mensaje = r.error?.mensaje ?? 'No fue posible guardar el cambio.';
        if (this.ventana()) this.errorVentana.set(mensaje);
        else this.feedback.error('No se hizo el cambio', mensaje);
      },
    });
  }

  // Carga

  pedirArchivos(carpeta: boolean): void {
    (carpeta ? this.entradaCarpeta() : this.entradaArchivos())?.nativeElement.click();
  }

  alElegir(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivos = deEntrada([...(entrada.files ?? [])]);
    entrada.value = '';
    if (archivos.length) void this.subir(archivos);
  }

  alPasar(evento: DragEvent): void {
    if (!this.aceptaCarga() || !evento.dataTransfer?.types.includes('Files')) return;
    evento.preventDefault();
    this.encima.set(true);
  }

  async alSoltar(evento: DragEvent): Promise<void> {
    if (!evento.dataTransfer?.types.includes('Files')) return;
    evento.preventDefault();
    this.encima.set(false);
    if (!this.aceptaCarga()) return;
    try {
      await this.subir(await deArrastre(evento.dataTransfer));
    } catch {
      this.feedback.error('No se pudo leer la carpeta', 'Prueba con el botón «Subir carpeta».');
    }
  }

  aceptaCarga(): boolean {
    return this.puedeEditar() && this.cargaDisponible() && !this.carga.activa() && !this.leyendo();
  }

  private async subir(archivos: ArchivoEnCarpeta[]): Promise<void> {
    if (!this.aceptaCarga()) return;
    this.leyendo.set(true);
    try {
      const lectura = await leerCatalogo(archivos);
      if (!lectura.imagenes.length && !lectura.incompletas.length) {
        this.feedback.warning('No encontramos imágenes del catálogo', 'Cada una necesita sus archivos WebP -512, -128 y -44 (u -88).');
        return;
      }
      const notas = [
        lectura.sinDibujo ? `${lectura.sinDibujo} productos de catalogo.json aún no tienen dibujo.` : '',
        lectura.ignorados ? `${lectura.ignorados} ${lectura.ignorados === 1 ? 'archivo no es' : 'archivos no son'} del catálogo.` : '',
      ];
      this.notaCarga.set(notas.filter(Boolean).join(' ') || null);
      this.verCarga.set(true);
      this.leyendo.set(false);
      await this.carga.iniciar(lectura, this.carpetaId());
      this.refrescar();
    } catch (error) {
      this.feedback.error('No se pudo leer la carga', error instanceof Error ? error.message : undefined);
    } finally {
      this.leyendo.set(false);
    }
  }

  async reintentar(): Promise<void> {
    await this.carga.reintentar();
    this.refrescar();
  }
}

/** Si alguien agrega imágenes entre páginas, una puede llegar dos veces. */
function unir(actuales: ImagenCatalogo[], nuevas: ImagenCatalogo[]): ImagenCatalogo[] {
  const vistas = new Set(actuales.map((i) => i.id));
  return [...actuales, ...nuevas.filter((i) => !vistas.has(i.id))];
}
