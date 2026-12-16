// Package caja controla el dinero en efectivo de cada cajón: fondo, entradas, retiros y conteo al cerrar.
package caja

import (
	"time"

	"tienda/backend/internal/domain"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

const (
	EstadoAbierta = "ABIERTA"
	EstadoCerrada = "CERRADA"

	MovimientoEntrada = "ENTRADA"
	MovimientoRetiro  = "RETIRO"
	// MovimientoCancelacion es efectivo devuelto por una venta cobrada en una sesión que ya cerró.
	MovimientoCancelacion = "CANCELACION"
	// MovimientoCajon registra que se abrió el cajón sin vender; no mueve dinero.
	MovimientoCajon = "APERTURA_CAJON"
)

// Caja es un cajón de una sucursal. Sin personas asignadas la usan todas las de la sucursal.
type Caja struct {
	ID            uuid.UUID       `gorm:"type:uuid;primaryKey" json:"id"`
	NegocioID     uuid.UUID       `gorm:"type:uuid;not null;index" json:"-"`
	SucursalID    uuid.UUID       `gorm:"type:uuid;not null;index" json:"sucursal_id"`
	Nombre        string          `gorm:"type:varchar(60);not null" json:"nombre"`
	FondoSugerido domain.Centavos `gorm:"column:fondo_sugerido_centavos;type:bigint;not null;default:0" json:"fondo_sugerido"`
	Activa        bool            `gorm:"not null;default:true" json:"activa"`
	CreadoEn      time.Time       `gorm:"autoCreateTime" json:"creado_en"`
	ActualizadoEn time.Time       `gorm:"autoUpdateTime" json:"actualizado_en"`

	Usuarios []uuid.UUID `gorm:"-" json:"usuarios"`
	Abierta  bool        `gorm:"-" json:"abierta"`
}

type CajaUsuario struct {
	CajaID    uuid.UUID `gorm:"type:uuid;primaryKey"`
	UsuarioID uuid.UUID `gorm:"type:uuid;primaryKey"`
}

// Sesion va de dejar el fondo a contar el dinero. Esperado, contado y diferencia se guardan al cerrar y ya no cambian.
type Sesion struct {
	ID                  uuid.UUID        `gorm:"type:uuid;primaryKey" json:"id"`
	NegocioID           uuid.UUID        `gorm:"type:uuid;not null;index" json:"-"`
	CajaID              uuid.UUID        `gorm:"type:uuid;not null;index" json:"caja_id"`
	SucursalID          uuid.UUID        `gorm:"type:uuid;not null;index" json:"sucursal_id"`
	Estado              string           `gorm:"type:varchar(20);not null" json:"estado"`
	Fondo               domain.Centavos  `gorm:"column:fondo_centavos;type:bigint;not null" json:"fondo"`
	VentasEfectivo      domain.Centavos  `gorm:"column:ventas_efectivo_centavos;type:bigint;not null;default:0" json:"ventas_efectivo"`
	Entradas            domain.Centavos  `gorm:"column:entradas_centavos;type:bigint;not null;default:0" json:"entradas"`
	Salidas             domain.Centavos  `gorm:"column:salidas_centavos;type:bigint;not null;default:0" json:"salidas"`
	Esperado            domain.Centavos  `gorm:"column:esperado_centavos;type:bigint;not null;default:0" json:"esperado"`
	Contado             *domain.Centavos `gorm:"column:contado_centavos;type:bigint" json:"contado,omitempty"`
	Diferencia          *domain.Centavos `gorm:"column:diferencia_centavos;type:bigint" json:"diferencia,omitempty"`
	Nota                *string          `gorm:"type:varchar(300)" json:"nota,omitempty"`
	AbiertaPorUsuarioID uuid.UUID        `gorm:"type:uuid;not null" json:"-"`
	CerradaPorUsuarioID *uuid.UUID       `gorm:"type:uuid" json:"-"`
	AbiertaEn           time.Time        `gorm:"not null;index" json:"abierta_en"`
	CerradaEn           *time.Time       `gorm:"index" json:"cerrada_en,omitempty"`

	Caja        string       `gorm:"-" json:"caja"`
	AbiertaPor  string       `gorm:"-" json:"abierta_por"`
	CerradaPor  string       `gorm:"-" json:"cerrada_por,omitempty"`
	Movimientos []Movimiento `gorm:"-" json:"movimientos,omitempty"`
}

// Movimiento guarda el importe siempre positivo; el tipo dice si entra o sale.
type Movimiento struct {
	ID        uuid.UUID       `gorm:"type:uuid;primaryKey" json:"id"`
	SesionID  uuid.UUID       `gorm:"type:uuid;not null;index" json:"-"`
	Tipo      string          `gorm:"type:varchar(20);not null" json:"tipo"`
	Importe   domain.Centavos `gorm:"column:importe_centavos;type:bigint;not null" json:"importe"`
	Motivo    string          `gorm:"type:varchar(200);not null" json:"motivo"`
	VentaID   *uuid.UUID      `gorm:"type:uuid" json:"venta_id,omitempty"`
	UsuarioID uuid.UUID       `gorm:"type:uuid;not null" json:"-"`
	CreadoEn  time.Time       `gorm:"autoCreateTime" json:"creado_en"`
	Usuario   string          `gorm:"-" json:"usuario"`
}

func (Caja) TableName() string        { return "cajas" }
func (CajaUsuario) TableName() string { return "caja_usuarios" }
func (Sesion) TableName() string      { return "caja_sesiones" }
func (Movimiento) TableName() string  { return "caja_movimientos" }

func (c *Caja) BeforeCreate(*gorm.DB) error       { setID(&c.ID); return nil }
func (s *Sesion) BeforeCreate(*gorm.DB) error     { setID(&s.ID); return nil }
func (m *Movimiento) BeforeCreate(*gorm.DB) error { setID(&m.ID); return nil }

func setID(id *uuid.UUID) {
	if *id == uuid.Nil {
		*id = uuid.New()
	}
}

// CalcularEsperado deja en la sesión cuánto debería haber: fondo + ventas en efectivo + entradas − salidas.
func (s *Sesion) CalcularEsperado() {
	s.Esperado = s.Fondo + s.VentasEfectivo + s.Entradas - s.Salidas
}

// Contar guarda el conteo; la diferencia es negativa cuando falta dinero.
func (s *Sesion) Contar(contado domain.Centavos) {
	s.CalcularEsperado()
	diferencia := contado - s.Esperado
	s.Contado, s.Diferencia = &contado, &diferencia
}
