package precio

import (
	"errors"
	"math"
	"testing"
)

func p(v float64) *float64 { return &v }

func TestSugerir(t *testing.T) {
	pesos, porcentaje := ReglaInicial(), ReglaInicial()
	porcentaje.Conservar = ConservarPorcentaje
	cincuenta, exacto := pesos, pesos
	cincuenta.Redondeo, exacto.Redondeo = RedondeoCincuenta, RedondeoNinguno
	casos := []struct {
		nombre   string
		regla    Regla
		nuevo    float64
		anterior *float64
		precio   float64
		esperado float64
		opcional *float64
	}{
		{"sube, ganancia en pesos", pesos, 15.411, p(14.55), 18, 19, nil},
		{"sube, porcentaje", porcentaje, 15.411, p(14.55), 18, 20, nil},
		{"sube, a 50 centavos", cincuenta, 15.411, p(14.55), 18, 19, nil},
		{"sube, sin redondeo", exacto, 15.411, p(14.55), 18, 18.86, nil},
		{"Corona Mega con el mismo costo", pesos, 41.33, p(41.33), 50, 50, nil},
		{"Corona Mega con porcentaje", porcentaje, 41.33, p(41.33), 50, 50, nil},
		{"mismo costo y precio con centavos", pesos, 14.20, p(14.20), 18.50, 18.50, nil},
		{"diferencia menor a un centavo", porcentaje, 14.2049, p(14.20), 18.50, 18.50, nil},
		{"baja: conserva y ofrece", pesos, 12, p(14), 18, 18, p(16)},
		{"baja: la opción no queda arriba del vigente", pesos, 13.99, p(14), 18, 18, nil},
		{"sin precio", pesos, 10, nil, 0, 13, nil},
		{"sin precio con costo anterior", pesos, 25.0558, p(20), 0, 33, nil},
		{"sin costo anterior", pesos, 12, nil, 15, 15, nil},
		{"costo anterior en cero", pesos, 12, p(0), 15, 15, nil},
	}
	for _, caso := range casos {
		got := caso.regla.Sugerir(caso.nuevo, caso.anterior, caso.precio)
		if got.Precio != caso.esperado || (got.Opcional == nil) != (caso.opcional == nil) || (got.Opcional != nil && *got.Opcional != *caso.opcional) {
			t.Errorf("%s: %+v, opcional %v; esperado %v", caso.nombre, got, got.Opcional, caso.esperado)
		}
	}
	sin := pesos
	sin.MargenInicial = 0.10
	if got := sin.Sugerir(10, nil, 0).Precio; got != 11 {
		t.Errorf("10 más 10 %% = %v; el punto flotante no debe subir un peso", got)
	}
}

func TestMargenEsSobreElCosto(t *testing.T) {
	for _, caso := range []struct{ costo, precio, esperado float64 }{{10, 15, 0.5}, {41.33, 50, 0.2098}, {20, 15, -0.25}, {0, 15, 0}, {0.01, 500, 9999.9999}} {
		if got := Margen(caso.costo, caso.precio); got != caso.esperado {
			t.Errorf("Margen(%v, %v) = %v; esperado %v", caso.costo, caso.precio, got, caso.esperado)
		}
	}
}

func TestReglaValidar(t *testing.T) {
	if err := ReglaInicial().Validar(); err != nil {
		t.Fatal(err)
	}
	for i, cambio := range []func(*Regla){
		func(r *Regla) { r.Conservar = "" },
		func(r *Regla) { r.Redondeo = "DIEZ" },
		func(r *Regla) { r.MargenInicial = -0.1 },
		func(r *Regla) { r.MargenInicial = math.NaN() },
		func(r *Regla) { r.AvisoCosto = -0.1 },
		func(r *Regla) { r.AvisoCosto = 11 },
	} {
		regla := ReglaInicial()
		cambio(&regla)
		if err := regla.Validar(); !errors.Is(err, ErrReglaInvalida) {
			t.Errorf("caso %d: %v", i, err)
		}
	}
}

func TestPideConfirmar(t *testing.T) {
	costo := func(v float64) *float64 { return &v }
	regla := ReglaInicial()
	for _, caso := range []struct {
		nuevo    float64
		anterior *float64
		pide     bool
	}{{11.5, costo(10), true}, {11.49, costo(10), false}, {8.5, costo(10), true}, {8.51, costo(10), false}, {50, nil, false}, {50, costo(0), false}, {10.004, costo(10), false}} {
		if got := regla.PideConfirmar(caso.nuevo, caso.anterior); got != caso.pide {
			t.Errorf("%v: %v", caso.nuevo, got)
		}
	}
	regla.AvisoCosto = 0
	if regla.PideConfirmar(10, costo(10)) || !regla.PideConfirmar(10.01, costo(10)) {
		t.Error("con aviso de 0 % cualquier cambio pide confirmar, pero no el costo igual")
	}
}
