# 06. Buzones administrativos, seguimiento y exportación a Excel

Fuente: `codigo/vba/SICOT_10_Reportes_Seguimiento_Admin.bas`.
Pantallas: `frmSICOT_RepNuevosProductos`, `frmSICOT_RepCambiosPrecio`, `frmSICOT_RepCambiosCodigo`, `frmSICOT_RepComprasPendientes` y `frmSICOT_RepElaborados`. Solo ADMINISTRADOR.
Los formularios `frmSICOT_Reporte*` son una versión anterior que el menú ya no usa.

Los buzones son la "lista de tareas" que el administrador ejecuta **a mano en Odoo**. Después marca cada tarea como ELABORADO.

---

## 1. Al abrir cualquier buzón: sincronización (`SICOT_10_SincronizarPendientesDesdeDetalle`)

Se ejecuta **siempre** antes de mostrar o exportar. Repara los pendientes a partir del detalle:

```sql
-- 1) Compras: tickets capturados sin estado Odoo
UPDATE SICOT_TICKETS SET EstadoRegistroOdoo='PENDIENTE'
WHERE EstadoTicket='CAPTURADO' AND (EstadoRegistroOdoo IS NULL OR EstadoRegistroOdoo='');

-- 2) Nuevos productos faltantes
INSERT INTO SICOT_NUEVOS_PRODUCTOS (IdDetalle, Estado, FechaGenerado)
SELECT D.IdDetalle, 'PENDIENTE', Nz(D.FechaAlta, Now())
FROM SICOT_TICKET_DETALLE D LEFT JOIN SICOT_NUEVOS_PRODUCTOS N ON D.IdDetalle=N.IdDetalle
WHERE D.EsNuevoProducto=True AND N.IdDetalle IS NULL;

-- 3a) Borrar cambios de precio PENDIENTES que no suben al menos un centavo
DELETE FROM SICOT_CAMBIOS_PRECIO
WHERE Estado='PENDIENTE' AND Round(Nz(CosteNuevoTicket,0),2) <= Round(Nz(CosteAnteriorOdoo,0),2);

-- 3b) Crear cambios de precio faltantes (con valores redondeados a 2 decimales)
INSERT INTO SICOT_CAMBIOS_PRECIO (IdDetalle, CosteAnteriorOdoo, CosteNuevoTicket, DiferenciaCoste,
       PrecioVentaAnteriorOdoo, PrecioVentaNuevoCalculado, Estado, FechaGenerado)
SELECT D.IdDetalle, Round(D.CosteOdoo,2), Round(D.CostoPorPieza,2),
       Round(D.CostoPorPieza,2) - Round(D.CosteOdoo,2),
       Nz(D.PrecioVentaOdoo,0),
       Nz(D.PrecioVentaOdoo,0) + (Round(D.CostoPorPieza,2) - Round(D.CosteOdoo,2)),
       'PENDIENTE', Nz(D.FechaAlta, Now())
FROM SICOT_TICKET_DETALLE D LEFT JOIN SICOT_CAMBIOS_PRECIO C ON D.IdDetalle=C.IdDetalle
WHERE Nz(D.EsNuevoProducto,False)=False
  AND Round(Nz(D.CosteOdoo,0),2) > 0
  AND Round(Nz(D.CostoPorPieza,0),2) > Round(Nz(D.CosteOdoo,0),2)
  AND C.IdDetalle IS NULL;

-- 4) Cambios de código faltantes
INSERT INTO SICOT_CAMBIOS_CODIGO (IdDetalle, CodigoAnterior, CodigoNuevo, Estado, FechaGenerado)
SELECT D.IdDetalle, D.CodigoBarrasOriginal, D.CodigoBarrasActual, 'PENDIENTE', Nz(D.FechaAlta, Now())
FROM SICOT_TICKET_DETALLE D LEFT JOIN SICOT_CAMBIOS_CODIGO C ON D.IdDetalle=C.IdDetalle
WHERE Nz(D.CambioCodigoBarras,False)=True AND C.IdDetalle IS NULL;
```

Efectos que no son obvios:

- La regla 3b **no excluye bonificaciones** de forma explícita, pero no les afecta porque su costo es 0.
- La sincronización **incluye líneas de tickets EN CAPTURA**. Un renglón todavía no finalizado ya aparece en los buzones de precio, código y nuevos.
- Si un cambio de precio se borró en 3a y la línea sigue subiendo ≥ 1 centavo, se regenera en 3b.
- Después de la sincronización se borran y recrean los QueryDefs `SICOT_Q_10_NUEVOS`, `_PRECIOS`, `_CODIGOS`, `_COMPRAS` y `_ELABORADOS` con el SQL de §2. Son el `RowSource` de la lista. En el archivo entregado no existe ninguna consulta guardada, así que se generan en tiempo de ejecución.

## 2. Contenido de cada buzón (SQL literal)

### 2.1 Nuevos productos (`Estado='PENDIENTE'`, orden `FechaGenerado DESC`)

| Columna | Origen |
|---|---|
| ID | `N.IdNuevoProducto` |
| FOLIO | `T.FolioSistema` |
| PRODUCTO | `D.NombreCompleto` |
| CODIGO | `D.CodigoBarrasActual` |
| PRESENTACION | `D.PresentacionSnapshot` |
| PZAS/PRESENT | `D.PiezasPorPresentacion` |
| COSTO PRESENT | `D.CostoPorPresentacion` |
| COSTO/PZA | `D.CostoPorPieza` |
| PV SUGERIDO | `D.PrecioVentaSugerido` |
| TOTAL PIEZAS | `D.TotalPiezas` |
| PROVEEDOR | `T.Proveedor` |
| GENERADO | `N.FechaGenerado` |

### 2.2 Cambio de precio

ID (`C.IdCambioPrecio`) · FOLIO · PRODUCTO · CODIGO (`CodigoBarrasActual`) · COSTO PRESENT · COSTO ODOO/PZA (`CosteAnteriorOdoo`) · COSTO NUEVO/PZA (`CosteNuevoTicket`) · DIFERENCIA · PV ANTERIOR · PV NUEVO · GENERADO.

### 2.3 Cambio de código

ID · FOLIO · PRODUCTO · CODIGO ANTERIOR · CODIGO NUEVO · PROVEEDOR · ESTADO · GENERADO.

### 2.4 Compras pendientes de registrar (en pantalla)

`WHERE EstadoTicket='CAPTURADO' AND EstadoRegistroOdoo='PENDIENTE' ORDER BY FechaFinalizacion DESC`
ID · FECHA · FOLIO · PROVEEDOR · PRODUCTOS (líneas) · TOTAL · CAPTURADO · REGISTRADO SICOT (`FechaFinalizacion`).

### 2.5 Elaborados / seguimiento (`UNION ALL`, orden `ELABORADO DESC`)

| TIPO | ID | DESCRIPCION | GENERADO | ELABORADO |
|---|---|---|---|---|
| NUEVO PRODUCTO | IdNuevoProducto | NombreCompleto | FechaGenerado | FechaElaborado |
| CAMBIO PRECIO | IdCambioPrecio | NombreCompleto | FechaGenerado | FechaElaborado |
| CAMBIO CODIGO | IdCambioCodigo | NombreCompleto | FechaGenerado | FechaElaborado |
| COMPRA REGISTRADA | IdTicket | Proveedor | FechaFinalizacion | FechaRegistroOdoo |

También muestra FOLIO y ESTADO. Es solo de consulta.

## 3. Marcar ELABORADO (`SICOT_10_MarcarSeleccionElaborado(tipo)`)

Pide confirmar "¿Confirma que esta actividad ya fue realizada en Odoo?" y luego, según el tipo:

| Tipo | UPDATE | Además |
|---|---|---|
| NUEVO | `SICOT_NUEVOS_PRODUCTOS SET Estado='ELABORADO', FechaElaborado=Now()` | `SICOT_06_MarcarRequiereActualizacion("Se elaboro un NUEVO PRODUCTO en Odoo.")` |
| PRECIO | `SICOT_CAMBIOS_PRECIO …` | "…CAMBIO DE PRECIO…" |
| CODIGO | `SICOT_CAMBIOS_CODIGO …` | "…CAMBIO DE CODIGO…" |
| COMPRA | `SICOT_TICKETS SET EstadoRegistroOdoo='ELABORADO', FechaRegistroOdoo=Now()` | No cambia el estado de la base Odoo |

- Se marca **un registro a la vez**. No hay selección múltiple ni opción para deshacer.
- `UsuarioElabora` nunca se llena, y en tickets `UsuarioRegistroOdoo` tampoco.
- Marcar una compra como ELABORADO **no verifica** que antes se hayan elaborado sus productos nuevos o sus cambios de precio.

Filtro de búsqueda en cada buzón: texto `LIKE *x*` sobre folio, producto o proveedor. El contador muestra el número real de pendientes.

## 4. Exportación a Excel

Carpeta: `CurrentProject.Path & "\REPORTES SICOT\AAAA\MM-MES\AAAA-MM-DD\"`, por ejemplo `REPORTES SICOT\2026\11-NOVIEMBRE\2026-11-18\`. Los meses van en mayúsculas y en español. **No usa `SICOT_CONFIG.RutaReportes`**: siempre toma la carpeta donde está el `.accdb`.

| Botón | Archivo | SQL |
|---|---|---|
| Exportar (Nuevos) | `NUEVOS_PRODUCTOS_aaaammdd_hhnnss.xlsx` | §2.1 |
| Exportar (Precio) | `CAMBIO_PRECIO_…` | §2.2 |
| Exportar (Código) | `CAMBIO_CODIGO_…` | §2.3 |
| Exportar (Compras) | `COMPRAS_PENDIENTES_…` | **detalle línea por línea** (§4.1) |
| Exportar (Elaborados) | `ELABORADOS_SEGUIMIENTO_…` | §2.5 |
| Exportar todos | los 5 con el mismo sello; compras como `COMPRAS_PENDIENTES_DETALLE_…` | — |

### 4.1 Compras pendientes: columnas del Excel (para capturar la compra en Odoo)

`WHERE EstadoTicket='CAPTURADO' AND EstadoRegistroOdoo='PENDIENTE' ORDER BY FechaFinalizacion, Renglon, IdDetalle`

```text
FECHA TICKET, FOLIO SICOT, PROVEEDOR, TOTAL TICKET, REGISTRADO SICOT, RENGLON,
CODIGO BARRAS (CStr de CodigoBarrasActual), PRODUCTO, CANTIDAD COMPRADA, PRESENTACION,
PIEZAS POR PRESENTACION, TOTAL PIEZAS, IMPORTE BASE, APLICA IEPS, TASA IEPS, IMPORTE IEPS,
IMPORTE CON IEPS, COSTO POR PRESENTACION, COSTO POR PIEZA, COSTO ODOO, DIFERENCIA COSTO,
DIFERENCIA COSTO PCT, PRECIO VENTA ODOO, PRECIO VENTA SUGERIDO, NUEVO PRODUCTO, CAMBIO CODIGO,
CODIGO ORIGINAL, CODIGO ACTUAL, TIPO CAPTURA
```

El Excel se escribe con COM celda por celda (`SICOT_10_EscribirRecordsetExcel`). El formato depende del título de la columna:

- Las columnas `CODIGO*` van con formato `@` (texto) para conservar los ceros.
- `RENGLON`, `PRODUCTOS`, `PIEZAS`, `CANTIDAD COMPRADA` y las de piezas usan `0`. Si una cantidad tuviera decimales, se vería redondeada.
- `TASA IEPS` y `DIFERENCIA COSTO PCT` usan `0.00%`. **Bug:** `DiferenciaCostePct` ya viene multiplicado por 100, así que Excel muestra, por ejemplo, 5.9 como **590.00 %**. `TasaIEPS` (0.08 → 8.00 %) sí sale bien.
- Las de costo, PV e importe usan `$#,##0.00;-$#,##0.00`. El encabezado va en negritas y las columnas se ajustan con `AutoFit`.

## 5. Estado real de los buzones

| Buzón | Pendientes | Elaborados |
|---|---|---|
| Nuevos productos | 0 | 66 |
| Cambio de precio | 2 | 138 |
| Cambio de código | 1 | 4 |
| Compras por registrar | 101 tickets | 109 tickets |
