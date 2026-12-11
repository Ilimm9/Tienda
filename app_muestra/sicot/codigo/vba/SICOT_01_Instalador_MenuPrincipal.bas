Option Compare Database
Option Explicit

' ================================================================
' SICOT - SISTEMA DE CAPTURA DE TICKETS Y CONTROL DE COMPRAS
' MODULO 01 - INSTALADOR MENU PRINCIPAL
'
' REGLAS DEL PROYECTO:
'   - Modulos enumerados.
'   - Sin parches: las correcciones se hacen dentro del modulo completo.
'   - Menu principal oficial SIN menu lateral.
'   - Interfaz moderna, visual y con colores.
'   - Navegacion rapida.
'
' CREA:
'   frmSICOT_MenuPrincipal
'
' EJECUTAR DESDE VENTANA INMEDIATO:
'   SICOT_01_Instalar_MenuPrincipal
' ================================================================

Private Const SICOT_FORM_MENU As String = "frmSICOT_MenuPrincipal"

' ---------- PALETA ----------
Private Const CLR_NAVY As Long = 5458944          ' RGB(0,79,131) aprox BGR
Private Const CLR_NAVY_DARK As Long = 4202506
Private Const CLR_BLUE As Long = 13064704
Private Const CLR_GREEN As Long = 5489984
Private Const CLR_PURPLE As Long = 10040217
Private Const CLR_RED As Long = 3558708
Private Const CLR_SLATE As Long = 7895160
Private Const CLR_WHITE As Long = 16777215
Private Const CLR_TEXT As Long = 2236962
Private Const CLR_BG As Long = 16448250
Private Const CLR_BORDER As Long = 14540253
Private Const CLR_WARNING As Long = 13434879

' ================================================================
' INSTALADOR
' ================================================================
Public Sub SICOT_01_Instalar_MenuPrincipal()
    On Error GoTo Err_Handler

    Application.Echo False
    DoCmd.SetWarnings False

    If SICOT_01_ExisteObjeto(acForm, SICOT_FORM_MENU) Then
        On Error Resume Next
        DoCmd.Close acForm, SICOT_FORM_MENU, acSaveNo
        On Error GoTo Err_Handler
        DoCmd.DeleteObject acForm, SICOT_FORM_MENU
    End If

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "SICOT - Sistema de Captura de Tickets y Control de Compras"
        .RecordSelectors = False
        .NavigationButtons = False
        .DividingLines = False
        .ScrollBars = 0
        .AutoCenter = True
        .AutoResize = True
        .PopUp = False
        .Modal = False
        .BorderStyle = 1
        .Width = 22400
        .Section(acDetail).Height = 14250
        .Section(acDetail).BackColor = RGB(248, 250, 252)
    End With

    ' ============================================================
    ' ENCABEZADO
    ' ============================================================
    SICOT_01_Box frm, "bxHeader", 0, 0, 22400, 1760, RGB(5, 48, 82), RGB(5, 48, 82)

    ' Icono + nombre del sistema. Se dejan margenes mayores para evitar texto cortado.
    SICOT_01_Icon frm, "icoSICOT", ChrW(&H2611), 330, 330, 650, 650, 28, CLR_WHITE
    SICOT_01_Label frm, "lblLogo", "SICOT", 1120, 245, 2700, 600, 25, CLR_WHITE, True, 1
    SICOT_01_Label frm, "lblSubtitulo", _
        "Sistema de Captura de Tickets" & vbCrLf & "y Control de Compras", _
        1120, 825, 4200, 700, 11, CLR_WHITE, False, 1

    ' Estado Odoo
    SICOT_01_Box frm, "bxOdooEstado", 7100, 180, 6500, 1320, RGB(7, 58, 97), RGB(31, 93, 138)
    SICOT_01_Label frm, "lblOdooTitulo", "BASE ODOO ACTUALIZADA", 7440, 315, 3900, 380, 11, CLR_WHITE, True, 1
    SICOT_01_Label frm, "lblOdooFecha", "Ultima actualizacion: Sin carga registrada", 7440, 735, 4700, 330, 9, CLR_WHITE, False, 1
    SICOT_01_Label frm, "lblOdooRegistros", "Registros cargados: 0", 7440, 1080, 4200, 320, 9, CLR_WHITE, False, 1
    SICOT_01_Icon frm, "lblOdooIndicador", ChrW(&H2714), 12820, 410, 520, 520, 20, RGB(68, 201, 111)

    ' Usuario
    SICOT_01_Label frm, "lblUserCab", "Usuario:", 14500, 260, 1200, 330, 9, CLR_WHITE, False, 1
    SICOT_01_Label frm, "lblUsuario", "ADMINISTRADOR", 14500, 565, 2500, 360, 10, CLR_WHITE, True, 1
    SICOT_01_Label frm, "lblRolCab", "Rol:", 14500, 910, 700, 320, 9, CLR_WHITE, False, 1
    SICOT_01_Label frm, "lblRol", "Administrador", 14500, 1190, 2000, 330, 9, CLR_WHITE, False, 1

    SICOT_01_Button frm, "cmdCerrarSesion", "Cerrar Sesion", 19100, 555, 2600, 650, _
                    RGB(255, 255, 255), RGB(5, 48, 82), "=SICOT_01_MenuAccion(""CERRAR"")"

    ' ============================================================
    ' TITULO
    ' ============================================================
    SICOT_01_Label frm, "lblMenu", "MENU PRINCIPAL", 420, 1980, 4200, 450, 19, CLR_TEXT, True, 1

    ' ============================================================
    ' FILA SUPERIOR
    ' ============================================================
    ' CAPTURA
    SICOT_01_SectionBox frm, "CAPTURA", 430, 2570, 6900, 4870, RGB(31, 103, 183)
    SICOT_01_ActionCard frm, "cmdCapturar", ChrW(&H25B6), "Capturar Ticket", _
                        "Iniciar un nuevo ticket de compra", _
                        700, 3220, 6350, 1020, RGB(31, 103, 183), _
                        "=SICOT_01_MenuAccion(""CAPTURAR"")"

    SICOT_01_ActionCard frm, "cmdEnCaptura", ChrW(&H270E), "Tickets en Captura", _
                        "Ver y continuar tickets guardados", _
                        700, 4380, 6350, 1020, RGB(31, 103, 183), _
                        "=SICOT_01_MenuAccion(""ENCAPTURA"")"

    SICOT_01_ActionCard frm, "cmdHistorial", ChrW(&H23F1), "Historial de Tickets", _
                        "Consultar tickets capturados", _
                        700, 5540, 6350, 1020, RGB(31, 103, 183), _
                        "=SICOT_01_MenuAccion(""HISTORIAL"")"

    ' CATALOGOS
    SICOT_01_SectionBox frm, "CATALOGOS", 7560, 2570, 6900, 4870, RGB(39, 128, 79)
    SICOT_01_ActionCard frm, "cmdPresentaciones", ChrW(&H25A3), "Catalogo de Presentaciones", _
                        "Administrar presentaciones de compra y piezas", _
                        7840, 3220, 6350, 1420, RGB(39, 128, 79), _
                        "=SICOT_01_MenuAccion(""PRESENTACIONES"")"

    ' ODOO
    SICOT_01_SectionBox frm, "ODOO", 14690, 2570, 7280, 4870, RGB(102, 67, 148)
    SICOT_01_ActionCard frm, "cmdCargarOdoo", ChrW(&H25C9), "Cargar Base de Odoo", _
                        "Importar reporte de productos desde Odoo", _
                        14970, 3220, 6720, 1020, RGB(102, 67, 148), _
                        "=SICOT_01_MenuAccion(""CARGARODOO"")"

    SICOT_01_ActionCard frm, "cmdHistCargas", ChrW(&H21E7), "Historial de Cargas Odoo", _
                        "Ver cargas anteriores de Odoo", _
                        14970, 4380, 6720, 1020, RGB(102, 67, 148), _
                        "=SICOT_01_MenuAccion(""HISTCARGAS"")"

    SICOT_01_ActionCard frm, "cmdEstadoOdoo", ChrW(&H21BB), "Estado de Actualizacion", _
                        "Verificar si es necesario cargar una base actualizada", _
                        14970, 5540, 6720, 1020, RGB(102, 67, 148), _
                        "=SICOT_01_MenuAccion(""ESTADOODOO"")"

    ' ============================================================
    ' REPORTES SOLO ADMINISTRADOR
    ' ============================================================
    SICOT_01_Box frm, "bxReportes", 430, 7700, 15400, 3600, RGB(255, 255, 255), RGB(228, 186, 186)
    SICOT_01_Box frm, "bxReportesHeader", 430, 7700, 15400, 560, RGB(180, 43, 48), RGB(180, 43, 48)
    SICOT_01_Label frm, "lblReportes", "REPORTES (SOLO ADMINISTRADOR)", _
                   430, 7830, 15400, 300, 11, CLR_WHITE, True, 2

    SICOT_01_ReportCard frm, "cmdNuevos", "N", "NUEVOS" & vbCrLf & "PRODUCTOS", _
                        "Productos nuevos que deben crearse en Odoo", _
                        700, 8500, 2700, 2300, RGB(92, 165, 63), _
                        "=SICOT_01_MenuAccion(""NUEVOS"")"

    SICOT_01_ReportCard frm, "cmdPrecio", "$", "CAMBIO DE" & vbCrLf & "PRECIO", _
                        "Productos que requieren actualizacion de precio", _
                        3690, 8500, 2700, 2300, RGB(216, 144, 0), _
                        "=SICOT_01_MenuAccion(""PRECIO"")"

    SICOT_01_ReportCard frm, "cmdCodigo", ChrW(&H2261), "CAMBIO DE" & vbCrLf & "CODIGO", _
                        "Productos que cambiaron de codigo de barras", _
                        6680, 8500, 2700, 2300, RGB(102, 67, 148), _
                        "=SICOT_01_MenuAccion(""CODIGO"")"

    SICOT_01_ReportCard frm, "cmdComprasPend", ChrW(&H25B6), "COMPRAS PENDIENTES" & vbCrLf & "DE REGISTRAR", _
                        "Tickets pendientes de registrar en Odoo", _
                        9670, 8500, 2700, 2300, RGB(190, 45, 49), _
                        "=SICOT_01_MenuAccion(""COMPRASPEND"")"

    SICOT_01_ReportCard frm, "cmdElaborados", ChrW(&H2714), "ELABORADOS /" & vbCrLf & "SEGUIMIENTO", _
                        "Seguimiento de movimientos ya elaborados", _
                        12660, 8500, 2700, 2300, RGB(38, 126, 139), _
                        "=SICOT_01_MenuAccion(""ELABORADOS"")"

    ' ============================================================
    ' CONFIGURACION
    ' ============================================================
    SICOT_01_Box frm, "bxConfig", 16070, 7700, 5900, 3600, RGB(255, 255, 255), RGB(190, 199, 207)
    SICOT_01_Box frm, "bxConfigHeader", 16070, 7700, 5900, 560, RGB(70, 91, 112), RGB(70, 91, 112)
    SICOT_01_Label frm, "lblConfig", "CONFIGURACION", 16070, 7830, 5900, 300, 11, CLR_WHITE, True, 2

    SICOT_01_ActionCard frm, "cmdUsuarios", ChrW(&H263A), "Usuarios", _
                        "Administrar usuarios del sistema", _
                        16400, 8490, 5240, 900, RGB(70, 91, 112), _
                        "=SICOT_01_MenuAccion(""USUARIOS"")"

    SICOT_01_ActionCard frm, "cmdConfiguracion", ChrW(&H2699), "Configuracion del Sistema", _
                        "Parametros generales del sistema", _
                        16400, 9620, 5240, 900, RGB(70, 91, 112), _
                        "=SICOT_01_MenuAccion(""CONFIG"")"

    ' ============================================================
    ' AVISO BASE ODOO
    ' ============================================================
    SICOT_01_Box frm, "bxAvisoOdoo", 430, 11600, 21540, 1120, RGB(255, 249, 231), RGB(235, 184, 72)
    SICOT_01_Label frm, "lblAvisoIcono", "!", 720, 11840, 450, 450, 20, RGB(205, 142, 0), True, 2
    SICOT_01_Label frm, "lblAvisoTitulo", "BASE ODOO: ESTADO DE ACTUALIZACION", _
                   1300, 11790, 6700, 280, 10, RGB(70, 70, 70), True, 1
    SICOT_01_Label frm, "lblAvisoTexto", _
                   "Cuando se realicen cambios en Odoo (productos nuevos, precios o codigos), el sistema indicara que debe cargarse una nueva base.", _
                   1300, 12090, 13900, 400, 9, RGB(75, 75, 75), False, 1

    SICOT_01_Button frm, "cmdIrCargar", "Ir a Cargar Base de Odoo", 18100, 11835, 3400, 560, _
                    RGB(255, 255, 255), RGB(74, 91, 112), "=SICOT_01_MenuAccion(""CARGARODOO"")"

    ' ============================================================
    ' PIE
    ' ============================================================
    SICOT_01_Box frm, "bxPie", 0, 13020, 22400, 680, RGB(242, 245, 248), RGB(217, 223, 229)
    SICOT_01_Label frm, "lblVersion", "Version 1.0.0", 400, 13220, 2000, 250, 9, RGB(75, 75, 75), False, 1
    SICOT_01_Label frm, "lblBD", "Base de datos: SICOT.accdb", 4200, 13220, 4300, 250, 9, RGB(75, 75, 75), False, 1
    SICOT_01_Label frm, "lblRuta", "Ruta de datos: pendiente de configurar", 10100, 13220, 6000, 250, 9, RGB(75, 75, 75), False, 1
    SICOT_01_Label frm, "lblFechaSistema", Format(Now(), "dd/mm/yyyy hh:nn am/pm"), 18700, 13220, 3200, 250, 9, RGB(75, 75, 75), False, 3

    ' Guardar con nombre definitivo
    DoCmd.Save acForm, frm.Name
    Dim tmpName As String
    tmpName = frm.Name
    DoCmd.Close acForm, tmpName, acSaveYes
    DoCmd.Rename SICOT_FORM_MENU, acForm, tmpName

    ' Abrir menu
    DoCmd.OpenForm SICOT_FORM_MENU, acNormal

Salida:
    DoCmd.SetWarnings True
    Application.Echo True
    Exit Sub

Err_Handler:
    DoCmd.SetWarnings True
    Application.Echo True
    MsgBox "No fue posible instalar el menu principal." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Sub

' ================================================================
' ACCIONES DEL MENU
' ================================================================
Public Function SICOT_01_MenuAccion(ByVal accion As String) As Boolean
    On Error GoTo Err_Handler

    Select Case UCase$(Trim$(accion))
        Case "CAPTURAR"
            SICOT_01_AbrirSiExiste "frmSICOT_CapturaTicket", "Captura de Ticket"

        Case "ENCAPTURA"
            SICOT_01_AbrirSiExiste "frmSICOT_TicketsEnCaptura", "Tickets en Captura"

        Case "HISTORIAL"
            SICOT_01_AbrirSiExiste "frmSICOT_HistorialTickets", "Historial de Tickets"

        Case "PRESENTACIONES"
            SICOT_01_AbrirSiExiste "frmSICOT_Presentaciones", "Catalogo de Presentaciones"

        Case "CARGARODOO"
            SICOT_01_AbrirSiExiste "frmSICOT_CargarOdoo", "Cargar Base de Odoo"

        Case "HISTCARGAS"
            SICOT_01_AbrirSiExiste "frmSICOT_HistorialCargasOdoo", "Historial de Cargas Odoo"

        Case "ESTADOODOO"
            SICOT_01_AbrirSiExiste "frmSICOT_EstadoOdoo", "Estado de Actualizacion Odoo"

        Case "NUEVOS"
            SICOT_01_AbrirSiExiste "frmSICOT_RepNuevosProductos", "Nuevos Productos"

        Case "PRECIO"
            SICOT_01_AbrirSiExiste "frmSICOT_RepCambiosPrecio", "Productos con Cambio de Precio"

        Case "CODIGO"
            SICOT_01_AbrirSiExiste "frmSICOT_RepCambiosCodigo", "Cambios de Codigo de Barras"

        Case "COMPRASPEND"
            SICOT_01_AbrirSiExiste "frmSICOT_RepComprasPendientes", "Compras Pendientes de Registrar"

        Case "ELABORADOS"
            SICOT_01_AbrirSiExiste "frmSICOT_RepElaborados", "Elaborados / Seguimiento"

        Case "USUARIOS"
            SICOT_01_AbrirSiExiste "frmSICOT_Usuarios", "Usuarios"

        Case "CONFIG"
            SICOT_01_AbrirSiExiste "frmSICOT_Configuracion", "Configuracion del Sistema"

        Case "CERRAR"
            If MsgBox("¿Desea cerrar SICOT?", vbQuestion + vbYesNo, "SICOT") = vbYes Then
                DoCmd.Close acForm, SICOT_FORM_MENU
            End If
    End Select

    SICOT_01_MenuAccion = True
    Exit Function

Err_Handler:
    MsgBox "No se pudo ejecutar la opcion seleccionada." & vbCrLf & _
           Err.Description, vbExclamation, "SICOT"
End Function

Private Sub SICOT_01_AbrirSiExiste(ByVal nombreFormulario As String, ByVal titulo As String)
    If SICOT_01_ExisteObjeto(acForm, nombreFormulario) Then
        DoCmd.OpenForm nombreFormulario, acNormal
    Else
        MsgBox titulo & vbCrLf & vbCrLf & _
               "Este modulo aun no ha sido instalado. El menu ya quedo preparado para enlazarlo.", _
               vbInformation, "SICOT"
    End If
End Sub

' ================================================================
' UTILIDADES DE DISEÑO
' ================================================================
Private Sub SICOT_01_SectionBox(ByVal frm As Form, ByVal titulo As String, _
                               ByVal L As Long, ByVal T As Long, _
                               ByVal W As Long, ByVal H As Long, _
                               ByVal HeaderColor As Long)

    SICOT_01_Box frm, "bx_" & Replace(titulo, " ", "_"), L, T, W, H, RGB(255, 255, 255), RGB(198, 205, 212)
    SICOT_01_Box frm, "bxh_" & Replace(titulo, " ", "_"), L, T, W, 620, HeaderColor, HeaderColor
    SICOT_01_Label frm, "lbl_" & Replace(titulo, " ", "_"), titulo, _
                   L, T + 155, W, 300, 12, CLR_WHITE, True, 2
End Sub

Private Sub SICOT_01_ActionCard(ByVal frm As Form, ByVal nombre As String, _
                               ByVal Icono As String, ByVal titulo As String, _
                               ByVal subtitulo As String, _
                               ByVal L As Long, ByVal T As Long, _
                               ByVal W As Long, ByVal H As Long, _
                               ByVal accent As Long, ByVal evento As String)

    SICOT_01_Box frm, "bx_" & nombre, L, T, W, H, RGB(255, 255, 255), RGB(218, 223, 229)
    SICOT_01_Box frm, "acc_" & nombre, L, T, 120, H, accent, accent

    ' Icono visible y separado del texto
    SICOT_01_Icon frm, "ico_" & nombre, Icono, L + 260, T + 220, 700, 650, 22, accent

    SICOT_01_Label frm, "ttl_" & nombre, titulo, L + 1150, T + 170, W - 1420, 360, 11, CLR_TEXT, True, 1
    SICOT_01_Label frm, "sub_" & nombre, subtitulo, L + 1150, T + 535, W - 1420, H - 600, 9, RGB(70, 70, 70), False, 1

    Dim btn As Control
    Set btn = CreateControl(frm.Name, acCommandButton, acDetail, , , L, T, W, H)
    With btn
        .Name = nombre
        .Caption = ""
        .Transparent = True
        .OnClick = evento
        .TabStop = True
    End With
End Sub

Private Sub SICOT_01_ReportCard(ByVal frm As Form, ByVal nombre As String, _
                               ByVal Icono As String, ByVal titulo As String, _
                               ByVal subtitulo As String, _
                               ByVal L As Long, ByVal T As Long, _
                               ByVal W As Long, ByVal H As Long, _
                               ByVal accent As Long, ByVal evento As String)

    SICOT_01_Box frm, "bx_" & nombre, L, T, W, H, RGB(255, 255, 255), RGB(232, 218, 218)
    SICOT_01_Box frm, "top_" & nombre, L, T, W, 110, accent, accent

    SICOT_01_Icon frm, "ico_" & nombre, Icono, L + 980, T + 260, 700, 520, 20, accent
    SICOT_01_Label frm, "ttl_" & nombre, titulo, L + 140, T + 780, W - 280, 600, 9, CLR_TEXT, True, 2
    SICOT_01_Label frm, "sub_" & nombre, subtitulo, L + 180, T + 1460, W - 360, 620, 8, RGB(75, 75, 75), False, 2

    Dim btn As Control
    Set btn = CreateControl(frm.Name, acCommandButton, acDetail, , , L, T, W, H)
    With btn
        .Name = nombre
        .Caption = ""
        .Transparent = True
        .OnClick = evento
        .TabStop = True
    End With
End Sub

Private Sub SICOT_01_Icon(ByVal frm As Form, ByVal nombre As String, _
                          ByVal Simbolo As String, ByVal L As Long, ByVal T As Long, _
                          ByVal W As Long, ByVal H As Long, _
                          ByVal tam As Integer, ByVal ColorIcono As Long)

    Dim c As Control
    Set c = CreateControl(frm.Name, acLabel, acDetail, , , L, T, W, H)

    With c
        .Name = nombre
        .Caption = Simbolo
        .BackStyle = 0
        .ForeColor = ColorIcono
        .FontName = "Segoe UI Symbol"
        .FontSize = tam
        .FontBold = True
        .TextAlign = 2
    End With
End Sub

Private Sub SICOT_01_Box(ByVal frm As Form, ByVal nombre As String, _
                        ByVal L As Long, ByVal T As Long, _
                        ByVal W As Long, ByVal H As Long, _
                        ByVal fondo As Long, ByVal borde As Long)

    Dim r As Control
    Set r = CreateControl(frm.Name, acRectangle, acDetail, , , L, T, W, H)
    With r
        .Name = nombre
        .BackStyle = 1
        .BackColor = fondo
        .BorderColor = borde
        .BorderWidth = 1
        .SpecialEffect = 0
    End With
End Sub

Private Sub SICOT_01_Label(ByVal frm As Form, ByVal nombre As String, _
                          ByVal texto As String, ByVal L As Long, ByVal T As Long, _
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

Private Sub SICOT_01_Button(ByVal frm As Form, ByVal nombre As String, _
                           ByVal texto As String, ByVal L As Long, ByVal T As Long, _
                           ByVal W As Long, ByVal H As Long, _
                           ByVal fondo As Long, ByVal colorTexto As Long, _
                           ByVal evento As String)

    Dim c As Control
    Set c = CreateControl(frm.Name, acCommandButton, acDetail, , , L, T, W, H)

    With c
        .Name = nombre
        .Caption = texto
        .FontName = "Segoe UI"
        .FontSize = 10
        .FontBold = True
        .ForeColor = colorTexto
        .BackColor = fondo
        .UseTheme = False
        .OnClick = evento
        .TabStop = True
    End With
End Sub

Private Function SICOT_01_ExisteObjeto(ByVal tipo As AcObjectType, _
                                       ByVal nombre As String) As Boolean
    On Error GoTo NoExiste

    Select Case tipo
        Case acForm
            SICOT_01_ExisteObjeto = CurrentProject.AllForms(nombre).IsLoaded Or _
                                    SICOT_01_FormExisteEnProyecto(nombre)
        Case Else
            SICOT_01_ExisteObjeto = False
    End Select
    Exit Function

NoExiste:
    SICOT_01_ExisteObjeto = False
End Function

Private Function SICOT_01_FormExisteEnProyecto(ByVal nombre As String) As Boolean
    On Error GoTo SALIR

    Dim ao As AccessObject
    For Each ao In CurrentProject.AllForms
        If StrComp(ao.Name, nombre, vbTextCompare) = 0 Then
            SICOT_01_FormExisteEnProyecto = True
            Exit Function
        End If
    Next ao

SALIR:
End Function