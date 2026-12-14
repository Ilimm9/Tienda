import { Component, computed, inject, OnInit, signal } from '@angular/core';

import { ContextoService } from '../../contexto/contexto.service';
import { SeccionOcultable, VistasService } from '../../contexto/vistas.service';

interface SeccionVista {
  readonly clave: SeccionOcultable | 'productos' | 'unidades';
  readonly nombre: string;
  readonly descripcion: string;
  /** Texto gris cuando la sección está apagada: qué se oculta. */
  readonly oculto?: string;
  /** Las secciones fijas las usan compras e inventario: no se pueden ocultar. */
  readonly fija: boolean;
}

const SECCIONES: readonly SeccionVista[] = [
  { clave: 'productos', nombre: 'Productos', descripcion: 'Lo usan compras, precios e inventario', fija: true },
  {
    clave: 'marcas',
    nombre: 'Marcas',
    descripcion: 'Campo y filtro «Marca» de los productos',
    oculto: 'Se ocultan el campo y el filtro «Marca»',
    fija: false,
  },
  {
    clave: 'categorias',
    nombre: 'Categorías',
    descripcion: 'Campo, filtro y columna «Categoría» de los productos',
    oculto: 'Se ocultan el campo, el filtro y la columna «Categoría»',
    fija: false,
  },
  { clave: 'unidades', nombre: 'Unidades de medida', descripcion: 'Las usan compras e inventario', fija: true },
];

/** Configuración > Vistas: el propietario elige qué secciones ve su equipo (adecuación 1). */
@Component({
  selector: 'app-vistas',
  templateUrl: './vistas.component.html',
  styleUrl: './vistas.component.css',
})
export class VistasComponent implements OnInit {
  private readonly vistas = inject(VistasService);
  readonly contexto = inject(ContextoService);

  readonly secciones = SECCIONES;
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly error = signal<string | null>(null);
  private readonly guardadas = signal<ReadonlySet<SeccionOcultable>>(new Set());
  readonly borrador = signal<ReadonlySet<SeccionOcultable>>(new Set());

  readonly cambios = computed(() =>
    SECCIONES.filter((seccion) => !seccion.fija && this.oculta(seccion, this.borrador()) !== this.oculta(seccion, this.guardadas())).length,
  );
  /** Confirmación en texto verde; se borra al volver a cambiar algo. */
  readonly guardado = signal(false);

  ngOnInit(): void {
    this.vistas.asegurar().subscribe({
      next: () => {
        const ocultas = new Set(this.vistas.ocultas());
        this.guardadas.set(ocultas);
        this.borrador.set(new Set(ocultas));
        this.cargando.set(false);
      },
      error: () => {
        this.cargando.set(false);
        this.error.set('No fue posible cargar las vistas.');
      },
    });
  }

  dato(seccion: SeccionVista): string {
    return this.visible(seccion) || !seccion.oculto ? seccion.descripcion : seccion.oculto;
  }

  visible(seccion: SeccionVista): boolean {
    return seccion.fija || !this.oculta(seccion, this.borrador());
  }

  alternar(seccion: SeccionVista): void {
    if (seccion.fija || this.guardando()) return;
    const clave = seccion.clave as SeccionOcultable;
    const siguiente = new Set(this.borrador());
    if (siguiente.has(clave)) siguiente.delete(clave);
    else siguiente.add(clave);
    this.borrador.set(siguiente);
    this.guardado.set(false);
  }

  descartar(): void {
    this.borrador.set(new Set(this.guardadas()));
  }

  guardar(): void {
    if (!this.cambios() || this.guardando()) return;
    this.guardando.set(true);
    this.error.set(null);
    this.vistas.guardar([...this.borrador()]).subscribe({
      next: (vistas) => {
        const ocultas = new Set(vistas.secciones_ocultas ?? []);
        this.guardadas.set(ocultas);
        this.borrador.set(new Set(ocultas));
        this.guardando.set(false);
        this.guardado.set(true);
      },
      error: (response) => {
        this.guardando.set(false);
        this.error.set(response?.error?.mensaje ?? 'No fue posible guardar las vistas.');
      },
    });
  }

  private oculta(seccion: SeccionVista, ocultas: ReadonlySet<SeccionOcultable>): boolean {
    return !seccion.fija && ocultas.has(seccion.clave as SeccionOcultable);
  }
}
