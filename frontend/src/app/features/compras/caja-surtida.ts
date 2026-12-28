import { AtributoCompra, FamiliaCompra, ParteCompra } from './compras.models';
import { CambioCosto, compararCosto } from '../precios/precio-sugerido';
import { money, money4 } from './impuestos';

export interface SaborCompra extends ParteCompra {
  atributos: AtributoCompra[];
  anterior: number | null;
  /** Precio de venta vigente. */
  precio?: number | null;
  codigoEstado?: 'consultando' | 'ocupado' | 'libre' | 'error';
}

export function saboresFamilia(datos: FamiliaCompra): SaborCompra[] {
  return datos.variantes.map((v) => ({
    producto_negocio_id: v.producto_negocio_id,
    piezas: 0,
    atributos: v.atributos,
    anterior: v.costo_vigente,
    precio: v.precio_venta,
  }));
}

function normalizar(texto: string) {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/g, ' ');
}
export function claveSabor(atributos: AtributoCompra[]) {
  return JSON.stringify(atributos.map((a) => [normalizar(a.nombre), normalizar(a.valor)]).sort());
}

/** «Subió $0.86 (5.9 %)», «Bajó…», «Se mantuvo» o «Primer costo». */
export function textoCambio({ tipo, diferencia, porcentaje }: CambioCosto): string {
  if (tipo === 'nuevo') return 'Primer costo';
  if (tipo === 'igual') return 'Se mantuvo';
  return `${tipo === 'sube' ? 'Subió' : 'Bajó'} $${Math.abs(diferencia).toFixed(2)} (${porcentaje.toFixed(1)} %)`;
}

export function calcularReparto(sabores: SaborCompra[], esperadas: number, subtotal: number, costo: number) {
  const repartidas = sabores.reduce((s, v) => s + Number(v.piezas), 0);
  const pendientes = esperadas - repartidas;
  let resto = subtotal;
  const ultima = [...sabores].reverse().find((v) => v.piezas > 0);
  const filas = sabores.map((sabor) => {
    const { piezas, anterior, variante_nueva } = sabor;
    const importe =
      !piezas || !esperadas ? 0 : sabor === ultima && !pendientes ? resto : money((subtotal * piezas) / esperadas);
    resto = money(resto - importe);
    const cambio = compararCosto(costo, anterior);
    const estado = variante_nueva ? 'Nuevo' : piezas ? textoCambio(cambio) : '';
    const nombre = (variante_nueva?.atributos ?? sabor.atributos).map((a) => a.nombre + ': ' + a.valor).join(' · ');
    return { sabor, nombre, importe, estado, cambio, costo: piezas ? money4(importe / piezas) : 0 };
  });
  return { filas, repartidas, pendientes, esperadas };
}
