# 08. Catálogo de presentaciones de compra

Fuente: `codigo/vba/SICOT_03_Catalogo_Presentaciones.bas`. Pantalla: `frmSICOT_Presentaciones`. Roles: ADMINISTRADOR y CAPTURISTA.

Una **presentación** es la unidad en que el proveedor vende, con su número de piezas: `Unidad`=1, `Paquete 6`=6, `Caja 12`=12, `Charola 24`=24…

Tabla `SICOT_PRESENTACIONES`: `IdPresentacion`, `Presentacion` (nombre único), `PiezasPorPresentacion` (Long > 0), `Activo`, `FechaAlta`, `FechaModificacion` y `UsuarioModifica` (siempre `'ADMINISTRADOR'`).

## Reglas

| Acción | Regla |
|---|---|
| Guardar (alta o edición) | Nombre obligatorio; piezas numéricas y > 0 (`CLng` trunca a entero redondeando). Si ya existe otro registro con el mismo nombre (comparación de Access, sin distinguir mayúsculas) → "Ya existe una presentación con ese nombre." |
| Editar piezas | Se permite aunque la presentación ya se haya usado. Las líneas existentes **no** cambian porque guardan `PresentacionSnapshot` y `PiezasPorPresentacion` |
| Eliminar | Si `COUNT(SICOT_TICKET_DETALLE WHERE IdPresentacion=id) = 0`, se ejecuta `DELETE` con confirmación |
| Inactivar | Si ya tiene uso, solo puede inactivarse con `Activo=False`, y deja de aparecer en el combo de captura |
| Reactivar | `Activo=True` |
| Buscar | `LIKE *texto*` sobre el nombre |
| Exportar | Excel con el catálogo |

## Importación desde Excel (`SICOT_03_ImportarExcel`)

- El archivo esperado es `CATALOGO PRESENTACIONES.xlsx`. Se importa con `TransferSpreadsheet` (primera hoja, con encabezados) a una tabla temporal.
- **Columnas obligatorias: `NOMBRE` y `CANTIDAD`**, con esos nombres exactos (Access no distingue mayúsculas). Si falta alguna, se rechaza el archivo.
- Por cada fila:
  - Nombre vacío, cantidad no numérica o cantidad ≤ 0 → se omite.
  - Si ya existe ese nombre → `UPDATE` de las piezas y `Activo=True`.
  - Si no existe → `INSERT`.
- Al terminar muestra cuántas fueron nuevas, actualizadas y omitidas.

Ejemplo:

| NOMBRE | CANTIDAD |
|---|---|
| Caja 12 | 12 |
| Charola 24 | 24 |

## Catálogo actual (32, todas activas)

Unidad 1 · Paquete 2 · Paquete 3 · Paquete 4 · Paquete 5 · Paquete 6 · Paquete 8 · Paquete 10 · Caja 12 · Carton 12 · Paquete 12 · Caja 14 · Paquete 15 · Paquete 16 · Paquete 17 · Caja 18 · Paquete 20 · Caja 20 · Carton 20 · Carton 24 · Charola 24 · Paquete 24 · Caja 25 · Caja 27 · Paquete 40 · Caja 50 · Caja 60 · Paquete 60 · Paquete 62 · Paquete 65 · Caja 100 · Caja 1000.

Uso real en líneas: Unidad 925 · Paquete 4 84 · Paquete 8 55 · Paquete 12 51 · Paquete 6 32 · Carton 24 29 · Paquete 5 27 · Carton 12 23 · …

Las presentaciones son **globales**, no van por producto. No existe una relación "este producto se compra en Caja 12": el capturista la elige cada vez.
