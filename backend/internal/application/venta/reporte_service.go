package venta

import (
	"time"

	"tienda/backend/internal/domain"
	"tienda/backend/internal/domain/venta"

	"github.com/google/uuid"
)

// ProductoReporte agrupa lo vendido de un producto por una persona.
type ProductoReporte struct {
	ProductoNegocioID uuid.UUID `json:"producto_negocio_id"`
	Nombre            string    `json:"nombre"`
	VentaPor          string    `json:"venta_por"`
	// Cantidad en piezas o en la medida de VentaPor.
	Cantidad domain.Cantidad `json:"cantidad"`
	Vendido  venta.Centavos  `json:"vendido"`
	// Utilidad solo se envía con `ventas.ver_costos`; suma las piezas con costo conocido.
	Utilidad *venta.Centavos `json:"utilidad,omitempty"`
}

// TotalesReporte cuenta solo ventas pagadas; las cancelaciones van aparte.
type TotalesReporte struct {
	Tickets int `json:"tickets"`
	// Piezas cuenta cada renglón a granel como un artículo; sus cantidades van en Kilos, Litros y Metros.
	Piezas        int             `json:"piezas"`
	Kilos         domain.Cantidad `json:"kilos"`
	Litros        domain.Cantidad `json:"litros"`
	Metros        domain.Cantidad `json:"metros"`
	Vendido       venta.Centavos  `json:"vendido"`
	Efectivo      venta.Centavos  `json:"efectivo"`
	Tarjeta       venta.Centavos  `json:"tarjeta"`
	Transferencia venta.Centavos  `json:"transferencia"`
	Promedio      venta.Centavos  `json:"promedio"`
	Cancelaciones int             `json:"cancelaciones"`
	Utilidad      *venta.Centavos `json:"utilidad,omitempty"`
}

type PersonaReporte struct {
	UsuarioID uuid.UUID `json:"usuario_id"`
	Nombre    string    `json:"nombre"`
	TotalesReporte
	Productos []ProductoReporte `json:"productos"`
}

type Reporte struct {
	Desde    time.Time        `json:"desde"`
	Hasta    time.Time        `json:"hasta"`
	Totales  TotalesReporte   `json:"totales"`
	Personas []PersonaReporte `json:"personas"`
}

// TicketReporte es un renglón de la hoja «Tickets», con la fecha en la hora del negocio.
type TicketReporte struct {
	Folio             string
	Fecha             time.Time
	Sucursal          string
	Atendio           string
	Estado            string
	FormaPago         string
	Piezas            int
	Total             venta.Centavos
	Utilidad          *venta.Centavos
	MotivoCancelacion string
}

type ReporteRepository interface {
	// Reporte devuelve personas y productos con utilidad; con `tickets` también cada venta, leídos en el mismo instante.
	Reporte(negocioID uuid.UUID, sucursales []uuid.UUID, periodo domain.Periodo, tickets bool) (Reporte, []TicketReporte, error)
}

// ExportadorReporte arma el Excel; lo implementa infraestructura.
type ExportadorReporte interface {
	Ventas(reporte Reporte, tickets []TicketReporte, conUtilidad bool) ([]byte, error)
}

type ReporteService struct {
	repo       ReporteRepository
	exportador ExportadorReporte
}

func NewReporteService(repo ReporteRepository, exportador ExportadorReporte) *ReporteService {
	return &ReporteService{repo: repo, exportador: exportador}
}

func (s *ReporteService) Obtener(negocioID uuid.UUID, sucursales []uuid.UUID, periodo domain.Periodo, verCostos bool) (Reporte, error) {
	reporte, _, err := s.armar(negocioID, sucursales, periodo, verCostos, false)
	return reporte, err
}

func (s *ReporteService) Exportar(negocioID uuid.UUID, sucursales []uuid.UUID, periodo domain.Periodo, verCostos bool) ([]byte, error) {
	reporte, tickets, err := s.armar(negocioID, sucursales, periodo, verCostos, true)
	if err != nil {
		return nil, err
	}
	return s.exportador.Ventas(reporte, tickets, verCostos)
}

func (s *ReporteService) armar(negocioID uuid.UUID, sucursales []uuid.UUID, periodo domain.Periodo, verCostos, conTickets bool) (Reporte, []TicketReporte, error) {
	if err := periodo.Validar(); err != nil {
		return Reporte{}, nil, err
	}
	reporte, tickets, err := s.repo.Reporte(negocioID, sucursales, periodo, conTickets)
	if err != nil {
		return Reporte{}, nil, err
	}
	var utilidad venta.Centavos
	for i := range reporte.Personas {
		persona := &reporte.Personas[i]
		persona.Promedio = Promedio(persona.Vendido, persona.Tickets)
		reporte.Totales.sumar(persona.TotalesReporte)
		if persona.Utilidad != nil {
			utilidad += *persona.Utilidad
		}
		if !verCostos {
			persona.Utilidad = nil
			for j := range persona.Productos {
				persona.Productos[j].Utilidad = nil
			}
		}
	}
	reporte.Totales.Promedio = Promedio(reporte.Totales.Vendido, reporte.Totales.Tickets)
	if verCostos {
		reporte.Totales.Utilidad = &utilidad
	}
	return reporte, tickets, nil
}

// SumarMedida acumula lo vendido a granel en su medida.
func (t *TotalesReporte) SumarMedida(ventaPor string, cantidad domain.Cantidad) {
	switch ventaPor {
	case domain.VentaPorKilo:
		t.Kilos += cantidad
	case domain.VentaPorLitro:
		t.Litros += cantidad
	case domain.VentaPorMetro:
		t.Metros += cantidad
	}
}

func (t *TotalesReporte) sumar(otro TotalesReporte) {
	t.Tickets += otro.Tickets
	t.Piezas += otro.Piezas
	t.Kilos += otro.Kilos
	t.Litros += otro.Litros
	t.Metros += otro.Metros
	t.Vendido += otro.Vendido
	t.Efectivo += otro.Efectivo
	t.Tarjeta += otro.Tarjeta
	t.Transferencia += otro.Transferencia
	t.Cancelaciones += otro.Cancelaciones
}
