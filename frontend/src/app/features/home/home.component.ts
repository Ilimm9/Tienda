import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';

import { EncabezadoComponent } from '../../shared/ui/encabezado/encabezado.component';
import { ContextoService } from '../../contexto/contexto.service';
import { PERMISOS } from '../../contexto/permisos';
import { PuedeDirective } from '../../contexto/puede.directive';
import { AuthService } from '../auth/auth.service';
import { PurchaseRow } from '../compras/compras.models';
import { ComprasService } from '../compras/compras.service';
import { ProductRow } from '../productos/product.models';
import { ProductosService } from '../productos/productos.service';
import { Barras3dComponent, moneda } from './graficas/barras-3d.component';
import { Dona3dComponent } from './graficas/dona-3d.component';
import { TendenciaComponent } from './graficas/tendencia.component';

const DIA = 86_400_000;
const etiquetas = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
type Compra = Pick<PurchaseRow, 'fecha_recepcion' | 'estado' | 'total' | 'piezas' | 'costos_pendientes'>;

const ZONA = 'America/Mexico_City';
/** Día calendario (YYYY-MM-DD) de un instante en la zona de la tienda. */
const diaEnZona = (fecha: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(fecha);

export function agruparCompras(compras: Compra[], hoy: Date) {
  // `fecha_recepcion` es una fecha de calendario; "hoy" se toma en la zona de la tienda para que
  // la última barra coincida con la fecha del encabezado aunque en UTC ya sea el día siguiente.
  const fin = Date.parse(diaEnZona(hoy) + 'T00:00:00Z');
  const inicio = fin - 6 * DIA;
  const dias = Array.from({ length: 7 }, (_, i) => ({
    etiqueta: etiquetas[new Date(inicio + i * DIA).getUTCDay()],
    valor: 0,
    piezas: 0,
    costos: 0,
  }));
  let anterior = 0;
  let cantidad = 0;
  for (const compra of compras) {
    if (compra.estado !== 'ACTIVA') continue;
    const indice = Math.round((Date.parse(compra.fecha_recepcion.slice(0, 10) + 'T00:00:00Z') - inicio) / DIA);
    if (indice >= -7 && indice < 0) anterior += Number(compra.total);
    if (indice >= 0 && indice < 7) {
      const dia = dias[indice];
      dia.valor += Number(compra.total);
      dia.piezas += Number(compra.piezas ?? 0);
      dia.costos += Number(compra.costos_pendientes ?? 0);
      cantidad++;
    }
  }
  return { dias, anterior, cantidad };
}

export function contarCategorias(productos: Pick<ProductRow, 'categoria'>[]) {
  const conteos = new Map<string, number>();
  for (const producto of productos) {
    const nombre = producto.categoria ?? 'Sin categoría';
    conteos.set(nombre, (conteos.get(nombre) ?? 0) + 1);
  }
  const categorias = Array.from(conteos, ([nombre, valor]) => ({ nombre, valor })).sort(
    (a, b) => b.valor - a.valor || a.nombre.localeCompare(b.nombre, 'es'),
  );
  const primeras = categorias.slice(0, 3);
  const otras = categorias.slice(3).reduce((suma, categoria) => suma + categoria.valor, 0);
  if (otras) primeras.push({ nombre: 'Otras', valor: otras });
  return primeras;
}

@Component({
  selector: 'app-home',
  imports: [EncabezadoComponent, RouterLink, PuedeDirective, Barras3dComponent, Dona3dComponent, TendenciaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './home.component.html',
  styleUrl: './home.component.css',
})
export class HomeComponent {
  readonly contexto = inject(ContextoService);
  private readonly usuario = inject(AuthService).currentUser;
  private readonly productos = inject(ProductosService);
  private readonly compras = inject(ComprasService);
  readonly alta = this.contexto.estadoAlta;
  readonly P = PERMISOS;
  readonly nombre = computed(
    () => this.usuario()?.nombres?.trim() || this.contexto.negocio()?.nombre_comercial,
  );
  private readonly fecha = new Date();
  readonly hoy = this.fecha.toLocaleDateString('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: ZONA,
  });
  private readonly fechaCorta = this.fecha.toLocaleDateString('es-MX', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: ZONA,
  });
  readonly fechaSaludo = this.fechaCorta.charAt(0).toUpperCase() + this.fechaCorta.slice(1);
  readonly series = ['Ventas', 'Compras'] as const;
  readonly serie = signal<'Ventas' | 'Compras'>('Compras');
  readonly resumen = signal(agruparCompras([], this.fecha));
  readonly porCategoria = signal<ReturnType<typeof contarCategorias>>([]);
  readonly compras7 = computed(() => this.resumen().dias);
  readonly ventas7 = computed(() => this.compras7().map(({ etiqueta }) => ({ etiqueta, valor: 0 })));
  readonly dias = computed(() => (this.serie() === 'Ventas' ? this.ventas7() : this.compras7()));
  readonly total = computed(() => this.dias().reduce((suma, dia) => suma + dia.valor, 0));
  readonly moneda = moneda;
  readonly variacion = computed(() => {
    const { cantidad, anterior } = this.resumen();
    return this.serie() === 'Compras' && cantidad && anterior > 0
      ? ((this.total() - anterior) / anterior) * 100
      : null;
  });
  readonly indicadores = computed(() => {
    const campos = [
      { clave: 'valor', titulo: 'Comprado esta semana', tono: 'verde' },
      { clave: 'piezas', titulo: 'Piezas recibidas', tono: 'verde' },
      { clave: 'costos', titulo: 'Costos por revisar', tono: 'guinda' },
    ] as const;
    return campos.map((campo) => {
      const valores = this.compras7().map((dia) => dia[campo.clave]);
      const total = valores.reduce((suma, valor) => suma + valor, 0);
      return {
        ...campo,
        valores,
        cifra: campo.clave === 'valor' ? moneda(total) : total.toLocaleString('es-MX'),
      };
    });
  });

  constructor() {
    effect((onCleanup) => {
      const negocio = this.contexto.negocio();
      const sucursal = this.contexto.sucursal();
      const hoy = new Date();
      this.resumen.set(agruparCompras([], hoy));
      this.porCategoria.set([]);
      if (this.alta() !== 'listo' || !negocio || !sucursal) return;
      const vacio = of({ items: [] });
      const consulta = forkJoin({
        productos: this.contexto.puede(PERMISOS.catalogoVer)
          ? this.productos.listByBusiness(negocio.id, sucursal.id).pipe(catchError(() => vacio))
          : vacio,
        compras: this.contexto.puede(PERMISOS.compraVer)
          ? this.compras.list(negocio.id, sucursal.id).pipe(catchError(() => vacio))
          : vacio,
      }).subscribe(({ productos, compras }) => {
        this.porCategoria.set(contarCategorias(productos.items ?? []));
        this.resumen.set(agruparCompras(compras.items ?? [], hoy));
      });
      onCleanup(() => consulta.unsubscribe());
    });
  }

  irASecciones(evento: Event): void {
    evento.preventDefault();
    document.getElementById('secciones')?.scrollIntoView({ behavior: 'smooth' });
  }
}
