// Package archivo define los archivos que suben los usuarios y las reglas para aceptarlos.
package archivo

import (
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// Clase indica para qué se subió el archivo; de ella dependen el bucket y los límites.
type Clase string

const (
	ClaseTicket   Clase = "TICKET"
	ClaseProducto Clase = "PRODUCTO"
	ClaseCatalogo Clase = "CATALOGO"
)

// Publica indica si la versión definitiva va al bucket con dirección fija.
func (c Clase) Publica() bool { return c == ClaseProducto || c == ClaseCatalogo }

const (
	// EstadoPendiente: se entregó la firma y todavía no se comprueba el contenido.
	EstadoPendiente = "PENDIENTE"
	// EstadoListo: el contenido se comprobó y ya existe la versión definitiva.
	EstadoListo = "LISTO"
	// EstadoRetirado: ya no se muestra; se borra al cumplir la espera.
	EstadoRetirado = "RETIRADO"
	EstadoBorrado  = "BORRADO"
)

// Archivo es un objeto del almacén. Los tres tamaños de una imagen son tres archivos con el mismo grupo.
type Archivo struct {
	ID            uuid.UUID  `gorm:"type:uuid;primaryKey"`
	GrupoID       uuid.UUID  `gorm:"type:uuid;not null;index"`
	NegocioID     *uuid.UUID `gorm:"type:uuid;index"`
	SubidoPor     uuid.UUID  `gorm:"type:uuid;not null;index"`
	Clase         Clase      `gorm:"type:varchar(20);not null"`
	Estado        string     `gorm:"type:varchar(20);not null;index"`
	Medida        int        `gorm:"not null;default:0"`
	Clave         string     `gorm:"type:varchar(255);not null;default:''"`
	ClaveTemporal string     `gorm:"type:varchar(255);not null;default:''"`
	Tipo          string     `gorm:"type:varchar(80);not null"`
	Tamano        int64      `gorm:"not null"`
	Huella        string     `gorm:"type:varchar(64);not null;default:'';index"`
	// VinculadoEn se llena cuando una compra, un producto o el catálogo empieza a usarlo.
	VinculadoEn   *time.Time
	RetiradoEn    *time.Time `gorm:"index"`
	CreadoEn      time.Time  `gorm:"autoCreateTime;index"`
	ActualizadoEn time.Time  `gorm:"autoUpdateTime"`
}

func (Archivo) TableName() string { return "archivos" }

func (a *Archivo) BeforeCreate(*gorm.DB) error {
	if a.ID == uuid.Nil {
		a.ID = uuid.New()
	}
	if a.GrupoID == uuid.Nil {
		a.GrupoID = a.ID
	}
	return nil
}
