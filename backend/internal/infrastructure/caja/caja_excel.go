package caja

import (
	cajaapp "tienda/backend/internal/application/caja"
	"tienda/backend/internal/infrastructure"
)

// Excel genera el .xlsx de cortes.
type Excel struct{}

func (Excel) Cortes(cortes []cajaapp.Corte) ([]byte, error) {
	hoja := infrastructure.HojaExcel{Nombre: "Cortes de caja",
		Encabezados: []string{"Sucursal", "Caja", "Abrió", "Abierta", "Cerró", "Cerrada", "Fondo", "Ventas en efectivo", "Entradas", "Salidas", "Debería haber", "Contado", "Diferencia", "Nota"},
		Anchos:      []float64{20, 14, 24, 18, 24, 18, 13, 18, 13, 13, 15, 13, 13, 40}}
	for _, c := range cortes {
		nota := ""
		if c.Nota != nil {
			nota = *c.Nota
		}
		hoja.Filas = append(hoja.Filas, []any{c.Sucursal, c.Caja, c.AbiertaPor, c.AbiertaLocal, c.CerradaPor, c.CerradaLocal,
			c.Fondo, c.VentasEfectivo, c.Entradas, c.Salidas, c.Esperado, c.Contado, c.Diferencia, nota})
	}
	return infrastructure.LibroExcel(hoja)
}
