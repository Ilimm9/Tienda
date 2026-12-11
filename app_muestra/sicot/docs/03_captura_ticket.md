# 03. Captura de ticket de compra (núcleo de SICOT)

Fuente: `codigo/vba/SICOT_07_Captura_Tickets.bas`. La lógica de negocio está en las líneas 632–3360. El resto construye la interfaz.
Pantalla: `frmSICOT_CapturaTicket`. Los controles y eventos están en `codigo/INVENTARIO_CONTROLES.md`.
Roles: ADMINISTRADOR y CAPTURISTA.

Un **ticket** es una nota o factura física de compra a un proveedor. Se captura renglón por renglón hasta que la suma capturada (con IEPS) es **exactamente igual** al total pagado. Solo entonces se puede "finalizar".

> Las fórmulas, el redondeo y los ejemplos numéricos verificados con datos reales están en `05_formulas_redondeo_y_ejemplos.md`.

---

## 1. Máquina de estados del ticket

```text
            (proveedor + total > 0)          FinalizarTicket
 [no existe] ───────────────────────► EN CAPTURA ─────────────────► CAPTURADO
                  o "Guardar avance"       │  ▲                        │ EstadoRegistroOdoo
                                           │  │ Continuar              │  PENDIENTE ──(admin "Marcar ELABORADO")──► ELABORADO
                                           │  └─ (Tickets en captura)  │
                                           └─► Eliminar (cualquier rol)└─► Eliminar del historial (solo ADMIN, en transacción)
```

| Campo | Valores | Cuándo cambia |
|---|---|---|
| `EstadoTicket` | `EN CAPTURA` → `CAPTURADO` | Al insertar / al finalizar. **No hay regreso** de CAPTURADO a EN CAPTURA |
| `EstadoRegistroOdoo` | NULL → `PENDIENTE` → `ELABORADO` | `PENDIENTE` al finalizar; `ELABORADO` cuando el admin confirma que registró la compra en Odoo |

---

## 2. Encabezado del ticket

| Control | Campo BD | Regla |
|---|---|---|
| `txtFolio` | `FolioSistema` | Automático `TCK-AAAA-NNNNNN` (ver 2.1) |
| `txtFecha` | `FechaCaptura` | `Date` (solo la fecha, sin hora). No se puede editar |
| `cboProveedor` | `Proveedor` (texto) | `SELECT DISTINCT CategoriaPuntoVenta FROM SICOT_PRODUCTOS_ODOO WHERE CategoriaPuntoVenta Is Not Null AND <>'' ORDER BY 1`. `LimitToList=True` |
| `txtTotalTicket` | `ImporteTotalTicket` | Importe físico del comprobante. Debe ser > 0 |
| `txtRutaComprobante` | `RutaComprobante`, `NombreArchivoComprobante`, `TipoArchivoComprobante` | Diálogo de archivo con filtro `*.pdf;*.jpg;*.jpeg;*.png;*.bmp` y "Todos". Se guarda **la ruta absoluta**, no el archivo. El nombre es lo que sigue a la última `\`. La extensión, en minúsculas, es lo que sigue al último `.` |
| (oculto) `txtIdTicket` | `IdTicket` | Se llena con `DMax(IdTicket)` después del INSERT |

### 2.1 Folio (`SICOT_07_GenerarFolio`)

```sql
prefijo = 'TCK-' & Year(Date) & '-'
SELECT Max(Val(Right(FolioSistema,6))) AS Ultimo FROM SICOT_TICKETS WHERE FolioSistema LIKE prefijo & '*'
folio = prefijo & Format(Nz(Ultimo,0)+1, "000000")
```

- El consecutivo se reinicia cada año.
- El folio se **calcula al abrir la pantalla**, pero se **inserta** solo cuando hay proveedor y total. Dos capturistas simultáneos pueden obtener el mismo folio. `FolioSistema` tiene índice único, así que el segundo INSERT fallaría.
- Al borrar el último ticket se reutiliza su folio. Los datos van de `TCK-2026-000019` a `000231`. Los primeros 18 se borraron como pruebas.

### 2.2 Cuándo se crea o actualiza el ticket

`SICOT_07_EncabezadoActualizado()` se ejecuta en `AfterUpdate` de proveedor, total y comprobante:

```text
si proveedor no vacío Y total numérico Y total > 0:
    AsegurarTicket()      // INSERT si txtIdTicket = 0
    ActualizarTicket()    // UPDATE de proveedor, total y comprobante; luego RecalcularTotales()
```

INSERT inicial (`SICOT_07_AsegurarTicket`):

```sql
INSERT INTO SICOT_TICKETS (FolioSistema, FechaCaptura, Proveedor, ImporteTotalTicket, TotalProductos,
  ImporteCapturadoBase, ImporteCapturadoConIEPS, DiferenciaTicket, EstadoTicket, IdCargaOdooUsada,
  UsuarioCaptura, FechaUltimaModificacion)
VALUES (folio, #fecha#, proveedor, total, 0, 0, 0, total /* diferencia inicial = total */, 'EN CAPTURA',
  Nz(SICOT_CONFIG.IdUltimaCargaOdoo,0), 'ADMINISTRADOR' /* FIJO, aunque capture otro usuario */, Now())
```

"Guardar avance" hace lo mismo, pero con validaciones explícitas y mensajes. "Regresar al menú" y "Nuevo ticket" ejecutan `ActualizarTicket` si ya existe el ticket.

---

## 3. Búsqueda del producto: tres modos

`txtModo` ∈ {`CODIGO`, `NOMBRE`, `NUEVO`}. Al cambiar de modo se ejecuta `LimpiarLinea()`, que borra todo lo capturado en la línea actual.

### 3.1 Modo CODIGO (predeterminado)

- El foco está en `txtBuscarProducto`. El lector de código de barras escribe y envía Enter, lo que dispara `AfterUpdate → SICOT_07_BuscarProducto`.
- Búsqueda **exacta**: `DLookup("IdProductoOdoo","SICOT_PRODUCTOS_ODOO","CodigoBarras='<texto>' AND Activo=True")`.
- No encontrado → mensaje "Código no encontrado en Odoo. Busque por nombre o use Nuevo Producto." No cambia de modo automáticamente.
- Encontrado → `CargarProducto(id)` y el foco pasa a `txtCantidad`.

### 3.2 Modo NOMBRE

```sql
SELECT IdProductoOdoo, CodigoBarras, NombreCompleto, Coste, PrecioVenta
FROM SICOT_PRODUCTOS_ODOO
WHERE Activo=True AND NombreCompleto LIKE '*<texto escapado>*'
ORDER BY NombreCompleto;
```

- Escapado (`SICOT_07_SQLLike`): `'`→`''`, `[`→`[[]`, `*`→`[*]`, `?`→`[?]`. La búsqueda es por **subcadena contigua**, sin partir en palabras. "coca 600" no encuentra "Coca Cola 600 ml".
- La lista `lstResultados` muestra código, nombre, coste y precio. **Un clic o un doble clic** selecciona (`SeleccionarResultado`).

### 3.3 `CargarProducto(id)`: lo que se copia del catálogo

| Control | Valor |
|---|---|
| `txtIdProductoOdoo` | id |
| `txtCodigoProducto` | `CodigoBarras` |
| `txtNombreProducto` | `NombreCompleto` |
| `txtCosteOdoo` | `Coste` (0 si es nulo) |
| `txtPrecioVentaOdoo` | `PrecioVenta` (0 si es nulo) |
| `txtCompOdoo` | igual que `txtCosteOdoo` (franja comparativa) |

### 3.4 Modo NUEVO (producto que no existe en Odoo)

Se ocultan la búsqueda y el bloque "cambio de código", y se muestran estos campos:

| Control | Campo detalle | Obligatorio |
|---|---|---|
| `txtNuevoNombre` | `NombreBase` | Sí |
| `txtNuevoSabor` | `SaborVariante` | No |
| `txtNuevoContenido` | `Contenido` (p. ej. "88 ml") | No |
| `txtCodigoNuevoProducto` | `CodigoBarrasOriginal` = `CodigoBarrasActual` | Sí |
| `txtPrecioSugerido` | `PrecioVentaSugerido` | Sí, numérico. **Se permite 0 o negativo**: solo se valida `IsNumeric` |
| `txtNombreCompletoNuevo` (solo lectura) | `NombreCompleto` | Calculado |

```text
NombreCompleto = Trim(Nombre [+ " " + Sabor si no vacío] [+ " " + Contenido si no vacío])
```

Ejemplo real: `paleta oreo` + `oreo` + `88 ml` → `paleta oreo oreo 88 ml`. No se evitan palabras repetidas.

En modo NUEVO: `IdProductoOdoo = NULL`, `CosteOdoo = NULL`, `PrecioVentaOdoo = NULL`. Por eso **no hay comparación de costo ni alerta**. **No se verifica** si el código de barras capturado ya existe en el catálogo de Odoo o en otro ticket.

---

## 4. Opciones de la línea

| Casilla | Efecto |
|---|---|
| `chkCambioCodigo` ("el producto trae otro código") | Muestra `txtNuevoCodigo` (obligatorio). `CodigoBarrasOriginal` = código de Odoo y `CodigoBarrasActual` = código nuevo. Genera un pendiente en CAMBIO DE CÓDIGO. No está disponible en modo NUEVO |
| `chkIEPS` | Aplica el **8 % fijo** sobre el importe base |
| `chkBonificacion` (gratis) | Fuerza `ImporteBase=0` y bloquea el importe. Fuerza `chkIEPS=False` y la deshabilita. En la lista aparece como `<nombre>  [GRATIS / BONIFICACION]`. **No genera cambio de precio** |
| `chkCajaSurtida` | Muestra el botón "Distribuir". Al agregar con esta casilla marcada se abre la caja surtida en lugar de insertar la línea (ver `04_caja_surtida.md`) |

---

## 5. Datos de compra y cálculo en vivo

Controles: `txtCantidad`, `cboPresentacion` (columnas: Id, Nombre, Piezas; solo activas, ordenadas por piezas y nombre) y `txtImporteBase`.
`SICOT_07_RecalcularLinea()` se dispara en `AfterUpdate` de cantidad, presentación, importe e IEPS:

```text
cantidad      = CDbl(Nz(txtCantidad,0))                    // Double: se permiten decimales
piezasPorPres = CLng(cboPresentacion.Column(2)) o 0
totalPiezas   = cantidad * piezasPorPres                   // Double
importeBase   = bonificación ? 0 : CCur(Nz(txtImporteBase,0))
importeConIEPS= chkIEPS ? CCur(Round(importeBase * 1.08, 4)) : importeBase
costoPres     = cantidad > 0    ? importeConIEPS / cantidad    : 0   // se asigna a Currency → 4 decimales
costoPieza    = totalPiezas > 0 ? importeConIEPS / totalPiezas : 0   // ídem
EvaluarCosto(costoPieza)
```

**El importe que se captura es el total del renglón** (lo pagado por todas las presentaciones del renglón), no el precio unitario.

### 5.1 Comparación contra Odoo (`SICOT_07_EvaluarCosto`)

```text
viejo = CCur(Nz(txtCosteOdoo,0))
si viejo <= 0 o costoNuevo <= 0 → no se compara (sin diferencia ni alerta)
diferencia = costoNuevo - viejo                         // Currency
pct        = diferencia / viejo * 100                   // Double
umbral     = Nz(SICOT_CONFIG.UmbralAlertaCostoPct, 0); si umbral <= 0 → 15
si pct >=  umbral → fondo rojo,  "REVISAR CAPTURA: el costo subió X.XX%. Revise cantidad, presentación e importe."
si pct <= -umbral → fondo ámbar, "REVISAR CAPTURA: el costo bajó X.XX%. …"
```

**Bug real:** `UmbralAlertaCostoPct` guarda `0.15` (fracción), pero aquí se compara contra `pct` en escala 0–100. El umbral efectivo es **0.15 %**, no 15 %. Por eso hay 343 líneas con alerta y 305 de ellas tienen diferencia < 15 %. Ver `10_bugs_y_riesgos.md`.

### 5.2 Confirmación obligatoria al agregar

`SICOT_07_RequiereConfirmacionCosto()` usa la misma comparación con `Abs(pct) >= umbral` (con el mismo bug). Si aplica, muestra:

```text
DIFERENCIA IMPORTANTE CONTRA ODOO
Costo Odoo: $X · Costo calculado por pieza: $Y · Diferencia: $Z (+P%)
Revise: Cantidad comprada / Presentación / Importe pagado
¿Ya revisó los datos y confirma que son correctos?   [Sí / No (predeterminado)]
```

Con "No" no se guarda y el foco vuelve a `txtCantidad`.

---

## 6. Agregar o modificar línea (`SICOT_07_AgregarOModificarLinea`)

```text
si chkCajaSurtida → AbrirCajaSurtida() y salir
si no ValidarLinea() → salir
AsegurarTicket(); ActualizarTicket(); RecalcularLinea()
si no ConfirmarDiferenciaCosto() → salir
si txtIdDetalle = 0 → InsertarLinea()   si no → ActualizarLinea(txtIdDetalle)
RefrescarDetalle(); CambiarModo("CODIGO")          // vuelve a modo código y limpia la línea
```

### 6.1 Validaciones, en el orden exacto y con su mensaje

1. Proveedor vacío → "Seleccione el proveedor."
2. Total no numérico → "Capture el total pagado del ticket." En este punto **no** se valida que sea > 0. Sí se valida en "Guardar avance".
3. Modo NUEVO: nombre vacío → "Capture el nombre del producto nuevo."; código vacío → "Capture el código de barras."; precio sugerido no numérico → "Capture el precio de venta sugerido."
   Otros modos: `txtIdProductoOdoo = 0` → "Busque y seleccione un producto."
4. Cantidad no numérica → "Capture la cantidad comprada."; cantidad ≤ 0 → "La cantidad debe ser mayor a cero."
5. Presentación nula → "Seleccione la presentación."
6. Importe no numérico → "Capture el importe pagado del producto."
7. Sin bonificación: importe ≤ 0 → "El importe debe ser mayor a cero." Con bonificación: se fuerza importe 0 y sin IEPS.
8. Cambio de código marcado y código nuevo vacío → "Capture el nuevo código de barras."

### 6.2 Línea insertada en `SICOT_TICKET_DETALLE`

| Campo | Valor |
|---|---|
| `IdTicket` | ticket actual |
| `Renglon` | `Nz(DMax(Renglon WHERE IdTicket), 0) + 1`. Hay índice único (IdTicket, Renglon). Al borrar una línea queda un hueco en la numeración |
| `TipoBusqueda` | `CODIGO` / `NOMBRE` / `NUEVO` (modo actual) |
| `IdProductoOdoo` | NULL si es NUEVO; si no, el id del catálogo vigente |
| `EsNuevoProducto` | modo = NUEVO |
| `CodigoBarrasOriginal` | `txtCodigoProducto` (código Odoo o, en NUEVO, el capturado) |
| `CodigoBarrasActual` | NUEVO → `txtCodigoNuevoProducto`; con cambio de código → `txtNuevoCodigo`; si no, igual al original |
| `CambioCodigoBarras` | casilla |
| `NombreBase`, `SaborVariante`, `Contenido` | campos de NUEVO (NULL en los otros modos) |
| `NombreCompleto` | `txtNombreProducto` |
| `PrecioVentaOdoo` | snapshot del catálogo (NULL en NUEVO) |
| `PrecioVentaSugerido` | solo en NUEVO |
| `CantidadComprada` | Double |
| `IdPresentacion`, `PresentacionSnapshot`, `PiezasPorPresentacion` | columnas 0, 1 y 2 del combo (snapshot) |
| `TotalPiezas` | calculado |
| `ImporteBase`, `EsBonificacion`, `AplicaIEPS` | — |
| `TasaIEPS` | `0.08` si hay IEPS; si no, `0` (**fijo**) |
| `ImporteIEPS` | `ImporteConIEPS − ImporteBase` |
| `ImporteConIEPS`, `CostoPorPresentacion`, `CostoPorPieza` | calculados |
| `CosteOdoo` | snapshot (NULL en NUEVO) |
| `DiferenciaCoste` | `txtDiferenciaCosto` (NULL si no se comparó) |
| `DiferenciaCostePct` | `(costoPieza − coste)/coste × 100` si coste > 0; si no, NULL. Double sin redondear |
| `AlertaDiferenciaCoste` | `True` si se mostró el mensaje de alerta (texto de `lblAlertaCosto` no vacío) |
| `FechaAlta` | `Now()` |

El id de la línea nueva se obtiene con `DMax(IdDetalle)` de toda la tabla. No es seguro con varios usuarios.

### 6.3 Pendientes administrativos que genera cada línea (`SICOT_07_CrearPendientes`)

| Condición (evaluada sobre el formulario) | INSERT |
|---|---|
| modo = NUEVO | `SICOT_NUEVOS_PRODUCTOS (IdDetalle, Estado='PENDIENTE', FechaGenerado=Now)` |
| `chkCambioCodigo` | `SICOT_CAMBIOS_CODIGO (IdDetalle, CodigoAnterior=txtCodigoProducto, CodigoNuevo=txtNuevoCodigo, 'PENDIENTE', Now)` |
| modo ≠ NUEVO Y sin bonificación Y `CosteOdoo > 0` Y `CostoPorPieza > CosteOdoo` | `SICOT_CAMBIOS_PRECIO` (ver abajo) |

```text
diferencia = CostoPorPieza − CosteOdoo                          // Currency (4 decimales)
PrecioVentaNuevoCalculado = PrecioVentaOdoo + diferencia        // traslada los PESOS, no el margen
INSERT SICOT_CAMBIOS_PRECIO (IdDetalle, CosteAnteriorOdoo=CosteOdoo, CosteNuevoTicket=CostoPorPieza,
       DiferenciaCoste, PrecioVentaAnteriorOdoo=PrecioVentaOdoo, PrecioVentaNuevoCalculado, 'PENDIENTE', Now)
```

- Solo se genera cuando el costo **sube**, aunque sea $0.0001. Al abrir los buzones, la sincronización borra los que no suben al menos $0.01 tras redondear a 2 decimales (ver `06_buzones_y_seguimiento.md`).
- No hay redondeo comercial. Ejemplo real: PV $18 + $0.8616 → **$18.8616**.
- Nada de esto depende del umbral de alerta.

---

## 7. Editar y eliminar líneas

**Editar** (`SICOT_07_EditarLinea`, con doble clic en `lstDetalle` o con el botón):

1. Lee la línea de la BD.
2. `CambiarModo(TipoBusqueda)` (para `SURTIDA` no hay rama y el modo queda en "SURTIDA").
3. Repone todos los controles desde la línea, incluido el snapshot de coste y precio. **No** se vuelve a consultar el catálogo.
4. `txtIdDetalle = id`.

Al guardar (`ActualizarLinea`) se hace UPDATE de todos los campos con los valores del formulario, más `FechaModificacion=Now()`. Luego se ejecuta `DELETE` en los tres buzones `WHERE IdDetalle=id` y `CrearPendientes(id)`. **Se borran y regeneran los pendientes aunque ya estuvieran ELABORADOS**, así que un pendiente elaborado vuelve a aparecer como PENDIENTE.

> Bug: al editar una línea `SURTIDA`, `CantidadComprada` contiene **piezas** y `PiezasPorPresentacion` contiene las piezas de la caja. El recálculo multiplica las dos: ticket 233, línea 2 → 20 × 100 = **2,000 piezas**, costo por pieza $0.025.

**Eliminar** (`SICOT_07_EliminarLinea`): pide confirmación y luego ejecuta `DELETE` en CAMBIOS_PRECIO, CAMBIOS_CODIGO, NUEVOS_PRODUCTOS y la línea, aunque los pendientes estén ELABORADOS.

---

## 8. Totales del ticket (`SICOT_07_RecalcularTotales`)

Se ejecuta después de cada cambio:

```text
n            = COUNT(*)            de las líneas del ticket
totalBase    = SUM(ImporteBase)
totalConIEPS = SUM(ImporteConIEPS)
dif          = CCur(Round(ImporteTotalTicket − totalConIEPS, 2))
UPDATE SICOT_TICKETS SET TotalProductos=n, ImporteCapturadoBase=totalBase,
       ImporteCapturadoConIEPS=totalConIEPS, DiferenciaTicket=dif, FechaUltimaModificacion=Now()
```

`TotalProductos` es el **número de líneas**, no de piezas. Se muestra en `txtResumenProductos`, `txtResumenCapturado` y `txtResumenDiferencia`.

La lista `lstDetalle` muestra: Producto (con la marca de bonificación), Cantidad (piezas si es SURTIDA), Presentación ("PIEZA (CAJA SURTIDA)" si es SURTIDA), Piezas, Importe, Costo presentación, Costo pieza y Costo Odoo, con formato `$#,##0.00`.

---

## 9. Finalizar ticket (`SICOT_07_FinalizarTicket`)

```text
si txtIdTicket = 0                → "No hay ticket guardado."
ActualizarTicket(); RecalcularTotales()
si COUNT(líneas) = 0              → "El ticket no tiene productos."
si RutaComprobante vacía          → "Debe adjuntar el comprobante."   (no se verifica que el archivo exista)
dif = txtResumenDiferencia
si Abs(dif) >= 0.005              → "No se puede registrar. Diferencia actual: $X"
confirmar "La diferencia es $0.00. ¿Registrar ticket?"
UPDATE SICOT_TICKETS SET EstadoTicket='CAPTURADO', EstadoRegistroOdoo='PENDIENTE', FechaRegistroOdoo=Null,
       FechaFinalizacion=Now(), FechaUltimaModificacion=Now()
LimpiarTodo(); nuevo folio; fecha de hoy
```

Como `dif` ya viene redondeada a 2 decimales, la regla real es: **la suma de `ImporteConIEPS` redondeada a centavos debe ser igual al total pagado**. Los 210 tickets CAPTURADOS cumplen `DiferenciaTicket = 0`.

En la práctica, para cuadrar un ticket con IEPS el capturista ajusta los importes base hasta que `Σ Round(base×1.08, 4)` cuadre al centavo con el ticket.

---

## 10. Otras acciones

| Botón | Función | Efecto |
|---|---|---|
| Guardar avance | `GuardarAvance` | Valida proveedor y total > 0; luego INSERT o UPDATE del encabezado |
| Nuevo ticket | `NuevoTicket` | Guarda el encabezado, limpia todo y genera un folio nuevo. **El ticket anterior queda EN CAPTURA** |
| Regresar | `Regresar` | Guarda el encabezado, cierra y abre el menú |
| Ver comprobante | `VerComprobante` | `FollowHyperlink` de la ruta, si existe |

---

## 11. Flujo de teclado previsto

```text
[Proveedor] → [Total] → [Adjuntar] → escanear código + Enter → [Cantidad] → [Presentación] → [Importe] → [IEPS] → Agregar
                                    └── vuelve a modo CÓDIGO con el foco en búsqueda ──┘
```
