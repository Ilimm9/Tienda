# SICOT: análisis funcional de la aplicación Access

**Fuente:** `SICOT_VISTA (1).accdb` (9.8 MB), entregado por la licenciada.
**Fecha de análisis:** 19 de noviembre de 2026.
**Método:** se trabajó sobre una copia del archivo. Se exportó a texto todo el código VBA, los formularios y las consultas con Access 2021 en modo de macros deshabilitadas. Los datos se leyeron con DAO en solo lectura. El archivo original no se modificó.

> No se ejecutó la interfaz gráfica de forma interactiva. El flujo descrito sale del código fuente completo (≈17,000 líneas VBA en 13 módulos, 27 formularios) y se contrastó con los datos reales que contiene la base.

---

## 1. Qué es SICOT

**SICOT = Sistema de Captura de Tickets y Control de Compras.**

Es una herramienta auxiliar de Odoo, no un reemplazo. Su propósito es:

1. Tomar el catálogo vigente de productos exportado de Odoo (Excel).
2. Capturar los tickets físicos de compra a proveedores, producto por producto.
3. Calcular el costo real por pieza de cada compra (incluido IEPS) y compararlo contra el coste registrado en Odoo.
4. Generar "buzones" de trabajo administrativo con lo que hay que hacer manualmente en Odoo:
   - productos nuevos por dar de alta,
   - cambios de precio de venta,
   - cambios de código de barras,
   - compras pendientes de registrar.
5. Llevar seguimiento de qué ya se hizo en Odoo ("ELABORADO") y avisar cuándo hay que volver a cargar la base de Odoo.

Reglas de diseño declaradas en el código:

- Una instalación = una sola sucursal (la base actual está configurada para la sucursal **JALPAN**).
- El proveedor no tiene catálogo propio: se toma de la columna **"Categoría de Punto de venta"** de Odoo.
- Los tickets guardan una fotografía histórica (snapshot) de costos, precios y presentación.
- Cada línea guarda siempre **costo por presentación** y **costo por pieza**.
- Los comprobantes (foto/PDF del ticket) se guardan por **ruta de archivo**, no dentro del ACCDB.

---

## 2. Arquitectura técnica

| Aspecto | Detalle |
| --- | --- |
| Plataforma | Microsoft Access (.accdb), VBA, DAO sin referencia explícita (constantes numéricas) |
| Arranque | Propiedad `StartUpForm = frmSICOT_Login` |
| Interfaz | Formularios generados por código (`CreateForm`/`CreateControl`). Cada módulo tiene un "instalador" (`SICOT_NN_Instalar_...`) que borra y recrea su formulario |
| Eventos | Los formularios no tienen code-behind. Los botones llaman funciones públicas de módulo con `=SICOT_NN_Funcion()` |
| Sesión | `TempVars`: `SICOT_IdUsuario`, `SICOT_Usuario`, `SICOT_Nombre`, `SICOT_Rol`, `SICOT_ModoDesarrollo` |
| Integración Odoo | Ninguna en línea. Solo importa Excel exportado de Odoo y exporta Excel para trabajo manual |
| Excel | Automatización COM `Excel.Application` para leer el reporte Odoo y exportar reportes |
| Archivos externos | Carpeta `REPORTES SICOT\AAAA\MM-MES\AAAA-MM-DD\` junto a la base. Los comprobantes quedan en su ruta original |

### Módulos VBA

| Módulo | Responsabilidad |
| --- | --- |
| `SICOT_01_Instalador_MenuPrincipal` | Crea el menú principal y despacha las opciones (`SICOT_01_MenuAccion`) |
| `SICOT_02_Estructura_Base_Datos` | Crea las 10 tablas base, índices, relaciones y datos iniciales |
| `SICOT_03_Catalogo_Presentaciones` | Catálogo de presentaciones de compra (caja 12, paquete 6, …) |
| `SICOT_04_Carga_Base_Odoo` | Importa el Excel de productos de Odoo y reemplaza la base vigente |
| `SICOT_05_Historial_Cargas_Odoo` | Consulta y exporta el historial de cargas |
| `SICOT_06_Estado_Actualizacion_Odoo` | Semáforo: SIN CARGA / REQUIERE ACTUALIZACION / ACTUALIZADA |
| `SICOT_07_Captura_Tickets` | Núcleo: captura de tickets, cálculos, caja surtida, generación de pendientes |
| `SICOT_08_Tickets_En_Captura` | Lista de tickets sin finalizar: continuar, eliminar, exportar |
| `SICOT_09_Historial_Tickets` | Tickets finalizados: consulta, detalle, exportación, borrado (admin) |
| `SICOT_10_Reportes_Seguimiento_Admin` | Los 5 buzones administrativos, marcar ELABORADO, exportación a Excel |
| `SICOT_11_Usuarios_Acceso` | Login, roles, permisos, alta de usuarios, hash de contraseña |
| `SICOT_12_Configuracion_Sistema` | Parámetros, rutas, reinicio total del sistema |
| `SICOT_13_Vista_Usuario` | Oculta la cinta y el panel de Access; modo desarrollo para el administrador |
| `modExportarModulos` | Utilidad de desarrollo para exportar módulos |

---

## 3. Roles y permisos

| Rol | Acceso |
| --- | --- |
| **ADMINISTRADOR** | Todo |
| **CAPTURISTA** | Capturar Ticket, Tickets en Captura, Historial de Tickets, Catálogo de Presentaciones |

- El capturista ve el menú completo, pero las opciones no autorizadas muestran "ACCESO RESTRINGIDO".
- Las pantallas Usuarios y Configuración vuelven a validar el rol al abrir.
- Borrar tickets del historial y reiniciar el sistema exige rol ADMINISTRADOR.

Datos actuales: 3 usuarios activos (2 administradores, 1 capturista).

---

## 4. Flujo funcional completo

### 4.1 Arranque y login

1. Access abre `frmSICOT_Login`. Al cargar se limpia cualquier sesión previa y se aplica la "vista de usuario": sin cinta, sin panel de navegación y sin barra de estado, con el formulario maximizado.
2. El usuario captura usuario y contraseña. El usuario se convierte a mayúsculas.
3. Se busca un usuario **activo** y se compara el hash de la contraseña.
4. Si coincide, se guardan `TempVars` de sesión, se registra `UltimoAcceso` y se abre el menú principal.
5. "Cerrar sesión" limpia los `TempVars`, oculta el menú y vuelve al login.

### 4.2 Menú principal

El menú está organizado en bloques:

- **CAPTURA:** Capturar Ticket · Tickets en Captura · Historial de Tickets.
- **CATÁLOGOS:** Catálogo de Presentaciones.
- **ODOO:** Cargar Base de Odoo · Historial de Cargas · Estado de Actualización.
- **REPORTES (solo administrador):** Nuevos Productos · Cambio de Precio · Cambio de Código · Compras Pendientes de Registrar · Elaborados/Seguimiento.
- **CONFIGURACIÓN:** Usuarios · Configuración del Sistema.

El encabezado muestra el estado de la base Odoo con un indicador (✔ verde o ! ámbar), la fecha de la última carga y el número de registros cargados.

### 4.3 Preparación (administrador)

**a) Configuración del sistema** (`SICOT_CONFIG`, un solo registro):

- Nombre de la sucursal.
- Ruta de reportes. Por defecto: `<carpeta de la BD>\REPORTES SICOT`.
- Ruta de tickets/comprobantes.
- **Umbral de alerta de costo.** Por defecto 15 %. Se guarda como fracción (0.15).
- **Tasa IEPS predeterminada.** Por defecto 8 %. Se guarda como 0.08. Ver la sección 7: la captura no usa este valor.
- Muestra el estado de Odoo y el usuario y rol actuales.
- **Reiniciar sistema:** borra tickets, detalle, buzones, cargas y productos Odoo. Conserva usuarios, presentaciones y configuración. Pide doble confirmación (Sí/No y escribir `REINICIAR`) y corre dentro de una transacción.

**b) Catálogo de presentaciones** (`SICOT_PRESENTACIONES`):

- Cada presentación tiene un nombre único y un número de piezas, por ejemplo "Caja 12" = 12 o "Charola 24" = 24.
- Se puede importar desde `CATALOGO PRESENTACIONES.xlsx` con columnas `NOMBRE` y `CANTIDAD`. Hace upsert por nombre.
- Permite alta, edición, búsqueda y exportación a Excel.
- **Eliminar:** solo procede si la presentación nunca se usó en un ticket. Si ya se usó, solo puede **inactivarse** y luego reactivarse.
- Hoy hay 32 presentaciones activas, de 1 a 1000 piezas.

**c) Carga de la base Odoo** (`frmSICOT_CargarOdoo`):

1. Se selecciona el Excel exportado de Odoo (`.xlsx`/`.xls`).
2. Se lee la primera hoja con Excel COM. Los encabezados se normalizan: minúsculas, sin acentos, espacios no separables (`NBSP`) convertidos y espacios dobles eliminados.
3. Se detectan las columnas por nombre:
   - Obligatorias: **Código de barras, Nombre, Precio de venta, Coste, Categoría de Punto de venta** (esta última es el proveedor).
   - Opcional: **Valores de las variantes**.
4. Se reconocen dos formatos de exportación de Odoo:
   - "Producto (product.product)": se detecta porque el encabezado tiene el error tipográfico "Categoría **de de** Punto de venta".
   - "Variantes de producto (product.product)": es el formato que se usa en la práctica.
5. Se omiten las filas sin nombre y se cuentan los proveedores distintos.
6. Se marcan las cargas anteriores como no vigentes y se inserta un registro en `SICOT_CARGAS_ODOO`.
7. **Se borra por completo `SICOT_PRODUCTOS_ODOO`** y se inserta el catálogo nuevo. `NombreCompleto` = Nombre + Valores de variantes.
8. `SICOT_CONFIG` queda en `ACTUALIZADA`, `RequiereActualizarOdoo = False` y sin motivo.
9. Se refresca el indicador del menú.

Datos actuales: 9 cargas entre el 25 de agosto y el 3 de noviembre de 2026. La vigente tiene **2,214 productos** y **63 proveedores** (categorías POS). Ejemplos de categorías: Corona, Pepsi, Bonafont/Danone, Abarrotes en general.

**d) Historial de cargas:** lista las cargas con fecha, archivo, tipo detectado, registros y usuario, y permite exportarlas a Excel. Solo conserva los metadatos: los productos de cargas anteriores no se guardan.

**e) Estado de actualización Odoo:** muestra un semáforo con el motivo acumulado y la fecha de solicitud.

| Estado | Cuándo |
| --- | --- |
| SIN CARGA | No hay carga o no hay productos |
| REQUIERE ACTUALIZACION | Se marcó como ELABORADO un movimiento que cambia Odoo |
| BASE ODOO ACTUALIZADA | Se cargó una base nueva después del último cambio |

### 4.4 Captura de ticket (flujo principal, capturista o administrador)

Pantalla `frmSICOT_CapturaTicket`, pensada para trabajar con Enter y lector de código de barras.

**Encabezado del ticket**

- **Folio automático** `TCK-AAAA-NNNNNN`: consecutivo por año, calculado como el máximo + 1.
- Fecha del día.
- **Proveedor:** combo con las categorías POS distintas de la base Odoo vigente. Limitado a la lista.
- **Total pagado del ticket:** el importe físico del comprobante. Es obligatorio y debe ser mayor que 0.
- **Adjuntar comprobante:** PDF, JPG, PNG o BMP. Se guardan la ruta, el nombre del archivo y la extensión, y se puede abrir con "Ver comprobante".
- El ticket se crea en `SICOT_TICKETS` con estado **EN CAPTURA** en cuanto hay proveedor y total, o al pulsar "Guardar avance". Guarda el `IdCargaOdooUsada` vigente.

**Búsqueda del producto. Hay tres modos:**

| Modo | Comportamiento |
| --- | --- |
| **CÓDIGO** (por defecto) | Se escanea o teclea el código de barras. Debe coincidir exactamente con un producto activo de Odoo. Si no existe, se sugiere buscar por nombre o usar Nuevo producto |
| **NOMBRE** | Búsqueda `LIKE *texto*` sobre `NombreCompleto`. Se elige el producto en una lista de resultados (código, nombre, coste, precio) |
| **NUEVO** | El producto no existe en Odoo. Se capturan Nombre, Sabor/Variante, Contenido, **Código de barras** y **Precio de venta sugerido**. El sistema arma el nombre completo como Nombre + Sabor + Contenido |

Al seleccionar un producto existente se cargan el código, el nombre, el **coste Odoo** y el **precio de venta Odoo**.

**Opciones de la línea**

- **Cambio de código de barras:** casilla que pide el código nuevo cuando el producto físico trae un código distinto al de Odoo.
- **Bonificación (gratis):** fuerza el importe a 0 y desactiva el IEPS. La línea queda marcada `[GRATIS / BONIFICACION]`.
- **Caja surtida:** abre la distribución por sabores (ver la sección 4.5).

**Datos de compra y cálculos**

```
TotalPiezas          = Cantidad × PiezasPorPresentacion
ImporteConIEPS       = ImporteBase × 1.08   (si aplica IEPS; si no, = ImporteBase)
ImporteIEPS          = ImporteConIEPS − ImporteBase
CostoPorPresentacion = ImporteConIEPS / Cantidad
CostoPorPieza        = ImporteConIEPS / TotalPiezas
DiferenciaCoste      = CostoPorPieza − CosteOdoo
DiferenciaCostePct   = DiferenciaCoste / CosteOdoo × 100
```

- El costo por presentación y el costo por pieza siempre se muestran.
- Una franja comparativa muestra el coste Odoo frente al costo calculado.
- Si la diferencia supera el umbral, el campo se pinta rojo cuando sube o ámbar cuando baja, con el mensaje "REVISAR CAPTURA: el costo subió X %…".
- Al agregar la línea con diferencia importante se exige confirmación: "¿Ya revisó cantidad, presentación e importe?". Si el usuario responde No, no se guarda.

**Agregar, editar y eliminar líneas**

- Validaciones:
  - proveedor y total capturados;
  - producto elegido, o nombre, código y precio sugerido en modo nuevo;
  - cantidad mayor que 0;
  - presentación elegida;
  - importe mayor que 0, salvo bonificación;
  - código nuevo capturado si se marcó cambio de código.
- Se inserta en `SICOT_TICKET_DETALLE` con renglón consecutivo y snapshot de presentación, piezas, coste y precio Odoo.
- **Al guardar cada línea se generan automáticamente los pendientes administrativos:**

| Condición | Pendiente generado |
| --- | --- |
| Modo NUEVO | `SICOT_NUEVOS_PRODUCTOS` (PENDIENTE) |
| Casilla de cambio de código | `SICOT_CAMBIOS_CODIGO` con el código anterior y el nuevo |
| Producto existente, no bonificación, Coste Odoo > 0 y **CostoPorPieza > CosteOdoo** | `SICOT_CAMBIOS_PRECIO` con **PV nuevo = PV Odoo + (costo nuevo − costo Odoo)** |

- Solo genera cambio de precio cuando el costo **sube**. Si baja, no se propone bajar el precio.
- Regla de precio: se traslada la diferencia absoluta en pesos al precio de venta. No se recalcula ningún margen.
- **Editar línea** (doble clic) recarga los datos en el formulario. Al guardar se reescribe la línea y se **borran y regeneran** sus pendientes.
- **Eliminar línea** borra la línea y sus pendientes.
- Después de cada cambio se recalculan los totales del ticket: `TotalProductos`, `ImporteCapturadoBase`, `ImporteCapturadoConIEPS` y `DiferenciaTicket = Total pagado − Capturado con IEPS`.

**Finalizar ticket**

Solo se permite si:

1. el ticket tiene al menos un producto,
2. tiene comprobante adjunto,
3. **la diferencia es $0.00** (tolerancia menor a medio centavo).

Al finalizar, el ticket pasa a `EstadoTicket = CAPTURADO` y `EstadoRegistroOdoo = PENDIENTE`, se registra `FechaFinalizacion` y se prepara un ticket nuevo con el siguiente folio.

**Otras acciones:** Guardar avance, Nuevo ticket y Regresar al menú. Regresar guarda el encabezado antes de cerrar.

### 4.5 Caja surtida (varios sabores en una misma caja)

Resuelve compras como "Caja 20 de mini paletas surtidas" donde vienen varios sabores con un solo precio.

1. Se elige un producto de la familia, con su cantidad de cajas, presentación e importe, y se marca "Caja surtida".
2. El sistema copia a `SICOT_TMP_CAJA_SURTIDA` todas las variantes de Odoo que comparten el mismo **Nombre base**.
3. En `frmSICOT_CajaSurtida` se reparten las piezas por sabor. Se muestran:
   - piezas esperadas, distribuidas y pendientes;
   - costo exacto por pieza (importe de la caja entre piezas);
   - importe distribuido y pendiente;
   - estado de costo por variante: SUBE, BAJA, IGUAL, SIN COSTO o NUEVO.
4. Se puede **agregar una variante nueva** (sabor y código). Su precio sugerido es el precio de la familia más el aumento de costo, si lo hubo.
5. "Registrar" exige que las piezas distribuidas sean iguales a las esperadas y que el importe cuadre. Solo se guardan las variantes con más de 0 piezas:
   - Cada sabor queda como línea `TipoBusqueda = 'SURTIDA'` con la presentación `CAJA SURTIDA - <presentación>`.
   - El importe se reparte proporcionalmente y la última línea absorbe el redondeo para que la suma sea exacta.
   - Una variante nueva genera un pendiente en NUEVOS PRODUCTOS.
   - Una variante existente cuyo costo sube genera un pendiente en CAMBIO DE PRECIO.
   - Al final se verifica que se grabaron exactamente N líneas.

### 4.6 Tickets en captura

`frmSICOT_TicketsEnCaptura` lista los tickets `EN CAPTURA`.

- Muestra totales: número de tickets, importe, capturado y diferencia acumulada.
- Permite filtrar por folio o proveedor.
- Al seleccionar un ticket se ven su resumen y su comprobante.
- **Continuar:** abre la captura con el encabezado y el detalle cargados.
- **Eliminar:** borra el ticket con su detalle y sus pendientes, previa confirmación. Lo puede hacer cualquier usuario con acceso.
- **Exportar a Excel:** pide una carpeta.

### 4.7 Historial de tickets

`frmSICOT_HistorialTickets` muestra solo tickets `CAPTURADO` y es de solo lectura.

- Muestra totales: tickets, importe, productos y último registro.
- Permite filtrar por folio o proveedor, ver el resumen y abrir el comprobante.
- Doble clic abre el **detalle completo**: encabezado y productos.
- Exporta a Excel el historial y el detalle de un ticket (hoja de encabezado y hoja de detalle).
- **Eliminar del historial:** solo ADMINISTRADOR, en una transacción. Está pensado para tickets de prueba.

### 4.8 Reportes y seguimiento (solo administrador)

Son cinco buzones (`frmSICOT_Rep*`). Cada vez que se abren, primero **se re-sincronizan los pendientes desde el detalle** (`SICOT_10_SincronizarPendientesDesdeDetalle`):

- crea los pendientes faltantes de nuevos productos, cambios de precio y cambios de código;
- borra los cambios de precio PENDIENTES cuya diferencia redondeada a 2 decimales es menor o igual a 0;
- marca como PENDIENTE en Odoo los tickets CAPTURADOS que no tienen ese estado.

| Buzón | Contenido | "Marcar ELABORADO" hace… |
| --- | --- | --- |
| **Nuevos productos** | Producto, código, presentación, costo por presentación y por pieza, **PV sugerido**, proveedor | Estado ELABORADO + fecha; **marca la base Odoo como REQUIERE ACTUALIZACION** |
| **Cambio de precio** | Costo Odoo y nuevo por pieza, diferencia, **PV anterior y PV nuevo** | Igual: ELABORADO + base Odoo requiere actualización |
| **Cambio de código** | Código anterior y código nuevo, proveedor | Igual: ELABORADO + base Odoo requiere actualización |
| **Compras pendientes de registrar** | Tickets capturados pendientes de dar de alta como compra en Odoo | `EstadoRegistroOdoo = ELABORADO` + `FechaRegistroOdoo`. No cambia el estado de la base Odoo |
| **Elaborados / Seguimiento** | Unión de todo lo ya elaborado, con fecha de generación y de elaboración | Solo consulta |

En cada buzón también se puede:

- buscar por folio, producto o proveedor;
- ver un contador real de pendientes;
- **exportar el buzón actual** a Excel. "Compras pendientes" exporta el **detalle línea por línea** con todos los campos de costo e IEPS, listo para capturar la compra en Odoo;
- **exportar todos los reportes** de una vez.

Los archivos van a `REPORTES SICOT\AAAA\MM-MES\AAAA-MM-DD\<TIPO>_aaaammdd_hhnnss.xlsx`.

**Ciclo de cierre con Odoo**

```
Captura ticket ──► genera pendientes ──► admin los aplica a mano en Odoo
      ▲                                           │
      │                                  marca ELABORADO
      │                                           ▼
Carga nueva base Odoo ◄── estado "REQUIERE ACTUALIZACION" (aviso en menú)
```

Mientras no se cargue un Excel nuevo de Odoo, la captura sigue comparando contra costos viejos. Por eso existe el aviso.

### 4.9 Usuarios

- Alta de usuario: nombre de usuario en mayúsculas y único, nombre, rol (ADMINISTRADOR o CAPTURISTA), activo y contraseña de 4 o más caracteres.
- Permite editar los datos y cambiar la contraseña del usuario seleccionado.
- Los usuarios no se borran: se desactivan.

### 4.10 Vista de usuario y modo desarrollo

- Siempre arranca en "vista limpia", sin cinta ni panel de Access. La ventana se puede minimizar y mover para trabajar junto a Odoo.
- El administrador puede activar "VER ACCESS / MÓDULOS" para mostrar los objetos y abrir el editor con ALT+F11, y luego "VOLVER A VISTA USUARIO". En la versión entregada esos botones no están conectados en `frmSICOT_Configuracion` (ver la sección 7).

---

## 5. Modelo de datos

```
SICOT_CONFIG (1 fila)          SICOT_USUARIOS
SICOT_CARGAS_ODOO 1──* SICOT_PRODUCTOS_ODOO   (solo la carga vigente tiene productos)
SICOT_PRESENTACIONES 1──* SICOT_TICKET_DETALLE
SICOT_TICKETS 1──* SICOT_TICKET_DETALLE        (borrado en cascada)
SICOT_TICKET_DETALLE 1──0..1 SICOT_NUEVOS_PRODUCTOS   (cascada)
SICOT_TICKET_DETALLE 1──0..1 SICOT_CAMBIOS_CODIGO     (cascada)
SICOT_TICKET_DETALLE 1──0..1 SICOT_CAMBIOS_PRECIO     (cascada)
SICOT_TMP_CAJA_SURTIDA (temporal)
SICOT_SEGUIMIENTO_ADMIN (vacía, sin uso en el código)
Sheet1$_ErroresDeImportación (residuo de una importación manual de Excel)
```

### Campos clave

**SICOT_TICKETS:** `FolioSistema` (único), `FechaCaptura`, `Proveedor` (texto de la categoría POS), `ImporteTotalTicket`, `TotalProductos`, `ImporteCapturadoBase`, `ImporteCapturadoConIEPS`, `DiferenciaTicket`, `RutaComprobante`, `NombreArchivoComprobante`, `TipoArchivoComprobante`, `EstadoTicket` (EN CAPTURA / CAPTURADO), `EstadoRegistroOdoo` (PENDIENTE / ELABORADO), `IdCargaOdooUsada`, `UsuarioCaptura`, `FechaFinalizacion`, `FechaRegistroOdoo`.

**SICOT_TICKET_DETALLE:**

- Identificación: `Renglon`, `TipoBusqueda` (CODIGO / NOMBRE / NUEVO / SURTIDA), `IdProductoOdoo` (nulo si es nuevo), `EsNuevoProducto`.
- Códigos: `CodigoBarrasOriginal`, `CodigoBarrasActual`, `CambioCodigoBarras`.
- Nombre: `NombreBase`, `SaborVariante`, `Contenido`, `NombreCompleto`.
- Precios: `PrecioVentaOdoo`, `PrecioVentaSugerido`.
- Compra: `CantidadComprada`, `IdPresentacion`, `PresentacionSnapshot`, `PiezasPorPresentacion`, `TotalPiezas`.
- Importes: `ImporteBase`, `EsBonificacion`, `AplicaIEPS`, `TasaIEPS`, `ImporteIEPS`, `ImporteConIEPS`.
- Costos: `CostoPorPresentacion`, `CostoPorPieza`, `CosteOdoo`, `DiferenciaCoste`, `DiferenciaCostePct`, `AlertaDiferenciaCoste`.

**Buzones** (`NUEVOS_PRODUCTOS`, `CAMBIOS_PRECIO`, `CAMBIOS_CODIGO`): `IdDetalle` (único), `Estado` (PENDIENTE / ELABORADO), `FechaGenerado`, `FechaElaborado`, `UsuarioElabora` (nunca se llena) y `Observaciones`. `CAMBIOS_PRECIO` agrega `CosteAnteriorOdoo`, `CosteNuevoTicket`, `DiferenciaCoste`, `PrecioVentaAnteriorOdoo` y `PrecioVentaNuevoCalculado`.

**SICOT_PRODUCTOS_ODOO:** `CodigoBarras`, `Nombre`, `ValoresVariantes`, `NombreCompleto`, `PrecioVenta`, `Coste`, `CategoriaPuntoVenta` (proveedor) y `Activo`.

---

## 6. Uso real según los datos de la base

| Métrica | Valor |
| --- | --- |
| Periodo capturado | 26 ago – 12 nov 2026 |
| Tickets | 210, todos CAPTURADOS (folios `TCK-2026-000019` a `000230`) |
| Registrados en Odoo (ELABORADO) | 109 tickets · $114,461.66 |
| Pendientes de registrar en Odoo | 101 tickets · $102,335.95 |
| Líneas de detalle | 1,300 (CÓDIGO 895 · NOMBRE 335 · NUEVO 66 · SURTIDA 4) |
| Líneas con IEPS 8 % | 452 |
| Bonificaciones | 1 |
| Nuevos productos | 66, todos elaborados |
| Cambios de precio | 140 (138 elaborados, 2 pendientes) |
| Cambios de código | 5 (4 elaborados, 1 pendiente) |
| Líneas marcadas con alerta de costo | 340 |
| Estado base Odoo | REQUIERE ACTUALIZACION (por nuevo producto y cambio de precio elaborados) |

Lectura:

- Se usa a diario. Casi la mitad de las compras capturadas todavía no se registran en Odoo.
- Alrededor de 1 de cada 9 líneas generó un cambio de precio.
- Ejemplo real de cambio de precio: costo Odoo $14.55, costo del ticket $15.41, diferencia $0.86. El PV pasa de $18.00 a $18.86, sin redondeo comercial.

---

## 7. Problemas y riesgos detectados en el código

1. **Umbral de alerta mal comparado.** La configuración guarda 0.15 (fracción), pero la captura compara el porcentaje (por ejemplo 2.5) contra 0.15. Resultado: cualquier diferencia mayor o igual a 0.15 % dispara la alerta y la confirmación obligatoria. Confirmado con los datos: **305 de las 340 líneas con alerta tienen una diferencia menor al 15 %**. En caja surtida el umbral está fijo en 15, así que hay comportamiento inconsistente.
2. **IEPS fijo en 8 %.** El cálculo usa `× 1.08` y `TasaIEPS = 0.08` en el código. El campo `TasaIEPSPredeterminada` de configuración no se usa en la captura. No contempla otras tasas de IEPS ni IVA.
3. **Usuario no auditado.** `UsuarioCaptura`, `UsuarioCarga` y `UsuarioModifica` se graban siempre como `'ADMINISTRADOR'` (fijo en el código). Los 210 tickets dicen ADMINISTRADOR aunque los haya capturado otra persona. `UsuarioElabora` de los buzones nunca se llena.
4. **Seguridad débil.** El hash de contraseña es un algoritmo casero, no criptográfico y sin sal. La contraseña mínima es de 4 caracteres. El instalador fija una clave inicial conocida para ADMINISTRADOR. El "modo usuario" solo oculta la interfaz: no hay `AllowBypassKey = False`, así que con Shift al abrir se entra a todo. Las tablas están en el mismo archivo sin cifrar.
5. **IDs por `DMax`.** Después de cada INSERT el ID se obtiene con `DMax(Id)`. Es frágil con varios usuarios simultáneos, sobre todo si el archivo está en red.
6. **SQL armado por concatenación.** Se escapan las comillas en casi todos los puntos, pero no en todos de forma uniforme.
7. **Una sola base vigente.** Cargar Odoo borra los productos anteriores. El historial solo conserva metadatos, así que no se puede saber contra qué coste se comparó una línea, salvo por el snapshot de la propia línea.
8. **Sin control de sesión concurrente** ni bloqueo de tickets: dos personas pueden continuar el mismo ticket en captura.
9. **Capturista puede eliminar tickets en captura**, con sus pendientes, sin rol de administrador.
10. **Precio nuevo sin margen.** PV nuevo = PV anterior + aumento de costo en pesos. No conserva el margen porcentual ni redondea a precio comercial. Si el costo baja, no propone ningún cambio.
11. **Botones de modo desarrollo ausentes.** `frmSICOT_Configuracion` no tiene los botones del módulo 13: se reinstaló la configuración después.
12. **Restos de desarrollo:** `SICOT_SEGUIMIENTO_ADMIN` vacía, la tabla `Sheet1$_ErroresDeImportación`, formularios duplicados `frmSICOT_Reporte*` (versión anterior de los `frmSICOT_Rep*` que no usa el menú), varios instaladores versionados (`_V9`…`_V22`) y la ruta de reportes apuntando al escritorio de un equipo específico.

---

## 8. Puntos útiles para Stockion

Lo que SICOT resuelve y conviene conservar o mejorar al migrar:

- **Validación del ticket contra el total pagado.** No se cierra una compra hasta que la diferencia sea $0.00, y se exige un comprobante adjunto.
- **Costo por pieza siempre visible:** compra por presentación, conversión a piezas y costo unitario con IEPS.
- **Comparación contra el costo vigente** con umbral configurable y confirmación obligatoria. Hay que corregir el error del umbral.
- **Snapshots en la línea:** presentación, piezas, coste y precio al momento de la compra.
- **Buzones de pendientes** con estado PENDIENTE → ELABORADO y fechas: productos nuevos, cambios de precio, cambios de código y compras por registrar.
- **Caja surtida:** distribución de una caja entre variantes con reparto exacto del importe.
- **Bonificaciones** (piezas gratis) que entran al inventario sin costo.
- **Exportación a Excel** de cada buzón, y de las compras pendientes línea por línea.
- **Catálogo de presentaciones** con inactivación en vez de borrado cuando ya tiene uso.
- **Proveedor derivado de la categoría POS de Odoo.** En Stockion debería ser un catálogo propio de proveedores.

Lo que conviene **no** heredar: IEPS fijo, usuario fijo en la auditoría, hash casero, regla de precio sin margen y dependencia de recargar todo el catálogo desde Excel.
