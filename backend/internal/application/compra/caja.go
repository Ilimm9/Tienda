package compra

import (
	"tienda/backend/internal/domain/compra"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type RepartoInput = compra.Reparto
type VarianteNuevaInput = compra.VarianteNueva
type AtributoInput = compra.Atributo

type AltaVariante interface {
	CrearVarianteEnFamilia(tx *gorm.DB, in AltaVarianteInput) (uuid.UUID, error)
}
type AltaVarianteInput struct {
	NegocioID, SucursalID, FamiliaID, ProveedorID, UsuarioID uuid.UUID
	VarianteNuevaInput
}

type Familia struct {
	ID     uuid.UUID `json:"id"`
	Nombre string    `json:"nombre"`
}
type Variante struct {
	ProductoNegocioID uuid.UUID       `json:"producto_negocio_id"`
	Nombre            string          `json:"nombre"`
	Atributos         []AtributoInput `json:"atributos" gorm:"-"`
	CodigoBarras      *string         `json:"codigo_barras"`
	CostoVigente      *float64        `json:"costo_vigente"`
	PrecioVenta       *float64        `json:"precio_venta"`
}
type FamiliaVariantes struct {
	Familia          Familia    `json:"familia"`
	Atributos        []string   `json:"atributos"`
	PrecioReferencia float64    `json:"precio_referencia"`
	Variantes        []Variante `json:"variantes"`
}

func (s *Service) Variantes(negocio, sucursal, familia uuid.UUID) (FamiliaVariantes, error) {
	return s.repo.Variantes(negocio, sucursal, familia)
}
func (s *Service) CodigoOcupado(negocio uuid.UUID, codigo string) (bool, error) {
	return s.repo.CodigoOcupado(negocio, codigo)
}
