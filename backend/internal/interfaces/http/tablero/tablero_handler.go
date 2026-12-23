package tablero

import (
	"context"
	"errors"
	"net/http"

	tableroapp "tienda/backend/internal/application/tablero"
	negociodomain "tienda/backend/internal/domain/negocio"
	transport "tienda/backend/internal/interfaces/http"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

// AccesoSucursal es el contrato hacia `negocio`.
type AccesoSucursal interface {
	ValidarSucursalActiva(ctx context.Context, usuarioID, negocioID, sucursalID uuid.UUID) error
}

type Permisos interface {
	PermisosEfectivos(ctx context.Context, usuarioID, negocioID uuid.UUID) ([]string, error)
}

// Handler atiende el inicio. Cada ruta exige su permiso y la respuesta omite lo que la persona no puede ver.
type Handler struct {
	service  *tableroapp.Service
	acceso   AccesoSucursal
	permisos Permisos
}

func NewHandler(service *tableroapp.Service, acceso AccesoSucursal, permisos Permisos) *Handler {
	return &Handler{service: service, acceso: acceso, permisos: permisos}
}

type solicitud struct {
	negocioID, usuarioID, sucursalID uuid.UUID
	permisos                         map[string]bool
}

// sesion resuelve negocio, usuario, sucursal y permisos; sin `requerido` responde 403.
func (h *Handler) sesion(c *gin.Context, requerido string) (solicitud, bool) {
	negocioID, err := uuid.Parse(c.Param("negocioId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"mensaje": "El identificador no es válido"})
		return solicitud{}, false
	}
	usuarioID, ok := transport.AuthenticatedUserID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"codigo": "SESION_REQUERIDA", "mensaje": "Sesión requerida"})
		return solicitud{}, false
	}
	codigos, err := h.permisos.PermisosEfectivos(c.Request.Context(), usuarioID, negocioID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"codigo": "ERROR_INTERNO", "mensaje": "No fue posible comprobar tus permisos"})
		return solicitud{}, false
	}
	permisos := make(map[string]bool, len(codigos))
	for _, codigo := range codigos {
		permisos[codigo] = true
	}
	if !permisos[requerido] {
		c.JSON(http.StatusForbidden, gin.H{"codigo": "ACCESO_DENEGADO", "mensaje": "No tienes permiso para realizar esta acción."})
		return solicitud{}, false
	}
	sucursalID, err := uuid.Parse(c.Query("sucursal_id"))
	if err != nil || h.acceso.ValidarSucursalActiva(c.Request.Context(), usuarioID, negocioID, sucursalID) != nil {
		c.JSON(http.StatusNotFound, gin.H{"mensaje": "No fue posible encontrar la sucursal solicitada"})
		return solicitud{}, false
	}
	return solicitud{negocioID: negocioID, usuarioID: usuarioID, sucursalID: sucursalID, permisos: permisos}, true
}

// Administrador pide `ventas.ver`; utilidad, compras, cajas, mermas y costos por validar piden su propio permiso.
func (h *Handler) Administrador(c *gin.Context) {
	s, ok := h.sesion(c, negociodomain.PermisoVentaVer)
	if !ok {
		return
	}
	alcance := tableroapp.Alcance{
		VerCostos: s.permisos[negociodomain.PermisoVentaVerCostos],
		Compras:   s.permisos[negociodomain.PermisoCompraVer],
		Caja:      s.permisos[negociodomain.PermisoCajaAdministrar],
		Mermas:    s.permisos[negociodomain.PermisoInventarioAjustar],
		Precios:   s.permisos[negociodomain.PermisoPrecioVer],
	}
	resultado, err := h.service.Administrador(s.negocioID, s.sucursalID, c.Query("periodo"), alcance)
	responder(c, resultado, err)
}

// ComprasSugeridas pide `compras.ver`; el costo estimado pide además `ventas.ver_costos`.
func (h *Handler) ComprasSugeridas(c *gin.Context) {
	s, ok := h.sesion(c, negociodomain.PermisoCompraVer)
	if !ok {
		return
	}
	resultado, err := h.service.Compras(s.negocioID, s.sucursalID, s.permisos[negociodomain.PermisoVentaVerCostos])
	responder(c, resultado, err)
}

// Vendedor pide `ventas.registrar` y solo lee las ventas de quien tiene la sesión.
func (h *Handler) Vendedor(c *gin.Context) {
	s, ok := h.sesion(c, negociodomain.PermisoVentaRegistrar)
	if !ok {
		return
	}
	resultado, err := h.service.Vendedor(s.negocioID, s.sucursalID, s.usuarioID)
	responder(c, resultado, err)
}

func responder(c *gin.Context, cuerpo any, err error) {
	switch {
	case errors.Is(err, tableroapp.ErrPeriodoInvalido):
		c.JSON(http.StatusBadRequest, gin.H{"codigo": "PERIODO_INVALIDO", "mensaje": "Elige hoy, 7 días o 30 días."})
	case err != nil:
		c.JSON(http.StatusInternalServerError, gin.H{"mensaje": "No fue posible cargar el inicio"})
	default:
		c.JSON(http.StatusOK, cuerpo)
	}
}
