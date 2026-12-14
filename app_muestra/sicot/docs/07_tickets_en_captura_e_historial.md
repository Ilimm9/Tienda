# 07. Tickets en captura e historial de tickets

## 1. Tickets en captura (`SICOT_08_Tickets_En_Captura.bas`, `frmSICOT_TicketsEnCaptura`)

Roles: ADMINISTRADOR y CAPTURISTA.

**Lista** (`frmSICOT_TicketsEnCaptura_Lista`):

```sql
SELECT IdTicket, FechaCaptura, FolioSistema, Proveedor, TotalProductos, ImporteTotalTicket,
       ImporteCapturadoConIEPS, DiferenciaTicket, FechaUltimaModificacion
FROM SICOT_TICKETS WHERE EstadoTicket='EN CAPTURA'
ORDER BY FechaUltimaModificacion DESC, IdTicket DESC;
```

**Totales en tarjetas:** número de tickets, Σ `ImporteTotalTicket`, Σ `ImporteCapturadoConIEPS` y Σ `DiferenciaTicket`, siempre sobre los tickets EN CAPTURA.

**Filtro:** `FolioSistema LIKE '*x*' OR Proveedor LIKE '*x*'`, con los comodines escapados.

**Seleccionar** (clic): muestra el resumen del ticket y permite "Ver comprobante" si la ruta existe.

**Continuar** (doble clic o botón, `SICOT_08_ContinuarSeleccionadoV6`):

1. Abre `frmSICOT_CapturaTicket` y le pasa IdTicket, folio, fecha, proveedor, total y ruta del comprobante.
2. Limpia la línea, pone el modo en CODIGO y repone la visibilidad de los controles. Esto duplica la lógica del módulo 07 en lugar de reutilizarla.
3. Carga `lstDetalle` y el resumen. La diferencia se calcula aquí **sin redondear**.
4. Cierra la lista.
5. **No** reinicia `chkBonificacion`, `chkCambioCodigo` ni `chkCajaSurtida`, así que pueden quedar marcadas de una sesión anterior.
6. No hay bloqueo: dos personas pueden abrir el mismo ticket a la vez.

**Eliminar** (`SICOT_08_EliminarTicketV6`): lo puede hacer **cualquier rol**. Pide confirmación con folio, proveedor, productos y total, y luego ejecuta `DELETE` en este orden: cambios de precio, cambios de código, nuevos productos (los tres por `IdDetalle IN (detalle del ticket)`), detalle y ticket. **No usa transacción.**

**Exportar a Excel:** pide una carpeta y genera `TICKETS_EN_CAPTURA_aaaammdd_hhnnss.xlsx` con FECHA, FOLIO, PROVEEDOR, PRODUCTOS, TOTAL TICKET, TOTAL CAPTURADO, DIFERENCIA, COMPROBANTE y ULTIMA MODIFICACION.

Hoy hay un ticket EN CAPTURA: el 233 (`TCK-2026-000231`), de prueba, con total $3,000, capturado $353.80 y diferencia $2,646.20.

## 2. Historial de tickets (`SICOT_09_Historial_Tickets.bas`, `frmSICOT_HistorialTickets`)

Es de solo lectura. Roles: ADMINISTRADOR y CAPTURISTA.

**Lista:**

```sql
SELECT IdTicket, FechaCaptura, FolioSistema, Proveedor, TotalProductos, ImporteTotalTicket,
       ImporteCapturadoConIEPS, FechaFinalizacion
FROM SICOT_TICKETS WHERE EstadoTicket='CAPTURADO'
ORDER BY FechaFinalizacion DESC, IdTicket DESC;
```

**Totales:** número de tickets, Σ `ImporteTotalTicket`, Σ `TotalProductos` (líneas) y `Max(FechaFinalizacion)` como "último registro".

**Filtro:** por folio o proveedor, igual que en la lista anterior.

**Detalle** (doble clic, `frmSICOT_HistorialTicket_Detalle` con el subformulario `frmSICOT_HistorialTicket_Productos` enlazado por IdTicket): muestra el encabezado completo y estas columnas de cada línea: nombre, cantidad vista (piezas si es SURTIDA), presentación vista (`PIEZA (CAJA SURTIDA)`), total de piezas, importe con IEPS, costo por presentación, costo por pieza, coste Odoo, nuevo y cambio de código.

**Exportar historial:** genera `HISTORIAL_TICKETS_aaaammdd_hhnnss.xlsx` con ID TICKET, FECHA CAPTURA, FOLIO SICOT, PROVEEDOR, PRODUCTOS, TOTAL TICKET, TOTAL CAPTURADO, DIFERENCIA, COMPROBANTE, ESTADO, ULTIMA MODIFICACION y FECHA REGISTRO.

**Exportar detalle de un ticket:** genera `DETALLE_<folio>_aaaammdd_hhnnss.xlsx` con dos hojas:

- **Hoja "Encabezado Ticket":** ID TICKET, FOLIO SICOT, FECHA CAPTURA, PROVEEDOR, TOTAL PAGADO TICKET, TOTAL PRODUCTOS, TOTAL CAPTURADO, DIFERENCIA, RUTA COMPROBANTE, ESTADO, ULTIMA MODIFICACION y FECHA REGISTRO.
- **Hoja "Detalle Productos":** todas las columnas de la línea con títulos en mayúsculas.

**Eliminar del historial** (`SICOT_09_EliminarTicketAdministrador`):

- Requiere `TempVars("SICOT_Rol") = "ADMINISTRADOR"`.
- Pide confirmación y muestra lo que se va a borrar.
- Corre en **transacción** (`BeginTrans`/`CommitTrans`, con `Rollback` si hay error) y borra en el mismo orden que la lista anterior.
- Está pensado para tickets de prueba.
- Al eliminar no se revierte nada en Odoo, ni siquiera si los pendientes ya estaban ELABORADOS.

## 3. Datos reales

| | Valor |
|---|---|
| Tickets CAPTURADOS | 210 (109 registrados en Odoo, 101 pendientes) |
| Importe total | $219,797.61 (incluye los tickets de prueba 232 y 233) |
| Líneas por ticket (promedio) | 6.2 |
| Comprobantes | 206 PDF · 2 JPEG · 2 JPG · 1 sin comprobante (el ticket en captura) |
| Rutas de comprobante | absolutas a la PC de captura (`C:\Users\…\Downloads\…pdf`). **No se pueden abrir desde otra máquina** |
