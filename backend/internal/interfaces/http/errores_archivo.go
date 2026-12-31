package http

import (
	"errors"
	"log"
	"net/http"

	archivoapp "tienda/backend/internal/application/archivo"

	"github.com/gin-gonic/gin"
)

// ResponderErrorArchivo traduce los errores de carga. `reintentable` le dice al navegador si vale la pena repetir.
func ResponderErrorArchivo(c *gin.Context, err error) {
	switch {
	case archivoapp.EsRechazo(err):
		c.JSON(http.StatusUnprocessableEntity, gin.H{"codigo": "ARCHIVO_RECHAZADO", "mensaje": EnMayuscula(err.Error()), "reintentable": false})
	case errors.Is(err, archivoapp.ErrNoEncontrado):
		c.JSON(http.StatusNotFound, gin.H{"codigo": "ARCHIVO_NO_ENCONTRADO", "mensaje": EnMayuscula(err.Error()), "reintentable": false})
	case errors.Is(err, archivoapp.ErrNoRecibido):
		c.JSON(http.StatusConflict, gin.H{"codigo": "ARCHIVO_NO_RECIBIDO", "mensaje": EnMayuscula(err.Error()), "reintentable": true})
	case errors.Is(err, archivoapp.ErrDemasiadas):
		c.JSON(http.StatusTooManyRequests, gin.H{"codigo": "DEMASIADAS_CARGAS", "mensaje": EnMayuscula(err.Error()), "reintentable": true})
	case errors.Is(err, archivoapp.ErrNoDisponible):
		log.Printf("archivos: %v", err)
		c.JSON(http.StatusServiceUnavailable, gin.H{"codigo": "ARCHIVOS_NO_DISPONIBLES", "mensaje": "No fue posible conectar con el almacén de archivos. Intenta más tarde.", "reintentable": true})
	default:
		log.Printf("archivos: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"codigo": "ERROR_INTERNO", "mensaje": "No fue posible procesar el archivo.", "reintentable": true})
	}
}

// EnMayuscula inicia el mensaje con mayúscula para mostrarlo.
func EnMayuscula(texto string) string {
	if texto == "" {
		return ""
	}
	letras := []rune(texto)
	if letras[0] >= 'a' && letras[0] <= 'z' {
		letras[0] -= 'a' - 'A'
	}
	return string(letras)
}
