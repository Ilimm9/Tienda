package caja

import (
	"testing"

	"tienda/backend/internal/domain"
)

func TestEsperadoYDiferencia(t *testing.T) {
	// Fondo $500, ventas en efectivo $2,300 y retiro de $1,000: debería haber $1,800.
	for contado, diferencia := range map[int64]int64{178000: -2000, 180000: 0, 180550: 550} {
		s := Sesion{Fondo: 50000, VentasEfectivo: 230000, Salidas: 100000}
		s.Contar(domain.Centavos(contado))
		if s.Esperado != 180000 || int64(*s.Diferencia) != diferencia {
			t.Fatalf("contado %d: esperado %d diferencia %d", contado, s.Esperado, *s.Diferencia)
		}
	}
	s := Sesion{Fondo: 50000, Entradas: 20000}
	if s.CalcularEsperado(); s.Esperado != 70000 {
		t.Fatalf("una entrada suma: %d", s.Esperado)
	}
}
