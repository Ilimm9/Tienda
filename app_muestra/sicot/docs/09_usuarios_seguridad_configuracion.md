# 09. Usuarios, sesión, permisos, configuración y vista de usuario

Fuentes: `SICOT_11_Usuarios_Acceso.bas`, `SICOT_12_Configuracion_Sistema.bas`, `SICOT_13_Vista_Usuario.bas` y `SICOT_01_Instalador_MenuPrincipal.bas`.

## 1. Login (`SICOT_11_IniciarSesion`)

```text
usuario = UCase(Trim(txtUsuario));  clave = txtClave (tal cual; distingue mayúsculas)
si alguno vacío → "Capture usuario y contraseña."
SELECT TOP 1 IdUsuario, Usuario, Nombre, ClaveHash, Rol, Activo FROM SICOT_USUARIOS
  WHERE Usuario='<usuario>' AND Activo=True
si no hay fila o ClaveHash ≠ HashClave(clave) (comparación binaria) → "Usuario o contraseña incorrectos."
TempVars: SICOT_IdUsuario, SICOT_Usuario, SICOT_Nombre, SICOT_Rol (UCase; por defecto CAPTURISTA)
UPDATE SICOT_USUARIOS SET UltimoAcceso=Now()
cerrar el login y abrir o mostrar frmSICOT_MenuPrincipal
```

No hay bloqueo por intentos fallidos ni registro de accesos.

Usuario inicial: **ADMINISTRADOR / SICOT2026**. Se verificó que el hash guardado coincide con el algoritmo de abajo. Usuarios actuales: `ADMINISTRADOR` (ADMIN), `MARI` (CAPTURISTA) y `NANCI` (ADMIN). En `datos/csv/SICOT_USUARIOS.csv` los hashes aparecen como `REDACTED`.

### 1.1 Hash de contraseña (`SICOT_11_HashClave`): algoritmo exacto

```text
h1 = 5381; h2 = 52711; M = 2147483000
para i = 1..len(clave):  c = AscW(carácter i)   (código UTF-16)
    h1 = mod(h1*33 + c + i, M)
    h2 = mod(h2*131 + c*17 + i*7, M)
hash = HEX8(h1) + HEX8(h2) + HEX8(len(clave) * 104729)     // hexadecimal en MAYÚSCULAS, 8 dígitos con ceros a la izquierda
mod(v,M) = v − floor(v/M)*M  (y si < 0, + M)              // todo en Double
```

Implementación verificada (JS):

```js
function hashSicot(c){const M=2147483000,m=v=>{v=v-Math.floor(v/M)*M;return v<0?v+M:v};
 let a=5381,b=52711;for(let i=1;i<=c.length;i++){const k=c.charCodeAt(i-1);a=m(a*33+k+i);b=m(b*131+k*17+i*7)}
 const x=n=>('00000000'+n.toString(16).toUpperCase()).slice(-8);return x(a)+x(b)+x(c.length*104729)}
```

Solo sirve para migrar usuarios validando su contraseña una vez y luego volviendo a cifrarla con bcrypt o argon2. **No es criptográfico**, no usa sal y codifica la longitud de la clave.

## 2. Roles y permisos (`SICOT_11_TienePermiso`)

| Acción del menú (clave) | Pantalla | ADMIN | CAPTURISTA |
|---|---|---|---|
| CAPTURAR | frmSICOT_CapturaTicket | ✔ | ✔ |
| ENCAPTURA | frmSICOT_TicketsEnCaptura | ✔ | ✔ |
| HISTORIAL | frmSICOT_HistorialTickets | ✔ | ✔ |
| PRESENTACIONES | frmSICOT_Presentaciones | ✔ | ✔ |
| CARGARODOO / HISTCARGAS / ESTADOODOO | Odoo | ✔ | ✘ |
| NUEVOS / PRECIO / CODIGO / COMPRASPEND / ELABORADOS | Buzones | ✔ | ✘ |
| USUARIOS / CONFIG | Administración | ✔ | ✘ |
| CERRAR | Cerrar sesión | ✔ | ✔ |

- Si no hay permiso → "ACCESO RESTRINGIDO. Esta opción requiere permisos de ADMINISTRADOR."
- Dentro de las pantallas, "Eliminar del historial" y "Reiniciar sistema" vuelven a validar el rol.
- **El capturista sí puede eliminar tickets EN CAPTURA** y editar el catálogo de presentaciones.
- Los permisos solo se aplican en el menú. Quien abra un formulario por otra vía (Shift al abrir) no tiene restricción.

## 3. Alta y edición de usuarios (`frmSICOT_Usuarios`)

- `Usuario` se guarda en mayúsculas y debe ser único. `Nombre` es libre. `Rol` ∈ {ADMINISTRADOR, CAPTURISTA}. `Activo` es una casilla.
- La contraseña debe tener **4 caracteres o más**. Al editar, se cambia con "Cambiar contraseña".
- Los usuarios no se borran: se desactivan.

## 4. Configuración (`SICOT_CONFIG`, un solo registro; `frmSICOT_Configuracion`)

| Campo | Pantalla | Valor real | ¿Se usa? |
|---|---|---|---|
| `Sucursal` | texto | `JALPAN` | Solo se muestra |
| `RutaReportes` | carpeta | `C:\Users\…\Desktop\T\REPORTES SICOT` | **No**: el módulo 10 usa la carpeta del `.accdb` |
| `RutaTickets` | carpeta (`SICOT_12_RutaTicketsPredeterminada`) | vacío | No la usa el diálogo de comprobantes |
| `RutaDatos` | — | vacío | No |
| `UmbralAlertaCostoPct` | "% alerta" ÷ 100 | `0.15` | Sí, pero con la escala equivocada (ver bug 1) |
| `TasaIEPSPredeterminada` | "% IEPS" ÷ 100 | `0.08` | **No**: la captura usa 1.08 fijo |
| `EstadoBaseOdoo`, `RequiereActualizarOdoo`, `MotivoActualizacionOdoo`, `FechaSolicitudActualizacion`, `FechaUltimaCargaOdoo`, `IdUltimaCargaOdoo` | semáforo | — | Sí (doc 02) |
| `VersionSistema` | — | `1.0.0` | No |

**Reiniciar sistema** (`SICOT_12_ReiniciarSistema`, solo ADMIN):

1. Pide confirmar con Sí/No y luego escribir `REINICIAR`.
2. Cierra los formularios abiertos.
3. En una transacción ejecuta `DELETE` sobre CAMBIOS_PRECIO, CAMBIOS_CODIGO, NUEVOS_PRODUCTOS, TMP_CAJA_SURTIDA, TICKET_DETALLE, TICKETS, PRODUCTOS_ODOO y CARGAS_ODOO.
4. Actualiza CONFIG con estado SIN CARGA, requiere actualización = True y motivo "Instalación reiniciada…".
5. Conserva usuarios, presentaciones y configuración. El folio vuelve a 000001.

## 5. Vista de usuario (`SICOT_13`)

- `SICOT_13_AplicarVistaUsuario` se ejecuta al cargar el login o el menú:
  - Oculta la cinta (`DoCmd.ShowToolbar "Ribbon", 2`).
  - Oculta el panel de navegación (`NavigateTo`, `SelectObject` y `acCmdWindowHide`).
  - Oculta la barra de estado (`SetOption "Show Status Bar", False`).
  - Maximiza el formulario activo con `DoCmd.Maximize`. La ventana de Access todavía se puede minimizar y mover.
- El "modo desarrollo" del administrador (botones "VER ACCESS / MÓDULOS" y "VOLVER A VISTA USUARIO") existe en el código pero **no está conectado** en el formulario de configuración entregado.
- No se fija `AllowBypassKey=False`. Si se mantiene Shift al abrir, se entra con acceso total al diseño y a las tablas. El formulario de arranque lo fija `SICOT_11_ConfigurarAutoExec`, que asigna la propiedad de base de datos `StartupForm = frmSICOT_Login`.
