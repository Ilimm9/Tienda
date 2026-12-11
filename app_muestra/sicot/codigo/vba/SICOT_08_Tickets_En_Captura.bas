Option Compare Database
Option Explicit

' ==============================================================================
' SICOT - SISTEMA DE CAPTURA DE TICKETS Y CONTROL DE COMPRAS
' MODULO 08 - TICKETS EN CAPTURA
' VERSION 6 - SELECCION, ENCABEZADOS Y ELIMINACION
'
' EJECUTAR:
'   SICOT_08_Instalar_TicketsEnCaptura_V6
'
' CREA:
'   frmSICOT_TicketsEnCaptura
'   frmSICOT_TicketsEnCaptura_Lista
'
' NO USA LISTBOX.
' NO USA ENCABEZADO DE SUBFORMULARIO.
' NO DEPENDE DE FUNCIONES DEL MODULO 07 PARA COMPILAR.
' ==============================================================================

Private Const F_MAIN As String = "frmSICOT_TicketsEnCaptura"
Private Const F_LIST As String = "frmSICOT_TicketsEnCaptura_Lista"
Private Const F_CAP As String = "frmSICOT_CapturaTicket"

Private Const C_BLUE As Long = 13064704
Private Const C_GREEN As Long = 5219128
Private Const C_PURPLE As Long = 10040217
Private Const C_RED As Long = 3421236
Private Const C_AMBER As Long = 42495
Private Const C_WHITE As Long = 16777215
Private Const C_TEXT As Long = 2500134
Private Const C_MUTED As Long = 6974058

' ==============================================================================
' INSTALADOR
' ==============================================================================
Public Sub SICOT_08_Instalar_TicketsEnCaptura_V6()
    On Error GoTo EH

    Application.Echo False
    DoCmd.SetWarnings False

    On Error Resume Next
    DoCmd.Close acForm, F_MAIN, acSaveNo
    DoCmd.Close acForm, F_LIST, acSaveNo

    If SICOT_08_ExisteFormulario(F_MAIN) Then
        DoCmd.DeleteObject acForm, F_MAIN
    End If

    If SICOT_08_ExisteFormulario(F_LIST) Then
        DoCmd.DeleteObject acForm, F_LIST
    End If
    On Error GoTo EH

    SICOT_08_CrearListaV5
    SICOT_08_CrearPrincipalV5

    DoCmd.OpenForm F_MAIN, acNormal
    SICOT_08_RefrescarV6

SALIR:
    DoCmd.SetWarnings True
    Application.Echo True
    Exit Sub

EH:
    DoCmd.SetWarnings True
    Application.Echo True

    MsgBox "No fue posible instalar Tickets en Captura." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Sub

' ==============================================================================
' SUBFORMULARIO CONTINUO
' ==============================================================================
Private Sub SICOT_08_CrearListaV5()
    On Error GoTo EH

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "SICOT - Lista Tickets en Captura"
        .DefaultView = 1
        .RecordSelectors = False
        .NavigationButtons = False
        .DividingLines = True
        .ScrollBars = 2
        .AllowAdditions = False
        .AllowDeletions = False
        .AllowEdits = False
        .AutoCenter = False
        .AutoResize = False
        .BorderStyle = 0
        .Width = 12750
        .Section(acDetail).Height = 390
        .Section(acDetail).BackColor = RGB(255, 255, 255)

        .RecordSource = _
            "SELECT IdTicket, FechaCaptura, FolioSistema, Proveedor, " & _
            "TotalProductos, ImporteTotalTicket, ImporteCapturadoConIEPS, " & _
            "DiferenciaTicket, FechaUltimaModificacion " & _
            "FROM SICOT_TICKETS " & _
            "WHERE EstadoTicket='EN CAPTURA' " & _
            "ORDER BY FechaUltimaModificacion DESC, IdTicket DESC;"
    End With

    ' ID oculto pero enlazado
    Dim hid As Control
    Set hid = CreateControl(frm.Name, acTextBox, acDetail, , "IdTicket", 0, 0, 100, 100)
    hid.Name = "txtIdTicketLista"
    hid.Visible = False

    SICOT_08_BoundTextV5 frm, "txtFechaLista", "FechaCaptura", _
                         0, 20, 1000, 320, "dd/mm/yyyy", 1

    SICOT_08_BoundTextV5 frm, "txtFolioLista", "FolioSistema", _
                         1000, 20, 1650, 320, "", 1

    SICOT_08_BoundTextV5 frm, "txtProveedorLista", "Proveedor", _
                         2650, 20, 2100, 320, "", 1

    SICOT_08_BoundTextV5 frm, "txtProductosLista", "TotalProductos", _
                         4750, 20, 1050, 320, "0", 2

    SICOT_08_BoundTextV5 frm, "txtTotalLista", "ImporteTotalTicket", _
                         5800, 20, 1350, 320, "$#,##0.00;-$#,##0.00", 3

    SICOT_08_BoundTextV5 frm, "txtCaptLista", "ImporteCapturadoConIEPS", _
                         7150, 20, 1350, 320, "$#,##0.00;-$#,##0.00", 3

    SICOT_08_BoundTextV5 frm, "txtDifLista", "DiferenciaTicket", _
                         8500, 20, 1350, 320, "$#,##0.00;-$#,##0.00", 3

    SICOT_08_BoundTextV5 frm, "txtUltLista", "FechaUltimaModificacion", _
                         9850, 20, 2800, 320, "dd/mm/yyyy hh:nn", 2

    Dim arr As Variant
    Dim i As Long

    arr = Array("txtFechaLista", "txtFolioLista", "txtProveedorLista", _
                "txtProductosLista", "txtTotalLista", "txtCaptLista", _
                "txtDifLista", "txtUltLista")

    For i = LBound(arr) To UBound(arr)
        frm.Controls(CStr(arr(i))).OnClick = _
            "=SICOT_08_SeleccionarFilaV6([txtIdTicketLista])"

        frm.Controls(CStr(arr(i))).OnDblClick = _
            "=SICOT_08_ContinuarFilaV6([txtIdTicketLista])"
    Next i

    DoCmd.Save acForm, frm.Name

    Dim tmp As String
    tmp = frm.Name

    DoCmd.Close acForm, tmp, acSaveYes
    DoCmd.Rename F_LIST, acForm, tmp

    Exit Sub

EH:
    Err.Raise Err.Number, , Err.Description
End Sub

' ==============================================================================
' FORMULARIO PRINCIPAL
' ==============================================================================
Private Sub SICOT_08_CrearPrincipalV5()
    On Error GoTo EH

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "SICOT - Tickets en Captura"
        .RecordSelectors = False
        .NavigationButtons = False
        .DividingLines = False
        .ScrollBars = 0
        .AutoCenter = True
        .AutoResize = True
        .BorderStyle = 1
        .Width = 19600
        .Section(acDetail).Height = 11150
        .Section(acDetail).BackColor = RGB(248, 250, 252)
        .OnLoad = "=SICOT_08_AlCargarV6()"
    End With

    ' CABECERA
    SICOT_08_BoxV5 frm, "bxHeader", 0, 0, 19600, 1350, _
                    RGB(5, 48, 82), RGB(5, 48, 82)

    SICOT_08_LabelV5 frm, "lblTitulo", "TICKETS EN CAPTURA", _
                     520, 270, 5200, 430, 20, C_WHITE, True, 1

    SICOT_08_LabelV5 frm, "lblSub", _
                     "Continua tickets guardados sin perder el avance capturado", _
                     520, 760, 7600, 300, 10, C_WHITE, False, 1

    SICOT_08_ButtonV5 frm, "cmdExportar", "EXPORTAR EXCEL", _
                      14400, 360, 2200, 560, _
                      RGB(70, 91, 112), C_WHITE, _
                      "=SICOT_08_ExportarExcelV6()"

    SICOT_08_ButtonV5 frm, "cmdRegresar", "REGRESAR", _
                      16850, 360, 1800, 560, _
                      RGB(255, 255, 255), RGB(5, 48, 82), _
                      "=SICOT_08_RegresarV6()"

    ' INDICADORES
    SICOT_08_InfoCardV5 frm, "cardPend", "TICKETS PENDIENTES", _
                        "txtPendientes", 520, 1660, 3100, 1050, C_BLUE

    SICOT_08_InfoCardV5 frm, "cardImporte", "IMPORTE TOTAL", _
                        "txtImporteTotal", 3850, 1660, 3100, 1050, C_PURPLE

    SICOT_08_InfoCardV5 frm, "cardCapt", "TOTAL CAPTURADO", _
                        "txtTotalCapturado", 7180, 1660, 3300, 1050, C_GREEN

    SICOT_08_InfoCardV5 frm, "cardDif", "DIFERENCIA PENDIENTE", _
                        "txtDiferenciaTotal", 10720, 1660, 3500, 1050, C_AMBER

    SICOT_08_FormatoMonedaV5 frm, "txtImporteTotal"
    SICOT_08_FormatoMonedaV5 frm, "txtTotalCapturado"
    SICOT_08_FormatoMonedaV5 frm, "txtDiferenciaTotal"

    ' PANEL IZQUIERDO
    SICOT_08_BoxV5 frm, "bxLista", 520, 3040, 13250, 6500, _
                    RGB(255, 255, 255), RGB(207, 214, 221)

    SICOT_08_BoxV5 frm, "bxListaHead", 520, 3040, 13250, 560, _
                    RGB(31, 103, 183), RGB(31, 103, 183)

    SICOT_08_LabelV5 frm, "lblListaHead", "TICKETS GUARDADOS", _
                     800, 3170, 3500, 300, 11, C_WHITE, True, 1

    SICOT_08_LabelV5 frm, "lblBuscar", "Buscar:", _
                     800, 3780, 1000, 260, 9, C_TEXT, True, 1

    SICOT_08_TextBoxV5 frm, "txtBuscar", _
                       1700, 3720, 4100, 430, False, _
                       "=SICOT_08_AplicarFiltroV6()"

    SICOT_08_ButtonV5 frm, "cmdBuscar", "BUSCAR", _
                      6000, 3720, 1250, 430, _
                      RGB(39, 128, 79), C_WHITE, _
                      "=SICOT_08_AplicarFiltroV6()"

    SICOT_08_ButtonV5 frm, "cmdLimpiar", "LIMPIAR", _
                      7400, 3720, 1250, 430, _
                      RGB(70, 91, 112), C_WHITE, _
                      "=SICOT_08_LimpiarFiltroV6()"

    ' ENCABEZADOS REALES EN FORMULARIO PRINCIPAL
    SICOT_08_LabelV5 frm, "hFecha", "FECHA", _
                     800, 4280, 1000, 260, 7, C_TEXT, True, 1

    SICOT_08_LabelV5 frm, "hFolio", "FOLIO", _
                     1800, 4280, 1650, 260, 7, C_TEXT, True, 1

    SICOT_08_LabelV5 frm, "hProveedor", "PROVEEDOR", _
                     3450, 4280, 2100, 260, 7, C_TEXT, True, 1

    SICOT_08_LabelV5 frm, "hProductos", "PRODUCTOS", _
                     5550, 4280, 1050, 260, 7, C_TEXT, True, 2

    SICOT_08_LabelV5 frm, "hTotal", "TOTAL TICKET", _
                     6600, 4280, 1350, 260, 7, C_TEXT, True, 2

    SICOT_08_LabelV5 frm, "hCapt", "CAPTURADO", _
                     7950, 4280, 1350, 260, 7, C_TEXT, True, 2

    SICOT_08_LabelV5 frm, "hDif", "DIFERENCIA", _
                     9300, 4280, 1350, 260, 7, C_TEXT, True, 2

    SICOT_08_LabelV5 frm, "hUlt", "ULTIMA MODIFICACION", _
                     10650, 4280, 2800, 260, 7, C_TEXT, True, 2

    Dim subc As Control
    Set subc = CreateControl(frm.Name, acSubform, acDetail, , , _
                             800, 4580, 12650, 4450)

    With subc
        .Name = "subTickets"
        .SourceObject = "Form." & F_LIST
        .LinkMasterFields = ""
        .LinkChildFields = ""
        .BorderColor = RGB(205, 212, 219)
        .SpecialEffect = 0
    End With

    SICOT_08_LabelV5 frm, "lblAyuda", _
                     "Clic para seleccionar. Doble clic para continuar la captura.", _
                     800, 9170, 7200, 260, 9, C_MUTED, False, 1

    ' PANEL DERECHO
    SICOT_08_BoxV5 frm, "bxDetalle", 14020, 3040, 5060, 6500, _
                    RGB(255, 255, 255), RGB(207, 214, 221)

    SICOT_08_BoxV5 frm, "bxDetalleHead", 14020, 3040, 5060, 560, _
                    RGB(70, 91, 112), RGB(70, 91, 112)

    SICOT_08_LabelV5 frm, "lblDetalleHead", "TICKET SELECCIONADO", _
                     14300, 3170, 3500, 300, 11, C_WHITE, True, 1

    SICOT_08_DetalleCampoV5 frm, "FOLIO", "txtFolio", 14300, 3840, 4400
    SICOT_08_DetalleCampoV5 frm, "PROVEEDOR", "txtProveedor", 14300, 4580, 4400
    SICOT_08_DetalleCampoV5 frm, "TOTAL DEL TICKET", "txtTotalTicket", 14300, 5320, 2100
    SICOT_08_DetalleCampoV5 frm, "CAPTURADO", "txtCapturado", 16600, 5320, 2100
    SICOT_08_DetalleCampoV5 frm, "DIFERENCIA", "txtDiferencia", 14300, 6060, 2100
    SICOT_08_DetalleCampoV5 frm, "PRODUCTOS", "txtProductos", 16600, 6060, 2100

    SICOT_08_FormatoMonedaV5 frm, "txtTotalTicket"
    SICOT_08_FormatoMonedaV5 frm, "txtCapturado"
    SICOT_08_FormatoMonedaV5 frm, "txtDiferencia"

    SICOT_08_LabelV5 frm, "lblComprobante", "COMPROBANTE", _
                     14300, 6840, 1600, 250, 9, C_MUTED, True, 1

    SICOT_08_TextBoxV5 frm, "txtComprobante", _
                       14300, 7130, 4400, 430, True, ""

    SICOT_08_ButtonV5 frm, "cmdVer", "VER TICKET", _
                      14300, 7810, 1900, 520, _
                      RGB(102, 67, 148), C_WHITE, _
                      "=SICOT_08_VerComprobanteV6()"

    SICOT_08_ButtonV5 frm, "cmdContinuar", "CONTINUAR CAPTURA", _
                      16400, 7810, 2300, 520, _
                      RGB(39, 128, 79), C_WHITE, _
                      "=SICOT_08_ContinuarSeleccionadoV6()"

    SICOT_08_ButtonV5 frm, "cmdEliminar", "ELIMINAR TICKET", _
                      14300, 8440, 1900, 500, _
                      RGB(180, 43, 48), C_WHITE, _
                      "=SICOT_08_EliminarTicketV6()"

    SICOT_08_LabelV5 frm, "lblUlt", "Ultima modificacion:", _
                     16400, 8510, 1900, 240, 8, C_MUTED, True, 1

    SICOT_08_TextBoxV5 frm, "txtUltimaMod", _
                       16400, 8780, 2300, 400, True, ""

    Dim H As Control
    Set H = CreateControl(frm.Name, acTextBox, acDetail, , , 10, 10, 100, 100)
    H.Name = "txtIdSeleccionado"
    H.Visible = False

    ' PIE
    SICOT_08_BoxV5 frm, "bxPie", 0, 10380, 19600, 650, _
                    RGB(241, 244, 247), RGB(216, 222, 228)

    SICOT_08_LabelV5 frm, "lblPie", _
                     "SICOT | Tickets en Captura | V6", _
                     520, 10570, 7000, 260, 9, C_MUTED, False, 1

    DoCmd.Save acForm, frm.Name

    Dim tmp As String
    tmp = frm.Name

    DoCmd.Close acForm, tmp, acSaveYes
    DoCmd.Rename F_MAIN, acForm, tmp

    Exit Sub

EH:
    Err.Raise Err.Number, , Err.Description
End Sub

' ==============================================================================
' REFRESCAR
' ==============================================================================
Public Function SICOT_08_AlCargarV6() As Boolean
    On Error Resume Next
    SICOT_08_RefrescarV6
    SICOT_08_AlCargarV6 = True
End Function

Public Sub SICOT_08_RefrescarV6()
    On Error Resume Next

    Dim frm As Form
    Set frm = Forms(F_MAIN)

    Dim crit As String
    crit = "EstadoTicket='EN CAPTURA'"

    frm!txtPendientes = DCount("*", "SICOT_TICKETS", crit)
    frm!txtImporteTotal = Nz(DSum("ImporteTotalTicket", "SICOT_TICKETS", crit), 0)
    frm!txtTotalCapturado = Nz(DSum("ImporteCapturadoConIEPS", "SICOT_TICKETS", crit), 0)
    frm!txtDiferenciaTotal = Nz(DSum("DiferenciaTicket", "SICOT_TICKETS", crit), 0)

    frm!txtBuscar = Null
    frm!txtIdSeleccionado = Null

    SICOT_08_LimpiarDetalleV6

    frm!subTickets.Form.FilterOn = False
    frm!subTickets.Form.Requery
End Sub

' ==============================================================================
' FILTRO
' ==============================================================================
Public Function SICOT_08_AplicarFiltroV6() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_MAIN)

    Dim texto As String
    texto = Trim$(Nz(frm!txtBuscar, ""))

    If Len(texto) = 0 Then
        frm!subTickets.Form.FilterOn = False
    Else
        frm!subTickets.Form.Filter = _
            "FolioSistema Like '*" & SICOT_08_SQLLikeV6(texto) & "*' " & _
            "OR Proveedor Like '*" & SICOT_08_SQLLikeV6(texto) & "*'"

        frm!subTickets.Form.FilterOn = True
    End If

    frm!subTickets.Form.Requery
    SICOT_08_LimpiarDetalleV6

    SICOT_08_AplicarFiltroV6 = True
    Exit Function

EH:
    MsgBox "No fue posible aplicar el filtro." & vbCrLf & _
           Err.Description, vbExclamation, "SICOT"
End Function

Public Function SICOT_08_LimpiarFiltroV6() As Boolean
    On Error Resume Next

    Dim frm As Form
    Set frm = Forms(F_MAIN)

    frm!txtBuscar = Null
    frm!subTickets.Form.FilterOn = False
    frm!subTickets.Form.Requery

    SICOT_08_LimpiarDetalleV6
    frm!txtBuscar.SetFocus

    SICOT_08_LimpiarFiltroV6 = True
End Function

' ==============================================================================
' SELECCION
' ==============================================================================
Public Function SICOT_08_SeleccionarFilaV6(ByVal ValorId As Variant) As Boolean
    On Error GoTo EH

    If IsNull(ValorId) Then Exit Function
    If Not IsNumeric(ValorId) Then Exit Function

    Dim idTicket As Long
    idTicket = CLng(ValorId)

    If idTicket <= 0 Then Exit Function

    Dim frm As Form
    Set frm = Forms(F_MAIN)

    frm!txtIdSeleccionado = idTicket

    Dim rs As Object
    Set rs = CurrentDb.OpenRecordset( _
        "SELECT * FROM SICOT_TICKETS WHERE IdTicket=" & idTicket)

    If rs.EOF Then
        rs.Close
        Exit Function
    End If

    frm!txtFolio = Nz(rs!FolioSistema, "")
    frm!txtProveedor = Nz(rs!proveedor, "")
    frm!txtTotalTicket = Nz(rs!ImporteTotalTicket, 0)
    frm!txtCapturado = Nz(rs!ImporteCapturadoConIEPS, 0)
    frm!txtDiferencia = Nz(rs!DiferenciaTicket, 0)
    frm!txtProductos = Nz(rs!TotalProductos, 0)
    frm!txtComprobante = Nz(rs!RutaComprobante, "")

    If IsNull(rs!FechaUltimaModificacion) Then
        frm!txtUltimaMod = ""
    Else
        frm!txtUltimaMod = Format(rs!FechaUltimaModificacion, "dd/mm/yyyy hh:nn")
    End If

    rs.Close

    SICOT_08_SeleccionarFilaV6 = True
    Exit Function

EH:
    MsgBox "No fue posible seleccionar el ticket." & vbCrLf & _
           Err.Description, vbExclamation, "SICOT"
End Function

Public Function SICOT_08_ContinuarFilaV6(ByVal ValorId As Variant) As Boolean
    SICOT_08_SeleccionarFilaV6 ValorId

    If CLng(Nz(Forms(F_MAIN)!txtIdSeleccionado, 0)) > 0 Then
        SICOT_08_ContinuarSeleccionadoV6
    End If

    SICOT_08_ContinuarFilaV6 = True
End Function

Private Sub SICOT_08_LimpiarDetalleV6()
    On Error Resume Next

    Dim frm As Form
    Set frm = Forms(F_MAIN)

    frm!txtIdSeleccionado = Null
    frm!txtFolio = Null
    frm!txtProveedor = Null
    frm!txtTotalTicket = Null
    frm!txtCapturado = Null
    frm!txtDiferencia = Null
    frm!txtProductos = Null
    frm!txtComprobante = Null
    frm!txtUltimaMod = Null
End Sub

' ==============================================================================
' CONTINUAR CAPTURA
' ==============================================================================
Public Function SICOT_08_ContinuarSeleccionadoV6() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_MAIN)

    Dim id As Long
    id = CLng(Nz(frm!txtIdSeleccionado, 0))

    If id = 0 Then
        MsgBox "Seleccione un ticket.", vbInformation, "SICOT"
        Exit Function
    End If

    If Not SICOT_08_ExisteFormulario(F_CAP) Then
        MsgBox "No se encontro el formulario de Captura de Ticket.", _
               vbExclamation, "SICOT"
        Exit Function
    End If

    Dim rs As Object
    Set rs = CurrentDb.OpenRecordset( _
        "SELECT * FROM SICOT_TICKETS WHERE IdTicket=" & id)

    If rs.EOF Then
        rs.Close
        MsgBox "No se encontro el ticket.", vbExclamation, "SICOT"
        Exit Function
    End If

    DoCmd.OpenForm F_CAP, acNormal

    Dim cap As Form
    Set cap = Forms(F_CAP)

    cap!txtIdTicket = id
    cap!txtFolio = Nz(rs!FolioSistema, "")
    cap!txtFecha = Nz(rs!FechaCaptura, Date)
    cap!cboProveedor = Nz(rs!proveedor, Null)
    cap!txtTotalTicket = Nz(rs!ImporteTotalTicket, 0)
    cap!txtRutaComprobante = Nz(rs!RutaComprobante, "")
    cap!lblEstadoTicket.Caption = "Estado: EN CAPTURA"

    rs.Close

    ' Preparar captura sin depender de funciones del modulo 07.
    cap!txtIdDetalle = Null
    cap!txtIdProductoOdoo = Null
    cap!txtBuscarProducto = Null
    cap!txtCodigoProducto = Null
    cap!txtNombreProducto = Null
    cap!txtCantidad = Null
    cap!cboPresentacion = Null
    cap!txtTotalPiezas = Null
    cap!txtImporteBase = Null
    cap!chkIEPS = False
    cap!txtImporteConIEPS = Null
    cap!txtCostoPresentacion = Null
    cap!txtCostoPieza = Null
    cap!txtDiferenciaCosto = Null
    cap!txtModo = "CODIGO"

    ' Reponer controles normales del modo codigo.
    On Error Resume Next
    cap!lblBuscar.Visible = True
    cap!txtBuscarProducto.Visible = True
    cap!cmdBuscar.Visible = True
    cap!lstResultados.Visible = False
    cap!lblCodigoSel.Visible = True
    cap!txtCodigoProducto.Visible = True
    cap!lblNombreSel.Visible = True
    cap!txtNombreProducto.Visible = True
    cap!bxCambioCodigo.Visible = True
    cap!chkCambioCodigo.Visible = True
    cap!lbl_chkCambioCodigo.Visible = True
    cap!lblNuevoCodigoTit.Visible = True
    cap!txtNuevoCodigo.Visible = False

    cap!bxNuevo.Visible = False
    cap!lblNuevoTit.Visible = False
    cap!lblNuevoAyuda.Visible = False
    cap!lblNuevoNombre.Visible = False
    cap!txtNuevoNombre.Visible = False
    cap!lblNuevoSabor.Visible = False
    cap!txtNuevoSabor.Visible = False
    cap!lblNuevoContenido.Visible = False
    cap!txtNuevoContenido.Visible = False
    cap!lblPVNuevo.Visible = False
    cap!txtPrecioSugerido.Visible = False
    cap!lblCodNuevo.Visible = False
    cap!txtCodigoNuevoProducto.Visible = False
    cap!lblNombreCompletoNuevo.Visible = False
    cap!txtNombreCompletoNuevo.Visible = False

    ' Cargar detalle guardado directamente en la lista.
    cap!lstDetalle.RowSource = _
        "SELECT IdDetalle," & _
        "NombreCompleto AS [Producto]," & _
        "CantidadComprada AS [Cantidad]," & _
        "PresentacionSnapshot AS [Presentacion]," & _
        "TotalPiezas AS [Piezas]," & _
        "Format([ImporteConIEPS],'$#,##0.00') AS [Importe]," & _
        "Format([CostoPorPresentacion],'$#,##0.00') AS [Costo presentacion]," & _
        "Format([CostoPorPieza],'$#,##0.00') AS [Costo pieza]," & _
        "Format([CosteOdoo],'$#,##0.00') AS [Costo Odoo] " & _
        "FROM SICOT_TICKET_DETALLE " & _
        "WHERE IdTicket=" & id & " ORDER BY Renglon;"

    cap!lstDetalle.Requery

    ' Resumen
    cap!txtResumenProductos = _
        DCount("*", "SICOT_TICKET_DETALLE", "IdTicket=" & id)

    cap!txtResumenCapturado = _
        Nz(DSum("ImporteConIEPS", "SICOT_TICKET_DETALLE", _
                "IdTicket=" & id), 0)

    cap!txtResumenDiferencia = _
        Nz(cap!txtTotalTicket, 0) - Nz(cap!txtResumenCapturado, 0)

    DoCmd.Close acForm, F_MAIN

    On Error Resume Next
    cap!txtBuscarProducto.SetFocus
    On Error GoTo 0

    SICOT_08_ContinuarSeleccionadoV6 = True
    Exit Function

EH:
    MsgBox "No fue posible continuar la captura." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Function

Public Function SICOT_08_EliminarTicketV6() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_MAIN)

    Dim id As Long
    id = CLng(Nz(frm!txtIdSeleccionado, 0))

    If id = 0 Then
        MsgBox "Seleccione el ticket que desea eliminar.", _
               vbInformation, "SICOT"
        Exit Function
    End If

    Dim folio As String
    Dim proveedor As String
    Dim productos As Long
    Dim total As Currency

    folio = Nz(DLookup("FolioSistema", "SICOT_TICKETS", _
                       "IdTicket=" & id), "")
    proveedor = Nz(DLookup("Proveedor", "SICOT_TICKETS", _
                           "IdTicket=" & id), "")
    productos = DCount("*", "SICOT_TICKET_DETALLE", _
                       "IdTicket=" & id)
    total = CCur(Nz(DLookup("ImporteTotalTicket", "SICOT_TICKETS", _
                            "IdTicket=" & id), 0))

    Dim msg As String
    msg = "ELIMINAR TICKET EN CAPTURA" & vbCrLf & vbCrLf
    msg = msg & "Folio: " & folio & vbCrLf
    msg = msg & "Proveedor: " & proveedor & vbCrLf
    msg = msg & "Productos capturados: " & productos & vbCrLf
    msg = msg & "Total del ticket: " & FormatCurrency(total, 2) & vbCrLf & vbCrLf
    msg = msg & "Esta accion eliminara tambien todos los productos y " & _
                "movimientos pendientes asociados a este ticket." & vbCrLf & vbCrLf
    msg = msg & "¿Desea eliminarlo definitivamente?"

    If MsgBox(msg, vbCritical + vbYesNo + vbDefaultButton2, _
              "SICOT - Confirmar eliminacion") <> vbYes Then
        Exit Function
    End If

    CurrentDb.Execute _
        "DELETE FROM SICOT_CAMBIOS_PRECIO " & _
        "WHERE IdDetalle IN " & _
        "(SELECT IdDetalle FROM SICOT_TICKET_DETALLE WHERE IdTicket=" & id & ")"

    CurrentDb.Execute _
        "DELETE FROM SICOT_CAMBIOS_CODIGO " & _
        "WHERE IdDetalle IN " & _
        "(SELECT IdDetalle FROM SICOT_TICKET_DETALLE WHERE IdTicket=" & id & ")"

    CurrentDb.Execute _
        "DELETE FROM SICOT_NUEVOS_PRODUCTOS " & _
        "WHERE IdDetalle IN " & _
        "(SELECT IdDetalle FROM SICOT_TICKET_DETALLE WHERE IdTicket=" & id & ")"

    CurrentDb.Execute _
        "DELETE FROM SICOT_TICKET_DETALLE WHERE IdTicket=" & id

    CurrentDb.Execute _
        "DELETE FROM SICOT_TICKETS WHERE IdTicket=" & id

    MsgBox "Ticket eliminado correctamente.", vbInformation, "SICOT"

    SICOT_08_RefrescarV6

    SICOT_08_EliminarTicketV6 = True
    Exit Function

EH:
    MsgBox "No fue posible eliminar el ticket." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Function

' ==============================================================================
' VER COMPROBANTE
' ==============================================================================
Public Function SICOT_08_VerComprobanteV6() As Boolean
    On Error GoTo EH

    Dim id As Long
    id = CLng(Nz(Forms(F_MAIN)!txtIdSeleccionado, 0))

    If id = 0 Then
        MsgBox "Seleccione un ticket.", vbInformation, "SICOT"
        Exit Function
    End If

    Dim ruta As String
    ruta = Nz(DLookup("RutaComprobante", "SICOT_TICKETS", _
                      "IdTicket=" & id), "")

    If Len(Trim$(ruta)) = 0 Then
        MsgBox "Este ticket no tiene comprobante adjunto.", _
               vbInformation, "SICOT"
        Exit Function
    End If

    If Len(Dir(ruta)) = 0 Then
        MsgBox "No se encontro el archivo guardado.", _
               vbExclamation, "SICOT"
        Exit Function
    End If

    Application.FollowHyperlink ruta

    SICOT_08_VerComprobanteV6 = True
    Exit Function

EH:
    MsgBox Err.Description, vbExclamation, "SICOT"
End Function

' ==============================================================================
' EXPORTAR
' ==============================================================================
Public Function SICOT_08_ExportarExcelV6() As Boolean
    On Error GoTo EH

    If DCount("*", "SICOT_TICKETS", _
              "EstadoTicket='EN CAPTURA'") = 0 Then

        MsgBox "No hay tickets en captura para exportar.", _
               vbInformation, "SICOT"
        Exit Function
    End If

    Dim fd As Object
    Dim carpeta As String

    Set fd = Application.FileDialog(4)

    With fd
        .Title = "Seleccione carpeta para exportar"
        If .Show <> -1 Then Exit Function
        carpeta = .SelectedItems(1)
    End With

    If Right$(carpeta, 1) <> "\" Then carpeta = carpeta & "\"

    Dim archivo As String
    archivo = carpeta & "TICKETS_EN_CAPTURA_" & _
              Format(Now(), "yyyymmdd_hhnnss") & ".xlsx"

    Dim q As String
    q = "SICOT_Q_TMP_EXPORT_PENDIENTES"

    On Error Resume Next
    DoCmd.DeleteObject acQuery, q
    On Error GoTo EH

    CurrentDb.CreateQueryDef q, _
        "SELECT FechaCaptura AS [FECHA], " & _
        "FolioSistema AS [FOLIO], " & _
        "Proveedor AS [PROVEEDOR], " & _
        "TotalProductos AS [PRODUCTOS], " & _
        "ImporteTotalTicket AS [TOTAL TICKET], " & _
        "ImporteCapturadoConIEPS AS [TOTAL CAPTURADO], " & _
        "DiferenciaTicket AS [DIFERENCIA], " & _
        "RutaComprobante AS [COMPROBANTE], " & _
        "FechaUltimaModificacion AS [ULTIMA MODIFICACION] " & _
        "FROM SICOT_TICKETS " & _
        "WHERE EstadoTicket='EN CAPTURA' " & _
        "ORDER BY FechaUltimaModificacion DESC;"

    DoCmd.TransferSpreadsheet acExport, _
                              acSpreadsheetTypeExcel12Xml, _
                              q, archivo, True

    DoCmd.DeleteObject acQuery, q

    MsgBox "Reporte exportado correctamente.", _
           vbInformation, "SICOT"

    SICOT_08_ExportarExcelV6 = True
    Exit Function

EH:
    On Error Resume Next
    DoCmd.DeleteObject acQuery, "SICOT_Q_TMP_EXPORT_PENDIENTES"
    On Error GoTo 0

    MsgBox "No fue posible exportar." & vbCrLf & _
           Err.Description, vbCritical, "SICOT"
End Function

' ==============================================================================
' REGRESAR
' ==============================================================================
Public Function SICOT_08_RegresarV6() As Boolean
    On Error Resume Next

    DoCmd.Close acForm, F_MAIN

    If SICOT_08_ExisteFormulario("frmSICOT_MenuPrincipal") Then
        DoCmd.OpenForm "frmSICOT_MenuPrincipal", acNormal
    End If

    SICOT_08_RegresarV6 = True
End Function

' ==============================================================================
' HELPERS VISUALES
' ==============================================================================
Private Sub SICOT_08_InfoCardV5(ByVal frm As Form, _
                                ByVal nombre As String, _
                                ByVal titulo As String, _
                                ByVal campo As String, _
                                ByVal L As Long, _
                                ByVal T As Long, _
                                ByVal W As Long, _
                                ByVal H As Long, _
                                ByVal accent As Long)

    SICOT_08_BoxV5 frm, "bx_" & nombre, L, T, W, H, _
                    RGB(255, 255, 255), RGB(214, 220, 226)

    SICOT_08_BoxV5 frm, "acc_" & nombre, L, T, 130, H, accent, accent

    SICOT_08_LabelV5 frm, "lbl_" & nombre, titulo, _
                     L + 330, T + 180, W - 600, 260, _
                     9, C_MUTED, True, 1

    Dim txt As Control
    Set txt = CreateControl(frm.Name, acTextBox, acDetail, , , _
                            L + 330, T + 500, W - 600, 400)

    With txt
        .Name = campo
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

Private Sub SICOT_08_DetalleCampoV5(ByVal frm As Form, _
                                    ByVal titulo As String, _
                                    ByVal campo As String, _
                                    ByVal L As Long, _
                                    ByVal T As Long, _
                                    ByVal W As Long)

    SICOT_08_LabelV5 frm, "lbl_" & campo, titulo, _
                     L, T, W, 230, 8, C_MUTED, True, 1

    SICOT_08_TextBoxV5 frm, campo, _
                       L, T + 270, W, 410, True, ""
End Sub

Private Sub SICOT_08_BoundTextV5(ByVal frm As Form, _
                                 ByVal nombre As String, _
                                 ByVal campo As String, _
                                 ByVal L As Long, _
                                 ByVal T As Long, _
                                 ByVal W As Long, _
                                 ByVal H As Long, _
                                 ByVal Formato As String, _
                                 ByVal alineacion As Integer)

    Dim c As Control
    Set c = CreateControl(frm.Name, acTextBox, acDetail, , campo, L, T, W, H)

    With c
        .Name = nombre
        .FontName = "Segoe UI"
        .FontSize = 8
        .BackColor = RGB(255, 255, 255)
        .ForeColor = C_TEXT
        .BorderColor = RGB(225, 229, 233)
        .SpecialEffect = 0
        .Locked = True
        .TabStop = False
        .TextAlign = alineacion

        If Len(Formato) > 0 Then .Format = Formato
    End With
End Sub

Private Sub SICOT_08_BoxV5(ByVal frm As Form, _
                           ByVal nombre As String, _
                           ByVal L As Long, _
                           ByVal T As Long, _
                           ByVal W As Long, _
                           ByVal H As Long, _
                           ByVal fondo As Long, _
                           ByVal borde As Long)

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

Private Sub SICOT_08_LabelV5(ByVal frm As Form, _
                             ByVal nombre As String, _
                             ByVal texto As String, _
                             ByVal L As Long, _
                             ByVal T As Long, _
                             ByVal W As Long, _
                             ByVal H As Long, _
                             ByVal tam As Integer, _
                             ByVal colorTexto As Long, _
                             ByVal negrita As Boolean, _
                             ByVal alineacion As Integer)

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

Private Sub SICOT_08_TextBoxV5(ByVal frm As Form, _
                               ByVal nombre As String, _
                               ByVal L As Long, _
                               ByVal T As Long, _
                               ByVal W As Long, _
                               ByVal H As Long, _
                               ByVal bloqueado As Boolean, _
                               ByVal evento As String)

    Dim c As Control
    Set c = CreateControl(frm.Name, acTextBox, acDetail, , , L, T, W, H)

    With c
        .Name = nombre
        .FontName = "Segoe UI"
        .FontSize = 9
        .BackColor = IIf(bloqueado, RGB(240, 243, 246), RGB(255, 255, 255))
        .ForeColor = C_TEXT
        .BorderColor = RGB(192, 200, 208)
        .SpecialEffect = 0
        .Locked = bloqueado
        .TabStop = Not bloqueado

        If Len(evento) > 0 Then .AfterUpdate = evento
    End With
End Sub

Private Sub SICOT_08_ButtonV5(ByVal frm As Form, _
                              ByVal nombre As String, _
                              ByVal texto As String, _
                              ByVal L As Long, _
                              ByVal T As Long, _
                              ByVal W As Long, _
                              ByVal H As Long, _
                              ByVal fondo As Long, _
                              ByVal colorTexto As Long, _
                              ByVal evento As String)

    SICOT_08_BoxV5 frm, "bg_" & nombre, L, T, W, H, fondo, fondo

    SICOT_08_LabelV5 frm, "tx_" & nombre, texto, _
                     L + 60, T + 120, W - 120, H - 160, _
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

Private Sub SICOT_08_FormatoMonedaV5(ByVal frm As Form, ByVal nombre As String)
    On Error Resume Next

    With frm.Controls(nombre)
        .Format = "$#,##0.00;-$#,##0.00"
        .DecimalPlaces = 2
    End With
End Sub

' ==============================================================================
' HELPERS
' ==============================================================================
Private Function SICOT_08_SQLLikeV6(ByVal texto As String) As String

    Dim s As String

    s = Replace(texto, "'", "''")
    s = Replace(s, "[", "[[]")
    s = Replace(s, "*", "[*]")
    s = Replace(s, "?", "[?]")

    SICOT_08_SQLLikeV6 = s
End Function

Private Function SICOT_08_ExisteFormulario(ByVal nombreFormulario As String) As Boolean
    On Error GoTo NO

    Dim ao As AccessObject

    For Each ao In CurrentProject.AllForms
        If StrComp(ao.Name, nombreFormulario, vbTextCompare) = 0 Then
            SICOT_08_ExisteFormulario = True
            Exit Function
        End If
    Next ao

NO:
    SICOT_08_ExisteFormulario = False
End Function