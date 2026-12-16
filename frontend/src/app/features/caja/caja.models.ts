export interface Caja {
  id: string;
  sucursal_id: string;
  nombre: string;
  fondo_sugerido: number;
  activa: boolean;
  /** Sin personas asignadas la usan todas las de la sucursal. */
  usuarios: string[];
  abierta: boolean;
}

export interface PersonaCaja {
  id: string;
  nombre: string;
}

export type TipoMovimiento = 'ENTRADA' | 'RETIRO' | 'CANCELACION' | 'APERTURA_CAJON';

export interface MovimientoCaja {
  id: string;
  tipo: TipoMovimiento;
  importe: number;
  motivo: string;
  usuario: string;
  creado_en: string;
}

/** De dejar el fondo a contar. Los importes solo llegan a quien tiene `caja.administrar`. */
export interface SesionCaja {
  id: string;
  caja_id: string;
  caja: string;
  sucursal_id: string;
  estado: 'ABIERTA' | 'CERRADA';
  abierta_en: string;
  abierta_por: string;
  fondo?: number;
  ventas_efectivo?: number;
  entradas?: number;
  salidas?: number;
  esperado?: number;
  contado?: number;
  /** Negativa cuando falta dinero. */
  diferencia?: number;
  nota?: string;
  cerrada_en?: string;
  cerrada_por?: string;
  movimientos?: MovimientoCaja[];
}

export interface CajasAbiertas {
  items: SesionCaja[];
  sin_caja?: { ventas: number; efectivo: number };
}

/** Importes en pesos con dos decimales; la API los convierte a centavos exactos. */
export interface GuardarCaja {
  sucursal_id?: string;
  nombre: string;
  fondo_sugerido: string;
  activa?: boolean;
  usuarios: string[];
}
