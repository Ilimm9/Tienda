package negocio

import (
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// Permiso sigue la tabla `permisos` de base.MD: catálogo global, no pertenece a ningún negocio.
type Permiso struct {
	ID           uuid.UUID `gorm:"type:uuid;primaryKey" json:"id"`
	Codigo       string    `gorm:"type:varchar(120);not null;uniqueIndex" json:"codigo"`
	CodigoModulo string    `gorm:"type:varchar(30);not null;index" json:"codigo_modulo"`
	Nombre       string    `gorm:"type:varchar(160);not null" json:"nombre"`
	Descripcion  *string   `gorm:"type:text" json:"descripcion,omitempty"`
	CreadoEn     time.Time `gorm:"autoCreateTime" json:"creado_en"`
	Requiere     []string  `gorm:"-" json:"requiere"`
}

// DependenciasPermiso describe las lecturas que usan las rutas y formularios de cada acción.
func DependenciasPermiso(codigo string) []string {
	switch codigo {
	case PermisoNegocioEditar, PermisoNegocioArchivar:
		return []string{PermisoNegocioVer}
	case PermisoRolGestionar, PermisoRolAsignar:
		return []string{PermisoRolVer}
	case PermisoEmpleadoGestionar:
		return []string{PermisoEmpleadoVer}
	case PermisoInvitacionEnviar:
		return []string{PermisoInvitacionVer, PermisoEmpleadoVer, PermisoRolVer}
	case PermisoAsignacionVer:
		return []string{PermisoEmpleadoVer}
	case PermisoAsignacionEditar:
		return []string{PermisoAsignacionVer, PermisoEmpleadoVer}
	case PermisoCatalogoGestionar, PermisoInventarioAjustar:
		return []string{PermisoCatalogoVer}
	case PermisoCompraRegistrar, PermisoCompraEditar:
		return []string{PermisoCompraVer, PermisoCatalogoVer}
	case PermisoCompraSuspender:
		return []string{PermisoCompraVer}
	case PermisoPrecioAutorizar, PermisoPrecioDeshacer, PermisoPrecioConfigurar:
		return []string{PermisoPrecioVer}
	case PermisoVentaCancelar:
		return []string{PermisoVentaVer}
	case PermisoCajaAdministrar:
		return []string{PermisoCajaContar}
	case PermisoVentaVerCostos:
		return []string{PermisoVentaRegistrar}
	default:
		return []string{}
	}
}

func (Permiso) TableName() string { return "permisos" }

func (p *Permiso) BeforeCreate(*gorm.DB) error {
	setID(&p.ID)
	return nil
}

// Códigos de permiso del alcance de esta capability.
const (
	PermisoNegocioVer        = "negocios.ver"
	PermisoNegocioEditar     = "negocios.editar"
	PermisoNegocioArchivar   = "negocios.archivar"
	PermisoSucursalVer       = "sucursales.ver"
	PermisoSucursalCrear     = "sucursales.crear"
	PermisoSucursalEditar    = "sucursales.editar"
	PermisoSucursalArchivar  = "sucursales.archivar"
	PermisoRolVer            = "roles.ver"
	PermisoRolGestionar      = "roles.gestionar"
	PermisoRolAsignar        = "roles.asignar"
	PermisoEmpleadoVer       = "equipo.empleados.ver"
	PermisoEmpleadoGestionar = "equipo.empleados.gestionar"
	PermisoInvitacionVer     = "equipo.invitaciones.ver"
	PermisoInvitacionEnviar  = "equipo.invitaciones.enviar"
	PermisoAsignacionVer     = "equipo.asignaciones.ver"
	PermisoAsignacionEditar  = "equipo.asignaciones.editar"
	PermisoCatalogoVer       = "catalogo.ver"
	PermisoCatalogoGestionar = "catalogo.gestionar"
	PermisoCompraVer         = "compras.ver"
	PermisoCompraRegistrar   = "compras.registrar"
	PermisoCompraEditar      = "compras.editar"
	PermisoCompraSuspender   = "compras.suspender"
	PermisoPrecioVer         = "precios.ver"
	PermisoPrecioAutorizar   = "precios.autorizar"
	PermisoPrecioDeshacer    = "precios.deshacer"
	PermisoPrecioConfigurar  = "precios.configurar"
	PermisoInventarioAjustar = "inventario.ajustar"
	PermisoVentaRegistrar    = "ventas.registrar"
	PermisoVentaVer          = "ventas.ver"
	PermisoVentaCancelar     = "ventas.cancelar"
	PermisoVentaVerCostos    = "ventas.ver_costos"
	PermisoCajaContar        = "caja.contar"
	PermisoCajaAdministrar   = "caja.administrar"
	PermisoBitacoraVer       = "bitacora.ver"
)

// CatalogoPermisos es la fuente del sembrado idempotente del catálogo global.
var CatalogoPermisos = []Permiso{
	{Codigo: PermisoNegocioVer, CodigoModulo: "negocios", Nombre: "Ver negocios"},
	{Codigo: PermisoNegocioEditar, CodigoModulo: "negocios", Nombre: "Editar negocio"},
	{Codigo: PermisoNegocioArchivar, CodigoModulo: "negocios", Nombre: "Archivar o restaurar negocio"},
	{Codigo: PermisoSucursalVer, CodigoModulo: "sucursales", Nombre: "Ver sucursales"},
	{Codigo: PermisoSucursalCrear, CodigoModulo: "sucursales", Nombre: "Registrar sucursales"},
	{Codigo: PermisoSucursalEditar, CodigoModulo: "sucursales", Nombre: "Editar sucursales"},
	{Codigo: PermisoSucursalArchivar, CodigoModulo: "sucursales", Nombre: "Archivar o restaurar sucursales"},
	{Codigo: PermisoRolVer, CodigoModulo: "roles", Nombre: "Ver roles y permisos"},
	{Codigo: PermisoRolGestionar, CodigoModulo: "roles", Nombre: "Crear y editar roles"},
	{Codigo: PermisoRolAsignar, CodigoModulo: "roles", Nombre: "Asignar roles a miembros"},
	{Codigo: PermisoEmpleadoVer, CodigoModulo: "equipo", Nombre: "Ver empleados"},
	{Codigo: PermisoEmpleadoGestionar, CodigoModulo: "equipo", Nombre: "Registrar y editar empleados"},
	{Codigo: PermisoInvitacionVer, CodigoModulo: "equipo", Nombre: "Ver invitaciones"},
	{Codigo: PermisoInvitacionEnviar, CodigoModulo: "equipo", Nombre: "Invitar y cancelar invitaciones"},
	{Codigo: PermisoAsignacionVer, CodigoModulo: "equipo", Nombre: "Ver asignaciones de sucursal"},
	{Codigo: PermisoAsignacionEditar, CodigoModulo: "equipo", Nombre: "Asignar empleados a sucursales"},
	{Codigo: PermisoCatalogoVer, CodigoModulo: "catalogo", Nombre: "Ver catálogo"},
	{Codigo: PermisoCatalogoGestionar, CodigoModulo: "catalogo", Nombre: "Gestionar catálogo"},
	{Codigo: PermisoCompraVer, CodigoModulo: "compras", Nombre: "Ver compras"},
	{Codigo: PermisoCompraRegistrar, CodigoModulo: "compras", Nombre: "Registrar compras"},
	{Codigo: PermisoCompraEditar, CodigoModulo: "compras", Nombre: "Editar compras"},
	{Codigo: PermisoCompraSuspender, CodigoModulo: "compras", Nombre: "Suspender y reactivar compras"},
	{Codigo: PermisoPrecioVer, CodigoModulo: "precios", Nombre: "Ver propuestas de costos y precios"},
	{Codigo: PermisoPrecioAutorizar, CodigoModulo: "precios", Nombre: "Autorizar costos y precios"},
	{Codigo: PermisoPrecioDeshacer, CodigoModulo: "precios", Nombre: "Deshacer validaciones de costos y precios"},
	{Codigo: PermisoPrecioConfigurar, CodigoModulo: "precios", Nombre: "Configurar cómo se sugieren los precios"},
	{Codigo: PermisoInventarioAjustar, CodigoModulo: "inventario", Nombre: "Ajustar existencias"},
	{Codigo: PermisoVentaRegistrar, CodigoModulo: "ventas", Nombre: "Cobrar ventas y ver las propias"},
	{Codigo: PermisoVentaVer, CodigoModulo: "ventas", Nombre: "Ver todas las ventas"},
	{Codigo: PermisoVentaCancelar, CodigoModulo: "ventas", Nombre: "Cancelar ventas"},
	{Codigo: PermisoVentaVerCostos, CodigoModulo: "ventas", Nombre: "Ver costos y margen al vender"},
	{Codigo: PermisoCajaContar, CodigoModulo: "caja", Nombre: "Contar el dinero y cerrar la caja"},
	{Codigo: PermisoCajaAdministrar, CodigoModulo: "caja", Nombre: "Dejar fondo, mover dinero y ver diferencias de caja"},
	{Codigo: PermisoBitacoraVer, CodigoModulo: "bitacora", Nombre: "Ver la bitácora: todo lo que hizo cada persona"},
}
