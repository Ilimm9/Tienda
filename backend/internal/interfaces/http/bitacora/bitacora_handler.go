package bitacora

import (
	"context"
	"errors"
	"log"
	"maps"
	"net/http"
	"slices"

	bitacoraapp "tienda/backend/internal/application/bitacora"
	"tienda/backend/internal/domain"
	"tienda/backend/internal/domain/bitacora"
	negociodomain "tienda/backend/internal/domain/negocio"
	transport "tienda/backend/internal/interfaces/http"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

// AccesoSucursal es el contrato hacia `negocio`.
type AccesoSucursal interface {
	SucursalesAccesibles(ctx context.Context, usuarioID, negocioID uuid.UUID) ([]uuid.UUID, error)
}

type Permisos interface {
	PermisosEfectivos(ctx context.Context, usuarioID, negocioID uuid.UUID) ([]string, error)
}

type Handler struct {
	service  *bitacoraapp.Service
	acceso   AccesoSucursal
	permisos Permisos
}

func NewHandler(service *bitacoraapp.Service, acceso AccesoSucursal, permisos Permisos) *Handler {
	return &Handler{service: service, acceso: acceso, permisos: permisos}
}

// Listar exige `bitacora.ver` y solo muestra las sucursales de quien consulta.
func (h *Handler) Listar(c *gin.Context) {
	usuarioID, ok := transport.AuthenticatedUserID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"codigo": "SESION_REQUERIDA", "mensaje": "Sesión requerida"})
		return
	}
	negocioID, err := uuid.Parse(c.Param("negocioId"))
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"codigo": "IDENTIFICADOR_INVALIDO", "mensaje": "El identificador del negocio no es válido"})
		return
	}
	permisos, err := h.permisos.PermisosEfectivos(c.Request.Context(), usuarioID, negocioID)
	if err != nil {
		responderError(c, err)
		return
	}
	if !slices.Contains(permisos, negociodomain.PermisoBitacoraVer) {
		c.JSON(http.StatusForbidden, gin.H{"codigo": "ACCESO_DENEGADO", "mensaje": "No tienes permiso para realizar esta acción."})
		return
	}
	sucursales, err := h.acceso.SucursalesAccesibles(c.Request.Context(), usuarioID, negocioID)
	if err != nil {
		responderError(c, err)
		return
	}
	filtro := bitacoraapp.Filtro{Sucursales: sucursales, Generales: true, Grupo: c.Query("grupo"), Revisar: c.Query("revisar") == "true",
		VerCostos: slices.Contains(permisos, negociodomain.PermisoPrecioVer) || slices.Contains(permisos, negociodomain.PermisoVentaVerCostos),
		Periodo:   transport.PeriodoDe(c), Cursor: c.Query("cursor")}
	if texto := c.Query("sucursal_id"); texto != "" {
		sucursalID, err := uuid.Parse(texto)
		if err != nil || !slices.Contains(sucursales, sucursalID) {
			c.JSON(http.StatusNotFound, gin.H{"mensaje": "No fue posible encontrar la sucursal solicitada"})
			return
		}
		filtro.Sucursales, filtro.Generales = []uuid.UUID{sucursalID}, false
	}
	if texto := c.Query("usuario_id"); texto != "" {
		persona, err := uuid.Parse(texto)
		if err != nil {
			responderError(c, bitacoraapp.ErrFiltroInvalido)
			return
		}
		filtro.UsuarioID = &persona
	}
	listado, err := h.service.Listar(negocioID, filtro)
	if err != nil {
		responderError(c, err)
		return
	}
	c.JSON(http.StatusOK, listado)
}

func responderError(c *gin.Context, err error) {
	switch {
	case errors.Is(err, domain.ErrPeriodoInvalido):
		c.JSON(http.StatusBadRequest, gin.H{"codigo": "PERIODO_INVALIDO", "mensaje": "Elige un periodo válido, de hasta un año"})
	case errors.Is(err, bitacoraapp.ErrFiltroInvalido):
		c.JSON(http.StatusBadRequest, gin.H{"codigo": "FILTRO_INVALIDO", "mensaje": "El filtro de la bitácora no es válido"})
	default:
		log.Printf("bitácora: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"codigo": "ERROR_INTERNO", "mensaje": "No fue posible cargar la bitácora"})
	}
}

// Registra guarda la acción cuando la ruta termina bien. `param` es el parámetro con el identificador; vacío en altas,
// donde el handler usa transport.AnotarBitacora. Un cambio que no modificó nada no se registra.
// Si la bitácora falla, la operación ya hecha se conserva y el error queda en el log.
func (h *Handler) Registra(accion string, entidad bitacora.Entidad, param string) gin.HandlerFunc {
	return func(c *gin.Context) {
		negocioID, errNegocio := uuid.Parse(c.Param("negocioId"))
		usuarioID, conSesion := transport.AuthenticatedUserID(c)
		if errNegocio != nil || !conSesion {
			c.Next()
			return
		}
		var entidadID *uuid.UUID
		var antes *bitacora.Foto
		if id, err := uuid.Parse(c.Param(param)); param != "" && err == nil {
			entidadID, antes = &id, h.foto(accion, entidad, negocioID, id)
		}

		c.Next()

		if estado := c.Writer.Status(); c.IsAborted() || estado < 200 || estado > 299 {
			return
		}
		anotacion, anotada := transport.AnotacionDe(c)
		if entidadID == nil {
			entidadID = anotacion.EntidadID
		}
		var despues *bitacora.Foto
		if entidadID != nil {
			despues = h.foto(accion, entidad, negocioID, *entidadID)
		}
		if !anotada && antes != nil && despues != nil && antes.Contacto == despues.Contacto && maps.Equal(antes.Campos, despues.Campos) {
			return
		}
		descripcion := anotacion.Descripcion
		switch {
		case descripcion != "":
		case despues != nil:
			descripcion = despues.Nombre
		case antes != nil:
			descripcion = antes.Nombre
		default:
			return
		}
		evento := bitacora.Evento{NegocioID: negocioID, SucursalID: anotacion.SucursalID, UsuarioID: usuarioID, Accion: accion, EntidadID: entidadID, Descripcion: descripcion}
		if entidad == bitacora.EntidadReglaPrecios {
			evento.SucursalID = entidadID
		}
		if err := h.service.Registrar(evento, antes, despues); err != nil {
			log.Printf("bitácora: no se registró %s: %v", accion, err)
		}
	}
}

func (h *Handler) foto(accion string, entidad bitacora.Entidad, negocioID, id uuid.UUID) *bitacora.Foto {
	foto, err := h.service.Foto(entidad, negocioID, id)
	if err != nil {
		log.Printf("bitácora: no se pudo leer %s para %s: %v", entidad, accion, err)
		return nil
	}
	return foto
}
