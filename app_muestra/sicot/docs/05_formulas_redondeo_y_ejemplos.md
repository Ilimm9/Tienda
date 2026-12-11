# 05. Fórmulas, tipos numéricos, redondeo y ejemplos verificados

Todas las fórmulas se contrastaron contra los **1,305 renglones reales** de `datos/csv/SICOT_TICKET_DETALLE.csv`. Hubo **0 discrepancias** en IEPS, total de piezas, costo por presentación, costo por pieza y % de diferencia. Los 211 tickets cuadran su `ImporteCapturadoConIEPS` con la suma de sus líneas, y los 140 cambios de precio cumplen `PV nuevo = PV anterior + diferencia`.

---

## 1. Tipos numéricos de Access/VBA que importan

| Tipo | Uso en SICOT | Equivalente correcto |
|---|---|---|
| `Currency` | importes, costos y precios | decimal de punto fijo con **4 decimales** (`numeric(19,4)`, `shopspring/decimal`) |
| `Double` | `CantidadComprada`, `TotalPiezas`, `TasaIEPS`, `DiferenciaCostePct`, `UmbralAlertaCostoPct` | `float64` / `double precision` |
| `Long` | ids, piezas por presentación, renglón | `int32` |

Reglas de VBA que cambian resultados:

- **Asignar un Double a una variable o campo `Currency` redondea a 4 decimales con redondeo bancario** (half-to-even). Por ejemplo `costoPieza = importeConIEPS / totalPiezas` queda con 4 decimales.
- **`Round(x, n)` de VBA también es bancario**: `Round(2.5)=2`, `Round(0.125,2)=0.12`. En Go, `decimal.RoundBank(n)`. **No** usar `math.Round`, que redondea alejándose de cero.
- La división de dos Currency se hace en Double y luego se convierte a Currency.

## 2. Fórmulas de una línea normal (CODIGO / NOMBRE / NUEVO)

```text
TotalPiezas          = CantidadComprada × PiezasPorPresentacion                  (Double)
ImporteBase          = 0 si EsBonificacion
ImporteConIEPS       = AplicaIEPS ? CCur(Round(ImporteBase × 1.08, 4)) : ImporteBase
ImporteIEPS          = ImporteConIEPS − ImporteBase
TasaIEPS             = AplicaIEPS ? 0.08 : 0                                      (fija)
CostoPorPresentacion = CCur(ImporteConIEPS / CantidadComprada)      (0 si cantidad = 0)
CostoPorPieza        = CCur(ImporteConIEPS / TotalPiezas)           (0 si piezas = 0)
-- solo si CosteOdoo > 0 y CostoPorPieza > 0:
DiferenciaCoste      = CostoPorPieza − CosteOdoo                                  (Currency)
DiferenciaCostePct   = (CostoPorPieza − CosteOdoo) / CosteOdoo × 100              (Double, sin redondear)
AlertaDiferenciaCoste= |pct| >= umbralEfectivo        (umbral efectivo = 0.15 por el bug; ver §5)
```

## 3. Cambio de precio sugerido

```text
genera si: no NUEVO, no bonificación, CosteOdoo > 0, CostoPorPieza > CosteOdoo
DiferenciaCoste             = CostoPorPieza − CosteOdoo
PrecioVentaNuevoCalculado   = PrecioVentaOdoo + DiferenciaCoste
```

Versión de la **sincronización** que se ejecuta al abrir un buzón (solo para líneas sin pendiente):

```text
genera si: no NUEVO, Round(CosteOdoo,2) > 0, Round(CostoPorPieza,2) > Round(CosteOdoo,2)
CosteAnteriorOdoo = Round(CosteOdoo,2);  CosteNuevoTicket = Round(CostoPorPieza,2)
DiferenciaCoste   = Round(CostoPorPieza,2) − Round(CosteOdoo,2)
PV nuevo          = Nz(PrecioVentaOdoo,0) + DiferenciaCoste
y se BORRAN los PENDIENTES con Round(CosteNuevoTicket,2) <= Round(CosteAnteriorOdoo,2)
```

Por eso hay cambios de precio con 4 decimales (85 de 140, generados en la captura) y otros con 2 (generados por la sincronización).

## 4. Totales del ticket y regla de cierre

```text
TotalProductos          = número de líneas
ImporteCapturadoBase    = Σ ImporteBase
ImporteCapturadoConIEPS = Σ ImporteConIEPS
DiferenciaTicket        = CCur(Round(ImporteTotalTicket − ImporteCapturadoConIEPS, 2))
se puede finalizar si: líneas ≥ 1, comprobante ≠ "", |DiferenciaTicket| < 0.005
```

## 5. Umbral de alerta

```text
config  UmbralAlertaCostoPct = 0.15          (pantalla de configuración: "15 %" ÷ 100)
captura umbral = 0.15; compara pct (escala 0–100) >= 0.15     → umbral real 0.15 %
caja surtida    umbral fijo 15                                 → umbral real 15 %
```

Si quieres replicar la **intención** original, usa `|pct| >= UmbralAlertaCostoPct × 100`.

## 6. Caja surtida

```text
piezasCaja     = cajas × piezasPorPresentacion
costoConPieza  = ImporteConIEPS_caja / piezasCaja      (Double)
costoBasePieza = ImporteBase_caja    / piezasCaja
línea i < n :  impCon_i = CCur(Round(costoConPieza × piezas_i, 4)),  igual para base
línea n     :  impCon_n = ImporteConIEPS_caja − Σ impCon_{1..n−1}       (absorbe el residuo)
CostoPorPieza_i = CostoPorPresentacion_i = CCur(impCon_i / piezas_i)
PV sugerido variante nueva = PV familia + max(0, Round(costoConPieza,4) − coste familia)
```

## 7. Ejemplos reales (de `SICOT_TICKET_DETALLE.csv`)

### 7.1 Con IEPS, modo CODIGO, sin alerta (IdDetalle 163)

"Sabritas limón 42 gr": 3 × Unidad, importe base $47.55, IEPS sí, coste Odoo $17.12.

```text
ImporteConIEPS = Round(47.55 × 1.08, 4) = 51.354
ImporteIEPS    = 3.804
CostoPorPres   = 51.354 / 3 = 17.118
CostoPorPieza  = 51.354 / 3 = 17.118
Diferencia     = 17.118 − 17.12 = −0.002
Pct            = −0.0116822 %          → |pct| < 0.15 → sin alerta; no sube → sin cambio de precio
```

### 7.2 Producto NUEVO por caja (IdDetalle 1144)

"paleta oreo oreo 88 ml": 1 × Caja 25, base $408, IEPS sí, PV sugerido $25.

```text
ImporteConIEPS = 440.64 ; CostoPorPres = 440.64 ; TotalPiezas = 25 ; CostoPorPieza = 17.6256
CosteOdoo / Diferencia / Pct = NULL     → genera NUEVOS_PRODUCTOS (PENDIENTE)
```

### 7.3 Cambio de precio (IdCambioPrecio 108 → IdDetalle 399)

```text
CosteAnteriorOdoo 14.55 ; CosteNuevoTicket 15.4116 ; Diferencia 0.8616
PV anterior 18.00 → PV nuevo 18.8616          (sin redondeo comercial)
```

### 7.4 Cambio de código (IdDetalle 289)

"Sabritas Sal Receta Crujiente 57 g": encontrado por NOMBRE. `CodigoBarrasOriginal 7500478038657` → `CodigoBarrasActual 7500478045938`. Genera CAMBIOS_CODIGO.

### 7.5 Bonificación (IdDetalle 632)

"Chips Jalapeño 62 gr": 1 × Unidad. Importe 0, sin IEPS y costo por pieza 0. No genera cambio de precio.

## 8. Referencia en Go (lógica pura, sin E/S)

```go
// Requiere github.com/shopspring/decimal. Montos con 4 decimales y redondeo bancario, como Currency.
var ieps = decimal.RequireFromString("1.08")

func ccur(d decimal.Decimal) decimal.Decimal { return d.RoundBank(4) }

type Linea struct {
    Cantidad, PiezasPorPres float64
    ImporteBase              decimal.Decimal
    AplicaIEPS, Bonificacion bool
    CosteOdoo                *decimal.Decimal // nil en NUEVO
}

type Calc struct {
    TotalPiezas                                         float64
    ImporteConIEPS, ImporteIEPS, CostoPres, CostoPieza decimal.Decimal
    Diferencia                                          *decimal.Decimal
    Pct                                                 *float64
}

func Calcular(l Linea) Calc {
    var c Calc
    base := l.ImporteBase
    if l.Bonificacion { base = decimal.Zero; l.AplicaIEPS = false }
    c.TotalPiezas = l.Cantidad * l.PiezasPorPres
    c.ImporteConIEPS = base
    if l.AplicaIEPS { c.ImporteConIEPS = base.Mul(ieps).RoundBank(4) }
    c.ImporteIEPS = c.ImporteConIEPS.Sub(base)
    if l.Cantidad > 0 { c.CostoPres = ccur(c.ImporteConIEPS.Div(decimal.NewFromFloat(l.Cantidad))) }
    if c.TotalPiezas > 0 { c.CostoPieza = ccur(c.ImporteConIEPS.Div(decimal.NewFromFloat(c.TotalPiezas))) }
    if l.CosteOdoo != nil && l.CosteOdoo.IsPositive() && c.CostoPieza.IsPositive() {
        d := c.CostoPieza.Sub(*l.CosteOdoo)
        p, _ := d.Div(*l.CosteOdoo).Mul(decimal.NewFromInt(100)).Float64()
        c.Diferencia, c.Pct = &d, &p
    }
    return c
}

// PV nuevo de SICOT: traslada la diferencia en pesos. Solo si sube.
func PVNuevo(pvOdoo, costeOdoo, costoPieza decimal.Decimal) (decimal.Decimal, bool) {
    if !costeOdoo.IsPositive() || costoPieza.LessThanOrEqual(costeOdoo) { return pvOdoo, false }
    return pvOdoo.Add(costoPieza.Sub(costeOdoo)), true
}
```

Casos de prueba de tabla, tomados de los ejemplos de §7:

| Entrada | Esperado |
|---|---|
| 3 × 1 pz, base 47.55, IEPS, coste 17.12 | conIEPS 51.354 · pieza 17.118 · dif −0.002 |
| 1 × 25 pz, base 408, IEPS, sin coste | conIEPS 440.64 · pres 440.64 · pieza 17.6256 |
| PV 18, coste 14.55, pieza 15.4116 | PV nuevo 18.8616 |
| bonificación, base 99, IEPS | conIEPS 0 · pieza 0 |

Para pruebas masivas, cada fila de `SICOT_TICKET_DETALLE.csv` (salvo las `SURTIDA` editadas) es un caso esperado.
