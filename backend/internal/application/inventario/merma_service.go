package inventario

import (
	"fmt"
	"time"

	"tienda/backend/internal/domain"
	"tienda/backend/internal/domain/inventario"

	"github.com/google/uuid"
)

type MermaInput struct {
	SucursalID uuid.UUID       `json:"sucursal_id"`
	VarianteID *uuid.UUID      `json:"variante_id"`
	Cantidad   domain.Cantidad `json:"cantidad"`
	Motivo     string          `json:"motivo"`
	Detalle    string          `json:"detalle"`
}

type MermaComando struct {
	NegocioID  uuid.UUID
	ProductoID uuid.UUID
	UsuarioID  uuid.UUID
	SucursalID uuid.UUID
	VarianteID *uuid.UUID
	Cantidad   domain.Cantidad
	Motivo     string
}

// ExistenciaInsuficienteError dice cuánto queda en el sistema.
type ExistenciaInsuficienteError struct {
	VentaPor   string
	Disponible domain.Cantidad
}

func (e *ExistenciaInsuficienteError) Error() string {
	return fmt.Sprintf("Solo hay %s en el inventario", e.Disponible.Texto(e.VentaPor))
}

type Merma struct {
	ID       uuid.UUID       `json:"id"`
	Producto string          `json:"producto"`
	VentaPor string          `json:"venta_por"`
	Cantidad domain.Cantidad `json:"cantidad"`
	Motivo   string          `json:"motivo"`
	Usuario  string          `json:"usuario"`
	CreadoEn time.Time       `json:"creado_en"`
	// Perdido es la cantidad a costo; nulo si el producto no tenía costo o quien consulta no puede verlo.
	Perdido *domain.Centavos `json:"perdido,omitempty"`
}

type ListadoMermas struct {
	Items []Merma `json:"items"`
	// Perdido suma las mermas con costo conocido; SinCosto cuenta las demás.
	Perdido  *domain.Centavos `json:"perdido,omitempty"`
	SinCosto int              `json:"sin_costo"`
}

type MermaRepository interface {
	RegistrarMerma(MermaComando) error
	ListarMermas(negocioID, sucursalID uuid.UUID, periodo domain.Periodo) ([]Merma, error)
}

type MermaService struct{ repo MermaRepository }

func NewMermaService(repo MermaRepository) *MermaService { return &MermaService{repo: repo} }

func (s *MermaService) Registrar(negocioID, productoID, usuarioID uuid.UUID, input MermaInput) error {
	motivo, err := inventario.Motivo(input.Motivo, input.Detalle)
	if err != nil {
		return err
	}
	if input.Cantidad <= 0 {
		return inventario.ErrCantidadInvalida
	}
	return s.repo.RegistrarMerma(MermaComando{NegocioID: negocioID, ProductoID: productoID, UsuarioID: usuarioID, SucursalID: input.SucursalID,
		VarianteID: input.VarianteID, Cantidad: input.Cantidad, Motivo: motivo})
}

func (s *MermaService) Listar(negocioID, sucursalID uuid.UUID, periodo domain.Periodo, verCostos bool) (ListadoMermas, error) {
	if err := periodo.Validar(); err != nil {
		return ListadoMermas{}, err
	}
	items, err := s.repo.ListarMermas(negocioID, sucursalID, periodo)
	if err != nil {
		return ListadoMermas{}, err
	}
	listado := ListadoMermas{Items: items}
	var perdido domain.Centavos
	for i := range items {
		switch {
		case !verCostos:
			items[i].Perdido = nil
		case items[i].Perdido == nil:
			listado.SinCosto++
		default:
			perdido += *items[i].Perdido
		}
	}
	if verCostos {
		listado.Perdido = &perdido
	}
	return listado, nil
}
