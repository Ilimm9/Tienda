# 01. Qué es SICOT y cómo está construido

**SICOT = Sistema de Captura de Tickets y Control de Compras.** Es una aplicación de Microsoft Access (`.accdb`, 9.8 MB) que se usa en la sucursal **JALPAN** junto a Odoo. No reemplaza a Odoo; lo complementa:

1. Importa el catálogo de productos exportado de Odoo en Excel (coste, PV, código y categoría POS = proveedor). → `02`
2. Permite capturar los tickets físicos de compra renglón por renglón: presentación, piezas, IEPS, costo por pieza y comparación contra el coste de Odoo. → `03`, `04`, `05`
3. Genera los buzones de trabajo manual en Odoo: productos nuevos, cambios de precio, cambios de código y compras por registrar. → `06`
4. Lleva el seguimiento de lo ya ELABORADO y avisa cuándo hay que recargar la base de Odoo. → `02` §3, `06`

## Arquitectura

| Aspecto | Detalle |
|---|---|
| Plataforma | Access 2016+ / VBA. Usa DAO por late binding (`CurrentDb`, `DBEngine`) |
| Arranque | `StartupForm = frmSICOT_Login` |
| Interfaz | Formularios **generados por código** (`CreateForm`/`CreateControl`). Cada módulo tiene un instalador `SICOT_NN_Instalar_*` que borra y recrea su formulario. Los formularios no tienen code-behind: los eventos llaman `=SICOT_NN_Funcion()` |
| Sesión | `TempVars` `SICOT_IdUsuario`, `SICOT_Usuario`, `SICOT_Nombre`, `SICOT_Rol`, `SICOT_ModoDesarrollo` |
| Excel | Automatización COM (`Excel.Application`) para leer Odoo y exportar reportes. `TransferSpreadsheet` solo para presentaciones |
| Archivos | Los comprobantes se guardan por ruta absoluta. Los reportes van en `<carpeta del accdb>\REPORTES SICOT\AAAA\MM-MES\AAAA-MM-DD\` |
| Concurrencia | Pensado para un solo usuario a la vez (sin bloqueos; ids por `DMax`) |

## Módulos

| Módulo | Líneas | Responsabilidad | Doc |
|---|---|---|---|
| `SICOT_01_Instalador_MenuPrincipal` | ~490 | Menú y despacho de acciones | 09 |
| `SICOT_02_Estructura_Base_Datos` | ~690 | DDL de las 10 tablas, relaciones y datos iniciales | esquema/ |
| `SICOT_03_Catalogo_Presentaciones` | ~900 | Presentaciones de compra | 08 |
| `SICOT_04_Carga_Base_Odoo` | ~1,120 | Importador Excel de Odoo | 02 |
| `SICOT_05_Historial_Cargas_Odoo` | ~640 | Historial de cargas | 02 |
| `SICOT_06_Estado_Actualizacion_Odoo` | ~680 | Semáforo de actualización | 02 |
| `SICOT_07_Captura_Tickets` | ~3,790 | **Núcleo**: captura, cálculos, caja surtida, pendientes | 03, 04, 05 |
| `SICOT_08_Tickets_En_Captura` | ~1,100 | Borradores | 07 |
| `SICOT_09_Historial_Tickets` | ~1,750 | Tickets finalizados | 07 |
| `SICOT_10_Reportes_Seguimiento_Admin` | ~1,870 | Buzones, ELABORADO, Excel | 06 |
| `SICOT_11_Usuarios_Acceso` | ~1,280 | Login, roles, usuarios, hash | 09 |
| `SICOT_12_Configuracion_Sistema` | ~1,090 | Parámetros y reinicio | 09 |
| `SICOT_13_Vista_Usuario` | ~480 | Oculta la interfaz de Access | 09 |
| `modExportarModulos` | ~175 | Utilidad de desarrollo | — |

## Menú principal

- **CAPTURA:** Capturar ticket · Tickets en captura · Historial de tickets
- **CATÁLOGOS:** Presentaciones
- **ODOO:** Cargar base · Historial de cargas · Estado de actualización
- **REPORTES (admin):** Nuevos productos · Cambio de precio · Cambio de código · Compras pendientes · Elaborados
- **CONFIGURACIÓN:** Usuarios · Configuración · Cerrar sesión

El encabezado muestra el estado de Odoo (✔ verde o "!" ámbar), la fecha de la última carga y el número de productos.

## Ciclo operativo completo

```text
 Admin exporta Excel de Odoo ──► Cargar base Odoo (reemplaza catálogo, estado = ACTUALIZADA)
                                       │
 Capturista: ticket físico ──► Captura (cuadre al centavo + comprobante) ──► CAPTURADO / PENDIENTE Odoo
                                       │ cada renglón genera
                                       ▼
            NUEVOS PRODUCTOS · CAMBIO DE PRECIO · CAMBIO DE CÓDIGO   (PENDIENTE)
                                       │ admin los aplica a mano en Odoo y marca ELABORADO
                                       ▼
            estado Odoo = REQUIERE ACTUALIZACION ──► admin vuelve a exportar y cargar Excel de Odoo
 Admin registra la compra en Odoo con el Excel "Compras pendientes" ──► marca la COMPRA como ELABORADO
```

## Uso real (datos al 11 dic 2026)

| | |
|---|---|
| Periodo | 26 ago – 12 nov 2026, más 1 ticket de prueba el 11 dic |
| Tickets | 211: 210 CAPTURADOS (109 ya registrados en Odoo, 101 pendientes) y 1 EN CAPTURA |
| Líneas | 1,305: CODIGO 895 · NOMBRE 336 · NUEVO 66 · SURTIDA 8 |
| Con IEPS 8 % | 452 |
| Nuevos productos | 66 (todos elaborados) |
| Cambios de precio | 140 (2 pendientes) |
| Cambios de código | 5 (1 pendiente) |
| Cargas de Odoo | 9 (25 ago – 3 nov). La vigente tiene 2,214 productos y 63 categorías |
| Usuarios | 3 (2 admin, 1 capturista) |
