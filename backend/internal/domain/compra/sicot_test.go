package compra

import (
	"encoding/csv"
	"os"
	"strconv"
	"testing"
)

func TestTicketsSICOT(t *testing.T) {
	leer := func(nombre string) [][]string {
		f, err := os.Open("../../../../app_muestra/sicot/datos/csv/SICOT_" + nombre + ".csv")
		if os.IsNotExist(err) {
			t.Skip("CSV locales de SICOT no disponibles")
		}
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close()
		filas, err := csv.NewReader(f).ReadAll()
		if err != nil {
			t.Fatal(err)
		}
		return filas[1:]
	}
	numero := func(valor string) float64 {
		v, err := strconv.ParseFloat(valor, 64)
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
	grupos := map[string][]CompraProveedorDetalle{}
	for _, r := range leer("TICKET_DETALLE") {
		if r[33] == "true" {
			continue
		}
		importe := numero(r[20])
		d := CompraProveedorDetalle{CantidadEmpaques: int(numero(r[15])), TotalPiezas: int(numero(r[19])), ImporteRenglon: &importe, TasaIEPS: numero(r[22])}
		if err := d.CalcularImporte(); err != nil {
			t.Fatalf("ticket %s: %v", r[1], err)
		}
		grupos[r[1]] = append(grupos[r[1]], d)
	}
	capturados, ajustes := 0, 0
	for _, r := range leer("TICKETS") {
		if r[12] != "CAPTURADO" {
			continue
		}
		capturados++
		filas := grupos[r[0]]
		total := numero(r[4])
		calcular := func(ajuste *float64) (float64, float64) {
			if err := CalcularImpuestosRenglon(filas, ImpuestosTicket{}, ajuste); err != nil {
				t.Fatalf("ticket %s: %v", r[0], err)
			}
			suma, ieps := 0.0, 0.0
			for _, d := range filas {
				suma += d.Subtotal + d.IEPS + d.IVA
				ieps += d.IEPS
			}
			return Money(suma), Money(ieps)
		}
		suma, ieps := calcular(nil)
		if suma != total {
			ajuste := Money(ieps + total - suma)
			if ajuste-ieps > 0.101 || ieps-ajuste > 0.101 {
				t.Fatalf("ticket %s excede diez centavos", r[0])
			}
			suma, _ = calcular(&ajuste)
			ajustes++
		}
		if err := ValidarTotalDocumento(&total, suma, true); err != nil {
			t.Errorf("ticket %s: %v", r[0], err)
		}
	}
	if capturados != 210 {
		t.Fatalf("se esperaban 210 tickets, hay %d", capturados)
	}
	t.Logf("%d tickets, %d ajustes de IEPS", capturados, ajustes)
}
