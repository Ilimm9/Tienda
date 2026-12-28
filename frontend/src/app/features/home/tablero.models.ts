import { VentaPor } from '../../shared/medida';

/** Importes en pesos con dos decimales y cantidades en piezas o en kg, L o m, como los manda la API. */
export type PeriodoTablero = 'hoy' | '7' | '30';

export interface CifrasTablero {
  vendido: number;
  tickets: number;
  promedio: number;
  /** Solo con `ventas.ver_costos` y si alguna venta tiene costo. */
  utilidad?: number;
}

export interface PuntoTablero {
  inicio: string;
  vendido: number;
  tickets: number;
  utilidad?: number;
}

export interface DiaTablero {
  fecha: string;
  ventas: number;
  /** Solo con `compras.ver`. */
  compras?: number;
}

export interface ProductoCifra {
  producto_negocio_id: string;
  nombre: string;
  venta_por: VentaPor;
  cantidad: number;
  importe: number;
}

export interface ProductoQuieto {
  producto_negocio_id: string;
  nombre: string;
  venta_por: VentaPor;
  existencia: number;
  valor?: number;
  ultima_venta?: string;
}

export interface HoraTablero {
  /** 0 = domingo. */
  dia: number;
  hora: number;
  promedio: number;
}

export interface PersonaTablero {
  usuario_id: string;
  nombre: string;
  tickets: number;
  vendido: number;
}

export interface MermasTablero {
  registros: number;
  perdido?: number;
  mayor?: { producto: string; venta_por: VentaPor; cantidad: number };
}

export interface LoteTablero {
  id: string;
  producto: string;
  numero_lote?: string;
  venta_por: VentaPor;
  recibido: number;
  proveedor?: string;
  caducidad: string;
  dias: number;
}

export interface TableroAdministrador {
  desde: string;
  hasta: string;
  actual: CifrasTablero;
  anterior: CifrasTablero;
  tendencia: PuntoTablero[];
  semana: DiaTablero[];
  vendidos: ProductoCifra[];
  ganancia?: ProductoCifra[];
  sin_movimiento: ProductoQuieto[];
  horas: HoraTablero[];
  personas: PersonaTablero[];
  mermas?: MermasTablero;
  faltante?: { caja: string; persona: string; diferencia: number; cerrada_en: string };
  cajas?: { caja: string; persona: string; abierta_en: string; esperado: number }[];
  costos_por_validar?: number;
  con_caducidades: boolean;
  lotes?: LoteTablero[];
}

export interface Sugerencia {
  producto_negocio_id: string;
  nombre: string;
  venta_por: VentaPor;
  existencia: number;
  venta_diaria: number;
  dias_restantes: number;
  comprar: number;
  proveedor_id?: string;
  proveedor?: string;
  /** Por pieza o por unidad de medida; solo con `ventas.ver_costos`. */
  costo?: number;
}

export interface ComprasSugeridas {
  dias: number;
  items: Sugerencia[];
  sin_historial: { producto_negocio_id: string; nombre: string; dias: number }[];
}

export interface TableroVendedor {
  actual: CifrasTablero;
  /** Acumulado por hora, de las 0:00 a la hora actual. */
  hoy: number[];
  /** Acumulado promedio por hora de los días anteriores; vacío si aún no hay. */
  promedio: number[];
  dias_promedio: number;
  hora: number;
  caja?: string;
  caja_desde?: string;
}
