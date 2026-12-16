package compra

import (
	"errors"
	"fmt"
	"math"
)

// ValidarTotalDocumento permite omitir el importe solo en compras anteriores.
func ValidarTotalDocumento(documento *float64, total float64, obligatorio bool) error {
	if documento == nil && !obligatorio {
		return nil
	}
	if documento == nil || Money(*documento) <= 0 || math.IsNaN(*documento) || math.IsInf(*documento, 0) {
		return errors.New("El total del ticket es obligatorio y debe ser mayor que 0")
	}
	if diferencia := math.Abs(Money(*documento) - total); diferencia >= 0.005 {
		return fmt.Errorf("La compra no cuadra con el ticket: diferencia $%.2f", diferencia)
	}
	return nil
}

// CalcularImporte conserva la base del ticket aunque el precio unitario no quepa en dos decimales.
func (d *CompraProveedorDetalle) CalcularImporte() error {
	if d.CantidadEmpaques <= 0 || d.TotalPiezas <= 0 || d.Descuento < 0 {
		return errors.New("las cantidades y costos del detalle no son válidos")
	}
	bruto := d.CostoEmpaque * float64(d.CantidadEmpaques)
	if d.ImporteRenglon != nil {
		bruto = Money(*d.ImporteRenglon)
		d.ImporteRenglon = &bruto
		d.CostoEmpaque = bruto / float64(d.CantidadEmpaques)
	}
	if bruto <= 0 || math.IsNaN(bruto) || math.IsInf(bruto, 0) {
		return errors.New("el importe del renglón debe ser mayor que 0")
	}
	if d.Descuento > bruto {
		return errors.New("el descuento supera el costo del detalle")
	}
	base := bruto - d.Descuento
	d.Subtotal = Money(base)
	if d.ImporteRenglon != nil {
		base = d.Subtotal
	}
	d.CostoEmpaque = Money(d.CostoEmpaque)
	unidades := float64(d.TotalPiezas)
	if d.CantidadMilesimas != nil {
		unidades = d.CantidadMilesimas.Stock()
	}
	d.CostoPieza = Money4(base / unidades)
	d.Descuento = Money(d.Descuento)
	return nil
}
