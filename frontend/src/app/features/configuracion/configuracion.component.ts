import { Component, computed, inject, signal } from '@angular/core';

import { ContextoService } from '../../contexto/contexto.service';
import { PERMISOS } from '../../contexto/permisos';
import { ConfiguracionPreciosComponent } from './configuracion-precios.component';
import { VistasComponent } from './vistas.component';

type Pestana = 'precios' | 'catalogo';

/** Configuración del negocio activo: Precios (por sucursal) y Catálogo (solo propietario). */
@Component({
  selector: 'app-configuracion',
  imports: [ConfiguracionPreciosComponent, VistasComponent],
  templateUrl: './configuracion.component.html',
  styleUrl: './configuracion.component.css',
})
export class ConfiguracionComponent {
  readonly contexto = inject(ContextoService);
  readonly pestanas = computed(() => {
    const lista: { clave: Pestana; nombre: string }[] = [];
    if (this.contexto.puede(PERMISOS.precioConfigurar)) lista.push({ clave: 'precios', nombre: 'Precios' });
    if (this.contexto.negocio()?.tipo_miembro === 'propietario') lista.push({ clave: 'catalogo', nombre: 'Catálogo' });
    return lista;
  });
  private readonly elegida = signal<Pestana | null>(null);
  readonly activa = computed(() => this.elegida() ?? this.pestanas()[0]?.clave ?? null);

  elegir(clave: Pestana): void {
    this.elegida.set(clave);
  }

  /** Flechas izquierda y derecha entre pestañas. */
  mover(evento: Event, paso: number): void {
    const lista = this.pestanas();
    const indice = lista.findIndex((item) => item.clave === this.activa());
    const destino = (indice + paso + lista.length) % lista.length;
    evento.preventDefault();
    this.elegir(lista[destino].clave);
    (evento.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('[role=tab]')[destino]?.focus();
  }
}
