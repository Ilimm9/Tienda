// Package inventario reúne las salidas de mercancía que no son ventas.
package inventario

import (
	"errors"
	"strings"
)

// MovimientoMerma es el tipo con que se guarda en `movimientos_inventario`.
// Su `referencia` lleva la forma de venta de ese momento (PIEZA, KILO, LITRO o METRO).
const MovimientoMerma = "MERMA"

const maxDetalle = 300

var (
	ErrMotivoInvalido   = errors.New("elige el motivo de la merma")
	ErrDetalleRequerido = errors.New("explica el motivo de la merma, hasta 300 caracteres")
	ErrCantidadInvalida = errors.New("escribe una cantidad mayor a 0; los productos por pieza no llevan decimales")
	ErrProducto         = errors.New("el producto no existe en esta sucursal")

	motivos = map[string]string{"CADUCO": "Se echó a perder", "DANADO": "Se dañó", "DIFERENCIA_PESO": "Diferencia de peso", "OTRO": "Otro"}
)

// Motivo valida la opción y arma el texto guardado; «Otro» exige explicación.
func Motivo(codigo, detalle string) (string, error) {
	etiqueta, ok := motivos[codigo]
	if !ok {
		return "", ErrMotivoInvalido
	}
	detalle = strings.TrimSpace(detalle)
	if len([]rune(detalle)) > maxDetalle || (detalle == "" && codigo == "OTRO") {
		return "", ErrDetalleRequerido
	}
	if detalle == "" {
		return etiqueta, nil
	}
	return etiqueta + ": " + detalle, nil
}
