// Package bitacora define qué acciones del negocio quedan a la vista de quien lo administra.
package bitacora

import (
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

const (
	GrupoVentas     = "ventas"
	GrupoCompras    = "compras"
	GrupoCaja       = "caja"
	GrupoPrecios    = "precios"
	GrupoInventario = "inventario"
	GrupoCatalogo   = "catalogo"
	GrupoPersonal   = "personal"
)

// Acciones que se guardan en `bitacora_eventos`. Las demás se leen de la tabla de su propio módulo.
const (
	ProductoCreado       = "producto_creado"
	ProductoEditado      = "producto_editado"
	ProductoDesactivado  = "producto_desactivado"
	ProductoEnSucursal   = "producto_en_sucursal"
	ProductosImportacion = "productos_importacion"
	ImagenesAsignadas    = "imagenes_asignadas"
	ProveedorCreado      = "proveedor_creado"
	ProveedorEditado     = "proveedor_editado"
	ProveedorEliminado   = "proveedor_eliminado"
	ProveedoresImportado = "proveedores_importados"
	ReglaPreciosEditada  = "regla_precios_editada"

	EmpleadoCreado      = "empleado_creado"
	EmpleadoEditado     = "empleado_editado"
	EmpleadoReactivado  = "empleado_reactivado"
	InvitacionCancelada = "invitacion_cancelada"
	RolesAsignados      = "roles_asignados"
	RolCreado           = "rol_creado"
	RolEditado          = "rol_editado"
	RolEliminado        = "rol_eliminado"
	SucursalesEmpleado  = "sucursales_empleado"
)

// AccionesGuardadas reparte las acciones de `bitacora_eventos` por grupo.
var AccionesGuardadas = map[string][]string{
	GrupoCatalogo: {ProductoCreado, ProductoEditado, ProductoDesactivado, ProductoEnSucursal, ProductosImportacion, ImagenesAsignadas,
		ProveedorCreado, ProveedorEditado, ProveedorEliminado, ProveedoresImportado},
	GrupoPrecios: {ReglaPreciosEditada},
	GrupoPersonal: {EmpleadoCreado, EmpleadoEditado, EmpleadoReactivado, InvitacionCancelada, RolesAsignados,
		RolCreado, RolEditado, RolEliminado, SucursalesEmpleado},
}

// AccionesPorRevisar son las acciones guardadas que siempre conviene revisar.
var AccionesPorRevisar = []string{ProductoDesactivado, ProveedorEliminado, RolesAsignados, RolCreado, RolEditado, RolEliminado}

// Grupos va en el orden en que se muestran los filtros.
var Grupos = []string{GrupoVentas, GrupoCompras, GrupoCaja, GrupoPrecios, GrupoInventario, GrupoCatalogo, GrupoPersonal}

// Evento guarda una acción que ningún otro módulo registra. Nunca se modifica.
type Evento struct {
	ID          uuid.UUID  `gorm:"type:uuid;primaryKey"`
	NegocioID   uuid.UUID  `gorm:"type:uuid;not null;index:idx_bitacora_negocio_fecha,priority:1"`
	SucursalID  *uuid.UUID `gorm:"type:uuid"`
	UsuarioID   uuid.UUID  `gorm:"type:uuid;not null"`
	Accion      string     `gorm:"type:varchar(40);not null"`
	EntidadID   *uuid.UUID `gorm:"type:uuid"`
	Descripcion string     `gorm:"type:text;not null"`
	Antes       []byte     `gorm:"type:jsonb"`
	Despues     []byte     `gorm:"type:jsonb"`
	CreadoEn    time.Time  `gorm:"autoCreateTime;index:idx_bitacora_negocio_fecha,priority:2,sort:desc"`
}

func (Evento) TableName() string { return "bitacora_eventos" }

func (e *Evento) BeforeCreate(*gorm.DB) error {
	if e.ID == uuid.Nil {
		e.ID = uuid.New()
	}
	return nil
}

// Entidad es lo que se fotografía antes y después de un cambio.
type Entidad string

const (
	EntidadProducto   Entidad = "producto"
	EntidadProveedor  Entidad = "proveedor"
	EntidadEmpleado   Entidad = "empleado"
	EntidadInvitacion Entidad = "invitacion"
	EntidadRol        Entidad = "rol"
	EntidadMembresia  Entidad = "membresia"
	EntidadAsignacion Entidad = "asignacion"
	// EntidadReglaPrecios se identifica con la sucursal.
	EntidadReglaPrecios Entidad = "regla_precios"
)

// Foto son los campos legibles de una entidad. Contacto solo sirve para saber si cambió: no se guarda.
type Foto struct {
	Nombre   string
	Campos   map[string]string
	Contacto string
}
