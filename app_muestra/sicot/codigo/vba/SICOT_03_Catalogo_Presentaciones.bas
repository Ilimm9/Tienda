Option Compare Database
Option Explicit

' ======================================================================
' SICOT - SISTEMA DE CAPTURA DE TICKETS Y CONTROL DE COMPRAS
' MODULO 03 - CATALOGO DE PRESENTACIONES
'
' EJECUTAR UNA SOLA VEZ PARA CREAR/RECREAR EL FORMULARIO:
'   SICOT_03_Instalar_CatalogoPresentaciones
'
' CREA:
'   frmSICOT_Presentaciones
'
' FUNCIONES:
'   - Importar CATALOGO PRESENTACIONES.xlsx (NOMBRE / CANTIDAD)
'   - Agregar presentaciones
'   - Modificar presentaciones
'   - Eliminar si nunca se ha utilizado
'   - Inactivar si ya existe en tickets historicos
'   - Reactivar
'   - Exportar catalogo a Excel
'
' IMPORTANTE:
'   SICOT_TICKET_DETALLE guarda PresentacionSnapshot y
'   PiezasPorPresentacion. Por eso una modificacion futura del catalogo
'   NO altera tickets historicos.
' ======================================================================

Private Const SICOT_03_FORM As String = "frmSICOT_Presentaciones"
Private Const SICOT_03_TMP As String = "SICOT_TMP_PRESENTACIONES"

' Paleta
Private Const C_NAVY As Long = 5386245
Private Const C_GREEN As Long = 5219128
Private Const C_GREEN_DARK As Long = 3707948
Private Const C_WHITE As Long = 16777215
Private Const C_TEXT As Long = 2500134
Private Const C_MUTED As Long = 6974058
Private Const C_LIGHT As Long = 16448250
Private Const C_BORDER As Long = 14079702
Private Const C_RED As Long = 3421236
Private Const C_AMBER As Long = 42495
Private Const C_BLUE As Long = 13064704
Private Const C_SLATE As Long = 7500402

' ======================================================================
' INSTALADOR DEL FORMULARIO
' ======================================================================
Public Sub SICOT_03_Instalar_CatalogoPresentaciones()
    On Error GoTo Err_Handler

    If Not SICOT_03_ExisteTabla("SICOT_PRESENTACIONES") Then
        MsgBox "Primero debe instalar SICOT_02_Estructura_Base_Datos.", _
               vbExclamation, "SICOT"
        Exit Sub
    End If

    Application.Echo False
    DoCmd.SetWarnings False

    If SICOT_03_ExisteFormulario(SICOT_03_FORM) Then
        On Error Resume Next
        DoCmd.Close acForm, SICOT_03_FORM, acSaveNo
        On Error GoTo Err_Handler
        DoCmd.DeleteObject acForm, SICOT_03_FORM
    End If

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "SICOT - Catalogo de Presentaciones"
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
        .OnLoad = "=SICOT_03_AlCargar()"
    End With

    ' --------------------------------------------------------------
    ' CABECERA
    ' --------------------------------------------------------------
    SICOT_03_Box frm, "bxHeader", 0, 0, 19000, 1350, RGB(5, 48, 82), RGB(5, 48, 82)
    SICOT_03_Label frm, "lblTitulo", "CATALOGO DE PRESENTACIONES", _
                   520, 270, 6800, 430, 20, C_WHITE, True, 1
    SICOT_03_Label frm, "lblSub", _
                   "Presentaciones de compra y numero de piezas por presentacion", _
                   520, 760, 8200, 300, 10, C_WHITE, False, 1

    SICOT_03_Button frm, "cmdImportar", "IMPORTAR EXCEL", _
                    12300, 360, 2200, 560, RGB(39, 128, 79), C_WHITE, _
                    "=SICOT_03_ImportarExcel()"

    SICOT_03_Button frm, "cmdExportar", "EXPORTAR EXCEL", _
                    14680, 360, 2100, 560, RGB(70, 91, 112), C_WHITE, _
                    "=SICOT_03_ExportarExcel()"

    SICOT_03_Button frm, "cmdRegresar", "REGRESAR", _
                    16950, 360, 1500, 560, RGB(255, 255, 255), RGB(5, 48, 82), _
                    "=SICOT_03_Regresar()"

    ' --------------------------------------------------------------
    ' INDICADORES
    ' --------------------------------------------------------------
    SICOT_03_InfoCard frm, "cardTotal", "TOTAL", "txtTotal", _
                      520, 1670, 2450, 1050, RGB(31, 103, 183)
    SICOT_03_InfoCard frm, "cardActivas", "ACTIVAS", "txtActivas", _
                      3160, 1670, 2450, 1050, RGB(39, 128, 79)
    SICOT_03_InfoCard frm, "cardInactivas", "INACTIVAS", "txtInactivas", _
                      5800, 1670, 2450, 1050, RGB(180, 43, 48)

    SICOT_03_Label frm, "lblAyuda", _
                   "La presentacion determina automaticamente las piezas totales del producto. " & _
                   "Ejemplo: 4 x Caja 24 = 96 piezas.", _
                   8680, 1810, 9700, 650, 10, C_TEXT, False, 1

    ' --------------------------------------------------------------
    ' LISTADO
    ' --------------------------------------------------------------
    SICOT_03_Box frm, "bxLista", 520, 3060, 10500, 7200, RGB(255, 255, 255), RGB(207, 214, 221)
    SICOT_03_Box frm, "bxListaHead", 520, 3060, 10500, 620, RGB(39, 128, 79), RGB(39, 128, 79)
    SICOT_03_Label frm, "lblLista", "PRESENTACIONES REGISTRADAS", _
                   780, 3210, 5000, 300, 11, C_WHITE, True, 1

    SICOT_03_Label frm, "lblBuscar", "Buscar:", _
                   780, 3900, 1000, 300, 10, C_TEXT, True, 1
    SICOT_03_TextBox frm, "txtBuscar", 1770, 3840, 3900, 450, _
                     "=SICOT_03_Buscar()", False

    SICOT_03_Button frm, "cmdLimpiarBusca", "LIMPIAR", _
                    5870, 3840, 1200, 450, RGB(238, 241, 244), C_TEXT, _
                    "=SICOT_03_LimpiarBusqueda()"

    Dim lst As Control
    Set lst = CreateControl(frm.Name, acListBox, acDetail, , , 780, 4520, 9950, 5150)
    With lst
        .Name = "lstPresentaciones"
        .RowSourceType = "Table/Query"
        .ColumnCount = 4
        .BoundColumn = 1
        .ColumnHeads = True
        .ColumnWidths = "0;5200;1800;1700"
        .FontName = "Segoe UI"
        .FontSize = 10
        .BorderColor = RGB(205, 212, 219)
        .BackColor = RGB(255, 255, 255)
        .ForeColor = C_TEXT
        .OnClick = "=SICOT_03_SeleccionarPresentacion()"
        .OnDblClick = "=SICOT_03_SeleccionarPresentacion()"
        .TabIndex = 1
    End With

    ' --------------------------------------------------------------
    ' EDICION
    ' --------------------------------------------------------------
    SICOT_03_Box frm, "bxEdit", 11320, 3060, 7060, 7200, RGB(255, 255, 255), RGB(207, 214, 221)
    SICOT_03_Box frm, "bxEditHead", 11320, 3060, 7060, 620, RGB(70, 91, 112), RGB(70, 91, 112)
    SICOT_03_Label frm, "lblEdit", "AGREGAR / MODIFICAR", _
                   11580, 3210, 4300, 300, 11, C_WHITE, True, 1

    SICOT_03_Label frm, "lblId", "ID", 11580, 3910, 900, 260, 9, C_MUTED, True, 1
    SICOT_03_TextBox frm, "txtIdPresentacion", 11580, 4200, 1600, 430, "", True

    SICOT_03_Label frm, "lblNom", "PRESENTACION", 11580, 4860, 2400, 280, 10, C_TEXT, True, 1
    SICOT_03_TextBox frm, "txtPresentacion", 11580, 5210, 6100, 500, _
                     "=SICOT_03_SiguienteCampo(""txtPiezas"")", False

    SICOT_03_Label frm, "lblPiezas", "PIEZAS POR PRESENTACION", _
                   11580, 5940, 3200, 280, 10, C_TEXT, True, 1
    SICOT_03_TextBox frm, "txtPiezas", 11580, 6290, 2500, 500, _
                     "=SICOT_03_Guardar()", False

    SICOT_03_Label frm, "lblEjemplo", _
                   "Ejemplo: Caja 24  ->  24 piezas", _
                   11580, 6900, 4800, 300, 9, C_MUTED, False, 1

    SICOT_03_Button frm, "cmdNuevo", "NUEVA", _
                    11580, 7550, 1700, 570, RGB(31, 103, 183), C_WHITE, _
                    "=SICOT_03_Nueva()"

    SICOT_03_Button frm, "cmdGuardar", "GUARDAR", _
                    13480, 7550, 1900, 570, RGB(39, 128, 79), C_WHITE, _
                    "=SICOT_03_Guardar()"

    SICOT_03_Button frm, "cmdEliminar", "ELIMINAR / INACTIVAR", _
                    11580, 8400, 3800, 570, RGB(180, 43, 48), C_WHITE, _
                    "=SICOT_03_EliminarOInactivar()"

    SICOT_03_Button frm, "cmdReactivar", "REACTIVAR", _
                    15600, 8400, 2100, 570, RGB(216, 144, 0), C_WHITE, _
                    "=SICOT_03_Reactivar()"

    SICOT_03_Label frm, "lblNota", _
                   "Si una presentacion ya fue utilizada en un ticket no se elimina: " & _
                   "se marca como inactiva para conservar el historial.", _
                   11580, 9250, 6100, 650, 9, C_MUTED, False, 1

    ' --------------------------------------------------------------
    ' PIE
    ' --------------------------------------------------------------
    SICOT_03_Box frm, "bxPie", 0, 10550, 19000, 600, RGB(241, 244, 247), RGB(216, 222, 228)
    SICOT_03_Label frm, "lblPie", _
                   "SICOT | Catalogo de Presentaciones", _
                   520, 10730, 5000, 250, 9, C_MUTED, False, 1

    DoCmd.Save acForm, frm.Name

    Dim tmpName As String
    tmpName = frm.Name
    DoCmd.Close acForm, tmpName, acSaveYes
    DoCmd.Rename SICOT_03_FORM, acForm, tmpName

    DoCmd.OpenForm SICOT_03_FORM, acNormal
    SICOT_03_Refrescar

Salida:
    DoCmd.SetWarnings True
    Application.Echo True
    Exit Sub

Err_Handler:
    DoCmd.SetWarnings True
    Application.Echo True
    MsgBox "No fue posible instalar el catalogo de presentaciones." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Sub

Public Function SICOT_03_AlCargar() As Boolean
    On Error Resume Next
    SICOT_03_Refrescar
    SICOT_03_AlCargar = True
End Function

' ======================================================================
' IMPORTAR EXCEL
' ======================================================================
Public Function SICOT_03_ImportarExcel() As Boolean
    On Error GoTo Err_Handler

    Dim fd As Object
    Dim ruta As String

    Set fd = Application.FileDialog(3) ' msoFileDialogFilePicker

    With fd
        .Title = "Seleccione CATALOGO PRESENTACIONES.xlsx"
        .AllowMultiSelect = False
        .Filters.Clear
        .Filters.Add "Archivos de Excel", "*.xlsx;*.xls"
        If .Show <> -1 Then Exit Function
        ruta = .SelectedItems(1)
    End With

    If Len(Dir(ruta)) = 0 Then
        MsgBox "No se encontro el archivo seleccionado.", vbExclamation, "SICOT"
        Exit Function
    End If

    DoCmd.SetWarnings False

    If SICOT_03_ExisteTabla(SICOT_03_TMP) Then
        DoCmd.DeleteObject acTable, SICOT_03_TMP
    End If

    DoCmd.TransferSpreadsheet acImport, acSpreadsheetTypeExcel12Xml, _
                              SICOT_03_TMP, ruta, True

    If Not SICOT_03_CampoExiste(SICOT_03_TMP, "NOMBRE") Or _
       Not SICOT_03_CampoExiste(SICOT_03_TMP, "CANTIDAD") Then

        DoCmd.DeleteObject acTable, SICOT_03_TMP
        DoCmd.SetWarnings True

        MsgBox _
            "El archivo no tiene la estructura esperada." & vbCrLf & vbCrLf & _
            "Debe contener las columnas:" & vbCrLf & _
            "NOMBRE" & vbCrLf & _
            "CANTIDAD", _
            vbExclamation, "SICOT"
        Exit Function
    End If

    Dim db As Object
    Dim rs As Object
    Dim nombre As String
    Dim piezas As Long
    Dim id As Variant
    Dim insertados As Long
    Dim actualizados As Long
    Dim omitidos As Long

    Set db = CurrentDb
    Set rs = db.OpenRecordset( _
        "SELECT NOMBRE, CANTIDAD FROM [" & SICOT_03_TMP & "]")

    Do While Not rs.EOF
        nombre = Trim$(Nz(rs.Fields("NOMBRE").Value, ""))

        If Len(nombre) = 0 Or Not IsNumeric(Nz(rs.Fields("CANTIDAD").Value, "")) Then
            omitidos = omitidos + 1
        Else
            piezas = CLng(rs.Fields("CANTIDAD").Value)

            If piezas <= 0 Then
                omitidos = omitidos + 1
            Else
                id = DLookup("IdPresentacion", "SICOT_PRESENTACIONES", _
                             "Presentacion='" & SICOT_03_SQL(nombre) & "'")

                If IsNull(id) Then
                    db.Execute _
                        "INSERT INTO SICOT_PRESENTACIONES " & _
                        "(Presentacion, PiezasPorPresentacion, Activo, FechaAlta) VALUES (" & _
                        "'" & SICOT_03_SQL(nombre) & "'," & _
                        CStr(piezas) & ",True,Now())"
                    insertados = insertados + 1
                Else
                    db.Execute _
                        "UPDATE SICOT_PRESENTACIONES SET " & _
                        "PiezasPorPresentacion=" & CStr(piezas) & "," & _
                        "Activo=True," & _
                        "FechaModificacion=Now()," & _
                        "UsuarioModifica='ADMINISTRADOR' " & _
                        "WHERE IdPresentacion=" & CLng(id)
                    actualizados = actualizados + 1
                End If
            End If
        End If

        rs.MoveNext
    Loop

    rs.Close
    Set rs = Nothing

    DoCmd.DeleteObject acTable, SICOT_03_TMP
    DoCmd.SetWarnings True

    SICOT_03_Refrescar

    MsgBox _
        "Catalogo importado correctamente." & vbCrLf & vbCrLf & _
        "Nuevas: " & insertados & vbCrLf & _
        "Actualizadas: " & actualizados & vbCrLf & _
        "Omitidas: " & omitidos, _
        vbInformation, "SICOT"

    SICOT_03_ImportarExcel = True
    Exit Function

Err_Handler:
    DoCmd.SetWarnings True
    On Error Resume Next
    If SICOT_03_ExisteTabla(SICOT_03_TMP) Then
        DoCmd.DeleteObject acTable, SICOT_03_TMP
    End If
    On Error GoTo 0

    MsgBox "No fue posible importar el catalogo." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Function

' ======================================================================
' NUEVA / SELECCION / GUARDAR
' ======================================================================
Public Function SICOT_03_Nueva() As Boolean
    On Error GoTo Err_Handler

    Dim frm As Form
    Set frm = Forms(SICOT_03_FORM)

    frm!txtIdPresentacion = Null
    frm!txtPresentacion = Null
    frm!txtPiezas = Null

    frm!txtPresentacion.SetFocus

    SICOT_03_Nueva = True
    Exit Function

Err_Handler:
    MsgBox Err.Description, vbExclamation, "SICOT"
End Function

Public Function SICOT_03_SeleccionarPresentacion() As Boolean
    On Error GoTo Err_Handler

    Dim frm As Form
    Set frm = Forms(SICOT_03_FORM)

    If IsNull(frm!lstPresentaciones) Then Exit Function

    frm!txtIdPresentacion = frm!lstPresentaciones.Column(0)
    frm!txtPresentacion = frm!lstPresentaciones.Column(1)
    frm!txtPiezas = frm!lstPresentaciones.Column(2)

    SICOT_03_SeleccionarPresentacion = True
    Exit Function

Err_Handler:
    MsgBox "No fue posible abrir la presentacion seleccionada.", _
           vbExclamation, "SICOT"
End Function

Public Function SICOT_03_Guardar() As Boolean
    On Error GoTo Err_Handler

    Dim frm As Form
    Set frm = Forms(SICOT_03_FORM)

    Dim nombre As String
    Dim piezas As Long
    Dim id As Variant
    Dim idDuplicado As Variant

    nombre = Trim$(Nz(frm!txtPresentacion, ""))

    If Len(nombre) = 0 Then
        MsgBox "Ingrese el nombre de la presentacion.", vbExclamation, "SICOT"
        frm!txtPresentacion.SetFocus
        Exit Function
    End If

    If Not IsNumeric(Nz(frm!txtPiezas, "")) Then
        MsgBox "Ingrese una cantidad valida de piezas.", vbExclamation, "SICOT"
        frm!txtPiezas.SetFocus
        Exit Function
    End If

    piezas = CLng(frm!txtPiezas)

    If piezas <= 0 Then
        MsgBox "Las piezas por presentacion deben ser mayores a cero.", _
               vbExclamation, "SICOT"
        frm!txtPiezas.SetFocus
        Exit Function
    End If

    id = Nz(frm!txtIdPresentacion, 0)

    idDuplicado = DLookup( _
        "IdPresentacion", _
        "SICOT_PRESENTACIONES", _
        "Presentacion='" & SICOT_03_SQL(nombre) & "' AND IdPresentacion<>" & CLng(id))

    If Not IsNull(idDuplicado) Then
        MsgBox "Ya existe una presentacion con ese nombre.", _
               vbExclamation, "SICOT"
        frm!txtPresentacion.SetFocus
        Exit Function
    End If

    Dim db As Object
    Set db = CurrentDb

    If CLng(id) = 0 Then
        db.Execute _
            "INSERT INTO SICOT_PRESENTACIONES " & _
            "(Presentacion, PiezasPorPresentacion, Activo, FechaAlta, UsuarioModifica) VALUES (" & _
            "'" & SICOT_03_SQL(nombre) & "'," & _
            CStr(piezas) & ",True,Now(),'ADMINISTRADOR')"
    Else
        db.Execute _
            "UPDATE SICOT_PRESENTACIONES SET " & _
            "Presentacion='" & SICOT_03_SQL(nombre) & "'," & _
            "PiezasPorPresentacion=" & CStr(piezas) & "," & _
            "FechaModificacion=Now()," & _
            "UsuarioModifica='ADMINISTRADOR' " & _
            "WHERE IdPresentacion=" & CLng(id)
    End If

    SICOT_03_Refrescar
    SICOT_03_Nueva

    MsgBox "Presentacion guardada correctamente.", _
           vbInformation, "SICOT"

    SICOT_03_Guardar = True
    Exit Function

Err_Handler:
    MsgBox "No fue posible guardar la presentacion." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Function

' ======================================================================
' ELIMINAR / INACTIVAR / REACTIVAR
' ======================================================================
Public Function SICOT_03_EliminarOInactivar() As Boolean
    On Error GoTo Err_Handler

    Dim frm As Form
    Set frm = Forms(SICOT_03_FORM)

    Dim id As Long
    id = CLng(Nz(frm!txtIdPresentacion, 0))

    If id = 0 Then
        MsgBox "Seleccione una presentacion.", vbExclamation, "SICOT"
        Exit Function
    End If

    Dim usos As Long
    usos = DCount("*", "SICOT_TICKET_DETALLE", "IdPresentacion=" & id)

    If usos = 0 Then
        If MsgBox( _
            "Esta presentacion aun no ha sido utilizada." & vbCrLf & _
            "¿Desea eliminarla definitivamente?", _
            vbQuestion + vbYesNo + vbDefaultButton2, _
            "SICOT") <> vbYes Then
            Exit Function
        End If

        CurrentDb.Execute _
            "DELETE FROM SICOT_PRESENTACIONES WHERE IdPresentacion=" & id

        MsgBox "Presentacion eliminada.", vbInformation, "SICOT"
    Else
        If MsgBox( _
            "Esta presentacion ya fue utilizada en " & usos & " linea(s) de ticket." & vbCrLf & vbCrLf & _
            "No puede eliminarse porque forma parte del historial." & vbCrLf & _
            "¿Desea marcarla como INACTIVA?", _
            vbQuestion + vbYesNo + vbDefaultButton2, _
            "SICOT") <> vbYes Then
            Exit Function
        End If

        CurrentDb.Execute _
            "UPDATE SICOT_PRESENTACIONES SET " & _
            "Activo=False, FechaModificacion=Now(), UsuarioModifica='ADMINISTRADOR' " & _
            "WHERE IdPresentacion=" & id

        MsgBox "Presentacion marcada como inactiva.", vbInformation, "SICOT"
    End If

    SICOT_03_Refrescar
    SICOT_03_Nueva

    SICOT_03_EliminarOInactivar = True
    Exit Function

Err_Handler:
    MsgBox "No fue posible eliminar/inactivar la presentacion." & vbCrLf & _
           Err.Description, vbCritical, "SICOT"
End Function

Public Function SICOT_03_Reactivar() As Boolean
    On Error GoTo Err_Handler

    Dim frm As Form
    Set frm = Forms(SICOT_03_FORM)

    Dim id As Long
    id = CLng(Nz(frm!txtIdPresentacion, 0))

    If id = 0 Then
        MsgBox "Seleccione una presentacion.", vbExclamation, "SICOT"
        Exit Function
    End If

    CurrentDb.Execute _
        "UPDATE SICOT_PRESENTACIONES SET " & _
        "Activo=True, FechaModificacion=Now(), UsuarioModifica='ADMINISTRADOR' " & _
        "WHERE IdPresentacion=" & id

    SICOT_03_Refrescar
    MsgBox "Presentacion reactivada.", vbInformation, "SICOT"

    SICOT_03_Reactivar = True
    Exit Function

Err_Handler:
    MsgBox Err.Description, vbCritical, "SICOT"
End Function

' ======================================================================
' BUSQUEDA DINAMICA
' ======================================================================
Public Function SICOT_03_Buscar() As Boolean
    On Error GoTo Err_Handler
    SICOT_03_Refrescar
    SICOT_03_Buscar = True
    Exit Function
Err_Handler:
End Function

Public Function SICOT_03_LimpiarBusqueda() As Boolean
    On Error GoTo Err_Handler

    Forms(SICOT_03_FORM)!txtBuscar = Null
    SICOT_03_Refrescar
    Forms(SICOT_03_FORM)!txtBuscar.SetFocus

    SICOT_03_LimpiarBusqueda = True
    Exit Function
Err_Handler:
End Function

Public Sub SICOT_03_Refrescar()
    On Error GoTo Err_Handler

    If Not CurrentProject.AllForms(SICOT_03_FORM).IsLoaded Then Exit Sub

    Dim frm As Form
    Set frm = Forms(SICOT_03_FORM)

    Dim filtro As String
    filtro = Trim$(Nz(frm!txtBuscar, ""))

    Dim sql As String
    sql = _
        "SELECT IdPresentacion, Presentacion, PiezasPorPresentacion, " & _
        "IIf([Activo], 'ACTIVA', 'INACTIVA') AS Estado " & _
        "FROM SICOT_PRESENTACIONES "

    If Len(filtro) > 0 Then
        sql = sql & _
              "WHERE Presentacion Like '*" & SICOT_03_SQLLike(filtro) & "*' "
    End If

    sql = sql & _
          "ORDER BY IIf([Activo],0,1), PiezasPorPresentacion, Presentacion;"

    frm!lstPresentaciones.RowSource = sql
    frm!lstPresentaciones.Requery

    frm!txtTotal = DCount("*", "SICOT_PRESENTACIONES")
    frm!txtActivas = DCount("*", "SICOT_PRESENTACIONES", "Activo=True")
    frm!txtInactivas = DCount("*", "SICOT_PRESENTACIONES", "Activo=False")

    Exit Sub

Err_Handler:
    MsgBox "No fue posible actualizar el catalogo." & vbCrLf & _
           Err.Description, vbExclamation, "SICOT"
End Sub

' ======================================================================
' ENTER / NAVEGACION RAPIDA
' ======================================================================
Public Function SICOT_03_SiguienteCampo(ByVal NombreControl As String) As Boolean
    On Error GoTo Err_Handler

    Forms(SICOT_03_FORM).Controls(NombreControl).SetFocus
    SICOT_03_SiguienteCampo = True
    Exit Function

Err_Handler:
End Function

' ======================================================================
' EXPORTAR EXCEL
' ======================================================================
Public Function SICOT_03_ExportarExcel() As Boolean
    On Error GoTo Err_Handler

    Dim fd As Object
    Dim carpeta As String
    Dim archivo As String
    Dim qName As String

    Set fd = Application.FileDialog(4) ' msoFileDialogFolderPicker

    With fd
        .Title = "Seleccione la carpeta para guardar el catalogo"
        If .Show <> -1 Then Exit Function
        carpeta = .SelectedItems(1)
    End With

    If Right$(carpeta, 1) <> "\" Then carpeta = carpeta & "\"

    archivo = carpeta & _
              "CATALOGO_PRESENTACIONES_" & Format(Now(), "yyyymmdd_hhnnss") & ".xlsx"

    qName = "SICOT_Q_TMP_EXPORT_PRESENTACIONES"

    On Error Resume Next
    DoCmd.DeleteObject acQuery, qName
    On Error GoTo Err_Handler

    CurrentDb.CreateQueryDef qName, _
        "SELECT Presentacion AS [PRESENTACION], " & _
        "PiezasPorPresentacion AS [PIEZAS], " & _
        "IIf([Activo], 'ACTIVA', 'INACTIVA') AS [ESTADO] " & _
        "FROM SICOT_PRESENTACIONES " & _
        "ORDER BY PiezasPorPresentacion, Presentacion;"

    DoCmd.TransferSpreadsheet acExport, acSpreadsheetTypeExcel12Xml, _
                              qName, archivo, True

    DoCmd.DeleteObject acQuery, qName

    MsgBox "Catalogo exportado correctamente:" & vbCrLf & vbCrLf & archivo, _
           vbInformation, "SICOT"

    SICOT_03_ExportarExcel = True
    Exit Function

Err_Handler:
    On Error Resume Next
    DoCmd.DeleteObject acQuery, "SICOT_Q_TMP_EXPORT_PRESENTACIONES"
    On Error GoTo 0

    MsgBox "No fue posible exportar el catalogo." & vbCrLf & _
           Err.Description, vbCritical, "SICOT"
End Function

' ======================================================================
' REGRESAR
' ======================================================================
Public Function SICOT_03_Regresar() As Boolean
    On Error Resume Next

    DoCmd.Close acForm, SICOT_03_FORM

    If SICOT_03_ExisteFormulario("frmSICOT_MenuPrincipal") Then
        DoCmd.OpenForm "frmSICOT_MenuPrincipal", acNormal
    End If

    SICOT_03_Regresar = True
End Function

' ======================================================================
' HELPERS VISUALES
' ======================================================================
Private Sub SICOT_03_InfoCard(ByVal frm As Form, ByVal nombre As String, _
                              ByVal titulo As String, ByVal campo As String, _
                              ByVal L As Long, ByVal T As Long, _
                              ByVal W As Long, ByVal H As Long, _
                              ByVal accent As Long)

    SICOT_03_Box frm, "bx_" & nombre, L, T, W, H, RGB(255, 255, 255), RGB(214, 220, 226)
    SICOT_03_Box frm, "acc_" & nombre, L, T, 130, H, accent, accent
    SICOT_03_Label frm, "lbl_" & nombre, titulo, L + 330, T + 180, W - 600, 260, 9, C_MUTED, True, 1

    Dim txt As Control
    Set txt = CreateControl(frm.Name, acTextBox, acDetail, , , L + 330, T + 500, W - 600, 400)
    With txt
        .Name = campo
        .ControlSource = ""
        .DefaultValue = "0"
        .Locked = True
        .TabStop = False
        .BackStyle = 0
        .BorderStyle = 0
        .FontName = "Segoe UI"
        .FontSize = 17
        .FontBold = True
        .ForeColor = accent
    End With
End Sub

Private Sub SICOT_03_Box(ByVal frm As Form, ByVal nombre As String, _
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

Private Sub SICOT_03_Label(ByVal frm As Form, ByVal nombre As String, _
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

Private Sub SICOT_03_TextBox(ByVal frm As Form, ByVal nombre As String, _
                             ByVal L As Long, ByVal T As Long, _
                             ByVal W As Long, ByVal H As Long, _
                             ByVal EventoEnter As String, _
                             ByVal bloqueado As Boolean)

    Dim c As Control
    Set c = CreateControl(frm.Name, acTextBox, acDetail, , , L, T, W, H)

    With c
        .Name = nombre
        .ControlSource = ""
        .FontName = "Segoe UI"
        .FontSize = 10
        .BackColor = IIf(bloqueado, RGB(240, 243, 246), RGB(255, 255, 255))
        .ForeColor = C_TEXT
        .BorderColor = RGB(192, 200, 208)
        .SpecialEffect = 0
        .Locked = bloqueado
        .TabStop = Not bloqueado

        If Len(EventoEnter) > 0 Then
            .AfterUpdate = EventoEnter
        End If
    End With
End Sub

Private Sub SICOT_03_Button(ByVal frm As Form, ByVal nombre As String, _
                            ByVal texto As String, _
                            ByVal L As Long, ByVal T As Long, _
                            ByVal W As Long, ByVal H As Long, _
                            ByVal fondo As Long, ByVal colorTexto As Long, _
                            ByVal evento As String)

    ' Fondo visual garantizado con rectangulo
    SICOT_03_Box frm, "bg_" & nombre, L, T, W, H, fondo, fondo

    ' Texto visible por encima
    SICOT_03_Label frm, "tx_" & nombre, texto, _
                   L + 70, T + 125, W - 140, H - 170, 9, colorTexto, True, 2

    ' Boton transparente para conservar clic y Enter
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
' HELPERS DATOS
' ======================================================================
Private Function SICOT_03_SQL(ByVal texto As String) As String
    SICOT_03_SQL = Replace(texto, "'", "''")
End Function

Private Function SICOT_03_SQLLike(ByVal texto As String) As String
    Dim s As String
    s = Replace(texto, "'", "''")
    s = Replace(s, "[", "[[]")
    s = Replace(s, "*", "[*]")
    s = Replace(s, "?", "[?]")
    SICOT_03_SQLLike = s
End Function

Private Function SICOT_03_ExisteTabla(ByVal nombreTabla As String) As Boolean
    On Error GoTo NoExiste

    Dim T As Object
    Set T = CurrentDb.TableDefs(nombreTabla)
    SICOT_03_ExisteTabla = True
    Exit Function

NoExiste:
    SICOT_03_ExisteTabla = False
End Function

Private Function SICOT_03_CampoExiste(ByVal nombreTabla As String, _
                                      ByVal nombreCampo As String) As Boolean
    On Error GoTo NoExiste

    Dim f As Object
    Set f = CurrentDb.TableDefs(nombreTabla).Fields(nombreCampo)
    SICOT_03_CampoExiste = True
    Exit Function

NoExiste:
    SICOT_03_CampoExiste = False
End Function

Private Function SICOT_03_ExisteFormulario(ByVal nombreFormulario As String) As Boolean
    On Error GoTo NoExiste

    Dim ao As AccessObject
    For Each ao In CurrentProject.AllForms
        If StrComp(ao.Name, nombreFormulario, vbTextCompare) = 0 Then
            SICOT_03_ExisteFormulario = True
            Exit Function
        End If
    Next ao

NoExiste:
End Function