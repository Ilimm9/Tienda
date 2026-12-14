package compra

import (
	"errors"
	"fmt"
	"math"
	"regexp"
	"strings"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

type Atributo struct {
	Nombre string `json:"nombre"`
	Valor  string `json:"valor"`
}
type VarianteNueva struct {
	Atributos    []Atributo `json:"atributos"`
	CodigoBarras *string    `json:"codigo_barras"`
	PrecioVenta  float64    `json:"precio_venta"`
}
type Reparto struct {
	ProductoNegocioID string         `json:"producto_negocio_id"`
	Piezas            int            `json:"piezas"`
	VarianteNueva     *VarianteNueva `json:"variante_nueva"`
}

// FamiliaCaja es la foto del catálogo para un negocio y una familia.
// Activas solo contiene identificadores comprables de esa familia.
type FamiliaCaja struct {
	Atributos       []string
	Activas         map[string][]Atributo
	CodigosOcupados map[string]bool
}

type ParteCaja struct {
	Reparto
	Subtotal, CostoPieza float64
}

var codigoValido = regexp.MustCompile("^[0-9]{8,14}$")

func normalizar(valor string) string {
	texto := strings.Map(func(r rune) rune {
		if unicode.Is(unicode.Mn, r) {
			return -1
		}
		return r
	}, norm.NFD.String(valor))
	return strings.ToLower(strings.Join(strings.Fields(texto), " "))
}

func combinacion(nombres []string, atributos []Atributo) string {
	if len(nombres) == 0 || len(nombres) != len(atributos) {
		return ""
	}
	valores := map[string]string{}
	for _, a := range atributos {
		valores[normalizar(a.Nombre)] = normalizar(a.Valor)
	}
	var clave strings.Builder
	for _, nombre := range nombres {
		valor := valores[normalizar(nombre)]
		if valor == "" {
			return ""
		}
		fmt.Fprintf(&clave, "%d:%s", len(valor), valor)
	}
	return clave.String()
}

// RepartirCaja no modifica el catálogo ni la compra. La última parte con piezas
// recibe el residuo para que los importes sumen exactamente el subtotal.
func RepartirCaja(caja CompraProveedorDetalle, familia FamiliaCaja, reparto []Reparto) ([]ParteCaja, error) {
	if caja.PiezasDanadas != 0 || caja.PiezasFaltantes != 0 {
		return nil, errors.New("captura las dañadas y faltantes en otro renglón")
	}
	total := caja.CantidadEmpaques * caja.PiezasPorEmpaque
	if total <= 0 || caja.Subtotal <= 0 {
		return nil, errors.New("la caja debe tener piezas e importe")
	}
	usados, combinaciones, codigos := map[string]bool{}, map[string]bool{}, map[string]bool{}
	for _, attrs := range familia.Activas {
		combinaciones[combinacion(familia.Atributos, attrs)] = true
	}
	piezas := 0
	var partes []ParteCaja
	for _, r := range reparto {
		if r.Piezas == 0 {
			continue
		}
		if r.Piezas < 0 || r.Piezas > total-piezas {
			return nil, fmt.Errorf("El reparto debe sumar %d piezas", total)
		}
		piezas += r.Piezas
		id := r.ProductoNegocioID
		if nueva := r.VarianteNueva; nueva != nil {
			if id != "" || nueva.PrecioVenta < 0 || math.IsNaN(nueva.PrecioVenta) || math.IsInf(nueva.PrecioVenta, 0) {
				return nil, errors.New("la variante nueva no es válida")
			}
			clave := combinacion(familia.Atributos, nueva.Atributos)
			if clave == "" {
				return nil, errors.New("completa los atributos de la familia sin repetirlos")
			}
			if combinaciones[clave] {
				return nil, errors.New("ya existe esa combinación de atributos")
			}
			combinaciones[clave] = true
			if nueva.CodigoBarras != nil {
				codigo := strings.TrimSpace(*nueva.CodigoBarras)
				if !codigoValido.MatchString(codigo) {
					return nil, errors.New("el código de barras debe contener entre 8 y 14 dígitos")
				}
				if codigos[codigo] || familia.CodigosOcupados[codigo] {
					return nil, errors.New("el código de barras ya existe en el negocio")
				}
				codigos[codigo] = true
			}
		} else {
			if _, ok := familia.Activas[id]; !ok {
				return nil, errors.New("la variante no está activa o no pertenece a la familia del producto")
			}
			if usados[id] {
				return nil, errors.New("no repitas una variante en el reparto")
			}
			usados[id] = true
		}
		partes = append(partes, ParteCaja{Reparto: r})
	}
	if piezas != total {
		return nil, fmt.Errorf("El reparto debe sumar %d piezas", total)
	}
	restante := caja.Subtotal
	for i := range partes {
		p := &partes[i]
		p.Subtotal = Money(caja.Subtotal * float64(p.Piezas) / float64(total))
		if i == len(partes)-1 {
			p.Subtotal = Money(restante)
		}
		if p.Subtotal <= 0 {
			return nil, errors.New("el importe de cada variante debe ser positivo")
		}
		p.CostoPieza = Money4(p.Subtotal / float64(p.Piezas))
		restante = Money(restante - p.Subtotal)
	}
	return partes, nil
}
