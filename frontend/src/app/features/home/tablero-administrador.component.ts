import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';

import { ContextoService } from '../../contexto/contexto.service';
import { PERMISOS } from '../../contexto/permisos';
import { esGranel, simboloVenta, textoCantidad } from '../../shared/medida';
import { ModalComponent } from '../../shared/ui/modal/modal.component';
import { ESTADO_COMPRA_PREPARADA } from '../compras/compras.models';
import { Barras3dComponent, moneda } from './graficas/barras-3d.component';
import { TendenciaComponent } from './graficas/tendencia.component';
import {
  agruparPorProveedor,
  alcance,
  cantidadValida,
  comparacion,
  DIAS_CORTOS,
  diaCorto,
  fechaCorta,
  horaCorta,
  nivelCalor,
  rangoHoras,
  Tono,
} from './tablero-calculos';
import { ComprasSugeridas, PeriodoTablero, Sugerencia, TableroAdministrador } from './tablero.models';
import { TableroService } from './tablero.service';

const ZONA = 'America/Mexico_City';
/** Lunes primero, como el calendario en México. */
const ORDEN_DIAS = [1, 2, 3, 4, 5, 6, 0];
const LOTES_VISIBLES = 5;

type Pestana = 'vendidos' | 'ganancia' | 'quietos';

interface Aviso {
  titulo: string;
  detalle: string;
  tono: 'peligro' | 'aviso';
  icono: string;
  ruta?: string;
  ancla?: string;
}

@Component({
  selector: 'app-tablero-administrador',
  imports: [Barras3dComponent, TendenciaComponent, RouterLink, ModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './tablero-administrador.component.html',
  styleUrl: './tablero-administrador.component.css',
})
export class TableroAdministradorComponent {
  private readonly contexto = inject(ContextoService);
  private readonly servicio = inject(TableroService);
  private readonly router = inject(Router);
  readonly periodo = input.required<PeriodoTablero>();

  readonly moneda = moneda;
  readonly textoCantidad = textoCantidad;
  readonly simboloVenta = simboloVenta;
  readonly esGranel = esGranel;
  readonly fechaCorta = fechaCorta;

  readonly datos = signal<TableroAdministrador | null>(null);
  readonly cargando = signal(true);
  readonly error = signal(false);
  readonly sugeridas = signal<ComprasSugeridas | null>(null);
  readonly errorCompras = signal(false);

  readonly puedeCompras = computed(() => this.contexto.puede(PERMISOS.compraVer));
  readonly puedeRegistrarCompra = computed(() => this.contexto.puede(PERMISOS.compraRegistrar));

  readonly serie = signal<'Ventas' | 'Compras'>('Ventas');
  readonly pestana = signal<Pestana>('vendidos');
  readonly proveedor = signal('');
  readonly quitados = signal<ReadonlySet<string>>(new Set());
  readonly cantidades = signal<Readonly<Record<string, number>>>({});
  readonly todosLotes = signal(false);
  readonly horaVista = signal<string | null>(null);
  readonly preparando = signal(false);

  private consulta?: Subscription;
  private consultaCompras?: Subscription;
  private readonly recarga = signal(0);

  constructor() {
    effect(() => {
      const negocio = this.contexto.negocio()?.id;
      const sucursal = this.contexto.sucursal()?.id;
      const periodo = this.periodo();
      this.recarga();
      if (!negocio || !sucursal) return;
      untracked(() => this.cargar(negocio, sucursal, periodo));
    });
    effect(() => {
      const negocio = this.contexto.negocio()?.id;
      const sucursal = this.contexto.sucursal()?.id;
      this.recarga();
      if (!negocio || !sucursal || !this.puedeCompras()) return;
      untracked(() => this.cargarCompras(negocio, sucursal));
    });
    inject(DestroyRef).onDestroy(() => {
      this.consulta?.unsubscribe();
      this.consultaCompras?.unsubscribe();
    });
  }

  private cargar(negocio: string, sucursal: string, periodo: PeriodoTablero): void {
    this.consulta?.unsubscribe();
    this.cargando.set(true);
    this.error.set(false);
    this.consulta = this.servicio.administrador(negocio, sucursal, periodo).subscribe({
      next: (datos) => {
        this.datos.set(datos);
        this.cargando.set(false);
        if (!datos.ganancia && this.pestana() === 'ganancia') this.pestana.set('vendidos');
      },
      error: () => {
        this.error.set(true);
        this.cargando.set(false);
      },
    });
  }

  private cargarCompras(negocio: string, sucursal: string): void {
    this.consultaCompras?.unsubscribe();
    this.errorCompras.set(false);
    this.consultaCompras = this.servicio.comprasSugeridas(negocio, sucursal).subscribe({
      next: (sugeridas) => {
        this.sugeridas.set(sugeridas);
        this.quitados.set(new Set());
        this.cantidades.set({});
      },
      error: () => this.errorCompras.set(true),
    });
  }

  reintentar(): void {
    this.recarga.update((n) => n + 1);
  }

  // Cifras del periodo: lo vendido va en azul; la comparación es contra el periodo anterior a la misma hora.
  readonly cifras = computed(() => {
    const d = this.datos();
    if (!d) return [];
    const periodo = this.periodo();
    const puntos = d.tendencia;
    const cifra = (titulo: string, valor: string, actual: number, anterior: number, nota: string, valores: number[]) => ({
      titulo,
      valor,
      nota,
      valores,
      ...comparacion(actual, anterior, periodo),
    });
    const lista = [
      cifra('Vendido', moneda(d.actual.vendido), d.actual.vendido, d.anterior.vendido, 'Ventas pagadas, con IVA', puntos.map((p) => p.vendido)),
    ];
    if (d.actual.utilidad !== undefined || d.anterior.utilidad !== undefined) {
      lista.push(
        cifra('Utilidad', moneda(d.actual.utilidad ?? 0), d.actual.utilidad ?? 0, d.anterior.utilidad ?? 0, 'Lo cobrado menos el costo',
          puntos.map((p) => p.utilidad ?? 0)),
      );
    }
    lista.push(
      cifra('Ticket promedio', moneda(d.actual.promedio), d.actual.promedio, d.anterior.promedio, 'Vendido entre tickets',
        puntos.map((p) => (p.tickets ? p.vendido / p.tickets : 0))),
      cifra('Tickets', d.actual.tickets.toLocaleString('es-MX'), d.actual.tickets, d.anterior.tickets, 'Sin contar cancelados',
        puntos.map((p) => p.tickets)),
    );
    return lista;
  });

  readonly series = computed(() => (this.datos()?.semana.some((d) => d.compras !== undefined) ? (['Ventas', 'Compras'] as const) : (['Ventas'] as const)));
  readonly dias = computed(() =>
    (this.datos()?.semana ?? []).map((d) => ({
      etiqueta: diaCorto(d.fecha),
      valor: this.serie() === 'Ventas' ? d.ventas : (d.compras ?? 0),
    })),
  );
  readonly totalSemana = computed(() => this.dias().reduce((suma, d) => suma + d.valor, 0));

  readonly avisos = computed<Aviso[]>(() => {
    const d = this.datos();
    const avisos: Aviso[] = [];
    const agotados = (this.sugeridas()?.items ?? []).filter((s) => s.existencia <= 0);
    if (agotados.length) {
      const primero = agotados[0];
      avisos.push({
        titulo: agotados.length === 1 ? `${primero.nombre} está agotado` : `${agotados.length} productos agotados`,
        detalle:
          agotados.length === 1
            ? `Se venden ${textoCantidad(primero.venta_diaria, primero.venta_por)} al día`
            : `Entre ellos ${primero.nombre}, que se vende ${textoCantidad(primero.venta_diaria, primero.venta_por)} al día`,
        tono: 'peligro',
        icono: 'pi pi-box',
        ancla: 'comprar',
      });
    }
    if (d?.faltante) {
      avisos.push({
        titulo: `Faltaron ${moneda(Math.abs(d.faltante.diferencia))} en el corte de ${d.faltante.caja}`,
        detalle: `${d.faltante.persona}, ${fechaCorta(d.faltante.cerrada_en.slice(0, 10))} a las ${horaCorta(d.faltante.cerrada_en, ZONA)}`,
        tono: 'peligro',
        icono: 'pi pi-wallet',
        ruta: '/ventas/caja',
      });
    }
    const urgentes = (d?.lotes ?? []).filter((l) => l.dias <= 7);
    if (urgentes.length) {
      const proximo = urgentes.find((l) => l.dias >= 0) ?? urgentes[0];
      avisos.push({
        titulo: urgentes.length === 1 ? '1 lote caducado o por caducar' : `${urgentes.length} lotes caducados o por caducar`,
        detalle: `${proximo.dias < 0 ? 'Caducó' : 'El más próximo'}: ${proximo.producto}, el ${fechaCorta(proximo.caducidad)}`,
        tono: 'aviso',
        icono: 'pi pi-calendar',
        ancla: 'lotes',
      });
    }
    if (d?.costos_por_validar) {
      avisos.push({
        titulo: d.costos_por_validar === 1 ? '1 costo por validar' : `${d.costos_por_validar} costos por validar`,
        detalle: 'Cambiaron en una compra',
        tono: 'aviso',
        icono: 'pi pi-tag',
        ruta: '/precios/validaciones',
      });
    }
    return avisos;
  });

  ir(aviso: Aviso): void {
    if (aviso.ruta) {
      void this.router.navigateByUrl(aviso.ruta);
      return;
    }
    document.getElementById(aviso.ancla ?? '')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // «Qué comprar»
  readonly proveedores = computed(() => {
    const nombres = new Map<string, string>();
    for (const s of this.sugeridas()?.items ?? []) nombres.set(s.proveedor_id ?? 'ninguno', s.proveedor ?? 'Sin proveedor');
    return [...nombres].map(([id, nombre]) => ({ id, nombre })).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  });
  readonly filas = computed(() => {
    const sugeridas = this.sugeridas();
    if (!sugeridas) return [];
    const filtro = this.proveedor();
    return sugeridas.items
      .filter((s) => !filtro || (s.proveedor_id ?? 'ninguno') === filtro)
      .map((s) => {
        const cantidad = this.cantidades()[s.producto_negocio_id] ?? s.comprar;
        const valida = cantidadValida(cantidad, s.venta_por);
        return {
          s,
          cantidad,
          valida,
          elegido: !this.quitados().has(s.producto_negocio_id),
          alcance: alcance(s.dias_restantes, sugeridas.dias),
          costo: s.costo === undefined || !valida ? null : s.costo * cantidad,
        };
      });
  });
  readonly elegidas = computed(() => this.filas().filter((f) => f.elegido && f.valida));
  readonly hayCostos = computed(() => (this.sugeridas()?.items ?? []).some((s) => s.costo !== undefined));
  readonly totalCompra = computed(() => this.elegidas().reduce((suma, f) => suma + (f.costo ?? 0), 0));
  readonly grupos = computed(() => agruparPorProveedor(this.elegidas().map((f) => ({ sugerencia: f.s, cantidad: f.cantidad }))));
  readonly notaTotal = computed(() => {
    const elegidas = this.elegidas();
    const productos = elegidas.length === 1 ? '1 producto elegido' : `${elegidas.length} productos elegidos`;
    const proveedores = this.grupos().length === 1 ? '1 proveedor' : `${this.grupos().length} proveedores`;
    const sinCosto = this.hayCostos() ? elegidas.filter((f) => f.s.costo === undefined).length : 0;
    return (
      `${productos} de ${proveedores}` +
      (sinCosto ? `. ${sinCosto === 1 ? '1 producto sin costo no suma' : `${sinCosto} productos sin costo no suman`} al total` : '')
    );
  });
  readonly sinHistorial = computed(() => {
    const lista = this.sugeridas()?.sin_historial ?? [];
    if (!lista.length) return '';
    const nombres = lista.slice(0, 4).map((p) => p.nombre);
    const resto = lista.length - nombres.length;
    return nombres.join(', ') + (resto > 0 ? ` y ${resto} más` : '');
  });

  alternar(s: Sugerencia): void {
    this.quitados.update((actual) => {
      const nuevo = new Set(actual);
      if (!nuevo.delete(s.producto_negocio_id)) nuevo.add(s.producto_negocio_id);
      return nuevo;
    });
  }

  cambiarCantidad(s: Sugerencia, texto: string): void {
    const valor = Number(texto.replace(',', '.'));
    this.cantidades.update((actual) => ({ ...actual, [s.producto_negocio_id]: valor }));
  }

  /** Abre Registrar compra con los productos de un proveedor; nada se guarda hasta confirmar allá. */
  abrirCompra(grupo: ReturnType<typeof agruparPorProveedor>[number]): void {
    this.preparando.set(false);
    void this.router.navigate(['/compras/nueva'], { state: { [ESTADO_COMPRA_PREPARADA]: grupo.compra } });
  }

  // Productos
  readonly pestanas = computed(() => {
    const lista: { id: Pestana; texto: string }[] = [{ id: 'vendidos', texto: 'Vendidos' }];
    if (this.datos()?.ganancia) lista.push({ id: 'ganancia', texto: 'Ganancia' });
    lista.push({ id: 'quietos', texto: 'Sin movimiento' });
    return lista;
  });
  readonly notaProductos = computed(
    () =>
      ({
        vendidos: 'Importe vendido en el periodo.',
        ganancia: 'Utilidad en el periodo, solo productos con costo.',
        quietos: this.datos()?.sin_movimiento.some((p) => p.valor !== undefined)
          ? 'Con existencia y sin ventas en 30 días. Dinero detenido, a costo.'
          : 'Con existencia y sin ventas en 30 días.',
      })[this.pestana()],
  );
  readonly productos = computed(() => {
    const d = this.datos();
    if (!d) return [];
    if (this.pestana() === 'quietos') {
      const max = Math.max(...d.sin_movimiento.map((p) => p.valor ?? p.existencia), 0) || 1;
      return d.sin_movimiento.map((p) => ({
        nombre: p.nombre,
        detalle: textoCantidad(p.existencia, p.venta_por) + (p.ultima_venta ? `, última venta el ${fechaCorta(p.ultima_venta)}` : ', sin ventas'),
        valor: p.valor !== undefined ? moneda(p.valor) : textoCantidad(p.existencia, p.venta_por),
        ancho: ((p.valor ?? p.existencia) / max) * 100,
        quieto: true,
      }));
    }
    const lista = this.pestana() === 'ganancia' ? (d.ganancia ?? []) : d.vendidos;
    const max = Math.max(...lista.map((p) => p.importe), 0) || 1;
    return lista.map((p) => ({
      nombre: p.nombre,
      detalle: textoCantidad(p.cantidad, p.venta_por),
      valor: moneda(p.importe),
      ancho: (p.importe / max) * 100,
      quieto: false,
    }));
  });

  // Lotes
  readonly lotes = computed(() => {
    const lotes = this.datos()?.lotes ?? [];
    return (this.todosLotes() ? lotes : lotes.slice(0, LOTES_VISIBLES)).map((l) => ({
      ...l,
      detalle: [l.numero_lote ? `Lote ${l.numero_lote}` : 'Sin número de lote', `Recibidos ${textoCantidad(l.recibido, l.venta_por)}`, l.proveedor]
        .filter(Boolean)
        .join(' · '),
      estado: l.dias < 0 ? 'Caducado' : l.dias === 0 ? 'Caduca hoy' : l.dias === 1 ? 'Mañana' : `En ${l.dias} días`,
      tono: (l.dias < 0 ? 'peligro' : l.dias <= 7 ? 'aviso' : 'neutro') as Tono,
    }));
  });
  readonly masLotes = computed(() => (this.datos()?.lotes?.length ?? 0) > LOTES_VISIBLES);

  // Horas de más venta
  readonly horas = computed(() => rangoHoras(this.datos()?.horas ?? []));
  readonly mapa = computed(() => {
    const horas = this.datos()?.horas ?? [];
    const valor = new Map(horas.map((h) => [`${h.dia}-${h.hora}`, h.promedio]));
    const maximo = Math.max(0, ...horas.map((h) => h.promedio));
    return ORDEN_DIAS.map((dia) => ({
      dia: DIAS_CORTOS[dia],
      celdas: this.horas().map((hora) => {
        const promedio = valor.get(`${dia}-${hora}`) ?? 0;
        return { nivel: nivelCalor(promedio, maximo), texto: `${DIAS_CORTOS[dia]} ${hora}:00: ${moneda(promedio)} en promedio` };
      }),
    }));
  });
  readonly horaFuerte = computed(() => {
    const horas = this.datos()?.horas ?? [];
    if (!horas.length) return 'Aún no hay ventas suficientes para ver tus horas fuertes.';
    const fuerte = horas.reduce((a, b) => (b.promedio > a.promedio ? b : a));
    const dia = ['El domingo', 'El lunes', 'El martes', 'El miércoles', 'El jueves', 'El viernes', 'El sábado'][fuerte.dia];
    return `${dia} a las ${fuerte.hora}:00 es tu hora más fuerte. Promedio de las últimas 4 semanas.`;
  });

  // Ventas por persona
  readonly personas = computed(() => {
    const personas = this.datos()?.personas ?? [];
    const max = Math.max(0, ...personas.map((p) => p.vendido)) || 1;
    return personas.map((p) => ({ ...p, ancho: (p.vendido / max) * 100 }));
  });

  readonly horaCorta = (instante: string) => horaCorta(instante, ZONA);
}
