import { CodigoPermiso, PermisoRequerido, PERMISOS } from '../contexto/permisos';
import { SeccionOcultable } from '../contexto/vistas.service';

export interface NavigationItem {
  readonly label: string;
  readonly icon: string;
  readonly route?: string;
  /** Permiso de lectura de la sección; sin él, el elemento no aparece en el menú. */
  readonly algunPermiso?: readonly CodigoPermiso[];
  readonly permiso?: PermisoRequerido;
  /** Regla de cuenta, no de un negocio: la sección Negocios depende de ser propietario o tener `negocios.ver`. */
  readonly acceso?: 'ver-negocios';
  /** Sección que el negocio puede ocultar en Configuración > Vistas. */
  readonly vista?: SeccionOcultable;
  /** Solo la ve el propietario del negocio activo. */
  readonly soloPropietario?: boolean;
  /** Permiso que también la muestra a quien no es propietario. */
  readonly oPermiso?: CodigoPermiso;
  readonly children?: readonly NavigationItem[];
  /** Título del bloque del menú que abre este elemento (General, Operación…). */
  readonly grupo?: string;
}

export const NAVIGATION_ITEMS: readonly NavigationItem[] = [
  { label: 'Inicio', icon: 'pi pi-home', route: '/inicio', grupo: 'General' },
  { label: 'Negocios', icon: 'pi pi-briefcase', route: '/negocios', acceso: 'ver-negocios' },
  { label: 'Ventas', icon: 'pi pi-shopping-cart', route: '/ventas', grupo: 'Operación' },
  {
    label: 'Caja',
    icon: 'pi pi-wallet',
    route: '/ventas/caja',
    algunPermiso: [PERMISOS.cajaContar, PERMISOS.cajaAdministrar],
  },
  {
    label: 'Catálogo',
    icon: 'pi pi-tags',
    children: [
      { label: 'Productos', icon: 'pi pi-tags', route: '/catalogo/productos', permiso: PERMISOS.catalogoVer },
      { label: 'Mermas', icon: 'pi pi-minus-circle', route: '/inventario/mermas', permiso: PERMISOS.inventarioAjustar },
      { label: 'Marcas', icon: 'pi pi-bookmark', route: '/catalogo/marcas', permiso: PERMISOS.catalogoVer, vista: 'marcas' },
      { label: 'Categorías', icon: 'pi pi-list', route: '/catalogo/categorias', permiso: PERMISOS.catalogoVer, vista: 'categorias' },
      { label: 'Unidades de medida', icon: 'pi pi-sliders-h', route: '/catalogo/unidades-medida', permiso: PERMISOS.catalogoVer },
    ],
  },
  { label: 'Proveedores', icon: 'pi pi-truck', route: '/proveedores', permiso: PERMISOS.catalogoVer },
  { label: 'Compras', icon: 'pi pi-shopping-bag', route: '/compras', permiso: PERMISOS.compraVer },
  { label: 'Validar costos y precios', icon: 'pi pi-verified', route: '/precios/validaciones', permiso: PERMISOS.precioVer },
  { label: 'Bitácora', icon: 'pi pi-history', route: '/bitacora', permiso: PERMISOS.bitacoraVer },
  {
    label: 'Equipo',
    icon: 'pi pi-users',
    grupo: 'Personas',
    route: '/equipo',
    algunPermiso: [PERMISOS.empleadoVer, PERMISOS.invitacionVer],
  },
  {
    label: 'Permisos',
    icon: 'pi pi-lock',
    children: [
      { label: 'Roles', icon: 'pi pi-lock', route: '/permisos/roles', permiso: PERMISOS.rolVer },
      { label: 'Puestos', icon: 'pi pi-briefcase', route: '/permisos/puestos', permiso: PERMISOS.empleadoVer },
    ],
  },
  {
    label: 'Configuración',
    icon: 'pi pi-cog',
    grupo: 'Ajustes',
    soloPropietario: true,
    oPermiso: PERMISOS.precioConfigurar,
    route: '/configuracion',
  },
];

/** Deja solo lo que `visible` permite; un grupo sin hijos visibles desaparece. */
export function filtrarNavegacion(
  items: readonly NavigationItem[],
  visible: (item: NavigationItem) => boolean,
): NavigationItem[] {
  return items.flatMap((item) => {
    if (!visible(item)) return [];
    if (!item.children) return [item];
    const children = item.children.filter(visible);
    return children.length ? [{ ...item, children }] : [];
  });
}
