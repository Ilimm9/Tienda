package caja

import (
	"errors"
	"strings"
	"time"

	"tienda/backend/internal/domain"
	"tienda/backend/internal/domain/caja"

	"github.com/google/uuid"
)

var (
	ErrCajaNoEncontrada   = errors.New("caja no encontrada")
	ErrSesionNoEncontrada = errors.New("no encontramos esa caja abierta")
	ErrCajaAbierta        = errors.New("esta caja ya está abierta")
	ErrCajaCerrada        = errors.New("esta caja ya se cerró")
	ErrCajaInactiva       = errors.New("esta caja está desactivada")
	ErrDesactivarAbierta  = errors.New("cierra la caja antes de desactivarla")
	ErrNombreInvalido     = errors.New("escribe un nombre de hasta 60 caracteres")
	ErrNombreRepetido     = errors.New("ya hay una caja con ese nombre en la sucursal")
	ErrPersonaInvalida    = errors.New("una de las personas ya no pertenece al negocio")
	ErrImporteInvalido    = errors.New("escribe un importe válido")
	ErrMotivoRequerido    = errors.New("escribe el motivo, de hasta 200 caracteres")
	ErrNotaLarga          = errors.New("la nota admite hasta 300 caracteres")
	ErrMovimientoInvalido = errors.New("el movimiento debe ser entrada o retiro")
	ErrRetiroExcede       = errors.New("no puedes retirar más de lo que debería haber en la caja")
	ErrElegirCaja         = errors.New("elige qué caja vas a abrir")
)

// maxImporte evita capturas absurdas, como un código de barras en el campo de dinero.
const maxImporte = domain.Centavos(10_000_000_00)

type Persona struct {
	ID     uuid.UUID `json:"id"`
	Nombre string    `json:"nombre"`
}

type GuardarInput struct {
	SucursalID    string           `json:"sucursal_id"`
	Nombre        *string          `json:"nombre"`
	FondoSugerido *domain.Centavos `json:"fondo_sugerido"`
	Activa        *bool            `json:"activa"`
	Usuarios      *[]uuid.UUID     `json:"usuarios"`
}

// SinCaja resume las ventas en efectivo de hoy cobradas sin una caja abierta.
type SinCaja struct {
	Ventas   int             `json:"ventas"`
	Efectivo domain.Centavos `json:"efectivo"`
}

// Acceso dice quién pide la operación y en qué sucursales puede operar.
type Acceso struct {
	NegocioID  uuid.UUID
	UsuarioID  uuid.UUID
	Sucursales []uuid.UUID
	// Administra permite usar cualquier caja de sus sucursales; sin él, solo las asignadas o las abiertas a todos.
	Administra bool
}

type Repository interface {
	Cajas(Acceso) ([]caja.Caja, error)
	Personas(negocioID uuid.UUID) ([]Persona, error)
	Crear(Acceso, caja.Caja) (caja.Caja, error)
	Actualizar(Acceso, uuid.UUID, GuardarInput) (caja.Caja, error)
	Abrir(a Acceso, sucursalID uuid.UUID, cajaID *uuid.UUID, fondo domain.Centavos) (caja.Sesion, error)
	Abiertas(Acceso) ([]caja.Sesion, error)
	Obtener(Acceso, uuid.UUID) (caja.Sesion, error)
	Mover(Acceso, uuid.UUID, caja.Movimiento) (caja.Sesion, error)
	Cerrar(a Acceso, sesionID uuid.UUID, contado domain.Centavos, nota *string) (caja.Sesion, error)
	Cortes(Acceso, domain.Periodo) ([]caja.Sesion, error)
	SinCaja(Acceso) (SinCaja, error)
	// Lugar devuelve los nombres de sucursal y la zona horaria del negocio.
	Lugar(negocioID uuid.UUID) (map[uuid.UUID]string, *time.Location, error)
}

// Exportador arma el Excel de cortes; lo implementa infraestructura.
type Exportador interface {
	Cortes([]Corte) ([]byte, error)
}

// Corte es una sesión cerrada lista para el Excel, con fechas en la hora del negocio.
type Corte struct {
	caja.Sesion
	Sucursal     string
	AbiertaLocal time.Time
	CerradaLocal time.Time
}

type Service struct {
	repo       Repository
	exportador Exportador
}

func NewService(repo Repository, exportador Exportador) *Service {
	return &Service{repo: repo, exportador: exportador}
}

func (s *Service) Cajas(a Acceso) ([]caja.Caja, []Persona, error) {
	cajas, err := s.repo.Cajas(a)
	if err != nil {
		return nil, nil, err
	}
	personas, err := s.repo.Personas(a.NegocioID)
	return cajas, personas, err
}

func (s *Service) Crear(a Acceso, sucursalID uuid.UUID, input GuardarInput) (caja.Caja, error) {
	if input.Nombre == nil {
		return caja.Caja{}, ErrNombreInvalido
	}
	if err := validarGuardar(&input); err != nil {
		return caja.Caja{}, err
	}
	nueva := caja.Caja{NegocioID: a.NegocioID, SucursalID: sucursalID, Nombre: *input.Nombre, Activa: true}
	if input.FondoSugerido != nil {
		nueva.FondoSugerido = *input.FondoSugerido
	}
	if input.Usuarios != nil {
		nueva.Usuarios = *input.Usuarios
	}
	return s.repo.Crear(a, nueva)
}

func (s *Service) Actualizar(a Acceso, cajaID uuid.UUID, input GuardarInput) (caja.Caja, error) {
	if err := validarGuardar(&input); err != nil {
		return caja.Caja{}, err
	}
	return s.repo.Actualizar(a, cajaID, input)
}

func validarGuardar(input *GuardarInput) error {
	if input.Nombre != nil {
		nombre := strings.Join(strings.Fields(*input.Nombre), " ")
		if nombre == "" || len([]rune(nombre)) > 60 {
			return ErrNombreInvalido
		}
		input.Nombre = &nombre
	}
	if input.FondoSugerido != nil && !importeValido(*input.FondoSugerido) {
		return ErrImporteInvalido
	}
	return nil
}

func importeValido(importe domain.Centavos) bool { return importe >= 0 && importe <= maxImporte }

func (s *Service) Abrir(a Acceso, sucursalID uuid.UUID, cajaID *uuid.UUID, fondo *domain.Centavos) (caja.Sesion, error) {
	if fondo == nil || !importeValido(*fondo) {
		return caja.Sesion{}, ErrImporteInvalido
	}
	return s.repo.Abrir(a, sucursalID, cajaID, *fondo)
}

func (s *Service) Abiertas(a Acceso) ([]caja.Sesion, error) { return s.repo.Abiertas(a) }

func (s *Service) SinCaja(a Acceso) (SinCaja, error) { return s.repo.SinCaja(a) }

func (s *Service) Obtener(a Acceso, sesionID uuid.UUID) (caja.Sesion, error) {
	return s.repo.Obtener(a, sesionID)
}

// Mover registra una entrada o un retiro.
func (s *Service) Mover(a Acceso, sesionID uuid.UUID, tipo string, importe *domain.Centavos, motivo string) (caja.Sesion, error) {
	if tipo != caja.MovimientoEntrada && tipo != caja.MovimientoRetiro {
		return caja.Sesion{}, ErrMovimientoInvalido
	}
	if importe == nil || *importe == 0 || !importeValido(*importe) {
		return caja.Sesion{}, ErrImporteInvalido
	}
	return s.mover(a, sesionID, caja.Movimiento{Tipo: tipo, Importe: *importe, Motivo: motivo})
}

// AbrirCajon deja constancia de quién abrió el cajón sin vender y por qué.
func (s *Service) AbrirCajon(a Acceso, sesionID uuid.UUID, motivo string) error {
	_, err := s.mover(a, sesionID, caja.Movimiento{Tipo: caja.MovimientoCajon, Motivo: motivo})
	return err
}

func (s *Service) mover(a Acceso, sesionID uuid.UUID, movimiento caja.Movimiento) (caja.Sesion, error) {
	movimiento.Motivo = strings.TrimSpace(movimiento.Motivo)
	if movimiento.Motivo == "" || len([]rune(movimiento.Motivo)) > 200 {
		return caja.Sesion{}, ErrMotivoRequerido
	}
	movimiento.UsuarioID = a.UsuarioID
	return s.repo.Mover(a, sesionID, movimiento)
}

func (s *Service) Cerrar(a Acceso, sesionID uuid.UUID, contado *domain.Centavos, nota string) (caja.Sesion, error) {
	if contado == nil || !importeValido(*contado) {
		return caja.Sesion{}, ErrImporteInvalido
	}
	var texto *string
	if nota = strings.TrimSpace(nota); nota != "" {
		if len([]rune(nota)) > 300 {
			return caja.Sesion{}, ErrNotaLarga
		}
		texto = &nota
	}
	return s.repo.Cerrar(a, sesionID, *contado, texto)
}

func (s *Service) Cortes(a Acceso, periodo domain.Periodo) ([]caja.Sesion, error) {
	if err := periodo.Validar(); err != nil {
		return nil, err
	}
	return s.repo.Cortes(a, periodo)
}

// ExportarCortes arma el Excel con los cortes del periodo.
func (s *Service) ExportarCortes(a Acceso, periodo domain.Periodo) ([]byte, error) {
	sesiones, err := s.Cortes(a, periodo)
	if err != nil {
		return nil, err
	}
	sucursales, zona, err := s.repo.Lugar(a.NegocioID)
	if err != nil {
		return nil, err
	}
	cortes := make([]Corte, 0, len(sesiones))
	for _, sesion := range sesiones {
		corte := Corte{Sesion: sesion, Sucursal: sucursales[sesion.SucursalID], AbiertaLocal: enHoraLocal(sesion.AbiertaEn, zona)}
		if sesion.CerradaEn != nil {
			corte.CerradaLocal = enHoraLocal(*sesion.CerradaEn, zona)
		}
		cortes = append(cortes, corte)
	}
	return s.exportador.Cortes(cortes)
}

// enHoraLocal conserva la hora de pared: Excel no guarda zona horaria.
func enHoraLocal(t time.Time, zona *time.Location) time.Time {
	l := t.In(zona)
	return time.Date(l.Year(), l.Month(), l.Day(), l.Hour(), l.Minute(), l.Second(), 0, time.UTC)
}
