package precio

import (
	"errors"
	"log"
	"net/http"
	"slices"
	"strconv"

	precioapp "tienda/backend/internal/application/precio"
	transport "tienda/backend/internal/interfaces/http"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

// maxEtiquetas acota cuántas etiquetas se marcan en una petición.
const maxEtiquetas = 5000

// responderValidado distingue lo que cambió con la pantalla abierta de lo que no se puede deshacer.
func responderValidado(c *gin.Context, err error, mensaje string) {
	var impedido *precioapp.ErrNoDeshacer
	switch {
	case errors.As(err, &impedido):
		c.JSON(http.StatusConflict, gin.H{"codigo": "NO_DESHACER", "mensaje": err.Error()})
	case errors.Is(err, precioapp.ErrNoValidado):
		c.JSON(http.StatusConflict, gin.H{"codigo": "NO_VALIDADO", "mensaje": err.Error()})
	case errors.Is(err, precioapp.ErrMotivoDeshacer), errors.Is(err, precioapp.ErrMotivoLargo), errors.Is(err, precioapp.ErrSinEtiquetas):
		c.JSON(http.StatusBadRequest, gin.H{"mensaje": err.Error()})
	default:
		log.Printf("precios validados: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"mensaje": mensaje})
	}
}

// propuestaPermitida lee la ruta y comprueba el acceso a la sucursal de la propuesta.
func (h *Handler) propuestaPermitida(c *gin.Context) (businessID, proposalID, userID uuid.UUID, ok bool) {
	businessID, err := uuid.Parse(c.Param("negocioId"))
	proposalID, proposalErr := uuid.Parse(c.Param("propuestaId"))
	if err != nil || proposalErr != nil {
		c.JSON(http.StatusBadRequest, gin.H{"mensaje": "El identificador no es válido"})
		return
	}
	branchID, err := h.service.BranchOfProposal(businessID, proposalID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"mensaje": "Validación no encontrada"})
		return
	}
	if !h.sucursalPermitida(c, businessID, branchID) {
		return
	}
	userID, ok = transport.AuthenticatedUserID(c)
	return
}

func (h *Handler) RevisarDeshacer(c *gin.Context) {
	businessID, proposalID, _, ok := h.propuestaPermitida(c)
	if !ok {
		return
	}
	previa, err := h.service.RevisarDeshacer(businessID, proposalID)
	if err != nil {
		responderValidado(c, err, "No fue posible revisar la validación")
		return
	}
	c.JSON(http.StatusOK, previa)
}

func (h *Handler) Deshacer(c *gin.Context) {
	businessID, proposalID, userID, ok := h.propuestaPermitida(c)
	if !ok {
		return
	}
	var input struct {
		Motivo string `json:"motivo"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"mensaje": precioapp.ErrMotivoDeshacer.Error()})
		return
	}
	propuesta, err := h.service.Deshacer(businessID, userID, proposalID, input.Motivo)
	if err != nil {
		responderValidado(c, err, "No fue posible deshacer la validación")
		return
	}
	c.JSON(http.StatusOK, propuesta)
}

func (h *Handler) filtroValidados(c *gin.Context) (businessID, branchID uuid.UUID, filtro precioapp.FiltroValidados, ok bool) {
	businessID, err := uuid.Parse(c.Param("negocioId"))
	branchID, branchErr := uuid.Parse(c.Query("sucursal_id"))
	if err != nil || branchErr != nil {
		c.JSON(http.StatusBadRequest, gin.H{"mensaje": "El negocio y la sucursal son obligatorios"})
		return
	}
	if !h.sucursalPermitida(c, businessID, branchID) {
		return
	}
	filtro.FiltroPendientes, ok = filtroPendientes(c)
	filtro.SoloPendientes = c.Query("etiqueta") == "pendiente"
	filtro.Pagina, _ = strconv.Atoi(c.Query("pagina"))
	return
}

func (h *Handler) ListarValidados(c *gin.Context) {
	businessID, branchID, filtro, ok := h.filtroValidados(c)
	if !ok {
		return
	}
	pagina, err := h.service.ListarValidados(businessID, branchID, filtro)
	if err != nil {
		responderValidado(c, err, "No fue posible cargar los costos validados")
		return
	}
	c.JSON(http.StatusOK, pagina)
}

func (h *Handler) ExportarEtiquetas(c *gin.Context) {
	businessID, branchID, filtro, ok := h.filtroValidados(c)
	if !ok {
		return
	}
	archivo, err := h.service.ExportarEtiquetas(businessID, branchID, filtro)
	if err != nil {
		responderValidado(c, err, "No fue posible generar el Excel")
		return
	}
	transport.ResponderExcel(c, "etiquetas", archivo)
}

func (h *Handler) MarcarEtiquetas(c *gin.Context) {
	businessID, err := uuid.Parse(c.Param("negocioId"))
	userID, ok := transport.AuthenticatedUserID(c)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"mensaje": "El identificador no es válido"})
		return
	}
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"mensaje": "Sesión requerida"})
		return
	}
	var input struct {
		Propuestas []uuid.UUID `json:"propuestas"`
		Cambiada   *bool       `json:"cambiada"`
	}
	if err := c.ShouldBindJSON(&input); err != nil || input.Cambiada == nil || len(input.Propuestas) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"mensaje": "Elige al menos una etiqueta"})
		return
	}
	if len(input.Propuestas) > maxEtiquetas {
		c.JSON(http.StatusBadRequest, gin.H{"mensaje": "Son demasiadas etiquetas a la vez; acota las fechas"})
		return
	}
	slices.SortFunc(input.Propuestas, func(a, b uuid.UUID) int { return slices.Compare(a[:], b[:]) })
	propuestas := slices.Compact(input.Propuestas)
	sucursales, err := h.service.BranchesOfProposals(businessID, propuestas)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"mensaje": "Validación no encontrada"})
		return
	}
	for _, sucursal := range sucursales {
		if !h.sucursalPermitida(c, businessID, sucursal) {
			return
		}
	}
	if err := h.service.MarcarEtiquetas(businessID, userID, propuestas, *input.Cambiada); err != nil {
		responderValidado(c, err, "No fue posible guardar las etiquetas")
		return
	}
	c.Status(http.StatusNoContent)
}
