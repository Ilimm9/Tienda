Option Compare Database
Option Explicit

' ==============================================================================
' SICOT - SISTEMA DE CAPTURA DE TICKETS Y CONTROL DE COMPRAS
' MODULO 06 - ESTADO DE ACTUALIZACION ODOO
'
' EJECUTAR UNA SOLA VEZ:
'   SICOT_06_Instalar_EstadoOdoo
'
' CREA:
'   frmSICOT_EstadoOdoo
'
' FUNCIONES:
'   - Mostrar estado ACTUALIZADA / REQUIERE ACTUALIZACION / SIN CARGA
'   - Mostrar ultima carga vigente
'   - Mostrar motivo por el que se requiere nueva base
'   - Ir directamente a Cargar Base Odoo
'   - Abrir Historial de Cargas Odoo
'   - Refrescar indicador del menu principal
'
' FUNCION PUBLICA PARA MODULOS POSTERIORES:
'   SICOT_06_MarcarRequiereActualizacion "motivo"
'
' Esta funcion sera llamada cuando el administrador marque como ELABORADO:
'   - Nuevo producto creado en Odoo
'   - Cambio de precio realizado en Odoo
'   - Cambio de codigo realizado en Odoo
'
' La advertencia desaparece solamente cuando se carga una NUEVA BASE ODOO.
' ==============================================================================

Private Const SICOT_06_FORM As String = "frmSICOT_EstadoOdoo"

' Paleta
Private Const C_NAVY As Long = 5386245
Private Const C_GREEN As Long = 5219128
Private Const C_RED As Long = 3421236
Private Const C_AMBER As Long = 42495
Private Const C_BLUE As Long = 13064704
Private Const C_PURPLE As Long = 10040217
Private Const C_WHITE As Long = 16777215
Private Const C_TEXT As Long = 2500134
Private Const C_MUTED As Long = 6974058
Private Const C_SLATE As Long = 7500402

' ==============================================================================
' INSTALADOR
' ==============================================================================
Public Sub SICOT_06_Instalar_EstadoOdoo()
    On Error GoTo Err_Handler

    If Not SICOT_06_ExisteTabla("SICOT_CONFIG") Or _
       Not SICOT_06_ExisteTabla("SICOT_CARGAS_ODOO") Then

        MsgBox "Primero debe instalar la estructura base de SICOT.", _
               vbExclamation, "SICOT"
        Exit Sub
    End If

    Application.Echo False
    DoCmd.SetWarnings False

    If SICOT_06_ExisteFormulario(SICOT_06_FORM) Then
        On Error Resume Next
        DoCmd.Close acForm, SICOT_06_FORM, acSaveNo
        On Error GoTo Err_Handler
        DoCmd.DeleteObject acForm, SICOT_06_FORM
    End If

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "SICOT - Estado de Actualizacion Odoo"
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
        .Section(acDetail).Height = 10600
        .Section(acDetail).BackColor = RGB(248, 250, 252)
        .OnLoad = "=SICOT_06_AlCargar()"
    End With

    ' --------------------------------------------------------------------------
    ' CABECERA
    ' --------------------------------------------------------------------------
    SICOT_06_Box frm, "bxHeader", 0, 0, 19000, 1350, _
                 RGB(5, 48, 82), RGB(5, 48, 82)

    SICOT_06_Label frm, "lblTitulo", "ESTADO DE ACTUALIZACION ODOO", _
                   520, 270, 7600, 430, 20, C_WHITE, True, 1

    SICOT_06_Label frm, "lblSub", _
                   "Control de vigencia de la base utilizada para costos, precios y codigos", _
                   520, 760, 9400, 300, 10, C_WHITE, False, 1

    SICOT_06_Button frm, "cmdHistorial", "HISTORIAL", _
                    14350, 360, 1700, 560, RGB(70, 91, 112), C_WHITE, _
                    "=SICOT_06_AbrirHistorial()"

    SICOT_06_Button frm, "cmdRegresar", "REGRESAR", _
                    16250, 360, 1700, 560, RGB(255, 255, 255), RGB(5, 48, 82), _
                    "=SICOT_06_Regresar()"

    ' --------------------------------------------------------------------------
    ' TARJETA PRINCIPAL DE ESTADO
    ' --------------------------------------------------------------------------
    SICOT_06_Box frm, "bxEstado", 520, 1690, 17800, 2300, _
                 RGB(255, 255, 255), RGB(207, 214, 221)

    SICOT_06_Box frm, "barraEstado", 520, 1690, 250, 2300, _
                 RGB(102, 67, 148), RGB(102, 67, 148)

    SICOT_06_Label frm, "lblEstadoTit", "ESTADO ACTUAL", _
                   1050, 2010, 2200, 280, 10, C_MUTED, True, 1

    SICOT_06_Label frm, "lblEstadoGrande", "SIN CARGA", _
                   1050, 2420, 10400, 760, 23, C_PURPLE, True, 1

    SICOT_06_Label frm, "lblEstadoTexto", _
                   "Aun no existe una base Odoo cargada.", _
                   1050, 3260, 12200, 420, 10, C_TEXT, False, 1

    SICOT_06_Button frm, "cmdCargarAhora", "CARGAR BASE ODOO", _
                    14500, 2480, 2700, 650, RGB(39, 128, 79), C_WHITE, _
                    "=SICOT_06_IrACargarOdoo()"

    ' --------------------------------------------------------------------------
    ' INDICADORES
    ' --------------------------------------------------------------------------
    SICOT_06_InfoCard frm, "cardFecha", "ULTIMA CARGA", "txtUltimaCarga", _
                      520, 4300, 3900, 1100, RGB(31, 103, 183)

    SICOT_06_InfoCard frm, "cardReg", "REGISTROS VIGENTES", "txtRegistros", _
                      4650, 4300, 3500, 1100, RGB(39, 128, 79)

    SICOT_06_InfoCard frm, "cardReq", "REQUIERE ACTUALIZAR", "txtRequiere", _
                      8380, 4300, 3500, 1100, RGB(216, 144, 0)

    SICOT_06_InfoCard frm, "cardCarga", "ID CARGA VIGENTE", "txtIdCarga", _
                      12110, 4300, 3500, 1100, RGB(102, 67, 148)

    ' --------------------------------------------------------------------------
    ' MOTIVO
    ' --------------------------------------------------------------------------
    SICOT_06_Box frm, "bxMotivo", 520, 5770, 11350, 2800, _
                 RGB(255, 255, 255), RGB(207, 214, 221)

    SICOT_06_Box frm, "bxMotivoHead", 520, 5770, 11350, 560, _
                 RGB(70, 91, 112), RGB(70, 91, 112)

    SICOT_06_Label frm, "lblMotivoHead", "MOTIVO / SEGUIMIENTO", _
                   800, 5900, 3800, 300, 11, C_WHITE, True, 1

    SICOT_06_Label frm, "lblMotivo", _
                   "Motivo por el que se requiere una nueva base:", _
                   800, 6580, 4700, 280, 10, C_TEXT, True, 1

    SICOT_06_Memo frm, "txtMotivo", 800, 6960, 10200, 1250

    SICOT_06_Label frm, "lblFechaSolicitud", _
                   "Fecha en que se solicito actualizar:", _
                   800, 8310, 3700, 260, 9, C_MUTED, True, 1

    SICOT_06_TextBox frm, "txtFechaSolicitud", _
                     4550, 8240, 2600, 420, True

    ' --------------------------------------------------------------------------
    ' EXPLICACION
    ' --------------------------------------------------------------------------
    SICOT_06_Box frm, "bxRegla", 12110, 5770, 6210, 3600, _
                 RGB(255, 249, 231), RGB(235, 184, 72)

    SICOT_06_Label frm, "lblReglaTit", "¿CUANDO SE ACTUALIZA?", _
                   12450, 6080, 4200, 340, 11, C_AMBER, True, 1

    SICOT_06_Label frm, "lblRegla", _
                   "Cuando el administrador realice en Odoo un alta de producto, " & _
                   "un cambio de precio o un cambio de codigo y lo marque como ELABORADO, " & _
                   "SICOT indicara que la base quedo pendiente de actualizar." & vbCrLf & vbCrLf & _
                   "El aviso desaparece solamente despues de cargar un nuevo reporte de Odoo.", _
                   12450, 6580, 5250, 2300, 9, C_TEXT, False, 1

    ' --------------------------------------------------------------------------
    ' PIE
    ' --------------------------------------------------------------------------
    SICOT_06_Box frm, "bxPie", 0, 9680, 19000, 700, _
                 RGB(241, 244, 247), RGB(216, 222, 228)

    SICOT_06_Label frm, "lblPie", _
                   "SICOT | Estado de actualizacion Odoo", _
                   520, 9880, 6500, 260, 9, C_MUTED, False, 1

    DoCmd.Save acForm, frm.Name

    Dim tmpName As String
    tmpName = frm.Name

    DoCmd.Close acForm, tmpName, acSaveYes
    DoCmd.Rename SICOT_06_FORM, acForm, tmpName

    DoCmd.OpenForm SICOT_06_FORM, acNormal
    SICOT_06_Refrescar

Salida:
    DoCmd.SetWarnings True
    Application.Echo True
    Exit Sub

Err_Handler:
    DoCmd.SetWarnings True
    Application.Echo True

    MsgBox "No fue posible instalar el Estado de Actualizacion Odoo." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Sub

' ==============================================================================
' AL CARGAR
' ==============================================================================
Public Function SICOT_06_AlCargar() As Boolean
    On Error Resume Next
    SICOT_06_Refrescar
    SICOT_06_AlCargar = True
End Function

' ==============================================================================
' REFRESCAR ESTADO
' ==============================================================================
Public Sub SICOT_06_Refrescar()
    On Error GoTo Err_Handler

    If Not SICOT_06_FormCargado(SICOT_06_FORM) Then Exit Sub

    Dim frm As Form
    Set frm = Forms(SICOT_06_FORM)

    Dim estado As String
    Dim requiere As Boolean
    Dim fechaCarga As Variant
    Dim idCarga As Variant
    Dim Motivo As String
    Dim fechaSolicitud As Variant
    Dim registros As Long

    estado = Nz(DLookup("EstadoBaseOdoo", "SICOT_CONFIG"), "SIN CARGA")
    requiere = Nz(DLookup("RequiereActualizarOdoo", "SICOT_CONFIG"), True)
    fechaCarga = DLookup("FechaUltimaCargaOdoo", "SICOT_CONFIG")
    idCarga = DLookup("IdUltimaCargaOdoo", "SICOT_CONFIG")
    Motivo = Nz(DLookup("MotivoActualizacionOdoo", "SICOT_CONFIG"), "")
    fechaSolicitud = DLookup("FechaSolicitudActualizacion", "SICOT_CONFIG")
    registros = DCount("*", "SICOT_PRODUCTOS_ODOO")

    If IsNull(fechaCarga) Or IsNull(idCarga) Or registros = 0 Then
        frm!lblEstadoGrande.Caption = "SIN CARGA"
        frm!lblEstadoGrande.ForeColor = C_PURPLE
        frm!barraEstado.BackColor = C_PURPLE
        frm!lblEstadoTexto.Caption = _
            "Aun no existe una base Odoo vigente. Debe cargar un reporte antes de iniciar capturas."

        frm!txtUltimaCarga = "SIN CARGA"
        frm!txtRegistros = 0
        frm!txtRequiere = "SI"
        frm!txtIdCarga = "-"
        frm!txtMotivo = "Es necesario realizar la primera carga de Odoo."
        frm!txtFechaSolicitud = Null

    ElseIf requiere Then
        frm!lblEstadoGrande.Caption = "REQUIERE ACTUALIZACION"
        frm!lblEstadoGrande.ForeColor = C_AMBER
        frm!barraEstado.BackColor = C_AMBER
        frm!lblEstadoTexto.Caption = _
            "Se realizaron cambios en Odoo. Cargue una base nueva antes de continuar trabajando con costos y datos actualizados."

        frm!txtUltimaCarga = Format(fechaCarga, "dd/mm/yyyy hh:nn")
        frm!txtRegistros = registros
        frm!txtRequiere = "SI"
        frm!txtIdCarga = idCarga

        If Len(Motivo) = 0 Then
            frm!txtMotivo = "Se realizaron cambios en Odoo y la base debe actualizarse."
        Else
            frm!txtMotivo = Motivo
        End If

        If IsNull(fechaSolicitud) Then
            frm!txtFechaSolicitud = Null
        Else
            frm!txtFechaSolicitud = Format(fechaSolicitud, "dd/mm/yyyy hh:nn")
        End If

    Else
        frm!lblEstadoGrande.Caption = "BASE ODOO ACTUALIZADA"
        frm!lblEstadoGrande.ForeColor = C_GREEN
        frm!barraEstado.BackColor = C_GREEN
        frm!lblEstadoTexto.Caption = _
            "La base vigente esta lista para utilizarse en busquedas, costos, precios y comparaciones."

        frm!txtUltimaCarga = Format(fechaCarga, "dd/mm/yyyy hh:nn")
        frm!txtRegistros = registros
        frm!txtRequiere = "NO"
        frm!txtIdCarga = idCarga
        frm!txtMotivo = "No existen cambios pendientes de reflejar en la base Odoo."
        frm!txtFechaSolicitud = Null
    End If

    SICOT_06_RefrescarMenu

    Exit Sub

Err_Handler:
    MsgBox "No fue posible actualizar el estado de Odoo." & vbCrLf & _
           Err.Description, vbExclamation, "SICOT"
End Sub

' ==============================================================================
' MARCAR QUE SE REQUIERE ACTUALIZACION
' USADA POR MODULOS ADMINISTRATIVOS POSTERIORES
' ==============================================================================
Public Sub SICOT_06_MarcarRequiereActualizacion(ByVal Motivo As String)
    On Error GoTo Err_Handler

    Dim motivoAnterior As String
    motivoAnterior = Nz(DLookup("MotivoActualizacionOdoo", "SICOT_CONFIG"), "")

    Dim motivoFinal As String

    If Len(Trim$(motivoAnterior)) = 0 Then
        motivoFinal = Trim$(Motivo)
    ElseIf InStr(1, motivoAnterior, Motivo, vbTextCompare) > 0 Then
        motivoFinal = motivoAnterior
    Else
        motivoFinal = motivoAnterior & vbCrLf & "- " & Trim$(Motivo)
    End If

    CurrentDb.Execute _
        "UPDATE SICOT_CONFIG SET " & _
        "EstadoBaseOdoo='REQUIERE ACTUALIZACION'," & _
        "RequiereActualizarOdoo=True," & _
        "MotivoActualizacionOdoo='" & SICOT_06_SQL(motivoFinal) & "'," & _
        "FechaSolicitudActualizacion=Now()"

    If SICOT_06_FormCargado(SICOT_06_FORM) Then
        SICOT_06_Refrescar
    Else
        SICOT_06_RefrescarMenu
    End If

    Exit Sub

Err_Handler:
    MsgBox "No fue posible marcar la base Odoo como pendiente de actualizar." & vbCrLf & _
           Err.Description, vbExclamation, "SICOT"
End Sub

' ==============================================================================
' REFRESCAR MENU PRINCIPAL
' ==============================================================================
Public Sub SICOT_06_RefrescarMenu()
    On Error Resume Next

    If Not SICOT_06_FormCargado("frmSICOT_MenuPrincipal") Then Exit Sub

    Dim frm As Form
    Set frm = Forms("frmSICOT_MenuPrincipal")

    Dim requiere As Boolean
    Dim fecha As Variant
    Dim registros As Long

    requiere = Nz(DLookup("RequiereActualizarOdoo", "SICOT_CONFIG"), True)
    fecha = DLookup("FechaUltimaCargaOdoo", "SICOT_CONFIG")
    registros = DCount("*", "SICOT_PRODUCTOS_ODOO")

    If registros = 0 Or IsNull(fecha) Then
        frm!lblOdooTitulo.Caption = "BASE ODOO SIN CARGA"
        frm!lblOdooIndicador.Caption = "!"
        frm!lblOdooIndicador.ForeColor = C_AMBER

    ElseIf requiere Then
        frm!lblOdooTitulo.Caption = "BASE ODOO PENDIENTE DE ACTUALIZAR"
        frm!lblOdooIndicador.Caption = "!"
        frm!lblOdooIndicador.ForeColor = C_AMBER

    Else
        frm!lblOdooTitulo.Caption = "BASE ODOO ACTUALIZADA"
        frm!lblOdooIndicador.Caption = ChrW(&H2714)
        frm!lblOdooIndicador.ForeColor = C_GREEN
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

' ==============================================================================
' IR A CARGAR ODOO
' ==============================================================================
Public Function SICOT_06_IrACargarOdoo() As Boolean
    On Error GoTo Err_Handler

    If SICOT_06_ExisteFormulario("frmSICOT_CargarOdoo") Then
        DoCmd.OpenForm "frmSICOT_CargarOdoo", acNormal
    Else
        MsgBox "El modulo de Carga Odoo no esta instalado.", _
               vbExclamation, "SICOT"
    End If

    SICOT_06_IrACargarOdoo = True
    Exit Function

Err_Handler:
    MsgBox Err.Description, vbExclamation, "SICOT"
End Function

' ==============================================================================
' HISTORIAL
' ==============================================================================
Public Function SICOT_06_AbrirHistorial() As Boolean
    On Error GoTo Err_Handler

    If SICOT_06_ExisteFormulario("frmSICOT_HistorialCargasOdoo") Then
        DoCmd.OpenForm "frmSICOT_HistorialCargasOdoo", acNormal
    Else
        MsgBox "El Historial de Cargas Odoo no esta instalado.", _
               vbExclamation, "SICOT"
    End If

    SICOT_06_AbrirHistorial = True
    Exit Function

Err_Handler:
    MsgBox Err.Description, vbExclamation, "SICOT"
End Function

' ==============================================================================
' REGRESAR
' ==============================================================================
Public Function SICOT_06_Regresar() As Boolean
    On Error Resume Next

    DoCmd.Close acForm, SICOT_06_FORM

    If SICOT_06_ExisteFormulario("frmSICOT_MenuPrincipal") Then
        DoCmd.OpenForm "frmSICOT_MenuPrincipal", acNormal
        SICOT_06_RefrescarMenu
    End If

    SICOT_06_Regresar = True
End Function

' ==============================================================================
' HELPERS VISUALES
' ==============================================================================
Private Sub SICOT_06_InfoCard(ByVal frm As Form, _
                              ByVal nombre As String, _
                              ByVal titulo As String, _
                              ByVal campo As String, _
                              ByVal L As Long, _
                              ByVal T As Long, _
                              ByVal W As Long, _
                              ByVal H As Long, _
                              ByVal accent As Long)

    SICOT_06_Box frm, "bx_" & nombre, L, T, W, H, _
                 RGB(255, 255, 255), RGB(214, 220, 226)

    SICOT_06_Box frm, "acc_" & nombre, L, T, 130, H, _
                 accent, accent

    SICOT_06_Label frm, "lbl_" & nombre, titulo, _
                   L + 330, T + 180, W - 600, 260, _
                   9, C_MUTED, True, 1

    Dim txt As Control
    Set txt = CreateControl(frm.Name, acTextBox, acDetail, , , _
                            L + 330, T + 500, W - 600, 420)

    With txt
        .Name = campo
        .ControlSource = ""
        .Locked = True
        .TabStop = False
        .BackStyle = 0
        .BorderStyle = 0
        .FontName = "Segoe UI"
        .FontSize = 13
        .FontBold = True
        .ForeColor = accent
    End With
End Sub

Private Sub SICOT_06_Box(ByVal frm As Form, _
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

Private Sub SICOT_06_Label(ByVal frm As Form, _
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

Private Sub SICOT_06_TextBox(ByVal frm As Form, _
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

Private Sub SICOT_06_Memo(ByVal frm As Form, _
                          ByVal nombre As String, _
                          ByVal L As Long, _
                          ByVal T As Long, _
                          ByVal W As Long, _
                          ByVal H As Long)

    Dim c As Control
    Set c = CreateControl(frm.Name, acTextBox, acDetail, , , L, T, W, H)

    With c
        .Name = nombre
        .ControlSource = ""
        .FontName = "Segoe UI"
        .FontSize = 9
        .BackColor = RGB(240, 243, 246)
        .ForeColor = C_TEXT
        .BorderColor = RGB(192, 200, 208)
        .SpecialEffect = 0
        .Locked = True
        .TabStop = False
        .ScrollBars = 2
        .EnterKeyBehavior = True
    End With
End Sub

Private Sub SICOT_06_Button(ByVal frm As Form, _
                            ByVal nombre As String, _
                            ByVal texto As String, _
                            ByVal L As Long, _
                            ByVal T As Long, _
                            ByVal W As Long, _
                            ByVal H As Long, _
                            ByVal fondo As Long, _
                            ByVal colorTexto As Long, _
                            ByVal evento As String)

    SICOT_06_Box frm, "bg_" & nombre, _
                 L, T, W, H, fondo, fondo

    SICOT_06_Label frm, "tx_" & nombre, texto, _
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

' ==============================================================================
' HELPERS DATOS / OBJETOS
' ==============================================================================
Private Function SICOT_06_SQL(ByVal texto As String) As String
    SICOT_06_SQL = Replace(texto, "'", "''")
End Function

Private Function SICOT_06_ExisteTabla(ByVal nombreTabla As String) As Boolean
    On Error GoTo NoExiste

    Dim T As Object
    Set T = CurrentDb.TableDefs(nombreTabla)

    SICOT_06_ExisteTabla = True
    Exit Function

NoExiste:
    SICOT_06_ExisteTabla = False
End Function

Private Function SICOT_06_ExisteFormulario(ByVal nombreFormulario As String) As Boolean
    On Error GoTo NoExiste

    Dim ao As AccessObject

    For Each ao In CurrentProject.AllForms
        If StrComp(ao.Name, nombreFormulario, vbTextCompare) = 0 Then
            SICOT_06_ExisteFormulario = True
            Exit Function
        End If
    Next ao

NoExiste:
End Function

Private Function SICOT_06_FormCargado(ByVal nombreFormulario As String) As Boolean
    On Error GoTo NoExiste

    SICOT_06_FormCargado = CurrentProject.AllForms(nombreFormulario).IsLoaded
    Exit Function

NoExiste:
    SICOT_06_FormCargado = False
End Function