# Plan del módulo de ventas: realizado y pendiente

Actualizado: 2026-11-26 · Rama `ventas` · Base: [capabilities/37-ventas.md](37-ventas.md)

Cómo usarlo: avanzar un paso a la vez, en orden. Cada paso termina cuando se cumple su **Listo cuando**.
Marcar `[x]` al cerrar. Todo cambio de base de datos es aditivo (AGENTS.md): solo columnas nuevas nulas o con default y tablas nuevas.

---

## Parte 1 · Realizado

### Fase 1 · Datos y lógica (backend)
- [x] Dominio `venta` en las cuatro capas: `Venta`, `VentaLinea`, `VentaFolioConsecutivo`, montos en centavos `bigint`.
- [x] Búsqueda: código de barras exacto primero; si no, por nombre sin acentos (todas las palabras, máx. 20). Solo productos activos con precio > 0; agotados marcados.
- [x] Registrar en una transacción: bloquea inventario, revalida existencias (`EXISTENCIA_INSUFICIENTE`), guarda foto de nombre, código, precio y costo, movimiento `VENTA_SALIDA`, folio `V-000001` consecutivo sin huecos.
- [x] Cobro: efectivo con cambio; tarjeta y transferencia aceptadas por la API con referencia opcional.
- [x] IVA 16 % incluido: $64.00 → $55.17 + $8.83.
- [x] Cancelar: regresa piezas con `VENTA_CANCELACION`; no se cancela dos veces.
- [x] Permisos `ventas.registrar`, `ventas.ver`, `ventas.cancelar`, `ventas.ver_costos`; rol Cajero = solo `ventas.registrar` (con migración `ventas_rol_cajero_v1`).
- [x] Pruebas unitarias, de handler e integración (`TestVentas`, ventas concurrentes, última pieza disputada).

### Fase 2 · Captura `/ventas/nueva`
- [x] Campo con foco automático; Enter agrega, Escape limpia, flechas en coincidencias; el lector funciona como teclado.
- [x] Escaneo repetido suma 1 sin pasar la existencia; código inexistente y agotado avisan sin cambiar la lista.
- [x] Tabla con − / +, existencia baja en ámbar, quitar con «Deshacer», última fila resaltada.
- [x] «Verificar costos» (costo, margen, utilidad, alerta bajo costo) solo con `ventas.ver_costos`.
- [x] Resumen: productos, piezas, subtotal, IVA y total; borrador en `localStorage` por negocio y sucursal.

### Fase 3 · Cobro y venta terminada
- [x] Ventana de cobro en efectivo: recibido, «Exacto», billetes rápidos, «Falta» / cambio.
- [x] Errores de existencia nombran el producto y conservan la lista.
- [x] Pantalla «Venta V-… cobrada», «Imprimir ticket» (72 mm), «Nueva venta», «Ver ventas del día».
- [x] Ajuste para teléfono (ventanas con pie fijo, campos de 16 px).

### Fase 4 · Historial y ticket
- [x] `/ventas`: Hoy / Semana / Mes, tarjetas Vendido, Tickets, Ticket promedio, Efectivo en caja; búsqueda por folio o cajero; filtro por forma de pago.
- [x] Un cajero solo ve sus ventas; lo ajeno responde 404.
- [x] `/ventas/:id`: líneas, resumen, «Atendió», reimprimir.
- [x] Cancelación solo del mismo día con motivo de lista (`ERROR_CAPTURA`, `COBRO_DUPLICADO`, `DEVOLUCION_INMEDIATA`, `OTRO` con explicación).

### Fase 5 · Accesos rápidos
- [x] Botón «Nueva venta» con F2 arriba del menú, solo con `ventas.registrar`.
- [x] F2 global; no navega con cambios pendientes ni con un formulario con datos.
- [x] Botón «Nueva venta F2» en Inicio (reinsertado en la home nueva tras el merge con `production`).

### Fase 6 · Bloqueo de rutas
- [x] Guards por permiso en todas las secciones y menú filtrado por permisos.

---

## Parte 2 · Pendiente, paso por paso

### Paso 0 · Cerrar el merge con `production`
- [x] `git add` de los archivos resueltos y `git commit` del merge.
- [ ] Corregir `.env` local: `DB_PORT=5433` (compose) y un solo `APP_PORT`.

**Listo cuando:** `git status` limpio y la app levanta en `http://localhost:4200`.

### Paso 1 · Pruebas manuales de las fases 2–5
- [ ] Capturar 10 productos solo con el lector, sin mouse.
- [ ] Cobrar: la venta se guarda, el inventario baja y el folio sube en 1; el ticket se imprime.
- [ ] Cancelar un ticket: queda tachado y regresan sus piezas; reimprimir.
- [ ] Llegar a la venta con F2 desde varias pantallas.
- [ ] Revisar cobro y cancelación en un teléfono real.

**Listo cuando:** todo lo anterior funciona y la capability 37 se marca como aceptada.

### Paso 2 · Arreglos pequeños
- [ ] Menú: «Ventas» visible solo con `ventas.ver` o `ventas.registrar` (`frontend/src/app/layout/navigation.config.ts`; hoy no declara permiso).
- [ ] Cobro con **tarjeta y transferencia** en la ventana de cobro (el backend ya lo acepta): referencia opcional, no suma a «Efectivo en caja».

**Listo cuando:** un miembro sin permisos de ventas no ve «Ventas», y se puede cobrar con las tres formas de pago.

### Paso 3 · Impuestos por producto
Problema: ventas desglosa IVA 16 % a todo, pero `production` ya maneja IVA e IEPS por renglón en compras (`domain/compra/costo.go`). Los productos con tasa 0 % (alimentos básicos) quedan mal en el ticket.
- [ ] Columnas nuevas en productos del negocio: `tasa_iva_venta` (default 0.16) y `tasa_ieps_venta` (default 0); prellenar con la última compra.
- [ ] Columnas nuevas nulas en `venta_lineas`: `tasa_iva`, `iva_centavos`, `ieps_centavos`.
- [ ] El desglose del ticket se calcula por línea; las ventas anteriores conservan el cálculo actual.
- [ ] Campo de tasa en el formulario de producto.

**Listo cuando:** un ticket con productos al 0 % y al 16 % muestra el IVA correcto, y los tickets viejos no cambian.

### Paso 4 · Corte de caja por turno
- [ ] Tabla nueva `turnos_caja` (sucursal, usuario, fondo inicial, estado, esperado, contado, diferencia) y columna nueva nula `ventas.turno_id`.
- [ ] Abrir turno con fondo inicial; entradas y retiros de efectivo con motivo.
- [ ] Cerrar turno con conteo por denominación; imprimir corte (efectivo, tarjeta, transferencia, cancelaciones, diferencia).
- [ ] Permisos nuevos `caja.operar` (Cajero) y `caja.ver_cortes`; decidir si cobrar exige turno abierto.

**Listo cuando:** un cajero abre turno, vende, retira efectivo y al cerrar el corte cuadra con lo esperado.

### Paso 5 · Devoluciones de días anteriores
- [ ] Devolución total o parcial ligada al ticket, con plazo configurable.
- [ ] Piezas de vuelta con movimiento `VENTA_DEVOLUCION` y reembolso en la forma de pago original.
- [ ] La devolución descuenta del turno abierto.

**Listo cuando:** se devuelve 1 pieza de un ticket de ayer, el inventario sube y el corte lo refleja.

### Paso 6 · Captura más completa
- [ ] Descuento por línea o por ticket con permiso `ventas.descontar` y tope de %.
- [ ] Pago mixto (efectivo + tarjeta) con tabla nueva `venta_pagos`.
- [ ] «Consultar precio» sin agregar a la lista.
- [ ] Ticket en espera: pausar una venta y atender a otro cliente.

**Listo cuando:** se cobra un ticket con descuento y pago mixto, y se retoma un ticket en espera.

### Paso 7 · Inicio para vendedor (tablero 01b)
- [ ] Números del turno, últimas ventas, consulta de precio y productos por agotarse.
- [ ] Redirección al inicio de vendedor según permisos; menú con «Mis ventas» y «Consultar precios».

**Listo cuando:** un Cajero entra directo a su inicio y no ve secciones ajenas.

### Paso 8 · Reportes
- [ ] Más vendidos, utilidad bruta por periodo y categoría (el costo ya está en cada línea), ventas por hora y por cajero.
- [ ] Exportar a Excel con el mismo patrón que compras (`infrastructure/compra/compra_excel.go`).
- [ ] Quitar el límite de 1000 tickets por periodo (paginación).

**Listo cuando:** el propietario descarga el reporte del mes con utilidad por categoría.

### Deudas técnicas (sin fecha)
- [ ] Descontar lotes al vender (`lotes.cantidad_actual`).
- [ ] Proteger `stock_actual >= 0`.
- [ ] Bug de SKU: GORM escribe `sk_uinterno` y el SQL lee `sku_interno`.
- [ ] Separar cobro y venta terminada en componentes propios (CSS de `nueva-venta` rebasa el presupuesto).

---

## Verificación de cada paso
- Backend: `go build ./... && go vet ./... && go test ./...` (falla conocida ajena: `TestProductionAcceptsStrongOTPSecret`); `TestVentas` con `VENTAS_TEST_DATABASE_URL`.
- Frontend: `nvm use 22 && npx ng test --watch=false --include src/app/features/ventas` y `npx ng build`.
- Prueba manual en `http://localhost:4200`; `graphify update .` al terminar.
