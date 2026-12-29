package precio

import (
	"errors"
	"math"
)

// Qué se conserva cuando sube el costo.
const (
	ConservarPesos      = "PESOS"
	ConservarPorcentaje = "PORCENTAJE"
)

// Redondeo hacia arriba del precio sugerido.
const (
	RedondeoPeso      = "PESO"
	RedondeoCincuenta = "CINCUENTA"
	RedondeoNinguno   = "NINGUNO"
)

// Valores iniciales de una sucursal que aún no guarda su configuración.
const (
	MargenInicial     = 0.30
	AvisoCostoInicial = 0.15
	maxMargen         = 10.0
	maxMargenGuardado = 9999.9999
)

var ErrReglaInvalida = errors.New("revisa la regla: elige las opciones y escribe porcentajes válidos")

// Regla dice cómo se sugiere el precio en una sucursal. La pantalla usa las mismas cuentas
// en `frontend/src/app/features/precios/precio-sugerido.ts`.
type Regla struct {
	Conservar string `json:"conservar"`
	Redondeo  string `json:"redondeo"`
	// MargenInicial se suma al costo de los productos sin precio (0.30 = 30 %).
	MargenInicial float64 `json:"margen_inicial"`
	// AvisoCosto es el cambio de costo, al subir o bajar, que pide confirmación (0.15 = 15 %).
	AvisoCosto float64 `json:"aviso_costo"`
}

func ReglaInicial() Regla {
	return Regla{Conservar: ConservarPesos, Redondeo: RedondeoPeso, MargenInicial: MargenInicial, AvisoCosto: AvisoCostoInicial}
}

func (r Regla) Validar() error {
	if r.Conservar != ConservarPesos && r.Conservar != ConservarPorcentaje {
		return ErrReglaInvalida
	}
	if r.Redondeo != RedondeoPeso && r.Redondeo != RedondeoCincuenta && r.Redondeo != RedondeoNinguno {
		return ErrReglaInvalida
	}
	// Las comparaciones en positivo también rechazan NaN.
	if !(r.MargenInicial >= 0 && r.MargenInicial <= maxMargen) || !(r.AvisoCosto >= 0 && r.AvisoCosto <= maxMargen) {
		return ErrReglaInvalida
	}
	return nil
}

// Sugerido es el precio que se propone para un costo nuevo.
type Sugerido struct {
	Precio float64
	// Opcional es el precio que daría la regla cuando el costo baja: se ofrece, no se aplica.
	Opcional *float64
}

// Sugerir aplica la regla. Con el costo igual o menor conserva el precio vigente.
func (r Regla) Sugerir(costoNuevo float64, costoAnterior *float64, precioVigente float64) Sugerido {
	if precioVigente <= 0 {
		return Sugerido{Precio: r.redondear(costoNuevo * (1 + r.MargenInicial))}
	}
	if costoAnterior == nil || *costoAnterior <= 0 {
		return Sugerido{Precio: precioVigente}
	}
	diferencia := CambioCosto(costoNuevo, *costoAnterior)
	if diferencia == 0 {
		return Sugerido{Precio: precioVigente}
	}
	calculado := precioVigente + diferencia
	if r.Conservar == ConservarPorcentaje {
		calculado = costoNuevo * precioVigente / *costoAnterior
	}
	calculado = r.redondear(calculado)
	if diferencia > 0 {
		return Sugerido{Precio: calculado}
	}
	if calculado > 0 && calculado < precioVigente {
		return Sugerido{Precio: precioVigente, Opcional: &calculado}
	}
	return Sugerido{Precio: precioVigente}
}

// CambioCosto compara a centavos: una diferencia menor no cuenta como cambio.
func CambioCosto(nuevo, anterior float64) float64 {
	return round2(round2(nuevo) - round2(anterior))
}

// PideConfirmar dice si el cambio de costo, al subir o bajar, llega al aviso de la sucursal.
// El primer costo no se compara. Es la misma cuenta que `pideConfirmar` en la pantalla.
func (r Regla) PideConfirmar(costoNuevo float64, costoAnterior *float64) bool {
	if costoAnterior == nil || *costoAnterior <= 0 {
		return false
	}
	diferencia := math.Abs(CambioCosto(costoNuevo, *costoAnterior))
	return diferencia > 0 && round4(diferencia / *costoAnterior * 100) >= round4(r.AvisoCosto*100)
}

// redondear sube al peso o a 50 centavos. Antes redondea a 4 decimales para que el error
// de punto flotante (10 × 1.1 = 11.000000000000002) no suba un peso de más.
func (r Regla) redondear(valor float64) float64 {
	limpio := round4(valor)
	switch r.Redondeo {
	case RedondeoCincuenta:
		return math.Ceil(limpio*2) / 2
	case RedondeoNinguno:
		return round2(limpio)
	default:
		return math.Ceil(limpio)
	}
}

// Margen es la ganancia sobre el costo: (precio − costo) ÷ costo, con 4 decimales.
// Es el único significado de «margen» en Precios, Productos y Ventas; 0 sin costo.
func Margen(costo, precio float64) float64 {
	if costo <= 0 {
		return 0
	}
	return math.Min(math.Round((precio-costo)/costo*10000)/10000, maxMargenGuardado)
}

func round2(valor float64) float64 { return math.Round(valor*100) / 100 }

func round4(valor float64) float64 { return math.Round(valor*10000) / 10000 }
