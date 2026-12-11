# Datos extraídos de SICOT

Origen: copia de `SICOT_VISTA (1).accdb` del 11 dic 2026. Se leyó con DAO en solo lectura y el original no se modificó.

## `csv/`: una tabla por archivo

- Formato: UTF-8 sin BOM, saltos LF, separador `,` y comillas dobles cuando hace falta.
- Fechas: `yyyy-MM-dd HH:mm:ss`. Booleanos: `true`/`false`. Nulo: celda vacía.
- Decimales con punto, sin redondear. `Currency` trae hasta 4 decimales.

| Archivo | Filas | Contenido |
|---|---|---|
| `SICOT_CONFIG.csv` | 1 | Configuración (sucursal JALPAN, umbral 0.15, IEPS 0.08, estado Odoo). El campo `MotivoActualizacionOdoo` tiene un salto de línea |
| `SICOT_USUARIOS.csv` | 3 | Usuarios. **`ClaveHash` = `REDACTED`** |
| `SICOT_PRESENTACIONES.csv` | 32 | Catálogo de presentaciones |
| `SICOT_CARGAS_ODOO.csv` | 9 | Historial de cargas de Odoo (metadatos) |
| `SICOT_PRODUCTOS_ODOO.csv` | 2,214 | Catálogo vigente (carga 9). **Es la mejor fuente para pruebas de catálogo** |
| `SICOT_TICKETS.csv` | 211 | Encabezados de tickets |
| `SICOT_TICKET_DETALLE.csv` | 1,305 | Renglones de compra |
| `SICOT_NUEVOS_PRODUCTOS.csv` | 66 | Buzón de productos nuevos |
| `SICOT_CAMBIOS_PRECIO.csv` | 140 | Buzón de cambios de precio |
| `SICOT_CAMBIOS_CODIGO.csv` | 5 | Buzón de cambios de código |
| `SICOT_TMP_CAJA_SURTIDA.csv` | 4 | Última distribución de caja surtida (temporal) |
| `SICOT_SEGUIMIENTO_ADMIN.csv` | 0 | Tabla sin uso |
| `Sheet1$_ErroresDeImportación.csv` | 992 | Residuo de una importación manual fallida de Excel |

Tickets de **prueba** que conviene excluir del análisis de negocio:

- 232 (`TCK-2026-000230`): comprobante de prueba, caja surtida.
- 233 (`TCK-2026-000231`): EN CAPTURA; contiene la línea con el bug de 2,000 piezas.

## `odoo_muestra/`: archivos de entrada para el importador

| Archivo | Uso |
|---|---|
| `Variantes de producto (product.product) - reconstruido.xlsx` | 2,214 filas con el formato esperado, reconstruidas desde `SICOT_PRODUCTOS_ODOO`. El orden de las columnas es supuesto |
| `odoo_casos_borde_formato_PRODUCTO.xlsx` | Encabezado "de de", NBSP en "Precio de venta", fila sin nombre, `$1,234.50`, coste no numérico, espacios, comilla simple |
| `odoo_invalido_sin_coste.xlsx` | Le falta la columna obligatoria `Coste`; debe rechazarse |

Columnas que se esperan: `docs/02_carga_base_odoo.md` §1.3.

## Datos personales

- Las rutas de `SICOT_CARGAS_ODOO`, `SICOT_CONFIG` y `SICOT_TICKETS.RutaComprobante` incluyen nombres de usuario de Windows de las personas que capturaron.
- `SICOT_USUARIOS` incluye nombres de pila.
- Las contraseñas se omitieron.
- Si el repositorio se vuelve público, hay que anonimizar esas columnas.

## Cargar en PostgreSQL

Ver `docs/11_guia_migracion_stockion.md` §3 (`esquema/postgres_sicot_legacy.sql` + `esquema/postgres_cargar_csv.sql`).
