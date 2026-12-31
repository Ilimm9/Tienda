// Package imagen expone el catálogo de imágenes: su administración en plataforma y su uso en productos.
package imagen

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"

	archivoapp "tienda/backend/internal/application/archivo"
	aplicacion "tienda/backend/internal/application/imagen"
	dominio "tienda/backend/internal/domain/imagen"
	transport "tienda/backend/internal/interfaces/http"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

// PlataformaHandler administra el catálogo. Las rutas que modifican exigen ADMIN_CATALOGO.
type PlataformaHandler struct{ service *aplicacion.CatalogoService }

func NewPlataformaHandler(service *aplicacion.CatalogoService) *PlataformaHandler {
	return &PlataformaHandler{service: service}
}

func (h *PlataformaHandler) Carpetas(c *gin.Context) {
	carpetas, err := h.service.Carpetas(c.Request.Context(), false)
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": carpetas, "carga_disponible": h.service.CargaDisponible()})
}

func (h *PlataformaHandler) Listar(c *gin.Context) {
	filtro, ok := filtroDe(c)
	if !ok {
		return
	}
	filtro.Estado, filtro.SinCodigo = c.Query("estado"), c.Query("sin_codigo") == "true"
	pagina, err := h.service.Listar(c.Request.Context(), filtro)
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(http.StatusOK, pagina)
}

func filtroDe(c *gin.Context) (aplicacion.Filtro, bool) {
	filtro := aplicacion.Filtro{Texto: c.Query("q")}
	if letras := []rune(filtro.Texto); len(letras) > 100 {
		filtro.Texto = string(letras[:100])
	}
	filtro.Pagina, _ = strconv.Atoi(c.Query("pagina"))
	filtro.Pagina = min(filtro.Pagina, 100000)
	if texto := c.Query("carpeta_id"); texto != "" {
		carpetaID, err := uuid.Parse(texto)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"codigo": "IDENTIFICADOR_INVALIDO", "mensaje": "La carpeta no es válida"})
			return filtro, false
		}
		filtro.CarpetaID = &carpetaID
	}
	return filtro, true
}

type carpetaInput struct {
	Nombre  *string    `json:"nombre"`
	PadreID *uuid.UUID `json:"padre_id"`
	// mover distingue `padre_id: null` (a la raíz) de no enviarlo.
	mover bool
}

func (i *carpetaInput) UnmarshalJSON(datos []byte) error {
	type plano carpetaInput
	if err := json.Unmarshal(datos, (*plano)(i)); err != nil {
		return err
	}
	var campos map[string]json.RawMessage
	if err := json.Unmarshal(datos, &campos); err != nil {
		return err
	}
	_, i.mover = campos["padre_id"]
	return nil
}

func (h *PlataformaHandler) CrearCarpeta(c *gin.Context) {
	var input carpetaInput
	usuarioID, ok := leer(c, &input)
	if !ok {
		return
	}
	nombre := ""
	if input.Nombre != nil {
		nombre = *input.Nombre
	}
	carpeta, err := h.service.CrearCarpeta(c.Request.Context(), usuarioID, nombre, input.PadreID)
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(http.StatusCreated, carpeta)
}

func (h *PlataformaHandler) CambiarCarpeta(c *gin.Context) {
	id, ok := parametro(c, "carpetaId")
	if !ok {
		return
	}
	var input carpetaInput
	usuarioID, ok := leer(c, &input)
	if !ok {
		return
	}
	carpeta, err := h.service.CambiarCarpeta(c.Request.Context(), usuarioID, id, input.Nombre, input.mover, input.PadreID)
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(http.StatusOK, carpeta)
}

func (h *PlataformaHandler) EliminarCarpeta(c *gin.Context) {
	id, ok := parametro(c, "carpetaId")
	if !ok {
		return
	}
	usuarioID, ok := usuario(c)
	if !ok {
		return
	}
	if err := h.service.EliminarCarpeta(c.Request.Context(), usuarioID, id); err != nil {
		responderError(c, err)
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *PlataformaHandler) Preparar(c *gin.Context) {
	var input struct {
		Imagenes []aplicacion.Preparar `json:"imagenes"`
	}
	usuarioID, ok := leer(c, &input)
	if !ok {
		return
	}
	preparadas, err := h.service.PrepararLote(c.Request.Context(), usuarioID, input.Imagenes)
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"items": preparadas})
}

func (h *PlataformaHandler) Confirmar(c *gin.Context) {
	grupoID, ok := parametro(c, "grupoId")
	if !ok {
		return
	}
	var input struct {
		aplicacion.Datos
		CarpetaID *uuid.UUID `json:"carpeta_id"`
	}
	usuarioID, ok := leer(c, &input)
	if !ok {
		return
	}
	resultado, err := h.service.Confirmar(c.Request.Context(), usuarioID, grupoID, input.CarpetaID, input.Datos)
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(http.StatusOK, resultado)
}

func (h *PlataformaHandler) Editar(c *gin.Context) {
	id, ok := parametro(c, "imagenId")
	if !ok {
		return
	}
	var input struct {
		Descripcion string   `json:"descripcion"`
		Codigos     []string `json:"codigos"`
	}
	usuarioID, ok := leer(c, &input)
	if !ok {
		return
	}
	imagen, err := h.service.Editar(c.Request.Context(), usuarioID, id, input.Descripcion, input.Codigos)
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(http.StatusOK, imagen)
}

func (h *PlataformaHandler) Mover(c *gin.Context) {
	var input struct {
		IDs       []uuid.UUID `json:"ids"`
		CarpetaID *uuid.UUID  `json:"carpeta_id"`
	}
	usuarioID, ok := leer(c, &input)
	if !ok {
		return
	}
	total, err := h.service.Mover(c.Request.Context(), usuarioID, input.IDs, input.CarpetaID)
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"cambiadas": total})
}

func (h *PlataformaHandler) CambiarEstado(c *gin.Context) {
	var input struct {
		IDs    []uuid.UUID `json:"ids"`
		Estado string      `json:"estado"`
	}
	usuarioID, ok := leer(c, &input)
	if !ok {
		return
	}
	total, err := h.service.CambiarEstado(c.Request.Context(), usuarioID, input.IDs, input.Estado)
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"cambiadas": total})
}

func parametro(c *gin.Context, nombre string) (uuid.UUID, bool) {
	id, err := uuid.Parse(c.Param(nombre))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"codigo": "IDENTIFICADOR_INVALIDO", "mensaje": "El identificador no es válido"})
		return uuid.Nil, false
	}
	return id, true
}

func usuario(c *gin.Context) (uuid.UUID, bool) {
	id, ok := transport.AuthenticatedUserID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"codigo": "SESION_REQUERIDA", "mensaje": "Debes iniciar sesión."})
	}
	return id, ok
}

func leer(c *gin.Context, input any) (uuid.UUID, bool) {
	if err := c.ShouldBindJSON(input); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"codigo": "DATOS_INVALIDOS", "mensaje": "Revisa los datos enviados"})
		return uuid.Nil, false
	}
	return usuario(c)
}

func responderError(c *gin.Context, err error) {
	var ocupado dominio.ErrCodigoOcupado
	estado := 0
	switch {
	case errors.As(err, &ocupado), errors.Is(err, dominio.ErrCarpetaRepetida), errors.Is(err, dominio.ErrCarpetaConDatos):
		estado = http.StatusConflict
	case errors.Is(err, dominio.ErrCarpetaNoExiste), errors.Is(err, dominio.ErrImagenNoExiste):
		estado = http.StatusNotFound
	case errors.Is(err, dominio.ErrCarpetaNombre), errors.Is(err, dominio.ErrCarpetaCiclo), errors.Is(err, dominio.ErrCarpetaProfunda), errors.Is(err, dominio.ErrEstadoInvalido),
		errors.Is(err, dominio.ErrNombreBase), errors.Is(err, dominio.ErrCodigoInvalido), errors.Is(err, dominio.ErrDescripcionLarga), errors.Is(err, dominio.ErrSinSeleccion),
		errors.Is(err, dominio.ErrSeleccionExcesiva), errors.Is(err, aplicacion.ErrLote):
		estado = http.StatusBadRequest
	}
	if estado != 0 {
		c.JSON(estado, gin.H{"codigo": "IMAGEN_NO_VALIDA", "mensaje": transport.EnMayuscula(err.Error()), "reintentable": false})
		return
	}
	if archivoapp.EsRechazo(err) || errors.Is(err, archivoapp.ErrNoDisponible) || errors.Is(err, archivoapp.ErrNoEncontrado) || errors.Is(err, archivoapp.ErrNoRecibido) || errors.Is(err, archivoapp.ErrDemasiadas) {
		transport.ResponderErrorArchivo(c, err)
		return
	}
	log.Printf("imágenes: %v", err)
	c.JSON(http.StatusInternalServerError, gin.H{"codigo": "ERROR_INTERNO", "mensaje": "No fue posible completar la operación", "reintentable": true})
}
