package inventario

import (
	"context"
	"errors"
	"net/http"

	inventarioapp "tienda/backend/internal/application/inventario"
	"tienda/backend/internal/domain"
	inventariodomain "tienda/backend/internal/domain/inventario"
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

// MermaHandler atiende las mermas; la ruta exige `inventario.ajustar`.
type MermaHandler struct {
	service  *inventarioapp.MermaService
	acceso   AccesoSucursal
	permisos Permisos
}

func NewMermaHandler(service *inventarioapp.MermaService, acceso AccesoSucursal, permisos Permisos) *MermaHandler {
	return &MermaHandler{service: service, acceso: acceso, permisos: permisos}
}

func (h *MermaHandler) Registrar(c *gin.Context) {
	productoID, err := uuid.Parse(c.Param("productoId"))
	if err != nil {
		responderError(c, inventariodomain.ErrProducto)
		return
	}
	var input inventarioapp.MermaInput
	if err := c.ShouldBindJSON(&input); err != nil {
		responderError(c, inventariodomain.ErrCantidadInvalida)
		return
	}
	negocioID, usuarioID, ok := h.sesion(c, input.SucursalID)
	if !ok {
		return
	}
	if err := h.service.Registrar(negocioID, productoID, usuarioID, input); err != nil {
		responderError(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

// Listar muestra el dinero perdido solo a quien puede ver costos.
func (h *MermaHandler) Listar(c *gin.Context) {
	sucursalID, _ := uuid.Parse(c.Query("sucursal_id"))
	negocioID, usuarioID, ok := h.sesion(c, sucursalID)
	if !ok {
		return
	}
	permisos, err := h.permisos.PermisosEfectivos(c.Request.Context(), usuarioID, negocioID)
	if err != nil {
		responderError(c, err)
		return
	}
	verCostos := false
	for _, permiso := range permisos {
		verCostos = verCostos || permiso == negociodomain.PermisoPrecioVer || permiso == negociodomain.PermisoVentaVerCostos
	}
	listado, err := h.service.Listar(negocioID, sucursalID, transport.PeriodoDe(c), verCostos)
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(http.StatusOK, listado)
}

func (h *MermaHandler) sesion(c *gin.Context, sucursalID uuid.UUID) (uuid.UUID, uuid.UUID, bool) {
	usuarioID, ok := transport.AuthenticatedUserID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"codigo": "SESION_REQUERIDA", "mensaje": "Sesión requerida"})
		return uuid.Nil, uuid.Nil, false
	}
	negocioID, err := uuid.Parse(c.Param("negocioId"))
	if err != nil || h.acceso.ValidarSucursalActiva(c.Request.Context(), usuarioID, negocioID, sucursalID) != nil {
		c.JSON(http.StatusNotFound, gin.H{"mensaje": "No fue posible encontrar la sucursal solicitada"})
		return uuid.Nil, uuid.Nil, false
	}
	return negocioID, usuarioID, true
}

func responderError(c *gin.Context, err error) {
	var existencia *inventarioapp.ExistenciaInsuficienteError
	switch {
	case errors.As(err, &existencia):
		c.JSON(http.StatusConflict, gin.H{"codigo": "EXISTENCIA_INSUFICIENTE", "mensaje": err.Error(), "disponible": existencia.Disponible})
	case errors.Is(err, inventariodomain.ErrProducto):
		c.JSON(http.StatusNotFound, gin.H{"codigo": "PRODUCTO_NO_ENCONTRADO", "mensaje": err.Error()})
	case errors.Is(err, domain.ErrPeriodoInvalido):
		c.JSON(http.StatusBadRequest, gin.H{"codigo": "PERIODO_INVALIDO", "mensaje": "Elige un periodo válido, de hasta un año"})
	case errors.Is(err, inventariodomain.ErrMotivoInvalido), errors.Is(err, inventariodomain.ErrDetalleRequerido), errors.Is(err, inventariodomain.ErrCantidadInvalida):
		c.JSON(http.StatusBadRequest, gin.H{"codigo": "MERMA_INVALIDA", "mensaje": err.Error()})
	default:
		c.JSON(http.StatusInternalServerError, gin.H{"codigo": "ERROR_INTERNO", "mensaje": "No fue posible completar la merma"})
	}
}
