package domain

import (
	"errors"
	"time"
)

// ErrPeriodoInvalido cubre nombres desconocidos, fechas mal escritas y rangos al revés o mayores a un año.
var ErrPeriodoInvalido = errors.New("el periodo no es válido")

const formatoFecha = "2006-01-02"

// Periodo es `hoy`, `semana` o `mes`, o un rango de fechas AAAA-MM-DD (ambas incluidas), siempre en el calendario del negocio.
type Periodo struct {
	Nombre string
	Desde  string
	Hasta  string
}

func (p Periodo) Validar() error {
	switch p.Nombre {
	case "hoy", "semana", "mes":
		return nil
	case "":
	default:
		return ErrPeriodoInvalido
	}
	desde, err := time.Parse(formatoFecha, p.Desde)
	if err != nil {
		return ErrPeriodoInvalido
	}
	hasta, err := time.Parse(formatoFecha, p.Hasta)
	if err != nil || hasta.Before(desde) || hasta.Sub(desde) > 366*24*time.Hour {
		return ErrPeriodoInvalido
	}
	return nil
}
