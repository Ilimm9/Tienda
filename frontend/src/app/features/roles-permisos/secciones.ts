import { Permiso } from './rol.models';

const secciones: Record<string, string> = {
  negocios: 'Negocio',
  catalogo: 'Catálogo',
  compras: 'Compras',
  precios: 'Costos y precios',
  inventario: 'Inventario',
  ventas: 'Ventas',
  caja: 'Caja',
  bitacora: 'Bitácora',
  'equipo.empleados': 'Empleados',
  'equipo.invitaciones': 'Invitaciones',
  'equipo.asignaciones': 'Asignaciones',
  roles: 'Permisos',
};
const acciones: Record<string, string> = {
  'catalogo.gestionar': 'Crear y editar',
  'equipo.empleados.gestionar': 'Dar de alta y editar',
  'equipo.asignaciones.editar': 'Cambiar',
  'roles.gestionar': 'Crear y editar roles',
  'roles.asignar': 'Asignar a personas',
  'caja.contar': 'Contar y cerrar',
  'caja.administrar': 'Dejar fondo, mover dinero y ver diferencias',
  ver: 'Ver',
  editar: 'Editar',
  archivar: 'Archivar',
  registrar: 'Registrar',
  suspender: 'Suspender',
  autorizar: 'Autorizar',
  ajustar: 'Ajustar existencias',
  enviar: 'Enviar',
  cancelar: 'Cancelar',
};
// Orden de las acciones como en el diseño; las que no estén aquí van al final.
const orden = [
  'negocios.editar',
  'negocios.archivar',
  'compras.registrar',
  'compras.editar',
  'compras.suspender',
  'roles.gestionar',
  'roles.asignar',
];
const posicion = (codigo: string) => (orden.indexOf(codigo) + 1 || orden.length + 1);

export function seccionesPermisos(catalogo: Permiso[]) {
  return Object.entries(secciones)
    .map(([clave, nombre]) => {
      const permisos = catalogo
        .filter((p) => p.codigo.startsWith(clave + '.'))
        .map((p) => {
          const accion = p.codigo.split('.').at(-1)!;
          return {
            ...p,
            texto: acciones[p.codigo] ?? acciones[accion] ?? p.nombre,
            lectura: accion === 'ver',
          };
        });
      return {
        nombre,
        ver: permisos.find((p) => p.lectura),
        acciones: permisos
          .filter((p) => !p.lectura)
          .sort((a, b) => posicion(a.codigo) - posicion(b.codigo)),
      };
    })
    .filter((s) => s.ver || s.acciones.length);
}
