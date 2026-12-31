package compra

import (
	"context"
	"errors"
	"log"
	"net/http"

	archivoapp "tienda/backend/internal/application/archivo"
	compraapp "tienda/backend/internal/application/compra"
	compradomain "tienda/backend/internal/domain/compra"
	transport "tienda/backend/internal/interfaces/http"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

// ConComprobantes activa los tickets digitalizados. Sin él, las compras funcionan igual.
func (h *Handler) ConComprobantes(service *compraapp.ComprobanteService) *Handler {
	h.comprobantes = service
	return h
}

type compraCreada struct {
	compradomain.CompraProveedor
	// ComprobantesSinGuardar avisa que la compra quedó registrada, pero sus archivos no.
	ComprobantesSinGuardar bool `json:"comprobantes_sin_guardar"`
}

// adjuntarAlCapturar nunca hace fallar la compra: ya está guardada.
func (h *Handler) adjuntarAlCapturar(ctx context.Context, negocioID, usuarioID, compraID uuid.UUID, textos []string) bool {
	if len(textos) == 0 {
		return true
	}
	if h.comprobantes == nil {
		return false
	}
	ids := make([]uuid.UUID, 0, len(textos))
	for _, texto := range textos {
		archivoID, err := uuid.Parse(texto)
		if err != nil {
			return false
		}
		ids = append(ids, archivoID)
	}
	if err := h.comprobantes.Adjuntar(ctx, negocioID, usuarioID, compraID, ids); err != nil {
		log.Printf("compra %s guardada sin comprobantes: %v", compraID, err)
		return false
	}
	return true
}

type firmasInput struct {
	Archivos []archivoapp.Anuncio `json:"archivos"`
}

func (h *Handler) firmar(c *gin.Context, negocioID, usuarioID uuid.UUID) {
	var input firmasInput
	if err := c.ShouldBindJSON(&input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"mensaje": "Elige el archivo que quieres subir"})
		return
	}
	firmas, err := h.comprobantes.Firmar(c.Request.Context(), negocioID, usuarioID, input.Archivos)
	if err != nil {
		responderComprobante(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"firmas": firmas})
}

func (h *Handler) negocioYUsuario(c *gin.Context) (uuid.UUID, uuid.UUID, bool) {
	negocioID, ok := id(c, "negocioId")
	if !ok {
		return uuid.Nil, uuid.Nil, false
	}
	usuarioID, ok := transport.AuthenticatedUserID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"mensaje": "Sesión requerida"})
		return uuid.Nil, uuid.Nil, false
	}
	return negocioID, usuarioID, true
}

// FirmarComprobantes sirve durante la captura: la compra todavía no existe.
func (h *Handler) FirmarComprobantes(c *gin.Context) {
	if negocioID, usuarioID, ok := h.negocioYUsuario(c); ok {
		h.firmar(c, negocioID, usuarioID)
	}
}

func (h *Handler) ConfirmarComprobante(c *gin.Context) {
	negocioID, usuarioID, ok := h.negocioYUsuario(c)
	if !ok {
		return
	}
	archivoID, ok := id(c, "archivoId")
	if !ok {
		return
	}
	if err := h.comprobantes.Confirmar(c.Request.Context(), negocioID, usuarioID, archivoID); err != nil {
		responderComprobante(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"id": archivoID})
}

// FirmarParaCompra y las siguientes trabajan sobre una compra registrada y exigen acceso a su sucursal.
func (h *Handler) FirmarParaCompra(c *gin.Context) {
	if negocioID, _, usuarioID, ok := h.compraPermitida(c); ok {
		h.firmar(c, negocioID, usuarioID)
	}
}

// AgregarComprobante comprueba el archivo subido y lo une a la compra.
func (h *Handler) AgregarComprobante(c *gin.Context) {
	negocioID, compraID, usuarioID, ok := h.compraPermitida(c)
	if !ok {
		return
	}
	archivoID, ok := id(c, "archivoId")
	if !ok {
		return
	}
	if err := h.comprobantes.Agregar(c.Request.Context(), negocioID, usuarioID, compraID, archivoID); err != nil {
		responderComprobante(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"id": archivoID})
}

// VerComprobante redirige a una dirección de 5 minutos; así un enlace normal abre el archivo en otra pestaña.
func (h *Handler) VerComprobante(c *gin.Context) {
	negocioID, compraID, _, ok := h.compraPermitida(c)
	if !ok {
		return
	}
	archivoID, ok := id(c, "archivoId")
	if !ok {
		return
	}
	url, err := h.comprobantes.Enlace(c.Request.Context(), negocioID, compraID, archivoID)
	if err != nil {
		responderComprobante(c, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	c.Header("Referrer-Policy", "no-referrer")
	c.Redirect(http.StatusFound, url)
}

func (h *Handler) QuitarComprobante(c *gin.Context) {
	negocioID, compraID, usuarioID, ok := h.compraPermitida(c)
	if !ok {
		return
	}
	archivoID, ok := id(c, "archivoId")
	if !ok {
		return
	}
	if err := h.comprobantes.Quitar(c.Request.Context(), negocioID, usuarioID, compraID, archivoID); err != nil {
		responderComprobante(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

func responderComprobante(c *gin.Context, err error) {
	switch {
	case errors.Is(err, compradomain.ErrComprobanteNoEncontrado):
		c.JSON(http.StatusNotFound, gin.H{"mensaje": "No encontramos el comprobante", "reintentable": false})
	case errors.Is(err, compradomain.ErrDemasiadosComprobantes):
		c.JSON(http.StatusBadRequest, gin.H{"mensaje": "Una compra admite hasta 5 comprobantes", "reintentable": false})
	case errors.Is(err, compradomain.ErrCompraNoActiva):
		c.JSON(http.StatusConflict, gin.H{"mensaje": "Solo se pueden cambiar los comprobantes de una compra activa", "reintentable": false})
	default:
		transport.ResponderErrorArchivo(c, err)
	}
}
