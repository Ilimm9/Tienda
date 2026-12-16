package domain

import (
	"encoding/json"
	"testing"
)

func TestCantidad(t *testing.T) {
	for texto, esperado := range map[string]Cantidad{"2": 2000, "0.35": 350, "0.350": 350, "48.5": 48500, "0.001": 1} {
		valor, err := ParseCantidad(texto)
		if err != nil || valor != esperado {
			t.Fatalf("%s: %d, %v", texto, valor, err)
		}
	}
	for _, texto := range []string{"", ".5", "1.", "0.3505", "1e3", "1,5", "NaN"} {
		if _, err := ParseCantidad(texto); err == nil {
			t.Fatalf("debía rechazar %q", texto)
		}
	}
	importes := []struct {
		cantidad Cantidad
		precio   Centavos
		importe  Centavos
	}{{350, 3200, 1120}, {333, 1000, 333}, {1, 500, 1}, {1, 499, 0}, {2000, 1850, 3700}, {1255, 1990, 2497}}
	for _, caso := range importes {
		if importe := caso.cantidad.Importe(caso.precio); importe != caso.importe {
			t.Fatalf("%d × %d = %d, se esperaba %d", caso.cantidad, caso.precio, importe, caso.importe)
		}
	}
	if Cantidad(350).Texto(VentaPorKilo) != "0.350 kg" || Cantidad(3000).Texto(VentaPorPieza) != "3 pz" {
		t.Fatal("texto incorrecto")
	}
	datos, _ := json.Marshal([]Cantidad{2000, 350, 100000})
	if string(datos) != "[2,0.35,100]" {
		t.Fatalf("JSON: %s", datos)
	}
	// 0.1 + 0.2 en flotante no debe dejar residuos en el stock.
	if (CantidadDeStock(0.1 + 0.2)).Stock() != 0.3 {
		t.Fatal("el stock conserva residuos")
	}
}
