package precio

import (
	"errors"
	"math"
	"strings"
	"time"

	"github.com/google/uuid"
	"tienda/backend/internal/domain"
	"tienda/backend/internal/domain/precio"
)

// Otro costo del mismo producto que le gana a la propuesta: gana la recepción más reciente y,
// si un ticket trae el producto dos veces, el costo más alto.
const (
	// PosteriorValidada: ya se validó; la propuesta se puede validar pero lo vigente no cambia.
	PosteriorValidada    = "VALIDADA"
	PosteriorPendiente   = "PENDIENTE"
	PosteriorMismoTicket = "MISMO_TICKET"
)

// ErrCostoCambiado: la compra se editó después de abrir la pantalla.
var ErrCostoCambiado = errors.New("el costo de la compra cambió desde que abriste la pantalla; revisa los datos nuevos")

// ErrNoPendiente: otra persona ya la validó, o la compra se suspendió o quitó el renglón.
var ErrNoPendiente = errors.New("algún producto ya no está por validar: otra persona lo validó o la compra cambió")

// Qué revisar de un producto antes de validarlo, de lo más grave a lo menos.
const (
	RevisarPrecioCero = "PRECIO_EN_CERO"
	RevisarBajoCosto  = "PRECIO_BAJO_COSTO"
	RevisarCosto      = "COSTO_POR_CONFIRMAR"
)

// ProductoPorRevisar es un producto que impide validar, con lo que falta corregir o confirmar.
type ProductoPorRevisar struct {
	PropuestaID   uuid.UUID `json:"propuesta_id"`
	Producto      string    `json:"producto"`
	Problema      string    `json:"problema"`
	Costo         float64   `json:"costo"`
	CostoAnterior *float64  `json:"costo_anterior"`
	Precio        float64   `json:"precio"`
}

// ErrRevision reúne todos los productos por revisar: no se validó ninguno.
type ErrRevision struct{ Productos []ProductoPorRevisar }

// Codigo es el problema más grave.
func (e *ErrRevision) Codigo() string {
	for _, problema := range []string{RevisarPrecioCero, RevisarBajoCosto} {
		if len(e.nombres(problema)) > 0 {
			return problema
		}
	}
	return RevisarCosto
}

func (e *ErrRevision) nombres(problema string) []string {
	var nombres []string
	for _, p := range e.Productos {
		if p.Problema == problema {
			nombres = append(nombres, p.Producto)
		}
	}
	return nombres
}

func (e *ErrRevision) Error() string {
	textos := []struct{ problema, texto string }{
		{RevisarPrecioCero, "Falta el precio de "},
		{RevisarBajoCosto, "El precio es menor al costo; confirma y escribe el motivo: "},
		{RevisarCosto, "El costo cambió mucho; confirma que es correcto: "},
	}
	var partes []string
	for _, t := range textos {
		if nombres := e.nombres(t.problema); len(nombres) > 0 {
			partes = append(partes, t.texto+strings.Join(nombres, ", ")+".")
		}
	}
	return strings.Join(partes, " ")
}

type PropuestaResumen struct {
	precio.Propuesta
	Producto string `json:"producto"`
	// PrecioOpcional es el precio más bajo que daría la regla cuando el costo baja; no se aplica solo.
	PrecioOpcional *float64 `gorm:"-" json:"precio_opcional"`
	Posterior      string   `json:"posterior"`
	// Datos de la compra para agrupar Validar costos por ticket.
	CompraID       uuid.UUID `json:"compra_id"`
	TipoDocumento  string    `json:"tipo_documento"`
	FolioDocumento string    `json:"folio_documento"`
	ProveedorID    uuid.UUID `json:"proveedor_id"`
	Proveedor      string    `json:"proveedor"`
	FechaDocumento time.Time `json:"fecha_documento"`
	FechaRecepcion time.Time `json:"fecha_recepcion"`
	TotalCompra    float64   `json:"total_compra"`
	// Datos del renglón para la nota.
	CodigoBarras     *string `json:"codigo_barras"`
	Unidad           string  `json:"unidad"`
	CantidadEmpaques int     `json:"cantidad_empaques"`
	// CajaSurtidaID agrupa los sabores de una caja: CantidadEmpaques son piezas, no cajas.
	CajaSurtidaID *uuid.UUID `json:"caja_surtida_id"`
	VentaPor      string     `json:"venta_por"`
	// CantidadRecibida son piezas buenas o kilos, litros o metros.
	CantidadRecibida    domain.Cantidad `json:"cantidad_recibida"`
	PiezasDanadas       int             `json:"piezas_danadas"`
	PiezasFaltantes     int             `json:"piezas_faltantes"`
	Descuento           float64         `json:"descuento"`
	ImpuestosPorRenglon bool            `json:"impuestos_por_renglon"`
	TasaIEPS            float64         `json:"tasa_ieps"`
	TasaIVA             float64         `json:"tasa_iva"`
	IVAIncluido         bool            `gorm:"column:iva_incluido" json:"iva_incluido"`
	IEPSIncluido        bool            `gorm:"column:ieps_incluido" json:"ieps_incluido"`
	IEPSCuota           bool            `gorm:"column:ieps_cuota" json:"ieps_cuota"`
	CompraIEPS          float64         `json:"compra_ieps"`
	CompraIVA           float64         `json:"compra_iva"`
	ProductoNuevo       bool            `json:"producto_nuevo"`
	Nota                string          `json:"nota"`
}

// AutorizarRenglonInput es un renglón de «Validar ticket».
type AutorizarRenglonInput struct {
	PropuestaID uuid.UUID `json:"propuesta_id"`
	AutorizarInput
}

// AutorizarCompraInput valida varios renglones, de una compra o de una selección, en una sola transacción.
type AutorizarCompraInput struct {
	Renglones []AutorizarRenglonInput `json:"renglones"`
}

// FiltroPendientes acota Validar costos por proveedor, fecha de recepción y texto (folio, proveedor o producto).
type FiltroPendientes struct {
	ProveedorID *uuid.UUID
	Desde       *time.Time
	Hasta       *time.Time
	Texto       string
}

// AutorizarInput lleva el precio elegido. Costo es el que vio la persona: no se guarda, solo sirve para
// avisar si cambió. Margen se acepta por compatibilidad; se recalcula con el costo y el precio.
type AutorizarInput struct {
	Costo       float64 `json:"costo"`
	Margen      float64 `json:"margen"`
	PrecioVenta float64 `json:"precio_venta"`
	// ConfirmarBajoCosto acepta vender por debajo del costo; exige Motivo, que queda en el historial.
	ConfirmarBajoCosto bool   `json:"confirmar_bajo_costo"`
	Motivo             string `json:"motivo"`
	// ConfirmarCosto dice que es correcto un cambio de costo igual o mayor al aviso de la sucursal.
	ConfirmarCosto bool `json:"confirmar_costo"`
}
type AjustarPrecioInput struct {
	SucursalID  uuid.UUID `json:"sucursal_id"`
	PrecioVenta float64   `json:"precio_venta"`
	Motivo      string    `json:"motivo"`
}
type Repository interface {
	ListPending(uuid.UUID, uuid.UUID, FiltroPendientes) ([]PropuestaResumen, error)
	Authorize(uuid.UUID, uuid.UUID, uuid.UUID, AutorizarInput) (precio.Propuesta, error)
	BranchOfProposal(businessID, proposalID uuid.UUID) (uuid.UUID, error)
	BranchOfPurchase(businessID, purchaseID uuid.UUID) (uuid.UUID, error)
	AuthorizePurchase(businessID, userID, purchaseID uuid.UUID, input AutorizarCompraInput) ([]precio.Propuesta, error)
	AuthorizeSelection(businessID, userID uuid.UUID, input AutorizarCompraInput) ([]precio.Propuesta, error)
	BranchesOfProposals(businessID uuid.UUID, proposalIDs []uuid.UUID) ([]uuid.UUID, error)
	Regla(branchID uuid.UUID) (precio.Regla, error)
	GuardarRegla(branchID uuid.UUID, regla precio.Regla) error
	ListHistory(uuid.UUID, uuid.UUID, uuid.UUID, int) ([]EventoHistorial, error)
	AdjustPrice(uuid.UUID, uuid.UUID, uuid.UUID, AjustarPrecioInput) (precio.HistorialCostoPrecioSucursal, error)
	Deshacer(businessID, userID, proposalID uuid.UUID, motivo string) (precio.Propuesta, error)
	RevisarDeshacer(businessID, proposalID uuid.UUID) (Deshacer, error)
	ContarValidados(businessID, branchID uuid.UUID) (int64, error)
	EstadosEtiqueta(businessID, branchID uuid.UUID, filtro FiltroValidados) ([]EstadoEtiqueta, error)
	ProveedoresValidados(businessID, branchID uuid.UUID) ([]ProveedorValidado, error)
	ListarValidados(businessID uuid.UUID, proposalIDs []uuid.UUID) ([]Validado, error)
	MarcarEtiquetas(businessID, userID uuid.UUID, proposalIDs []uuid.UUID, cambiada bool) error
}

func (s *Service) ListHistory(businessID, branchID, productID uuid.UUID, limit int) ([]EventoHistorial, error) {
	return s.repo.ListHistory(businessID, branchID, productID, limit)
}
func (s *Service) AdjustPrice(businessID, userID, productID uuid.UUID, input AjustarPrecioInput) (precio.HistorialCostoPrecioSucursal, error) {
	return s.repo.AdjustPrice(businessID, userID, productID, input)
}

type Service struct {
	repo  Repository
	excel Excel
}

func NewService(repo Repository, excel Excel) *Service { return &Service{repo: repo, excel: excel} }
func (s *Service) ListPending(businessID, branchID uuid.UUID, filtro FiltroPendientes) ([]PropuestaResumen, error) {
	return s.repo.ListPending(businessID, branchID, filtro)
}
func (s *Service) Authorize(businessID, userID, proposalID uuid.UUID, input AutorizarInput) (precio.Propuesta, error) {
	return s.repo.Authorize(businessID, userID, proposalID, input)
}

// BranchOfProposal permite comprobar el acceso a la sucursal antes de autorizar una propuesta.
func (s *Service) BranchOfProposal(businessID, proposalID uuid.UUID) (uuid.UUID, error) {
	return s.repo.BranchOfProposal(businessID, proposalID)
}

func (s *Service) BranchOfPurchase(businessID, purchaseID uuid.UUID) (uuid.UUID, error) {
	return s.repo.BranchOfPurchase(businessID, purchaseID)
}

// AuthorizePurchase valida el ticket entero: todos los renglones o ninguno.
func (s *Service) AuthorizePurchase(businessID, userID, purchaseID uuid.UUID, input AutorizarCompraInput) ([]precio.Propuesta, error) {
	return s.repo.AuthorizePurchase(businessID, userID, purchaseID, input)
}

// AuthorizeSelection valida renglones de varios tickets en orden de recepción: todos o ninguno.
func (s *Service) AuthorizeSelection(businessID, userID uuid.UUID, input AutorizarCompraInput) ([]precio.Propuesta, error) {
	return s.repo.AuthorizeSelection(businessID, userID, input)
}

func (s *Service) BranchesOfProposals(businessID uuid.UUID, proposalIDs []uuid.UUID) ([]uuid.UUID, error) {
	return s.repo.BranchesOfProposals(businessID, proposalIDs)
}

// Regla devuelve cómo sugiere precios la sucursal.
func (s *Service) Regla(branchID uuid.UUID) (precio.Regla, error) { return s.repo.Regla(branchID) }

// GuardarRegla aplica a lo pendiente por validar; los precios vigentes no cambian.
func (s *Service) GuardarRegla(branchID uuid.UUID, regla precio.Regla) (precio.Regla, error) {
	regla.MargenInicial = math.Round(regla.MargenInicial*10000) / 10000
	regla.AvisoCosto = math.Round(regla.AvisoCosto*10000) / 10000
	if err := regla.Validar(); err != nil {
		return precio.Regla{}, err
	}
	if err := s.repo.GuardarRegla(branchID, regla); err != nil {
		return precio.Regla{}, err
	}
	return regla, nil
}
