# 04. Caja surtida (una compra repartida entre varias variantes)

Fuente: `codigo/vba/SICOT_07_Captura_Tickets.bas`, líneas 1115–1965 (`AbrirCajaSurtida`, `RefrescarCajaSurtida`, `AgregarNuevaVarianteSurtida`, `RegistrarCajaSurtida`, `InsertarLineaSurtidaV18` y `CrearCambioPrecioSurtida`).
Pantallas: `frmSICOT_CajaSurtida`, con el subformulario `frmSICOT_CajaSurtida_Lista` enlazado a la tabla temporal `SICOT_TMP_CAJA_SURTIDA`.

**Caso de uso:** el proveedor vende una caja con un precio único, por ejemplo "Caja 20 mini paletas surtidas $200", que trae varios sabores. En Odoo cada sabor es una variante con su propio código. Hay que repartir las piezas por sabor y el importe proporcionalmente.

---

## 1. Abrir la distribución (`SICOT_07_AbrirCajaSurtida`)

Requisitos, en la pantalla de captura:

1. Haber seleccionado un producto existente de la familia (`txtIdProductoOdoo ≠ 0`). El modo NUEVO no sirve.
2. Cantidad > 0. Es el **número de cajas**.
3. Presentación elegida, por ejemplo "Caja 20".
4. Importe base > 0. La caja surtida **no** admite bonificación.
5. `TotalPiezas = cantidad × piezasPorPresentación` > 0.

Luego:

```text
familia = SICOT_PRODUCTOS_ODOO.Nombre del producto elegido     // el "Nombre" sin variantes
DELETE FROM SICOT_TMP_CAJA_SURTIDA
para cada producto activo con Nombre = familia (exacto), ORDER BY NombreCompleto:
    INSERT TMP (IdProductoOdoo, CodigoBarras, NombreBase=familia, Variante=ValoresVariantes,
                NombreCompleto, Piezas=0, EsNuevo=False, CosteOdoo=Coste, PrecioVentaOdoo=PrecioVenta)
si no hay filas → "No se encontraron variantes de la misma familia"
abrir frmSICOT_CajaSurtida
```

La familia se define **solo por coincidencia exacta de `Nombre`**. En el catálogo vigente hay 193 familias con variantes.

## 2. Pantalla de distribución (`SICOT_07_RefrescarCajaSurtida`)

Se ejecuta al editar las piezas de una fila (`GuardarPiezasSurtida` guarda primero la fila con `Dirty=False`):

```text
piezasCompra       = CLng(captura.txtTotalPiezas)
piezasDistribuidas = SUM(TMP.Piezas)
piezasPendientes   = piezasCompra − piezasDistribuidas
importeCaja        = captura.txtImporteConIEPS                 // CON IEPS si se marcó
costoExacto        = importeCaja / piezasCompra                // Double, sin redondear
importeDistribuido = Round(costoExacto × piezasDistribuidas, 2)
    si piezasDistribuidas = piezasCompra → importeDistribuido = importeCaja   (cuadre exacto)
importePendiente   = importeCaja − importeDistribuido

precioFamilia      = captura.txtPrecioVentaOdoo; si ≤ 0 → el primer PrecioVentaOdoo no nulo de TMP
costoFamiliaOdoo   = captura.txtCosteOdoo;      si ≤ 0 → el primer CosteOdoo > 0 de TMP
costoNuevoFamilia  = Round(costoExacto, 4)
incremento         = (costoFamiliaOdoo > 0 y costoNuevoFamilia > costoFamiliaOdoo) ? diferencia : 0
precioSugeridoNueva= precioFamilia + incremento               // SOLO para variantes nuevas

por fila de TMP:
    ImporteAsignado = Round(costoExacto × Piezas, 2)
    CostoNuevo      = Round(costoExacto, 4)
    EstadoCosto     = EsNuevo ? "NUEVO"
                    : CosteOdoo ≤ 0 ? "SIN COSTO"
                    : CostoNuevo > CosteOdoo ? "SUBE" : CostoNuevo < CosteOdoo ? "BAJA" : "IGUAL"

etiqueta: pendientes = 0 → "DISTRIBUCION COMPLETA - IMPORTE CUADRADO" (verde)
          pendientes > 0 → "FALTAN N PIEZAS POR DISTRIBUIR" (ámbar)
          pendientes < 0 → "EXCEDENTE: N PIEZAS" (rojo)
```

Todas las variantes de una caja tienen el **mismo costo por pieza**.

## 3. Agregar una variante nueva (`SICOT_07_AgregarNuevaVarianteSurtida`)

Campos: `txtNuevaVariante` (sabor, obligatorio) y `txtNuevoCodigoSurtida` (código, obligatorio).

- Rechaza el código si ya está **en la tabla temporal**. No se compara contra todo el catálogo.
- Requiere `precioSugeridoNueva > 0`.
- `NombreCompleto = Trim(familia & " " & variante)`. Ojo: las variantes existentes tienen la forma `Sabor: Coco`, pero la nueva se guarda tal como se escribe (`Coco`), sin prefijo de atributo.
- `INSERT TMP (IdProductoOdoo=NULL, CodigoBarras, NombreBase, Variante, NombreCompleto, Piezas=0, EsNuevo=True, PrecioVentaSugerido=precioSugeridoNueva, CostoNuevo=costoExacto, EstadoCosto='NUEVO')`.

## 4. Registrar (`SICOT_07_RegistrarCajaSurtida`)

```text
RefrescarCajaSurtida()
si esperadas ≤ 0                         → error
si distribuidas ≠ esperadas              → "La distribución debe coincidir exactamente…"
si Abs(importePendiente) > 0.009         → "El importe distribuido todavía no cuadra…"
nLineas = COUNT(TMP WHERE Piezas > 0);   si 0 → error
AsegurarTicket(); ActualizarTicket()
totalBase = captura.txtImporteBase;  totalCon = captura.txtImporteConIEPS
costoBasePieza = totalBase / esperadas;  costoConPieza = totalCon / esperadas     // Double
renglon = MAX(Renglon del ticket)
para i = 1..nLineas (TMP WHERE Piezas > 0 ORDER BY IdTmp):
    si i < nLineas:
        impBase = CCur(Round(costoBasePieza × piezas, 4))
        impCon  = CCur(Round(costoConPieza  × piezas, 4))
    si no (última línea):                 // absorbe el residuo para que la suma sea EXACTA
        impBase = totalBase − Σ impBase anteriores
        impCon  = totalCon  − Σ impCon  anteriores
    renglon++
    idDetalle = InsertarLineaSurtida(...)          // ver 4.1
    si EsNuevo → INSERT SICOT_NUEVOS_PRODUCTOS (PENDIENTE)
    si no      → CrearCambioPrecioSurtida(idDetalle, CosteOdoo, CCur(impCon/piezas), PrecioVentaOdoo)
verificar COUNT(líneas después) − COUNT(antes) = nLineas, o lanzar error 718
cerrar la distribución, desmarcar caja surtida, limpiar la línea, refrescar el detalle
```

**No hay transacción.** Si falla a la mitad, quedan líneas parciales en el ticket.

### 4.1 Línea `SURTIDA` en `SICOT_TICKET_DETALLE`

| Campo | Valor |
|---|---|
| `TipoBusqueda` | `'SURTIDA'` |
| `IdProductoOdoo` | id de la variante (NULL si es nueva) |
| `EsNuevoProducto` | `EsNuevo` |
| `CodigoBarrasOriginal` = `CodigoBarrasActual` | código de la variante |
| `CambioCodigoBarras` | False |
| `NombreBase` / `SaborVariante` | familia / variante |
| `Contenido` | NULL |
| `NombreCompleto` | de TMP |
| `PrecioVentaOdoo`, `PrecioVentaSugerido` | de TMP |
| **`CantidadComprada`** | **piezas de esa variante** (no cajas) |
| `IdPresentacion` | la presentación real de compra (p. ej. Caja 20) |
| `PresentacionSnapshot` | `'CAJA SURTIDA - ' & presentación` |
| `PiezasPorPresentacion` | piezas de la caja (20) |
| `TotalPiezas` | piezas de esa variante |
| `ImporteBase`, `ImporteConIEPS` | prorrateados; `ImporteIEPS = impCon − impBase` |
| `EsBonificacion` | casilla de la captura (en la práctica False) |
| `AplicaIEPS` / `TasaIEPS` | casilla de la captura / 0.08 o 0 |
| **`CostoPorPresentacion` = `CostoPorPieza`** | `CCur(impCon / piezas)` |
| `CosteOdoo` | de la variante (NULL si es nueva) |
| `DiferenciaCoste` / `DiferenciaCostePct` | `costoPieza − CosteOdoo` / `÷ CosteOdoo × 100` (NULL si no hay coste) |
| `AlertaDiferenciaCoste` | `Abs(pct) >= 15`. **Umbral fijo de 15**: aquí la escala sí es correcta, a diferencia de la captura normal |

> Observación: `TotalPiezas ≠ CantidadComprada × PiezasPorPresentacion` en estas líneas. Cualquier recálculo genérico lo rompe (ver el bug de edición en `03_captura_ticket.md` §7).

### 4.2 Cambio de precio en caja surtida

Igual que en la captura normal: si `CosteOdoo > 0` y `costoNuevo > CosteOdoo`, entonces `PV nuevo = PV Odoo + (costoNuevo − CosteOdoo)`. El `costoNuevo` es el de **cada línea** (`impCon/piezas`), y en la última puede variar ligeramente por el residuo.

## 5. Ejemplo real (ticket 232, `TCK-2026-000230`)

Se compró 1 × "Caja 20" de Mini paletas a $200 sin IEPS, con coste Odoo de $10 y PV de $15 por variante:

| Variante | Piezas | Importe | Costo/pza | Estado |
|---|---|---|---|---|
| Sabor: Coco | 5 | 50.00 | 10.00 | IGUAL |
| Sabor: Chamoy | 5 | 50.00 | 10.00 | IGUAL |
| Sabor: Chicle | 5 | 50.00 | 10.00 | IGUAL |
| Sabor: Limón | 5 | 50.00 | 10.00 | IGUAL |

Ticket 233 (EN CAPTURA, prueba): "Caja 100" con $250 repartidos en 100 piezas → $2.50 por pieza, estado BAJA contra el coste de $10. La línea de Coco quedó con 2,000 piezas por el bug de edición.

Las tablas `SICOT_TMP_CAJA_SURTIDA.csv` contienen la última distribución abierta (Mini paletas, Caja 100).
