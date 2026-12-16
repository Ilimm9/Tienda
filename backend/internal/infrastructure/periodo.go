package infrastructure

import (
	"time"

	"tienda/backend/internal/domain"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// ZonaNegocio es la zona horaria del negocio (`n` = negocios) para hablar de «hoy» en su calendario.
const ZonaNegocio = `COALESCE(NULLIF(n.zona_horaria, ''), 'America/Mexico_City')`

var unidadesPeriodo = map[string]string{"hoy": "day", "semana": "week", "mes": "month"}

// LimitesPeriodo convierte el periodo a instantes [desde, hasta) en la zona horaria del negocio.
func LimitesPeriodo(db *gorm.DB, negocioID uuid.UUID, periodo domain.Periodo) (time.Time, time.Time, error) {
	var limites struct{ Desde, Hasta time.Time }
	if err := periodo.Validar(); err != nil {
		return limites.Desde, limites.Hasta, err
	}
	if unidad, ok := unidadesPeriodo[periodo.Nombre]; ok {
		// La semana de PostgreSQL empieza el lunes, como el calendario en México.
		err := db.Raw(`SELECT date_trunc(@unidad, now() AT TIME ZONE `+ZonaNegocio+`) AT TIME ZONE `+ZonaNegocio+` AS desde,
			(date_trunc(@unidad, now() AT TIME ZONE `+ZonaNegocio+`) + ('1 ' || @unidad)::interval) AT TIME ZONE `+ZonaNegocio+` AS hasta
			FROM negocios n WHERE n.id = @negocio`, map[string]any{"unidad": unidad, "negocio": negocioID}).Scan(&limites).Error
		return limites.Desde, limites.Hasta, err
	}
	err := db.Raw(`SELECT CAST(@desde AS timestamp) AT TIME ZONE `+ZonaNegocio+` AS desde,
		(CAST(@hasta AS timestamp) + interval '1 day') AT TIME ZONE `+ZonaNegocio+` AS hasta
		FROM negocios n WHERE n.id = @negocio`, map[string]any{"desde": periodo.Desde, "hasta": periodo.Hasta, "negocio": negocioID}).Scan(&limites).Error
	return limites.Desde, limites.Hasta, err
}
