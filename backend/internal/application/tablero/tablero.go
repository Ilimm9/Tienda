// Package tablero arma las cifras del inicio: el tablero de quien administra y el de quien vende.
// Todo es lectura; las sumas salen de ventas pagadas de la sucursal activa, en la hora del negocio.
package tablero

import (
	"errors"
	"math"
	"sort"
	"time"

	"tienda/backend/internal/domain"

	"github.com/google/uuid"
)

const (
	// DiasCobertura es para cuántos días alcanza lo que «Qué comprar» recomienda.
	DiasCobertura = 10
	// DiasHistorial es la ventana de ventas con la que se calcula la venta diaria.
	DiasHistorial = 28
	// MinDiasHistorial: con menos días el producto va en «Sin historial suficiente».
	MinDiasHistorial = 7
	// DiasCaducidad es hasta dónde se miran los lotes por caducar.
	DiasCaducidad = 30
	// DiasSinMovimiento: con existencia y sin ventas en estos días, el producto está detenido.
	DiasSinMovimiento = 30
	// MaxProductos es cuántos productos lleva cada lista del tablero.
	MaxProductos = 6
)

var ErrPeriodoInvalido = errors.New("el periodo no es válido")

// DiasDePeriodo traduce «hoy», «7» o «30» a días, contando hoy.
func DiasDePeriodo(texto string) (int, error) {
	switch texto {
	case "", "hoy":
		return 1, nil
	case "7":
		return 7, nil
	case "30":
		return 30, nil
	}
	return 0, ErrPeriodoInvalido
}

// Alcance es lo que la persona puede ver además de las ventas de todos.
type Alcance struct {
	VerCostos bool
	Compras   bool
	Caja      bool
	Mermas    bool
	Precios   bool
}

// Ventana va de `Desde` a `Hasta`; la anterior es la misma ventana corrida los mismos días, cortada a la misma hora.
type Ventana struct {
	Dias           int
	Desde, Hasta   time.Time
	ADesde, AHasta time.Time
}

// NuevaVentana cuenta hoy como el último día y compara contra el periodo anterior hasta la misma hora.
func NuevaVentana(ahora time.Time, dias int) Ventana {
	hoy := Medianoche(ahora)
	desde := hoy.AddDate(0, 0, -(dias - 1))
	return Ventana{Dias: dias, Desde: desde, Hasta: ahora, ADesde: desde.AddDate(0, 0, -dias), AHasta: ahora.AddDate(0, 0, -dias)}
}

// Medianoche es el inicio del día de `t` en su zona.
func Medianoche(t time.Time) time.Time {
	return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, t.Location())
}

type Cifras struct {
	Vendido  domain.Centavos  `json:"vendido"`
	Tickets  int              `json:"tickets"`
	Promedio domain.Centavos  `json:"promedio"`
	Utilidad *domain.Centavos `json:"utilidad,omitempty"`
}

// Punto es una hora (periodo «hoy») o un día de la tendencia de las cifras.
type Punto struct {
	Inicio   time.Time        `json:"inicio"`
	Vendido  domain.Centavos  `json:"vendido"`
	Tickets  int              `json:"tickets"`
	Utilidad *domain.Centavos `json:"utilidad,omitempty"`
}

// DiaSemana es una barra de la gráfica de los últimos 7 días.
type DiaSemana struct {
	Fecha   string           `json:"fecha"`
	Ventas  domain.Centavos  `json:"ventas"`
	Compras *domain.Centavos `json:"compras,omitempty"`
}

type ProductoCifra struct {
	ProductoNegocioID uuid.UUID       `json:"producto_negocio_id"`
	Nombre            string          `json:"nombre"`
	VentaPor          string          `json:"venta_por"`
	Cantidad          domain.Cantidad `json:"cantidad"`
	Importe           domain.Centavos `json:"importe"`
}

// ProductoQuieto tiene existencia y no se vendió en `DiasSinMovimiento` días.
type ProductoQuieto struct {
	ProductoNegocioID uuid.UUID        `json:"producto_negocio_id"`
	Nombre            string           `json:"nombre"`
	VentaPor          string           `json:"venta_por"`
	Existencia        domain.Cantidad  `json:"existencia"`
	Valor             *domain.Centavos `json:"valor,omitempty"`
	UltimaVenta       *time.Time       `json:"ultima_venta,omitempty"`
}

// Hora es el promedio vendido en un día de la semana (0 = domingo) y hora, en las últimas 4 semanas.
type Hora struct {
	Dia      int             `json:"dia"`
	Hora     int             `json:"hora"`
	Promedio domain.Centavos `json:"promedio"`
}

type Persona struct {
	UsuarioID uuid.UUID       `json:"usuario_id"`
	Nombre    string          `json:"nombre"`
	Tickets   int             `json:"tickets"`
	Vendido   domain.Centavos `json:"vendido"`
}

type MermaMayor struct {
	Producto string          `json:"producto"`
	VentaPor string          `json:"venta_por"`
	Cantidad domain.Cantidad `json:"cantidad"`
}

type Mermas struct {
	Registros int              `json:"registros"`
	Perdido   *domain.Centavos `json:"perdido,omitempty"`
	Mayor     *MermaMayor      `json:"mayor,omitempty"`
}

// Faltante es el último corte de los últimos 7 días en que faltó dinero.
type Faltante struct {
	Caja       string          `json:"caja"`
	Persona    string          `json:"persona"`
	Diferencia domain.Centavos `json:"diferencia"`
	CerradaEn  time.Time       `json:"cerrada_en"`
}

// Lote muestra lo recibido: las ventas no descuentan del lote.
type Lote struct {
	ID         uuid.UUID       `json:"id"`
	Producto   string          `json:"producto"`
	NumeroLote *string         `json:"numero_lote,omitempty"`
	VentaPor   string          `json:"venta_por"`
	Recibido   domain.Cantidad `json:"recibido"`
	Proveedor  *string         `json:"proveedor,omitempty"`
	Caducidad  string          `json:"caducidad"`
	Dias       int             `json:"dias"`
}

type CajaAbierta struct {
	Caja      string          `json:"caja"`
	Persona   string          `json:"persona"`
	AbiertaEn time.Time       `json:"abierta_en"`
	Esperado  domain.Centavos `json:"esperado"`
}

// Administrador lleva solo las secciones que la persona puede ver.
type Administrador struct {
	Desde         time.Time        `json:"desde"`
	Hasta         time.Time        `json:"hasta"`
	Actual        Cifras           `json:"actual"`
	Anterior      Cifras           `json:"anterior"`
	Tendencia     []Punto          `json:"tendencia"`
	Semana        []DiaSemana      `json:"semana"`
	Vendidos      []ProductoCifra  `json:"vendidos"`
	Ganancia      []ProductoCifra  `json:"ganancia,omitempty"`
	SinMovimiento []ProductoQuieto `json:"sin_movimiento"`
	Horas         []Hora           `json:"horas"`
	Personas      []Persona        `json:"personas"`
	Mermas        *Mermas          `json:"mermas,omitempty"`
	Faltante      *Faltante        `json:"faltante,omitempty"`
	Cajas         []CajaAbierta    `json:"cajas,omitempty"`
	PorValidar    *int             `json:"costos_por_validar,omitempty"`
	// ConCaducidades dice si algún lote de la sucursal tiene caducidad; sin ninguno no se muestra la tarjeta.
	ConCaducidades bool   `json:"con_caducidades"`
	Lotes          []Lote `json:"lotes,omitempty"`
}

// FilaCompra es lo que la base sabe de un producto vendido para recomendar su compra.
type FilaCompra struct {
	ProductoNegocioID uuid.UUID
	Nombre            string
	VentaPor          string
	Existencia        domain.Cantidad
	// Vendido en la ventana de historial y días de esa ventana en que el producto ya estaba en la sucursal.
	Vendido       domain.Cantidad
	DiasHistorial int
	ProveedorID   *uuid.UUID
	Proveedor     *string
	// Costo por pieza o por unidad de medida; nulo si no se conoce.
	Costo *domain.Centavos
}

type Sugerencia struct {
	ProductoNegocioID uuid.UUID        `json:"producto_negocio_id"`
	Nombre            string           `json:"nombre"`
	VentaPor          string           `json:"venta_por"`
	Existencia        domain.Cantidad  `json:"existencia"`
	VentaDiaria       domain.Cantidad  `json:"venta_diaria"`
	DiasRestantes     float64          `json:"dias_restantes"`
	Comprar           domain.Cantidad  `json:"comprar"`
	ProveedorID       *uuid.UUID       `json:"proveedor_id,omitempty"`
	Proveedor         *string          `json:"proveedor,omitempty"`
	Costo             *domain.Centavos `json:"costo,omitempty"`
}

type SinHistorial struct {
	ProductoNegocioID uuid.UUID `json:"producto_negocio_id"`
	Nombre            string    `json:"nombre"`
	Dias              int       `json:"dias"`
}

type ComprasSugeridas struct {
	Dias         int            `json:"dias"`
	Items        []Sugerencia   `json:"items"`
	SinHistorial []SinHistorial `json:"sin_historial"`
}

// Vendedor es el día de quien cobra: solo sus ventas.
type Vendedor struct {
	Actual Cifras `json:"actual"`
	// Hoy acumula hora por hora hasta la hora actual; Promedio acumula todo el día de los días anteriores.
	Hoy      []domain.Centavos `json:"hoy"`
	Promedio []domain.Centavos `json:"promedio"`
	// DiasPromedio son los días con ventas propias que forman el promedio; 0 si aún no hay.
	DiasPromedio int        `json:"dias_promedio"`
	Hora         int        `json:"hora"`
	Caja         *string    `json:"caja,omitempty"`
	CajaDesde    *time.Time `json:"caja_desde,omitempty"`
}

// HorasVendedor son las ventas propias por hora: las de hoy y la suma de días anteriores.
type HorasVendedor struct {
	Hoy       [24]domain.Centavos
	Antes     [24]domain.Centavos
	DiasAntes int
	Caja      *string
	CajaDesde *time.Time
}

type Repository interface {
	Zona(negocioID uuid.UUID) (*time.Location, error)
	Administrador(negocioID, sucursalID uuid.UUID, ventana Ventana, alcance Alcance) (Administrador, error)
	Compras(negocioID, sucursalID uuid.UUID, ahora time.Time) ([]FilaCompra, error)
	Vendedor(negocioID, sucursalID, usuarioID uuid.UUID, ahora time.Time) (Cifras, HorasVendedor, error)
}

type Service struct {
	repo  Repository
	reloj func() time.Time
}

func NewService(repo Repository) *Service { return &Service{repo: repo, reloj: time.Now} }

// ConReloj fija la hora para las pruebas.
func (s *Service) ConReloj(reloj func() time.Time) *Service {
	s.reloj = reloj
	return s
}

func (s *Service) ahora(negocioID uuid.UUID) (time.Time, error) {
	zona, err := s.repo.Zona(negocioID)
	if err != nil {
		return time.Time{}, err
	}
	return s.reloj().In(zona), nil
}

func (s *Service) Administrador(negocioID, sucursalID uuid.UUID, periodo string, alcance Alcance) (Administrador, error) {
	dias, err := DiasDePeriodo(periodo)
	if err != nil {
		return Administrador{}, err
	}
	ahora, err := s.ahora(negocioID)
	if err != nil {
		return Administrador{}, err
	}
	tablero, err := s.repo.Administrador(negocioID, sucursalID, NuevaVentana(ahora, dias), alcance)
	if err != nil {
		return Administrador{}, err
	}
	Recortar(&tablero, alcance)
	return tablero, nil
}

// Recortar calcula promedios y quita lo que la persona no puede ver, aunque la consulta lo haya traído.
func Recortar(t *Administrador, alcance Alcance) {
	t.Actual.Promedio = Promedio(t.Actual.Vendido, t.Actual.Tickets)
	t.Anterior.Promedio = Promedio(t.Anterior.Vendido, t.Anterior.Tickets)
	if !alcance.VerCostos {
		t.Actual.Utilidad, t.Anterior.Utilidad, t.Ganancia = nil, nil, nil
		for i := range t.Tendencia {
			t.Tendencia[i].Utilidad = nil
		}
		for i := range t.SinMovimiento {
			t.SinMovimiento[i].Valor = nil
		}
		if t.Mermas != nil {
			t.Mermas.Perdido = nil
		}
	}
	if !alcance.Compras {
		t.Lotes, t.ConCaducidades = nil, false
		for i := range t.Semana {
			t.Semana[i].Compras = nil
		}
	}
	if !alcance.Mermas {
		t.Mermas = nil
	}
	if !alcance.Caja {
		t.Faltante, t.Cajas = nil, nil
	}
	if !alcance.Precios {
		t.PorValidar = nil
	}
}

// Promedio redondea al centavo más cercano.
func Promedio(vendido domain.Centavos, tickets int) domain.Centavos {
	if tickets <= 0 {
		return 0
	}
	return domain.Centavos(math.Round(float64(vendido) / float64(tickets)))
}

func (s *Service) Compras(negocioID, sucursalID uuid.UUID, verCostos bool) (ComprasSugeridas, error) {
	ahora, err := s.ahora(negocioID)
	if err != nil {
		return ComprasSugeridas{}, err
	}
	filas, err := s.repo.Compras(negocioID, sucursalID, ahora)
	if err != nil {
		return ComprasSugeridas{}, err
	}
	resultado := Sugerir(filas)
	if !verCostos {
		for i := range resultado.Items {
			resultado.Items[i].Costo = nil
		}
	}
	return resultado, nil
}

// Sugerir aplica la regla de «Qué comprar»: venta diaria × DiasCobertura − existencia,
// en piezas completas o milésimas a granel, primero lo que se acaba antes.
func Sugerir(filas []FilaCompra) ComprasSugeridas {
	resultado := ComprasSugeridas{Dias: DiasCobertura, Items: []Sugerencia{}, SinHistorial: []SinHistorial{}}
	for _, f := range filas {
		if f.Vendido <= 0 || f.DiasHistorial <= 0 {
			continue
		}
		if f.DiasHistorial < MinDiasHistorial {
			resultado.SinHistorial = append(resultado.SinHistorial, SinHistorial{ProductoNegocioID: f.ProductoNegocioID, Nombre: f.Nombre, Dias: f.DiasHistorial})
			continue
		}
		existencia := max(f.Existencia, 0)
		// Milésimas por día, sin redondear, para no perder lo que se vende poco.
		diaria := float64(f.Vendido) / float64(min(f.DiasHistorial, DiasHistorial))
		falta := diaria*DiasCobertura - float64(existencia)
		var comprar domain.Cantidad
		if f.VentaPor == domain.VentaPorPieza || f.VentaPor == "" {
			comprar = domain.Cantidad(math.Ceil(falta/float64(domain.UnaUnidad)-1e-9)) * domain.UnaUnidad
		} else {
			comprar = domain.Cantidad(math.Ceil(falta - 1e-9))
		}
		if comprar <= 0 {
			continue
		}
		resultado.Items = append(resultado.Items, Sugerencia{ProductoNegocioID: f.ProductoNegocioID, Nombre: f.Nombre, VentaPor: f.VentaPor,
			Existencia: existencia, VentaDiaria: domain.Cantidad(math.Round(diaria)), DiasRestantes: math.Round(float64(existencia)/diaria*10) / 10,
			Comprar: comprar, ProveedorID: f.ProveedorID, Proveedor: f.Proveedor, Costo: f.Costo})
	}
	sort.SliceStable(resultado.Items, func(i, j int) bool {
		a, b := resultado.Items[i], resultado.Items[j]
		if a.DiasRestantes != b.DiasRestantes {
			return a.DiasRestantes < b.DiasRestantes
		}
		return a.Nombre < b.Nombre
	})
	sort.SliceStable(resultado.SinHistorial, func(i, j int) bool { return resultado.SinHistorial[i].Nombre < resultado.SinHistorial[j].Nombre })
	return resultado
}

func (s *Service) Vendedor(negocioID, sucursalID, usuarioID uuid.UUID) (Vendedor, error) {
	ahora, err := s.ahora(negocioID)
	if err != nil {
		return Vendedor{}, err
	}
	cifras, horas, err := s.repo.Vendedor(negocioID, sucursalID, usuarioID, ahora)
	if err != nil {
		return Vendedor{}, err
	}
	return ArmarVendedor(cifras, horas, ahora.Hour()), nil
}

// ArmarVendedor acumula hora por hora: hoy hasta la hora actual y el promedio de días anteriores todo el día.
func ArmarVendedor(cifras Cifras, horas HorasVendedor, hora int) Vendedor {
	cifras.Promedio = Promedio(cifras.Vendido, cifras.Tickets)
	cifras.Utilidad = nil
	v := Vendedor{Actual: cifras, Hoy: make([]domain.Centavos, 0, hora+1), Promedio: []domain.Centavos{}, DiasPromedio: horas.DiasAntes,
		Hora: hora, Caja: horas.Caja, CajaDesde: horas.CajaDesde}
	var hoy, antes domain.Centavos
	for h := 0; h < 24; h++ {
		if h <= hora {
			hoy += horas.Hoy[h]
			v.Hoy = append(v.Hoy, hoy)
		}
		if horas.DiasAntes > 0 {
			antes += horas.Antes[h]
			v.Promedio = append(v.Promedio, domain.Centavos(math.Round(float64(antes)/float64(horas.DiasAntes))))
		}
	}
	return v
}
