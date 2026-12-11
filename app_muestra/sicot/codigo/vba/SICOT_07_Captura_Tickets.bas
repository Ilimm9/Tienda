Option Compare Database
Option Explicit

' ==============================================================================
' SICOT - SISTEMA DE CAPTURA DE TICKETS Y CONTROL DE COMPRAS
' MODULO 07 - CAPTURA DINAMICA DE TICKETS
'
' EJECUTAR UNA SOLA VEZ:
'   SICOT_07_Instalar_CapturaTickets
'
' CREA:
'   frmSICOT_CapturaTicket
'
' FUNCIONES:
'   - Fecha automatica
'   - Folio automatico
'   - Proveedor desde Categoria de Punto de venta de Odoo
'   - Adjuntar ticket PDF / imagen
'   - Importe total pagado del ticket
'   - Busqueda por codigo
'   - Busqueda por nombre
'   - Nuevo producto
'   - Cambio de codigo de barras
'   - Cantidad + presentacion = total piezas
'   - IEPS 8%
'   - Costo por presentacion SIEMPRE visible
'   - Costo por pieza SIEMPRE visible
'   - Coste Odoo y diferencia
'   - Agregar / editar / eliminar linea
'   - Guardar avance
'   - Finalizar solo si Diferencia = 0
'
' REGLA DE VELOCIDAD:
'   La captura esta pensada para trabajar con Enter y seleccion.
' ==============================================================================

Private Const F_CAP As String = "frmSICOT_CapturaTicket"
Private Const F_SURTIDA As String = "frmSICOT_CajaSurtida"
Private Const F_SURTIDA_LISTA As String = "frmSICOT_CajaSurtida_Lista"
Private Const T_SURTIDA As String = "SICOT_TMP_CAJA_SURTIDA"

Private Const M_CODIGO As String = "CODIGO"
Private Const M_NOMBRE As String = "NOMBRE"
Private Const M_NUEVO As String = "NUEVO"

Private Const C_NAVY As Long = 5386245
Private Const C_BLUE As Long = 13064704
Private Const C_GREEN As Long = 5219128
Private Const C_PURPLE As Long = 10040217
Private Const C_RED As Long = 3421236
Private Const C_AMBER As Long = 42495
Private Const C_WHITE As Long = 16777215
Private Const C_TEXT As Long = 2500134
Private Const C_MUTED As Long = 6974058
Private Const C_SLATE As Long = 7500402

' ==============================================================================
' INSTALADOR
' ==============================================================================
Public Sub SICOT_07_Instalar_CapturaTickets_V22()
    SICOT_07_Instalar_CapturaTickets
End Sub

Public Sub SICOT_07_Instalar_CapturaTickets_V21()
    SICOT_07_Instalar_CapturaTickets
End Sub

Public Sub SICOT_07_Instalar_CapturaTickets_V20()
    SICOT_07_Instalar_CapturaTickets
End Sub

Public Sub SICOT_07_Instalar_CapturaTickets_V19()
    SICOT_07_Instalar_CapturaTickets
End Sub

Public Sub SICOT_07_Instalar_CapturaTickets_V10()
    SICOT_07_Instalar_CapturaTickets
End Sub

Public Sub SICOT_07_Instalar_CapturaTickets_V9()
    ' Instalador identificable de esta version.
    ' Permite confirmar que Access ejecuta el modulo nuevo.
    SICOT_07_Instalar_CapturaTickets
End Sub

Public Sub SICOT_07_Instalar_CapturaTickets()
    On Error GoTo EH

    If Not SICOT_07_ExisteTabla("SICOT_TICKETS") Then
        MsgBox "Primero instale SICOT_02_Estructura_Base_Datos.", vbExclamation, "SICOT"
        Exit Sub
    End If

    If DCount("*", "SICOT_PRODUCTOS_ODOO") = 0 Then
        MsgBox "Primero cargue una base Odoo vigente.", vbExclamation, "SICOT"
        Exit Sub
    End If

    If DCount("*", "SICOT_PRESENTACIONES", "Activo=True") = 0 Then
        MsgBox "Primero cargue el Catalogo de Presentaciones.", vbExclamation, "SICOT"
        Exit Sub
    End If

    Application.Echo False
    DoCmd.SetWarnings False

    SICOT_07_AsegurarTablaCajaSurtida
    SICOT_07_AsegurarCampoBonificacion

    On Error Resume Next
    DoCmd.Close acForm, F_SURTIDA, acSaveNo
    DoCmd.Close acForm, F_SURTIDA_LISTA, acSaveNo

    If SICOT_07_ExisteFormulario(F_SURTIDA) Then
        DoCmd.DeleteObject acForm, F_SURTIDA
    End If

    If SICOT_07_ExisteFormulario(F_SURTIDA_LISTA) Then
        DoCmd.DeleteObject acForm, F_SURTIDA_LISTA
    End If
    On Error GoTo EH

    SICOT_07_CrearFormularioCajaSurtidaLista
    SICOT_07_CrearFormularioCajaSurtida

    If SICOT_07_ExisteFormulario(F_CAP) Then
        On Error Resume Next
        DoCmd.Close acForm, F_CAP, acSaveNo
        On Error GoTo EH
        DoCmd.DeleteObject acForm, F_CAP
    End If

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "SICOT - Captura de Ticket"
        .RecordSelectors = False
        .NavigationButtons = False
        .DividingLines = False
        .ScrollBars = 0
        .AutoCenter = True
        .AutoResize = True
        .PopUp = False
        .Modal = False
        .BorderStyle = 1
        .Width = 22200
        .Section(acDetail).Height = 14050
        .Section(acDetail).BackColor = RGB(248, 250, 252)
        .OnLoad = "=SICOT_07_AlCargar()"
    End With

    SICOT_07_CrearCabecera frm
    SICOT_07_CrearDatosTicket frm
    SICOT_07_CrearBusqueda frm
    SICOT_07_CrearCompra frm
    SICOT_07_CrearNuevoProducto frm
    SICOT_07_CrearDetalle frm
    SICOT_07_CrearOcultos frm
    SICOT_07_CrearPie frm

    DoCmd.Save acForm, frm.Name

    Dim temp As String
    temp = frm.Name

    DoCmd.Close acForm, temp, acSaveYes
    DoCmd.Rename F_CAP, acForm, temp

    DoCmd.OpenForm F_CAP, acNormal
    SICOT_07_Inicializar

SALIR:
    DoCmd.SetWarnings True
    Application.Echo True
    Exit Sub

EH:
    DoCmd.SetWarnings True
    Application.Echo True
    MsgBox "No fue posible instalar Captura de Tickets." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Sub

' ==============================================================================
' CONSTRUCCION VISUAL
' ==============================================================================
Private Sub SICOT_07_CrearCabecera(ByVal frm As Form)

    SICOT_07_Box frm, "bxHeader", 0, 0, 22200, 1320, _
                 RGB(5, 48, 82), RGB(5, 48, 82)

    SICOT_07_Label frm, "lblTitulo", "CAPTURA DE TICKET", _
                   420, 260, 5000, 520, 20, C_WHITE, True, 1

    SICOT_07_Label frm, "lblSub", _
                   "Captura rapida de compras y validacion contra Odoo", _
                   420, 820, 7000, 320, 10, C_WHITE, False, 1

    SICOT_07_Button frm, "cmdGuardarAvance", "GUARDAR AVANCE", _
                    15800, 310, 2100, 560, _
                    RGB(70, 91, 112), C_WHITE, _
                    "=SICOT_07_GuardarAvance()"

    SICOT_07_Button frm, "cmdNuevoTicket", "NUEVO TICKET", _
                    18100, 310, 1900, 560, _
                    RGB(31, 103, 183), C_WHITE, _
                    "=SICOT_07_NuevoTicket()"

    SICOT_07_Button frm, "cmdRegresar", "REGRESAR", _
                    20200, 310, 1500, 560, _
                    RGB(255, 255, 255), RGB(5, 48, 82), _
                    "=SICOT_07_Regresar()"
End Sub

Private Sub SICOT_07_CrearDatosTicket(ByVal frm As Form)

    SICOT_07_Box frm, "bxTicket", 420, 1530, 21350, 1900, _
                 RGB(255, 255, 255), RGB(207, 214, 221)

    SICOT_07_Box frm, "bxTicketHead", 420, 1530, 21350, 500, _
                 RGB(31, 103, 183), RGB(31, 103, 183)

    SICOT_07_Label frm, "lblTicketHead", "DATOS DEL TICKET", _
                   680, 1650, 3000, 280, 11, C_WHITE, True, 1

    SICOT_07_Label frm, "lblFolio", "FOLIO", _
                   680, 2240, 700, 240, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtFolio", _
                     680, 2520, 2100, 420, True, ""

    SICOT_07_Label frm, "lblFecha", "FECHA", _
                   2980, 2240, 700, 240, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtFecha", _
                     2980, 2520, 1700, 420, True, ""

    SICOT_07_Label frm, "lblProveedor", "PROVEEDOR", _
                   4880, 2240, 1500, 240, 8, C_MUTED, True, 1

    SICOT_07_ComboProveedor frm, 4880, 2520, 5100, 420

    SICOT_07_Label frm, "lblTotalTicket", "TOTAL PAGADO", _
                   10200, 2240, 1600, 240, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtTotalTicket", _
                     10200, 2520, 1800, 420, False, _
                     "=SICOT_07_EncabezadoActualizado()"
    SICOT_07_FormatoMoneda frm, "txtTotalTicket"

    SICOT_07_Label frm, "lblComprobante", "COMPROBANTE", _
                   12250, 2240, 1600, 240, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtRutaComprobante", _
                     12250, 2520, 5100, 420, True, ""

    SICOT_07_Button frm, "cmdAdjuntar", "ADJUNTAR", _
                    17600, 2510, 1300, 440, _
                    RGB(102, 67, 148), C_WHITE, _
                    "=SICOT_07_AdjuntarComprobante()"

    SICOT_07_Button frm, "cmdVer", "VER", _
                    19050, 2510, 950, 440, _
                    RGB(70, 91, 112), C_WHITE, _
                    "=SICOT_07_VerComprobante()"

    SICOT_07_Label frm, "lblEstadoTicket", "Estado: EN CAPTURA", _
                   680, 3120, 3300, 260, 9, C_BLUE, True, 1
End Sub

Private Sub SICOT_07_CrearBusqueda(ByVal frm As Form)

    SICOT_07_Box frm, "bxBusqueda", 420, 3680, 10400, 4820, _
                 RGB(255, 255, 255), RGB(207, 214, 221)

    SICOT_07_Box frm, "bxBusquedaHead", 420, 3680, 10400, 500, _
                 RGB(39, 128, 79), RGB(39, 128, 79)

    SICOT_07_Label frm, "lblBusquedaHead", "BUSQUEDA DE PRODUCTO", _
                   680, 3800, 3600, 280, 11, C_WHITE, True, 1

    SICOT_07_Button frm, "cmdCodigo", "POR CODIGO", _
                    680, 4360, 1600, 480, _
                    RGB(31, 103, 183), C_WHITE, _
                    "=SICOT_07_CambiarModo(""CODIGO"")"

    SICOT_07_Button frm, "cmdNombre", "POR NOMBRE", _
                    2450, 4360, 1600, 480, _
                    RGB(70, 91, 112), C_WHITE, _
                    "=SICOT_07_CambiarModo(""NOMBRE"")"

    SICOT_07_Button frm, "cmdNuevo", "NUEVO PRODUCTO", _
                    4220, 4360, 2050, 480, _
                    RGB(102, 67, 148), C_WHITE, _
                    "=SICOT_07_CambiarModo(""NUEVO"")"

    SICOT_07_Label frm, "lblBuscar", "ESCANEAR / BUSCAR", _
                   680, 5080, 3400, 240, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtBuscarProducto", _
                     680, 5350, 5200, 440, False, _
                     "=SICOT_07_BuscarProducto()"

    SICOT_07_Button frm, "cmdBuscar", "BUSCAR", _
                    6070, 5340, 1300, 450, _
                    RGB(39, 128, 79), C_WHITE, _
                    "=SICOT_07_BuscarProducto()"

    Dim lst As Control
    Set lst = CreateControl(frm.Name, acListBox, acDetail, , , _
                            680, 5950, 9050, 1650)

    With lst
        .Name = "lstResultados"
        .RowSourceType = "Table/Query"
        .ColumnCount = 5
        .BoundColumn = 1
        .ColumnHeads = True
        .ColumnWidths = "0;1500;4300;1200;1200"
        .FontName = "Segoe UI"
        .FontSize = 9
        .BorderColor = RGB(205, 212, 219)
        .BackColor = RGB(255, 255, 255)
        .ForeColor = C_TEXT
        .OnClick = "=SICOT_07_SeleccionarResultado()"
        .OnDblClick = "=SICOT_07_SeleccionarResultado()"
    End With

    SICOT_07_Label frm, "lblCodigoSel", "CODIGO", _
                   680, 7630, 900, 220, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtCodigoProducto", _
                     680, 7890, 3000, 410, True, ""

    SICOT_07_Label frm, "lblNombreSel", "PRODUCTO", _
                   3900, 7630, 900, 220, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtNombreProducto", _
                     3900, 7890, 4930, 410, True, ""

    SICOT_07_Box frm, "bxCambioCodigo", 680, 8330, 9050, 560, _
                 RGB(255, 249, 231), RGB(235, 184, 72)

    SICOT_07_Check frm, "chkCambioCodigo", "CAMBIO DE CODIGO DE BARRAS", _
                   900, 8440, 3300, 330, _
                   "=SICOT_07_ToggleCambioCodigo()"

    SICOT_07_Label frm, "lblNuevoCodigoTit", "NUEVO CODIGO", _
                   4520, 8400, 1300, 220, 8, C_AMBER, True, 1

    SICOT_07_TextBox frm, "txtNuevoCodigo", _
                     5850, 8380, 3300, 410, False, ""
End Sub

Private Sub SICOT_07_CrearCompra(ByVal frm As Form)

    SICOT_07_Box frm, "bxCompra", 11050, 3680, 10720, 4820, _
                 RGB(255, 255, 255), RGB(207, 214, 221)

    SICOT_07_Box frm, "bxCompraHead", 11050, 3680, 10720, 500, _
                 RGB(70, 91, 112), RGB(70, 91, 112)

    SICOT_07_Label frm, "lblCompraHead", "COMPRA Y COSTOS", _
                   11310, 3800, 3200, 280, 11, C_WHITE, True, 1

    SICOT_07_Label frm, "lblCantidad", "CANTIDAD COMPRADA", _
                   11310, 4420, 2000, 240, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtCantidad", _
                     11310, 4700, 1700, 430, False, _
                     "=SICOT_07_RecalcularLinea()"

    SICOT_07_Label frm, "lblPresentacion", "PRESENTACION", _
                   13250, 4420, 1500, 240, 8, C_MUTED, True, 1

    SICOT_07_ComboPresentacion frm, 13250, 4700, 2800, 430

    SICOT_07_Label frm, "lblPiezas", "TOTAL PIEZAS", _
                   16300, 4420, 1300, 240, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtTotalPiezas", _
                     16300, 4700, 1700, 430, True, ""

    SICOT_07_Label frm, "lblImporte", "IMPORTE PAGADO PRODUCTO", _
                   11310, 5430, 2400, 240, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtImporteBase", _
                     11310, 5710, 2000, 430, False, _
                     "=SICOT_07_RecalcularLinea()"
    SICOT_07_FormatoMoneda frm, "txtImporteBase"

    SICOT_07_Check frm, "chkIEPS", "Agregar IEPS 8%", _
                   13550, 5740, 2000, 330, _
                   "=SICOT_07_RecalcularLinea()"

    SICOT_07_Label frm, "lblImporteIEPS", "IMPORTE CON IEPS", _
                   15800, 5430, 1800, 240, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtImporteConIEPS", _
                     15800, 5710, 2200, 430, True, ""
    SICOT_07_FormatoMoneda frm, "txtImporteConIEPS"

    ' Mercancia gratis / bonificacion:
    ' se captura como linea normal, pero con importe $0.00 y sin afectar costos.
    SICOT_07_Check frm, "chkBonificacion", "MERCANCIA GRATIS / BONIFICACION", _
                   11310, 6160, 3900, 330, _
                   "=SICOT_07_ToggleBonificacion()"

    ' Caja surtida / varias variantes
    SICOT_07_Box frm, "bxCajaSurtida", 18250, 4320, 3000, 850, _
                 RGB(255, 249, 231), RGB(235, 184, 72)

    SICOT_07_Check frm, "chkCajaSurtida", "CAJA SURTIDA", _
                   18450, 4420, 2200, 330, _
                   "=SICOT_07_ToggleCajaSurtida()"

    SICOT_07_Button frm, "cmdDistribuirSurtida", "DISTRIBUIR SABORES", _
                    18450, 4780, 2450, 360, _
                    RGB(216, 144, 0), C_WHITE, _
                    "=SICOT_07_AbrirCajaSurtida()"

    SICOT_07_Label frm, "lblPV", "PRECIO VENTA ODOO", _
                   18300, 5430, 1800, 240, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtPrecioVentaOdoo", _
                     18300, 5710, 1800, 430, True, ""
    SICOT_07_FormatoMoneda frm, "txtPrecioVentaOdoo"

    SICOT_07_Box frm, "bxCostoPres", 11310, 6470, 3900, 1120, _
                 RGB(244, 250, 246), RGB(39, 128, 79)

    SICOT_07_Label frm, "lblCostoPres", "COSTO POR PRESENTACION", _
                   11550, 6650, 3200, 250, 9, C_GREEN, True, 1

    SICOT_07_TextBoxGrande frm, "txtCostoPresentacion", _
                          11550, 6990, 3300, 450, C_GREEN

    SICOT_07_Box frm, "bxCostoPieza", 15450, 6470, 3900, 1120, _
                 RGB(246, 248, 252), RGB(31, 103, 183)

    SICOT_07_Label frm, "lblCostoPieza", "COSTO POR PIEZA", _
                   15690, 6650, 3000, 250, 9, C_BLUE, True, 1

    SICOT_07_TextBoxGrande frm, "txtCostoPieza", _
                          15690, 6990, 3300, 450, C_BLUE

    ' Comparacion directa y visible contra Odoo
    ' El costo nuevo por pieza ya se muestra arriba en grande,
    ' por eso aqui solo se muestra COSTO ODOO y DIFERENCIA.
    SICOT_07_Box frm, "bxComparacion", 11310, 7770, 7560, 720, _
                 RGB(255, 249, 231), RGB(235, 184, 72)

    SICOT_07_Label frm, "lblCompOdoo", "COSTO ODOO", _
                   11600, 7870, 1500, 220, 9, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtCompOdoo", _
                     11600, 8130, 2100, 330, True, ""
    SICOT_07_FormatoMoneda frm, "txtCompOdoo"
    frm!txtCompOdoo.TextAlign = 3

    SICOT_07_Label frm, "lblDif", "DIFERENCIA", _
                   14250, 7870, 2300, 220, 9, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtDiferenciaCosto", _
                     14250, 8130, 2400, 330, True, ""
    SICOT_07_FormatoMoneda frm, "txtDiferenciaCosto"

    SICOT_07_Label frm, "lblAlertaCosto", "", _
                   16900, 7860, 4100, 560, 8, C_RED, True, 1

    SICOT_07_Button frm, "cmdAgregar", "AGREGAR PRODUCTO", _
                    18850, 8490, 2450, 520, _
                    RGB(39, 128, 79), C_WHITE, _
                    "=SICOT_07_AgregarOModificarLinea()"
End Sub

Private Sub SICOT_07_CrearNuevoProducto(ByVal frm As Form)

    ' ==================================================================
    ' PANEL NUEVO PRODUCTO
    ' IMPORTANTE: TODO este bloque vive DENTRO de BUSQUEDA DE PRODUCTO.
    ' No utiliza ningun espacio entre Busqueda y Productos del Ticket.
    ' ==================================================================

    SICOT_07_Box frm, "bxNuevo", 650, 4860, 9700, 3480, _
                 RGB(252, 249, 255), RGB(184, 162, 208)

    SICOT_07_Label frm, "lblNuevoTit", "DATOS DEL NUEVO PRODUCTO", _
                   900, 5050, 3500, 300, 11, C_PURPLE, True, 1

    SICOT_07_Label frm, "lblNuevoAyuda", _
                   "El nombre final se forma con Nombre + Sabor/Variante + Gramaje/ml/piezas.", _
                   900, 5410, 8300, 260, 9, C_MUTED, False, 1

    ' Fila 1
    SICOT_07_Label frm, "lblNuevoNombre", "NOMBRE DEL PRODUCTO", _
                   900, 5800, 2100, 230, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtNuevoNombre", _
                     900, 6070, 4050, 440, False, _
                     "=SICOT_07_ArmarNombreNuevo()"

    SICOT_07_Label frm, "lblNuevoSabor", "SABOR / VARIANTE", _
                   5200, 5800, 1800, 230, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtNuevoSabor", _
                     5200, 6070, 4300, 440, False, _
                     "=SICOT_07_ArmarNombreNuevo()"

    ' Fila 2
    SICOT_07_Label frm, "lblNuevoContenido", "GRAMAJE / ML / PIEZAS", _
                   900, 6700, 2200, 230, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtNuevoContenido", _
                     900, 6970, 2500, 440, False, _
                     "=SICOT_07_ArmarNombreNuevo()"

    SICOT_07_Label frm, "lblPVNuevo", "PRECIO VENTA SUGERIDO", _
                   3650, 6700, 2100, 230, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtPrecioSugerido", _
                     3650, 6970, 2300, 440, False, ""
    SICOT_07_FormatoMoneda frm, "txtPrecioSugerido"

    SICOT_07_Label frm, "lblCodNuevo", "CODIGO DE BARRAS", _
                   6200, 6700, 1800, 230, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtCodigoNuevoProducto", _
                     6200, 6970, 3300, 440, False, _
                     "=SICOT_07_ArmarNombreNuevo()"

    ' Vista previa
    SICOT_07_Label frm, "lblNombreCompletoNuevo", _
                   "NOMBRE COMPLETO QUE SE GUARDARA", _
                   900, 7580, 3200, 230, 8, C_PURPLE, True, 1

    SICOT_07_TextBox frm, "txtNombreCompletoNuevo", _
                     900, 7850, 8600, 430, True, ""

End Sub

Private Sub SICOT_07_CrearDetalle(ByVal frm As Form)

    SICOT_07_Box frm, "bxDetalle", 420, 9680, 21350, 3850, _
                 RGB(255, 255, 255), RGB(207, 214, 221)

    SICOT_07_Box frm, "bxDetalleHead", 420, 9680, 21350, 500, _
                 RGB(180, 43, 48), RGB(180, 43, 48)

    SICOT_07_Label frm, "lblDetalleHead", "PRODUCTOS DEL TICKET", _
                   680, 9800, 3300, 280, 11, C_WHITE, True, 1

    Dim lst As Control
    Set lst = CreateControl(frm.Name, acListBox, acDetail, , , _
                            680, 10350, 14900, 2600)

    With lst
        .Name = "lstDetalle"
        .RowSourceType = "Table/Query"
        .ColumnCount = 9
        .BoundColumn = 1
        .ColumnHeads = True
        .ColumnWidths = "0;4100;850;1750;850;1300;1600;1300;1300"
        .FontName = "Segoe UI"
        .FontSize = 8
        .BorderColor = RGB(205, 212, 219)
        .BackColor = RGB(255, 255, 255)
        .ForeColor = C_TEXT
        .OnDblClick = "=SICOT_07_EditarLinea()"
    End With

    SICOT_07_Button frm, "cmdEditarLinea", "EDITAR", _
                    15900, 10350, 1200, 450, _
                    RGB(31, 103, 183), C_WHITE, _
                    "=SICOT_07_EditarLinea()"

    SICOT_07_Button frm, "cmdEliminarLinea", "ELIMINAR", _
                    17250, 10350, 1300, 450, _
                    RGB(180, 43, 48), C_WHITE, _
                    "=SICOT_07_EliminarLinea()"

    SICOT_07_Label frm, "lblResumen1", "PRODUCTOS", _
                   15900, 11050, 1000, 210, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtResumenProductos", _
                     15900, 11300, 1100, 380, True, ""

    SICOT_07_Label frm, "lblResumen2", "TOTAL CAPTURADO", _
                   17250, 11050, 1500, 210, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtResumenCapturado", _
                     17250, 11300, 1500, 380, True, ""
    SICOT_07_FormatoMoneda frm, "txtResumenCapturado"

    SICOT_07_Label frm, "lblResumen3", "DIFERENCIA", _
                   19000, 11050, 1100, 210, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtResumenDiferencia", _
                     19000, 11300, 1300, 380, True, ""
    SICOT_07_FormatoMoneda frm, "txtResumenDiferencia"

    SICOT_07_Button frm, "cmdFinalizar", "REGISTRAR TICKET", _
                    19000, 11850, 2300, 520, _
                    RGB(39, 128, 79), C_WHITE, _
                    "=SICOT_07_FinalizarTicket()"
End Sub

Private Sub SICOT_07_CrearOcultos(ByVal frm As Form)

    SICOT_07_Hidden frm, "txtIdTicket"
    SICOT_07_Hidden frm, "txtIdDetalle"
    SICOT_07_Hidden frm, "txtIdProductoOdoo"
    SICOT_07_Hidden frm, "txtModo"
    SICOT_07_Hidden frm, "txtCosteOdoo"
End Sub

Private Sub SICOT_07_CrearPie(ByVal frm As Form)

    SICOT_07_Box frm, "bxPie", 0, 13500, 22200, 550, _
                 RGB(241, 244, 247), RGB(216, 222, 228)

    SICOT_07_Label frm, "lblPie", _
                   "SICOT | Costo por presentacion y costo por pieza siempre visibles | V19", _
                   420, 13650, 10000, 240, 9, C_MUTED, False, 1
End Sub

' ==============================================================================
' INICIO
' ==============================================================================
Public Function SICOT_07_AlCargar() As Boolean
    On Error Resume Next
    SICOT_07_Inicializar
    SICOT_07_AlCargar = True
End Function

Public Sub SICOT_07_Inicializar()
    On Error GoTo EH

    If Not SICOT_07_FormCargado(F_CAP) Then Exit Sub

    Dim frm As Form
    Set frm = Forms(F_CAP)

    frm!cboProveedor.Requery
    frm!cboPresentacion.Requery

    If Len(Nz(frm!txtFolio, "")) = 0 Then
        frm!txtFolio = SICOT_07_GenerarFolio()
        frm!txtFecha = Date
        frm!lblEstadoTicket.Caption = "Estado: EN CAPTURA"
    End If

    SICOT_07_CambiarModo M_CODIGO
    On Error Resume Next
    frm!cmdDistribuirSurtida.Visible = False
    On Error GoTo 0
    SICOT_07_RefrescarDetalle

    Exit Sub

EH:
    MsgBox Err.Description, vbExclamation, "SICOT"
End Sub

' ==============================================================================
' ENCABEZADO / GUARDADO
' ==============================================================================
Public Function SICOT_07_EncabezadoActualizado() As Boolean
    On Error Resume Next

    If Len(Trim$(Nz(Forms(F_CAP)!cboProveedor, ""))) > 0 Then
        If IsNumeric(Nz(Forms(F_CAP)!txtTotalTicket, "")) Then
            If CCur(Forms(F_CAP)!txtTotalTicket) > 0 Then
                SICOT_07_AsegurarTicket
                SICOT_07_ActualizarTicket
            End If
        End If
    End If

    SICOT_07_EncabezadoActualizado = True
End Function

Public Function SICOT_07_GuardarAvance() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_CAP)

    If Len(Trim$(Nz(frm!cboProveedor, ""))) = 0 Then
        MsgBox "Seleccione el proveedor.", vbExclamation, "SICOT"
        frm!cboProveedor.SetFocus
        Exit Function
    End If

    If Not IsNumeric(Nz(frm!txtTotalTicket, "")) Then
        MsgBox "Capture el total pagado del ticket.", vbExclamation, "SICOT"
        frm!txtTotalTicket.SetFocus
        Exit Function
    End If

    If CCur(frm!txtTotalTicket) <= 0 Then
        MsgBox "El total del ticket debe ser mayor a cero.", vbExclamation, "SICOT"
        frm!txtTotalTicket.SetFocus
        Exit Function
    End If

    SICOT_07_AsegurarTicket
    SICOT_07_ActualizarTicket

    MsgBox "Avance guardado correctamente.", vbInformation, "SICOT"

    SICOT_07_GuardarAvance = True
    Exit Function

EH:
    MsgBox "No fue posible guardar el avance." & vbCrLf & Err.Description, _
           vbCritical, "SICOT"
End Function

Private Sub SICOT_07_AsegurarTicket()

    Dim frm As Form
    Set frm = Forms(F_CAP)

    If CLng(Nz(frm!txtIdTicket, 0)) > 0 Then Exit Sub

    Dim sql As String
    sql = "INSERT INTO SICOT_TICKETS ("
    sql = sql & "FolioSistema, FechaCaptura, Proveedor, "
    sql = sql & "ImporteTotalTicket, TotalProductos, "
    sql = sql & "ImporteCapturadoBase, ImporteCapturadoConIEPS, "
    sql = sql & "DiferenciaTicket, EstadoTicket, "
    sql = sql & "IdCargaOdooUsada, UsuarioCaptura, FechaUltimaModificacion"
    sql = sql & ") VALUES ("

    sql = sql & "'" & SICOT_07_SQL(Nz(frm!txtFolio, "")) & "',"
    sql = sql & "#" & Format(CDate(frm!txtFecha), "mm/dd/yyyy") & "#,"
    sql = sql & "'" & SICOT_07_SQL(Trim$(Nz(frm!cboProveedor, ""))) & "',"
    sql = sql & SICOT_07_NumSQL(CCur(Nz(frm!txtTotalTicket, 0))) & ","
    sql = sql & "0,0,0,"
    sql = sql & SICOT_07_NumSQL(CCur(Nz(frm!txtTotalTicket, 0))) & ","
    sql = sql & "'EN CAPTURA',"
    sql = sql & Nz(DLookup("IdUltimaCargaOdoo", "SICOT_CONFIG"), 0) & ","
    sql = sql & "'ADMINISTRADOR',Now())"

    CurrentDb.Execute sql

    frm!txtIdTicket = Nz(DMax("IdTicket", "SICOT_TICKETS"), 0)

    If CLng(Nz(frm!txtIdTicket, 0)) = 0 Then
        Err.Raise vbObjectError + 700, , "No fue posible generar el ticket."
    End If
End Sub

Private Sub SICOT_07_ActualizarTicket()

    Dim frm As Form
    Set frm = Forms(F_CAP)

    Dim id As Long
    id = CLng(Nz(frm!txtIdTicket, 0))

    If id = 0 Then Exit Sub

    Dim ruta As String
    ruta = Trim$(Nz(frm!txtRutaComprobante, ""))

    Dim sql As String
    sql = "UPDATE SICOT_TICKETS SET "
    sql = sql & "Proveedor='" & SICOT_07_SQL(Trim$(Nz(frm!cboProveedor, ""))) & "',"
    sql = sql & "ImporteTotalTicket=" & SICOT_07_NumSQL(CCur(Nz(frm!txtTotalTicket, 0))) & ","
    sql = sql & "RutaComprobante=" & SICOT_07_SQLNull(ruta) & ","
    sql = sql & "NombreArchivoComprobante=" & SICOT_07_SQLNull(SICOT_07_NombreArchivo(ruta)) & ","
    sql = sql & "TipoArchivoComprobante=" & SICOT_07_SQLNull(SICOT_07_Extension(ruta)) & ","
    sql = sql & "FechaUltimaModificacion=Now() "
    sql = sql & "WHERE IdTicket=" & id

    CurrentDb.Execute sql
    SICOT_07_RecalcularTotales
End Sub

' ==============================================================================
' COMPROBANTE
' ==============================================================================
Public Function SICOT_07_AdjuntarComprobante() As Boolean
    On Error GoTo EH

    Dim fd As Object
    Set fd = Application.FileDialog(3)

    With fd
        .Title = "Seleccione ticket escaneado, imagen o PDF"
        .AllowMultiSelect = False
        .Filters.Clear
        .Filters.Add "Comprobantes", "*.pdf;*.jpg;*.jpeg;*.png;*.bmp"
        .Filters.Add "Todos los archivos", "*.*"

        If .Show <> -1 Then Exit Function

        Forms(F_CAP)!txtRutaComprobante = .SelectedItems(1)
    End With

    SICOT_07_EncabezadoActualizado

    SICOT_07_AdjuntarComprobante = True
    Exit Function

EH:
    MsgBox "No fue posible adjuntar el comprobante." & vbCrLf & Err.Description, _
           vbExclamation, "SICOT"
End Function

Public Function SICOT_07_VerComprobante() As Boolean
    On Error GoTo EH

    Dim ruta As String
    ruta = Trim$(Nz(Forms(F_CAP)!txtRutaComprobante, ""))

    If Len(ruta) = 0 Then
        MsgBox "No hay comprobante adjunto.", vbInformation, "SICOT"
        Exit Function
    End If

    If Len(Dir(ruta)) = 0 Then
        MsgBox "No se encontro el archivo en la ruta guardada.", vbExclamation, "SICOT"
        Exit Function
    End If

    Application.FollowHyperlink ruta

    SICOT_07_VerComprobante = True
    Exit Function

EH:
    MsgBox Err.Description, vbExclamation, "SICOT"
End Function

' ==============================================================================
' MODOS
' ==============================================================================
Public Function SICOT_07_CambiarModo(ByVal modo As String) As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_CAP)

    frm!txtModo = UCase$(modo)
    SICOT_07_LimpiarLinea

    Select Case UCase$(modo)

        Case M_CODIGO
            SICOT_07_MostrarNuevo False

            frm!lblBuscar.Caption = "ESCANEAR / CODIGO DE BARRAS"
            frm!txtBuscarProducto.Visible = True
            frm!cmdBuscar.Visible = True
            frm!lstResultados.Visible = False
            frm!txtBuscarProducto.SetFocus

        Case M_NOMBRE
            SICOT_07_MostrarNuevo False

            frm!lblBuscar.Caption = "ESCRIBA PARTE DEL NOMBRE"
            frm!txtBuscarProducto.Visible = True
            frm!cmdBuscar.Visible = True
            frm!lstResultados.Visible = True
            frm!lstResultados.Enabled = True
            frm!txtBuscarProducto.SetFocus

        Case M_NUEVO
            frm!lblBuscar.Caption = "NUEVO PRODUCTO"

            SICOT_07_MostrarNuevo True

            frm!txtNuevoNombre.Locked = False
            frm!txtNuevoSabor.Locked = False
            frm!txtNuevoContenido.Locked = False
            frm!txtPrecioSugerido.Locked = False
            frm!txtCodigoNuevoProducto.Locked = False

            frm.Repaint
            frm!txtNuevoNombre.SetFocus

    End Select

    SICOT_07_CambiarModo = True
    Exit Function

EH:
    MsgBox Err.Description, vbExclamation, "SICOT"
End Function

Private Sub SICOT_07_MostrarNuevo(ByVal Mostrar As Boolean)

    Dim frm As Form
    Set frm = Forms(F_CAP)

    ' ----- NUEVO PRODUCTO -----
    frm!bxNuevo.Visible = Mostrar
    frm!lblNuevoTit.Visible = Mostrar
    frm!lblNuevoAyuda.Visible = Mostrar
    frm!lblNuevoNombre.Visible = Mostrar
    frm!txtNuevoNombre.Visible = Mostrar
    frm!lblNuevoSabor.Visible = Mostrar
    frm!txtNuevoSabor.Visible = Mostrar
    frm!lblNuevoContenido.Visible = Mostrar
    frm!txtNuevoContenido.Visible = Mostrar
    frm!lblPVNuevo.Visible = Mostrar
    frm!txtPrecioSugerido.Visible = Mostrar
    frm!lblCodNuevo.Visible = Mostrar
    frm!txtCodigoNuevoProducto.Visible = Mostrar
    frm!lblNombreCompletoNuevo.Visible = Mostrar
    frm!txtNombreCompletoNuevo.Visible = Mostrar

    ' ----- BUSQUEDA NORMAL -----
    ' En NUEVO PRODUCTO desaparece por completo.
    frm!lblBuscar.Visible = Not Mostrar
    frm!txtBuscarProducto.Visible = Not Mostrar
    frm!cmdBuscar.Visible = Not Mostrar
    frm!lstResultados.Visible = False

    frm!lblCodigoSel.Visible = Not Mostrar
    frm!txtCodigoProducto.Visible = Not Mostrar
    frm!lblNombreSel.Visible = Not Mostrar
    frm!txtNombreProducto.Visible = Not Mostrar

    frm!bxCambioCodigo.Visible = Not Mostrar
    frm!chkCambioCodigo.Visible = Not Mostrar
    frm!lbl_chkCambioCodigo.Visible = Not Mostrar
    frm!lblNuevoCodigoTit.Visible = Not Mostrar
    frm!txtNuevoCodigo.Visible = False

End Sub

' ==============================================================================
' BUSQUEDA
' ==============================================================================
Public Function SICOT_07_BuscarProducto() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_CAP)

    Dim modo As String
    modo = UCase$(Nz(frm!txtModo, M_CODIGO))

    Dim texto As String
    texto = Trim$(Nz(frm!txtBuscarProducto, ""))

    If Len(texto) = 0 Then Exit Function

    If modo = M_CODIGO Then

        Dim id As Variant

        id = DLookup("IdProductoOdoo", "SICOT_PRODUCTOS_ODOO", _
             "CodigoBarras='" & SICOT_07_SQL(texto) & "' AND Activo=True")

        If IsNull(id) Then
            MsgBox "Codigo no encontrado en Odoo." & vbCrLf & _
                   "Busque por nombre o use Nuevo Producto.", _
                   vbInformation, "SICOT"
            Exit Function
        End If

        SICOT_07_CargarProducto CLng(id)
        frm!txtCantidad.SetFocus

    ElseIf modo = M_NOMBRE Then

        Dim sql As String

        sql = "SELECT IdProductoOdoo, CodigoBarras, NombreCompleto, Coste, PrecioVenta "
        sql = sql & "FROM SICOT_PRODUCTOS_ODOO "
        sql = sql & "WHERE Activo=True "
        sql = sql & "AND NombreCompleto Like '*" & SICOT_07_SQLLike(texto) & "*' "
        sql = sql & "ORDER BY NombreCompleto;"

        frm!lstResultados.Visible = True
        frm!lstResultados.Enabled = True
        frm!lstResultados.RowSource = sql
        frm!lstResultados.Requery
        frm.Repaint

        If frm!lstResultados.ListCount = 0 Then
            MsgBox "No se encontraron coincidencias.", vbInformation, "SICOT"
        Else
            frm!lstResultados.SetFocus
        End If

    End If

    SICOT_07_BuscarProducto = True
    Exit Function

EH:
    MsgBox "No fue posible realizar la busqueda." & vbCrLf & Err.Description, _
           vbExclamation, "SICOT"
End Function

Public Function SICOT_07_SeleccionarResultado() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_CAP)

    If IsNull(frm!lstResultados) Then Exit Function

    SICOT_07_CargarProducto CLng(frm!lstResultados.Column(0))
    frm!txtCantidad.SetFocus

    SICOT_07_SeleccionarResultado = True
    Exit Function

EH:
    MsgBox Err.Description, vbExclamation, "SICOT"
End Function

Private Sub SICOT_07_CargarProducto(ByVal IdProducto As Long)

    Dim frm As Form
    Set frm = Forms(F_CAP)

    frm!txtIdProductoOdoo = IdProducto

    frm!txtCodigoProducto = Nz(DLookup("CodigoBarras", _
                                      "SICOT_PRODUCTOS_ODOO", _
                                      "IdProductoOdoo=" & IdProducto), "")

    frm!txtNombreProducto = Nz(DLookup("NombreCompleto", _
                                      "SICOT_PRODUCTOS_ODOO", _
                                      "IdProductoOdoo=" & IdProducto), "")

    frm!txtCosteOdoo = Nz(DLookup("Coste", _
                                 "SICOT_PRODUCTOS_ODOO", _
                                 "IdProductoOdoo=" & IdProducto), 0)

    frm!txtPrecioVentaOdoo = Nz(DLookup("PrecioVenta", _
                                       "SICOT_PRODUCTOS_ODOO", _
                                       "IdProductoOdoo=" & IdProducto), 0)

    ' Sincronizar siempre el coste Odoo visible en la franja comparativa.
    frm!txtCompOdoo = CCur(Nz(frm!txtCosteOdoo, 0))
End Sub

' ==============================================================================
' NUEVO PRODUCTO
' ==============================================================================
Public Function SICOT_07_ArmarNombreNuevo() As Boolean
    On Error Resume Next

    Dim frm As Form
    Set frm = Forms(F_CAP)

    Dim nombre As String
    Dim sabor As String
    Dim contenido As String
    Dim nombreCompleto As String

    nombre = Trim$(Nz(frm!txtNuevoNombre, ""))
    sabor = Trim$(Nz(frm!txtNuevoSabor, ""))
    contenido = Trim$(Nz(frm!txtNuevoContenido, ""))

    nombreCompleto = nombre

    If Len(sabor) > 0 Then
        nombreCompleto = Trim$(nombreCompleto & " " & sabor)
    End If

    If Len(contenido) > 0 Then
        nombreCompleto = Trim$(nombreCompleto & " " & contenido)
    End If

    ' Se conserva en controles internos usados por el detalle.
    frm!txtNombreProducto = nombreCompleto
    frm!txtCodigoProducto = Trim$(Nz(frm!txtCodigoNuevoProducto, ""))

    ' Y se muestra al capturista para validar como quedara en Odoo.
    frm!txtNombreCompletoNuevo = nombreCompleto

    frm!txtCosteOdoo = Null
    frm!txtPrecioVentaOdoo = Null
    frm!txtCompOdoo = Null

    SICOT_07_ArmarNombreNuevo = True
End Function

' ==============================================================================
' CAMBIO CODIGO
' ==============================================================================
Public Function SICOT_07_ToggleCambioCodigo() As Boolean
    On Error Resume Next

    Dim frm As Form
    Set frm = Forms(F_CAP)

    frm!txtNuevoCodigo.Visible = CBool(Nz(frm!chkCambioCodigo, False))

    If frm!txtNuevoCodigo.Visible Then
        frm!txtNuevoCodigo.SetFocus
    Else
        frm!txtNuevoCodigo = Null
    End If

    SICOT_07_ToggleCambioCodigo = True
End Function


' ==============================================================================
' CAJA SURTIDA / VARIAS VARIANTES
' ==============================================================================
Public Function SICOT_07_ToggleCajaSurtida() As Boolean
    On Error Resume Next

    Dim frm As Form
    Set frm = Forms(F_CAP)

    frm!cmdDistribuirSurtida.Visible = CBool(Nz(frm!chkCajaSurtida, False))

    SICOT_07_ToggleCajaSurtida = True
End Function

Public Function SICOT_07_AbrirCajaSurtida() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_CAP)

    If CLng(Nz(frm!txtIdProductoOdoo, 0)) = 0 Then
        MsgBox "Primero busque y seleccione uno de los productos de la caja surtida.", _
               vbExclamation, "SICOT"
        Exit Function
    End If

    If Not IsNumeric(Nz(frm!txtCantidad, "")) Or CDbl(Nz(frm!txtCantidad, 0)) <= 0 Then
        MsgBox "Capture la cantidad de cajas compradas.", vbExclamation, "SICOT"
        frm!txtCantidad.SetFocus
        Exit Function
    End If

    If IsNull(frm!cboPresentacion) Then
        MsgBox "Seleccione la presentacion de compra.", vbExclamation, "SICOT"
        frm!cboPresentacion.SetFocus
        Exit Function
    End If

    If Not IsNumeric(Nz(frm!txtImporteBase, "")) Or CCur(Nz(frm!txtImporteBase, 0)) <= 0 Then
        MsgBox "Capture el importe pagado por la caja surtida.", vbExclamation, "SICOT"
        frm!txtImporteBase.SetFocus
        Exit Function
    End If

    SICOT_07_RecalcularLinea

    If CLng(Nz(frm!txtTotalPiezas, 0)) <= 0 Then
        MsgBox "No fue posible calcular las piezas totales.", vbExclamation, "SICOT"
        Exit Function
    End If

    Dim idProd As Long
    idProd = CLng(frm!txtIdProductoOdoo)

    Dim nombreBase As String
    nombreBase = Nz(DLookup("Nombre", "SICOT_PRODUCTOS_ODOO", _
                            "IdProductoOdoo=" & idProd), "")

    If Len(Trim$(nombreBase)) = 0 Then
        MsgBox "No fue posible identificar la familia del producto en Odoo.", _
               vbExclamation, "SICOT"
        Exit Function
    End If

    CurrentDb.Execute "DELETE FROM " & T_SURTIDA

    Dim rs As Object
    Set rs = CurrentDb.OpenRecordset( _
        "SELECT IdProductoOdoo,CodigoBarras,Nombre,ValoresVariantes," & _
        "NombreCompleto,Coste,PrecioVenta " & _
        "FROM SICOT_PRODUCTOS_ODOO " & _
        "WHERE Activo=True AND Nombre='" & SICOT_07_SQL(nombreBase) & "' " & _
        "ORDER BY NombreCompleto")

    Dim s As String

    Do While Not rs.EOF
        s = "INSERT INTO " & T_SURTIDA & " ("
        s = s & "IdProductoOdoo,CodigoBarras,NombreBase,Variante,"
        s = s & "NombreCompleto,Piezas,EsNuevo,CosteOdoo,PrecioVentaOdoo"
        s = s & ") VALUES ("
        s = s & rs!IdProductoOdoo & ","
        s = s & SICOT_07_SQLNull(Nz(rs!CodigoBarras, "")) & ","
        s = s & "'" & SICOT_07_SQL(nombreBase) & "',"
        s = s & SICOT_07_SQLNull(Nz(rs!ValoresVariantes, "")) & ","
        s = s & "'" & SICOT_07_SQL(Nz(rs!nombreCompleto, nombreBase)) & "',"
        s = s & "0,False,"
        s = s & SICOT_07_NumOrNull(rs!coste) & ","
        s = s & SICOT_07_NumOrNull(rs!PrecioVenta) & ")"

        CurrentDb.Execute s
        rs.MoveNext
    Loop

    rs.Close

    If DCount("*", T_SURTIDA) = 0 Then
        MsgBox "No se encontraron variantes de la misma familia en Odoo.", _
               vbInformation, "SICOT"
        Exit Function
    End If

    DoCmd.OpenForm F_SURTIDA, acNormal
    SICOT_07_RefrescarCajaSurtida

    SICOT_07_AbrirCajaSurtida = True
    Exit Function

EH:
    MsgBox "No fue posible abrir la distribucion de Caja Surtida." & vbCrLf & _
           Err.Description, vbCritical, "SICOT"
End Function

Public Function SICOT_07_GuardarPiezasSurtida() As Boolean
    On Error GoTo EH

    ' Primero confirmar la edición del registro actual del subformulario.
    ' Esto evita el "Conflicto de escritura" cuando el recálculo actualiza
    ' ImporteAsignado, CostoNuevo y EstadoCosto en la misma tabla temporal.
    If SICOT_07_FormCargado(F_SURTIDA) Then
        Dim f As Form
        Set f = Forms(F_SURTIDA)

        If f!subVariantes.Form.Dirty Then
            f!subVariantes.Form.Dirty = False
        End If
    End If

    SICOT_07_RefrescarCajaSurtida

    SICOT_07_GuardarPiezasSurtida = True
    Exit Function

EH:
    MsgBox "No fue posible guardar la cantidad de piezas." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbExclamation, "SICOT"
End Function

Public Function SICOT_07_RefrescarCajaSurtida() As Boolean
    On Error GoTo EH

    If Not SICOT_07_FormCargado(F_SURTIDA) Then Exit Function

    Dim frm As Form
    Set frm = Forms(F_SURTIDA)

    ' Asegurar que la fila del subformulario ya fue guardada antes
    ' de actualizar calculos derivados sobre la misma tabla.
    On Error Resume Next
    If frm!subVariantes.Form.Dirty Then
        frm!subVariantes.Form.Dirty = False
    End If
    On Error GoTo EH

    Dim cap As Form
    Set cap = Forms(F_CAP)

    Dim piezasCompra As Long
    Dim piezasDistribuidas As Long
    Dim piezasPendientes As Long
    Dim importeCaja As Currency
    Dim costoExacto As Double
    Dim importeDistribuido As Currency
    Dim importePendiente As Currency

    frm!txtFamilia = Nz(DLookup("NombreBase", T_SURTIDA), "")
    piezasCompra = CLng(Nz(cap!txtTotalPiezas, 0))
    piezasDistribuidas = CLng(Nz(DSum("Piezas", T_SURTIDA), 0))
    piezasPendientes = piezasCompra - piezasDistribuidas

    importeCaja = CCur(Nz(cap!txtImporteConIEPS, 0))

    frm!txtPiezasEsperadas = piezasCompra
    frm!txtPiezasDistribuidas = piezasDistribuidas
    frm!txtPiezasPendientes = piezasPendientes
    frm!txtImporteCaja = importeCaja

    If piezasCompra > 0 Then
        costoExacto = CDbl(importeCaja) / CDbl(piezasCompra)
    Else
        costoExacto = 0
    End If

    ' Se muestra a 2 decimales, pero internamente se conserva el calculo exacto.
    frm!txtCostoPiezaCaja = costoExacto

    importeDistribuido = CCur(Round(costoExacto * piezasDistribuidas, 2))

    ' Cuando ya se distribuyeron todas las piezas, se fuerza exactamente
    ' al total real de la caja para evitar diferencias por redondeo.
    If piezasDistribuidas = piezasCompra And piezasCompra > 0 Then
        importeDistribuido = importeCaja
    End If

    importePendiente = importeCaja - importeDistribuido

    frm!txtImporteDistribuido = importeDistribuido
    frm!txtImportePendiente = importePendiente

    ' Precio de venta que heredara cualquier nueva variante de la familia.
    Dim precioFamilia As Currency
    precioFamilia = CCur(Nz(cap!txtPrecioVentaOdoo, 0))

    If precioFamilia <= 0 Then
        precioFamilia = CCur(Nz(DLookup("PrecioVentaOdoo", T_SURTIDA, _
                                        "PrecioVentaOdoo Is Not Null"), 0))
    End If

    frm!txtPrecioFamilia = precioFamilia

    ' ==========================================================
    ' REGLA SOLO PARA VARIANTE NUEVA
    ' ==========================================================
    ' La variante nueva usa:
    '   1) costo nuevo real por pieza de la caja surtida
    '   2) precio de venta de la familia como base
    '   3) si el costo nuevo subio contra el costo Odoo de referencia,
    '      el precio sugerido aumenta por esa misma diferencia.
    '
    ' Las variantes EXISTENTES NO usan este precio sugerido:
    ' siguen su flujo normal y, si suben de costo, se envian
    ' a CAMBIO DE PRECIO.
    Dim costoFamiliaOdoo As Currency
    Dim costoNuevoFamilia As Currency
    Dim incrementoCostoNueva As Currency
    Dim precioSugeridoNueva As Currency

    costoFamiliaOdoo = CCur(Nz(cap!txtCosteOdoo, 0))

    If costoFamiliaOdoo <= 0 Then
        costoFamiliaOdoo = CCur(Nz(DLookup("CosteOdoo", T_SURTIDA, _
                                           "CosteOdoo Is Not Null And CosteOdoo>0"), 0))
    End If

    costoNuevoFamilia = CCur(Round(costoExacto, 4))
    incrementoCostoNueva = 0

    If costoFamiliaOdoo > 0 And costoNuevoFamilia > costoFamiliaOdoo Then
        incrementoCostoNueva = costoNuevoFamilia - costoFamiliaOdoo
    End If

    precioSugeridoNueva = precioFamilia + incrementoCostoNueva

    frm!txtCostoFamiliaOdoo = costoFamiliaOdoo
    frm!txtCostoNuevoFamilia = costoNuevoFamilia
    frm!txtPrecioSugeridoNueva = precioSugeridoNueva

    ' Calcular estado de costo para cada variante existente.
    Dim rsCalc As Object
    Set rsCalc = CurrentDb.OpenRecordset( _
        "SELECT IdTmp,Piezas,EsNuevo,CosteOdoo FROM " & T_SURTIDA)

    Do While Not rsCalc.EOF

        Dim p As Long
        Dim importeAsignadoTmp As Currency
        Dim costoNuevo As Currency
        Dim estado As String

        p = CLng(Nz(rsCalc!piezas, 0))
        importeAsignadoTmp = CCur(Round(costoExacto * p, 2))
        costoNuevo = CCur(Round(costoExacto, 4))

        If Nz(rsCalc!esNuevo, False) Then
            estado = "NUEVO"
        ElseIf CDbl(Nz(rsCalc!costeOdoo, 0)) <= 0 Then
            estado = "SIN COSTO"
        ElseIf CDbl(costoNuevo) > CDbl(Nz(rsCalc!costeOdoo, 0)) Then
            estado = "SUBE"
        ElseIf CDbl(costoNuevo) < CDbl(Nz(rsCalc!costeOdoo, 0)) Then
            estado = "BAJA"
        Else
            estado = "IGUAL"
        End If

        CurrentDb.Execute _
            "UPDATE " & T_SURTIDA & " SET " & _
            "ImporteAsignado=" & SICOT_07_NumSQL(importeAsignadoTmp) & "," & _
            "CostoNuevo=" & SICOT_07_NumSQL(costoNuevo) & "," & _
            "EstadoCosto='" & SICOT_07_SQL(estado) & "' " & _
            "WHERE IdTmp=" & CLng(rsCalc!IdTmp)

        rsCalc.MoveNext
    Loop

    rsCalc.Close

    If piezasPendientes = 0 Then
        frm!lblEstadoDistribucion.Caption = _
            "DISTRIBUCION COMPLETA - IMPORTE CUADRADO"
        frm!lblEstadoDistribucion.ForeColor = C_GREEN

    ElseIf piezasPendientes > 0 Then
        frm!lblEstadoDistribucion.Caption = _
            "FALTAN " & piezasPendientes & " PIEZAS POR DISTRIBUIR"
        frm!lblEstadoDistribucion.ForeColor = C_AMBER

    Else
        frm!lblEstadoDistribucion.Caption = _
            "EXCEDENTE: " & Abs(piezasPendientes) & " PIEZAS"
        frm!lblEstadoDistribucion.ForeColor = C_RED
    End If

    On Error Resume Next
    frm!txtFamilia.SetFocus
    On Error GoTo EH

    frm!subVariantes.Form.Requery

    SICOT_07_RefrescarCajaSurtida = True
    Exit Function

EH:
    MsgBox "No fue posible actualizar la distribucion de la caja surtida." & _
           vbCrLf & Err.Description, vbExclamation, "SICOT"
End Function

Public Function SICOT_07_AgregarNuevaVarianteSurtida() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_SURTIDA)

    Dim variante As String
    Dim codigo As String
    Dim precio As Currency
    Dim base As String
    Dim nombreCompleto As String

    variante = Trim$(Nz(frm!txtNuevaVariante, ""))
    codigo = Trim$(Nz(frm!txtNuevoCodigoSurtida, ""))
    base = Trim$(Nz(frm!txtFamilia, ""))

    If Len(variante) = 0 Then
        MsgBox "Capture el nuevo sabor o variante.", vbExclamation, "SICOT"
        frm!txtNuevaVariante.SetFocus
        Exit Function
    End If

    If Len(codigo) = 0 Then
        MsgBox "Capture el codigo de barras de la nueva variante.", vbExclamation, "SICOT"
        frm!txtNuevoCodigoSurtida.SetFocus
        Exit Function
    End If

    If DCount("*", T_SURTIDA, _
              "CodigoBarras='" & SICOT_07_SQL(codigo) & "'") > 0 Then
        MsgBox "Ese codigo de barras ya aparece en la distribucion.", _
               vbExclamation, "SICOT"
        Exit Function
    End If

    ' SOLO PARA LA VARIANTE NUEVA:
    ' tomar el precio sugerido calculado con el costo nuevo real.
    precio = CCur(Nz(frm!txtPrecioSugeridoNueva, 0))

    If precio <= 0 Then
        MsgBox "No fue posible calcular el precio de venta sugerido " & _
               "para la nueva variante.", vbExclamation, "SICOT"
        Exit Function
    End If

    nombreCompleto = Trim$(base & " " & variante)

    Dim s As String
    s = "INSERT INTO " & T_SURTIDA & " ("
    s = s & "IdProductoOdoo,CodigoBarras,NombreBase,Variante,"
    s = s & "NombreCompleto,Piezas,EsNuevo,PrecioVentaSugerido,"
    s = s & "CostoNuevo,EstadoCosto"
    s = s & ") VALUES ("
    s = s & "Null,"
    s = s & "'" & SICOT_07_SQL(codigo) & "',"
    s = s & "'" & SICOT_07_SQL(base) & "',"
    s = s & "'" & SICOT_07_SQL(variante) & "',"
    s = s & "'" & SICOT_07_SQL(nombreCompleto) & "',"
    s = s & "0,True,"
    s = s & SICOT_07_NumSQL(precio) & ","
    s = s & SICOT_07_NumSQL(CCur(Nz(frm!txtCostoPiezaCaja, 0))) & ","
    s = s & "'NUEVO')"

    CurrentDb.Execute s

    frm!txtNuevaVariante = Null
    frm!txtNuevoCodigoSurtida = Null

    SICOT_07_RefrescarCajaSurtida

    MsgBox "Nueva variante agregada." & vbCrLf & _
           "Costo nuevo: " & _
           FormatCurrency(Nz(frm!txtCostoNuevoFamilia, 0), 2) & vbCrLf & _
           "Precio de venta sugerido: " & _
           FormatCurrency(precio, 2) & vbCrLf & _
           "Se enviara automaticamente a NUEVOS PRODUCTOS.", _
           vbInformation, "SICOT"

    SICOT_07_AgregarNuevaVarianteSurtida = True
    Exit Function

EH:
    MsgBox "No fue posible agregar la nueva variante." & vbCrLf & _
           Err.Description, vbCritical, "SICOT"
End Function

Public Function SICOT_07_RegistrarCajaSurtida() As Boolean
    On Error GoTo EH

    Dim cap As Form
    Set cap = Forms(F_CAP)

    Dim frm As Form
    Set frm = Forms(F_SURTIDA)

    SICOT_07_RefrescarCajaSurtida

    Dim esperadas As Long
    Dim distribuidas As Long

    esperadas = CLng(Nz(frm!txtPiezasEsperadas, 0))
    distribuidas = CLng(Nz(frm!txtPiezasDistribuidas, 0))

    If esperadas <= 0 Then
        MsgBox "No existen piezas por distribuir.", vbExclamation, "SICOT"
        Exit Function
    End If

    If distribuidas <> esperadas Then
        MsgBox "La distribucion debe coincidir exactamente con las piezas de la compra." & _
               vbCrLf & vbCrLf & _
               "Piezas de la caja: " & esperadas & vbCrLf & _
               "Piezas distribuidas: " & distribuidas & vbCrLf & _
               "Diferencia: " & (esperadas - distribuidas), _
               vbExclamation, "SICOT"
        Exit Function
    End If

    If Abs(CCur(Nz(frm!txtImportePendiente, 0))) > 0.009 Then
        MsgBox "El importe distribuido todavia no cuadra con el total de la caja." & _
               vbCrLf & vbCrLf & _
               "Importe caja: " & FormatCurrency(Nz(frm!txtImporteCaja, 0), 2) & vbCrLf & _
               "Distribuido: " & FormatCurrency(Nz(frm!txtImporteDistribuido, 0), 2) & vbCrLf & _
               "Pendiente: " & FormatCurrency(Nz(frm!txtImportePendiente, 0), 2), _
               vbExclamation, "SICOT"
        Exit Function
    End If

    ' Solo se guardan variantes con cantidad asignada mayor que cero.
    Dim nLineas As Long
    nLineas = DCount("*", T_SURTIDA, "Piezas>0")

    If nLineas = 0 Then
        MsgBox "Capture las piezas de cada variante.", vbExclamation, "SICOT"
        Exit Function
    End If

    SICOT_07_AsegurarTicket
    SICOT_07_ActualizarTicket

    Dim idTicket As Long
    idTicket = CLng(cap!txtIdTicket)

    Dim totalBase As Currency
    Dim totalCon As Currency
    Dim costoBasePieza As Double
    Dim costoConPieza As Double

    totalBase = CCur(Nz(cap!txtImporteBase, 0))
    totalCon = CCur(Nz(cap!txtImporteConIEPS, 0))

    costoBasePieza = CDbl(totalBase) / CDbl(esperadas)
    costoConPieza = CDbl(totalCon) / CDbl(esperadas)

    Dim registrosAntes As Long
    registrosAntes = DCount("*", "SICOT_TICKET_DETALLE", _
                            "IdTicket=" & idTicket)

    Dim rs As Object
    Set rs = CurrentDb.OpenRecordset( _
        "SELECT * FROM " & T_SURTIDA & _
        " WHERE Piezas>0 ORDER BY IdTmp")

    Dim i As Long
    Dim sumaBase As Currency
    Dim sumaCon As Currency
    Dim impBaseLinea As Currency
    Dim impConLinea As Currency
    Dim piezas As Long
    Dim renglon As Long
    Dim idDetalle As Long

    renglon = Nz(DMax("Renglon", "SICOT_TICKET_DETALLE", _
                      "IdTicket=" & idTicket), 0)

    Do While Not rs.EOF

        i = i + 1
        piezas = CLng(Nz(rs!piezas, 0))

        ' Se reparte proporcionalmente. La ultima variante absorbe
        ' cualquier fraccion de centavo para que la suma sea EXACTA.
        If i < nLineas Then
            impBaseLinea = CCur(Round(costoBasePieza * piezas, 4))
            impConLinea = CCur(Round(costoConPieza * piezas, 4))
        Else
            impBaseLinea = totalBase - sumaBase
            impConLinea = totalCon - sumaCon
        End If

        sumaBase = sumaBase + impBaseLinea
        sumaCon = sumaCon + impConLinea
        renglon = renglon + 1

        idDetalle = SICOT_07_InsertarLineaSurtidaV18( _
            idTicket, renglon, rs, piezas, impBaseLinea, impConLinea)

        If idDetalle <= 0 Then
            Err.Raise vbObjectError + 717, , _
                      "No se obtuvo el IdDetalle de la variante " & _
                      Nz(rs!nombreCompleto, "")
        End If

        If Nz(rs!esNuevo, False) Then
            ' Variante nueva = NUEVO PRODUCTO.
            CurrentDb.Execute _
                "INSERT INTO SICOT_NUEVOS_PRODUCTOS " & _
                "(IdDetalle,Estado,FechaGenerado) VALUES (" & _
                idDetalle & ",'PENDIENTE',Now())"
        Else
            ' VARIANTE EXISTENTE:
            ' conserva su flujo normal. Si el costo nuevo es mayor
            ' que el costo Odoo, se genera CAMBIO DE PRECIO.
            SICOT_07_CrearCambioPrecioSurtida idDetalle, _
                CCur(Nz(rs!costeOdoo, 0)), _
                CCur(impConLinea / piezas), _
                CCur(Nz(rs!PrecioVentaOdoo, 0))
        End If

        rs.MoveNext
    Loop

    rs.Close

    ' VERIFICACION REAL: no considerar exitosa la caja hasta comprobar
    ' que las líneas fueron grabadas en el detalle del ticket actual.
    Dim registrosDespues As Long
    Dim lineasGrabadas As Long

    registrosDespues = DCount("*", "SICOT_TICKET_DETALLE", _
                              "IdTicket=" & idTicket)

    lineasGrabadas = registrosDespues - registrosAntes

    If lineasGrabadas <> nLineas Then
        Err.Raise vbObjectError + 718, , _
                  "Se esperaban " & nLineas & _
                  " productos de la caja surtida, pero solamente se grabaron " & _
                  lineasGrabadas & " en el detalle del ticket."
    End If

    ' Reafirmar el ticket actual antes de refrescar la pantalla.
    cap!txtIdTicket = idTicket

    ' Recalcular y cargar explícitamente las líneas que acabamos de insertar.
    SICOT_07_RefrescarDetalle

    If CLng(Nz(cap!txtResumenProductos, 0)) < registrosDespues Then
        SICOT_07_RecalcularTotales
    End If

    ' Mover el foco antes de cerrar/ocultar controles para evitar error 2165.
    On Error Resume Next
    cap!txtBuscarProducto.SetFocus
    On Error GoTo EH

    DoCmd.Close acForm, F_SURTIDA

    cap!chkCajaSurtida = False
    SICOT_07_ToggleCajaSurtida

    ' Limpiar solamente la zona de captura; NO tocar IdTicket ni el detalle.
    SICOT_07_LimpiarLinea
    cap!txtModo = M_CODIGO
    SICOT_07_MostrarNuevo False
    cap!lblBuscar.Caption = "ESCANEAR / CODIGO DE BARRAS"
    cap!txtBuscarProducto.Visible = True
    cap!cmdBuscar.Visible = True
    cap!lstResultados.Visible = False

    ' Volver a cargar después de limpiar para garantizar que permanezca visible.
    SICOT_07_RefrescarDetalle

    MsgBox "Caja surtida agregada correctamente." & vbCrLf & _
           "Importe distribuido: " & FormatCurrency(totalCon, 2) & vbCrLf & _
           "Productos realmente grabados: " & lineasGrabadas & vbCrLf & _
           "Solo se guardaron los sabores con piezas asignadas." & vbCrLf & _
           "Las variantes nuevas quedaron en NUEVOS PRODUCTOS." & vbCrLf & _
           "Las variantes existentes que subieron quedaron en CAMBIO DE PRECIO.", _
           vbInformation, "SICOT"

    SICOT_07_RegistrarCajaSurtida = True
    Exit Function

EH:
    MsgBox "No fue posible registrar la Caja Surtida." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Function

Private Function SICOT_07_InsertarLineaSurtidaV18( _
                    ByVal idTicket As Long, _
                    ByVal renglon As Long, _
                    ByVal rsOrigen As Object, _
                    ByVal piezas As Long, _
                    ByVal impBase As Currency, _
                    ByVal impCon As Currency) As Long
    On Error GoTo EH

    If piezas <= 0 Then
        Err.Raise vbObjectError + 719, , _
                  "No se puede guardar una variante con cero piezas."
    End If

    Dim aplicaIEPS As Boolean
    aplicaIEPS = CBool(Nz(Forms(F_CAP)!chkIEPS, False))

    Dim costoPieza As Currency
    costoPieza = CCur(impCon / piezas)

    Dim costeOdoo As Variant
    Dim diferencia As Variant
    Dim pct As Variant

    If Nz(rsOrigen!esNuevo, False) Then
        costeOdoo = Null
        diferencia = Null
        pct = Null
    Else
        costeOdoo = Nz(rsOrigen!costeOdoo, Null)

        If IsNull(costeOdoo) Or CDbl(Nz(costeOdoo, 0)) <= 0 Then
            diferencia = Null
            pct = Null
        Else
            diferencia = costoPieza - CCur(costeOdoo)
            pct = (diferencia / CCur(costeOdoo)) * 100
        End If
    End If

    Dim s As String

    s = "INSERT INTO SICOT_TICKET_DETALLE ("
    s = s & "IdTicket,Renglon,TipoBusqueda,IdProductoOdoo,EsNuevoProducto,"
    s = s & "CodigoBarrasOriginal,CodigoBarrasActual,CambioCodigoBarras,"
    s = s & "NombreBase,SaborVariante,Contenido,NombreCompleto,"
    s = s & "PrecioVentaOdoo,PrecioVentaSugerido,CantidadComprada,"
    s = s & "IdPresentacion,PresentacionSnapshot,PiezasPorPresentacion,"
    s = s & "TotalPiezas,ImporteBase,EsBonificacion,AplicaIEPS,TasaIEPS,"
    s = s & "ImporteIEPS,ImporteConIEPS,CostoPorPresentacion,"
    s = s & "CostoPorPieza,CosteOdoo,DiferenciaCoste,"
    s = s & "DiferenciaCostePct,AlertaDiferenciaCoste,FechaAlta"
    s = s & ") VALUES ("

    s = s & idTicket & ","
    s = s & renglon & ","
    s = s & "'SURTIDA',"

    If IsNull(rsOrigen!IdProductoOdoo) Then
        s = s & "Null,"
    Else
        s = s & CLng(rsOrigen!IdProductoOdoo) & ","
    End If

    s = s & SICOT_07_BoolSQL(CBool(Nz(rsOrigen!esNuevo, False))) & ","
    s = s & SICOT_07_SQLNull(Nz(rsOrigen!CodigoBarras, "")) & ","
    s = s & SICOT_07_SQLNull(Nz(rsOrigen!CodigoBarras, "")) & ","
    s = s & "False,"
    s = s & SICOT_07_SQLNull(Nz(rsOrigen!nombreBase, "")) & ","
    s = s & SICOT_07_SQLNull(Nz(rsOrigen!variante, "")) & ","
    s = s & "Null,"
    s = s & "'" & SICOT_07_SQL(Nz(rsOrigen!nombreCompleto, "")) & "',"

    If IsNull(rsOrigen!PrecioVentaOdoo) Then
        s = s & "Null,"
    Else
        s = s & SICOT_07_NumSQL(CCur(rsOrigen!PrecioVentaOdoo)) & ","
    End If

    If IsNull(rsOrigen!PrecioVentaSugerido) Then
        s = s & "Null,"
    Else
        s = s & SICOT_07_NumSQL(CCur(rsOrigen!PrecioVentaSugerido)) & ","
    End If

    ' Cada sabor queda como producto individual, pero conserva
    ' internamente la presentacion REAL de la compra para respetar
    ' la integridad de SICOT_TICKET_DETALLE.
    Dim cap As Form
    Set cap = Forms(F_CAP)

    Dim idPresentacionCompra As Long
    Dim presentacionCompra As String
    Dim piezasPorPresentacionCompra As Long

    idPresentacionCompra = CLng(cap!cboPresentacion.Column(0))
    presentacionCompra = Nz(cap!cboPresentacion.Column(1), "")
    piezasPorPresentacionCompra = CLng(Nz(cap!cboPresentacion.Column(2), 1))

    If idPresentacionCompra <= 0 Then
        Err.Raise vbObjectError + 721, , _
                  "No se pudo identificar la presentacion de la caja surtida."
    End If

    s = s & piezas & ","
    s = s & idPresentacionCompra & ","
    s = s & "'CAJA SURTIDA - " & SICOT_07_SQL(presentacionCompra) & "',"
    s = s & piezasPorPresentacionCompra & ","
    s = s & piezas & ","
    s = s & SICOT_07_NumSQL(impBase) & ","
    s = s & SICOT_07_BoolSQL(CBool(Nz(cap!chkBonificacion, False))) & ","
    s = s & SICOT_07_BoolSQL(aplicaIEPS) & ","

    If aplicaIEPS Then
        s = s & "0.08,"
    Else
        s = s & "0,"
    End If

    s = s & SICOT_07_NumSQL(impCon - impBase) & ","
    s = s & SICOT_07_NumSQL(impCon) & ","
    s = s & SICOT_07_NumSQL(costoPieza) & ","
    s = s & SICOT_07_NumSQL(costoPieza) & ","

    If IsNull(costeOdoo) Then
        s = s & "Null,"
    Else
        s = s & SICOT_07_NumSQL(CCur(costeOdoo)) & ","
    End If

    If IsNull(diferencia) Then
        s = s & "Null,"
    Else
        s = s & SICOT_07_NumSQL(CCur(diferencia)) & ","
    End If

    If IsNull(pct) Then
        s = s & "Null,"
        s = s & "False,"
    Else
        s = s & SICOT_07_NumSQL(CDbl(pct)) & ","
        s = s & SICOT_07_BoolSQL(Abs(CDbl(pct)) >= 15) & ","
    End If

    s = s & "Now())"

    ' Mismo enfoque de guardado que usa la captura normal.
    CurrentDb.Execute s, 128

    ' Verificación inequívoca por Ticket + Renglón.
    Dim criterio As String
    criterio = "IdTicket=" & idTicket & " AND Renglon=" & renglon

    Dim nuevoId As Long
    nuevoId = CLng(Nz(DLookup("IdDetalle", _
                              "SICOT_TICKET_DETALLE", criterio), 0))

    If nuevoId <= 0 Then
        Err.Raise vbObjectError + 720, , _
                  "La variante fue enviada a guardar, pero no se encontro " & _
                  "en el detalle del ticket."
    End If

    SICOT_07_InsertarLineaSurtidaV18 = nuevoId
    Exit Function

EH:
    Dim nErr As Long
    Dim dErr As String

    nErr = Err.Number
    dErr = Err.Description

    Err.Raise nErr, "SICOT_07_InsertarLineaSurtidaV18", dErr
End Function

Private Sub SICOT_07_CrearCambioPrecioSurtida(ByVal idDetalle As Long, _
                                              ByVal costeAnterior As Currency, _
                                              ByVal costeNuevo As Currency, _
                                              ByVal precioAnterior As Currency)

    If costeAnterior <= 0 Then Exit Sub
    If costeNuevo <= costeAnterior Then Exit Sub

    Dim dif As Currency
    Dim nuevoPV As Currency

    dif = costeNuevo - costeAnterior
    nuevoPV = precioAnterior + dif

    CurrentDb.Execute _
        "INSERT INTO SICOT_CAMBIOS_PRECIO (" & _
        "IdDetalle,CosteAnteriorOdoo,CosteNuevoTicket,DiferenciaCoste," & _
        "PrecioVentaAnteriorOdoo,PrecioVentaNuevoCalculado,Estado,FechaGenerado" & _
        ") VALUES (" & _
        idDetalle & "," & _
        SICOT_07_NumSQL(costeAnterior) & "," & _
        SICOT_07_NumSQL(costeNuevo) & "," & _
        SICOT_07_NumSQL(dif) & "," & _
        SICOT_07_NumSQL(precioAnterior) & "," & _
        SICOT_07_NumSQL(nuevoPV) & "," & _
        "'PENDIENTE',Now())"
End Sub

Public Function SICOT_07_CerrarCajaSurtida() As Boolean
    On Error Resume Next
    DoCmd.Close acForm, F_SURTIDA
    SICOT_07_CerrarCajaSurtida = True
End Function

Private Sub SICOT_07_AsegurarTablaCajaSurtida()
    On Error GoTo CREAR

    Dim td As Object
    Set td = CurrentDb.TableDefs(T_SURTIDA)

    ' Compatibilidad con versiones anteriores de la tabla temporal.
    On Error Resume Next
    CurrentDb.Execute "ALTER TABLE " & T_SURTIDA & " ADD COLUMN ImporteAsignado CURRENCY"
    CurrentDb.Execute "ALTER TABLE " & T_SURTIDA & " ADD COLUMN CostoNuevo CURRENCY"
    CurrentDb.Execute "ALTER TABLE " & T_SURTIDA & " ADD COLUMN EstadoCosto TEXT(30)"
    On Error GoTo 0

    Exit Sub

CREAR:
    Err.Clear

    CurrentDb.Execute _
        "CREATE TABLE " & T_SURTIDA & " (" & _
        "IdTmp AUTOINCREMENT CONSTRAINT PK_SICOT_TMP_CAJA_SURTIDA PRIMARY KEY," & _
        "IdProductoOdoo LONG," & _
        "CodigoBarras TEXT(100)," & _
        "NombreBase TEXT(255)," & _
        "Variante TEXT(255)," & _
        "NombreCompleto TEXT(255)," & _
        "Piezas LONG," & _
        "EsNuevo YESNO," & _
        "CosteOdoo CURRENCY," & _
        "PrecioVentaOdoo CURRENCY," & _
        "PrecioVentaSugerido CURRENCY," & _
        "ImporteAsignado CURRENCY," & _
        "CostoNuevo CURRENCY," & _
        "EstadoCosto TEXT(30)" & _
        ")"
End Sub

Private Sub SICOT_07_CrearFormularioCajaSurtidaLista()
    On Error GoTo EH

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "Variantes Caja Surtida"
        .DefaultView = 1
        .RecordSelectors = False
        .NavigationButtons = False
        .DividingLines = True
        .ScrollBars = 2
        .AutoResize = False
        .BorderStyle = 0
        .Width = 12500
        .Section(acDetail).Height = 390
        .Section(acDetail).BackColor = RGB(255, 255, 255)
        .RecordSource = _
            "SELECT * FROM " & T_SURTIDA & " ORDER BY EsNuevo,NombreCompleto;"
    End With

    Dim H As Control
    Set H = CreateControl(frm.Name, acTextBox, acDetail, , "IdTmp", 0, 0, 100, 100)
    H.Name = "txtIdTmp"
    H.Visible = False

    SICOT_07_BoundSurtida frm, "txtNombreVar", "NombreCompleto", _
                          0, 20, 4100, 320, "", True, 1

    SICOT_07_BoundSurtida frm, "txtCodigoVar", "CodigoBarras", _
                          4150, 20, 1750, 320, "", True, 1

    SICOT_07_BoundSurtida frm, "txtPiezasVar", "Piezas", _
                          5950, 20, 900, 320, "0", False, 2
    frm!txtPiezasVar.AfterUpdate = "=SICOT_07_GuardarPiezasSurtida()"

    Dim pv As Control
    Set pv = CreateControl(frm.Name, acTextBox, acDetail, , , _
                           6900, 20, 1200, 320)
    With pv
        .Name = "txtPrecioVentaVar"
        .ControlSource = "=IIf([EsNuevo],[PrecioVentaSugerido],[PrecioVentaOdoo])"
        .Locked = True
        .TabStop = False
        .BackColor = RGB(248, 250, 252)
        .BorderColor = RGB(225, 229, 233)
        .FontName = "Segoe UI"
        .FontSize = 8
        .Format = "$#,##0.00"
        .TextAlign = 3
    End With

    SICOT_07_BoundSurtida frm, "txtCostoOdooVar", "CosteOdoo", _
                          8150, 20, 1250, 320, "$#,##0.00", True, 3

    SICOT_07_BoundSurtida frm, "txtCostoNuevoVar", "CostoNuevo", _
                          9450, 20, 1250, 320, "$#,##0.00", True, 3

    SICOT_07_BoundSurtida frm, "txtImporteVar", "ImporteAsignado", _
                          10750, 20, 1100, 320, "$#,##0.00", True, 3

    SICOT_07_BoundSurtida frm, "txtEstadoVar", "EstadoCosto", _
                          11900, 20, 600, 320, "", True, 2

    DoCmd.Save acForm, frm.Name

    Dim tmp As String
    tmp = frm.Name
    DoCmd.Close acForm, tmp, acSaveYes
    DoCmd.Rename F_SURTIDA_LISTA, acForm, tmp

    Exit Sub

EH:
    Err.Raise Err.Number, , Err.Description
End Sub

Private Sub SICOT_07_CrearFormularioCajaSurtida()
    On Error GoTo EH

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "SICOT - Distribucion de Caja Surtida"
        .RecordSelectors = False
        .NavigationButtons = False
        .DividingLines = False
        .ScrollBars = 0
        .AutoCenter = True
        .AutoResize = True
        .PopUp = True
        .Modal = True
        .BorderStyle = 1
        .Width = 18100
        .Section(acDetail).Height = 9600
        .Section(acDetail).BackColor = RGB(248, 250, 252)
        .OnLoad = "=SICOT_07_RefrescarCajaSurtida()"
    End With

    SICOT_07_Box frm, "bxHeadS", 0, 0, 18100, 1050, _
                 RGB(5, 48, 82), RGB(5, 48, 82)

    SICOT_07_Label frm, "lblTitS", "CAJA SURTIDA / VARIAS VARIANTES", _
                   450, 230, 6500, 420, 18, C_WHITE, True, 1

    SICOT_07_Label frm, "lblSubS", _
                   "Indique cuantas piezas llegaron de cada sabor. SICOT distribuye automaticamente el importe.", _
                   450, 690, 9500, 260, 9, C_WHITE, False, 1

    SICOT_07_Button frm, "cmdCerrarS", "CERRAR", _
                    16000, 280, 1400, 500, _
                    RGB(255, 255, 255), RGB(5, 48, 82), _
                    "=SICOT_07_CerrarCajaSurtida()"

    ' Resumen superior
    SICOT_07_Label frm, "lblFamiliaS", "FAMILIA / PRODUCTO BASE", _
                   500, 1320, 2300, 230, 8, C_MUTED, True, 1
    SICOT_07_TextBox frm, "txtFamilia", 500, 1580, 4100, 420, True, ""

    SICOT_07_Label frm, "lblEspS", "PIEZAS COMPRA", _
                   4800, 1320, 1400, 230, 8, C_MUTED, True, 1
    SICOT_07_TextBox frm, "txtPiezasEsperadas", 4800, 1580, 1200, 420, True, ""

    SICOT_07_Label frm, "lblDistS", "DISTRIBUIDAS", _
                   6150, 1320, 1300, 230, 8, C_MUTED, True, 1
    SICOT_07_TextBox frm, "txtPiezasDistribuidas", 6150, 1580, 1200, 420, True, ""

    SICOT_07_Label frm, "lblPendS", "PENDIENTES", _
                   7500, 1320, 1300, 230, 8, C_MUTED, True, 1
    SICOT_07_TextBox frm, "txtPiezasPendientes", 7500, 1580, 1200, 420, True, ""

    SICOT_07_Label frm, "lblCostoPS", "COSTO / PIEZA", _
                   8850, 1320, 1500, 230, 8, C_MUTED, True, 1
    SICOT_07_TextBox frm, "txtCostoPiezaCaja", 8850, 1580, 1500, 420, True, ""
    SICOT_07_FormatoMoneda frm, "txtCostoPiezaCaja"

    SICOT_07_Label frm, "lblImpS", "IMPORTE CAJA", _
                   10500, 1320, 1400, 230, 8, C_MUTED, True, 1
    SICOT_07_TextBox frm, "txtImporteCaja", 10500, 1580, 1500, 420, True, ""
    SICOT_07_FormatoMoneda frm, "txtImporteCaja"

    SICOT_07_Label frm, "lblImpDistS", "IMP. DISTRIBUIDO", _
                   12150, 1320, 1600, 230, 8, C_MUTED, True, 1
    SICOT_07_TextBox frm, "txtImporteDistribuido", 12150, 1580, 1500, 420, True, ""
    SICOT_07_FormatoMoneda frm, "txtImporteDistribuido"

    SICOT_07_Label frm, "lblImpPendS", "IMP. PENDIENTE", _
                   13800, 1320, 1500, 230, 8, C_MUTED, True, 1
    SICOT_07_TextBox frm, "txtImportePendiente", 13800, 1580, 1500, 420, True, ""
    SICOT_07_FormatoMoneda frm, "txtImportePendiente"

    SICOT_07_Label frm, "lblPVFamS", "P.V. FAMILIA", _
                   15450, 1320, 1300, 230, 8, C_MUTED, True, 1
    SICOT_07_TextBox frm, "txtPrecioFamilia", 15450, 1580, 1400, 420, True, ""
    SICOT_07_FormatoMoneda frm, "txtPrecioFamilia"

    SICOT_07_Label frm, "lblEstadoDistribucion", "PENDIENTE DE DISTRIBUIR", _
                   500, 2180, 9500, 320, 11, C_AMBER, True, 1

    ' Encabezados de variantes
    SICOT_07_Box frm, "bxListHeadS", 500, 2650, 12500, 430, _
                 RGB(238, 242, 246), RGB(214, 220, 226)

    SICOT_07_Label frm, "hProductoS", "PRODUCTO / VARIANTE", _
                   650, 2750, 3900, 220, 7, C_TEXT, True, 1
    SICOT_07_Label frm, "hCodigoS", "CODIGO", _
                   4700, 2750, 1550, 220, 7, C_TEXT, True, 1
    SICOT_07_Label frm, "hPiezasS", "PIEZAS", _
                   6450, 2750, 750, 220, 7, C_TEXT, True, 2
    SICOT_07_Label frm, "hPVS", "P.VENTA", _
                   7350, 2750, 950, 220, 7, C_TEXT, True, 2
    SICOT_07_Label frm, "hCostoOS", "COSTO ODOO", _
                   8500, 2750, 1050, 220, 7, C_TEXT, True, 2
    SICOT_07_Label frm, "hCostoNS", "COSTO NUEVO", _
                   9800, 2750, 1100, 220, 7, C_TEXT, True, 2
    SICOT_07_Label frm, "hImporteVS", "IMPORTE", _
                   11100, 2750, 900, 220, 7, C_TEXT, True, 2
    SICOT_07_Label frm, "hEstadoS", "ESTADO", _
                   12200, 2750, 650, 220, 7, C_TEXT, True, 2

    Dim subc As Control
    Set subc = CreateControl(frm.Name, acSubform, acDetail, , , _
                             500, 3100, 12500, 3500)

    With subc
        .Name = "subVariantes"
        .SourceObject = "Form." & F_SURTIDA_LISTA
        .LinkMasterFields = ""
        .LinkChildFields = ""
        .BorderColor = RGB(205, 212, 219)
        .SpecialEffect = 0
    End With

    ' Nueva variante
    SICOT_07_Box frm, "bxNuevaS", 13300, 2650, 4200, 3950, _
                 RGB(252, 249, 255), RGB(184, 162, 208)

    SICOT_07_Label frm, "lblNuevaSTit", "NUEVA VARIANTE / SABOR", _
                   13550, 2910, 3400, 260, 10, C_PURPLE, True, 1

    SICOT_07_Label frm, "lblNuevaVar", "SABOR / VARIANTE", _
                   13550, 3410, 1800, 220, 8, C_MUTED, True, 1
    SICOT_07_TextBox frm, "txtNuevaVariante", _
                     13550, 3670, 3300, 420, False, ""

    SICOT_07_Label frm, "lblCodVar", "CODIGO DE BARRAS", _
                   13550, 4260, 1800, 220, 8, C_MUTED, True, 1
    SICOT_07_TextBox frm, "txtNuevoCodigoSurtida", _
                     13550, 4520, 3300, 420, False, ""

    SICOT_07_Label frm, "lblCostoFamO", "COSTO ODOO FAMILIA", _
                   13550, 5110, 1900, 220, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtCostoFamiliaOdoo", _
                     13550, 5370, 1500, 420, True, ""
    SICOT_07_FormatoMoneda frm, "txtCostoFamiliaOdoo"

    SICOT_07_Label frm, "lblCostoFamN", "COSTO NUEVO", _
                   15350, 5110, 1500, 220, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtCostoNuevoFamilia", _
                     15350, 5370, 1500, 420, True, ""
    SICOT_07_FormatoMoneda frm, "txtCostoNuevoFamilia"

    SICOT_07_Label frm, "lblPVSugNueva", "PRECIO VENTA SUGERIDO", _
                   13550, 5900, 2100, 220, 8, C_MUTED, True, 1

    SICOT_07_TextBox frm, "txtPrecioSugeridoNueva", _
                     13550, 6160, 3300, 420, True, ""
    SICOT_07_FormatoMoneda frm, "txtPrecioSugeridoNueva"

    SICOT_07_Button frm, "cmdNuevaVar", "AGREGAR NUEVA VARIANTE", _
                    13550, 6730, 3300, 480, _
                    RGB(102, 67, 148), C_WHITE, _
                    "=SICOT_07_AgregarNuevaVarianteSurtida()"

    SICOT_07_Label frm, "lblNotaNueva", _
                   "SOLO la variante nueva usa este precio sugerido. " & _
                   "Las variantes existentes que suban siguen enviandose " & _
                   "al reporte de CAMBIO DE PRECIO.", _
                   13350, 7350, 4050, 850, 8, C_PURPLE, True, 1

    SICOT_07_Button frm, "cmdRegistrarS", "AGREGAR CAJA SURTIDA AL TICKET", _
                    11000, 8100, 6100, 650, _
                    RGB(39, 128, 79), C_WHITE, _
                    "=SICOT_07_RegistrarCajaSurtida()"

    SICOT_07_Label frm, "lblAyudaS", _
                   "Solo se guardaran como productos individuales los sabores con piezas mayores que cero.", _
                   500, 8160, 9800, 380, 9, C_MUTED, False, 1

    DoCmd.Save acForm, frm.Name

    Dim tmp As String
    tmp = frm.Name
    DoCmd.Close acForm, tmp, acSaveYes
    DoCmd.Rename F_SURTIDA, acForm, tmp

    Exit Sub

EH:
    Err.Raise Err.Number, , Err.Description
End Sub

Private Sub SICOT_07_BoundSurtida(ByVal frm As Form, _
                                  ByVal nombre As String, _
                                  ByVal campo As String, _
                                  ByVal L As Long, _
                                  ByVal T As Long, _
                                  ByVal W As Long, _
                                  ByVal H As Long, _
                                  ByVal Formato As String, _
                                  ByVal bloqueado As Boolean, _
                                  ByVal alineacion As Integer)

    Dim c As Control
    Set c = CreateControl(frm.Name, acTextBox, acDetail, , campo, L, T, W, H)

    With c
        .Name = nombre
        .FontName = "Segoe UI"
        .FontSize = 8
        .BackColor = IIf(bloqueado, RGB(248, 250, 252), RGB(255, 255, 255))
        .ForeColor = C_TEXT
        .BorderColor = RGB(225, 229, 233)
        .SpecialEffect = 0
        .Locked = bloqueado
        .TabStop = Not bloqueado
        .TextAlign = alineacion

        If Len(Formato) > 0 Then .Format = Formato
    End With
End Sub

' ==============================================================================
' MERCANCIA GRATIS / BONIFICACION
' ==============================================================================
Public Function SICOT_07_ToggleBonificacion() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_CAP)

    Dim esGratis As Boolean
    esGratis = CBool(Nz(frm!chkBonificacion, False))

    If esGratis Then
        frm!txtImporteBase = 0
        frm!chkIEPS = False
        frm!txtImporteBase.Locked = True
        frm!chkIEPS.Enabled = False
    Else
        frm!txtImporteBase.Locked = False
        frm!chkIEPS.Enabled = True
    End If

    SICOT_07_RecalcularLinea
    SICOT_07_ToggleBonificacion = True
    Exit Function

EH:
    MsgBox "No fue posible cambiar el estado de bonificacion." & vbCrLf & _
           Err.Description, vbExclamation, "SICOT"
End Function

' ==============================================================================
' CALCULOS
' ==============================================================================
Public Function SICOT_07_RecalcularLinea() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_CAP)

    Dim cantidad As Double
    Dim piezasPorPres As Long
    Dim totalPiezas As Double
    Dim importeBase As Currency
    Dim importeConIEPS As Currency
    Dim costoPres As Currency
    Dim costoPieza As Currency

    cantidad = CDbl(Nz(frm!txtCantidad, 0))

    If IsNull(frm!cboPresentacion) Then
        piezasPorPres = 0
    Else
        piezasPorPres = CLng(Nz(frm!cboPresentacion.Column(2), 0))
    End If

    totalPiezas = cantidad * piezasPorPres
    frm!txtTotalPiezas = totalPiezas

    If CBool(Nz(frm!chkBonificacion, False)) Then
        importeBase = 0
        frm!txtImporteBase = 0
        frm!chkIEPS = False
    Else
        importeBase = CCur(Nz(frm!txtImporteBase, 0))
    End If

    If CBool(Nz(frm!chkIEPS, False)) Then
        importeConIEPS = CCur(Round(importeBase * 1.08, 4))
    Else
        importeConIEPS = importeBase
    End If

    frm!txtImporteConIEPS = importeConIEPS

    If cantidad > 0 Then
        costoPres = importeConIEPS / cantidad
    Else
        costoPres = 0
    End If

    If totalPiezas > 0 Then
        costoPieza = importeConIEPS / totalPiezas
    Else
        costoPieza = 0
    End If

    frm!txtCostoPresentacion = costoPres
    frm!txtCostoPieza = costoPieza

    ' Comparacion visible: el valor debe mostrarse aunque no haya alerta.
    If IsNull(frm!txtCosteOdoo) Then
        frm!txtCompOdoo = Null
    Else
        frm!txtCompOdoo = CCur(Nz(frm!txtCosteOdoo, 0))
    End If

    SICOT_07_EvaluarCosto costoPieza

    SICOT_07_RecalcularLinea = True
    Exit Function

EH:
    MsgBox "No fue posible recalcular la linea." & vbCrLf & Err.Description, _
           vbExclamation, "SICOT"
End Function

Private Sub SICOT_07_EvaluarCosto(ByVal costoNuevo As Currency)

    Dim frm As Form
    Set frm = Forms(F_CAP)

    Dim viejo As Currency
    viejo = CCur(Nz(frm!txtCosteOdoo, 0))

    frm!txtDiferenciaCosto = Null
    frm!lblAlertaCosto.Caption = ""
    frm!lblDif.Caption = "DIFERENCIA"

    ' Apariencia normal
    frm!txtDiferenciaCosto.BackColor = RGB(240, 243, 246)
    frm!txtDiferenciaCosto.ForeColor = C_TEXT
    frm!txtDiferenciaCosto.FontBold = False
    frm!lblDif.ForeColor = C_MUTED

    If viejo <= 0 Then Exit Sub
    If costoNuevo <= 0 Then Exit Sub

    frm!txtCompOdoo = viejo

    Dim diferencia As Currency
    Dim pct As Double
    Dim umbral As Double

    diferencia = costoNuevo - viejo
    pct = (diferencia / viejo) * 100

    frm!txtDiferenciaCosto = diferencia
    frm!lblDif.Caption = "DIFERENCIA  " & SICOT_07_SignoPct(pct)

    umbral = Nz(DLookup("UmbralAlertaCostoPct", "SICOT_CONFIG"), 0)
    If umbral <= 0 Then umbral = 15

    If pct >= umbral Then

        frm!txtDiferenciaCosto.BackColor = RGB(255, 226, 226)
        frm!txtDiferenciaCosto.ForeColor = RGB(180, 43, 48)
        frm!txtDiferenciaCosto.FontBold = True
        frm!lblDif.ForeColor = RGB(180, 43, 48)
        frm!lblAlertaCosto.ForeColor = RGB(180, 43, 48)

        frm!lblAlertaCosto.Caption = _
            "REVISAR CAPTURA: el costo subio " & _
            Format(pct, "0.00") & "%. Revise cantidad, presentacion e importe."

    ElseIf pct <= -umbral Then

        frm!txtDiferenciaCosto.BackColor = RGB(255, 247, 214)
        frm!txtDiferenciaCosto.ForeColor = RGB(180, 110, 0)
        frm!txtDiferenciaCosto.FontBold = True
        frm!lblDif.ForeColor = RGB(180, 110, 0)
        frm!lblAlertaCosto.ForeColor = RGB(180, 110, 0)

        frm!lblAlertaCosto.Caption = _
            "REVISAR CAPTURA: el costo bajo " & _
            Format(Abs(pct), "0.00") & "%. Revise cantidad, presentacion e importe."

    End If
End Sub

Private Function SICOT_07_SignoPct(ByVal pct As Double) As String

    If pct > 0 Then
        SICOT_07_SignoPct = "+" & Format(pct, "0.00") & "%"
    Else
        SICOT_07_SignoPct = Format(pct, "0.00") & "%"
    End If
End Function

Private Function SICOT_07_RequiereConfirmacionCosto() As Boolean
    On Error GoTo SALIR

    Dim frm As Form
    Set frm = Forms(F_CAP)

    Dim costeOdoo As Currency
    Dim costeNuevo As Currency
    Dim pct As Double
    Dim umbral As Double

    costeOdoo = CCur(Nz(frm!txtCosteOdoo, 0))
    costeNuevo = CCur(Nz(frm!txtCostoPieza, 0))

    If costeOdoo <= 0 Then Exit Function
    If costeNuevo <= 0 Then Exit Function

    pct = ((costeNuevo - costeOdoo) / costeOdoo) * 100

    umbral = Nz(DLookup("UmbralAlertaCostoPct", "SICOT_CONFIG"), 0)
    If umbral <= 0 Then umbral = 15

    SICOT_07_RequiereConfirmacionCosto = (Abs(pct) >= umbral)

SALIR:
End Function

Private Function SICOT_07_ConfirmarDiferenciaCosto() As Boolean
    On Error GoTo EH

    If Not SICOT_07_RequiereConfirmacionCosto() Then
        SICOT_07_ConfirmarDiferenciaCosto = True
        Exit Function
    End If

    Dim frm As Form
    Set frm = Forms(F_CAP)

    Dim costeOdoo As Currency
    Dim costeNuevo As Currency
    Dim diferencia As Currency
    Dim pct As Double
    Dim msg As String

    costeOdoo = CCur(Nz(frm!txtCosteOdoo, 0))
    costeNuevo = CCur(Nz(frm!txtCostoPieza, 0))
    diferencia = costeNuevo - costeOdoo
    pct = (diferencia / costeOdoo) * 100

    msg = "DIFERENCIA IMPORTANTE CONTRA ODOO" & vbCrLf & vbCrLf
    msg = msg & "Costo Odoo: " & FormatCurrency(costeOdoo, 2) & vbCrLf
    msg = msg & "Costo calculado por pieza: " & FormatCurrency(costeNuevo, 2) & vbCrLf
    msg = msg & "Diferencia: " & FormatCurrency(diferencia, 2) & _
          " (" & SICOT_07_SignoPct(pct) & ")" & vbCrLf & vbCrLf
    msg = msg & "Revise:" & vbCrLf
    msg = msg & "- Cantidad comprada" & vbCrLf
    msg = msg & "- Presentacion" & vbCrLf
    msg = msg & "- Importe pagado" & vbCrLf & vbCrLf
    msg = msg & "¿Ya reviso los datos y confirma que son correctos?"

    If MsgBox(msg, vbExclamation + vbYesNo + vbDefaultButton2, _
              "SICOT - Validacion de costo") = vbYes Then
        SICOT_07_ConfirmarDiferenciaCosto = True
    Else
        SICOT_07_ConfirmarDiferenciaCosto = False

        On Error Resume Next
        frm!txtCantidad.SetFocus
        On Error GoTo 0
    End If

    Exit Function

EH:
    SICOT_07_ConfirmarDiferenciaCosto = False
End Function

' ==============================================================================
' AGREGAR / MODIFICAR
' ==============================================================================
Public Function SICOT_07_AgregarOModificarLinea() As Boolean
    On Error GoTo EH

    If CBool(Nz(Forms(F_CAP)!chkCajaSurtida, False)) Then
        SICOT_07_AbrirCajaSurtida
        SICOT_07_AgregarOModificarLinea = True
        Exit Function
    End If

    If Not SICOT_07_ValidarLinea Then Exit Function

    SICOT_07_AsegurarTicket
    SICOT_07_ActualizarTicket
    SICOT_07_RecalcularLinea

    ' Si la diferencia contra Odoo es importante,
    ' obligar a revisar antes de agregar/modificar.
    If Not SICOT_07_ConfirmarDiferenciaCosto() Then
        Exit Function
    End If

    Dim frm As Form
    Set frm = Forms(F_CAP)

    Dim id As Long
    id = CLng(Nz(frm!txtIdDetalle, 0))

    If id = 0 Then
        SICOT_07_InsertarLinea
    Else
        SICOT_07_ActualizarLinea id
    End If

    SICOT_07_RefrescarDetalle
    SICOT_07_CambiarModo M_CODIGO

    SICOT_07_AgregarOModificarLinea = True
    Exit Function

EH:
    MsgBox "No fue posible guardar el producto." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Function

Private Function SICOT_07_ValidarLinea() As Boolean

    Dim frm As Form
    Set frm = Forms(F_CAP)

    If Len(Trim$(Nz(frm!cboProveedor, ""))) = 0 Then
        MsgBox "Seleccione el proveedor.", vbExclamation, "SICOT"
        frm!cboProveedor.SetFocus
        Exit Function
    End If

    If Not IsNumeric(Nz(frm!txtTotalTicket, "")) Then
        MsgBox "Capture el total pagado del ticket.", vbExclamation, "SICOT"
        frm!txtTotalTicket.SetFocus
        Exit Function
    End If

    If UCase$(Nz(frm!txtModo, "")) = M_NUEVO Then

        SICOT_07_ArmarNombreNuevo

        If Len(Trim$(Nz(frm!txtNuevoNombre, ""))) = 0 Then
            MsgBox "Capture el nombre del producto nuevo.", vbExclamation, "SICOT"
            frm!txtNuevoNombre.SetFocus
            Exit Function
        End If

        If Len(Trim$(Nz(frm!txtCodigoNuevoProducto, ""))) = 0 Then
            MsgBox "Capture el codigo de barras.", vbExclamation, "SICOT"
            frm!txtCodigoNuevoProducto.SetFocus
            Exit Function
        End If

        If Not IsNumeric(Nz(frm!txtPrecioSugerido, "")) Then
            MsgBox "Capture el precio de venta sugerido.", vbExclamation, "SICOT"
            frm!txtPrecioSugerido.SetFocus
            Exit Function
        End If

    Else

        If CLng(Nz(frm!txtIdProductoOdoo, 0)) = 0 Then
            MsgBox "Busque y seleccione un producto.", vbExclamation, "SICOT"
            Exit Function
        End If

    End If

    If Not IsNumeric(Nz(frm!txtCantidad, "")) Then
        MsgBox "Capture la cantidad comprada.", vbExclamation, "SICOT"
        frm!txtCantidad.SetFocus
        Exit Function
    End If

    If CDbl(frm!txtCantidad) <= 0 Then
        MsgBox "La cantidad debe ser mayor a cero.", vbExclamation, "SICOT"
        frm!txtCantidad.SetFocus
        Exit Function
    End If

    If IsNull(frm!cboPresentacion) Then
        MsgBox "Seleccione la presentacion.", vbExclamation, "SICOT"
        frm!cboPresentacion.SetFocus
        Exit Function
    End If

    If Not IsNumeric(Nz(frm!txtImporteBase, "")) Then
        MsgBox "Capture el importe pagado del producto.", vbExclamation, "SICOT"
        frm!txtImporteBase.SetFocus
        Exit Function
    End If

    If Not CBool(Nz(frm!chkBonificacion, False)) Then
        If CCur(frm!txtImporteBase) <= 0 Then
            MsgBox "El importe debe ser mayor a cero.", vbExclamation, "SICOT"
            Exit Function
        End If
    Else
        frm!txtImporteBase = 0
        frm!chkIEPS = False
    End If

    If CBool(Nz(frm!chkCambioCodigo, False)) Then

        If Len(Trim$(Nz(frm!txtNuevoCodigo, ""))) = 0 Then
            MsgBox "Capture el nuevo codigo de barras.", vbExclamation, "SICOT"
            frm!txtNuevoCodigo.SetFocus
            Exit Function
        End If

    End If

    SICOT_07_ValidarLinea = True
End Function

Private Sub SICOT_07_InsertarLinea()

    Dim frm As Form
    Set frm = Forms(F_CAP)

    Dim idTicket As Long
    idTicket = CLng(frm!txtIdTicket)

    Dim renglon As Long
    renglon = Nz(DMax("Renglon", "SICOT_TICKET_DETALLE", _
              "IdTicket=" & idTicket), 0) + 1

    Dim modo As String
    modo = UCase$(Nz(frm!txtModo, M_CODIGO))

    Dim esNuevo As Boolean
    esNuevo = (modo = M_NUEVO)

    Dim codigoOriginal As String
    Dim codigoActual As String

    codigoOriginal = Trim$(Nz(frm!txtCodigoProducto, ""))
    codigoActual = codigoOriginal

    If esNuevo Then
        codigoActual = Trim$(Nz(frm!txtCodigoNuevoProducto, ""))
    End If

    If CBool(Nz(frm!chkCambioCodigo, False)) Then
        codigoActual = Trim$(Nz(frm!txtNuevoCodigo, ""))
    End If

    Dim sql As String
    sql = SICOT_07_SQLInsertDetalle(idTicket, renglon, modo, esNuevo, _
                                    codigoOriginal, codigoActual)

    CurrentDb.Execute sql

    Dim idDetalle As Long
    idDetalle = Nz(DMax("IdDetalle", "SICOT_TICKET_DETALLE"), 0)

    SICOT_07_CrearPendientes idDetalle
End Sub

Private Function SICOT_07_SQLInsertDetalle(ByVal idTicket As Long, _
                                           ByVal renglon As Long, _
                                           ByVal modo As String, _
                                           ByVal esNuevo As Boolean, _
                                           ByVal codigoOriginal As String, _
                                           ByVal codigoActual As String) As String

    Dim frm As Form
    Set frm = Forms(F_CAP)

    Dim s As String

    s = "INSERT INTO SICOT_TICKET_DETALLE ("
    s = s & "IdTicket,Renglon,TipoBusqueda,IdProductoOdoo,EsNuevoProducto,"
    s = s & "CodigoBarrasOriginal,CodigoBarrasActual,CambioCodigoBarras,"
    s = s & "NombreBase,SaborVariante,Contenido,NombreCompleto,"
    s = s & "PrecioVentaOdoo,PrecioVentaSugerido,CantidadComprada,"
    s = s & "IdPresentacion,PresentacionSnapshot,PiezasPorPresentacion,"
    s = s & "TotalPiezas,ImporteBase,EsBonificacion,AplicaIEPS,TasaIEPS,"
    s = s & "ImporteIEPS,ImporteConIEPS,CostoPorPresentacion,"
    s = s & "CostoPorPieza,CosteOdoo,DiferenciaCoste,"
    s = s & "DiferenciaCostePct,AlertaDiferenciaCoste,FechaAlta"
    s = s & ") VALUES ("

    s = s & idTicket & ","
    s = s & renglon & ","
    s = s & "'" & modo & "',"

    If esNuevo Then
        s = s & "Null,"
    Else
        s = s & CLng(Nz(frm!txtIdProductoOdoo, 0)) & ","
    End If

    s = s & SICOT_07_BoolSQL(esNuevo) & ","
    s = s & SICOT_07_SQLNull(codigoOriginal) & ","
    s = s & SICOT_07_SQLNull(codigoActual) & ","
    s = s & SICOT_07_BoolSQL(CBool(Nz(frm!chkCambioCodigo, False))) & ","
    s = s & SICOT_07_SQLNull(Trim$(Nz(frm!txtNuevoNombre, ""))) & ","
    s = s & SICOT_07_SQLNull(Trim$(Nz(frm!txtNuevoSabor, ""))) & ","
    s = s & SICOT_07_SQLNull(Trim$(Nz(frm!txtNuevoContenido, ""))) & ","
    s = s & "'" & SICOT_07_SQL(Trim$(Nz(frm!txtNombreProducto, ""))) & "',"
    s = s & SICOT_07_NumOrNull(frm!txtPrecioVentaOdoo) & ","
    s = s & SICOT_07_NumOrNull(frm!txtPrecioSugerido) & ","
    s = s & SICOT_07_NumSQL(CDbl(frm!txtCantidad)) & ","
    s = s & CLng(frm!cboPresentacion.Column(0)) & ","
    s = s & "'" & SICOT_07_SQL(frm!cboPresentacion.Column(1)) & "',"
    s = s & CLng(frm!cboPresentacion.Column(2)) & ","
    s = s & SICOT_07_NumSQL(CDbl(frm!txtTotalPiezas)) & ","
    s = s & SICOT_07_NumSQL(CCur(frm!txtImporteBase)) & ","
    s = s & SICOT_07_BoolSQL(CBool(Nz(frm!chkBonificacion, False))) & ","
    s = s & SICOT_07_BoolSQL(CBool(Nz(frm!chkIEPS, False))) & ","

    If CBool(Nz(frm!chkIEPS, False)) Then
        s = s & "0.08,"
    Else
        s = s & "0,"
    End If

    s = s & SICOT_07_NumSQL(CCur(Nz(frm!txtImporteConIEPS, 0)) - _
                            CCur(Nz(frm!txtImporteBase, 0))) & ","

    s = s & SICOT_07_NumSQL(CCur(frm!txtImporteConIEPS)) & ","
    s = s & SICOT_07_NumSQL(CCur(frm!txtCostoPresentacion)) & ","
    s = s & SICOT_07_NumSQL(CCur(frm!txtCostoPieza)) & ","
    s = s & SICOT_07_NumOrNull(frm!txtCosteOdoo) & ","
    s = s & SICOT_07_NumOrNull(frm!txtDiferenciaCosto) & ","
    s = s & SICOT_07_PctSQL() & ","
    s = s & SICOT_07_BoolSQL(Len(Trim$(Nz(frm!lblAlertaCosto.Caption, ""))) > 0) & ","
    s = s & "Now())"

    SICOT_07_SQLInsertDetalle = s
End Function

Private Sub SICOT_07_ActualizarLinea(ByVal idDetalle As Long)

    Dim frm As Form
    Set frm = Forms(F_CAP)

    Dim modo As String
    modo = UCase$(Nz(frm!txtModo, M_CODIGO))

    Dim esNuevo As Boolean
    esNuevo = (modo = M_NUEVO)

    Dim codigoOriginal As String
    Dim codigoActual As String

    codigoOriginal = Trim$(Nz(frm!txtCodigoProducto, ""))
    codigoActual = codigoOriginal

    If esNuevo Then
        codigoActual = Trim$(Nz(frm!txtCodigoNuevoProducto, ""))
    End If

    If CBool(Nz(frm!chkCambioCodigo, False)) Then
        codigoActual = Trim$(Nz(frm!txtNuevoCodigo, ""))
    End If

    Dim s As String

    s = "UPDATE SICOT_TICKET_DETALLE SET "
    s = s & "TipoBusqueda='" & modo & "',"

    If esNuevo Then
        s = s & "IdProductoOdoo=Null,"
    Else
        s = s & "IdProductoOdoo=" & CLng(Nz(frm!txtIdProductoOdoo, 0)) & ","
    End If

    s = s & "EsNuevoProducto=" & SICOT_07_BoolSQL(esNuevo) & ","
    s = s & "CodigoBarrasOriginal=" & SICOT_07_SQLNull(codigoOriginal) & ","
    s = s & "CodigoBarrasActual=" & SICOT_07_SQLNull(codigoActual) & ","
    s = s & "CambioCodigoBarras=" & SICOT_07_BoolSQL(CBool(Nz(frm!chkCambioCodigo, False))) & ","
    s = s & "NombreBase=" & SICOT_07_SQLNull(Trim$(Nz(frm!txtNuevoNombre, ""))) & ","
    s = s & "SaborVariante=" & SICOT_07_SQLNull(Trim$(Nz(frm!txtNuevoSabor, ""))) & ","
    s = s & "Contenido=" & SICOT_07_SQLNull(Trim$(Nz(frm!txtNuevoContenido, ""))) & ","
    s = s & "NombreCompleto='" & SICOT_07_SQL(Trim$(Nz(frm!txtNombreProducto, ""))) & "',"
    s = s & "PrecioVentaOdoo=" & SICOT_07_NumOrNull(frm!txtPrecioVentaOdoo) & ","
    s = s & "PrecioVentaSugerido=" & SICOT_07_NumOrNull(frm!txtPrecioSugerido) & ","
    s = s & "CantidadComprada=" & SICOT_07_NumSQL(CDbl(frm!txtCantidad)) & ","
    s = s & "IdPresentacion=" & CLng(frm!cboPresentacion.Column(0)) & ","
    s = s & "PresentacionSnapshot='" & SICOT_07_SQL(frm!cboPresentacion.Column(1)) & "',"
    s = s & "PiezasPorPresentacion=" & CLng(frm!cboPresentacion.Column(2)) & ","
    s = s & "TotalPiezas=" & SICOT_07_NumSQL(CDbl(frm!txtTotalPiezas)) & ","
    s = s & "ImporteBase=" & SICOT_07_NumSQL(CCur(frm!txtImporteBase)) & ","
    s = s & "EsBonificacion=" & SICOT_07_BoolSQL(CBool(Nz(frm!chkBonificacion, False))) & ","
    s = s & "AplicaIEPS=" & SICOT_07_BoolSQL(CBool(Nz(frm!chkIEPS, False))) & ","

    If CBool(Nz(frm!chkIEPS, False)) Then
        s = s & "TasaIEPS=0.08,"
    Else
        s = s & "TasaIEPS=0,"
    End If

    s = s & "ImporteIEPS=" & _
        SICOT_07_NumSQL(CCur(Nz(frm!txtImporteConIEPS, 0)) - _
        CCur(Nz(frm!txtImporteBase, 0))) & ","

    s = s & "ImporteConIEPS=" & SICOT_07_NumSQL(CCur(frm!txtImporteConIEPS)) & ","
    s = s & "CostoPorPresentacion=" & SICOT_07_NumSQL(CCur(frm!txtCostoPresentacion)) & ","
    s = s & "CostoPorPieza=" & SICOT_07_NumSQL(CCur(frm!txtCostoPieza)) & ","
    s = s & "CosteOdoo=" & SICOT_07_NumOrNull(frm!txtCosteOdoo) & ","
    s = s & "DiferenciaCoste=" & SICOT_07_NumOrNull(frm!txtDiferenciaCosto) & ","
    s = s & "DiferenciaCostePct=" & SICOT_07_PctSQL() & ","
    s = s & "AlertaDiferenciaCoste=" & _
        SICOT_07_BoolSQL(Len(Trim$(Nz(frm!lblAlertaCosto.Caption, ""))) > 0) & ","

    s = s & "FechaModificacion=Now() "
    s = s & "WHERE IdDetalle=" & idDetalle

    CurrentDb.Execute s

    CurrentDb.Execute "DELETE FROM SICOT_NUEVOS_PRODUCTOS WHERE IdDetalle=" & idDetalle
    CurrentDb.Execute "DELETE FROM SICOT_CAMBIOS_CODIGO WHERE IdDetalle=" & idDetalle
    CurrentDb.Execute "DELETE FROM SICOT_CAMBIOS_PRECIO WHERE IdDetalle=" & idDetalle

    SICOT_07_CrearPendientes idDetalle
End Sub

Private Sub SICOT_07_CrearPendientes(ByVal idDetalle As Long)

    Dim frm As Form
    Set frm = Forms(F_CAP)

    Dim modo As String
    modo = UCase$(Nz(frm!txtModo, M_CODIGO))

    If modo = M_NUEVO Then

        CurrentDb.Execute _
            "INSERT INTO SICOT_NUEVOS_PRODUCTOS " & _
            "(IdDetalle,Estado,FechaGenerado) VALUES (" & _
            idDetalle & ",'PENDIENTE',Now())"

    End If

    If CBool(Nz(frm!chkCambioCodigo, False)) Then

        CurrentDb.Execute _
            "INSERT INTO SICOT_CAMBIOS_CODIGO " & _
            "(IdDetalle,CodigoAnterior,CodigoNuevo,Estado,FechaGenerado) VALUES (" & _
            idDetalle & "," & _
            SICOT_07_SQLNull(Trim$(Nz(frm!txtCodigoProducto, ""))) & "," & _
            SICOT_07_SQLNull(Trim$(Nz(frm!txtNuevoCodigo, ""))) & "," & _
            "'PENDIENTE',Now())"

    End If

    SICOT_07_CrearCambioPrecio idDetalle
End Sub

Private Sub SICOT_07_CrearCambioPrecio(ByVal idDetalle As Long)

    Dim frm As Form
    Set frm = Forms(F_CAP)

    If UCase$(Nz(frm!txtModo, "")) = M_NUEVO Then Exit Sub
    If CBool(Nz(frm!chkBonificacion, False)) Then Exit Sub

    Dim costeAnterior As Currency
    Dim costeNuevo As Currency
    Dim precioAnterior As Currency

    costeAnterior = CCur(Nz(frm!txtCosteOdoo, 0))
    costeNuevo = CCur(Nz(frm!txtCostoPieza, 0))
    precioAnterior = CCur(Nz(frm!txtPrecioVentaOdoo, 0))

    If costeAnterior <= 0 Then Exit Sub
    If costeNuevo <= costeAnterior Then Exit Sub

    Dim diferencia As Currency
    Dim nuevoPV As Currency

    diferencia = costeNuevo - costeAnterior
    nuevoPV = precioAnterior + diferencia

    Dim s As String

    s = "INSERT INTO SICOT_CAMBIOS_PRECIO ("
    s = s & "IdDetalle,CosteAnteriorOdoo,CosteNuevoTicket,DiferenciaCoste,"
    s = s & "PrecioVentaAnteriorOdoo,PrecioVentaNuevoCalculado,"
    s = s & "Estado,FechaGenerado"
    s = s & ") VALUES ("

    s = s & idDetalle & ","
    s = s & SICOT_07_NumSQL(costeAnterior) & ","
    s = s & SICOT_07_NumSQL(costeNuevo) & ","
    s = s & SICOT_07_NumSQL(diferencia) & ","
    s = s & SICOT_07_NumSQL(precioAnterior) & ","
    s = s & SICOT_07_NumSQL(nuevoPV) & ","
    s = s & "'PENDIENTE',Now())"

    CurrentDb.Execute s
End Sub

' ==============================================================================
' DETALLE
' ==============================================================================
Public Sub SICOT_07_RefrescarDetalle()
    On Error Resume Next

    Dim frm As Form
    Set frm = Forms(F_CAP)

    Dim id As Long
    id = CLng(Nz(frm!txtIdTicket, 0))

    Dim s As String

    s = "SELECT IdDetalle,"
    s = s & "IIf(Nz([EsBonificacion],False),[NombreCompleto] & '  [GRATIS / BONIFICACION]',[NombreCompleto]) AS [Producto],"
    s = s & "IIf([TipoBusqueda]='SURTIDA',[TotalPiezas],[CantidadComprada]) AS [Cantidad],"
    s = s & "IIf([TipoBusqueda]='SURTIDA','PIEZA (CAJA SURTIDA)',[PresentacionSnapshot]) AS [Presentacion],"
    s = s & "TotalPiezas AS [Piezas],"
    s = s & "Format([ImporteConIEPS],'$#,##0.00') AS [Importe],"
    s = s & "Format([CostoPorPresentacion],'$#,##0.00') AS [Costo presentacion],"
    s = s & "Format([CostoPorPieza],'$#,##0.00') AS [Costo pieza],"
    s = s & "Format([CosteOdoo],'$#,##0.00') AS [Costo Odoo] "
    s = s & "FROM SICOT_TICKET_DETALLE "

    If id = 0 Then
        s = s & "WHERE 1=0;"
    Else
        s = s & "WHERE IdTicket=" & id & " ORDER BY Renglon;"
    End If

    frm!lstDetalle.RowSource = s
    frm!lstDetalle.Requery

    SICOT_07_RecalcularTotales
End Sub

Public Function SICOT_07_EditarLinea() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_CAP)

    If IsNull(frm!lstDetalle) Then
        MsgBox "Seleccione una linea.", vbInformation, "SICOT"
        Exit Function
    End If

    Dim id As Long
    id = CLng(frm!lstDetalle.Column(0))

    Dim rs As Object
    Set rs = CurrentDb.OpenRecordset( _
        "SELECT * FROM SICOT_TICKET_DETALLE WHERE IdDetalle=" & id)

    If rs.EOF Then
        rs.Close
        Exit Function
    End If

    Dim modo As String
    modo = Nz(rs!TipoBusqueda, M_CODIGO)

    SICOT_07_CambiarModo modo

    frm!txtIdDetalle = id
    frm!txtIdProductoOdoo = Nz(rs!IdProductoOdoo, 0)
    frm!txtCodigoProducto = Nz(rs!CodigoBarrasOriginal, "")
    frm!txtNombreProducto = Nz(rs!nombreCompleto, "")
    frm!txtCosteOdoo = Nz(rs!costeOdoo, Null)
    frm!txtPrecioVentaOdoo = Nz(rs!PrecioVentaOdoo, Null)

    If IsNull(frm!txtCosteOdoo) Then
        frm!txtCompOdoo = Null
    Else
        frm!txtCompOdoo = CCur(Nz(frm!txtCosteOdoo, 0))
    End If

    frm!txtNuevoNombre = Nz(rs!nombreBase, "")
    frm!txtNuevoSabor = Nz(rs!SaborVariante, "")
    frm!txtNuevoContenido = Nz(rs!contenido, "")
    frm!txtPrecioSugerido = Nz(rs!PrecioVentaSugerido, Null)
    frm!txtCodigoNuevoProducto = Nz(rs!CodigoBarrasActual, "")
    frm!txtNombreCompletoNuevo = Nz(rs!nombreCompleto, "")

    frm!chkCambioCodigo = Nz(rs!CambioCodigoBarras, False)

    If Nz(rs!CambioCodigoBarras, False) Then
        frm!txtNuevoCodigo = Nz(rs!CodigoBarrasActual, "")
        frm!txtNuevoCodigo.Visible = True
    End If

    frm!txtCantidad = Nz(rs!CantidadComprada, 0)
    frm!cboPresentacion = Nz(rs!IdPresentacion, Null)
    frm!txtTotalPiezas = Nz(rs!totalPiezas, 0)
    frm!txtImporteBase = Nz(rs!importeBase, 0)
    frm!chkBonificacion = Nz(rs!EsBonificacion, False)
    frm!chkIEPS = Nz(rs!aplicaIEPS, False)
    frm!txtImporteConIEPS = Nz(rs!importeConIEPS, 0)
    frm!txtCostoPresentacion = Nz(rs!CostoPorPresentacion, 0)
    frm!txtCostoPieza = Nz(rs!CostoPorPieza, 0)
    frm!txtDiferenciaCosto = Nz(rs!DiferenciaCoste, Null)

    rs.Close

    SICOT_07_ToggleBonificacion

    SICOT_07_EditarLinea = True
    Exit Function

EH:
    MsgBox "No fue posible editar la linea." & vbCrLf & Err.Description, _
           vbExclamation, "SICOT"
End Function

Public Function SICOT_07_EliminarLinea() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_CAP)

    If IsNull(frm!lstDetalle) Then
        MsgBox "Seleccione una linea.", vbInformation, "SICOT"
        Exit Function
    End If

    Dim id As Long
    id = CLng(frm!lstDetalle.Column(0))

    If MsgBox("¿Eliminar este producto del ticket?", _
              vbQuestion + vbYesNo + vbDefaultButton2, _
              "SICOT") <> vbYes Then
        Exit Function
    End If

    CurrentDb.Execute "DELETE FROM SICOT_CAMBIOS_PRECIO WHERE IdDetalle=" & id
    CurrentDb.Execute "DELETE FROM SICOT_CAMBIOS_CODIGO WHERE IdDetalle=" & id
    CurrentDb.Execute "DELETE FROM SICOT_NUEVOS_PRODUCTOS WHERE IdDetalle=" & id
    CurrentDb.Execute "DELETE FROM SICOT_TICKET_DETALLE WHERE IdDetalle=" & id

    SICOT_07_RefrescarDetalle
    SICOT_07_CambiarModo M_CODIGO

    SICOT_07_EliminarLinea = True
    Exit Function

EH:
    MsgBox Err.Description, vbCritical, "SICOT"
End Function

' ==============================================================================
' TOTALES
' ==============================================================================
Private Sub SICOT_07_RecalcularTotales()
    On Error Resume Next

    Dim frm As Form
    Set frm = Forms(F_CAP)

    Dim id As Long
    id = CLng(Nz(frm!txtIdTicket, 0))

    Dim n As Long
    Dim totalBase As Currency
    Dim totalConIEPS As Currency

    If id > 0 Then
        n = DCount("*", "SICOT_TICKET_DETALLE", "IdTicket=" & id)
        totalBase = Nz(DSum("ImporteBase", "SICOT_TICKET_DETALLE", "IdTicket=" & id), 0)
        totalConIEPS = Nz(DSum("ImporteConIEPS", "SICOT_TICKET_DETALLE", "IdTicket=" & id), 0)
    End If

    Dim totalTicket As Currency
    Dim dif As Currency

    totalTicket = CCur(Nz(frm!txtTotalTicket, 0))
    dif = CCur(Round(totalTicket - totalConIEPS, 2))

    frm!txtResumenProductos = n
    frm!txtResumenCapturado = totalConIEPS
    frm!txtResumenDiferencia = dif

    If id > 0 Then

        Dim s As String

        s = "UPDATE SICOT_TICKETS SET "
        s = s & "TotalProductos=" & n & ","
        s = s & "ImporteCapturadoBase=" & SICOT_07_NumSQL(totalBase) & ","
        s = s & "ImporteCapturadoConIEPS=" & SICOT_07_NumSQL(totalConIEPS) & ","
        s = s & "DiferenciaTicket=" & SICOT_07_NumSQL(dif) & ","
        s = s & "FechaUltimaModificacion=Now() "
        s = s & "WHERE IdTicket=" & id

        CurrentDb.Execute s

    End If
End Sub

' ==============================================================================
' FINALIZAR
' ==============================================================================
Public Function SICOT_07_FinalizarTicket() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_CAP)

    If CLng(Nz(frm!txtIdTicket, 0)) = 0 Then
        MsgBox "No hay ticket guardado.", vbExclamation, "SICOT"
        Exit Function
    End If

    SICOT_07_ActualizarTicket
    SICOT_07_RecalcularTotales

    If DCount("*", "SICOT_TICKET_DETALLE", _
              "IdTicket=" & CLng(frm!txtIdTicket)) = 0 Then

        MsgBox "El ticket no tiene productos.", vbExclamation, "SICOT"
        Exit Function
    End If

    If Len(Trim$(Nz(frm!txtRutaComprobante, ""))) = 0 Then
        MsgBox "Debe adjuntar el comprobante.", vbExclamation, "SICOT"
        Exit Function
    End If

    Dim dif As Currency
    dif = CCur(Nz(frm!txtResumenDiferencia, 0))

    If Abs(dif) >= 0.005 Then
        MsgBox "No se puede registrar." & vbCrLf & _
               "Diferencia actual: " & FormatCurrency(dif, 2), _
               vbExclamation, "SICOT"
        Exit Function
    End If

    If MsgBox("La diferencia es $0.00." & vbCrLf & _
              "¿Registrar ticket?", _
              vbQuestion + vbYesNo, _
              "SICOT") <> vbYes Then
        Exit Function
    End If

    CurrentDb.Execute _
        "UPDATE SICOT_TICKETS SET " & _
        "EstadoTicket='CAPTURADO'," & _
        "EstadoRegistroOdoo='PENDIENTE'," & _
        "FechaRegistroOdoo=Null," & _
        "FechaFinalizacion=Now()," & _
        "FechaUltimaModificacion=Now() " & _
        "WHERE IdTicket=" & CLng(frm!txtIdTicket)

    MsgBox "Ticket registrado correctamente." & vbCrLf & _
           "Folio: " & frm!txtFolio, _
           vbInformation, "SICOT"

    SICOT_07_LimpiarTodo
    frm!txtFolio = SICOT_07_GenerarFolio()
    frm!txtFecha = Date
    frm!lblEstadoTicket.Caption = "Estado: EN CAPTURA"

    SICOT_07_FinalizarTicket = True
    Exit Function

EH:
    MsgBox "No fue posible registrar el ticket." & vbCrLf & Err.Description, _
           vbCritical, "SICOT"
End Function

' ==============================================================================
' NUEVO TICKET
' ==============================================================================
Public Function SICOT_07_NuevoTicket() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_CAP)

    If CLng(Nz(frm!txtIdTicket, 0)) > 0 Then
        SICOT_07_ActualizarTicket
    End If

    SICOT_07_LimpiarTodo

    frm!txtFolio = SICOT_07_GenerarFolio()
    frm!txtFecha = Date
    frm!lblEstadoTicket.Caption = "Estado: EN CAPTURA"
    frm!cboProveedor.SetFocus

    SICOT_07_NuevoTicket = True
    Exit Function

EH:
    MsgBox Err.Description, vbExclamation, "SICOT"
End Function

' ==============================================================================
' LIMPIEZAS
' ==============================================================================
Private Sub SICOT_07_LimpiarLinea()
    On Error Resume Next

    Dim frm As Form
    Set frm = Forms(F_CAP)

    frm!txtIdDetalle = Null
    frm!txtIdProductoOdoo = Null
    frm!txtBuscarProducto = Null
    frm!lstResultados.RowSource = ""

    frm!txtCodigoProducto = Null
    frm!txtNombreProducto = Null
    frm!txtCosteOdoo = Null
    frm!txtPrecioVentaOdoo = Null

    frm!chkCambioCodigo = False
    frm!txtNuevoCodigo = Null
    frm!txtNuevoCodigo.Visible = False

    frm!txtNuevoNombre = Null
    frm!txtNuevoSabor = Null
    frm!txtNuevoContenido = Null
    frm!txtPrecioSugerido = Null
    frm!txtCodigoNuevoProducto = Null
    frm!txtNombreCompletoNuevo = Null

    frm!txtCantidad = Null
    frm!cboPresentacion = Null
    frm!txtTotalPiezas = Null
    frm!txtImporteBase = Null
    frm!chkBonificacion = False
    frm!txtImporteBase.Locked = False
    frm!chkIEPS = False
    frm!chkIEPS.Enabled = True

    On Error Resume Next
    frm!chkCajaSurtida = False
    frm!cmdDistribuirSurtida.Visible = False
    On Error GoTo 0

    frm!txtImporteConIEPS = Null
    frm!txtCostoPresentacion = Null
    frm!txtCostoPieza = Null
    frm!txtDiferenciaCosto = Null
    frm!lblAlertaCosto.Caption = ""
End Sub

Private Sub SICOT_07_LimpiarTodo()
    On Error Resume Next

    Dim frm As Form
    Set frm = Forms(F_CAP)

    SICOT_07_LimpiarLinea

    frm!txtIdTicket = Null
    frm!txtFolio = Null
    frm!txtFecha = Null
    frm!cboProveedor = Null
    frm!txtTotalTicket = Null
    frm!txtRutaComprobante = Null

    frm!txtResumenProductos = 0
    frm!txtResumenCapturado = 0
    frm!txtResumenDiferencia = 0

    frm!lstDetalle.RowSource = _
        "SELECT IdDetalle," & _
        "NombreCompleto AS [Producto]," & _
        "IIf([TipoBusqueda]='SURTIDA',[TotalPiezas],[CantidadComprada]) AS [Cantidad]," & _
        "IIf([TipoBusqueda]='SURTIDA','PIEZA (CAJA SURTIDA)',[PresentacionSnapshot]) AS [Presentacion]," & _
        "TotalPiezas AS [Piezas]," & _
        "Format([ImporteConIEPS],'$#,##0.00') AS [Importe]," & _
        "Format([CostoPorPresentacion],'$#,##0.00') AS [Costo presentacion]," & _
        "Format([CostoPorPieza],'$#,##0.00') AS [Costo pieza]," & _
        "Format([CosteOdoo],'$#,##0.00') AS [Costo Odoo] " & _
        "FROM SICOT_TICKET_DETALLE WHERE 1=0;"

    frm!lstDetalle.Requery

    SICOT_07_CambiarModo M_CODIGO
End Sub

' ==============================================================================
' FOLIO
' ==============================================================================
Private Function SICOT_07_GenerarFolio() As String

    Dim prefijo As String
    prefijo = "TCK-" & Year(Date) & "-"

    Dim rs As Object
    Set rs = CurrentDb.OpenRecordset( _
        "SELECT Max(Val(Right([FolioSistema],6))) AS Ultimo " & _
        "FROM SICOT_TICKETS " & _
        "WHERE FolioSistema Like '" & prefijo & "*'")

    Dim n As Long
    n = 1

    If Not rs.EOF Then
        If Not IsNull(rs!Ultimo) Then
            n = CLng(rs!Ultimo) + 1
        End If
    End If

    rs.Close

    SICOT_07_GenerarFolio = prefijo & Format(n, "000000")
End Function

' ==============================================================================
' REGRESAR
' ==============================================================================
Public Function SICOT_07_Regresar() As Boolean
    On Error Resume Next

    If CLng(Nz(Forms(F_CAP)!txtIdTicket, 0)) > 0 Then
        SICOT_07_ActualizarTicket
    End If

    DoCmd.Close acForm, F_CAP

    If SICOT_07_ExisteFormulario("frmSICOT_MenuPrincipal") Then
        DoCmd.OpenForm "frmSICOT_MenuPrincipal", acNormal
    End If

    SICOT_07_Regresar = True
End Function

' ==============================================================================
' COMBOS / CONTROLES VISUALES
' ==============================================================================
Private Sub SICOT_07_ComboProveedor(ByVal frm As Form, _
                                    ByVal L As Long, ByVal T As Long, _
                                    ByVal W As Long, ByVal H As Long)

    Dim c As Control
    Set c = CreateControl(frm.Name, acComboBox, acDetail, , , L, T, W, H)

    With c
        .Name = "cboProveedor"
        .RowSourceType = "Table/Query"
        .RowSource = SICOT_07_SQLProveedor()
        .ColumnCount = 1
        .BoundColumn = 1
        .LimitToList = True
        .AutoExpand = True
        .FontName = "Segoe UI"
        .FontSize = 10
        .BackColor = RGB(255, 255, 255)
        .ForeColor = C_TEXT
        .BorderColor = RGB(192, 200, 208)
        .SpecialEffect = 0
        .AfterUpdate = "=SICOT_07_EncabezadoActualizado()"
    End With
End Sub

Private Function SICOT_07_SQLProveedor() As String

    Dim s As String

    s = "SELECT DISTINCT CategoriaPuntoVenta "
    s = s & "FROM SICOT_PRODUCTOS_ODOO "
    s = s & "WHERE CategoriaPuntoVenta Is Not Null "
    s = s & "AND CategoriaPuntoVenta<>'' "
    s = s & "ORDER BY CategoriaPuntoVenta;"

    SICOT_07_SQLProveedor = s
End Function

Private Sub SICOT_07_ComboPresentacion(ByVal frm As Form, _
                                       ByVal L As Long, ByVal T As Long, _
                                       ByVal W As Long, ByVal H As Long)

    Dim c As Control
    Set c = CreateControl(frm.Name, acComboBox, acDetail, , , L, T, W, H)

    With c
        .Name = "cboPresentacion"
        .RowSourceType = "Table/Query"
        .RowSource = SICOT_07_SQLPresentacion()
        .ColumnCount = 3
        .BoundColumn = 1
        .ColumnWidths = "0;2000;700"
        .LimitToList = True
        .AutoExpand = True
        .FontName = "Segoe UI"
        .FontSize = 10
        .BackColor = RGB(255, 255, 255)
        .ForeColor = C_TEXT
        .BorderColor = RGB(192, 200, 208)
        .SpecialEffect = 0
        .AfterUpdate = "=SICOT_07_RecalcularLinea()"
    End With
End Sub

Private Function SICOT_07_SQLPresentacion() As String

    Dim s As String

    s = "SELECT IdPresentacion,Presentacion,PiezasPorPresentacion "
    s = s & "FROM SICOT_PRESENTACIONES "
    s = s & "WHERE Activo=True "
    s = s & "ORDER BY PiezasPorPresentacion,Presentacion;"

    SICOT_07_SQLPresentacion = s
End Function

Private Sub SICOT_07_Check(ByVal frm As Form, _
                           ByVal nombre As String, _
                           ByVal texto As String, _
                           ByVal L As Long, _
                           ByVal T As Long, _
                           ByVal W As Long, _
                           ByVal H As Long, _
                           ByVal evento As String)

    Dim chk As Control
    Set chk = CreateControl(frm.Name, acCheckBox, acDetail, , , L, T, 300, H)

    With chk
        .Name = nombre
        .AfterUpdate = evento
        .TabStop = True
    End With

    SICOT_07_Label frm, "lbl_" & nombre, texto, _
                   L + 370, T + 40, W - 370, H - 40, _
                   9, C_TEXT, False, 1
End Sub

Private Sub SICOT_07_Hidden(ByVal frm As Form, ByVal nombre As String)

    Dim c As Control
    Set c = CreateControl(frm.Name, acTextBox, acDetail, , , 10, 10, 100, 100)

    c.Name = nombre
    c.Visible = False
    c.TabStop = False
End Sub

Private Sub SICOT_07_Box(ByVal frm As Form, _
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

Private Sub SICOT_07_Label(ByVal frm As Form, _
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

Private Sub SICOT_07_TextBox(ByVal frm As Form, _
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
        .ControlSource = ""
        .FontName = "Segoe UI"
        .FontSize = 9
        .BackColor = IIf(bloqueado, RGB(240, 243, 246), RGB(255, 255, 255))
        .ForeColor = C_TEXT
        .BorderColor = RGB(192, 200, 208)
        .SpecialEffect = 0
        .Locked = bloqueado
        .TabStop = Not bloqueado

        If Len(evento) > 0 Then
            .AfterUpdate = evento
        End If
    End With
End Sub

Private Sub SICOT_07_FormatoMoneda(ByVal frm As Form, ByVal nombre As String)
    On Error Resume Next

    With frm.Controls(nombre)
        .Format = "$#,##0.00;-$#,##0.00"
        .DecimalPlaces = 2
    End With
End Sub

Private Sub SICOT_07_TextBoxGrande(ByVal frm As Form, _
                                   ByVal nombre As String, _
                                   ByVal L As Long, _
                                   ByVal T As Long, _
                                   ByVal W As Long, _
                                   ByVal H As Long, _
                                   ByVal colorTexto As Long)

    SICOT_07_TextBox frm, nombre, L, T, W, H, True, ""

    With frm.Controls(nombre)
        .BackStyle = 0
        .BorderStyle = 0
        .FontSize = 16
        .FontBold = True
        .ForeColor = colorTexto
        .Format = "$#,##0.00;-$#,##0.00"
        .DecimalPlaces = 2
    End With
End Sub

Private Sub SICOT_07_Button(ByVal frm As Form, _
                            ByVal nombre As String, _
                            ByVal texto As String, _
                            ByVal L As Long, _
                            ByVal T As Long, _
                            ByVal W As Long, _
                            ByVal H As Long, _
                            ByVal fondo As Long, _
                            ByVal colorTexto As Long, _
                            ByVal evento As String)

    SICOT_07_Box frm, "bg_" & nombre, L, T, W, H, fondo, fondo

    SICOT_07_Label frm, "tx_" & nombre, texto, _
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

' ==============================================================================
' HELPERS SQL
' ==============================================================================
Private Function SICOT_07_SQL(ByVal texto As String) As String
    SICOT_07_SQL = Replace(texto, "'", "''")
End Function

Private Function SICOT_07_SQLLike(ByVal texto As String) As String

    Dim s As String
    s = Replace(texto, "'", "''")
    s = Replace(s, "[", "[[]")
    s = Replace(s, "*", "[*]")
    s = Replace(s, "?", "[?]")

    SICOT_07_SQLLike = s
End Function

Private Function SICOT_07_SQLNull(ByVal texto As String) As String

    If Len(Trim$(texto)) = 0 Then
        SICOT_07_SQLNull = "Null"
    Else
        SICOT_07_SQLNull = "'" & SICOT_07_SQL(texto) & "'"
    End If
End Function

Private Function SICOT_07_NumSQL(ByVal valor As Variant) As String

    If IsNull(valor) Or Not IsNumeric(valor) Then
        SICOT_07_NumSQL = "0"
    Else
        SICOT_07_NumSQL = Replace(CStr(CDbl(valor)), ",", ".")
    End If
End Function

Private Function SICOT_07_NumOrNull(ByVal valor As Variant) As String

    If IsNull(valor) Then
        SICOT_07_NumOrNull = "Null"
    ElseIf Len(Trim$(Nz(valor, ""))) = 0 Then
        SICOT_07_NumOrNull = "Null"
    ElseIf Not IsNumeric(valor) Then
        SICOT_07_NumOrNull = "Null"
    Else
        SICOT_07_NumOrNull = SICOT_07_NumSQL(valor)
    End If
End Function

Private Function SICOT_07_BoolSQL(ByVal valor As Boolean) As String

    If valor Then
        SICOT_07_BoolSQL = "True"
    Else
        SICOT_07_BoolSQL = "False"
    End If
End Function

Private Function SICOT_07_PctSQL() As String

    Dim frm As Form
    Set frm = Forms(F_CAP)

    Dim viejo As Double
    Dim nuevo As Double

    viejo = CDbl(Nz(frm!txtCosteOdoo, 0))
    nuevo = CDbl(Nz(frm!txtCostoPieza, 0))

    If viejo <= 0 Then
        SICOT_07_PctSQL = "Null"
    Else
        SICOT_07_PctSQL = SICOT_07_NumSQL(((nuevo - viejo) / viejo) * 100)
    End If
End Function

Private Function SICOT_07_NombreArchivo(ByVal ruta As String) As String

    If Len(Trim$(ruta)) = 0 Then Exit Function
    SICOT_07_NombreArchivo = Mid$(ruta, InStrRev(ruta, "\") + 1)
End Function

Private Function SICOT_07_Extension(ByVal ruta As String) As String

    If InStrRev(ruta, ".") > 0 Then
        SICOT_07_Extension = LCase$(Mid$(ruta, InStrRev(ruta, ".") + 1))
    End If
End Function

' ==============================================================================
' OBJETOS
' ==============================================================================
Private Sub SICOT_07_AsegurarCampoBonificacion()
    On Error GoTo EH

    If Not SICOT_07_ExisteTabla("SICOT_TICKET_DETALLE") Then Exit Sub

    ' Mantener viva la referencia Database mientras usamos su TableDef.
    ' Evita Error 3420: "El objeto no es valido o no tiene valor".
    Dim db As Object
    Dim td As Object
    Dim fld As Object
    Dim existe As Boolean

    Set db = CurrentDb
    Set td = db.TableDefs("SICOT_TICKET_DETALLE")

    For Each fld In td.Fields
        If StrComp(fld.Name, "EsBonificacion", vbTextCompare) = 0 Then
            existe = True
            Exit For
        End If
    Next fld

    If Not existe Then
        db.Execute _
            "ALTER TABLE SICOT_TICKET_DETALLE ADD COLUMN EsBonificacion YESNO"
    End If

    Set fld = Nothing
    Set td = Nothing
    Set db = Nothing
    Exit Sub

EH:
    Set fld = Nothing
    Set td = Nothing
    Set db = Nothing
    Err.Raise Err.Number, , Err.Description
End Sub

Private Function SICOT_07_ExisteTabla(ByVal nombreTabla As String) As Boolean
    On Error GoTo NO

    Dim T As Object
    Set T = CurrentDb.TableDefs(nombreTabla)

    SICOT_07_ExisteTabla = True
    Exit Function
NO:
    SICOT_07_ExisteTabla = False
End Function

Private Function SICOT_07_ExisteFormulario(ByVal nombreFormulario As String) As Boolean
    On Error GoTo NO

    Dim ao As AccessObject

    For Each ao In CurrentProject.AllForms
        If StrComp(ao.Name, nombreFormulario, vbTextCompare) = 0 Then
            SICOT_07_ExisteFormulario = True
            Exit Function
        End If
    Next ao

NO:
End Function

Private Function SICOT_07_FormCargado(ByVal nombreFormulario As String) As Boolean
    On Error GoTo NO

    SICOT_07_FormCargado = CurrentProject.AllForms(nombreFormulario).IsLoaded
    Exit Function

NO:
    SICOT_07_FormCargado = False
End Function