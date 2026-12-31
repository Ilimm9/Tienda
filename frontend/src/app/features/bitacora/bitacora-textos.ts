import { textoCantidad } from '../../shared/medida';
import { AccionBitacora } from './bitacora.service';

const formatoDinero = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

export const dinero = (pesos: number): string => formatoDinero.format(pesos);

export const GRUPOS_BITACORA: readonly { valor: string; texto: string }[] = [
  { valor: 'ventas', texto: 'Ventas' },
  { valor: 'compras', texto: 'Compras' },
  { valor: 'caja', texto: 'Caja' },
  { valor: 'precios', texto: 'Precios' },
  { valor: 'inventario', texto: 'Inventario' },
  { valor: 'catalogo', texto: 'Productos y proveedores' },
  { valor: 'personal', texto: 'Personal y permisos' },
];

/** Lo que hizo la persona; después va la referencia (folio, producto, caja o nombre). */
const FRASES: Record<string, string> = {
  venta_cobrada: 'Cobró la venta',
  venta_cancelada: 'Canceló la venta',
  compra_registrada: 'Registró la compra',
  compra_editada: 'Editó la compra',
  compra_suspendida: 'Suspendió la compra',
  compra_reactivada: 'Reactivó la compra',
  compra_comprobante_agregado: 'Agregó un comprobante a la compra',
  compra_comprobante_quitado: 'Quitó un comprobante de la compra',
  caja_abierta: 'Abrió la caja',
  caja_cerrada: 'Cerró la caja',
  caja_entrada: 'Metió dinero a la caja',
  caja_retiro: 'Retiró dinero de la caja',
  cajon_abierto: 'Abrió el cajón sin vender en',
  precio_cambiado: 'Cambió el precio o costo de',
  regla_precios_editada: 'Cambió cómo se sugieren los precios en',
  existencia_ajustada: 'Ajustó la existencia de',
  merma: 'Registró merma de',
  producto_creado: 'Creó el producto',
  producto_editado: 'Editó el producto',
  producto_desactivado: 'Desactivó el producto',
  producto_en_sucursal: 'Agregó a la sucursal',
  imagenes_asignadas: 'Asignó imágenes del catálogo a',
  productos_importacion: 'Inició la importación de productos',
  proveedor_creado: 'Creó el proveedor',
  proveedor_editado: 'Editó el proveedor',
  proveedor_eliminado: 'Eliminó el proveedor',
  proveedores_importados: 'Importó proveedores:',
  empleado_creado: 'Dio de alta a',
  empleado_editado: 'Editó los datos de',
  empleado_reactivado: 'Reactivó a',
  invitacion_enviada: 'Envió una invitación a',
  invitacion_aceptada: 'Aceptó la invitación de',
  invitacion_cancelada: 'Canceló la invitación de',
  roles_asignados: 'Cambió los roles de',
  rol_creado: 'Creó el rol',
  rol_editado: 'Editó el rol',
  rol_eliminado: 'Eliminó el rol',
  sucursales_empleado: 'Cambió las sucursales de',
};

const PAGOS: Record<string, string> = { EFECTIVO: 'Efectivo', TARJETA: 'Tarjeta', TRANSFERENCIA: 'Transferencia' };

export const fraseDe = (item: AccionBitacora): string => FRASES[item.accion] ?? 'Hizo un cambio en';

/** Segunda línea: motivo, forma de pago, cantidad y cómo cuadró la caja. */
export function detalleDe(item: AccionBitacora): string {
  const partes: string[] = [];
  if (item.accion === 'merma' && item.cantidad !== undefined) partes.push(textoCantidad(-item.cantidad, item.venta_por));
  if (item.accion === 'caja_cerrada' && item.diferencia !== undefined) {
    if (item.diferencia < 0) partes.push(`Faltaron ${dinero(-item.diferencia)}`);
    else partes.push(item.diferencia > 0 ? `Sobraron ${dinero(item.diferencia)}` : 'Sin diferencia');
  }
  if (item.accion.startsWith('invitacion_') && item.detalle) partes.push(`Rol ${item.detalle}`);
  else if (item.detalle) partes.push(PAGOS[item.detalle] ?? item.detalle);
  return partes.join(' · ');
}

/** Un solo cambio corto se lee en la lista; los demás se despliegan. */
export const cambiosALaVista = (item: AccionBitacora): boolean => ['precios', 'inventario'].includes(item.grupo);

export function valorDe(campo: string, valor: string): string {
  if (!valor) return 'vacío';
  const esDinero = ['Precio', 'Costo', 'Total'].includes(campo) && Number.isFinite(Number(valor));
  return esDinero ? dinero(Number(valor)) : valor;
}
