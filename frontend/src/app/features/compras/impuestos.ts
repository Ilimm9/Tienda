/** Tasas que ofrece el formulario, en porcentaje. Las mismas que siembra el backend. */
export const TASAS_IEPS = [8, 25, 26.5, 30, 53, 160];
export const TASAS_IVA = [16, 0];

/** Qué impuestos ya vienen en los importes del ticket: se separan para verlos, pero no se suman. */
export interface ImpuestosTicket {
  ivaIncluido: boolean;
  iepsIncluido: boolean;
}
/** Lo más común en los tickets, mientras no se sepa cómo vienen los del proveedor. */
export const IMPUESTOS_INICIALES: ImpuestosTicket = { ivaIncluido: true, iepsIncluido: false };
const SE_SUMAN: ImpuestosTicket = { ivaIncluido: false, iepsIncluido: false };

export interface RenglonImpuesto {
  subtotal: number;
  piezas: number;
  /** Porcentaje; 0 = sin IEPS. */
  tasaIeps: number;
  /** Porcentaje: 16 o 0. */
  tasaIva: number;
}
export interface RenglonCalculado extends RenglonImpuesto {
  ieps: number;
  iva: number;
  /** Parte de los impuestos que se agrega al importe. */
  sumado: number;
  /** Costo por pieza buena con impuestos, como `CostoFinal` del backend. */
  costoPieza: number;
}
export interface Desglose {
  tasa: number;
  base: number;
  productos: number;
  monto: number;
}

export const money = (value: number): number => Math.sign(value) * Math.round(Math.abs(value) * 100) / 100 || 0;
export const money4 = (value: number): number => Math.round(value * 10000) / 10000;

/**
 * Misma regla que `CalcularImpuestosRenglon` del backend. Aparte: IEPS = importe × tasa e IVA sobre importe + IEPS;
 * el ajuste del ticket se reparte entre los renglones con IEPS (el último absorbe los centavos).
 * Incluido: se separa del importe y no cambia ni el total ni el costo.
 */
export function calcularImpuestos(
  renglones: RenglonImpuesto[],
  iepsAjustado: number | null = null,
  ticket: ImpuestosTicket = SE_SUMAN,
): RenglonCalculado[] {
  const filas = renglones.map((r) => {
    const tasa = r.tasaIeps / 100;
    const sinIva = ticket.ivaIncluido ? r.subtotal / (1 + r.tasaIva / 100) : r.subtotal;
    const ieps = money(ticket.iepsIncluido ? sinIva - sinIva / (1 + tasa) : r.subtotal * tasa);
    return { ...r, ieps, iva: 0, sumado: 0, costoPieza: 0 };
  });
  const conIeps = filas.filter((r) => r.tasaIeps > 0);
  const base = conIeps.reduce((total, r) => total + r.subtotal, 0);
  if (!ticket.iepsIncluido && iepsAjustado !== null && Number.isFinite(iepsAjustado) && iepsAjustado >= 0 && base > 0) {
    const calculado = filas.reduce((total, r) => total + r.ieps, 0);
    const diferencia = money(money(iepsAjustado) - money(calculado));
    let repartido = 0;
    conIeps.forEach((r, i) => {
      const parte = i === conIeps.length - 1 ? money(diferencia - repartido) : money((diferencia * r.subtotal) / base);
      repartido = money(repartido + parte);
      r.ieps = money(r.ieps + parte);
    });
  }
  for (const r of filas) {
    const tasa = r.tasaIva / 100;
    const iepsAparte = ticket.iepsIncluido ? 0 : r.ieps;
    r.iva = money(ticket.ivaIncluido ? r.subtotal - r.subtotal / (1 + tasa) : (r.subtotal + iepsAparte) * tasa);
    r.sumado = money(iepsAparte + (ticket.ivaIncluido ? 0 : r.iva));
    r.costoPieza = r.piezas > 0 ? money4((r.subtotal + r.sumado) / r.piezas) : 0;
  }
  return filas;
}

/** Agrupa por tasa para el resumen: «8 % sobre $588.00 · 2 productos $47.04». */
export function desglosar(filas: RenglonCalculado[], tipo: 'ieps' | 'iva', ticket: ImpuestosTicket = SE_SUMAN): Desglose[] {
  const grupos = new Map<number, Desglose>();
  for (const fila of filas) {
    const tasa = tipo === 'ieps' ? fila.tasaIeps : fila.tasaIva;
    if (tipo === 'ieps' && tasa <= 0) continue;
    const grupo = grupos.get(tasa) ?? { tasa, base: 0, productos: 0, monto: 0 };
    const conIeps = tipo === 'iva' && !ticket.ivaIncluido && !ticket.iepsIncluido;
    grupo.base = money(grupo.base + fila.subtotal + (conIeps ? fila.ieps : 0));
    grupo.productos += 1;
    grupo.monto = money(grupo.monto + (tipo === 'ieps' ? fila.ieps : fila.iva));
    grupos.set(tasa, grupo);
  }
  return [...grupos.values()].sort((a, b) => b.tasa - a.tasa);
}
