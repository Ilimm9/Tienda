package compra

import (
	"errors"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// MaximoComprobantes alcanza para un ticket largo o una factura de varias hojas.
const MaximoComprobantes = 5

// Los tipos caben en los 20 caracteres de `compras_proveedor_eventos.tipo`.
const (
	EventoComprobanteAgregado = "COMPROBANTE_AGREGADO"
	EventoComprobanteQuitado  = "COMPROBANTE_QUITADO"
)

var (
	ErrDemasiadosComprobantes  = errors.New("una compra admite hasta 5 comprobantes")
	ErrComprobanteNoEncontrado = errors.New("no encontramos el comprobante")
	ErrCompraNoActiva          = errors.New("solo se pueden cambiar los comprobantes de una compra activa")
)

// Comprobante liga una compra con un archivo. Al quitarlo la fila se conserva para el historial.
type Comprobante struct {
	ID          uuid.UUID  `gorm:"type:uuid;primaryKey" json:"-"`
	CompraID    uuid.UUID  `gorm:"type:uuid;not null;index" json:"-"`
	ArchivoID   uuid.UUID  `gorm:"type:uuid;not null;uniqueIndex" json:"id"`
	Orden       int        `gorm:"not null;default:0" json:"orden"`
	Tipo        string     `gorm:"type:varchar(80);not null" json:"tipo"`
	Tamano      int64      `gorm:"not null" json:"tamano"`
	AgregadoPor uuid.UUID  `gorm:"type:uuid;not null" json:"-"`
	CreadoEn    time.Time  `gorm:"autoCreateTime" json:"creado_en"`
	QuitadoPor  *uuid.UUID `gorm:"type:uuid" json:"-"`
	QuitadoEn   *time.Time `json:"-"`
}

func (Comprobante) TableName() string { return "compra_archivos" }
func (c *Comprobante) BeforeCreate(*gorm.DB) error {
	if c.ID == uuid.Nil {
		c.ID = uuid.New()
	}
	return nil
}
