package compra

import "testing"

func TestValidarDocumento(t *testing.T) {
	for _, caso := range []struct {
		tipo, folio, esperado string
		falla                 bool
	}{
		{DocumentoTicket, " A1 ", "A1", false},
		{DocumentoFactura, "F-9", "F-9", false},
		{DocumentoTicket, "  ", "", true},
		{DocumentoSinComprobante, "", "", false},
		{DocumentoSinComprobante, "INVENTADO", "", false},
		{"NOTA", "A1", "", true},
	} {
		folio, err := ValidarDocumento(caso.tipo, caso.folio)
		if folio != caso.esperado || (err != nil) != caso.falla {
			t.Errorf("%s %q = %q, %v", caso.tipo, caso.folio, folio, err)
		}
	}
	if nombre := NombreDocumento(DocumentoSinComprobante, FormatoFolioInterno(12)); nombre != "SIN COMPROBANTE SC-000012" {
		t.Errorf("nombre = %q", nombre)
	}
}
