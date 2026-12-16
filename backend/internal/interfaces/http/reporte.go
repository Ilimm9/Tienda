package http

import (
	"net/http"
	"time"

	"tienda/backend/internal/domain"

	"github.com/gin-gonic/gin"
)

// PeriodoDe lee `periodo` o `desde` y `hasta` (AAAA-MM-DD); la aplicación los valida.
func PeriodoDe(c *gin.Context) domain.Periodo {
	return domain.Periodo{Nombre: c.Query("periodo"), Desde: c.Query("desde"), Hasta: c.Query("hasta")}
}

// ResponderExcel envía el archivo como descarga con la fecha en el nombre.
func ResponderExcel(c *gin.Context, nombre string, archivo []byte) {
	c.Header("Content-Disposition", `attachment; filename="`+nombre+"-"+time.Now().Format("2006-01-02")+`.xlsx"`)
	c.Data(http.StatusOK, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", archivo)
}
