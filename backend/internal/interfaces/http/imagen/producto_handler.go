package imagen

import (
	"fmt"
	"net/http"

	archivoapp "tienda/backend/internal/application/archivo"
	aplicacion "tienda/backend/internal/application/imagen"
	archivodominio "tienda/backend/internal/domain/archivo"
	dominio "tienda/backend/internal/domain/imagen"
	transport "tienda/backend/internal/interfaces/http"

	"github.com/gin-gonic/gin"
)

// Disponibilidad dice si el almacén está configurado; las pantallas ocultan la carga si no.
type Disponibilidad interface {
	Disponible(clase archivodominio.Clase) bool
}

// ProductoHandler ofrece a cada negocio el catálogo publicado y sus fotos propias.
type ProductoHandler struct {
	service  *aplicacion.ProductoService
	archivos Disponibilidad
}

func NewProductoHandler(service *aplicacion.ProductoService, archivos Disponibilidad) *ProductoHandler {
	return &ProductoHandler{service: service, archivos: archivos}
}

// Disponibles la puede consultar cualquier miembro del negocio.
func (h *ProductoHandler) Disponibles(c *gin.Context) {
	c.JSON(http.StatusOK, gin.H{"comprobantes": h.archivos.Disponible(archivodominio.ClaseTicket), "imagenes": h.archivos.Disponible(archivodominio.ClaseProducto)})
}

func (h *ProductoHandler) Carpetas(c *gin.Context) {
	carpetas, err := h.service.Catalogo().Carpetas(c.Request.Context(), true)
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": carpetas})
}

func (h *ProductoHandler) Listar(c *gin.Context) {
	filtro, ok := filtroDe(c)
	if !ok {
		return
	}
	pagina, err := h.service.Catalogo().ListarPublicadas(c.Request.Context(), filtro)
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(http.StatusOK, pagina)
}

// PorCodigo responde `imagen: null` cuando no hay sugerencia: no es un error.
func (h *ProductoHandler) PorCodigo(c *gin.Context) {
	codigo := c.Param("codigo")
	if !dominio.CodigoValido(codigo) {
		c.JSON(http.StatusBadRequest, gin.H{"mensaje": "El código debe tener entre 8 y 14 dígitos"})
		return
	}
	sugerida, err := h.service.PorCodigo(c.Request.Context(), codigo)
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"imagen": sugerida})
}

func (h *ProductoHandler) FirmarFoto(c *gin.Context) {
	negocioID, ok := parametro(c, "negocioId")
	if !ok {
		return
	}
	var input struct {
		Archivos []archivoapp.Anuncio `json:"archivos"`
	}
	usuarioID, ok := leer(c, &input)
	if !ok {
		return
	}
	firmas, err := h.service.FirmarFoto(c.Request.Context(), negocioID, usuarioID, input.Archivos)
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"firmas": firmas})
}

func (h *ProductoHandler) ConfirmarFoto(c *gin.Context) {
	negocioID, ok := parametro(c, "negocioId")
	if !ok {
		return
	}
	grupoID, ok := parametro(c, "grupoId")
	if !ok {
		return
	}
	usuarioID, ok := usuario(c)
	if !ok {
		return
	}
	imagen, err := h.service.ConfirmarFoto(c.Request.Context(), negocioID, usuarioID, grupoID)
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(http.StatusOK, imagen)
}

func (h *ProductoHandler) VistaPreviaAsignacion(c *gin.Context) {
	negocioID, ok := parametro(c, "negocioId")
	if !ok {
		return
	}
	vista, err := h.service.VistaPreviaAsignacion(c.Request.Context(), negocioID)
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(http.StatusOK, vista)
}

func (h *ProductoHandler) Asignar(c *gin.Context) {
	negocioID, ok := parametro(c, "negocioId")
	if !ok {
		return
	}
	var input struct {
		Asignaciones []aplicacion.ParAsignado `json:"asignaciones"`
	}
	if _, ok := leer(c, &input); !ok {
		return
	}
	total, err := h.service.Asignar(c.Request.Context(), negocioID, input.Asignaciones)
	if err != nil {
		responderError(c, err)
		return
	}
	if total > 0 {
		descripcion := fmt.Sprintf("%d productos", total)
		if total == 1 {
			descripcion = "1 producto"
		}
		transport.AnotarBitacora(c, transport.Anotacion{Descripcion: descripcion})
	}
	c.JSON(http.StatusOK, gin.H{"asignadas": total})
}
