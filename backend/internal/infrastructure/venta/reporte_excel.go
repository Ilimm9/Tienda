package venta

import (
	ventaapp "tienda/backend/internal/application/venta"
	"tienda/backend/internal/domain"
	ventadomain "tienda/backend/internal/domain/venta"
	"tienda/backend/internal/infrastructure"
)

// Excel genera el .xlsx del reporte de ventas.
type Excel struct{}

var textoForma = map[string]string{ventadomain.PagoEfectivo: "Efectivo", ventadomain.PagoTarjeta: "Tarjeta", ventadomain.PagoTransferencia: "Transferencia"}

func (Excel) Ventas(reporte ventaapp.Reporte, tickets []ventaapp.TicketReporte, conUtilidad bool) ([]byte, error) {
	personas := infrastructure.HojaExcel{Nombre: "Por persona",
		Encabezados: []string{"Persona", "Tickets", "Piezas", "Vendido", "Efectivo", "Tarjeta", "Transferencia", "Ticket promedio", "Cancelaciones", "Kilos", "Litros", "Metros"},
		Anchos:      []float64{30, 10, 10, 14, 14, 14, 15, 16, 14, 10, 10, 10, 14}}
	productos := infrastructure.HojaExcel{Nombre: "Productos por persona",
		Encabezados: []string{"Persona", "Producto", "Cantidad", "Unidad", "Vendido"}, Anchos: []float64{30, 42, 10, 10, 14, 14}}
	ventas := infrastructure.HojaExcel{Nombre: "Tickets",
		Encabezados: []string{"Folio", "Fecha", "Sucursal", "Atendió", "Estado", "Forma de pago", "Piezas", "Total", "Motivo de cancelación"},
		Anchos:      []float64{12, 18, 20, 30, 12, 15, 10, 14, 40, 14}}
	if conUtilidad {
		for _, hoja := range []*infrastructure.HojaExcel{&personas, &productos, &ventas} {
			hoja.Encabezados = append(hoja.Encabezados, "Utilidad")
		}
	}
	fila := func(utilidad *ventadomain.Centavos, celdas ...any) []any {
		if conUtilidad {
			return append(celdas, utilidad)
		}
		return celdas
	}
	for _, p := range reporte.Personas {
		personas.Filas = append(personas.Filas, fila(p.Utilidad, p.Nombre, p.Tickets, p.Piezas, p.Vendido, p.Efectivo, p.Tarjeta, p.Transferencia, p.Promedio, p.Cancelaciones, p.Kilos, p.Litros, p.Metros))
		for _, producto := range p.Productos {
			productos.Filas = append(productos.Filas, fila(producto.Utilidad, p.Nombre, producto.Nombre, producto.Cantidad, domain.SimboloVenta(producto.VentaPor), producto.Vendido))
		}
	}
	for _, t := range tickets {
		estado := "Pagada"
		if t.Estado == ventadomain.EstadoCancelada {
			estado = "Cancelada"
		}
		ventas.Filas = append(ventas.Filas, fila(t.Utilidad, t.Folio, t.Fecha, t.Sucursal, t.Atendio, estado, textoForma[t.FormaPago], t.Piezas, t.Total, t.MotivoCancelacion))
	}
	return infrastructure.LibroExcel(personas, productos, ventas)
}
