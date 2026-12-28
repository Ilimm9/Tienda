import { CompraPreparada } from '../compras/compras.models';
import { aMilesimas, esGranel, VentaPor } from '../../shared/medida';
import { HoraTablero, PeriodoTablero, Sugerencia } from './tablero.models';

export const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

export type Tono = 'exito' | 'peligro' | 'aviso' | 'neutro';

/** «1.8 % más que ayer a esta hora»; sin periodo anterior no hay con qué comparar. */
export function comparacion(actual: number, anterior: number, periodo: PeriodoTablero): { texto: string; tono: Tono } {
  const contra = periodo === 'hoy' ? 'que ayer a esta hora' : `que los ${periodo} días anteriores`;
  if (!(anterior > 0)) return { texto: 'Sin datos del periodo anterior', tono: 'neutro' };
  const cambio = (actual / anterior - 1) * 100;
  if (Math.abs(cambio) < 0.05) return { texto: 'Igual ' + contra, tono: 'neutro' };
  return {
    texto: `${Math.abs(cambio).toFixed(1)} % ${cambio > 0 ? 'más' : 'menos'} ${contra}`,
    tono: cambio > 0 ? 'exito' : 'peligro',
  };
}

/** «Mié» de una fecha AAAA-MM-DD, sin depender de la zona del navegador. */
export function diaCorto(fecha: string): string {
  return DIAS_CORTOS[new Date(fecha.slice(0, 10) + 'T12:00:00Z').getUTCDay()];
}

/** «19 dic» de una fecha AAAA-MM-DD. */
export function fechaCorta(fecha: string): string {
  const d = new Date(fecha.slice(0, 10) + 'T12:00:00Z');
  return `${d.getUTCDate()} ${MESES[d.getUTCMonth()]}`;
}

/** Cuánto alcanza la existencia, con su tono y el largo de la barra sobre los días que cubre la compra. */
export function alcance(diasRestantes: number, diasCobertura: number): { texto: string; tono: Tono; ancho: number } {
  const ancho = Math.min(100, Math.max(0, (diasRestantes / diasCobertura) * 100));
  if (diasRestantes <= 0) return { texto: 'Agotado', tono: 'peligro', ancho: 0 };
  if (diasRestantes < 2) return { texto: 'Menos de 2 días', tono: 'peligro', ancho };
  const dias = Math.floor(diasRestantes);
  return { texto: `${dias} días`, tono: diasRestantes < 4 ? 'aviso' : 'neutro', ancho };
}

/** Cantidad a comprar válida: piezas enteras o medida con hasta tres decimales, mayor que cero. */
export function cantidadValida(cantidad: number, ventaPor: VentaPor): boolean {
  if (!(cantidad > 0) || !Number.isFinite(cantidad)) return false;
  return esGranel(ventaPor) ? aMilesimas(cantidad) / 1000 === cantidad : Number.isInteger(cantidad);
}

export interface FilaElegida {
  sugerencia: Sugerencia;
  cantidad: number;
}

/** Una compra por proveedor; lo que no tiene proveedor va aparte para elegirlo al registrar. */
export function agruparPorProveedor(filas: readonly FilaElegida[]): { proveedor: string; compra: CompraPreparada }[] {
  const grupos = new Map<string, { proveedor: string; compra: CompraPreparada }>();
  for (const { sugerencia: s, cantidad } of filas) {
    const clave = s.proveedor_id ?? '';
    if (!grupos.has(clave)) {
      grupos.set(clave, { proveedor: s.proveedor ?? 'Sin proveedor', compra: { proveedor_id: s.proveedor_id ?? null, renglones: [] } });
    }
    grupos.get(clave)!.compra.renglones.push({
      producto_negocio_id: s.producto_negocio_id,
      nombre: s.nombre,
      venta_por: s.venta_por,
      cantidad,
    });
  }
  return [...grupos.values()].sort(
    (a, b) => Number(!a.compra.proveedor_id) - Number(!b.compra.proveedor_id) || a.proveedor.localeCompare(b.proveedor, 'es'),
  );
}

/** Horas que muestra el mapa: de la primera a la última con ventas, al menos de 8:00 a 20:00. */
export function rangoHoras(horas: readonly HoraTablero[]): number[] {
  const conVenta = horas.filter((h) => h.promedio > 0).map((h) => h.hora);
  const inicio = Math.min(8, ...conVenta);
  const fin = Math.max(20, ...conVenta);
  return Array.from({ length: fin - inicio + 1 }, (_, i) => inicio + i);
}

/** Nivel 0 (sin venta) a 5 sobre la hora más fuerte. */
export function nivelCalor(valor: number, maximo: number): number {
  if (!(valor > 0) || !(maximo > 0)) return 0;
  const proporcion = valor / maximo;
  if (proporcion < 0.2) return 1;
  if (proporcion < 0.4) return 2;
  if (proporcion < 0.6) return 3;
  if (proporcion < 0.8) return 4;
  return 5;
}

/** Saludo según la hora local. */
export function saludo(hora: number): string {
  if (hora < 12) return 'Buenos días';
  if (hora < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

/** «8:02» en la hora del negocio. */
export function horaCorta(instante: string, zona: string): string {
  return new Intl.DateTimeFormat('es-MX', { hour: 'numeric', minute: '2-digit', hourCycle: 'h23', timeZone: zona })
    .format(new Date(instante))
    .replace(/^0(?=\d)/, '');
}
