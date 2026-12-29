package precio

import (
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"tienda/backend/internal/domain"
	"tienda/backend/internal/domain/precio"
)

// ErrNoValidado: otra persona ya deshizo la validación o cambió lo que la pantalla muestra.
var ErrNoValidado = errors.New("la lista cambió: alguna validación ya se deshizo; revisa los datos nuevos")

var (
	ErrMotivoDeshacer = errors.New("escribe por qué deshaces la validación")
	ErrMotivoLargo    = fmt.Errorf("el motivo admite hasta %d caracteres", MaxMotivo)
	ErrSinEtiquetas   = errors.New("no hay etiquetas pendientes con este filtro")
)

// MaxMotivo es lo que cabe en historial_costo_precio_sucursal.motivo.
const MaxMotivo = 500

// ErrNoDeshacer explica qué impide regresar el costo y el precio.
type ErrNoDeshacer struct{ Motivo string }

func (e *ErrNoDeshacer) Error() string { return e.Motivo }

// Deshacer es lo que pasaría al deshacer una validación. Impedimento va vacío si se puede.
type Deshacer struct {
	Producto       string  `json:"producto"`
	Impedimento    string  `json:"impedimento"`
	Costo          float64 `json:"costo"`
	CostoAnterior  float64 `json:"costo_anterior"`
	Precio         float64 `json:"precio"`
	PrecioAnterior float64 `json:"precio_anterior"`
	// SoloReabre: al validar ya había una compra más reciente, así que lo vigente no cambió ni cambiará.
	SoloReabre bool `json:"solo_reabre"`
	// OtrosValidados son los demás costos de la compra que también impiden editar sus productos.
	OtrosValidados   int  `json:"otros_validados"`
	EtiquetaCambiada bool `json:"etiqueta_cambiada"`
}

// Etiqueta del anaquel de un precio validado.
const (
	EtiquetaSinCambio = "SIN_CAMBIO"
	EtiquetaPendiente = "PENDIENTE"
	EtiquetaCambiada  = "CAMBIADA"
	// EtiquetaReemplazada: otro precio ocupó su lugar antes de cambiar la etiqueta; ya no hace falta.
	EtiquetaReemplazada = "REEMPLAZADA"
	// EtiquetaSinRegistro: se validó con una versión que no guardaba el precio que había al validar.
	EtiquetaSinRegistro = "SIN_REGISTRO"
)

// FiltroValidados acota por fecha de validación en la zona del negocio, proveedor y texto.
type FiltroValidados struct {
	FiltroPendientes
	SoloPendientes bool
	Pagina         int
}

type EstadoEtiqueta struct {
	ID       uuid.UUID
	Etiqueta string
}

// Validado es un costo ya validado con lo que había antes y lo que quedó.
type Validado struct {
	ID                uuid.UUID `json:"id"`
	ProductoNegocioID uuid.UUID `json:"producto_negocio_id"`
	Producto          string    `json:"producto"`
	Codigo            string    `json:"codigo"`
	VentaPor          string    `json:"venta_por"`
	CompraID          uuid.UUID `json:"compra_id"`
	TipoDocumento     string    `json:"tipo_documento"`
	FolioDocumento    string    `json:"folio_documento"`
	Proveedor         string    `json:"proveedor"`
	Costo             float64   `json:"costo"`
	CostoAnterior     *float64  `json:"costo_anterior"`
	Precio            float64   `json:"precio"`
	PrecioAnterior    *float64  `json:"precio_anterior"`
	// PrecioVigente es el de hoy: puede haber cambiado después de validar.
	PrecioVigente float64 `json:"precio_vigente"`
	// SinEfecto: ya se había validado una compra más reciente.
	SinEfecto   bool       `json:"sin_efecto"`
	Motivo      *string    `json:"motivo"`
	Usuario     string     `json:"usuario"`
	ValidadoEn  *time.Time `json:"validado_en"`
	Etiqueta    string     `json:"etiqueta"`
	EtiquetaEn  *time.Time `json:"etiqueta_en"`
	EtiquetaPor string     `json:"etiqueta_por"`
}

// PorPagina es cuántos validados se muestran a la vez.
const PorPagina = 50

// PaginaValidados cuenta todo lo que pasa el filtro; Items trae solo la página.
type PaginaValidados struct {
	Items []Validado `json:"items"`
	// Total cuenta lo que se lista; Todos, lo mismo sin el filtro «Etiqueta pendiente».
	Total     int `json:"total"`
	Todos     int `json:"todos"`
	Pagina    int `json:"pagina"`
	PorPagina int `json:"por_pagina"`
	// Pendientes identifica todas las etiquetas por cambiar del filtro, no solo las de la página:
	// al marcarlas juntas se marca justo lo que se contó.
	Pendientes []uuid.UUID `json:"pendientes"`
	// Proveedores con algo validado en la sucursal, para el filtro.
	Proveedores []ProveedorValidado `json:"proveedores"`
}

type ProveedorValidado struct {
	ID     uuid.UUID `json:"id"`
	Nombre string    `json:"nombre"`
}

// EventoHistorial es un cambio de costo o precio con su autor y la compra que lo originó.
type EventoHistorial struct {
	precio.HistorialCostoPrecioSucursal
	Usuario        string `json:"usuario"`
	TipoDocumento  string `json:"tipo_documento"`
	FolioDocumento string `json:"folio_documento"`
}

func pendientesDe(estados []EstadoEtiqueta) []uuid.UUID {
	ids := []uuid.UUID{}
	for _, estado := range estados {
		if estado.Etiqueta == EtiquetaPendiente {
			ids = append(ids, estado.ID)
		}
	}
	return ids
}

func (s *Service) ListarValidados(businessID, branchID uuid.UUID, filtro FiltroValidados) (PaginaValidados, error) {
	estados, err := s.repo.EstadosEtiqueta(businessID, branchID, filtro)
	if err != nil {
		return PaginaValidados{}, err
	}
	pagina := PaginaValidados{Items: []Validado{}, Todos: len(estados), PorPagina: PorPagina, Pendientes: pendientesDe(estados)}
	if pagina.Proveedores, err = s.repo.ProveedoresValidados(businessID, branchID); err != nil {
		return PaginaValidados{}, err
	}
	ids := pagina.Pendientes
	if !filtro.SoloPendientes {
		ids = make([]uuid.UUID, len(estados))
		for i, estado := range estados {
			ids[i] = estado.ID
		}
	}
	pagina.Total = len(ids)
	// Una página que dejó de existir, por ejemplo al marcar etiquetas, muestra la última.
	ultima := max(1, (len(ids)+PorPagina-1)/PorPagina)
	pagina.Pagina = min(max(1, filtro.Pagina), ultima)
	desde := (pagina.Pagina - 1) * PorPagina
	ids = ids[desde:min(desde+PorPagina, len(ids))]
	if len(ids) == 0 {
		return pagina, nil
	}
	pagina.Items, err = s.enOrden(businessID, ids, estados)
	return pagina, err
}

func (s *Service) enOrden(businessID uuid.UUID, ids []uuid.UUID, estados []EstadoEtiqueta) ([]Validado, error) {
	items, err := s.repo.ListarValidados(businessID, ids)
	if err != nil {
		return nil, err
	}
	lugar, etiqueta := make(map[uuid.UUID]int, len(ids)), make(map[uuid.UUID]string, len(estados))
	for i, id := range ids {
		lugar[id] = i
	}
	for _, estado := range estados {
		etiqueta[estado.ID] = estado.Etiqueta
	}
	for i := range items {
		items[i].Etiqueta = etiqueta[items[i].ID]
	}
	slices.SortFunc(items, func(a, b Validado) int { return lugar[a.ID] - lugar[b.ID] })
	return items, nil
}

// ExportarEtiquetas genera el Excel para reetiquetar con todas las pendientes del filtro.
func (s *Service) ExportarEtiquetas(businessID, branchID uuid.UUID, filtro FiltroValidados) ([]byte, error) {
	estados, err := s.repo.EstadosEtiqueta(businessID, branchID, filtro)
	if err != nil {
		return nil, err
	}
	ids := pendientesDe(estados)
	if len(ids) == 0 {
		return nil, ErrSinEtiquetas
	}
	items, err := s.enOrden(businessID, ids, estados)
	if err != nil {
		return nil, err
	}
	return s.excel.Etiquetas(items)
}

func (s *Service) MarcarEtiquetas(businessID, userID uuid.UUID, proposalIDs []uuid.UUID, cambiada bool) error {
	return s.repo.MarcarEtiquetas(businessID, userID, proposalIDs, cambiada)
}

func (s *Service) ContarValidados(businessID, branchID uuid.UUID) (int64, error) {
	return s.repo.ContarValidados(businessID, branchID)
}

func (s *Service) RevisarDeshacer(businessID, proposalID uuid.UUID) (Deshacer, error) {
	return s.repo.RevisarDeshacer(businessID, proposalID)
}

// Deshacer regresa el costo y el precio anteriores y deja la propuesta por validar otra vez.
func (s *Service) Deshacer(businessID, userID, proposalID uuid.UUID, motivo string) (precio.Propuesta, error) {
	motivo = strings.TrimSpace(motivo)
	if motivo == "" {
		return precio.Propuesta{}, ErrMotivoDeshacer
	}
	if utf8.RuneCountInString(motivo) > MaxMotivo {
		return precio.Propuesta{}, ErrMotivoLargo
	}
	return s.repo.Deshacer(businessID, userID, proposalID, motivo)
}

// Excel genera los archivos de precios.
type Excel interface {
	Etiquetas([]Validado) ([]byte, error)
}

// ACentavos pasa un importe a centavos para mostrarlo con formato de dinero.
func ACentavos(importe *float64) *domain.Centavos {
	if importe == nil || *importe <= 0 {
		return nil
	}
	centavos := domain.Centavos(*importe*100 + 0.5)
	return &centavos
}
