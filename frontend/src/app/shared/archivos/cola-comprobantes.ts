import { computed, signal } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';

import { AnuncioArchivo, ArchivosService, comoErrorCarga, FirmaSubida } from './archivos.service';
import { ElementoCarga } from './carga-archivos.component';
import { prepararTicket } from './reducir-imagen';

/** Cómo se firma y se cierra cada subida; cambia entre la captura y una compra ya registrada. */
export interface CanalCarga {
  firmar: (anuncio: AnuncioArchivo) => Observable<{ firmas: FirmaSubida[] }>;
  terminar: (archivoId: string) => Observable<unknown>;
  alTerminar?: (elementoId: string) => void;
}

interface Pieza extends ElementoCarga {
  origen: File;
  contenido?: Blob;
  archivoId?: string;
}

/** Sube comprobantes uno por uno mientras la persona sigue trabajando. */
export class ColaComprobantes {
  private readonly piezas = signal<Pieza[]>([]);
  private readonly cortes = new Map<string, AbortController>();
  private turno: Promise<void> = Promise.resolve();
  readonly elementos = this.piezas.asReadonly();
  readonly pendientes = computed(() => this.piezas().some((p) => p.estado === 'preparando' || p.estado === 'subiendo'));
  readonly conError = computed(() => this.piezas().some((p) => p.estado === 'error'));
  /** Identificadores listos para guardar con la compra. */
  readonly listos = computed(() => this.piezas().flatMap((p) => (p.estado === 'listo' && p.archivoId ? [p.archivoId] : [])));

  constructor(
    private readonly archivos: ArchivosService,
    private readonly canal: CanalCarga,
  ) {}

  agregar(archivos: File[]): void {
    for (const origen of archivos) {
      const id = crypto.randomUUID();
      this.piezas.update((lista) => [...lista, { id, nombre: origen.name || 'Foto', estado: 'preparando', progreso: 0, origen }]);
      this.encolar(id);
    }
  }

  reintentar(id: string): void {
    this.cambiar(id, { estado: 'preparando', progreso: 0, mensaje: undefined });
    this.encolar(id);
  }

  quitar(id: string): void {
    this.cortes.get(id)?.abort();
    const pieza = this.buscar(id);
    if (pieza?.ver) URL.revokeObjectURL(pieza.ver);
    this.piezas.update((lista) => lista.filter((p) => p.id !== id));
  }

  vaciar(): void {
    for (const pieza of this.piezas()) this.quitar(pieza.id);
  }

  /** Espera lo que falta, con un límite: la compra nunca se queda detenida por un archivo. */
  async esperar(limiteMs: number): Promise<void> {
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const limite = new Promise<void>((resolver) => (reloj = setTimeout(resolver, limiteMs)));
    await Promise.race([this.turno, limite]);
    clearTimeout(reloj);
  }

  private encolar(id: string): void {
    this.turno = this.turno.then(() => this.subir(id));
  }

  private async subir(id: string): Promise<void> {
    const pieza = this.buscar(id);
    if (!pieza) return;
    const corte = new AbortController();
    this.cortes.set(id, corte);
    try {
      const contenido = pieza.contenido ?? (await prepararTicket(pieza.origen));
      if (!this.buscar(id)) return;
      this.cambiar(id, { contenido, ver: pieza.ver ?? URL.createObjectURL(contenido), estado: 'subiendo' });
      const { firmas } = await firstValueFrom(this.canal.firmar({ tipo: contenido.type, tamano: contenido.size }));
      await this.archivos.subir(firmas[0], contenido, (progreso) => this.cambiar(id, { progreso }), corte.signal);
      if (!this.buscar(id)) return;
      await firstValueFrom(this.canal.terminar(firmas[0].id), { defaultValue: null });
      this.cambiar(id, { estado: 'listo', progreso: 1, archivoId: firmas[0].id });
      this.canal.alTerminar?.(id);
    } catch (error) {
      const { message, reintentable } = comoErrorCarga(error);
      this.cambiar(id, { estado: 'error', mensaje: message, reintentable });
    } finally {
      this.cortes.delete(id);
    }
  }

  private buscar(id: string): Pieza | undefined {
    return this.piezas().find((p) => p.id === id);
  }

  private cambiar(id: string, cambio: Partial<Pieza>): void {
    this.piezas.update((lista) => lista.map((p) => (p.id === id ? { ...p, ...cambio } : p)));
  }
}
