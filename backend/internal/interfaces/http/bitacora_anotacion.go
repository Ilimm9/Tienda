package http

import (
	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

const anotacionBitacora = "anotacion_bitacora"

// Anotacion dice a la bitácora qué se creó cuando la ruta no trae su identificador.
type Anotacion struct {
	EntidadID   *uuid.UUID
	SucursalID  *uuid.UUID
	Descripcion string
}

func AnotarBitacora(c *gin.Context, anotacion Anotacion) { c.Set(anotacionBitacora, anotacion) }

func AnotacionDe(c *gin.Context) (Anotacion, bool) {
	valor, _ := c.Get(anotacionBitacora)
	anotacion, ok := valor.(Anotacion)
	return anotacion, ok
}
