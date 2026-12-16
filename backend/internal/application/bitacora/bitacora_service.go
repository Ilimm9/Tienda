package bitacora

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"maps"
	"slices"
	"strings"
	"time"

	"tienda/backend/internal/domain"
	"tienda/backend/internal/domain/bitacora"

	"github.com/google/uuid"
)

const porPagina = 50

var ErrFiltroInvalido = errors.New("el filtro de la bitácora no es válido")

// camposDeCosto se quitan de los cambios a quien no puede ver costos.
var camposDeCosto = []string{"Costo", "Total"}

type Filtro struct {
	Sucursales []uuid.UUID
	// Generales incluye lo que no pertenece a una sucursal, como los cambios de roles.
	Generales bool
	Grupo     string
	UsuarioID *uuid.UUID
	Revisar   bool
	VerCostos bool
	Periodo   domain.Periodo
	Cursor    string
}

// Corte es la última acción ya entregada; la página sigue después de ella.
type Corte struct {
	CreadoEn time.Time `json:"f"`
	ID       string    `json:"i"`
}

type Cambio struct {
	Campo   string `json:"campo"`
	Antes   string `json:"antes"`
	Despues string `json:"despues"`
}

type Accion struct {
	// ID es único en la lista: una venta cancelada aparece dos veces, al cobrarse y al cancelarse.
	ID         string     `json:"id"`
	CreadoEn   time.Time  `json:"creado_en"`
	Grupo      string     `json:"grupo"`
	Accion     string     `json:"accion"`
	Usuario    string     `json:"usuario"`
	SucursalID *uuid.UUID `json:"sucursal_id,omitempty"`
	Sucursal   string     `json:"sucursal"`
	// Referencia nombra lo afectado: folio, producto, caja o persona.
	Referencia string           `json:"referencia"`
	Detalle    string           `json:"detalle"`
	Importe    *domain.Centavos `json:"importe,omitempty"`
	// Diferencia es lo que sobró (positiva) o faltó (negativa) al cerrar la caja.
	Diferencia *domain.Centavos `json:"diferencia,omitempty"`
	Cantidad   *domain.Cantidad `json:"cantidad,omitempty"`
	VentaPor   string           `json:"venta_por,omitempty"`
	VentaID    *uuid.UUID       `json:"venta_id,omitempty"`
	Revisar    bool             `json:"revisar"`
	Cambios    []Cambio         `gorm:"-" json:"cambios"`

	// EsCosto marca un importe que solo ve quien puede ver costos.
	EsCosto bool   `json:"-"`
	Antes   []byte `json:"-"`
	Despues []byte `json:"-"`
}

type Persona struct {
	ID     uuid.UUID `json:"id"`
	Nombre string    `json:"nombre"`
}

type Listado struct {
	Items     []Accion  `json:"items"`
	Personas  []Persona `json:"personas"`
	Siguiente string    `json:"siguiente,omitempty"`
}

type Repository interface {
	Listar(negocioID uuid.UUID, filtro Filtro, corte *Corte, limite int) ([]Accion, error)
	Personas(negocioID uuid.UUID) ([]Persona, error)
	// Foto devuelve nil si la entidad no existe en el negocio.
	Foto(entidad bitacora.Entidad, negocioID, id uuid.UUID) (*bitacora.Foto, error)
	Guardar(bitacora.Evento) error
}

type Service struct{ repo Repository }

func NewService(repo Repository) *Service { return &Service{repo: repo} }

func (s *Service) Listar(negocioID uuid.UUID, filtro Filtro) (Listado, error) {
	if err := filtro.Periodo.Validar(); err != nil {
		return Listado{}, err
	}
	if filtro.Grupo != "" && !slices.Contains(bitacora.Grupos, filtro.Grupo) {
		return Listado{}, ErrFiltroInvalido
	}
	corte, err := leerCursor(filtro.Cursor)
	if err != nil {
		return Listado{}, err
	}
	items, err := s.repo.Listar(negocioID, filtro, corte, porPagina+1)
	if err != nil {
		return Listado{}, err
	}
	listado := Listado{Items: items, Personas: []Persona{}}
	if len(items) > porPagina {
		listado.Items = items[:porPagina]
		listado.Siguiente = escribirCursor(listado.Items[porPagina-1])
	}
	for i := range listado.Items {
		item := &listado.Items[i]
		if item.EsCosto && !filtro.VerCostos {
			item.Importe = nil
		}
		item.Cambios = cambios(item.Antes, item.Despues, filtro.VerCostos)
	}
	// La pantalla solo necesita la lista de personas una vez.
	if corte == nil {
		if listado.Personas, err = s.repo.Personas(negocioID); err != nil {
			return Listado{}, err
		}
	}
	return listado, nil
}

func (s *Service) Foto(entidad bitacora.Entidad, negocioID, id uuid.UUID) (*bitacora.Foto, error) {
	return s.repo.Foto(entidad, negocioID, id)
}

// Registrar guarda el evento con sus fotos; cualquiera puede faltar en altas y bajas.
func (s *Service) Registrar(evento bitacora.Evento, antes, despues *bitacora.Foto) error {
	if antes != nil && despues != nil {
		evento.Antes, _ = json.Marshal(antes.Campos)
		campos := maps.Clone(despues.Campos)
		if antes.Contacto != despues.Contacto {
			campos["Datos de contacto"] = "Actualizados"
		}
		evento.Despues, _ = json.Marshal(campos)
	}
	return s.repo.Guardar(evento)
}

func cambios(antes, despues []byte, verCostos bool) []Cambio {
	var a, d map[string]string
	_ = json.Unmarshal(antes, &a)
	_ = json.Unmarshal(despues, &d)
	resultado := []Cambio{}
	for _, campo := range slices.Sorted(maps.Keys(d)) {
		if a[campo] == d[campo] || (!verCostos && slices.Contains(camposDeCosto, campo)) {
			continue
		}
		resultado = append(resultado, Cambio{Campo: campo, Antes: a[campo], Despues: d[campo]})
	}
	return resultado
}

func escribirCursor(item Accion) string {
	data, _ := json.Marshal(Corte{CreadoEn: item.CreadoEn, ID: item.ID})
	return base64.RawURLEncoding.EncodeToString(data)
}

func leerCursor(cursor string) (*Corte, error) {
	if strings.TrimSpace(cursor) == "" {
		return nil, nil
	}
	var corte Corte
	data, err := base64.RawURLEncoding.DecodeString(cursor)
	if err != nil || json.Unmarshal(data, &corte) != nil || corte.ID == "" || corte.CreadoEn.IsZero() {
		return nil, ErrFiltroInvalido
	}
	return &corte, nil
}
