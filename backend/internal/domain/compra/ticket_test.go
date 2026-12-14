package compra

import "testing"

func TestValidarTotalDocumento(t *testing.T) {
	for _, tc := range []struct {
		valor float64
		ok    bool
	}{{100, true}, {100.01, false}, {99.99, false}, {0, false}, {-1, false}} {
		if err := ValidarTotalDocumento(&tc.valor, 100, true); (err == nil) != tc.ok {
			t.Errorf("total %.2f: %v", tc.valor, err)
		}
	}
	if ValidarTotalDocumento(nil, 100, true) == nil || ValidarTotalDocumento(nil, 100, false) != nil {
		t.Fatal("solo la compra anterior puede omitir el total")
	}
}
func TestImportePanTostado(t *testing.T) {
	importe := 1220.0
	d := CompraProveedorDetalle{CantidadEmpaques: 42, TotalPiezas: 42, ImporteRenglon: &importe}
	if err := d.CalcularImporte(); err != nil || d.Subtotal != 1220 || d.CostoPieza != 29.0476 || d.CostoEmpaque != 29.05 {
		t.Fatalf("Pan Tostado: %+v %v", d, err)
	}
	d.Descuento = 20
	if err := d.CalcularImporte(); err != nil || d.Subtotal != 1200 {
		t.Fatalf("descuento: %v, %v", d.Subtotal, err)
	}
}
