Option Compare Database
Option Explicit

' ======================================================================
' SICOT - SISTEMA DE CAPTURA DE TICKETS Y CONTROL DE COMPRAS
' MODULO 04 - CARGA BASE ODOO
'
' EJECUTAR UNA SOLA VEZ PARA CREAR/RECREAR EL FORMULARIO:
'   SICOT_04_Instalar_CargaOdoo
'
' CREA:
'   frmSICOT_CargarOdoo
'
' FUNCIONES:
'   - Seleccionar archivo Excel Odoo
'   - Reconocer ambos formatos actuales:
'       Producto (product.product)
'       Variantes de producto (product.product)
'   - Detectar automaticamente:
'       Codigo de barras
'       Nombre
'       Valores de las variantes
'       Precio de venta
'       Coste
'       Categoria de Punto de venta
'   - Formar NombreCompleto = Nombre + Valores de las variantes
'   - Reemplazar catalogo vigente por la carga nueva
'   - Guardar historial de cargas
'   - Actualizar estado de Odoo en SICOT_CONFIG
'   - Refrescar indicador del menu principal
'
' IMPORTANTE:
'   Cada instalacion SICOT corresponde a una sola sucursal.
'   El sistema puede leer cualquiera de los dos reportes de Odoo.
' ======================================================================

Private Const SICOT_04_FORM As String = "frmSICOT_CargarOdoo"
Private Const SICOT_04_TMP As String = "SICOT_TMP_ODOO"

' Paleta
Private Const C_NAVY As Long = 5386245
Private Const C_PURPLE As Long = 10040217
Private Const C_GREEN As Long = 5219128
Private Const C_RED As Long = 3421236
Private Const C_WHITE As Long = 16777215
Private Const C_TEXT As Long = 2500134
Private Const C_MUTED As Long = 6974058
Private Const C_LIGHT As Long = 16448250
Private Const C_BORDER As Long = 14079702
Private Const C_SLATE As Long = 7500402

' ======================================================================
' INSTALADOR
' ======================================================================
Public Sub SICOT_04_Instalar_CargaOdoo()
    On Error GoTo Err_Handler

    If Not SICOT_04_ExisteTabla("SICOT_PRODUCTOS_ODOO") Or _
       Not SICOT_04_ExisteTabla("SICOT_CARGAS_ODOO") Or _
       Not SICOT_04_ExisteTabla("SICOT_CONFIG") Then

        MsgBox "Primero debe instalar SICOT_02_Estructura_Base_Datos.", _
               vbExclamation, "SICOT"
        Exit Sub
    End If

    Application.Echo False
    DoCmd.SetWarnings False

    If SICOT_04_ExisteFormulario(SICOT_04_FORM) Then
        On Error Resume Next
        DoCmd.Close acForm, SICOT_04_FORM, acSaveNo
        On Error GoTo Err_Handler
        DoCmd.DeleteObject acForm, SICOT_04_FORM
    End If

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "SICOT - Cargar Base de Odoo"
        .RecordSelectors = False
        .NavigationButtons = False
        .DividingLines = False
        .ScrollBars = 0
        .AutoCenter = True
        .AutoResize = True
        .PopUp = False
        .Modal = False
        .BorderStyle = 1
        .Width = 19000
        .Section(acDetail).Height = 11150
        .Section(acDetail).BackColor = RGB(248, 250, 252)
        .OnLoad = "=SICOT_04_AlCargar()"
    End With

    ' --------------------------------------------------------------
    ' CABECERA
    ' --------------------------------------------------------------
    SICOT_04_Box frm, "bxHeader", 0, 0, 19000, 1350, RGB(5, 48, 82), RGB(5, 48, 82)

    SICOT_04_Label frm, "lblTitulo", "CARGA DE BASE ODOO", _
                   520, 270, 5800, 430, 20, C_WHITE, True, 1

    SICOT_04_Label frm, "lblSub", _
                   "Importacion y actualizacion del catalogo de productos", _
                   520, 760, 7600, 300, 10, C_WHITE, False, 1

    SICOT_04_Button frm, "cmdSeleccionar", "SELECCIONAR EXCEL", _
                    12100, 360, 2500, 560, RGB(102, 67, 148), C_WHITE, _
                    "=SICOT_04_SeleccionarArchivo()"

    SICOT_04_Button frm, "cmdHistorial", "HISTORIAL", _
                    14780, 360, 1700, 560, RGB(70, 91, 112), C_WHITE, _
                    "=SICOT_04_AbrirHistorial()"

    SICOT_04_Button frm, "cmdRegresar", "REGRESAR", _
                    16650, 360, 1700, 560, RGB(255, 255, 255), RGB(5, 48, 82), _
                    "=SICOT_04_Regresar()"

    ' --------------------------------------------------------------
    ' ESTADO ACTUAL
    ' --------------------------------------------------------------
    SICOT_04_InfoCard frm, "cardEstado", "ESTADO ODOO", "txtEstado", _
                      520, 1670, 3200, 1050, RGB(102, 67, 148)

    SICOT_04_InfoCard frm, "cardFecha", "ULTIMA CARGA", "txtFecha", _
                      3910, 1670, 3300, 1050, RGB(31, 103, 183)

    SICOT_04_InfoCard frm, "cardRegistros", "REGISTROS", "txtRegistros", _
                      7400, 1670, 2700, 1050, RGB(39, 128, 79)

    SICOT_04_InfoCard frm, "cardProveedor", "PROVEEDORES", "txtProveedores", _
                      10290, 1670, 2700, 1050, RGB(216, 144, 0)

    ' --------------------------------------------------------------
    ' ARCHIVO SELECCIONADO
    ' --------------------------------------------------------------
    SICOT_04_Box frm, "bxArchivo", 520, 3070, 17800, 1800, RGB(255, 255, 255), RGB(207, 214, 221)
    SICOT_04_Box frm, "bxArchivoHead", 520, 3070, 17800, 560, RGB(102, 67, 148), RGB(102, 67, 148)

    SICOT_04_Label frm, "lblArchivoHead", "ARCHIVO A IMPORTAR", _
                   800, 3200, 4200, 300, 11, C_WHITE, True, 1

    SICOT_04_Label frm, "lblArchivo", "Archivo:", _
                   800, 3890, 1100, 280, 10, C_TEXT, True, 1

    SICOT_04_TextBox frm, "txtRutaArchivo", _
                     1900, 3825, 11700, 460, True

    SICOT_04_Button frm, "cmdCargar", "CARGAR BASE ODOO", _
                    14200, 3825, 3400, 600, RGB(39, 128, 79), C_WHITE, _
                    "=SICOT_04_CargarArchivo()"

    SICOT_04_Label frm, "lblFormato", _
                   "El sistema reconoce automaticamente ambos formatos de reporte Odoo.", _
                   800, 4410, 10000, 280, 9, C_MUTED, False, 1

    ' --------------------------------------------------------------
    ' RESULTADO / VALIDACION
    ' --------------------------------------------------------------
    SICOT_04_Box frm, "bxResultado", 520, 5150, 8600, 4700, RGB(255, 255, 255), RGB(207, 214, 221)
    SICOT_04_Box frm, "bxResultadoHead", 520, 5150, 8600, 560, RGB(39, 128, 79), RGB(39, 128, 79)

    SICOT_04_Label frm, "lblResultadoHead", "RESULTADO DE LA CARGA", _
                   800, 5280, 4300, 300, 11, C_WHITE, True, 1

    SICOT_04_Label frm, "lblTipoRep", "Tipo de reporte detectado:", _
                   800, 5960, 2800, 280, 10, C_TEXT, True, 1
    SICOT_04_TextBox frm, "txtTipoReporte", 3750, 5890, 4300, 440, True

    SICOT_04_Label frm, "lblRegsImport", "Registros importados:", _
                   800, 6620, 2800, 280, 10, C_TEXT, True, 1
    SICOT_04_TextBox frm, "txtRegsImport", 3750, 6550, 2000, 440, True

    SICOT_04_Label frm, "lblRegsOmit", "Registros omitidos:", _
                   800, 7280, 2800, 280, 10, C_TEXT, True, 1
    SICOT_04_TextBox frm, "txtRegsOmit", 3750, 7210, 2000, 440, True

    SICOT_04_Label frm, "lblProvDetect", "Proveedores detectados:", _
                   800, 7940, 2800, 280, 10, C_TEXT, True, 1
    SICOT_04_TextBox frm, "txtProvDetect", 3750, 7870, 2000, 440, True

    SICOT_04_Label frm, "lblCargaMsg", _
                   "La base vigente solo se reemplaza si el archivo pasa las validaciones.", _
                   800, 8650, 7200, 600, 9, C_MUTED, False, 1

    ' --------------------------------------------------------------
    ' CAMPOS RECONOCIDOS
    ' --------------------------------------------------------------
    SICOT_04_Box frm, "bxCampos", 9440, 5150, 8880, 4700, RGB(255, 255, 255), RGB(207, 214, 221)
    SICOT_04_Box frm, "bxCamposHead", 9440, 5150, 8880, 560, RGB(70, 91, 112), RGB(70, 91, 112)

    SICOT_04_Label frm, "lblCamposHead", "CAMPOS RECONOCIDOS", _
                   9720, 5280, 4300, 300, 11, C_WHITE, True, 1

    SICOT_04_CampoEstado frm, "lblCod", "Codigo de barras", "txtCampoCodigo", _
                         9720, 6000
    SICOT_04_CampoEstado frm, "lblNom", "Nombre", "txtCampoNombre", _
                         9720, 6570
    SICOT_04_CampoEstado frm, "lblVar", "Valores de las variantes", "txtCampoVariantes", _
                         9720, 7140
    SICOT_04_CampoEstado frm, "lblPV", "Precio de venta", "txtCampoPrecio", _
                         9720, 7710
    SICOT_04_CampoEstado frm, "lblCoste", "Coste", "txtCampoCoste", _
                         9720, 8280
    SICOT_04_CampoEstado frm, "lblProv", "Categoria Punto de venta", "txtCampoProveedor", _
                         9720, 8850

    ' --------------------------------------------------------------
    ' PIE
    ' --------------------------------------------------------------
    SICOT_04_Box frm, "bxPie", 0, 10450, 19000, 700, RGB(241, 244, 247), RGB(216, 222, 228)
    SICOT_04_Label frm, "lblPie", _
                   "SICOT | La carga mas reciente se utiliza como base vigente para capturas y comparaciones.", _
                   520, 10650, 12000, 260, 9, C_MUTED, False, 1

    DoCmd.Save acForm, frm.Name

    Dim tmpName As String
    tmpName = frm.Name
    DoCmd.Close acForm, tmpName, acSaveYes
    DoCmd.Rename SICOT_04_FORM, acForm, tmpName

    DoCmd.OpenForm SICOT_04_FORM, acNormal
    SICOT_04_RefrescarEstado

Salida:
    DoCmd.SetWarnings True
    Application.Echo True
    Exit Sub

Err_Handler:
    DoCmd.SetWarnings True
    Application.Echo True

    MsgBox "No fue posible instalar el modulo de carga Odoo." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Sub

' ======================================================================
' AL CARGAR
' ======================================================================
Public Function SICOT_04_AlCargar() As Boolean
    On Error Resume Next
    SICOT_04_RefrescarEstado
    SICOT_04_AlCargar = True
End Function

' ======================================================================
' SELECCIONAR ARCHIVO
' ======================================================================
Public Function SICOT_04_SeleccionarArchivo() As Boolean
    On Error GoTo Err_Handler

    Dim fd As Object
    Dim ruta As String

    Set fd = Application.FileDialog(3)

    With fd
        .Title = "Seleccione el reporte de productos de Odoo"
        .AllowMultiSelect = False
        .Filters.Clear
        .Filters.Add "Archivos de Excel", "*.xlsx;*.xls"

        If .Show <> -1 Then Exit Function
        ruta = .SelectedItems(1)
    End With

    Forms(SICOT_04_FORM)!txtRutaArchivo = ruta
    Forms(SICOT_04_FORM)!txtTipoReporte = Null
    Forms(SICOT_04_FORM)!txtRegsImport = Null
    Forms(SICOT_04_FORM)!txtRegsOmit = Null
    Forms(SICOT_04_FORM)!txtProvDetect = Null

    SICOT_04_LimpiarCamposDetectados

    SICOT_04_SeleccionarArchivo = True
    Exit Function

Err_Handler:
    MsgBox "No fue posible seleccionar el archivo." & vbCrLf & _
           Err.Description, vbExclamation, "SICOT"
End Function

' ======================================================================
' CARGAR ARCHIVO
' ======================================================================
Public Function SICOT_04_CargarArchivo() As Boolean
    On Error GoTo Err_Handler

    Dim frm As Form
    Set frm = Forms(SICOT_04_FORM)

    Dim ruta As String
    ruta = Trim$(Nz(frm!txtRutaArchivo, ""))

    If Len(ruta) = 0 Then
        MsgBox "Seleccione primero un archivo de Odoo.", vbExclamation, "SICOT"
        Exit Function
    End If

    If Len(Dir(ruta)) = 0 Then
        MsgBox "No se encontro el archivo seleccionado.", vbExclamation, "SICOT"
        Exit Function
    End If

    If MsgBox( _
        "Se cargara este archivo como la NUEVA BASE VIGENTE de Odoo." & vbCrLf & vbCrLf & _
        "La carga anterior se conservara en el historial, pero dejara de ser la base activa." & vbCrLf & vbCrLf & _
        "¿Desea continuar?", _
        vbQuestion + vbYesNo + vbDefaultButton2, _
        "SICOT - Cargar Odoo") <> vbYes Then
        Exit Function
    End If

    Application.Echo False

    ' --------------------------------------------------------------
    ' 1. LEER EXCEL DIRECTAMENTE
    ' No dependemos de TransferSpreadsheet para detectar encabezados,
    ' porque Odoo puede traer espacios especiales (ChrW(160)).
    ' --------------------------------------------------------------
    Dim xl As Object
    Dim wb As Object
    Dim ws As Object
    Dim Datos As Variant

    Set xl = CreateObject("Excel.Application")
    xl.Visible = False
    xl.DisplayAlerts = False

    Set wb = xl.Workbooks.Open(ruta, False, True)
    Set ws = wb.Worksheets(1)

    Datos = ws.UsedRange.Value2

    If Not IsArray(Datos) Then
        Err.Raise vbObjectError + 410, , "No fue posible leer la hoja de Excel."
    End If

    Dim filas As Long
    Dim columnas As Long

    filas = UBound(Datos, 1)
    columnas = UBound(Datos, 2)

    If filas < 2 Then
        Err.Raise vbObjectError + 411, , "El archivo no contiene productos para cargar."
    End If

    ' --------------------------------------------------------------
    ' 2. DETECTAR ENCABEZADOS REALES
    ' --------------------------------------------------------------
    Dim colCodigo As Long
    Dim colNombre As Long
    Dim colVariantes As Long
    Dim colPrecio As Long
    Dim colCoste As Long
    Dim colProveedor As Long

    colCodigo = SICOT_04_BuscarColumnaArray(Datos, columnas, _
                Array("Código de barras", "Codigo de barras", "Código barras", "Codigo barras"))

    colNombre = SICOT_04_BuscarColumnaArray(Datos, columnas, _
                Array("Nombre"))

    colVariantes = SICOT_04_BuscarColumnaArray(Datos, columnas, _
                Array("Valores de las variantes", "Valor de las variantes", _
                      "Valores variantes", "Variantes"))

    colPrecio = SICOT_04_BuscarColumnaArray(Datos, columnas, _
                Array("Precio de venta", "Precio venta"))

    colCoste = SICOT_04_BuscarColumnaArray(Datos, columnas, _
                Array("Coste", "Costo"))

    colProveedor = SICOT_04_BuscarColumnaArray(Datos, columnas, _
                Array("Categoría de de Punto de venta", _
                      "Categoria de de Punto de venta", _
                      "Categoría de Punto de venta", _
                      "Categoria de Punto de venta"))

    SICOT_04_MostrarCampo "txtCampoCodigo", SICOT_04_HeaderArray(Datos, colCodigo)
    SICOT_04_MostrarCampo "txtCampoNombre", SICOT_04_HeaderArray(Datos, colNombre)
    SICOT_04_MostrarCampo "txtCampoVariantes", SICOT_04_HeaderArray(Datos, colVariantes)
    SICOT_04_MostrarCampo "txtCampoPrecio", SICOT_04_HeaderArray(Datos, colPrecio)
    SICOT_04_MostrarCampo "txtCampoCoste", SICOT_04_HeaderArray(Datos, colCoste)
    SICOT_04_MostrarCampo "txtCampoProveedor", SICOT_04_HeaderArray(Datos, colProveedor)

    If colCodigo = 0 Or _
       colNombre = 0 Or _
       colPrecio = 0 Or _
       colCoste = 0 Or _
       colProveedor = 0 Then

        wb.Close False
        xl.Quit
        Set ws = Nothing
        Set wb = Nothing
        Set xl = Nothing

        Application.Echo True

        MsgBox _
            "El archivo no contiene todos los campos indispensables de Odoo." & vbCrLf & vbCrLf & _
            "Revise los campos reconocidos en pantalla.", _
            vbExclamation, "SICOT"
        Exit Function
    End If

    Dim tipoReporte As String
    If InStr(1, SICOT_04_HeaderArray(Datos, colProveedor), "de de", vbTextCompare) > 0 Then
        tipoReporte = "PRODUCTO"
    Else
        tipoReporte = "VARIANTES DE PRODUCTO"
    End If

    ' --------------------------------------------------------------
    ' 3. VALIDAR CONTENIDO
    ' --------------------------------------------------------------
    Dim r As Long
    Dim totalValidos As Long
    Dim totalOmitidos As Long
    Dim proveedores As Object
    Set proveedores = CreateObject("Scripting.Dictionary")

    Dim nombre As String
    Dim proveedor As String

    For r = 2 To filas
        nombre = Trim$(Nz(SICOT_04_ArrayValue(Datos, r, colNombre), ""))

        If Len(nombre) = 0 Then
            totalOmitidos = totalOmitidos + 1
        Else
            totalValidos = totalValidos + 1

            proveedor = Trim$(Nz(SICOT_04_ArrayValue(Datos, r, colProveedor), ""))

            If Len(proveedor) > 0 Then
                If Not proveedores.Exists(UCase$(proveedor)) Then
                    proveedores.Add UCase$(proveedor), proveedor
                End If
            End If
        End If
    Next r

    If totalValidos = 0 Then
        wb.Close False
        xl.Quit
        Set ws = Nothing
        Set wb = Nothing
        Set xl = Nothing

        Application.Echo True

        MsgBox "El archivo no contiene productos validos para cargar.", _
               vbExclamation, "SICOT"
        Exit Function
    End If

    ' --------------------------------------------------------------
    ' 4. CREAR REGISTRO DE CARGA
    ' --------------------------------------------------------------
    Dim db As Object
    Set db = CurrentDb

    db.Execute "UPDATE SICOT_CARGAS_ODOO SET EsVigente=False WHERE EsVigente=True"

    Dim nombreArchivo As String
    nombreArchivo = Mid$(ruta, InStrRev(ruta, "\") + 1)

    db.Execute _
        "INSERT INTO SICOT_CARGAS_ODOO " & _
        "(FechaCarga, NombreArchivo, RutaArchivoOrigen, TipoReporteDetectado, " & _
        "TotalRegistros, UsuarioCarga, EsVigente) VALUES (" & _
        "Now()," & _
        "'" & SICOT_04_SQL(nombreArchivo) & "'," & _
        "'" & SICOT_04_SQL(ruta) & "'," & _
        "'" & SICOT_04_SQL(tipoReporte) & "'," & _
        totalValidos & "," & _
        "'ADMINISTRADOR'," & _
        "True)"

    Dim idCarga As Long
    idCarga = Nz(DMax("IdCargaOdoo", "SICOT_CARGAS_ODOO"), 0)

    If idCarga = 0 Then
        Err.Raise vbObjectError + 412, , "No fue posible obtener el folio de la nueva carga."
    End If

    ' --------------------------------------------------------------
    ' 5. REEMPLAZAR BASE VIGENTE
    ' --------------------------------------------------------------
    db.Execute "DELETE FROM SICOT_PRODUCTOS_ODOO"

    Dim codigo As String
    Dim Variantes As String
    Dim nombreCompleto As String
    Dim precio As Currency
    Dim coste As Currency
    Dim insertados As Long
    Dim omitidos As Long

    For r = 2 To filas
        nombre = Trim$(Nz(SICOT_04_ArrayValue(Datos, r, colNombre), ""))

        If Len(nombre) = 0 Then
            omitidos = omitidos + 1
        Else
            codigo = SICOT_04_ValorTexto(SICOT_04_ArrayValue(Datos, r, colCodigo))

            If colVariantes > 0 Then
                Variantes = Trim$(Nz(SICOT_04_ArrayValue(Datos, r, colVariantes), ""))
            Else
                Variantes = ""
            End If

            nombreCompleto = SICOT_04_FormarNombreCompleto(nombre, Variantes)
            proveedor = Trim$(Nz(SICOT_04_ArrayValue(Datos, r, colProveedor), ""))

            precio = SICOT_04_ValorMoneda(SICOT_04_ArrayValue(Datos, r, colPrecio))
            coste = SICOT_04_ValorMoneda(SICOT_04_ArrayValue(Datos, r, colCoste))

            db.Execute _
                "INSERT INTO SICOT_PRODUCTOS_ODOO " & _
                "(IdCargaOdoo, CodigoBarras, Nombre, ValoresVariantes, NombreCompleto, " & _
                "PrecioVenta, Coste, CategoriaPuntoVenta, Activo, FechaCarga) VALUES (" & _
                idCarga & "," & _
                SICOT_04_SQLNull(codigo) & "," & _
                "'" & SICOT_04_SQL(nombre) & "'," & _
                SICOT_04_SQLNull(Variantes) & "," & _
                "'" & SICOT_04_SQL(nombreCompleto) & "'," & _
                SICOT_04_NumSQL(precio) & "," & _
                SICOT_04_NumSQL(coste) & "," & _
                SICOT_04_SQLNull(proveedor) & "," & _
                "True,Now())"

            insertados = insertados + 1
        End If
    Next r

    ' --------------------------------------------------------------
    ' 6. ACTUALIZAR CONFIGURACION
    ' --------------------------------------------------------------
    db.Execute _
        "UPDATE SICOT_CONFIG SET " & _
        "EstadoBaseOdoo='ACTUALIZADA'," & _
        "FechaUltimaCargaOdoo=Now()," & _
        "IdUltimaCargaOdoo=" & idCarga & "," & _
        "RequiereActualizarOdoo=False," & _
        "MotivoActualizacionOdoo=Null," & _
        "FechaSolicitudActualizacion=Null"

    ' --------------------------------------------------------------
    ' 7. CERRAR EXCEL
    ' --------------------------------------------------------------
    wb.Close False
    xl.Quit

    Set ws = Nothing
    Set wb = Nothing
    Set xl = Nothing

    Application.Echo True

    ' --------------------------------------------------------------
    ' 8. MOSTRAR RESULTADO
    ' --------------------------------------------------------------
    frm!txtTipoReporte = tipoReporte
    frm!txtRegsImport = insertados
    frm!txtRegsOmit = omitidos
    frm!txtProvDetect = proveedores.Count

    SICOT_04_RefrescarEstado
    SICOT_04_RefrescarMenu

    MsgBox _
        "Base Odoo cargada correctamente." & vbCrLf & vbCrLf & _
        "Tipo detectado: " & tipoReporte & vbCrLf & _
        "Productos cargados: " & Format(insertados, "#,##0") & vbCrLf & _
        "Registros omitidos: " & Format(omitidos, "#,##0") & vbCrLf & _
        "Proveedores detectados: " & Format(proveedores.Count, "#,##0"), _
        vbInformation, "SICOT"

    SICOT_04_CargarArchivo = True
    Exit Function

Err_Handler:
    Application.Echo True

    On Error Resume Next
    If Not wb Is Nothing Then wb.Close False
    If Not xl Is Nothing Then xl.Quit
    Set ws = Nothing
    Set wb = Nothing
    Set xl = Nothing
    On Error GoTo 0

    MsgBox _
        "No fue posible cargar la base Odoo." & vbCrLf & _
        "Error " & Err.Number & ": " & Err.Description, _
        vbCritical, "SICOT"
End Function

' ======================================================================
' REFRESCAR ESTADO
' ======================================================================
Public Sub SICOT_04_RefrescarEstado()
    On Error GoTo Err_Handler

    If Not SICOT_04_FormCargado(SICOT_04_FORM) Then Exit Sub

    Dim frm As Form
    Set frm = Forms(SICOT_04_FORM)

    Dim estado As String
    Dim fecha As Variant
    Dim idCarga As Variant
    Dim registros As Long
    Dim proveedores As Long

    estado = Nz(DLookup("EstadoBaseOdoo", "SICOT_CONFIG"), "SIN CARGA")
    fecha = DLookup("FechaUltimaCargaOdoo", "SICOT_CONFIG")
    idCarga = DLookup("IdUltimaCargaOdoo", "SICOT_CONFIG")

    registros = DCount("*", "SICOT_PRODUCTOS_ODOO")
    proveedores = SICOT_04_ContarProveedores()

    frm!txtEstado = estado

    If IsNull(fecha) Then
        frm!txtFecha = "SIN CARGA"
    Else
        frm!txtFecha = Format(fecha, "dd/mm/yyyy hh:nn")
    End If

    frm!txtRegistros = registros
    frm!txtProveedores = proveedores

    Exit Sub

Err_Handler:
End Sub

' ======================================================================
' REFRESCAR MENU PRINCIPAL
' ======================================================================
Public Sub SICOT_04_RefrescarMenu()
    On Error Resume Next

    If Not SICOT_04_FormCargado("frmSICOT_MenuPrincipal") Then Exit Sub

    Dim frm As Form
    Set frm = Forms("frmSICOT_MenuPrincipal")

    Dim estado As String
    Dim fecha As Variant
    Dim registros As Long
    Dim requiere As Boolean

    estado = Nz(DLookup("EstadoBaseOdoo", "SICOT_CONFIG"), "SIN CARGA")
    fecha = DLookup("FechaUltimaCargaOdoo", "SICOT_CONFIG")
    registros = DCount("*", "SICOT_PRODUCTOS_ODOO")
    requiere = Nz(DLookup("RequiereActualizarOdoo", "SICOT_CONFIG"), True)

    If requiere Then
        frm!lblOdooTitulo.Caption = "BASE ODOO PENDIENTE DE ACTUALIZAR"
        frm!lblOdooIndicador.Caption = "!"
        frm!lblOdooIndicador.ForeColor = RGB(216, 144, 0)
    Else
        frm!lblOdooTitulo.Caption = "BASE ODOO ACTUALIZADA"
        frm!lblOdooIndicador.Caption = ChrW(&H2714)
        frm!lblOdooIndicador.ForeColor = RGB(68, 201, 111)
    End If

    If IsNull(fecha) Then
        frm!lblOdooFecha.Caption = "Ultima actualizacion: Sin carga registrada"
    Else
        frm!lblOdooFecha.Caption = _
            "Ultima actualizacion: " & Format(fecha, "dd/mm/yyyy hh:nn")
    End If

    frm!lblOdooRegistros.Caption = _
        "Registros cargados: " & Format(registros, "#,##0")
End Sub

' ======================================================================
' CONTAR PROVEEDORES
' ======================================================================
Private Function SICOT_04_ContarProveedores() As Long
    On Error GoTo SALIR

    Dim rs As Object
    Set rs = CurrentDb.OpenRecordset( _
        "SELECT COUNT(*) AS N FROM " & _
        "(SELECT DISTINCT CategoriaPuntoVenta FROM SICOT_PRODUCTOS_ODOO " & _
        "WHERE CategoriaPuntoVenta Is Not Null AND CategoriaPuntoVenta<>'')")

    If Not rs.EOF Then
        SICOT_04_ContarProveedores = Nz(rs!n, 0)
    End If

    rs.Close

SALIR:
End Function

' ======================================================================
' HISTORIAL
' ======================================================================
Public Function SICOT_04_AbrirHistorial() As Boolean
    On Error GoTo Err_Handler

    If SICOT_04_ExisteFormulario("frmSICOT_HistorialCargasOdoo") Then
        DoCmd.OpenForm "frmSICOT_HistorialCargasOdoo", acNormal
    Else
        MsgBox _
            "El historial detallado se instalara en el siguiente modulo." & vbCrLf & vbCrLf & _
            "Las cargas ya se estan guardando en SICOT_CARGAS_ODOO.", _
            vbInformation, "SICOT"
    End If

    SICOT_04_AbrirHistorial = True
    Exit Function

Err_Handler:
    MsgBox Err.Description, vbExclamation, "SICOT"
End Function

' ======================================================================
' REGRESAR
' ======================================================================
Public Function SICOT_04_Regresar() As Boolean
    On Error Resume Next

    DoCmd.Close acForm, SICOT_04_FORM

    If SICOT_04_ExisteFormulario("frmSICOT_MenuPrincipal") Then
        DoCmd.OpenForm "frmSICOT_MenuPrincipal", acNormal
        SICOT_04_RefrescarMenu
    End If

    SICOT_04_Regresar = True
End Function


Private Function SICOT_04_BuscarColumnaArray(ByVal Datos As Variant, _
                                             ByVal TotalColumnas As Long, _
                                             ByVal Candidatos As Variant) As Long
    Dim c As Long
    Dim i As Long
    Dim H As String
    Dim cand As String

    For c = 1 To TotalColumnas
        H = SICOT_04_NormalizarEncabezado(CStr(Nz(Datos(1, c), "")))

        For i = LBound(Candidatos) To UBound(Candidatos)
            cand = SICOT_04_NormalizarEncabezado(CStr(Candidatos(i)))

            If H = cand Then
                SICOT_04_BuscarColumnaArray = c
                Exit Function
            End If
        Next i
    Next c
End Function

Private Function SICOT_04_HeaderArray(ByVal Datos As Variant, _
                                      ByVal Columna As Long) As String
    If Columna <= 0 Then
        SICOT_04_HeaderArray = ""
    Else
        SICOT_04_HeaderArray = CStr(Nz(Datos(1, Columna), ""))
    End If
End Function

Private Function SICOT_04_ArrayValue(ByVal Datos As Variant, _
                                     ByVal fila As Long, _
                                     ByVal Columna As Long) As Variant
    If Columna <= 0 Then
        SICOT_04_ArrayValue = Null
    Else
        SICOT_04_ArrayValue = Datos(fila, Columna)
    End If
End Function

' ======================================================================
' DETECCION DE CAMPOS
' ======================================================================
Private Function SICOT_04_BuscarCampo(ByVal tabla As String, _
                                      ByVal Candidatos As Variant) As String
    On Error GoTo SALIR

    Dim T As Object
    Dim f As Object
    Dim i As Long
    Dim normalCampo As String
    Dim normalCand As String

    Set T = CurrentDb.TableDefs(tabla)

    For Each f In T.Fields
        normalCampo = SICOT_04_NormalizarEncabezado(CStr(f.Name))

        For i = LBound(Candidatos) To UBound(Candidatos)
            normalCand = SICOT_04_NormalizarEncabezado(CStr(Candidatos(i)))

            If normalCampo = normalCand Then
                SICOT_04_BuscarCampo = f.Name
                Exit Function
            End If
        Next i
    Next f

SALIR:
End Function

Private Function SICOT_04_NormalizarEncabezado(ByVal texto As String) As String
    Dim s As String

    s = LCase$(texto)

    ' Odoo suele exportar espacios no separables en algunos encabezados,
    ' por ejemplo "Precio de[NBSP]venta".
    s = Replace(s, Chr(160), " ")
    s = Replace(s, ChrW(160), " ")
    s = Replace(s, vbTab, " ")
    s = Replace(s, vbCr, " ")
    s = Replace(s, vbLf, " ")

    s = Replace(s, "á", "a")
    s = Replace(s, "é", "e")
    s = Replace(s, "í", "i")
    s = Replace(s, "ó", "o")
    s = Replace(s, "ú", "u")
    s = Replace(s, "ü", "u")
    s = Replace(s, "ñ", "n")

    s = Trim$(s)

    Do While InStr(s, "  ") > 0
        s = Replace(s, "  ", " ")
    Loop

    SICOT_04_NormalizarEncabezado = s
End Function

Private Sub SICOT_04_MostrarCampo(ByVal Control As String, ByVal campo As String)
    On Error Resume Next

    If Len(campo) = 0 Then
        Forms(SICOT_04_FORM).Controls(Control) = "NO ENCONTRADO"
        Forms(SICOT_04_FORM).Controls(Control).ForeColor = RGB(180, 43, 48)
    Else
        Forms(SICOT_04_FORM).Controls(Control) = campo
        Forms(SICOT_04_FORM).Controls(Control).ForeColor = RGB(39, 128, 79)
    End If
End Sub

Private Sub SICOT_04_LimpiarCamposDetectados()
    On Error Resume Next

    Dim nombres As Variant
    Dim i As Long

    nombres = Array( _
        "txtCampoCodigo", _
        "txtCampoNombre", _
        "txtCampoVariantes", _
        "txtCampoPrecio", _
        "txtCampoCoste", _
        "txtCampoProveedor")

    For i = LBound(nombres) To UBound(nombres)
        Forms(SICOT_04_FORM).Controls(CStr(nombres(i))) = Null
        Forms(SICOT_04_FORM).Controls(CStr(nombres(i))).ForeColor = C_TEXT
    Next i
End Sub

' ======================================================================
' FORMACION DE NOMBRE COMPLETO
' ======================================================================
Private Function SICOT_04_FormarNombreCompleto(ByVal nombre As String, _
                                               ByVal Variantes As String) As String
    Dim n As String
    Dim v As String

    n = Trim$(nombre)
    v = Trim$(Variantes)

    If Len(v) = 0 Then
        SICOT_04_FormarNombreCompleto = n
    Else
        SICOT_04_FormarNombreCompleto = Trim$(n & " " & v)
    End If
End Function

' ======================================================================
' CONVERSIONES
' ======================================================================
Private Function SICOT_04_ValorTexto(ByVal valor As Variant) As String
    If IsNull(valor) Or IsEmpty(valor) Then
        SICOT_04_ValorTexto = ""
    ElseIf IsNumeric(valor) Then
        SICOT_04_ValorTexto = Format$(valor, "0")
    Else
        SICOT_04_ValorTexto = Trim$(CStr(valor))
    End If
End Function

Private Function SICOT_04_ValorMoneda(ByVal valor As Variant) As Currency
    On Error GoTo Cero

    If IsNull(valor) Or Len(Trim$(CStr(Nz(valor, "")))) = 0 Then
        SICOT_04_ValorMoneda = 0
    ElseIf IsNumeric(valor) Then
        SICOT_04_ValorMoneda = CCur(valor)
    Else
        SICOT_04_ValorMoneda = CCur(Replace(Replace(CStr(valor), "$", ""), ",", ""))
    End If

    Exit Function

Cero:
    SICOT_04_ValorMoneda = 0
End Function

' ======================================================================
' SQL HELPERS
' ======================================================================
Private Function SICOT_04_SQL(ByVal texto As String) As String
    SICOT_04_SQL = Replace(texto, "'", "''")
End Function

Private Function SICOT_04_SQLNull(ByVal texto As String) As String
    If Len(Trim$(texto)) = 0 Then
        SICOT_04_SQLNull = "Null"
    Else
        SICOT_04_SQLNull = "'" & SICOT_04_SQL(texto) & "'"
    End If
End Function

Private Function SICOT_04_NumSQL(ByVal valor As Variant) As String
    If IsNull(valor) Or Not IsNumeric(valor) Then
        SICOT_04_NumSQL = "0"
    Else
        SICOT_04_NumSQL = Replace(CStr(CDbl(valor)), ",", ".")
    End If
End Function

' ======================================================================
' HELPERS VISUALES
' ======================================================================
Private Sub SICOT_04_InfoCard(ByVal frm As Form, ByVal nombre As String, _
                              ByVal titulo As String, ByVal campo As String, _
                              ByVal L As Long, ByVal T As Long, _
                              ByVal W As Long, ByVal H As Long, _
                              ByVal accent As Long)

    SICOT_04_Box frm, "bx_" & nombre, L, T, W, H, RGB(255, 255, 255), RGB(214, 220, 226)
    SICOT_04_Box frm, "acc_" & nombre, L, T, 130, H, accent, accent

    SICOT_04_Label frm, "lbl_" & nombre, titulo, _
                   L + 330, T + 180, W - 600, 260, 9, C_MUTED, True, 1

    Dim txt As Control
    Set txt = CreateControl(frm.Name, acTextBox, acDetail, , , _
                            L + 330, T + 500, W - 600, 400)

    With txt
        .Name = campo
        .ControlSource = ""
        .Locked = True
        .TabStop = False
        .BackStyle = 0
        .BorderStyle = 0
        .FontName = "Segoe UI"
        .FontSize = 14
        .FontBold = True
        .ForeColor = accent
    End With
End Sub

Private Sub SICOT_04_CampoEstado(ByVal frm As Form, _
                                 ByVal NombreLabel As String, _
                                 ByVal texto As String, _
                                 ByVal nombreCampo As String, _
                                 ByVal L As Long, ByVal T As Long)

    SICOT_04_Label frm, NombreLabel, texto, _
                   L, T, 2850, 280, 9, C_TEXT, True, 1

    SICOT_04_TextBox frm, nombreCampo, _
                     L + 3050, T - 70, 5050, 420, True
End Sub

Private Sub SICOT_04_Box(ByVal frm As Form, ByVal nombre As String, _
                         ByVal L As Long, ByVal T As Long, _
                         ByVal W As Long, ByVal H As Long, _
                         ByVal fondo As Long, ByVal borde As Long)

    Dim c As Control
    Set c = CreateControl(frm.Name, acRectangle, acDetail, , , L, T, W, H)

    With c
        .Name = nombre
        .BackStyle = 1
        .BackColor = fondo
        .BorderColor = borde
        .BorderWidth = 1
        .SpecialEffect = 0
    End With
End Sub

Private Sub SICOT_04_Label(ByVal frm As Form, ByVal nombre As String, _
                           ByVal texto As String, _
                           ByVal L As Long, ByVal T As Long, _
                           ByVal W As Long, ByVal H As Long, _
                           ByVal tam As Integer, ByVal colorTexto As Long, _
                           ByVal negrita As Boolean, ByVal alineacion As Integer)

    Dim c As Control
    Set c = CreateControl(frm.Name, acLabel, acDetail, , , L, T, W, H)

    With c
        .Name = nombre
        .Caption = texto
        .BackStyle = 0
        .ForeColor = colorTexto
        .FontName = "Segoe UI"
        .FontSize = tam
        .FontBold = negrita
        .TextAlign = alineacion
    End With
End Sub

Private Sub SICOT_04_TextBox(ByVal frm As Form, ByVal nombre As String, _
                             ByVal L As Long, ByVal T As Long, _
                             ByVal W As Long, ByVal H As Long, _
                             ByVal bloqueado As Boolean)

    Dim c As Control
    Set c = CreateControl(frm.Name, acTextBox, acDetail, , , L, T, W, H)

    With c
        .Name = nombre
        .ControlSource = ""
        .FontName = "Segoe UI"
        .FontSize = 9
        .BackColor = IIf(bloqueado, RGB(240, 243, 246), RGB(255, 255, 255))
        .ForeColor = C_TEXT
        .BorderColor = RGB(192, 200, 208)
        .SpecialEffect = 0
        .Locked = bloqueado
        .TabStop = Not bloqueado
    End With
End Sub

Private Sub SICOT_04_Button(ByVal frm As Form, ByVal nombre As String, _
                            ByVal texto As String, _
                            ByVal L As Long, ByVal T As Long, _
                            ByVal W As Long, ByVal H As Long, _
                            ByVal fondo As Long, ByVal colorTexto As Long, _
                            ByVal evento As String)

    SICOT_04_Box frm, "bg_" & nombre, L, T, W, H, fondo, fondo

    SICOT_04_Label frm, "tx_" & nombre, texto, _
                   L + 70, T + 125, W - 140, H - 170, _
                   9, colorTexto, True, 2

    Dim c As Control
    Set c = CreateControl(frm.Name, acCommandButton, acDetail, , , L, T, W, H)

    With c
        .Name = nombre
        .Caption = ""
        .Transparent = True
        .OnClick = evento
        .TabStop = True
    End With
End Sub

' ======================================================================
' HELPERS OBJETOS
' ======================================================================
Private Function SICOT_04_ExisteTabla(ByVal nombreTabla As String) As Boolean
    On Error GoTo NoExiste

    Dim T As Object
    Set T = CurrentDb.TableDefs(nombreTabla)
    SICOT_04_ExisteTabla = True
    Exit Function

NoExiste:
    SICOT_04_ExisteTabla = False
End Function

Private Function SICOT_04_ExisteFormulario(ByVal nombreFormulario As String) As Boolean
    On Error GoTo NoExiste

    Dim ao As AccessObject
    For Each ao In CurrentProject.AllForms
        If StrComp(ao.Name, nombreFormulario, vbTextCompare) = 0 Then
            SICOT_04_ExisteFormulario = True
            Exit Function
        End If
    Next ao

NoExiste:
End Function

Private Function SICOT_04_FormCargado(ByVal nombreFormulario As String) As Boolean
    On Error GoTo NoExiste
    SICOT_04_FormCargado = CurrentProject.AllForms(nombreFormulario).IsLoaded
    Exit Function
NoExiste:
    SICOT_04_FormCargado = False
End Function