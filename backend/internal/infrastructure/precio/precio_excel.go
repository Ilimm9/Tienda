package precio

import (
	precioapp "tienda/backend/internal/application/precio"
	"tienda/backend/internal/infrastructure"
)

// Excel genera el .xlsx para cambiar las etiquetas del anaquel.
type Excel struct{}

// Etiquetas lleva el precio de hoy: es el que debe decir la etiqueta aunque haya cambiado después de validar.
func (Excel) Etiquetas(items []precioapp.Validado) ([]byte, error) {
	hoja := infrastructure.HojaExcel{Nombre: "Etiquetas", Encabezados: []string{"Código", "Producto", "Precio anterior", "Precio nuevo"}, Anchos: []float64{20, 46, 16, 16}}
	for _, item := range items {
		hoja.Filas = append(hoja.Filas, []any{item.Codigo, item.Producto, precioapp.ACentavos(item.PrecioAnterior), precioapp.ACentavos(&item.PrecioVigente)})
	}
	return infrastructure.LibroExcel(hoja)
}
