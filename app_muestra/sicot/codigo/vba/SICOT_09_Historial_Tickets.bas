Option Compare Database
Option Explicit

' ==============================================================================
' SICOT - SISTEMA DE CAPTURA DE TICKETS Y CONTROL DE COMPRAS
' MODULO 09 - HISTORIAL DE TICKETS
'
' EJECUTAR:
'   SICOT_09_Instalar_HistorialTickets
'
' CREA:
'   frmSICOT_HistorialTickets
'   frmSICOT_HistorialTickets_Lista
'   frmSICOT_HistorialTicket_Detalle
'   frmSICOT_HistorialTicket_Productos
'
' FUNCIONES:
'   - Solo tickets CAPTURADOS
'   - Buscar por folio o proveedor
'   - Ver resumen del ticket seleccionado
'   - Doble clic para abrir detalle completo
'   - Ver comprobante
'   - Exportar historial a Excel
'   - Historial de solo lectura
' ==============================================================================

Private Const F_MAIN As String = "frmSICOT_HistorialTickets"
Private Const F_LIST As String = "frmSICOT_HistorialTickets_Lista"
Private Const F_DET As String = "frmSICOT_HistorialTicket_Detalle"
Private Const F_PROD As String = "frmSICOT_HistorialTicket_Productos"

Private Const C_BLUE As Long = 13064704
Private Const C_GREEN As Long = 5219128
Private Const C_PURPLE As Long = 10040217
Private Const C_AMBER As Long = 42495
Private Const C_WHITE As Long = 16777215
Private Const C_TEXT As Long = 2500134
Private Const C_MUTED As Long = 6974058

' ==============================================================================
' INSTALADOR
' ==============================================================================
Public Sub SICOT_09_Instalar_HistorialTickets_V8()
    On Error GoTo EH

    If Not SICOT_09_ExisteTabla("SICOT_TICKETS") Then
        MsgBox "Primero instale la estructura base de SICOT.", _
               vbExclamation, "SICOT"
        Exit Sub
    End If

    Application.Echo False
    DoCmd.SetWarnings False

    On Error Resume Next
    DoCmd.Close acForm, F_DET, acSaveNo
    DoCmd.Close acForm, F_MAIN, acSaveNo
    On Error GoTo EH

    SICOT_09_EliminarFormulario F_MAIN
    SICOT_09_EliminarFormulario F_LIST
    SICOT_09_EliminarFormulario F_DET
    SICOT_09_EliminarFormulario F_PROD

    SICOT_09_CrearLista
    SICOT_09_CrearProductos
    SICOT_09_CrearDetalle
    SICOT_09_CrearPrincipal

    DoCmd.OpenForm F_MAIN, acNormal
    SICOT_09_Refrescar

SALIR:
    DoCmd.SetWarnings True
    Application.Echo True
    Exit Sub

EH:
    DoCmd.SetWarnings True
    Application.Echo True

    MsgBox "No fue posible instalar Historial de Tickets." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Sub

' ==============================================================================
' LISTA CONTINUA DEL HISTORIAL
' ==============================================================================
Private Sub SICOT_09_CrearLista()
    On Error GoTo EH

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "SICOT - Historial Tickets Lista"
        .DefaultView = 1
        .RecordSelectors = False
        .NavigationButtons = False
        .DividingLines = True
        .ScrollBars = 2
        .AllowAdditions = False
        .AllowDeletions = False
        .AllowEdits = False
        .AutoResize = False
        .BorderStyle = 0
        .Width = 13200
        .Section(acDetail).Height = 390
        .Section(acDetail).BackColor = RGB(255, 255, 255)

        .RecordSource = _
            "SELECT IdTicket,FechaCaptura,FolioSistema,Proveedor," & _
            "TotalProductos,ImporteTotalTicket,ImporteCapturadoConIEPS," & _
            "FechaFinalizacion " & _
            "FROM SICOT_TICKETS " & _
            "WHERE EstadoTicket='CAPTURADO' " & _
            "ORDER BY FechaFinalizacion DESC,IdTicket DESC;"
    End With

    Dim hid As Control
    Set hid = CreateControl(frm.Name, acTextBox, acDetail, , _
                            "IdTicket", 0, 0, 100, 100)
    hid.Name = "txtIdHist"
    hid.Visible = False

    SICOT_09_Bound frm, "txtFechaL", "FechaCaptura", _
                   0, 20, 1100, 320, "dd/mm/yyyy", 1

    SICOT_09_Bound frm, "txtFolioL", "FolioSistema", _
                   1150, 20, 1800, 320, "", 1

    SICOT_09_Bound frm, "txtProveedorL", "Proveedor", _
                   3000, 20, 2600, 320, "", 1

    SICOT_09_Bound frm, "txtProductosL", "TotalProductos", _
                   5650, 20, 900, 320, "0", 2

    SICOT_09_Bound frm, "txtTotalL", "ImporteTotalTicket", _
                   6600, 20, 1500, 320, "$#,##0.00;-$#,##0.00", 3

    SICOT_09_Bound frm, "txtCapturadoL", "ImporteCapturadoConIEPS", _
                   8150, 20, 1500, 320, "$#,##0.00;-$#,##0.00", 3

    SICOT_09_Bound frm, "txtFinalizadoL", "FechaFinalizacion", _
                   9700, 20, 2500, 320, "dd/mm/yyyy hh:nn", 2

    Dim arr As Variant
    Dim i As Long

    arr = Array("txtFechaL", "txtFolioL", "txtProveedorL", _
                "txtProductosL", "txtTotalL", _
                "txtCapturadoL", "txtFinalizadoL")

    For i = LBound(arr) To UBound(arr)
        frm.Controls(CStr(arr(i))).OnClick = _
            "=SICOT_09_Seleccionar([txtIdHist])"

        frm.Controls(CStr(arr(i))).OnDblClick = _
            "=SICOT_09_AbrirDetalleFila([txtIdHist])"
    Next i

    SICOT_09_GuardarRenombrar frm, F_LIST
    Exit Sub

EH:
    Err.Raise Err.Number, , Err.Description
End Sub

' ==============================================================================
' PRODUCTOS DEL DETALLE
' ==============================================================================
Private Sub SICOT_09_CrearProductos()
    On Error GoTo EH

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "SICOT - Productos del Ticket Historico"
        .DefaultView = 1
        .RecordSelectors = False
        .NavigationButtons = False
        .DividingLines = True
        .ScrollBars = 2
        .AllowAdditions = False
        .AllowDeletions = False
        .AllowEdits = False
        .AutoResize = False
        .BorderStyle = 0
        .Width = 15600
        .Section(acDetail).Height = 390
        .Section(acDetail).BackColor = RGB(255, 255, 255)

        .RecordSource = _
            "SELECT IdDetalle,IdTicket,NombreCompleto," & _
            "IIf([TipoBusqueda]='SURTIDA',[TotalPiezas],[CantidadComprada]) " & _
            "AS CantidadVista," & _
            "IIf([TipoBusqueda]='SURTIDA','PIEZA (CAJA SURTIDA)'," & _
            "[PresentacionSnapshot]) AS PresentacionVista," & _
            "TotalPiezas,ImporteConIEPS,CostoPorPresentacion," & _
            "CostoPorPieza,CosteOdoo,EsNuevoProducto,CambioCodigoBarras " & _
            "FROM SICOT_TICKET_DETALLE " & _
            "ORDER BY Renglon,IdDetalle;"
    End With

    SICOT_09_Bound frm, "txtProdD", "NombreCompleto", _
                   0, 20, 4200, 320, "", 1

    SICOT_09_Bound frm, "txtCantD", "CantidadVista", _
                   4250, 20, 850, 320, "0", 2

    SICOT_09_Bound frm, "txtPresD", "PresentacionVista", _
                   5150, 20, 2300, 320, "", 1

    SICOT_09_Bound frm, "txtPiezasD", "TotalPiezas", _
                   7500, 20, 850, 320, "0", 2

    SICOT_09_Bound frm, "txtImporteD", "ImporteConIEPS", _
                   8400, 20, 1300, 320, "$#,##0.00;-$#,##0.00", 3

    SICOT_09_Bound frm, "txtCostoPresD", "CostoPorPresentacion", _
                   9750, 20, 1500, 320, "$#,##0.00;-$#,##0.00", 3

    SICOT_09_Bound frm, "txtCostoD", "CostoPorPieza", _
                   11300, 20, 1250, 320, "$#,##0.00;-$#,##0.00", 3

    SICOT_09_Bound frm, "txtOdooD", "CosteOdoo", _
                   12600, 20, 1200, 320, "$#,##0.00;-$#,##0.00", 3

    Dim tipo As Control
    Set tipo = CreateControl(frm.Name, acTextBox, acDetail, , , _
                             13850, 20, 1400, 320)

    With tipo
        .Name = "txtTipoD"
        .ControlSource = _
            "=IIf([EsNuevoProducto],'NUEVO PRODUCTO'," & _
            "IIf([CambioCodigoBarras],'CAMBIO CODIGO','ODOO'))"

        .Locked = True
        .TabStop = False
        .BackColor = RGB(248, 250, 252)
        .BorderColor = RGB(225, 229, 233)
        .FontName = "Segoe UI"
        .FontSize = 8
        .TextAlign = 2
    End With

    SICOT_09_GuardarRenombrar frm, F_PROD
    Exit Sub

EH:
    Err.Raise Err.Number, , Err.Description
End Sub

' ==============================================================================
' DETALLE COMPLETO DEL TICKET
' ==============================================================================
Private Sub SICOT_09_CrearDetalle()
    On Error GoTo EH

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "SICOT - Detalle del Ticket"
        .RecordSelectors = False
        .NavigationButtons = False
        .DividingLines = False
        .ScrollBars = 0
        .AutoCenter = True
        .AutoResize = True
        .PopUp = True
        .Modal = False
        .BorderStyle = 1
        .Width = 17600
        .Section(acDetail).Height = 9200
        .Section(acDetail).BackColor = RGB(248, 250, 252)
    End With

    SICOT_09_Box frm, "bxHD", 0, 0, 17600, 1100, _
                 RGB(5, 48, 82), RGB(5, 48, 82)

    SICOT_09_Label frm, "lblTD", "DETALLE DEL TICKET", _
                   500, 250, 5200, 420, 18, C_WHITE, True, 1

    SICOT_09_Label frm, "lblSD", _
                   "Consulta historica - Solo lectura", _
                   500, 720, 5000, 260, 9, C_WHITE, False, 1

    SICOT_09_Button frm, "cmdCerrarD", "CERRAR", _
                    15500, 300, 1400, 520, _
                    RGB(255, 255, 255), RGB(5, 48, 82), _
                    "=SICOT_09_CerrarDetalle()"

    ' Oculto
    Dim idc As Control
    Set idc = CreateControl(frm.Name, acTextBox, acDetail, , , _
                            10, 10, 100, 100)
    idc.Name = "txtIdTicketD"
    idc.Visible = False

    SICOT_09_CampoDetalle frm, "FOLIO", "txtFolioD", _
                          500, 1450, 2300

    SICOT_09_CampoDetalle frm, "FECHA", "txtFechaD", _
                          3000, 1450, 1800

    SICOT_09_CampoDetalle frm, "PROVEEDOR", "txtProveedorD", _
                          5000, 1450, 4000

    SICOT_09_CampoDetalle frm, "PRODUCTOS", "txtProductosD", _
                          9200, 1450, 1500

    SICOT_09_CampoDetalle frm, "TOTAL", "txtTotalD", _
                          10900, 1450, 1800

    SICOT_09_CampoDetalle frm, "REGISTRADO", "txtFinalD", _
                          12900, 1450, 3000

    SICOT_09_FormatoMoneda frm, "txtTotalD"

    SICOT_09_Label frm, "lblCompD", "COMPROBANTE", _
                   500, 2370, 1600, 230, 8, C_MUTED, True, 1

    SICOT_09_Text frm, "txtComprobanteD", _
                  500, 2640, 11600, 420, True

    SICOT_09_Button frm, "cmdVerCompD", "VER COMPROBANTE", _
                    11150, 2640, 2200, 500, _
                    RGB(102, 67, 148), C_WHITE, _
                    "=SICOT_09_VerComprobanteDetalle()"

    SICOT_09_Button frm, "cmdExportarDetalle", "EXPORTAR DETALLE EXCEL", _
                    13550, 2640, 3100, 500, _
                    RGB(39, 128, 79), C_WHITE, _
                    "=SICOT_09_ExportarDetalleExcel()"

    ' Encabezado productos
    SICOT_09_Box frm, "bxProdHead", 500, 3500, 16000, 450, _
                 RGB(238, 242, 246), RGB(214, 220, 226)

    SICOT_09_Label frm, "hp1", "PRODUCTO", _
                   650, 3610, 3900, 220, 7, C_TEXT, True, 1
    SICOT_09_Label frm, "hp2", "CANT.", _
                   4800, 3610, 700, 220, 7, C_TEXT, True, 2
    SICOT_09_Label frm, "hp3", "PRESENTACION", _
                   5700, 3610, 2100, 220, 7, C_TEXT, True, 1
    SICOT_09_Label frm, "hp4", "PIEZAS", _
                   8050, 3610, 700, 220, 7, C_TEXT, True, 2
    SICOT_09_Label frm, "hp5", "IMPORTE", _
                   8950, 3610, 1100, 220, 7, C_TEXT, True, 2
    SICOT_09_Label frm, "hp6", "COSTO PRESENT.", _
                   10250, 3610, 1300, 220, 7, C_TEXT, True, 2
    SICOT_09_Label frm, "hp7", "COSTO/PZA", _
                   11800, 3610, 1000, 220, 7, C_TEXT, True, 2
    SICOT_09_Label frm, "hp8", "COSTO ODOO", _
                   13100, 3610, 1000, 220, 7, C_TEXT, True, 2
    SICOT_09_Label frm, "hp9", "TIPO", _
                   14350, 3610, 1500, 220, 7, C_TEXT, True, 2

    Dim subc As Control
    Set subc = CreateControl(frm.Name, acSubform, acDetail, , , _
                             500, 3970, 16000, 3900)

    With subc
        .Name = "subProductosD"
        .SourceObject = "Form." & F_PROD
        .LinkMasterFields = "txtIdTicketD"
        .LinkChildFields = "IdTicket"
        .BorderColor = RGB(205, 212, 219)
        .SpecialEffect = 0
    End With

    SICOT_09_Label frm, "lblPieD", _
                   "Los tickets registrados no se modifican desde el historial.", _
                   500, 8250, 9000, 300, 9, C_MUTED, False, 1

    SICOT_09_GuardarRenombrar frm, F_DET
    Exit Sub

EH:
    Err.Raise Err.Number, , Err.Description
End Sub

' ==============================================================================
' FORMULARIO PRINCIPAL
' ==============================================================================
Private Sub SICOT_09_CrearPrincipal()
    On Error GoTo EH

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "SICOT - Historial de Tickets"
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
        .OnLoad = "=SICOT_09_AlCargar()"
    End With

    ' Header
    SICOT_09_Box frm, "bxHeader", 0, 0, 19600, 1350, _
                 RGB(5, 48, 82), RGB(5, 48, 82)

    SICOT_09_Label frm, "lblTitulo", "HISTORIAL DE TICKETS", _
                   520, 270, 6200, 430, 20, C_WHITE, True, 1

    SICOT_09_Label frm, "lblSub", _
                   "Consulta de tickets registrados y sus productos", _
                   520, 760, 7600, 300, 10, C_WHITE, False, 1

    SICOT_09_Button frm, "cmdExportar", "EXPORTAR EXCEL", _
                    14400, 360, 2200, 560, _
                    RGB(70, 91, 112), C_WHITE, _
                    "=SICOT_09_ExportarExcel()"

    SICOT_09_Button frm, "cmdRegresar", "REGRESAR", _
                    16850, 360, 1800, 560, _
                    RGB(255, 255, 255), RGB(5, 48, 82), _
                    "=SICOT_09_Regresar()"

    ' Cards
    SICOT_09_InfoCard frm, "cTickets", "TICKETS REGISTRADOS", _
                      "txtTickets", 520, 1660, 3100, 1050, C_BLUE

    SICOT_09_InfoCard frm, "cTotal", "IMPORTE REGISTRADO", _
                      "txtImporte", 3850, 1660, 3300, 1050, C_PURPLE

    SICOT_09_InfoCard frm, "cProductos", "PRODUCTOS CAPTURADOS", _
                      "txtProductos", 7400, 1660, 3300, 1050, C_GREEN

    SICOT_09_InfoCard frm, "cUltimo", "ULTIMO REGISTRO", _
                      "txtUltimo", 10950, 1660, 3500, 1050, C_AMBER

    SICOT_09_FormatoMoneda frm, "txtImporte"

    ' Left panel
    SICOT_09_Box frm, "bxLista", 520, 3040, 13250, 6500, _
                 RGB(255, 255, 255), RGB(207, 214, 221)

    SICOT_09_Box frm, "bxListaHead", 520, 3040, 13250, 560, _
                 RGB(31, 103, 183), RGB(31, 103, 183)

    SICOT_09_Label frm, "lblListaHead", "TICKETS REGISTRADOS", _
                   800, 3170, 3800, 300, 11, C_WHITE, True, 1

    SICOT_09_Label frm, "lblBuscar", "Buscar:", _
                   800, 3780, 1000, 260, 9, C_TEXT, True, 1

    SICOT_09_Text frm, "txtBuscar", _
                  1700, 3720, 4100, 430, False


    frm!txtBuscar.AfterUpdate = "=SICOT_09_AplicarFiltro()"

    SICOT_09_Button frm, "cmdBuscar", "BUSCAR", _
                    6000, 3720, 1250, 430, _
                    RGB(39, 128, 79), C_WHITE, _
                    "=SICOT_09_AplicarFiltro()"

    SICOT_09_Button frm, "cmdLimpiar", "LIMPIAR", _
                    7400, 3720, 1250, 430, _
                    RGB(70, 91, 112), C_WHITE, _
                    "=SICOT_09_LimpiarFiltro()"

    ' headers
    SICOT_09_Label frm, "hFecha", "FECHA", _
                   800, 4280, 1100, 260, 7, C_TEXT, True, 1
    SICOT_09_Label frm, "hFolio", "FOLIO", _
                   1950, 4280, 1800, 260, 7, C_TEXT, True, 1
    SICOT_09_Label frm, "hProv", "PROVEEDOR", _
                   3800, 4280, 2600, 260, 7, C_TEXT, True, 1
    SICOT_09_Label frm, "hProd", "PRODUCTOS", _
                   6450, 4280, 900, 260, 7, C_TEXT, True, 2
    SICOT_09_Label frm, "hTotal", "TOTAL", _
                   7400, 4280, 1500, 260, 7, C_TEXT, True, 2
    SICOT_09_Label frm, "hCapt", "CAPTURADO", _
                   8950, 4280, 1500, 260, 7, C_TEXT, True, 2
    SICOT_09_Label frm, "hFin", "REGISTRADO", _
                   10500, 4280, 2500, 260, 7, C_TEXT, True, 2

    Dim subc As Control
    Set subc = CreateControl(frm.Name, acSubform, acDetail, , , _
                             800, 4580, 12650, 4450)

    With subc
        .Name = "subHistorial"
        .SourceObject = "Form." & F_LIST
        .LinkMasterFields = ""
        .LinkChildFields = ""
        .BorderColor = RGB(205, 212, 219)
        .SpecialEffect = 0
    End With

    SICOT_09_Label frm, "lblAyuda", _
                   "Clic para seleccionar. Doble clic para abrir el detalle completo.", _
                   800, 9170, 7600, 260, 9, C_MUTED, False, 1

    ' Right panel
    SICOT_09_Box frm, "bxSel", 14020, 3040, 5060, 6500, _
                 RGB(255, 255, 255), RGB(207, 214, 221)

    SICOT_09_Box frm, "bxSelH", 14020, 3040, 5060, 560, _
                 RGB(70, 91, 112), RGB(70, 91, 112)

    SICOT_09_Label frm, "lblSel", "TICKET SELECCIONADO", _
                   14300, 3170, 3500, 300, 11, C_WHITE, True, 1

    Dim hid As Control
    Set hid = CreateControl(frm.Name, acTextBox, acDetail, , , _
                            10, 10, 100, 100)
    hid.Name = "txtIdSeleccionado"
    hid.Visible = False

    SICOT_09_CampoDetalle frm, "FOLIO", "txtFolio", 14300, 3840, 4400
    SICOT_09_CampoDetalle frm, "PROVEEDOR", "txtProveedor", 14300, 4580, 4400
    SICOT_09_CampoDetalle frm, "TOTAL", "txtTotal", 14300, 5320, 2100
    SICOT_09_CampoDetalle frm, "PRODUCTOS", "txtProdSel", 16600, 5320, 2100
    SICOT_09_CampoDetalle frm, "REGISTRADO", "txtFinal", 14300, 6060, 4400

    SICOT_09_FormatoMoneda frm, "txtTotal"

    SICOT_09_Label frm, "lblComp", "COMPROBANTE", _
                   14300, 6840, 1600, 250, 9, C_MUTED, True, 1

    SICOT_09_Text frm, "txtComprobante", _
                  14300, 7130, 4400, 430, True

    SICOT_09_Button frm, "cmdVer", "VER TICKET", _
                    14300, 7810, 1900, 520, _
                    RGB(102, 67, 148), C_WHITE, _
                    "=SICOT_09_VerComprobante()"

    SICOT_09_Button frm, "cmdDetalle", "VER DETALLE", _
                    16400, 7810, 2300, 520, _
                    RGB(39, 128, 79), C_WHITE, _
                    "=SICOT_09_AbrirDetalleSeleccionado()"

    ' Botón REAL de Access para eliminación administrativa.
    ' No usa la capa transparente del helper general.
    Dim cmdEliminar As Control
    Set cmdEliminar = CreateControl(frm.Name, acCommandButton, acDetail, , , _
                                    14300, 8500, 4400, 500)

    With cmdEliminar
        .Name = "cmdEliminarAdmin"
        .Caption = "ELIMINAR TICKET DE PRUEBA"
        .Enabled = True
        .Visible = True
        .TabStop = True
        .FontName = "Segoe UI"
        .FontSize = 9
        .FontBold = True
        .ForeColor = C_WHITE
        .BackColor = RGB(190, 45, 45)
        .OnClick = "=SICOT_09_EliminarTicketAdministrador()"
    End With

    SICOT_09_Label frm, "lblNoEdit", _
                   "Historial de solo lectura. Eliminar: solo ADMINISTRADOR.", _
                   14300, 9140, 4400, 260, 9, C_MUTED, True, 1

    ' Footer
    SICOT_09_Box frm, "bxPie", 0, 10380, 19600, 650, _
                 RGB(241, 244, 247), RGB(216, 222, 228)

    SICOT_09_Label frm, "lblPie", _
                   "SICOT | Historial de Tickets | Modulo 09 | V8", _
                   520, 10570, 7000, 260, 9, C_MUTED, False, 1

    SICOT_09_GuardarRenombrar frm, F_MAIN
    Exit Sub

EH:
    Err.Raise Err.Number, , Err.Description
End Sub

' ==============================================================================
' REFRESCAR
' ==============================================================================
Public Function SICOT_09_AlCargar() As Boolean
    On Error Resume Next

    SICOT_09_Refrescar

    ' El botón de eliminación sólo se muestra al ADMINISTRADOR.
    If SICOT_09_FormCargado(F_MAIN) Then
        Forms(F_MAIN)!cmdEliminarAdmin.Visible = SICOT_09_EsAdministrador()
    End If

    SICOT_09_AlCargar = True
End Function

Public Sub SICOT_09_Refrescar()
    On Error GoTo EH

    If Not SICOT_09_FormCargado(F_MAIN) Then Exit Sub

    Dim frm As Form
    Set frm = Forms(F_MAIN)

    Dim crit As String
    crit = "EstadoTicket='CAPTURADO'"

    frm!txtTickets = DCount("*", "SICOT_TICKETS", crit)
    frm!txtImporte = Nz(DSum("ImporteTotalTicket", "SICOT_TICKETS", crit), 0)
    frm!txtProductos = Nz(DSum("TotalProductos", "SICOT_TICKETS", crit), 0)

    Dim ult As Variant
    ult = DMax("FechaFinalizacion", "SICOT_TICKETS", crit)

    If IsNull(ult) Then
        frm!txtUltimo = ""
    Else
        frm!txtUltimo = Format(ult, "dd/mm/yyyy hh:nn")
    End If

    frm!txtBuscar = Null
    frm!txtIdSeleccionado = Null

    SICOT_09_LimpiarSeleccion

    frm!subHistorial.Form.FilterOn = False
    frm!subHistorial.Form.Requery

    Exit Sub

EH:
    MsgBox "No fue posible actualizar el historial." & vbCrLf & _
           Err.Description, vbExclamation, "SICOT"
End Sub

' ==============================================================================
' BUSQUEDA
' ==============================================================================
Public Function SICOT_09_AplicarFiltro() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_MAIN)

    Dim texto As String
    texto = Trim$(Nz(frm!txtBuscar, ""))

    If Len(texto) = 0 Then
        frm!subHistorial.Form.FilterOn = False
    Else
        frm!subHistorial.Form.Filter = _
            "FolioSistema Like '*" & SICOT_09_SQLLike(texto) & "*' " & _
            "OR Proveedor Like '*" & SICOT_09_SQLLike(texto) & "*'"

        frm!subHistorial.Form.FilterOn = True
    End If

    frm!subHistorial.Form.Requery
    SICOT_09_LimpiarSeleccion

    SICOT_09_AplicarFiltro = True
    Exit Function

EH:
    MsgBox "No fue posible aplicar el filtro." & vbCrLf & _
           Err.Description, vbExclamation, "SICOT"
End Function

Public Function SICOT_09_LimpiarFiltro() As Boolean
    On Error Resume Next

    Dim frm As Form
    Set frm = Forms(F_MAIN)

    frm!txtBuscar = Null
    frm!subHistorial.Form.FilterOn = False
    frm!subHistorial.Form.Requery

    SICOT_09_LimpiarSeleccion
    frm!txtBuscar.SetFocus

    SICOT_09_LimpiarFiltro = True
End Function

' ==============================================================================
' SELECCION
' ==============================================================================
Public Function SICOT_09_Seleccionar(ByVal ValorId As Variant) As Boolean
    On Error GoTo EH

    If IsNull(ValorId) Then Exit Function
    If Not IsNumeric(ValorId) Then Exit Function

    Dim id As Long
    id = CLng(ValorId)

    If id <= 0 Then Exit Function

    Dim frm As Form
    Set frm = Forms(F_MAIN)

    Dim rs As Object
    Set rs = CurrentDb.OpenRecordset( _
        "SELECT * FROM SICOT_TICKETS WHERE IdTicket=" & id)

    If rs.EOF Then
        rs.Close
        Exit Function
    End If

    frm!txtIdSeleccionado = id
    frm!txtFolio = Nz(rs!FolioSistema, "")
    frm!txtProveedor = Nz(rs!proveedor, "")
    frm!txtTotal = Nz(rs!ImporteTotalTicket, 0)
    frm!txtProdSel = Nz(rs!TotalProductos, 0)
    frm!txtComprobante = Nz(rs!RutaComprobante, "")

    If IsNull(rs!FechaFinalizacion) Then
        frm!txtFinal = ""
    Else
        frm!txtFinal = Format(rs!FechaFinalizacion, "dd/mm/yyyy hh:nn")
    End If

    rs.Close

    SICOT_09_Seleccionar = True
    Exit Function

EH:
    MsgBox "No fue posible seleccionar el ticket." & vbCrLf & _
           Err.Description, vbExclamation, "SICOT"
End Function

Private Sub SICOT_09_LimpiarSeleccion()
    On Error Resume Next

    Dim frm As Form
    Set frm = Forms(F_MAIN)

    frm!txtIdSeleccionado = Null
    frm!txtFolio = Null
    frm!txtProveedor = Null
    frm!txtTotal = Null
    frm!txtProdSel = Null
    frm!txtFinal = Null
    frm!txtComprobante = Null
End Sub

 ' ==============================================================================
' ELIMINAR TICKET DEL HISTORIAL - SOLO ADMINISTRADOR
' ==============================================================================
Public Function SICOT_09_EliminarTicketAdministrador() As Boolean
    On Error GoTo EH

    If Not SICOT_09_EsAdministrador() Then
        MsgBox "Acceso restringido." & vbCrLf & _
               "Solo el ADMINISTRADOR puede eliminar tickets del historial.", _
               vbExclamation, "SICOT"
        Exit Function
    End If

    If Not SICOT_09_FormCargado(F_MAIN) Then Exit Function

    Dim frm As Form
    Set frm = Forms(F_MAIN)

    Dim id As Long
    id = CLng(Nz(frm!txtIdSeleccionado, 0))

    If id = 0 Then
        MsgBox "Seleccione primero el ticket que desea eliminar.", _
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
    msg = "ELIMINAR TICKET DEL HISTORIAL" & vbCrLf & vbCrLf
    msg = msg & "Folio: " & folio & vbCrLf
    msg = msg & "Proveedor: " & proveedor & vbCrLf
    msg = msg & "Productos: " & productos & vbCrLf
    msg = msg & "Total: " & FormatCurrency(total, 2) & vbCrLf & vbCrLf
    msg = msg & "Esta accion eliminara DEFINITIVAMENTE:" & vbCrLf
    msg = msg & "- El ticket del historial" & vbCrLf
    msg = msg & "- Sus productos capturados" & vbCrLf
    msg = msg & "- Nuevos productos relacionados" & vbCrLf
    msg = msg & "- Cambios de precio relacionados" & vbCrLf
    msg = msg & "- Cambios de codigo relacionados" & vbCrLf
    msg = msg & "- Su participacion en Compras pendientes" & vbCrLf & vbCrLf
    msg = msg & "Use esta opcion solamente para tickets de prueba." & vbCrLf & vbCrLf
    msg = msg & "¿Desea eliminarlo definitivamente?"

    If MsgBox(msg, vbCritical + vbYesNo + vbDefaultButton2, _
              "SICOT - Confirmar eliminacion") <> vbYes Then
        Exit Function
    End If

    Dim ws As Object
    Dim db As Object

    Set ws = DBEngine.Workspaces(0)
    Set db = CurrentDb

    ws.BeginTrans

    ' Borrar primero movimientos administrativos vinculados a los detalles.
    If SICOT_09_ExisteTabla("SICOT_CAMBIOS_PRECIO") Then
        db.Execute _
            "DELETE FROM SICOT_CAMBIOS_PRECIO " & _
            "WHERE IdDetalle IN " & _
            "(SELECT IdDetalle FROM SICOT_TICKET_DETALLE WHERE IdTicket=" & id & ")", _
            128
    End If

    If SICOT_09_ExisteTabla("SICOT_CAMBIOS_CODIGO") Then
        db.Execute _
            "DELETE FROM SICOT_CAMBIOS_CODIGO " & _
            "WHERE IdDetalle IN " & _
            "(SELECT IdDetalle FROM SICOT_TICKET_DETALLE WHERE IdTicket=" & id & ")", _
            128
    End If

    If SICOT_09_ExisteTabla("SICOT_NUEVOS_PRODUCTOS") Then
        db.Execute _
            "DELETE FROM SICOT_NUEVOS_PRODUCTOS " & _
            "WHERE IdDetalle IN " & _
            "(SELECT IdDetalle FROM SICOT_TICKET_DETALLE WHERE IdTicket=" & id & ")", _
            128
    End If

    db.Execute _
        "DELETE FROM SICOT_TICKET_DETALLE WHERE IdTicket=" & id, _
        128

    db.Execute _
        "DELETE FROM SICOT_TICKETS WHERE IdTicket=" & id, _
        128

    ws.CommitTrans

    SICOT_09_Refrescar

    ' Si el panel administrativo está abierto, refrescar sus contadores también.
    On Error Resume Next
    Application.Run "SICOT_10_RefrescarPrincipal"
    On Error GoTo 0

    MsgBox "Ticket de prueba eliminado correctamente." & vbCrLf & _
           "Ya no se considerara en el historial ni en los reportes administrativos.", _
           vbInformation, "SICOT"

    SICOT_09_EliminarTicketAdministrador = True
    Exit Function

EH:
    On Error Resume Next
    If Not ws Is Nothing Then ws.Rollback
    On Error GoTo 0

    MsgBox "No fue posible eliminar el ticket." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Function

Private Function SICOT_09_EsAdministrador() As Boolean
    On Error GoTo NoAdmin

    SICOT_09_EsAdministrador = _
        (UCase$(Trim$(Nz(TempVars("SICOT_Rol").Value, ""))) = "ADMINISTRADOR")
    Exit Function

NoAdmin:
    SICOT_09_EsAdministrador = False
End Function

' ==============================================================================
' ABRIR DETALLE
' ==============================================================================
Public Function SICOT_09_AbrirDetalleFila(ByVal ValorId As Variant) As Boolean
    On Error Resume Next

    SICOT_09_Seleccionar ValorId
    SICOT_09_AbrirDetalleSeleccionado
    SICOT_09_AbrirDetalleFila = True
End Function

Public Function SICOT_09_AbrirDetalleSeleccionado() As Boolean
    On Error GoTo EH

    Dim id As Long
    id = CLng(Nz(Forms(F_MAIN)!txtIdSeleccionado, 0))

    If id = 0 Then
        MsgBox "Seleccione un ticket.", vbInformation, "SICOT"
        Exit Function
    End If

    DoCmd.OpenForm F_DET, acNormal

    Dim frm As Form
    Set frm = Forms(F_DET)

    Dim rs As Object
    Set rs = CurrentDb.OpenRecordset( _
        "SELECT * FROM SICOT_TICKETS WHERE IdTicket=" & id)

    If rs.EOF Then
        rs.Close
        Exit Function
    End If

    frm!txtIdTicketD = id
    frm!txtFolioD = Nz(rs!FolioSistema, "")
    frm!txtFechaD = Format(Nz(rs!FechaCaptura, Date), "dd/mm/yyyy")
    frm!txtProveedorD = Nz(rs!proveedor, "")
    frm!txtProductosD = Nz(rs!TotalProductos, 0)
    frm!txtTotalD = Nz(rs!ImporteTotalTicket, 0)
    frm!txtComprobanteD = Nz(rs!RutaComprobante, "")

    If IsNull(rs!FechaFinalizacion) Then
        frm!txtFinalD = ""
    Else
        frm!txtFinalD = Format(rs!FechaFinalizacion, "dd/mm/yyyy hh:nn")
    End If

    rs.Close

    frm!subProductosD.Requery
    frm!subProductosD.Form.Requery

    SICOT_09_AbrirDetalleSeleccionado = True
    Exit Function

EH:
    MsgBox "No fue posible abrir el detalle del ticket." & vbCrLf & _
           Err.Description, vbCritical, "SICOT"
End Function

Public Function SICOT_09_CerrarDetalle() As Boolean
    On Error Resume Next

    If SICOT_09_FormCargado(F_DET) Then
        DoCmd.Close acForm, F_DET, acSaveNo
    End If

    SICOT_09_CerrarDetalle = True
End Function

' ==============================================================================
' COMPROBANTES
' ==============================================================================
Public Function SICOT_09_VerComprobante() As Boolean
    On Error GoTo EH

    Dim id As Long
    id = CLng(Nz(Forms(F_MAIN)!txtIdSeleccionado, 0))

    If id = 0 Then
        MsgBox "Seleccione un ticket.", vbInformation, "SICOT"
        Exit Function
    End If

    SICOT_09_AbrirRutaComprobante id
    SICOT_09_VerComprobante = True
    Exit Function

EH:
    MsgBox Err.Description, vbExclamation, "SICOT"
End Function

Public Function SICOT_09_VerComprobanteDetalle() As Boolean
    On Error GoTo EH

    Dim id As Long
    id = CLng(Nz(Forms(F_DET)!txtIdTicketD, 0))

    If id = 0 Then Exit Function

    SICOT_09_AbrirRutaComprobante id
    SICOT_09_VerComprobanteDetalle = True
    Exit Function

EH:
    MsgBox Err.Description, vbExclamation, "SICOT"
End Function

Private Sub SICOT_09_AbrirRutaComprobante(ByVal idTicket As Long)

    Dim ruta As String
    ruta = Nz(DLookup("RutaComprobante", "SICOT_TICKETS", _
                      "IdTicket=" & idTicket), "")

    If Len(Trim$(ruta)) = 0 Then
        MsgBox "Este ticket no tiene comprobante adjunto.", _
               vbInformation, "SICOT"
        Exit Sub
    End If

    If Len(Dir(ruta)) = 0 Then
        MsgBox "No se encontro el archivo en la ruta guardada.", _
               vbExclamation, "SICOT"
        Exit Sub
    End If

    Application.FollowHyperlink ruta
End Sub

' ==============================================================================
' EXPORTAR EXCEL
' ==============================================================================
Public Function SICOT_09_ExportarExcel() As Boolean
    On Error GoTo EH

    If DCount("*", "SICOT_TICKETS", _
              "EstadoTicket='CAPTURADO'") = 0 Then

        MsgBox "No hay tickets registrados para exportar.", _
               vbInformation, "SICOT"
        Exit Function
    End If

    Dim fd As Object
    Dim carpeta As String

    Set fd = Application.FileDialog(4)

    With fd
        .Title = "Seleccione carpeta para exportar el historial"
        If .Show <> -1 Then Exit Function
        carpeta = .SelectedItems(1)
    End With

    If Right$(carpeta, 1) <> "\" Then carpeta = carpeta & "\"

    Dim archivo As String
    archivo = carpeta & "HISTORIAL_TICKETS_" & _
              Format(Now(), "yyyymmdd_hhnnss") & ".xlsx"

    Dim q As String
    q = "SICOT_Q_TMP_HISTORIAL_TICKETS"

    On Error Resume Next
    DoCmd.DeleteObject acQuery, q
    On Error GoTo EH

    Dim sqlHist As String

    sqlHist = "SELECT "
    sqlHist = sqlHist & "T.IdTicket AS [ID TICKET],"
    sqlHist = sqlHist & "T.FechaCaptura AS [FECHA CAPTURA],"
    sqlHist = sqlHist & "T.FolioSistema AS [FOLIO SICOT],"
    sqlHist = sqlHist & "T.Proveedor AS [PROVEEDOR],"
    sqlHist = sqlHist & "T.TotalProductos AS [PRODUCTOS],"
    sqlHist = sqlHist & "T.ImporteTotalTicket AS [TOTAL TICKET],"
    sqlHist = sqlHist & "T.ImporteCapturadoConIEPS AS [TOTAL CAPTURADO],"
    sqlHist = sqlHist & "T.DiferenciaTicket AS [DIFERENCIA],"
    sqlHist = sqlHist & "T.RutaComprobante AS [COMPROBANTE],"
    sqlHist = sqlHist & "T.EstadoTicket AS [ESTADO],"
    sqlHist = sqlHist & "T.FechaUltimaModificacion AS [ULTIMA MODIFICACION],"
    sqlHist = sqlHist & "T.FechaFinalizacion AS [FECHA REGISTRO] "
    sqlHist = sqlHist & "FROM SICOT_TICKETS AS T "
    sqlHist = sqlHist & "WHERE T.EstadoTicket='CAPTURADO' "
    sqlHist = sqlHist & "ORDER BY T.FechaFinalizacion DESC;"

    CurrentDb.CreateQueryDef q, sqlHist

    DoCmd.TransferSpreadsheet acExport, _
                              acSpreadsheetTypeExcel12Xml, _
                              q, archivo, True

    DoCmd.DeleteObject acQuery, q

    MsgBox "Historial exportado correctamente:" & vbCrLf & vbCrLf & _
           archivo, vbInformation, "SICOT"

    SICOT_09_ExportarExcel = True
    Exit Function

EH:
    On Error Resume Next
    DoCmd.DeleteObject acQuery, "SICOT_Q_TMP_HISTORIAL_TICKETS"
    On Error GoTo 0

    MsgBox "No fue posible exportar el historial." & vbCrLf & _
           Err.Description, vbCritical, "SICOT"
End Function

Public Function SICOT_09_ExportarDetalleExcel() As Boolean
    On Error GoTo EH

    If Not SICOT_09_FormCargado(F_DET) Then
        MsgBox "Abra primero el detalle de un ticket.", _
               vbInformation, "SICOT"
        Exit Function
    End If

    Dim idTicket As Long
    idTicket = CLng(Nz(Forms(F_DET)!txtIdTicketD, 0))

    If idTicket = 0 Then
        MsgBox "No se identifico el ticket seleccionado.", _
               vbExclamation, "SICOT"
        Exit Function
    End If

    Dim fd As Object
    Dim carpeta As String

    Set fd = Application.FileDialog(4)

    With fd
        .Title = "Seleccione carpeta para exportar el detalle del ticket"
        If .Show <> -1 Then Exit Function
        carpeta = .SelectedItems(1)
    End With

    If Right$(carpeta, 1) <> "\" Then carpeta = carpeta & "\"

    Dim folio As String
    folio = Nz(DLookup("FolioSistema", "SICOT_TICKETS", _
                       "IdTicket=" & idTicket), "TICKET")

    folio = SICOT_09_NombreArchivoSeguro(folio)

    Dim archivo As String
    archivo = carpeta & "DETALLE_" & folio & "_" & _
              Format(Now(), "yyyymmdd_hhnnss") & ".xlsx"

    Dim db As Object
    Dim rsEnc As Object
    Dim rsDet As Object

    Set db = CurrentDb

    Dim sqlEnc As String
    Dim sqlDet As String

    sqlEnc = "SELECT "
    sqlEnc = sqlEnc & "T.IdTicket AS [ID TICKET],"
    sqlEnc = sqlEnc & "T.FolioSistema AS [FOLIO SICOT],"
    sqlEnc = sqlEnc & "T.FechaCaptura AS [FECHA CAPTURA],"
    sqlEnc = sqlEnc & "T.Proveedor AS [PROVEEDOR],"
    sqlEnc = sqlEnc & "T.ImporteTotalTicket AS [TOTAL PAGADO TICKET],"
    sqlEnc = sqlEnc & "T.TotalProductos AS [TOTAL PRODUCTOS],"
    sqlEnc = sqlEnc & "T.ImporteCapturadoConIEPS AS [TOTAL CAPTURADO],"
    sqlEnc = sqlEnc & "T.DiferenciaTicket AS [DIFERENCIA],"
    sqlEnc = sqlEnc & "T.RutaComprobante AS [RUTA COMPROBANTE],"
    sqlEnc = sqlEnc & "T.EstadoTicket AS [ESTADO],"
    sqlEnc = sqlEnc & "T.FechaUltimaModificacion AS [ULTIMA MODIFICACION],"
    sqlEnc = sqlEnc & "T.FechaFinalizacion AS [FECHA REGISTRO] "
    sqlEnc = sqlEnc & "FROM SICOT_TICKETS AS T "
    sqlEnc = sqlEnc & "WHERE T.IdTicket=" & idTicket & ";"

    sqlDet = "SELECT "
    sqlDet = sqlDet & "D.IdDetalle AS [ID DETALLE],"
    sqlDet = sqlDet & "D.Renglon AS [RENGLON],"
    sqlDet = sqlDet & "D.TipoBusqueda AS [TIPO CAPTURA],"
    sqlDet = sqlDet & "D.IdProductoOdoo AS [ID PRODUCTO ODOO],"
    sqlDet = sqlDet & "D.EsNuevoProducto AS [NUEVO PRODUCTO],"
    sqlDet = sqlDet & "D.CodigoBarrasOriginal AS [CODIGO ORIGINAL],"
    sqlDet = sqlDet & "D.CodigoBarrasActual AS [CODIGO ACTUAL],"
    sqlDet = sqlDet & "D.CambioCodigoBarras AS [CAMBIO CODIGO],"
    sqlDet = sqlDet & "D.NombreBase AS [NOMBRE BASE],"
    sqlDet = sqlDet & "D.SaborVariante AS [SABOR VARIANTE],"
    sqlDet = sqlDet & "D.Contenido AS [CONTENIDO],"
    sqlDet = sqlDet & "D.NombreCompleto AS [PRODUCTO COMPLETO],"
    sqlDet = sqlDet & "D.PrecioVentaOdoo AS [PRECIO VENTA ODOO],"
    sqlDet = sqlDet & "D.PrecioVentaSugerido AS [PRECIO VENTA SUGERIDO],"
    sqlDet = sqlDet & "D.CantidadComprada AS [CANTIDAD COMPRADA],"
    sqlDet = sqlDet & "D.IdPresentacion AS [ID PRESENTACION],"
    sqlDet = sqlDet & "D.PresentacionSnapshot AS [PRESENTACION COMPRA],"
    sqlDet = sqlDet & "D.PiezasPorPresentacion AS [PIEZAS POR CAJA PAQUETE],"
    sqlDet = sqlDet & "D.TotalPiezas AS [TOTAL PIEZAS],"
    sqlDet = sqlDet & "D.ImporteBase AS [IMPORTE PAGADO PRODUCTO],"
    sqlDet = sqlDet & "D.AplicaIEPS AS [APLICA IEPS],"
    sqlDet = sqlDet & "D.TasaIEPS AS [TASA IEPS],"
    sqlDet = sqlDet & "D.ImporteIEPS AS [IMPORTE IEPS],"
    sqlDet = sqlDet & "D.ImporteConIEPS AS [IMPORTE CON IEPS],"
    sqlDet = sqlDet & "D.CostoPorPresentacion AS [COSTO POR CAJA PAQUETE PRESENTACION],"
    sqlDet = sqlDet & "D.CostoPorPieza AS [COSTO POR PIEZA],"
    sqlDet = sqlDet & "D.CosteOdoo AS [COSTO ODOO],"
    sqlDet = sqlDet & "D.DiferenciaCoste AS [DIFERENCIA COSTO],"
    sqlDet = sqlDet & "D.DiferenciaCostePct AS [DIFERENCIA COSTO PORCENTAJE],"
    sqlDet = sqlDet & "D.AlertaDiferenciaCoste AS [ALERTA DIFERENCIA COSTO],"
    sqlDet = sqlDet & "D.FechaAlta AS [FECHA CAPTURA LINEA] "
    sqlDet = sqlDet & "FROM SICOT_TICKET_DETALLE AS D "
    sqlDet = sqlDet & "WHERE D.IdTicket=" & idTicket & " "
    sqlDet = sqlDet & "ORDER BY D.Renglon,D.IdDetalle;"

    Set rsEnc = db.OpenRecordset(sqlEnc)
    Set rsDet = db.OpenRecordset(sqlDet)

    Dim xl As Object
    Dim wb As Object
    Dim wsEnc As Object
    Dim wsDet As Object

    Set xl = CreateObject("Excel.Application")
    Set wb = xl.Workbooks.Add

    ' Dejar exactamente dos hojas.
    Do While wb.Worksheets.Count < 2
        wb.Worksheets.Add
    Loop

    Do While wb.Worksheets.Count > 2
        wb.Worksheets(wb.Worksheets.Count).Delete
    Loop

    Set wsEnc = wb.Worksheets(1)
    Set wsDet = wb.Worksheets(2)

    wsEnc.Name = "Encabezado Ticket"
    wsDet.Name = "Detalle Productos"

    SICOT_09_EscribirRecordsetExcel wsEnc, rsEnc
    SICOT_09_EscribirRecordsetExcel wsDet, rsDet

    SICOT_09_FormatoHojaEncabezado wsEnc
    SICOT_09_FormatoHojaDetalle wsDet

    xl.DisplayAlerts = False
    wb.SaveAs archivo, 51
    xl.DisplayAlerts = True

    wb.Close True
    xl.Quit

    rsEnc.Close
    rsDet.Close

    Set rsEnc = Nothing
    Set rsDet = Nothing
    Set db = Nothing
    Set wsEnc = Nothing
    Set wsDet = Nothing
    Set wb = Nothing
    Set xl = Nothing

    MsgBox "Detalle del ticket exportado correctamente." & vbCrLf & vbCrLf & _
           "El archivo contiene:" & vbCrLf & _
           "- Encabezado completo del ticket" & vbCrLf & _
           "- Todos los productos capturados" & vbCrLf & _
           "- Presentacion / caja / paquete" & vbCrLf & _
           "- Piezas por presentacion y total de piezas" & vbCrLf & _
           "- Costo por presentacion y costo por pieza" & vbCrLf & _
           "- IEPS, costos Odoo y diferencias" & vbCrLf & _
           "- Nuevos productos y cambios de codigo" & vbCrLf & vbCrLf & _
           archivo, vbInformation, "SICOT"

    SICOT_09_ExportarDetalleExcel = True
    Exit Function

EH:
    Dim nErr As Long
    Dim dErr As String

    nErr = Err.Number
    dErr = Err.Description

    On Error Resume Next
    If Not rsEnc Is Nothing Then rsEnc.Close
    If Not rsDet Is Nothing Then rsDet.Close
    If Not wb Is Nothing Then wb.Close False
    If Not xl Is Nothing Then xl.Quit

    Set rsEnc = Nothing
    Set rsDet = Nothing
    Set db = Nothing
    Set wsEnc = Nothing
    Set wsDet = Nothing
    Set wb = Nothing
    Set xl = Nothing
    On Error GoTo 0

    MsgBox "No fue posible exportar el detalle del ticket." & vbCrLf & _
           "Error " & nErr & ": " & dErr, _
           vbCritical, "SICOT"
End Function

Private Sub SICOT_09_EscribirRecordsetExcel(ByVal ws As Object, _
                                             ByVal rs As Object)
    On Error GoTo EH

    Dim i As Long
    Dim col As Long
    Dim fila As Long

    col = 1

    For i = 0 To rs.Fields.Count - 1
        ws.Cells(1, col).Value = rs.Fields(i).Name
        col = col + 1
    Next i

    fila = 2

    Do While Not rs.EOF
        col = 1

        For i = 0 To rs.Fields.Count - 1

            Dim nombreCampo As String
            nombreCampo = UCase$(Trim$(rs.Fields(i).Name))

            If nombreCampo = "CODIGO ORIGINAL" Or _
               nombreCampo = "CODIGO ACTUAL" Then

                ' Los codigos de barras siempre se escriben como TEXTO.
                ws.Cells(fila, col).NumberFormat = "@"

                If IsNull(rs.Fields(i).Value) Then
                    ws.Cells(fila, col).Value = ""
                Else
                    ws.Cells(fila, col).Value = CStr(rs.Fields(i).Value)
                End If

            Else
                If IsNull(rs.Fields(i).Value) Then
                    ws.Cells(fila, col).Value = ""
                Else
                    ws.Cells(fila, col).Value = rs.Fields(i).Value
                End If
            End If

            col = col + 1
        Next i

        fila = fila + 1
        rs.MoveNext
    Loop

    Exit Sub

EH:
    Err.Raise Err.Number, "SICOT_09_EscribirRecordsetExcel", Err.Description
End Sub

Private Sub SICOT_09_FormatoHojaEncabezado(ByVal ws As Object)
    On Error Resume Next

    ws.Rows(1).Font.Bold = True
    ws.Rows(1).AutoFilter
    ws.Cells.EntireColumn.AutoFit

    Dim ultimaCol As Long
    Dim i As Long
    Dim titulo As String

    ultimaCol = ws.UsedRange.Columns.Count

    For i = 1 To ultimaCol

        titulo = UCase$(Trim$(CStr(ws.Cells(1, i).Value)))

        Select Case titulo
            Case "TOTAL PAGADO TICKET", _
                 "TOTAL CAPTURADO", _
                 "DIFERENCIA"

                ws.Columns(i).NumberFormat = "$#,##0.00;-$#,##0.00"
        End Select

        If ws.Columns(i).ColumnWidth > 45 Then
            ws.Columns(i).ColumnWidth = 45
        End If
    Next i
End Sub

Private Sub SICOT_09_FormatoHojaDetalle(ByVal ws As Object)
    On Error Resume Next

    ws.Rows(1).Font.Bold = True
    ws.Rows(1).AutoFilter
    ws.Cells.EntireColumn.AutoFit

    Dim ultimaCol As Long
    Dim i As Long
    Dim titulo As String

    ultimaCol = ws.UsedRange.Columns.Count

    For i = 1 To ultimaCol

        titulo = UCase$(Trim$(CStr(ws.Cells(1, i).Value)))

        Select Case titulo
            Case "CODIGO ORIGINAL", _
                 "CODIGO ACTUAL"

                ws.Columns(i).NumberFormat = "@"

            Case "PRECIO VENTA ODOO", _
                 "PRECIO VENTA SUGERIDO", _
                 "IMPORTE PAGADO PRODUCTO", _
                 "IMPORTE IEPS", _
                 "IMPORTE CON IEPS", _
                 "COSTO POR CAJA PAQUETE PRESENTACION", _
                 "COSTO POR PIEZA", _
                 "COSTO ODOO", _
                 "DIFERENCIA COSTO"

                ws.Columns(i).NumberFormat = "$#,##0.00;-$#,##0.00"

            Case "TASA IEPS", _
                 "DIFERENCIA COSTO PORCENTAJE"

                ws.Columns(i).NumberFormat = "0.00%"
        End Select

        If ws.Columns(i).ColumnWidth > 45 Then
            ws.Columns(i).ColumnWidth = 45
        End If
    Next i
End Sub

Private Function SICOT_09_NombreArchivoSeguro(ByVal texto As String) As String

    Dim s As String
    s = Trim$(texto)

    s = Replace(s, "\", "-")
    s = Replace(s, "/", "-")
    s = Replace(s, ":", "-")
    s = Replace(s, "*", "-")
    s = Replace(s, "?", "-")
    s = Replace(s, """", "-")
    s = Replace(s, "<", "-")
    s = Replace(s, ">", "-")
    s = Replace(s, "|", "-")

    SICOT_09_NombreArchivoSeguro = s
End Function

' ==============================================================================
' REGRESAR
' ==============================================================================
Public Function SICOT_09_Regresar() As Boolean
    On Error Resume Next

    ' Cerrar primero cualquier ventana de detalle que pudiera seguir abierta.
    If SICOT_09_FormCargado(F_DET) Then
        DoCmd.Close acForm, F_DET, acSaveNo
    End If

    If SICOT_09_FormCargado(F_MAIN) Then
        DoCmd.Close acForm, F_MAIN, acSaveNo
    End If

    If SICOT_09_ExisteFormulario("frmSICOT_MenuPrincipal") Then
        DoCmd.OpenForm "frmSICOT_MenuPrincipal", acNormal
    End If

    SICOT_09_Regresar = True
End Function

' ==============================================================================
' HELPERS VISUALES
' ==============================================================================
Private Sub SICOT_09_InfoCard(ByVal frm As Form, _
                              ByVal nombre As String, _
                              ByVal titulo As String, _
                              ByVal campo As String, _
                              ByVal L As Long, _
                              ByVal T As Long, _
                              ByVal W As Long, _
                              ByVal H As Long, _
                              ByVal accent As Long)

    SICOT_09_Box frm, "bx_" & nombre, L, T, W, H, _
                 RGB(255, 255, 255), RGB(214, 220, 226)

    SICOT_09_Box frm, "acc_" & nombre, L, T, 130, H, _
                 accent, accent

    SICOT_09_Label frm, "lbl_" & nombre, titulo, _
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

Private Sub SICOT_09_CampoDetalle(ByVal frm As Form, _
                                  ByVal titulo As String, _
                                  ByVal campo As String, _
                                  ByVal L As Long, _
                                  ByVal T As Long, _
                                  ByVal W As Long)

    SICOT_09_Label frm, "lbl_" & campo, titulo, _
                   L, T, W, 230, 8, C_MUTED, True, 1

    SICOT_09_Text frm, campo, L, T + 270, W, 410, True
End Sub

Private Sub SICOT_09_Bound(ByVal frm As Form, _
                           ByVal nombre As String, _
                           ByVal campo As String, _
                           ByVal L As Long, _
                           ByVal T As Long, _
                           ByVal W As Long, _
                           ByVal H As Long, _
                           ByVal Formato As String, _
                           ByVal alineacion As Integer)

    Dim c As Control
    Set c = CreateControl(frm.Name, acTextBox, acDetail, , _
                          campo, L, T, W, H)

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

Private Sub SICOT_09_Box(ByVal frm As Form, _
                         ByVal nombre As String, _
                         ByVal L As Long, _
                         ByVal T As Long, _
                         ByVal W As Long, _
                         ByVal H As Long, _
                         ByVal fondo As Long, _
                         ByVal borde As Long)

    Dim c As Control
    Set c = CreateControl(frm.Name, acRectangle, acDetail, , , _
                          L, T, W, H)

    With c
        .Name = nombre
        .BackStyle = 1
        .BackColor = fondo
        .BorderColor = borde
        .BorderWidth = 1
        .SpecialEffect = 0
    End With
End Sub

Private Sub SICOT_09_Label(ByVal frm As Form, _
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
    Set c = CreateControl(frm.Name, acLabel, acDetail, , , _
                          L, T, W, H)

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

Private Sub SICOT_09_Text(ByVal frm As Form, _
                          ByVal nombre As String, _
                          ByVal L As Long, _
                          ByVal T As Long, _
                          ByVal W As Long, _
                          ByVal H As Long, _
                          ByVal bloqueado As Boolean)

    Dim c As Control
    Set c = CreateControl(frm.Name, acTextBox, acDetail, , , _
                          L, T, W, H)

    With c
        .Name = nombre
        .FontName = "Segoe UI"
        .FontSize = 9
        .BackColor = IIf(bloqueado, _
                         RGB(240, 243, 246), RGB(255, 255, 255))
        .ForeColor = C_TEXT
        .BorderColor = RGB(192, 200, 208)
        .SpecialEffect = 0
        .Locked = bloqueado
        .TabStop = Not bloqueado
    End With
End Sub

Private Sub SICOT_09_Button(ByVal frm As Form, _
                            ByVal nombre As String, _
                            ByVal texto As String, _
                            ByVal L As Long, _
                            ByVal T As Long, _
                            ByVal W As Long, _
                            ByVal H As Long, _
                            ByVal fondo As Long, _
                            ByVal colorTexto As Long, _
                            ByVal evento As String)

    SICOT_09_Box frm, "bg_" & nombre, L, T, W, H, fondo, fondo

    SICOT_09_Label frm, "tx_" & nombre, texto, _
                   L + 60, T + 120, W - 120, H - 160, _
                   9, colorTexto, True, 2

    Dim c As Control
    Set c = CreateControl(frm.Name, acCommandButton, acDetail, , , _
                          L, T, W, H)

    With c
        .Name = nombre
        .Caption = ""
        .Transparent = True
        .OnClick = evento
        .TabStop = True
    End With
End Sub

Private Sub SICOT_09_FormatoMoneda(ByVal frm As Form, _
                                   ByVal nombre As String)
    On Error Resume Next

    With frm.Controls(nombre)
        .Format = "$#,##0.00;-$#,##0.00"
        .DecimalPlaces = 2
    End With
End Sub

Private Sub SICOT_09_GuardarRenombrar(ByVal frm As Form, _
                                      ByVal nombreFinal As String)

    DoCmd.Save acForm, frm.Name

    Dim tmp As String
    tmp = frm.Name

    DoCmd.Close acForm, tmp, acSaveYes
    DoCmd.Rename nombreFinal, acForm, tmp
End Sub

' ==============================================================================
' HELPERS
' ==============================================================================
Private Sub SICOT_09_EliminarFormulario(ByVal nombre As String)
    On Error Resume Next

    DoCmd.Close acForm, nombre, acSaveNo

    If SICOT_09_ExisteFormulario(nombre) Then
        DoCmd.DeleteObject acForm, nombre
    End If

    On Error GoTo 0
End Sub

Private Function SICOT_09_SQLLike(ByVal texto As String) As String

    Dim s As String
    s = Replace(texto, "'", "''")
    s = Replace(s, "[", "[[]")
    s = Replace(s, "*", "[*]")
    s = Replace(s, "?", "[?]")

    SICOT_09_SQLLike = s
End Function

Private Function SICOT_09_ExisteTabla(ByVal nombreTabla As String) As Boolean
    On Error GoTo NO

    Dim T As Object
    Set T = CurrentDb.TableDefs(nombreTabla)

    SICOT_09_ExisteTabla = True
    Exit Function

NO:
    SICOT_09_ExisteTabla = False
End Function

Private Function SICOT_09_ExisteFormulario(ByVal nombreFormulario As String) As Boolean
    On Error GoTo NO

    Dim ao As AccessObject

    For Each ao In CurrentProject.AllForms
        If StrComp(ao.Name, nombreFormulario, vbTextCompare) = 0 Then
            SICOT_09_ExisteFormulario = True
            Exit Function
        End If
    Next ao

NO:
    SICOT_09_ExisteFormulario = False
End Function

Private Function SICOT_09_FormCargado(ByVal nombreFormulario As String) As Boolean
    On Error GoTo NO

    SICOT_09_FormCargado = _
        CurrentProject.AllForms(nombreFormulario).IsLoaded

    Exit Function

NO:
    SICOT_09_FormCargado = False
End Function