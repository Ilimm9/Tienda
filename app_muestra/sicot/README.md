# SICOT: extracción completa de la app Access

Material extraído de `SICOT_VISTA (1).accdb` (Access, sucursal JALPAN) para trabajar la migración en Linux sin Access.
Esta carpeta reemplaza y amplía el análisis anterior `../acces-app.md`.

## Contenido

```text
sicot/
├── README.md                     este índice
├── docs/                         análisis funcional, un archivo por funcionalidad
│   ├── 01_vision_y_arquitectura.md
│   ├── 02_carga_base_odoo.md          ← columnas esperadas del Excel de Odoo, algoritmo, semáforo
│   ├── 03_captura_ticket.md           ← flujo de compra/ticket completo, validaciones, pendientes
│   ├── 04_caja_surtida.md
│   ├── 05_formulas_redondeo_y_ejemplos.md  ← fórmulas verificadas + referencia en Go
│   ├── 06_buzones_y_seguimiento.md
│   ├── 07_tickets_en_captura_e_historial.md
│   ├── 08_presentaciones.md
│   ├── 09_usuarios_seguridad_configuracion.md
│   ├── 10_bugs_y_riesgos.md
│   └── 11_guia_migracion_stockion.md  ← equivalencias con backend/internal/domain/compra y carga a Postgres
├── codigo/
│   ├── vba/*.bas                 los 14 módulos VBA completos (16,069 líneas), UTF-8 + LF
│   ├── formularios/*.txt         27 formularios (SaveAsText, sin blobs binarios de impresora/imagen)
│   └── INVENTARIO_CONTROLES.md   controles por formulario: nombre, tipo, evento → función VBA
├── esquema/
│   ├── ESQUEMA.md                tablas, campos, tipos, índices y relaciones reales
│   ├── schema_access.json        el mismo esquema en JSON (DAO)
│   ├── postgres_sicot_legacy.sql DDL PostgreSQL (esquema aislado `sicot_legacy`)
│   └── postgres_cargar_csv.sql   \copy de todos los CSV + ajuste de secuencias
└── datos/
    ├── README.md
    ├── csv/                      13 tablas completas (2,214 productos, 211 tickets, 1,305 renglones…)
    └── odoo_muestra/             3 Excel de entrada para probar el importador
```

## Por dónde empezar

1. Flujo de compra: `docs/03` → `docs/05` → `docs/04`.
2. Importador de Odoo: `docs/02` y `datos/odoo_muestra/`.
3. Para ver el código original de una regla, cada documento cita módulo y función. Por ejemplo, `grep -n "Function SICOT_07_FinalizarTicket" -A70 codigo/vba/SICOT_07_Captura_Tickets.bas`.
4. Para saber qué hace un botón: `codigo/INVENTARIO_CONTROLES.md`, columna de eventos.

## Cómo se obtuvo

- Se trabajó sobre una copia del `.accdb`.
- Se usó Access 2021 por COM con `AutomationSecurity = 3`, así que no se ejecutó ninguna macro ni VBA de la base.
- `SaveAsText` para módulos y formularios.
- DAO en solo lectura para el esquema y los datos.
- Conversión CP1252/UTF-16 → UTF-8.
- Las fórmulas se validaron contra los datos con un script, con 0 discrepancias en 1,305 renglones.
- El algoritmo de hash de contraseñas se verificó contra el hash real de `ADMINISTRADOR` / `SICOT2026`.

## Hallazgos nuevos respecto a `acces-app.md`

- Bug de edición de líneas de caja surtida: multiplica las piezas (ticket 233: 2,000 pz).
- Editar o eliminar una línea borra pendientes ya ELABORADOS y los regenera como PENDIENTE.
- La sincronización de buzones redondea a 2 decimales y borra cambios de precio < $0.01. Por eso conviven valores de 4 y de 2 decimales.
- Los buzones incluyen líneas de tickets todavía EN CAPTURA.
- `RutaReportes` de la configuración se ignora; los reportes se exportan junto al `.accdb`.
- En el Excel de compras, el % de diferencia sale ×100.
- `IdProductoOdoo` cambia en cada carga: 1,050 líneas apuntan a ids que ya no existen.
- Detalle exacto de columnas del Excel de Odoo, normalización de encabezados, conversión de celdas y falta de transacción en la carga.
