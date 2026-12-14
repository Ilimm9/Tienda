# 11. Equivalencias SICOT → Stockion y uso de los datos de prueba

Este documento cruza SICOT con el dominio `compra` que ya existe en `backend/internal/domain/compra` (`CompraProveedor`, `CompraProveedorDetalle`, `CostoFinal`, `CatalogoTasas`). **No propone cambios de esquema.** Cualquier cambio debe ser aditivo, según `AGENTS.md`.

## 1. Conceptos

| SICOT | Stockion (actual) | Nota |
|---|---|---|
| `SICOT_TICKETS` | `compras_proveedor` | `TipoDocumento = TICKET`; `FolioSistema` ≈ `FolioDocumento` |
| `Proveedor` (texto = categoría POS de Odoo) | `ProveedorID` (catálogo propio) | Hay que mapear las 63 categorías a proveedores |
| `ImporteTotalTicket` | `ImportePagado` / `Total` | SICOT exige cuadre al centavo antes de finalizar |
| `EstadoTicket` EN CAPTURA / CAPTURADO | — | Stockion no tiene borrador; SICOT sí lo tiene |
| `EstadoRegistroOdoo` | — | Solo tiene sentido mientras conviven con Odoo |
| `SICOT_TICKET_DETALLE` | `compras_proveedor_detalles` | Ver §2 |
| `SICOT_PRESENTACIONES` | `PiezasPorEmpaque` + `UnidadMedidaID` | SICOT tiene un catálogo global de presentaciones con nombre |
| `SICOT_PRODUCTOS_ODOO` (snapshot del catálogo) | productos del negocio | En Stockion el catálogo es propio |
| Buzón NUEVOS PRODUCTOS | `ProductoNuevo=true` en el detalle | — |
| Buzón CAMBIO DE PRECIO | dominio `precio` (propuesta de precio) | SICOT: PV + Δcosto en pesos |
| Buzón CAMBIO DE CÓDIGO | — | Código distinto al registrado |
| Bonificación | renglón con costo 0 | SICOT: `EsBonificacion` |
| Caja surtida | — | Reparto de un importe entre variantes (`docs/04`) |

## 2. Campos de la línea

| SICOT_TICKET_DETALLE | CompraProveedorDetalle |
|---|---|
| `CantidadComprada` (Double) | `CantidadEmpaques` (int) |
| `PiezasPorPresentacion` | `PiezasPorEmpaque` |
| `TotalPiezas` | `TotalPiezas` / `PiezasBuenas` |
| `ImporteBase` | `Subtotal` |
| `AplicaIEPS`/`TasaIEPS` (0.08 fijo) | `TasaIEPS` (catálogo 0–160 %) + `ImpuestosPorRenglon=true` |
| `ImporteIEPS` | `IEPS` (Stockion redondea a 2 decimales; SICOT a 4) |
| `CostoPorPresentacion` | `CostoEmpaque` |
| `CostoPorPieza` | `CostoPieza` / `CostoFinal()` |
| `CodigoBarrasActual` | `CodigoBarras` |
| `EsNuevoProducto` | `ProductoNuevo` |
| `CosteOdoo`, `PrecioVentaOdoo`, `DiferenciaCoste*`, `AlertaDiferenciaCoste` | — (snapshot de referencia y alerta) |

Diferencias de redondeo que hay que considerar al comparar resultados:

- SICOT calcula `ImporteConIEPS = Round(base × 1.08, 4)`. Stockion calcula `IEPS = Money(subtotal × tasa)` a 2 decimales.
- En SICOT, el ticket cuadra con `Round(total − Σ conIEPS, 2) = 0`.

## 3. Cargar los datos en Linux

```bash
cd app_muestra/sicot
createdb sicot_pruebas            # o usar la base de desarrollo
psql -d sicot_pruebas -f esquema/postgres_sicot_legacy.sql
psql -d sicot_pruebas -f esquema/postgres_cargar_csv.sql
psql -d sicot_pruebas -c "SET search_path TO sicot_legacy; SELECT estado_ticket, count(*) FROM sicot_tickets GROUP BY 1;"
```

> El DDL se generó automáticamente y **no se ha probado** contra un PostgreSQL real (no había Postgres en la máquina Windows). Las tablas van en el esquema aislado `sicot_legacy` para no tocar las de Stockion.

Consultas útiles:

```sql
SET search_path TO sicot_legacy;
-- Compras pendientes de registrar, línea por línea
SELECT t.folio_sistema, t.proveedor, d.renglon, d.codigo_barras_actual, d.nombre_completo,
       d.cantidad_comprada, d.presentacion_snapshot, d.total_piezas, d.importe_base,
       d.importe_con_ieps, d.costo_por_pieza, d.coste_odoo
FROM sicot_tickets t JOIN sicot_ticket_detalle d USING (id_ticket)
WHERE t.estado_ticket='CAPTURADO' AND t.estado_registro_odoo='PENDIENTE'
ORDER BY t.fecha_finalizacion, d.renglon;

-- Verificar la fórmula de costo por pieza
SELECT count(*) FILTER (WHERE abs(round(importe_con_ieps/total_piezas,4) - costo_por_pieza) > 0.0001)
FROM sicot_ticket_detalle WHERE total_piezas > 0;   -- esperado: 0
```

## 4. Casos de prueba sugeridos (con datos reales)

1. **Importador Odoo:** `datos/odoo_muestra/*.xlsx`. Debe aceptar el reconstruido (2,214 válidos, 63 categorías), aceptar el de casos borde con 1 omitido (fila sin nombre) y detectar el tipo PRODUCTO, y rechazar el que no tiene Coste.
2. **Cálculo de línea:** cada fila no `SURTIDA` de `SICOT_TICKET_DETALLE.csv` es un caso dorado (`docs/05` §8).
3. **Cuadre de ticket:** los 210 tickets CAPTURADOS tienen `Σ importe_con_ieps = importe_total_ticket` al centavo.
4. **Cambio de precio:** los 140 registros de `SICOT_CAMBIOS_PRECIO.csv` cumplen `pv_nuevo = pv_anterior + diferencia`.
5. **Caja surtida:** ticket 232 (4 sabores × 5 pz, $200, $10/pz). Agregar un caso con residuo, por ejemplo $100 / 3 variantes de 1 pz → 33.3333 + 33.3333 + 33.3334.
6. **Usuarios:** el hash de `SICOT2026` debe reproducirse con el algoritmo de `docs/09`. Sirve para migrar usuarios validando la contraseña una sola vez.
