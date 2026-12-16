package domain

import (
	"errors"
	"fmt"
	"math"
	"strings"
)

// Formas de venta de un producto: por pieza entera o a granel, con precio, costo y stock por kilo, litro o metro.
const (
	VentaPorPieza = "PIEZA"
	VentaPorKilo  = "KILO"
	VentaPorLitro = "LITRO"
	VentaPorMetro = "METRO"
)

// UnaUnidad es una pieza, un kilo, un litro o un metro en milésimas.
const UnaUnidad Cantidad = 1000

var (
	ErrCantidadInvalida = errors.New("la cantidad no es válida")
	ErrVentaPorInvalida = errors.New("elige si el producto se vende por pieza, kilo, litro o metro")
	simbolosVenta       = map[string]string{VentaPorPieza: "pz", VentaPorKilo: "kg", VentaPorLitro: "L", VentaPorMetro: "m"}
)

// Cantidad guarda milésimas exactas: 1 g, 1 ml o 1 mm. En JSON viaja como número con hasta tres decimales (0.35).
type Cantidad int64

// NormalizarVentaPor trata el vacío como pieza y rechaza valores desconocidos.
func NormalizarVentaPor(valor string) (string, error) {
	valor = strings.ToUpper(strings.TrimSpace(valor))
	if valor == "" {
		return VentaPorPieza, nil
	}
	if _, ok := simbolosVenta[valor]; !ok {
		return "", ErrVentaPorInvalida
	}
	return valor, nil
}

// EsGranel indica si se vende por medida; el vacío de datos anteriores es pieza.
func EsGranel(ventaPor string) bool { return ventaPor != "" && ventaPor != VentaPorPieza }

// SimboloVenta devuelve pz, kg, L o m.
func SimboloVenta(ventaPor string) string {
	if simbolo, ok := simbolosVenta[ventaPor]; ok {
		return simbolo
	}
	return simbolosVenta[VentaPorPieza]
}

// CantidadPiezas convierte piezas enteras.
func CantidadPiezas(piezas int) Cantidad { return Cantidad(piezas) * UnaUnidad }

// CantidadDeStock redondea a la milésima una existencia guardada como flotante.
func CantidadDeStock(valor float64) Cantidad { return Cantidad(math.Round(valor * 1000)) }

// Stock convierte al flotante con que se guardan las existencias.
func (c Cantidad) Stock() float64 { return float64(c) / 1000 }

func (c Cantidad) Entera() bool { return c%UnaUnidad == 0 }

// Piezas descarta la fracción.
func (c Cantidad) Piezas() int { return int(c / UnaUnidad) }

// Importe multiplica por el precio por unidad y redondea al centavo, con la mitad hacia arriba.
func (c Cantidad) Importe(precio Centavos) Centavos {
	return Centavos((int64(precio)*int64(c) + 500) / 1000)
}

// Numero escribe la cantidad sin ceros sobrantes: "2", "0.35".
func (c Cantidad) Numero() string {
	signo, valor := "", int64(c)
	if valor < 0 {
		signo, valor = "-", -valor
	}
	texto := fmt.Sprintf("%s%d.%03d", signo, valor/1000, valor%1000)
	return strings.TrimSuffix(strings.TrimRight(texto, "0"), ".")
}

// Texto agrega la unidad: "3 pz", "0.350 kg".
func (c Cantidad) Texto(ventaPor string) string {
	if !EsGranel(ventaPor) {
		return c.Numero() + " " + SimboloVenta(ventaPor)
	}
	return fmt.Sprintf("%.3f %s", c.Stock(), SimboloVenta(ventaPor))
}

func (c Cantidad) MarshalJSON() ([]byte, error) { return []byte(c.Numero()), nil }

func (c *Cantidad) UnmarshalJSON(data []byte) error {
	texto := strings.Trim(strings.TrimSpace(string(data)), `"`)
	if texto == "null" {
		return nil
	}
	valor, err := ParseCantidad(texto)
	if err != nil {
		return err
	}
	*c = valor
	return nil
}

// ParseCantidad convierte "2", "0.35" o "48.500"; rechaza más de tres decimales y notación exponencial.
func ParseCantidad(texto string) (Cantidad, error) {
	valor, ok := parseDecimal(texto, 3)
	if !ok {
		return 0, ErrCantidadInvalida
	}
	return Cantidad(valor), nil
}
