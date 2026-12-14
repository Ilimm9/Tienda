# 10. Bugs, inconsistencias y riesgos (verificados en código y datos)

Severidad: 🔴 afecta datos o dinero · 🟠 afecta operación · 🟡 calidad o mantenimiento.

| # | Sev. | Problema | Dónde | Evidencia |
|---|---|---|---|---|
| 1 | 🔴 | **Umbral de alerta en escala equivocada.** Config guarda 0.15 y la captura compara `pct` (0–100) contra 0.15, así que alerta con cualquier diferencia ≥ 0.15 % y exige confirmación. En caja surtida el umbral está fijo en 15 | `SICOT_07_EvaluarCosto`, `RequiereConfirmacionCosto`, `InsertarLineaSurtidaV18` | 343 líneas con alerta; 305 con diferencia < 15 % |
| 2 | 🔴 | **Editar una línea SURTIDA multiplica las piezas.** `CantidadComprada` guarda piezas y al recalcular se multiplica por las piezas de la caja | `SICOT_07_EditarLinea` + `RecalcularLinea` | Ticket 233, línea 2: 20 × 100 = 2,000 pz y costo $0.025 |
| 3 | 🔴 | **Editar o eliminar una línea borra pendientes ya ELABORADOS** y los regenera como PENDIENTE | `SICOT_07_ActualizarLinea`, `EliminarLinea` | Código |
| 4 | 🔴 | **Carga Odoo sin transacción.** Un error a la mitad deja el catálogo parcial y la carga marcada como vigente | `SICOT_04_CargarArchivo` | Código |
| 5 | 🔴 | **Valores no numéricos de coste o precio se cargan como 0 sin aviso.** Los códigos numéricos pierden los ceros a la izquierda | `SICOT_04_ValorMoneda`, `ValorTexto` | Código; 28 productos con coste 0 |
| 6 | 🟠 | **IEPS fijo en 8 %.** `TasaIEPSPredeterminada` no se usa. No hay IVA ni otras tasas de IEPS (refrescos, tabaco, etc.) | `RecalcularLinea`, `SQLInsertDetalle` | 452 líneas con 0.08 y 853 con 0 |
| 7 | 🟠 | **Auditoría falsa.** `UsuarioCaptura`, `UsuarioCarga` y `UsuarioModifica` se graban siempre como `'ADMINISTRADOR'`. `UsuarioElabora` y `UsuarioRegistroOdoo` nunca se llenan | Varios módulos | Los 211 tickets dicen ADMINISTRADOR (existe la capturista MARI) |
| 8 | 🟠 | **IDs por `DMax`** después de cada INSERT. Con dos usuarios a la vez se puede tomar el id de otro | 04, 07 | Código |
| 9 | 🟠 | **Folio calculado antes del INSERT.** Dos capturas simultáneas obtienen el mismo folio y la segunda falla por el índice único | `GenerarFolio` | Código |
| 10 | 🟠 | **Sin bloqueo de tickets.** Dos personas pueden continuar el mismo ticket | 08 | Código |
| 11 | 🟠 | **Caja surtida sin transacción.** Si falla, quedan líneas parciales (se detecta, pero no se revierte) | `RegistrarCajaSurtida` | Código |
| 12 | 🟠 | **El capturista puede eliminar tickets en captura** con todos sus pendientes, y sin transacción | `SICOT_08_EliminarTicketV6` | Código |
| 13 | 🟠 | **Precio sugerido sin margen ni redondeo.** PV nuevo = PV + Δcosto en pesos. Si el costo baja no se propone nada | `CrearCambioPrecio` | PV 18 → 18.8616 |
| 14 | 🟠 | **Dos versiones del cambio de precio.** La captura usa 4 decimales; la sincronización redondea a 2 y borra pendientes que suben menos de $0.01 | 07 vs 10 | 85 de 140 con 4 decimales |
| 15 | 🟠 | **Los buzones incluyen líneas de tickets EN CAPTURA.** Se puede aplicar un precio en Odoo por un ticket que luego se elimina | `SincronizarPendientesDesdeDetalle` | Código |
| 16 | 🟠 | **`RutaReportes` de config se ignora.** Siempre exporta junto al `.accdb` | `SICOT_10_RutaReportesHoy` | Código |
| 17 | 🟠 | **Comprobantes por ruta absoluta local.** No se copian; si el archivo se mueve, se pierde. No se valida que exista al finalizar | 07 | 206 rutas a `Downloads` de otra PC |
| 18 | 🟠 | **`IdProductoOdoo` cambia en cada carga.** Las líneas viejas apuntan a ids inexistentes | 04 | 1,050 de 1,239 líneas con id de cargas anteriores |
| 19 | 🟡 | **Excel: el % de diferencia sale ×100** (formato `0.00%` sobre un valor que ya está en %) | `SICOT_10_EscribirRecordsetExcel` | Código |
| 20 | 🟡 | **Continuar ticket no reinicia las casillas** de bonificación, cambio de código y caja surtida | `SICOT_08_ContinuarSeleccionadoV6` | Código |
| 21 | 🟡 | **Validación del total en AgregarLinea**: solo pide que sea numérico, no que sea > 0 | `ValidarLinea` | Código |
| 22 | 🟡 | **Precio sugerido de producto nuevo** acepta 0 o negativos | `ValidarLinea` | Código |
| 23 | 🟡 | **No se valida que el código de un producto NUEVO ya exista** en Odoo o en otros tickets; en caja surtida solo se valida contra la tabla temporal | 07 | Código |
| 24 | 🟡 | **El proveedor del ticket no se valida contra la categoría del producto** | 07 | Código |
| 25 | 🟡 | **Búsqueda por nombre solo por subcadena contigua**, sin partir en palabras ni ignorar acentos | `BuscarProducto` | Código |
| 26 | 🟡 | **Seguridad:** hash casero sin sal; mínimo 4 caracteres; clave inicial conocida; sin `AllowBypassKey=False`; tablas sin cifrar en el mismo archivo | 11, 13 | Hash verificado |
| 27 | 🟡 | **SQL por concatenación.** Se escapan las comillas casi siempre, no de forma uniforme | Todos | Código |
| 28 | 🟡 | **Restos de desarrollo:** `SICOT_SEGUIMIENTO_ADMIN` (vacía y sin uso), `Sheet1$_ErroresDeImportación`, formularios `frmSICOT_Reporte*` obsoletos, instaladores `_V9`…`_V22`, botones del módulo 13 sin conectar | — | Esquema |

## Qué conviene heredar

- Cuadre obligatorio del ticket al centavo y comprobante obligatorio.
- Snapshot en la línea de presentación, piezas, coste y PV de referencia.
- Costo por pieza siempre visible, con comparación y confirmación cuando la diferencia es grande (con el umbral corregido).
- Buzones PENDIENTE → ELABORADO con fechas y usuario.
- Caja surtida con reparto exacto (la última línea absorbe el residuo).
- Presentaciones que se inactivan en lugar de borrarse cuando ya tienen uso.
- Exportación línea por línea de las compras pendientes.
