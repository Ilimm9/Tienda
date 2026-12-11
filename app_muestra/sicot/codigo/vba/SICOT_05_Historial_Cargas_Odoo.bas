Option Compare Database
Option Explicit

' ============================================================================
' SICOT - SISTEMA DE CAPTURA DE TICKETS Y CONTROL DE COMPRAS
' MODULO 05 - HISTORIAL DE CARGAS ODOO
'
' EJECUTAR UNA SOLA VEZ:
'   SICOT_05_Instalar_HistorialCargasOdoo
'
' CREA:
'   frmSICOT_HistorialCargasOdoo
'
' FUNCIONES:
'   - Ver todas las cargas de Odoo
'   - Identificar claramente la base VIGENTE
'   - Ver fecha, archivo, tipo, registros, usuario y estado
'   - Ver detalle de la carga seleccionada
'   - Exportar historial a Excel
'   - Regresar al menu principal
' ============================================================================

Private Const SICOT_05_FORM As String = "frmSICOT_HistorialCargasOdoo"

' Paleta
Private Const C_NAVY As Long = 5386245
Private Const C_PURPLE As Long = 10040217
Private Const C_GREEN As Long = 5219128
Private Const C_BLUE As Long = 13064704
Private Const C_WHITE As Long = 16777215
Private Const C_TEXT As Long = 2500134
Private Const C_MUTED As Long = 6974058
Private Const C_BORDER As Long = 14079702
Private Const C_SLATE As Long = 7500402
Private Const C_AMBER As Long = 42495

' ============================================================================
' INSTALADOR
' ============================================================================
Public Sub SICOT_05_Instalar_HistorialCargasOdoo()
    On Error GoTo Err_Handler

    If Not SICOT_05_ExisteTabla("SICOT_CARGAS_ODOO") Then
        MsgBox "Primero debe instalar SICOT_02_Estructura_Base_Datos.", _
               vbExclamation, "SICOT"
        Exit Sub
    End If

    Application.Echo False
    DoCmd.SetWarnings False

    If SICOT_05_ExisteFormulario(SICOT_05_FORM) Then
        On Error Resume Next
        DoCmd.Close acForm, SICOT_05_FORM, acSaveNo
        On Error GoTo Err_Handler
        DoCmd.DeleteObject acForm, SICOT_05_FORM
    End If

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "SICOT - Historial de Cargas Odoo"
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
        .OnLoad = "=SICOT_05_AlCargar()"
    End With

    ' ------------------------------------------------------------------------
    ' CABECERA
    ' ------------------------------------------------------------------------
    SICOT_05_Box frm, "bxHeader", 0, 0, 19000, 1350, _
                 RGB(5, 48, 82), RGB(5, 48, 82)

    SICOT_05_Label frm, "lblTitulo", "HISTORIAL DE CARGAS ODOO", _
                   520, 270, 6800, 430, 20, C_WHITE, True, 1

    SICOT_05_Label frm, "lblSub", _
                   "Consulta de bases cargadas y seguimiento de la base vigente", _
                   520, 760, 8200, 300, 10, C_WHITE, False, 1

    SICOT_05_Button frm, "cmdExportar", "EXPORTAR EXCEL", _
                    14200, 360, 2200, 560, RGB(70, 91, 112), C_WHITE, _
                    "=SICOT_05_ExportarHistorial()"

    SICOT_05_Button frm, "cmdRegresar", "REGRESAR", _
                    16600, 360, 1700, 560, RGB(255, 255, 255), RGB(5, 48, 82), _
                    "=SICOT_05_Regresar()"

    ' ------------------------------------------------------------------------
    ' INDICADORES
    ' ------------------------------------------------------------------------
    SICOT_05_InfoCard frm, "cardTotal", "CARGAS REGISTRADAS", "txtTotalCargas", _
                      520, 1670, 3100, 1050, RGB(102, 67, 148)

    SICOT_05_InfoCard frm, "cardVigente", "BASE VIGENTE", "txtCargaVigente", _
                      3830, 1670, 3300, 1050, RGB(39, 128, 79)

    SICOT_05_InfoCard frm, "cardRegistros", "REGISTROS VIGENTES", "txtRegistrosVigentes", _
                      7340, 1670, 3300, 1050, RGB(31, 103, 183)

    SICOT_05_InfoCard frm, "cardFecha", "ULTIMA CARGA", "txtFechaUltimaCarga", _
                      10850, 1670, 3300, 1050, RGB(216, 144, 0)

    ' ------------------------------------------------------------------------
    ' LISTADO
    ' ------------------------------------------------------------------------
    SICOT_05_Box frm, "bxLista", 520, 3070, 11800, 6800, _
                 RGB(255, 255, 255), RGB(207, 214, 221)

    SICOT_05_Box frm, "bxListaHead", 520, 3070, 11800, 560, _
                 RGB(102, 67, 148), RGB(102, 67, 148)

    SICOT_05_Label frm, "lblListaHead", "CARGAS REGISTRADAS", _
                   800, 3200, 4300, 300, 11, C_WHITE, True, 1

    Dim lst As Control
    Set lst = CreateControl(frm.Name, acListBox, acDetail, , , _
                            800, 3840, 11220, 5400)

    With lst
        .Name = "lstCargas"
        .RowSourceType = "Table/Query"
        .ColumnCount = 7
        .BoundColumn = 1
        .ColumnHeads = True
        .ColumnWidths = "0;1700;3100;2100;1200;1700;1300"
        .FontName = "Segoe UI"
        .FontSize = 9
        .BorderColor = RGB(205, 212, 219)
        .BackColor = RGB(255, 255, 255)
        .ForeColor = C_TEXT
        .OnClick = "=SICOT_05_SeleccionarCarga()"
        .OnDblClick = "=SICOT_05_SeleccionarCarga()"
        .TabStop = True
    End With

    ' ------------------------------------------------------------------------
    ' DETALLE CARGA
    ' ------------------------------------------------------------------------
    SICOT_05_Box frm, "bxDetalle", 12580, 3070, 5800, 6800, _
                 RGB(255, 255, 255), RGB(207, 214, 221)

    SICOT_05_Box frm, "bxDetalleHead", 12580, 3070, 5800, 560, _
                 RGB(70, 91, 112), RGB(70, 91, 112)

    SICOT_05_Label frm, "lblDetalleHead", "DETALLE DE LA CARGA", _
                   12860, 3200, 3500, 300, 11, C_WHITE, True, 1

    SICOT_05_DetalleCampo frm, "FECHA / HORA", "txtFechaCarga", _
                          12860, 3890, 5000

    SICOT_05_DetalleCampo frm, "ARCHIVO", "txtArchivo", _
                          12860, 4760, 5000

    SICOT_05_DetalleCampo frm, "TIPO DE REPORTE", "txtTipoReporte", _
                          12860, 5630, 5000

    SICOT_05_DetalleCampo frm, "REGISTROS", "txtRegistros", _
                          12860, 6500, 5000

    SICOT_05_DetalleCampo frm, "USUARIO", "txtUsuario", _
                          12860, 7370, 5000

    SICOT_05_DetalleCampo frm, "ESTADO", "txtEstado", _
                          12860, 8240, 5000

    SICOT_05_Label frm, "lblNota", _
                   "La base marcada como VIGENTE es la que utiliza el sistema " & _
                   "para busquedas, costos y comparaciones.", _
                   12860, 9140, 5000, 520, 9, C_MUTED, False, 1

    ' ------------------------------------------------------------------------
    ' PIE
    ' ------------------------------------------------------------------------
    SICOT_05_Box frm, "bxPie", 0, 10450, 19000, 700, _
                 RGB(241, 244, 247), RGB(216, 222, 228)

    SICOT_05_Label frm, "lblPie", _
                   "SICOT | Historial de cargas Odoo", _
                   520, 10650, 6000, 260, 9, C_MUTED, False, 1

    DoCmd.Save acForm, frm.Name

    Dim tmpName As String
    tmpName = frm.Name

    DoCmd.Close acForm, tmpName, acSaveYes
    DoCmd.Rename SICOT_05_FORM, acForm, tmpName

    DoCmd.OpenForm SICOT_05_FORM, acNormal
    SICOT_05_Refrescar

Salida:
    DoCmd.SetWarnings True
    Application.Echo True
    Exit Sub

Err_Handler:
    DoCmd.SetWarnings True
    Application.Echo True

    MsgBox "No fue posible instalar el historial de cargas Odoo." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Sub

' ============================================================================
' AL CARGAR
' ============================================================================
Public Function SICOT_05_AlCargar() As Boolean
    On Error Resume Next
    SICOT_05_Refrescar
    SICOT_05_AlCargar = True
End Function

' ============================================================================
' REFRESCAR
' ============================================================================
Public Sub SICOT_05_Refrescar()
    On Error GoTo Err_Handler

    If Not SICOT_05_FormCargado(SICOT_05_FORM) Then Exit Sub

    Dim frm As Form
    Set frm = Forms(SICOT_05_FORM)

    Dim sql As String

    sql = "SELECT IdCargaOdoo, " & _
          "Format([FechaCarga],'dd/mm/yyyy hh:nn') AS FechaHora, " & _
          "NombreArchivo, TipoReporteDetectado, TotalRegistros, UsuarioCarga, " & _
          "IIf([EsVigente],'VIGENTE','ANTERIOR') AS Estado " & _
          "FROM SICOT_CARGAS_ODOO " & _
          "ORDER BY FechaCarga DESC, IdCargaOdoo DESC;"

    frm!lstCargas.RowSource = sql
    frm!lstCargas.Requery

    frm!txtTotalCargas = DCount("*", "SICOT_CARGAS_ODOO")

    Dim idVigente As Variant
    idVigente = DLookup("IdCargaOdoo", "SICOT_CARGAS_ODOO", "EsVigente=True")

    If IsNull(idVigente) Then
        frm!txtCargaVigente = "SIN CARGA"
        frm!txtRegistrosVigentes = 0
        frm!txtFechaUltimaCarga = "SIN CARGA"
    Else
        frm!txtCargaVigente = "ID " & CStr(idVigente)

        frm!txtRegistrosVigentes = Nz( _
            DLookup("TotalRegistros", "SICOT_CARGAS_ODOO", _
                    "IdCargaOdoo=" & CLng(idVigente)), 0)

        Dim f As Variant
        f = DLookup("FechaCarga", "SICOT_CARGAS_ODOO", _
                    "IdCargaOdoo=" & CLng(idVigente))

        If IsNull(f) Then
            frm!txtFechaUltimaCarga = "SIN CARGA"
        Else
            frm!txtFechaUltimaCarga = Format(f, "dd/mm/yyyy hh:nn")
        End If
    End If

    SICOT_05_LimpiarDetalle

    Exit Sub

Err_Handler:
    MsgBox "No fue posible actualizar el historial." & vbCrLf & _
           Err.Description, vbExclamation, "SICOT"
End Sub

' ============================================================================
' SELECCIONAR CARGA
' ============================================================================
Public Function SICOT_05_SeleccionarCarga() As Boolean
    On Error GoTo Err_Handler

    Dim frm As Form
    Set frm = Forms(SICOT_05_FORM)

    If IsNull(frm!lstCargas) Then Exit Function

    Dim id As Long
    id = CLng(frm!lstCargas.Column(0))

    Dim rs As Object
    Set rs = CurrentDb.OpenRecordset( _
        "SELECT * FROM SICOT_CARGAS_ODOO WHERE IdCargaOdoo=" & id)

    If rs.EOF Then
        rs.Close
        Exit Function
    End If

    frm!txtFechaCarga = Format(rs!fechaCarga, "dd/mm/yyyy hh:nn")
    frm!txtArchivo = Nz(rs!nombreArchivo, "")
    frm!txtTipoReporte = Nz(rs!TipoReporteDetectado, "")
    frm!txtRegistros = Nz(rs!TotalRegistros, 0)
    frm!txtUsuario = Nz(rs!UsuarioCarga, "")

    If Nz(rs!EsVigente, False) Then
        frm!txtEstado = "VIGENTE"
        frm!txtEstado.ForeColor = C_GREEN
    Else
        frm!txtEstado = "ANTERIOR"
        frm!txtEstado.ForeColor = C_MUTED
    End If

    rs.Close

    SICOT_05_SeleccionarCarga = True
    Exit Function

Err_Handler:
    MsgBox "No fue posible mostrar el detalle de la carga." & vbCrLf & _
           Err.Description, vbExclamation, "SICOT"
End Function

Private Sub SICOT_05_LimpiarDetalle()
    On Error Resume Next

    Dim frm As Form
    Set frm = Forms(SICOT_05_FORM)

    frm!txtFechaCarga = Null
    frm!txtArchivo = Null
    frm!txtTipoReporte = Null
    frm!txtRegistros = Null
    frm!txtUsuario = Null
    frm!txtEstado = Null
    frm!txtEstado.ForeColor = C_TEXT
End Sub

' ============================================================================
' EXPORTAR
' ============================================================================
Public Function SICOT_05_ExportarHistorial() As Boolean
    On Error GoTo Err_Handler

    If DCount("*", "SICOT_CARGAS_ODOO") = 0 Then
        MsgBox "No hay cargas para exportar.", vbInformation, "SICOT"
        Exit Function
    End If

    Dim fd As Object
    Dim carpeta As String

    Set fd = Application.FileDialog(4)

    With fd
        .Title = "Seleccione la carpeta para guardar el historial"
        If .Show <> -1 Then Exit Function
        carpeta = .SelectedItems(1)
    End With

    If Right$(carpeta, 1) <> "\" Then
        carpeta = carpeta & "\"
    End If

    Dim archivo As String
    archivo = carpeta & _
              "HISTORIAL_CARGAS_ODOO_" & _
              Format(Now(), "yyyymmdd_hhnnss") & ".xlsx"

    Dim qName As String
    qName = "SICOT_Q_TMP_HIST_CARGAS_ODOO"

    On Error Resume Next
    DoCmd.DeleteObject acQuery, qName
    On Error GoTo Err_Handler

    Dim sql As String

    sql = "SELECT " & _
          "FechaCarga AS [FECHA Y HORA], " & _
          "NombreArchivo AS [ARCHIVO], " & _
          "TipoReporteDetectado AS [TIPO DE REPORTE], " & _
          "TotalRegistros AS [REGISTROS], " & _
          "UsuarioCarga AS [USUARIO], " & _
          "IIf([EsVigente],'VIGENTE','ANTERIOR') AS [ESTADO] " & _
          "FROM SICOT_CARGAS_ODOO " & _
          "ORDER BY FechaCarga DESC, IdCargaOdoo DESC;"

    CurrentDb.CreateQueryDef qName, sql

    DoCmd.TransferSpreadsheet acExport, _
                              acSpreadsheetTypeExcel12Xml, _
                              qName, _
                              archivo, _
                              True

    DoCmd.DeleteObject acQuery, qName

    MsgBox "Historial exportado correctamente:" & vbCrLf & vbCrLf & _
           archivo, vbInformation, "SICOT"

    SICOT_05_ExportarHistorial = True
    Exit Function

Err_Handler:
    On Error Resume Next
    DoCmd.DeleteObject acQuery, "SICOT_Q_TMP_HIST_CARGAS_ODOO"
    On Error GoTo 0

    MsgBox "No fue posible exportar el historial." & vbCrLf & _
           Err.Description, vbCritical, "SICOT"
End Function

' ============================================================================
' REGRESAR
' ============================================================================
Public Function SICOT_05_Regresar() As Boolean
    On Error Resume Next

    DoCmd.Close acForm, SICOT_05_FORM

    If SICOT_05_ExisteFormulario("frmSICOT_MenuPrincipal") Then
        DoCmd.OpenForm "frmSICOT_MenuPrincipal", acNormal
    End If

    SICOT_05_Regresar = True
End Function

' ============================================================================
' HELPERS VISUALES
' ============================================================================
Private Sub SICOT_05_InfoCard(ByVal frm As Form, _
                              ByVal nombre As String, _
                              ByVal titulo As String, _
                              ByVal campo As String, _
                              ByVal L As Long, _
                              ByVal T As Long, _
                              ByVal W As Long, _
                              ByVal H As Long, _
                              ByVal accent As Long)

    SICOT_05_Box frm, "bx_" & nombre, L, T, W, H, _
                 RGB(255, 255, 255), RGB(214, 220, 226)

    SICOT_05_Box frm, "acc_" & nombre, L, T, 130, H, _
                 accent, accent

    SICOT_05_Label frm, "lbl_" & nombre, titulo, _
                   L + 330, T + 180, W - 600, 260, _
                   9, C_MUTED, True, 1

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

Private Sub SICOT_05_DetalleCampo(ByVal frm As Form, _
                                  ByVal titulo As String, _
                                  ByVal nombreCampo As String, _
                                  ByVal L As Long, _
                                  ByVal T As Long, _
                                  ByVal W As Long)

    SICOT_05_Label frm, "lbl_" & nombreCampo, titulo, _
                   L, T, W, 260, 9, C_MUTED, True, 1

    SICOT_05_TextBox frm, nombreCampo, _
                     L, T + 290, W, 430, True
End Sub

Private Sub SICOT_05_Box(ByVal frm As Form, _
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

Private Sub SICOT_05_Label(ByVal frm As Form, _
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

Private Sub SICOT_05_TextBox(ByVal frm As Form, _
                             ByVal nombre As String, _
                             ByVal L As Long, _
                             ByVal T As Long, _
                             ByVal W As Long, _
                             ByVal H As Long, _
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

Private Sub SICOT_05_Button(ByVal frm As Form, _
                            ByVal nombre As String, _
                            ByVal texto As String, _
                            ByVal L As Long, _
                            ByVal T As Long, _
                            ByVal W As Long, _
                            ByVal H As Long, _
                            ByVal fondo As Long, _
                            ByVal colorTexto As Long, _
                            ByVal evento As String)

    SICOT_05_Box frm, "bg_" & nombre, _
                 L, T, W, H, fondo, fondo

    SICOT_05_Label frm, "tx_" & nombre, texto, _
                   L + 70, T + 125, W - 140, H - 170, _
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

' ============================================================================
' HELPERS OBJETOS
' ============================================================================
Private Function SICOT_05_ExisteTabla(ByVal nombreTabla As String) As Boolean
    On Error GoTo NoExiste

    Dim T As Object
    Set T = CurrentDb.TableDefs(nombreTabla)

    SICOT_05_ExisteTabla = True
    Exit Function

NoExiste:
    SICOT_05_ExisteTabla = False
End Function

Private Function SICOT_05_ExisteFormulario(ByVal nombreFormulario As String) As Boolean
    On Error GoTo NoExiste

    Dim ao As AccessObject

    For Each ao In CurrentProject.AllForms
        If StrComp(ao.Name, nombreFormulario, vbTextCompare) = 0 Then
            SICOT_05_ExisteFormulario = True
            Exit Function
        End If
    Next ao

NoExiste:
End Function

Private Function SICOT_05_FormCargado(ByVal nombreFormulario As String) As Boolean
    On Error GoTo NoExiste

    SICOT_05_FormCargado = CurrentProject.AllForms(nombreFormulario).IsLoaded
    Exit Function

NoExiste:
    SICOT_05_FormCargado = False
End Function