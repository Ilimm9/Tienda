package venta

import (
	"errors"
	"net/http"

	ventaapp "tienda/backend/internal/application/venta"
	"tienda/backend/internal/domain"
	negociodomain "tienda/backend/internal/domain/negocio"
	transport "tienda/backend/internal/interfaces/http"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type ReporteHandler struct {
	*Handler
	reportes *ventaapp.ReporteService
}

func NewReporteHandler(handler *Handler, reportes *ventaapp.ReporteService) *ReporteHandler {
	return &ReporteHandler{Handler: handler, reportes: reportes}
}

// Reporte muestra lo vendido por cada persona; la ruta exige `ventas.ver`.
func (h *ReporteHandler) Reporte(c *gin.Context) {
	negocioID, sucursales, verCostos, ok := h.filtro(c)
	if !ok {
		return
	}
	reporte, err := h.reportes.Obtener(negocioID, sucursales, transport.PeriodoDe(c), verCostos)
	if err != nil {
		responderReporte(c, err)
		return
	}
	c.JSON(http.StatusOK, reporte)
}

func (h *ReporteHandler) Exportar(c *gin.Context) {
	negocioID, sucursales, verCostos, ok := h.filtro(c)
	if !ok {
		return
	}
	archivo, err := h.reportes.Exportar(negocioID, sucursales, transport.PeriodoDe(c), verCostos)
	if err != nil {
		responderReporte(c, err)
		return
	}
	transport.ResponderExcel(c, "ventas", archivo)
}

func (h *ReporteHandler) filtro(c *gin.Context) (uuid.UUID, []uuid.UUID, bool, bool) {
	negocioID, usuarioID, permisos, ok := h.sesion(c)
	if !ok {
		return uuid.Nil, nil, false, false
	}
	if !permisos[negociodomain.PermisoVentaVer] {
		c.JSON(http.StatusForbidden, gin.H{"codigo": "ACCESO_DENEGADO", "mensaje": "No tienes permiso para realizar esta acción."})
		return uuid.Nil, nil, false, false
	}
	sucursales, _, ok := h.alcance(c, negocioID, usuarioID, permisos)
	if !ok {
		return uuid.Nil, nil, false, false
	}
	if texto := c.Query("sucursal_id"); texto != "" {
		sucursalID, err := uuid.Parse(texto)
		if err != nil || !contiene(sucursales, sucursalID) {
			c.JSON(http.StatusNotFound, gin.H{"mensaje": "No fue posible encontrar la sucursal solicitada"})
			return uuid.Nil, nil, false, false
		}
		sucursales = []uuid.UUID{sucursalID}
	}
	return negocioID, sucursales, permisos[negociodomain.PermisoVentaVerCostos], true
}

func responderReporte(c *gin.Context, err error) {
	if errors.Is(err, domain.ErrPeriodoInvalido) {
		c.JSON(http.StatusBadRequest, gin.H{"codigo": "PERIODO_INVALIDO", "mensaje": "Elige un periodo válido, de hasta un año"})
		return
	}
	c.JSON(http.StatusInternalServerError, gin.H{"codigo": "ERROR_INTERNO", "mensaje": "No fue posible preparar el reporte"})
}
