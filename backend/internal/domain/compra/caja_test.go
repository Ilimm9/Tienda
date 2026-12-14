package compra

import "testing"

func TestRepartirCaja(t *testing.T) {
	f := FamiliaCaja{Atributos: []string{"Sabor"}, Activas: map[string][]Atributo{"a": {{"Sabor", "Limón"}}, "b": {{"Sabor", "Coco"}}, "c": {{"Sabor", "Uva"}}}}
	for _, tc := range []struct {
		n        int
		importe  float64
		piezas   []int
		esperado []float64
	}{
		{24, 240, []int{10, 8, 6}, []float64{100, 80, 60}}, {3, 100, []int{1, 1, 1}, []float64{33.33, 33.33, 33.34}},
	} {
		partes, err := RepartirCaja(CompraProveedorDetalle{CantidadEmpaques: 1, PiezasPorEmpaque: tc.n, Subtotal: tc.importe}, f, []Reparto{{"a", tc.piezas[0], nil}, {"b", tc.piezas[1], nil}, {"c", tc.piezas[2], nil}, {"otra", 0, nil}})
		if err != nil || len(partes) != 3 {
			t.Fatalf("partes: %v %v", partes, err)
		}
		for i, p := range partes {
			if p.Subtotal != tc.esperado[i] || p.CostoPieza != Money4(p.Subtotal/float64(p.Piezas)) {
				t.Errorf("parte %d: %+v", i, p)
			}
		}
	}
	nueva := func(valor string) *VarianteNueva { return &VarianteNueva{Atributos: []Atributo{{"Sabor", valor}}} }
	for nombre, reparto := range map[string][]Reparto{
		"otra familia": {{"x", 2, nil}}, "repetida": {{"a", 1, nil}, {"a", 1, nil}}, "faltan": {{"b", 1, nil}}, "sobran": {{"c", 3, nil}},
		"incompleta": {{"", 2, nueva(" ")}}, "sin atributos": {{"", 2, &VarianteNueva{}}}, "duplicada": {{"", 2, nueva(" LIMON ")}},
		"dos nuevas": {{"", 1, nueva("Mango")}, {"", 1, nueva("mango")}},
	} {
		t.Run(nombre, func(t *testing.T) {
			if _, err := RepartirCaja(CompraProveedorDetalle{CantidadEmpaques: 1, PiezasPorEmpaque: 2, Subtotal: 10}, f, reparto); err == nil {
				t.Error("aceptó reparto incorrecto")
			}
		})
	}
}

func TestCajaConIncidenciasOCodigosInvalidos(t *testing.T) {
	caja := CompraProveedorDetalle{CantidadEmpaques: 1, PiezasPorEmpaque: 2, Subtotal: 10}
	familia := FamiliaCaja{Atributos: []string{"Sabor", "Tamaño"}, Activas: map[string][]Atributo{"a": {{"Sabor", "Coco"}, {"Tamaño", "Mini"}}}, CodigosOcupados: map[string]bool{"12345678": true}}
	codigo := "00000001"
	sabor := &VarianteNueva{Atributos: []Atributo{{"Tamaño", "Mini"}, {"Sabor", "Mango"}}, CodigoBarras: &codigo}
	reparto := []Reparto{{ProductoNegocioID: "a", Piezas: 1}, {Piezas: 1, VarianteNueva: sabor}}
	if _, err := RepartirCaja(caja, familia, reparto); err != nil {
		t.Fatal(err)
	}
	for _, invalido := range []string{"12345678", "1234567", "123456789012345", "0000000a"} {
		codigo = invalido
		if _, err := RepartirCaja(caja, familia, reparto); err == nil {
			t.Errorf("aceptó código %s", codigo)
		}
	}
	codigo = "00000001"
	caja.PiezasDanadas = 1
	if _, err := RepartirCaja(caja, familia, reparto); err == nil {
		t.Error("aceptó dañadas")
	}
	caja.PiezasDanadas = 0
	caja.PiezasFaltantes = 1
	if _, err := RepartirCaja(caja, familia, reparto); err == nil {
		t.Error("aceptó faltantes")
	}
	caja.PiezasFaltantes = 0
	sabor.Atributos[0].Nombre = "Sabor"
	if _, err := RepartirCaja(caja, familia, reparto); err == nil {
		t.Error("aceptó atributos repetidos")
	}
}
