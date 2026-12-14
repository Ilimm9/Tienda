Option Compare Database
Option Explicit


' ======================================================================
' CONSTANTES DAO NUMERICAS
' Se usan valores numericos para evitar depender de una referencia DAO
' marcada manualmente en Herramientas > Referencias.
' ======================================================================
Private Const SICOT_DB_BOOLEAN As Long = 1
Private Const SICOT_DB_LONG As Long = 4
Private Const SICOT_DB_CURRENCY As Long = 5
Private Const SICOT_DB_DOUBLE As Long = 7
Private Const SICOT_DB_DATE As Long = 8
Private Const SICOT_DB_TEXT As Long = 10
Private Const SICOT_DB_MEMO As Long = 12

Private Const SICOT_DB_AUTOINCR_FIELD As Long = 16
Private Const SICOT_DB_REL_DELETE_CASCADE As Long = 4096
Private Const SICOT_DB_FAIL_ON_ERROR As Long = 128

' ======================================================================
' SICOT - SISTEMA DE CAPTURA DE TICKETS Y CONTROL DE COMPRAS
' MODULO 02 - ESTRUCTURA BASE DE DATOS
'
' EJECUTAR:
'   SICOT_02_Instalar_Estructura
'
' CREA LAS TABLAS:
'   SICOT_CONFIG
'   SICOT_USUARIOS
'   SICOT_PRESENTACIONES
'   SICOT_CARGAS_ODOO
'   SICOT_PRODUCTOS_ODOO
'   SICOT_TICKETS
'   SICOT_TICKET_DETALLE
'   SICOT_NUEVOS_PRODUCTOS
'   SICOT_CAMBIOS_CODIGO
'   SICOT_CAMBIOS_PRECIO
'
' REGLAS IMPORTANTES:
'   - Una instalacion corresponde a una sola sucursal.
'   - El importador posterior podra leer ambos formatos de Odoo.
'   - Proveedor se obtiene de "Categoria de Punto de venta" de Odoo.
'   - Los tickets conservan fotografia historica de costos/precios.
'   - Cada linea guarda SIEMPRE costo por presentacion y costo por pieza.
'   - Los comprobantes se guardaran por RUTA, no dentro del ACCDB.
'   - Compatible sin requerir activar manualmente la referencia DAO.
' ======================================================================

Public Sub SICOT_02_Instalar_Estructura()
    On Error GoTo Err_Handler

    Dim db As Object
    Set db = CurrentDb

    If SICOT_02_HayEstructura Then
        If MsgBox( _
            "Ya existe una estructura SICOT en esta base." & vbCrLf & vbCrLf & _
            "Si continua, se eliminaran las tablas SICOT de datos y se crearan nuevamente." & vbCrLf & _
            "Use esta opcion solamente durante la instalacion/desarrollo." & vbCrLf & vbCrLf & _
            "¿Desea continuar?", _
            vbExclamation + vbYesNo + vbDefaultButton2, _
            "SICOT - Estructura") <> vbYes Then
            Exit Sub
        End If
    End If

    Application.Echo False
    DoCmd.SetWarnings False

    SICOT_02_EliminarRelaciones
    SICOT_02_EliminarTablas

    SICOT_02_Crear_CONFIG db
    SICOT_02_Crear_USUARIOS db
    SICOT_02_Crear_PRESENTACIONES db
    SICOT_02_Crear_CARGAS_ODOO db
    SICOT_02_Crear_PRODUCTOS_ODOO db
    SICOT_02_Crear_TICKETS db
    SICOT_02_Crear_TICKET_DETALLE db
    SICOT_02_Crear_NUEVOS_PRODUCTOS db
    SICOT_02_Crear_CAMBIOS_CODIGO db
    SICOT_02_Crear_CAMBIOS_PRECIO db

    SICOT_02_CrearRelaciones db
    SICOT_02_DatosIniciales db

    DoCmd.SetWarnings True
    Application.Echo True

    MsgBox _
        "La estructura base de SICOT fue instalada correctamente." & vbCrLf & vbCrLf & _
        "Tablas creadas: 10" & vbCrLf & _
        "Estado inicial Odoo: SIN CARGA" & vbCrLf & _
        "Usuario inicial: ADMINISTRADOR", _
        vbInformation, "SICOT"

    Exit Sub

Err_Handler:
    DoCmd.SetWarnings True
    Application.Echo True

    MsgBox _
        "No fue posible instalar la estructura de SICOT." & vbCrLf & _
        "Error " & Err.Number & ": " & Err.Description, _
        vbCritical, "SICOT"
End Sub

' ======================================================================
' TABLA: CONFIG
' ======================================================================
Private Sub SICOT_02_Crear_CONFIG(ByVal db As Object)
    Dim T As Object
    Set T = db.CreateTableDef("SICOT_CONFIG")

    SICOT_02_AddAuto T, "IdConfig"
    SICOT_02_AddText T, "Sucursal", 100, False
    SICOT_02_AddText T, "RutaDatos", 255, False
    SICOT_02_AddText T, "RutaTickets", 255, False

    SICOT_02_AddText T, "EstadoBaseOdoo", 40, True
    SICOT_02_AddDate T, "FechaUltimaCargaOdoo", False
    SICOT_02_AddLong T, "IdUltimaCargaOdoo", False
    SICOT_02_AddBool T, "RequiereActualizarOdoo", True
    SICOT_02_AddMemo T, "MotivoActualizacionOdoo"
    SICOT_02_AddDate T, "FechaSolicitudActualizacion", False

    ' Se configura posteriormente desde el modulo de Configuracion.
    ' No se fija aqui un porcentaje arbitrario.
    SICOT_02_AddDouble T, "UmbralAlertaCostoPct", False

    SICOT_02_AddText T, "VersionSistema", 20, True
    SICOT_02_AddDate T, "FechaCreacion", True

    db.TableDefs.Append T
    SICOT_02_PK db.TableDefs("SICOT_CONFIG"), "PK_SICOT_CONFIG", "IdConfig"
End Sub

' ======================================================================
' TABLA: USUARIOS
' ======================================================================
Private Sub SICOT_02_Crear_USUARIOS(ByVal db As Object)
    Dim T As Object
    Set T = db.CreateTableDef("SICOT_USUARIOS")

    SICOT_02_AddAuto T, "IdUsuario"
    SICOT_02_AddText T, "Usuario", 50, True
    SICOT_02_AddText T, "Nombre", 120, True
    SICOT_02_AddText T, "ClaveHash", 255, False
    SICOT_02_AddText T, "Rol", 30, True
    SICOT_02_AddBool T, "Activo", True
    SICOT_02_AddDate T, "FechaAlta", True
    SICOT_02_AddDate T, "FechaUltimoAcceso", False

    db.TableDefs.Append T

    SICOT_02_PK db.TableDefs("SICOT_USUARIOS"), "PK_SICOT_USUARIOS", "IdUsuario"
    SICOT_02_Index db.TableDefs("SICOT_USUARIOS"), "UX_SICOT_USUARIO", "Usuario", True
End Sub

' ======================================================================
' TABLA: PRESENTACIONES
' ======================================================================
Private Sub SICOT_02_Crear_PRESENTACIONES(ByVal db As Object)
    Dim T As Object
    Set T = db.CreateTableDef("SICOT_PRESENTACIONES")

    SICOT_02_AddAuto T, "IdPresentacion"
    SICOT_02_AddText T, "Presentacion", 100, True
    SICOT_02_AddLong T, "PiezasPorPresentacion", True
    SICOT_02_AddBool T, "Activo", True
    SICOT_02_AddDate T, "FechaAlta", True
    SICOT_02_AddDate T, "FechaModificacion", False
    SICOT_02_AddText T, "UsuarioModifica", 50, False

    db.TableDefs.Append T

    SICOT_02_PK db.TableDefs("SICOT_PRESENTACIONES"), "PK_SICOT_PRESENTACIONES", "IdPresentacion"
    SICOT_02_Index db.TableDefs("SICOT_PRESENTACIONES"), "UX_SICOT_PRESENTACION", "Presentacion", True
End Sub

' ======================================================================
' TABLA: CARGAS ODOO
' ======================================================================
Private Sub SICOT_02_Crear_CARGAS_ODOO(ByVal db As Object)
    Dim T As Object
    Set T = db.CreateTableDef("SICOT_CARGAS_ODOO")

    SICOT_02_AddAuto T, "IdCargaOdoo"
    SICOT_02_AddDate T, "FechaCarga", True
    SICOT_02_AddText T, "NombreArchivo", 255, True
    SICOT_02_AddText T, "RutaArchivoOrigen", 255, False
    SICOT_02_AddText T, "TipoReporteDetectado", 50, False
    SICOT_02_AddLong T, "TotalRegistros", True
    SICOT_02_AddText T, "UsuarioCarga", 50, False
    SICOT_02_AddBool T, "EsVigente", True
    SICOT_02_AddMemo T, "Observaciones"

    db.TableDefs.Append T

    SICOT_02_PK db.TableDefs("SICOT_CARGAS_ODOO"), "PK_SICOT_CARGAS_ODOO", "IdCargaOdoo"
    SICOT_02_Index db.TableDefs("SICOT_CARGAS_ODOO"), "IX_SICOT_CARGA_FECHA", "FechaCarga", False
End Sub

' ======================================================================
' TABLA: PRODUCTOS ODOO VIGENTES
' ======================================================================
Private Sub SICOT_02_Crear_PRODUCTOS_ODOO(ByVal db As Object)
    Dim T As Object
    Set T = db.CreateTableDef("SICOT_PRODUCTOS_ODOO")

    SICOT_02_AddAuto T, "IdProductoOdoo"
    SICOT_02_AddLong T, "IdCargaOdoo", True

    SICOT_02_AddText T, "CodigoBarras", 100, False
    SICOT_02_AddText T, "Nombre", 255, True
    SICOT_02_AddText T, "ValoresVariantes", 255, False
    SICOT_02_AddText T, "NombreCompleto", 255, True

    SICOT_02_AddCurrency T, "PrecioVenta", False
    SICOT_02_AddCurrency T, "Coste", False

    SICOT_02_AddText T, "CategoriaPuntoVenta", 255, False

    SICOT_02_AddBool T, "Activo", True
    SICOT_02_AddDate T, "FechaCarga", True

    db.TableDefs.Append T

    SICOT_02_PK db.TableDefs("SICOT_PRODUCTOS_ODOO"), "PK_SICOT_PRODUCTOS_ODOO", "IdProductoOdoo"

    SICOT_02_Index db.TableDefs("SICOT_PRODUCTOS_ODOO"), "IX_SICOT_PROD_CODIGO", "CodigoBarras", False
    SICOT_02_Index db.TableDefs("SICOT_PRODUCTOS_ODOO"), "IX_SICOT_PROD_NOMBRE", "NombreCompleto", False
    SICOT_02_Index db.TableDefs("SICOT_PRODUCTOS_ODOO"), "IX_SICOT_PROD_PROVEEDOR", "CategoriaPuntoVenta", False
    SICOT_02_IndexMulti db.TableDefs("SICOT_PRODUCTOS_ODOO"), "IX_SICOT_PROD_CARGA_COD", _
                        Array("IdCargaOdoo", "CodigoBarras"), False
End Sub

' ======================================================================
' TABLA: TICKETS
' ======================================================================
Private Sub SICOT_02_Crear_TICKETS(ByVal db As Object)
    Dim T As Object
    Set T = db.CreateTableDef("SICOT_TICKETS")

    SICOT_02_AddAuto T, "IdTicket"

    SICOT_02_AddText T, "FolioSistema", 40, True
    SICOT_02_AddDate T, "FechaCaptura", True

    ' El proveedor se obtiene del reporte Odoo; NO existe catalogo manual.
    SICOT_02_AddText T, "Proveedor", 255, True

    ' Importe que aparece/pago el ticket fisico.
    SICOT_02_AddCurrency T, "ImporteTotalTicket", True

    ' Totales calculados conforme avanza la captura.
    SICOT_02_AddLong T, "TotalProductos", True
    SICOT_02_AddCurrency T, "ImporteCapturadoBase", True
    SICOT_02_AddCurrency T, "ImporteCapturadoConIEPS", True
    SICOT_02_AddCurrency T, "DiferenciaTicket", True

    ' Comprobante: se guarda RUTA para no inflar el ACCDB.
    SICOT_02_AddText T, "NombreArchivoComprobante", 255, False
    SICOT_02_AddMemo T, "RutaComprobante"
    SICOT_02_AddText T, "TipoArchivoComprobante", 20, False

    ' EN CAPTURA / CAPTURADO / REGISTRADO ODOO / CANCELADO
    SICOT_02_AddText T, "EstadoTicket", 40, True

    SICOT_02_AddLong T, "IdCargaOdooUsada", False
    SICOT_02_AddText T, "UsuarioCaptura", 50, False

    SICOT_02_AddDate T, "FechaUltimaModificacion", True
    SICOT_02_AddDate T, "FechaFinalizacion", False
    SICOT_02_AddDate T, "FechaRegistroOdoo", False
    SICOT_02_AddText T, "UsuarioRegistroOdoo", 50, False

    SICOT_02_AddMemo T, "Observaciones"

    db.TableDefs.Append T

    SICOT_02_PK db.TableDefs("SICOT_TICKETS"), "PK_SICOT_TICKETS", "IdTicket"
    SICOT_02_Index db.TableDefs("SICOT_TICKETS"), "UX_SICOT_FOLIO", "FolioSistema", True
    SICOT_02_Index db.TableDefs("SICOT_TICKETS"), "IX_SICOT_TICKET_FECHA", "FechaCaptura", False
    SICOT_02_Index db.TableDefs("SICOT_TICKETS"), "IX_SICOT_TICKET_PROV", "Proveedor", False
    SICOT_02_Index db.TableDefs("SICOT_TICKETS"), "IX_SICOT_TICKET_ESTADO", "EstadoTicket", False
End Sub

' ======================================================================
' TABLA: DETALLE DE TICKET
' ======================================================================
Private Sub SICOT_02_Crear_TICKET_DETALLE(ByVal db As Object)
    Dim T As Object
    Set T = db.CreateTableDef("SICOT_TICKET_DETALLE")

    SICOT_02_AddAuto T, "IdDetalle"
    SICOT_02_AddLong T, "IdTicket", True
    SICOT_02_AddLong T, "Renglon", True

    ' CODIGO / NOMBRE / NUEVO
    SICOT_02_AddText T, "TipoBusqueda", 20, False

    ' Nulo cuando es producto nuevo.
    SICOT_02_AddLong T, "IdProductoOdoo", False

    SICOT_02_AddBool T, "EsNuevoProducto", True

    SICOT_02_AddText T, "CodigoBarrasOriginal", 100, False
    SICOT_02_AddText T, "CodigoBarrasActual", 100, False
    SICOT_02_AddBool T, "CambioCodigoBarras", True

    ' Para productos nuevos y para conservar fotografia historica.
    SICOT_02_AddText T, "NombreBase", 180, False
    SICOT_02_AddText T, "SaborVariante", 150, False
    SICOT_02_AddText T, "Contenido", 100, False
    SICOT_02_AddText T, "NombreCompleto", 255, True

    ' Precio Odoo anterior y precio sugerido para producto nuevo.
    SICOT_02_AddCurrency T, "PrecioVentaOdoo", False
    SICOT_02_AddCurrency T, "PrecioVentaSugerido", False

    ' COMPRA
    SICOT_02_AddDouble T, "CantidadComprada", True
    SICOT_02_AddLong T, "IdPresentacion", True

    ' Se guarda snapshot, aunque despues se modifique el catalogo.
    SICOT_02_AddText T, "PresentacionSnapshot", 100, True
    SICOT_02_AddLong T, "PiezasPorPresentacion", True
    SICOT_02_AddDouble T, "TotalPiezas", True

    ' IMPORTE / IEPS
    SICOT_02_AddCurrency T, "ImporteBase", True
    SICOT_02_AddBool T, "AplicaIEPS", True
    SICOT_02_AddDouble T, "TasaIEPS", True
    SICOT_02_AddCurrency T, "ImporteIEPS", True
    SICOT_02_AddCurrency T, "ImporteConIEPS", True

    ' FUNDAMENTALES: SIEMPRE PRESENTES
    SICOT_02_AddCurrency T, "CostoPorPresentacion", True
    SICOT_02_AddCurrency T, "CostoPorPieza", True

    ' Comparacion contra Odoo al momento de la compra.
    SICOT_02_AddCurrency T, "CosteOdoo", False
    SICOT_02_AddCurrency T, "DiferenciaCoste", False
    SICOT_02_AddDouble T, "DiferenciaCostePct", False
    SICOT_02_AddBool T, "AlertaDiferenciaCoste", True

    SICOT_02_AddDate T, "FechaAlta", True
    SICOT_02_AddDate T, "FechaModificacion", False

    db.TableDefs.Append T

    SICOT_02_PK db.TableDefs("SICOT_TICKET_DETALLE"), "PK_SICOT_TICKET_DETALLE", "IdDetalle"
    SICOT_02_Index db.TableDefs("SICOT_TICKET_DETALLE"), "IX_SICOT_DET_TICKET", "IdTicket", False
    SICOT_02_Index db.TableDefs("SICOT_TICKET_DETALLE"), "IX_SICOT_DET_CODIGO", "CodigoBarrasActual", False
    SICOT_02_Index db.TableDefs("SICOT_TICKET_DETALLE"), "IX_SICOT_DET_NOMBRE", "NombreCompleto", False
    SICOT_02_IndexMulti db.TableDefs("SICOT_TICKET_DETALLE"), "UX_SICOT_DET_RENGLON", _
                        Array("IdTicket", "Renglon"), True
End Sub

' ======================================================================
' TABLA: PENDIENTES - NUEVOS PRODUCTOS
' ======================================================================
Private Sub SICOT_02_Crear_NUEVOS_PRODUCTOS(ByVal db As Object)
    Dim T As Object
    Set T = db.CreateTableDef("SICOT_NUEVOS_PRODUCTOS")

    SICOT_02_AddAuto T, "IdNuevoProducto"
    SICOT_02_AddLong T, "IdDetalle", True

    ' PENDIENTE / ELABORADO
    SICOT_02_AddText T, "Estado", 30, True

    SICOT_02_AddDate T, "FechaGenerado", True
    SICOT_02_AddDate T, "FechaElaborado", False
    SICOT_02_AddText T, "UsuarioElabora", 50, False
    SICOT_02_AddMemo T, "Observaciones"

    db.TableDefs.Append T

    SICOT_02_PK db.TableDefs("SICOT_NUEVOS_PRODUCTOS"), "PK_SICOT_NUEVOS_PRODUCTOS", "IdNuevoProducto"
    SICOT_02_Index db.TableDefs("SICOT_NUEVOS_PRODUCTOS"), "UX_SICOT_NUEVO_DET", "IdDetalle", True
    SICOT_02_Index db.TableDefs("SICOT_NUEVOS_PRODUCTOS"), "IX_SICOT_NUEVO_EST", "Estado", False
End Sub

' ======================================================================
' TABLA: PENDIENTES - CAMBIOS DE CODIGO
' ======================================================================
Private Sub SICOT_02_Crear_CAMBIOS_CODIGO(ByVal db As Object)
    Dim T As Object
    Set T = db.CreateTableDef("SICOT_CAMBIOS_CODIGO")

    SICOT_02_AddAuto T, "IdCambioCodigo"
    SICOT_02_AddLong T, "IdDetalle", True
    SICOT_02_AddText T, "CodigoAnterior", 100, True
    SICOT_02_AddText T, "CodigoNuevo", 100, True

    SICOT_02_AddText T, "Estado", 30, True
    SICOT_02_AddDate T, "FechaGenerado", True
    SICOT_02_AddDate T, "FechaElaborado", False
    SICOT_02_AddText T, "UsuarioElabora", 50, False
    SICOT_02_AddMemo T, "Observaciones"

    db.TableDefs.Append T

    SICOT_02_PK db.TableDefs("SICOT_CAMBIOS_CODIGO"), "PK_SICOT_CAMBIOS_CODIGO", "IdCambioCodigo"
    SICOT_02_Index db.TableDefs("SICOT_CAMBIOS_CODIGO"), "UX_SICOT_COD_DET", "IdDetalle", True
    SICOT_02_Index db.TableDefs("SICOT_CAMBIOS_CODIGO"), "IX_SICOT_COD_EST", "Estado", False
End Sub

' ======================================================================
' TABLA: PENDIENTES - CAMBIOS DE PRECIO
' ======================================================================
Private Sub SICOT_02_Crear_CAMBIOS_PRECIO(ByVal db As Object)
    Dim T As Object
    Set T = db.CreateTableDef("SICOT_CAMBIOS_PRECIO")

    SICOT_02_AddAuto T, "IdCambioPrecio"
    SICOT_02_AddLong T, "IdDetalle", True

    SICOT_02_AddCurrency T, "CosteAnteriorOdoo", True
    SICOT_02_AddCurrency T, "CosteNuevoTicket", True
    SICOT_02_AddCurrency T, "DiferenciaCoste", True

    SICOT_02_AddCurrency T, "PrecioVentaAnteriorOdoo", True
    SICOT_02_AddCurrency T, "PrecioVentaNuevoCalculado", True

    SICOT_02_AddText T, "Estado", 30, True
    SICOT_02_AddDate T, "FechaGenerado", True
    SICOT_02_AddDate T, "FechaElaborado", False
    SICOT_02_AddText T, "UsuarioElabora", 50, False
    SICOT_02_AddMemo T, "Observaciones"

    db.TableDefs.Append T

    SICOT_02_PK db.TableDefs("SICOT_CAMBIOS_PRECIO"), "PK_SICOT_CAMBIOS_PRECIO", "IdCambioPrecio"
    SICOT_02_Index db.TableDefs("SICOT_CAMBIOS_PRECIO"), "UX_SICOT_PRECIO_DET", "IdDetalle", True
    SICOT_02_Index db.TableDefs("SICOT_CAMBIOS_PRECIO"), "IX_SICOT_PRECIO_EST", "Estado", False
End Sub

' ======================================================================
' RELACIONES
' ======================================================================
Private Sub SICOT_02_CrearRelaciones(ByVal db As Object)
    ' Carga Odoo -> Productos Odoo
    SICOT_02_Relacion db, "REL_CARGA_PRODUCTOS", _
                      "SICOT_CARGAS_ODOO", "SICOT_PRODUCTOS_ODOO", _
                      "IdCargaOdoo", "IdCargaOdoo", False

    ' Ticket -> Detalle
    SICOT_02_Relacion db, "REL_TICKET_DETALLE", _
                      "SICOT_TICKETS", "SICOT_TICKET_DETALLE", _
                      "IdTicket", "IdTicket", True

    ' Presentacion -> Detalle
    SICOT_02_Relacion db, "REL_PRESENTACION_DETALLE", _
                      "SICOT_PRESENTACIONES", "SICOT_TICKET_DETALLE", _
                      "IdPresentacion", "IdPresentacion", False

    ' Detalle -> Nuevos
    SICOT_02_Relacion db, "REL_DET_NUEVO", _
                      "SICOT_TICKET_DETALLE", "SICOT_NUEVOS_PRODUCTOS", _
                      "IdDetalle", "IdDetalle", True

    ' Detalle -> Cambio codigo
    SICOT_02_Relacion db, "REL_DET_CODIGO", _
                      "SICOT_TICKET_DETALLE", "SICOT_CAMBIOS_CODIGO", _
                      "IdDetalle", "IdDetalle", True

    ' Detalle -> Cambio precio
    SICOT_02_Relacion db, "REL_DET_PRECIO", _
                      "SICOT_TICKET_DETALLE", "SICOT_CAMBIOS_PRECIO", _
                      "IdDetalle", "IdDetalle", True
End Sub

Private Sub SICOT_02_Relacion(ByVal db As Object, _
                              ByVal NombreRelacion As String, _
                              ByVal TablaPadre As String, _
                              ByVal TablaHija As String, _
                              ByVal CampoPadre As String, _
                              ByVal CampoHijo As String, _
                              ByVal CascadaEliminar As Boolean)

    Dim r As Object
    Dim f As Object
    Dim attrs As Long

    attrs = 0
    If CascadaEliminar Then attrs = SICOT_DB_REL_DELETE_CASCADE

    Set r = db.CreateRelation(NombreRelacion, TablaPadre, TablaHija, attrs)
    Set f = r.CreateField(CampoPadre)
    f.ForeignName = CampoHijo
    r.Fields.Append f
    db.Relations.Append r
End Sub

' ======================================================================
' DATOS INICIALES
' ======================================================================
Private Sub SICOT_02_DatosIniciales(ByVal db As Object)
    db.Execute _
        "INSERT INTO SICOT_CONFIG " & _
        "(Sucursal, RutaDatos, RutaTickets, EstadoBaseOdoo, RequiereActualizarOdoo, " & _
        "VersionSistema, FechaCreacion) VALUES " & _
        "('', '', '', 'SIN CARGA', True, '1.0.0', Now())", _
        SICOT_DB_FAIL_ON_ERROR

    db.Execute _
        "INSERT INTO SICOT_USUARIOS " & _
        "(Usuario, Nombre, Rol, Activo, FechaAlta) VALUES " & _
        "('ADMINISTRADOR', 'ADMINISTRADOR', 'ADMINISTRADOR', True, Now())", _
        SICOT_DB_FAIL_ON_ERROR
End Sub

' ======================================================================
' ELIMINACION CONTROLADA PARA REINSTALAR DURANTE DESARROLLO
' ======================================================================
Private Sub SICOT_02_EliminarRelaciones()
    On Error Resume Next

    Dim db As Object
    Set db = CurrentDb

    db.Relations.Delete "REL_DET_PRECIO"
    db.Relations.Delete "REL_DET_CODIGO"
    db.Relations.Delete "REL_DET_NUEVO"
    db.Relations.Delete "REL_PRESENTACION_DETALLE"
    db.Relations.Delete "REL_TICKET_DETALLE"
    db.Relations.Delete "REL_CARGA_PRODUCTOS"

    On Error GoTo 0
End Sub

Private Sub SICOT_02_EliminarTablas()
    Dim nombres As Variant
    Dim i As Long

    nombres = Array( _
        "SICOT_CAMBIOS_PRECIO", _
        "SICOT_CAMBIOS_CODIGO", _
        "SICOT_NUEVOS_PRODUCTOS", _
        "SICOT_TICKET_DETALLE", _
        "SICOT_TICKETS", _
        "SICOT_PRODUCTOS_ODOO", _
        "SICOT_CARGAS_ODOO", _
        "SICOT_PRESENTACIONES", _
        "SICOT_USUARIOS", _
        "SICOT_CONFIG")

    On Error Resume Next
    For i = LBound(nombres) To UBound(nombres)
        If SICOT_02_ExisteTabla(CStr(nombres(i))) Then
            DoCmd.DeleteObject acTable, CStr(nombres(i))
        End If
    Next i
    On Error GoTo 0
End Sub

Private Function SICOT_02_HayEstructura() As Boolean
    SICOT_02_HayEstructura = _
        SICOT_02_ExisteTabla("SICOT_CONFIG") Or _
        SICOT_02_ExisteTabla("SICOT_TICKETS") Or _
        SICOT_02_ExisteTabla("SICOT_TICKET_DETALLE")
End Function

Private Function SICOT_02_ExisteTabla(ByVal nombreTabla As String) As Boolean
    On Error GoTo NoExiste

    Dim T As Object
    Set T = CurrentDb.TableDefs(nombreTabla)
    SICOT_02_ExisteTabla = True
    Exit Function

NoExiste:
    SICOT_02_ExisteTabla = False
End Function

' ======================================================================
' HELPERS - CAMPOS
' ======================================================================
Private Sub SICOT_02_AddAuto(ByVal T As Object, ByVal nombre As String)
    Dim f As Object
    Set f = T.CreateField(nombre, SICOT_DB_LONG)
    f.Attributes = SICOT_DB_AUTOINCR_FIELD
    f.Required = True
    T.Fields.Append f
End Sub

Private Sub SICOT_02_AddText(ByVal T As Object, ByVal nombre As String, _
                             ByVal Tamano As Integer, ByVal Requerido As Boolean)
    Dim f As Object
    Set f = T.CreateField(nombre, SICOT_DB_TEXT, Tamano)
    f.Required = Requerido
    f.AllowZeroLength = Not Requerido
    T.Fields.Append f
End Sub

Private Sub SICOT_02_AddMemo(ByVal T As Object, ByVal nombre As String)
    Dim f As Object
    Set f = T.CreateField(nombre, SICOT_DB_MEMO)
    f.Required = False
    T.Fields.Append f
End Sub

Private Sub SICOT_02_AddLong(ByVal T As Object, ByVal nombre As String, _
                             ByVal Requerido As Boolean)
    Dim f As Object
    Set f = T.CreateField(nombre, SICOT_DB_LONG)
    f.Required = Requerido
    If Requerido Then f.DefaultValue = "0"
    T.Fields.Append f
End Sub

Private Sub SICOT_02_AddDouble(ByVal T As Object, ByVal nombre As String, _
                               ByVal Requerido As Boolean)
    Dim f As Object
    Set f = T.CreateField(nombre, SICOT_DB_DOUBLE)
    f.Required = Requerido
    If Requerido Then f.DefaultValue = "0"
    T.Fields.Append f
End Sub

Private Sub SICOT_02_AddCurrency(ByVal T As Object, ByVal nombre As String, _
                                 ByVal Requerido As Boolean)
    Dim f As Object
    Set f = T.CreateField(nombre, SICOT_DB_CURRENCY)
    f.Required = Requerido
    If Requerido Then f.DefaultValue = "0"
    T.Fields.Append f
End Sub

Private Sub SICOT_02_AddBool(ByVal T As Object, ByVal nombre As String, _
                             ByVal Requerido As Boolean)
    Dim f As Object
    Set f = T.CreateField(nombre, SICOT_DB_BOOLEAN)
    f.Required = Requerido
    If Requerido Then f.DefaultValue = "False"
    T.Fields.Append f
End Sub

Private Sub SICOT_02_AddDate(ByVal T As Object, ByVal nombre As String, _
                             ByVal Requerido As Boolean)
    Dim f As Object
    Set f = T.CreateField(nombre, SICOT_DB_DATE)
    f.Required = Requerido
    If Requerido Then f.DefaultValue = "Now()"
    T.Fields.Append f
End Sub

' ======================================================================
' HELPERS - INDICES
' ======================================================================
Private Sub SICOT_02_PK(ByVal T As Object, ByVal nombre As String, _
                        ByVal campo As String)
    Dim idx As Object
    Set idx = T.CreateIndex(nombre)
    idx.Primary = True
    idx.Unique = True
    idx.Fields.Append idx.CreateField(campo)
    T.Indexes.Append idx
End Sub

Private Sub SICOT_02_Index(ByVal T As Object, ByVal nombre As String, _
                           ByVal campo As String, ByVal Unico As Boolean)
    Dim idx As Object
    Set idx = T.CreateIndex(nombre)
    idx.Unique = Unico
    idx.Fields.Append idx.CreateField(campo)
    T.Indexes.Append idx
End Sub

Private Sub SICOT_02_IndexMulti(ByVal T As Object, ByVal nombre As String, _
                                ByVal Campos As Variant, ByVal Unico As Boolean)
    Dim idx As Object
    Dim i As Long

    Set idx = T.CreateIndex(nombre)
    idx.Unique = Unico

    For i = LBound(Campos) To UBound(Campos)
        idx.Fields.Append idx.CreateField(CStr(Campos(i)))
    Next i

    T.Indexes.Append idx
End Sub