package venta

import "tienda/backend/internal/domain"

// Centavos es el importe exacto común a ventas y caja; ver `domain.Centavos`.
type Centavos = domain.Centavos

var ErrImporteInvalido = domain.ErrImporteInvalido

// ParsePesos convierte "64.50" a centavos sin flotantes.
func ParsePesos(texto string) (Centavos, error) { return domain.ParsePesos(texto) }
