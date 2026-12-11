# 02. Carga de la base de Odoo

Fuente: `codigo/vba/SICOT_04_Carga_Base_Odoo.bas` (función `SICOT_04_CargarArchivo`, líneas 291–610), `SICOT_06_Estado_Actualizacion_Odoo.bas` y `SICOT_05_Historial_Cargas_Odoo.bas`.
Pantalla: `frmSICOT_CargarOdoo`. Solo la ve el rol ADMINISTRADOR.

SICOT no se conecta a Odoo. Lee un Excel exportado a mano desde Odoo y con él **reemplaza por completo** el catálogo local (`SICOT_PRODUCTOS_ODOO`). Ese catálogo es la referencia para buscar productos, conocer el **coste vigente** y el **precio de venta vigente**, y armar la lista de **proveedores** (categorías POS).

---

## 1. Archivo que se espera

### 1.1 Cómo se exporta de Odoo

Desde Odoo se exporta la lista de **Variantes de producto** (`product.product`) a Excel. El historial real muestra estos nombres de archivo:

| Carga | Archivo | Tipo detectado | Registros |
|---|---|---|---|
| 1 | `Producto (product.product) (39).xlsx` | PRODUCTO | 741 |
| 2–9 | `Variantes de producto (product.product) (N).xlsx` | VARIANTES DE PRODUCTO | 2,075 → 2,214 |

En la práctica solo se usa el formato **Variantes de producto**: una fila por variante, con su propio código de barras.

### 1.2 Hoja y encabezados

- Se lee **solo la primera hoja** (`Worksheets(1)`).
- Se usa `UsedRange.Value2`. **La fila 1 del rango usado debe ser la de encabezados.** No se buscan encabezados en otras filas.
- Debe haber al menos 2 filas (encabezado + 1 producto). Si no, falla con "El archivo no contiene productos para cargar".
- Las columnas se localizan **por nombre**, no por posición. El orden no importa y las columnas extra se ignoran.

### 1.3 Columnas reconocidas (texto literal del código)

Cada columna acepta varios nombres posibles. Se elige **la primera columna, de izquierda a derecha, que coincida con cualquiera de ellos** después de normalizar (ver 1.4).

| Campo SICOT | Obligatoria | Encabezados aceptados | Destino |
|---|---|---|---|
| Código de barras | **Sí** | `Código de barras`, `Codigo de barras`, `Código barras`, `Codigo barras` | `CodigoBarras` |
| Nombre | **Sí** | `Nombre` | `Nombre` |
| Variantes | No | `Valores de las variantes`, `Valor de las variantes`, `Valores variantes`, `Variantes` | `ValoresVariantes` |
| Precio de venta | **Sí** | `Precio de venta`, `Precio venta` | `PrecioVenta` |
| Coste | **Sí** | `Coste`, `Costo` | `Coste` |
| Proveedor | **Sí** | `Categoría de de Punto de venta`, `Categoria de de Punto de venta`, `Categoría de Punto de venta`, `Categoria de Punto de venta` | `CategoriaPuntoVenta` |

- "Obligatoria" significa que **el encabezado debe existir**. Las celdas pueden venir vacías (ver 1.5).
- Si falta cualquier columna obligatoria, la carga se cancela **sin tocar la base** y la pantalla marca en rojo "NO ENCONTRADO" junto al campo que falta.
- Otras columnas que trae el export de Odoo, como `Referencia interna`, se ignoran. La tabla residual `Sheet1$_ErroresDeImportación` (992 filas) muestra que alguna vez se intentó importar a mano con `TransferSpreadsheet` y fallaron `Referencia interna` (170) y `Valores de las variantes` (822) por conversión de tipo. Por eso el módulo lee con Excel COM.

Ejemplo mínimo válido (formato Variantes):

| Referencia interna | Nombre | Valores de las variantes | Código de barras | Precio de venta | Coste | Categoría de Punto de venta |
|---|---|---|---|---|---|---|
| | Mini paletas | Sabor: Coco | | 15 | 10 | Helados |
| | Coca Cola 600 ml | | 7501055300075 | 18 | 14.2 | Coca Cola |

Archivos de prueba en `datos/odoo_muestra/`:

- `Variantes de producto (product.product) - reconstruido.xlsx`: las 2,214 filas de la carga vigente, reconstruidas desde la tabla. El orden de columnas es supuesto, pero no importa porque se detectan por nombre.
- `odoo_casos_borde_formato_PRODUCTO.xlsx`: encabezado con NBSP (`Precio de venta`), encabezado "de de", fila sin nombre, comillas, `$1,234.50`, coste no numérico y espacios sobrantes.
- `odoo_invalido_sin_coste.xlsx`: le falta la columna obligatoria `Coste`, así que debe rechazarse.

### 1.4 Normalización de encabezados (`SICOT_04_NormalizarEncabezado`)

Se aplica igual al encabezado del Excel y al candidato, y luego se comparan con `=`:

```text
s = minúsculas(texto)
s = reemplazar Chr(160) y ChrW(160) (NBSP) por " "
s = reemplazar TAB, CR, LF por " "
s = reemplazar á→a é→e í→i ó→o ú→u ü→u ñ→n
s = trim(s)
mientras s contenga "  ": s = reemplazar "  " por " "
```

Equivalente en Go:

```go
func normalizarEncabezado(s string) string {
    s = strings.ToLower(s)
    s = strings.NewReplacer(" ", " ", "\t", " ", "\r", " ", "\n", " ",
        "á", "a", "é", "e", "í", "i", "ó", "o", "ú", "u", "ü", "u", "ñ", "n").Replace(s)
    return strings.Join(strings.Fields(s), " ")
}
```

> `strings.Fields` también colapsa otros espacios Unicode. Para este caso es equivalente.

### 1.5 Tipo de reporte detectado

```text
si el encabezado REAL de la columna proveedor contiene "de de" (sin distinguir mayúsculas)
    tipoReporte = "PRODUCTO"           // export "Producto (product.product)", que trae ese error tipográfico
si no
    tipoReporte = "VARIANTES DE PRODUCTO"
```

Solo se guarda como dato informativo en `SICOT_CARGAS_ODOO.TipoReporteDetectado`. No cambia la lógica de la carga.

### 1.6 Conversión de cada celda

| Campo | Regla | Función |
|---|---|---|
| `Nombre` | `Trim`. **Si queda vacío, la fila se omite** y se cuenta como omitida | — |
| `CodigoBarras` | Null o vacío → `""` (se guarda NULL). **Si la celda es numérica, `Format(valor,"0")`**, es decir entero sin decimales ni notación científica. Si es texto, `Trim` | `SICOT_04_ValorTexto` |
| `ValoresVariantes` | `Trim`. Vacío → NULL | — |
| `NombreCompleto` | `Trim(Nombre & " " & Variantes)`. Si no hay variantes, igual a `Nombre` | `SICOT_04_FormarNombreCompleto` |
| `PrecioVenta`, `Coste` | Vacío → 0. Numérico → `CCur(valor)`. Texto → quitar `$` y `,` y aplicar `CCur`. **Si falla, 0** (sin error) | `SICOT_04_ValorMoneda` |
| `CategoriaPuntoVenta` | `Trim`. Vacío → NULL | — |
| `Activo` | Siempre `True` | — |
| `FechaCarga` | `Now()` | — |

Consecuencias que hay que replicar o corregir a propósito:

- Un código de barras que Excel guardó como número pierde los ceros a la izquierda (`0012345678905` → `12345678905`). El código no lo corrige.
- `CCur` redondea a 4 decimales con redondeo bancario.
- Un coste no numérico como `abc` se guarda como **0 sin aviso**.
- No hay validación de duplicados por código de barras. En la carga vigente no hay duplicados, pero el código no los impide. La búsqueda por código usa `DLookup`, que devuelve el primero que encuentre.
- Las filas sin nombre y con código se pierden sin aviso, aparte del contador de omitidos.

---

## 2. Algoritmo completo de la carga (al pie de la letra)

```text
1. Validar que se eligió un archivo y que existe (Dir).
2. Confirmar: "Se cargará este archivo como la NUEVA BASE VIGENTE…" [Sí/No, por defecto No].
3. Abrir Excel COM, solo lectura: Workbooks.Open(ruta, UpdateLinks=False, ReadOnly=True).
   Datos = Worksheets(1).UsedRange.Value2   (matriz 1-based)
   si filas < 2 → error "El archivo no contiene productos para cargar."
4. Localizar las columnas (1.3). Mostrar en pantalla el encabezado real encontrado o "NO ENCONTRADO".
   si falta Codigo, Nombre, Precio, Coste o Proveedor → cerrar Excel, avisar y TERMINAR (sin cambios).
5. tipoReporte (1.5).
6. Primera pasada (validación), r = 2..filas:
      nombre vacío → totalOmitidos++
      si no        → totalValidos++, y agregar UCase(proveedor) a un diccionario si no está vacío
   si totalValidos = 0 → avisar y TERMINAR (sin cambios).
7. UPDATE SICOT_CARGAS_ODOO SET EsVigente=False WHERE EsVigente=True
8. INSERT SICOT_CARGAS_ODOO (FechaCarga=Now, NombreArchivo, RutaArchivoOrigen, TipoReporteDetectado,
       TotalRegistros=totalValidos, UsuarioCarga='ADMINISTRADOR' (FIJO), EsVigente=True)
   idCarga = DMax(IdCargaOdoo)
9. DELETE FROM SICOT_PRODUCTOS_ODOO          ← se borra TODO el catálogo anterior
10. Segunda pasada, r = 2..filas: si el nombre no está vacío → INSERT SICOT_PRODUCTOS_ODOO (1.6)
11. UPDATE SICOT_CONFIG SET EstadoBaseOdoo='ACTUALIZADA', FechaUltimaCargaOdoo=Now,
       IdUltimaCargaOdoo=idCarga, RequiereActualizarOdoo=False,
       MotivoActualizacionOdoo=Null, FechaSolicitudActualizacion=Null
12. Cerrar Excel. Mostrar: tipo, cargados, omitidos y proveedores distintos (tamaño del diccionario).
13. Refrescar el estado de la pantalla y el indicador del menú.
```

Puntos críticos:

- **No hay transacción.** Si falla a la mitad del paso 10, la base queda con el catálogo **parcial** y con la carga nueva marcada como vigente. El manejador de errores solo cierra Excel.
- Los productos de cargas anteriores **no se conservan**. `SICOT_CARGAS_ODOO` guarda solo metadatos. La FK `REL_CARGA_PRODUCTOS` no tiene cascada, pero como se borra todo antes de insertar, nunca quedan productos de otra carga.
- Los tickets guardan `IdCargaOdooUsada`, y cada línea guarda un snapshot de `CosteOdoo` y `PrecioVentaOdoo`. Ese snapshot es la única forma de reconstruir contra qué se comparó.
- `IdProductoOdoo` es un autonumérico de SICOT, **no** el id de Odoo. Cambia en cada carga (la carga vigente va de 15912 en adelante). `SICOT_TICKET_DETALLE.IdProductoOdoo` de tickets viejos apunta a ids que **ya no existen**. Para cruzar con el catálogo hay que usar el código de barras o el nombre.

---

## 3. Estado de actualización Odoo (semáforo)

Campos en `SICOT_CONFIG`: `EstadoBaseOdoo`, `RequiereActualizarOdoo`, `MotivoActualizacionOdoo`, `FechaSolicitudActualizacion`, `FechaUltimaCargaOdoo` e `IdUltimaCargaOdoo`.

```text
SIN CARGA               si FechaUltimaCargaOdoo es Null, o IdUltimaCargaOdoo es Null, o COUNT(SICOT_PRODUCTOS_ODOO)=0
REQUIERE ACTUALIZACION  si no, y RequiereActualizarOdoo = True
BASE ODOO ACTUALIZADA   en otro caso
```

`SICOT_06_MarcarRequiereActualizacion(motivo)` se llama al marcar ELABORADO un nuevo producto, un cambio de precio o un cambio de código:

```text
anterior = MotivoActualizacionOdoo
si anterior vacío                  → final = motivo
si anterior ya contiene motivo     → final = anterior          (InStr, sin distinguir mayúsculas)
si no                              → final = anterior & vbCrLf & "- " & motivo
UPDATE SICOT_CONFIG SET EstadoBaseOdoo='REQUIERE ACTUALIZACION', RequiereActualizarOdoo=True,
       MotivoActualizacionOdoo=final, FechaSolicitudActualizacion=Now()
```

Estado real hoy: `REQUIERE ACTUALIZACION`, con este motivo: `"Se elaboro un NUEVO PRODUCTO en Odoo.\n- Se elaboro un CAMBIO DE PRECIO en Odoo."`.

El menú muestra ✔ verde si el estado es ACTUALIZADA y "!" ámbar en cualquier otro caso, junto con la fecha de la última carga y el número de registros.

**Ninguna pantalla bloquea la captura** cuando el estado es SIN CARGA o REQUIERE ACTUALIZACION. Solo se avisa.

---

## 4. Historial de cargas (`SICOT_05`)

Muestra una lista de `SICOT_CARGAS_ODOO` ordenada por fecha descendente. Al seleccionar una carga se ven sus datos, y se puede exportar a Excel con una carpeta elegida. Es de solo lectura.

---

## 5. Lo que hay hoy en el catálogo (carga 9, 3 nov 2026)

| Métrica | Valor |
|---|---|
| Productos | 2,214 |
| Categorías POS (proveedores) distintas | 63 (+310 productos sin categoría) |
| Sin código de barras | 198 |
| Códigos duplicados | 0 |
| Coste = 0 | 28 · PV = 0: 4 |
| Con `ValoresVariantes` | 894, en 193 familias (mismo `Nombre`) |
| Margen bruto (PV−Coste)/PV | p10 14.4 % · mediana 20.6 % · p90 36.4 % |
| Longitud del código | 13 dígitos: 1,579 · 8: 141 · 12: 126 · 11: 42 · 7: 40 · 1–6: 82 (códigos internos) |

Formato de `ValoresVariantes`, tal como lo exporta Odoo: `Atributo: Valor`. Si hay varios atributos van separados por `, `, por ejemplo `Sabor: Fresa, Tamaño: Grande`. Atributos vistos: Sabor (725), Aroma (48), Cigarrillos (45), Presentación (41), Color (25) y Tamaño (10). Hay valores que contienen comas, como `Sabor: limón y habanero`, así que **no conviene partir por coma a ciegas**.

Categorías con más productos: Abarrotes en general 320 · (vacío) 310 · Sabritas 130 · Grupo Bimbo / Bimbo 122 · Higiene personal 108 · Corona 87 · Barcel 80 · Coca Cola 74 · Bonafont/Danone 70 · Dulces 69.

> Los productos **sin categoría** no aparecen como proveedor en el combo, pero sí se pueden buscar y capturar en cualquier ticket. El proveedor del ticket y la categoría del producto **no se validan entre sí**.

---

## 6. Checklist para replicar el importador en Stockion

- [ ] Detectar columnas por nombre normalizado (1.4) con la misma lista de alias (1.3).
- [ ] Rechazar el archivo si falta una columna obligatoria e indicar cuál.
- [ ] Omitir y contar las filas sin nombre.
- [ ] Leer el código de barras **como texto**. Avisar si una celda es numérica (posibles ceros perdidos).
- [ ] Parsear el dinero con `$` y `,`, y **reportar** los valores no numéricos en lugar de convertirlos a 0 en silencio.
- [ ] Detectar códigos de barras duplicados.
- [ ] Hacer toda la carga en **una transacción**.
- [ ] Conservar el histórico de catálogos o guardar un snapshot en la línea de compra, como ya hace SICOT.
