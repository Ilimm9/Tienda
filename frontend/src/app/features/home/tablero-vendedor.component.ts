import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { Subscription, timer } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { esGranel, simboloVenta, textoCantidad } from '../../shared/medida';
import { ESTADO_AGREGAR_PRODUCTO, ProductoVendible } from '../ventas/ventas.models';
import { VentasService } from '../ventas/ventas.service';
import { moneda } from './graficas/barras-3d.component';
import { horaCorta } from './tablero-calculos';
import { TableroVendedor } from './tablero.models';
import { TableroService } from './tablero.service';

const ZONA = 'America/Mexico_City';
const RESULTADOS = 4;

@Component({
  selector: 'app-tablero-vendedor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tablero-vendedor.component.html',
  styleUrl: './tablero-vendedor.component.css',
})
export class TableroVendedorComponent {
  private readonly contexto = inject(ContextoService);
  private readonly servicio = inject(TableroService);
  private readonly ventas = inject(VentasService);
  private readonly router = inject(Router);
  readonly moneda = moneda;

  readonly datos = signal<TableroVendedor | null>(null);
  readonly error = signal(false);
  private readonly recarga = signal(0);

  readonly texto = signal('');
  readonly resultados = signal<ProductoVendible[]>([]);
  readonly buscando = signal(false);
  readonly errorBusqueda = signal(false);
  private buscado = '';

  /** Hora del punto que la persona señala en la gráfica; null muestra la actual. */
  readonly horaVista = signal<number | null>(null);

  private consulta?: Subscription;
  private busqueda?: Subscription;

  constructor() {
    effect(() => {
      const negocio = this.contexto.negocio()?.id;
      const sucursal = this.contexto.sucursal()?.id;
      this.recarga();
      if (!negocio || !sucursal) return;
      untracked(() => {
        this.consulta?.unsubscribe();
        this.error.set(false);
        this.consulta = this.servicio.vendedor(negocio, sucursal).subscribe({
          next: (datos) => this.datos.set(datos),
          error: () => this.error.set(true),
        });
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.consulta?.unsubscribe();
      this.busqueda?.unsubscribe();
    });
  }

  reintentar(): void {
    this.recarga.update((n) => n + 1);
  }

  readonly caja = computed(() => {
    const d = this.datos();
    return d?.caja && d.caja_desde ? `${d.caja} abierta desde las ${horaCorta(d.caja_desde, ZONA)}` : null;
  });

  // Consultar precio
  alEscribir(valor: string): void {
    this.texto.set(valor);
    this.busqueda?.unsubscribe();
    const texto = valor.trim();
    if (!texto) {
      this.resultados.set([]);
      this.buscando.set(false);
      this.buscado = '';
      return;
    }
    this.busqueda = timer(250).subscribe(() => this.buscar(texto));
  }

  private buscar(texto: string): void {
    const negocio = this.contexto.negocio()?.id;
    const sucursal = this.contexto.sucursal()?.id;
    if (!negocio || !sucursal) return;
    this.buscando.set(true);
    this.errorBusqueda.set(false);
    this.busqueda = this.ventas.buscar(negocio, sucursal, texto).subscribe({
      next: (r) => {
        this.buscado = texto;
        this.resultados.set(r.items.slice(0, RESULTADOS));
        this.buscando.set(false);
      },
      error: () => {
        this.errorBusqueda.set(true);
        this.buscando.set(false);
      },
    });
  }

  readonly filas = computed(() =>
    this.resultados().map((p) => {
      const existencia = textoCantidad(p.existencia, p.venta_por);
      return {
        p,
        precio: moneda(p.precio),
        unidad: esGranel(p.venta_por) ? ` por ${simboloVenta(p.venta_por)}` : '',
        estado: p.agotado ? 'Agotado' : p.existencia_baja ? `Poca existencia: ${existencia}` : `Disponible: ${existencia}`,
        tono: p.agotado ? 'peligro' : p.existencia_baja ? 'aviso' : 'exito',
      };
    }),
  );

  readonly mensajeBusqueda = computed(() => {
    const texto = this.texto().trim();
    if (!texto) return 'Escribe un nombre o escanea el código para ver precio y existencia.';
    if (this.buscando() || this.resultados().length) return '';
    if (this.errorBusqueda()) return 'No fue posible buscar. Intenta de nuevo.';
    return this.buscado ? `No encontramos «${texto}». Revisa el nombre o escanea el código de barras.` : '';
  });

  /** Abre Nueva venta y agrega el producto con las mismas reglas de existencia y pesaje. */
  agregar(producto: ProductoVendible): void {
    void this.router.navigate(['/ventas/nueva'], { state: { [ESTADO_AGREGAR_PRODUCTO]: producto } });
  }

  // Mi día y mi avance
  readonly diferencia = computed(() => {
    const d = this.datos();
    if (!d || !d.dias_promedio || !d.promedio.length) return null;
    const hoy = d.hoy[d.hora] ?? 0;
    const promedio = d.promedio[d.hora] ?? 0;
    return { valor: hoy - promedio, arriba: hoy >= promedio };
  });

  /** Horas del eje: de la primera con ventas a la última, con al menos 9:00 a 21:00 y la hora actual. */
  readonly eje = computed(() => {
    const d = this.datos();
    if (!d) return { inicio: 9, fin: 21 };
    const crece = (serie: number[]) => serie.map((v, h) => (v > (serie[h - 1] ?? 0) ? h : -1)).filter((h) => h >= 0);
    const horas = [...crece(d.hoy), ...crece(d.promedio)];
    const inicio = Math.max(0, Math.min(9, ...horas.map((h) => h - 1)));
    const fin = Math.min(23, Math.max(21, d.hora, ...horas));
    return { inicio, fin };
  });

  readonly grafica = computed(() => {
    const d = this.datos();
    const { inicio, fin } = this.eje();
    if (!d) return null;
    const maximo = Math.max(1, ...d.hoy, ...d.promedio);
    const paso = Math.pow(10, Math.floor(Math.log10(maximo)));
    const tope = Math.ceil((maximo * 1.1) / paso) * paso;
    const x = (h: number) => ((h - inicio) / (fin - inicio)) * 100;
    const y = (v: number) => 100 - (v / tope) * 100;
    const trazo = (serie: number[]) =>
      serie
        .map((v, h) => [h, v] as const)
        .filter(([h]) => h >= inicio && h <= fin)
        .map(([h, v], i) => `${i ? 'L' : 'M'}${x(h).toFixed(2)} ${y(v).toFixed(2)}`)
        .join(' ');
    const hoy = trazo(d.hoy);
    const ultima = Math.min(Math.max(d.hora, inicio), fin);
    const vista = this.horaVista();
    return {
      hoy,
      area: hoy ? `${hoy} L${x(ultima).toFixed(2)} 100 L${x(inicio).toFixed(2)} 100 Z` : '',
      promedio: d.promedio.length ? trazo(d.promedio) : '',
      punto: { x: x(ultima), y: y(d.hoy[ultima] ?? 0) },
      cruz: vista === null ? null : x(vista),
      marcas: [tope, tope / 2, 0].map((v) => moneda(v).replace(/\.00$/, '')),
      horas: Array.from({ length: fin - inicio + 1 }, (_, i) => inicio + i),
      etiquetas: Array.from({ length: fin - inicio + 1 }, (_, i) => inicio + i).filter((h) => (h - inicio) % 3 === 0),
      x,
    };
  });

  readonly lectura = computed(() => {
    const d = this.datos();
    if (!d) return '';
    const h = this.horaVista() ?? d.hora;
    const partes: string[] = [];
    if (h <= d.hora) partes.push(`hoy ${moneda(d.hoy[h] ?? 0)}`);
    if (d.promedio.length) partes.push(`tu promedio ${moneda(d.promedio[h] ?? 0)}`);
    return this.horaVista() === null ? `Venta acumulada hasta las ${h}:00` : `${h}:00: ${partes.join(', ')}`;
  });

  readonly descripcion = computed(() => {
    const d = this.datos();
    if (!d) return '';
    const hoy = `A las ${d.hora}:00 llevas ${moneda(d.hoy[d.hora] ?? 0)}`;
    if (!d.promedio.length) return hoy + '. Aún no hay días anteriores para tu promedio.';
    return `${hoy}; tu promedio a esa hora es ${moneda(d.promedio[d.hora] ?? 0)} y al cierre ${moneda(d.promedio[23] ?? 0)}.`;
  });
}
