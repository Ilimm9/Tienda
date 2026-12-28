package compra

import "testing"

func TestCostoFinalPorRenglonMixto(t *testing.T) {
	detalles := []CompraProveedorDetalle{
		{Subtotal: 240, PiezasBuenas: 12, TasaIEPS: 0.08, TasaIVA: 0.16},
		{Subtotal: 264, PiezasBuenas: 12, TasaIEPS: 0, TasaIVA: 0},
	}
	if err := CalcularImpuestosRenglon(detalles, ImpuestosTicket{}, nil); err != nil {
		t.Fatal(err)
	}
	if detalles[0].IEPS != 19.2 || detalles[0].IVA != 41.47 {
		t.Fatalf("impuestos gomilocas: %+v", detalles[0])
	}
	compra := CompraProveedor{Subtotal: 504, Impuestos: 60.67}
	if got := CostoFinal(compra, detalles[0]); got != 25.0558 {
		t.Fatalf("costo gomilocas = %v", got)
	}
	if got := CostoFinal(compra, detalles[1]); got != 22 {
		t.Fatalf("costo leche = %v", got)
	}
}

func TestCostoFinalCompraAnteriorProrratea(t *testing.T) {
	compra := CompraProveedor{Subtotal: 504, Impuestos: 60.67}
	leche := CompraProveedorDetalle{Subtotal: 264, PiezasBuenas: 12}
	// (264 + 60.67 × 264 / 504) / 12 = 24.6483
	if got := CostoFinal(compra, leche); got != 24.6483 {
		t.Fatalf("costo prorrateado = %v", got)
	}
}

func TestAjusteIEPSSoloRenglonesConIEPSYCuadra(t *testing.T) {
	detalles := []CompraProveedorDetalle{
		{Subtotal: 100, PiezasBuenas: 1, TasaIEPS: 0.08, TasaIVA: 0.16},
		{Subtotal: 500, PiezasBuenas: 1, TasaIVA: 0.16},
		{Subtotal: 200, PiezasBuenas: 1, TasaIEPS: 0.08},
	}
	ajustado := 25.01
	if err := CalcularImpuestosRenglon(detalles, ImpuestosTicket{}, &ajustado); err != nil {
		t.Fatal(err)
	}
	if detalles[1].IEPS != 0 {
		t.Fatalf("el renglón sin IEPS recibió ajuste: %v", detalles[1].IEPS)
	}
	suma := Money(detalles[0].IEPS + detalles[1].IEPS + detalles[2].IEPS)
	if suma != 25.01 {
		t.Fatalf("la suma no cuadra: %v (%+v)", suma, detalles)
	}
	if detalles[0].IEPS != 8.34 || detalles[2].IEPS != 16.67 {
		t.Fatalf("reparto inesperado: %v %v", detalles[0].IEPS, detalles[2].IEPS)
	}
}

func TestAjusteIEPSSinRenglonesConIEPSFalla(t *testing.T) {
	detalles := []CompraProveedorDetalle{{Subtotal: 100, PiezasBuenas: 1}}
	ajustado := 5.0
	if err := CalcularImpuestosRenglon(detalles, ImpuestosTicket{}, &ajustado); err == nil {
		t.Fatal("se esperaba error")
	}
	negativo := -1.0
	if err := CalcularImpuestosRenglon(detalles, ImpuestosTicket{}, &negativo); err == nil {
		t.Fatal("se esperaba error por negativo")
	}
}

func TestTasaValida(t *testing.T) {
	if !TasaValida(ImpuestoIEPS, 0.265) || TasaValida(ImpuestoIVA, 0.08) || !TasaValida(ImpuestoIVA, 0) {
		t.Fatal("catálogo de tasas inesperado")
	}
}

func TestImpuestosIncluidosYAparte(t *testing.T) {
	casos := []struct {
		nombre             string
		ticket             ImpuestosTicket
		importe, tIEPS     float64
		tIVA               float64
		piezas             int
		ieps, iva, sumados float64
		costo              float64
	}{
		{"Mondelez: IVA incluido", ImpuestosTicket{IVAIncluido: true}, 87, 0, .16, 1, 0, 12, 0, 87},
		{"Barcel: IEPS aparte", ImpuestosTicket{IVAIncluido: true}, 142.69, .08, 0, 10, 11.42, 0, 11.42, 15.411},
		{"IVA incluido e IEPS aparte", ImpuestosTicket{IVAIncluido: true}, 116, .08, .16, 1, 9.28, 16, 9.28, 125.28},
		{"ambos incluidos", ImpuestosTicket{IVAIncluido: true, IEPSIncluido: true}, 125.28, .08, .16, 1, 8, 17.28, 0, 125.28},
		{"IEPS incluido e IVA aparte", ImpuestosTicket{IEPSIncluido: true}, 108, .08, .16, 1, 8, 17.28, 17.28, 125.28},
		{"ambos aparte, como las compras guardadas", ImpuestosTicket{}, 100, .08, .16, 1, 8, 17.28, 25.28, 125.28},
	}
	for _, c := range casos {
		filas := []CompraProveedorDetalle{{Subtotal: c.importe, TasaIEPS: c.tIEPS, TasaIVA: c.tIVA, PiezasBuenas: c.piezas}}
		if err := CalcularImpuestosRenglon(filas, c.ticket, nil); err != nil {
			t.Fatal(err)
		}
		compra := CompraProveedor{IVAIncluido: c.ticket.IVAIncluido, IEPSIncluido: c.ticket.IEPSIncluido}
		if d := filas[0]; d.IEPS != c.ieps || d.IVA != c.iva || Money(c.ticket.Sumados(d)) != c.sumados || CostoFinal(compra, d) != c.costo {
			t.Errorf("%s: IEPS %v, IVA %v, sumados %v, costo %v", c.nombre, d.IEPS, d.IVA, c.ticket.Sumados(d), CostoFinal(compra, d))
		}
	}
	ajuste := 5.0
	if err := CalcularImpuestosRenglon([]CompraProveedorDetalle{{Subtotal: 100, TasaIEPS: .08}}, ImpuestosTicket{IEPSIncluido: true}, &ajuste); err == nil {
		t.Error("el IEPS incluido no se ajusta")
	}
}
