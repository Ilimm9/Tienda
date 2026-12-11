Option Compare Database
Option Explicit

' ==============================================================================
' SICOT - MODULO 13
' VISTA DE USUARIO / MODO DESARROLLO
'
' EJECUTAR:
'   SICOT_13_Instalar_VistaUsuarios
'
' VISTA DE USUARIO:
'   - Oculta Ribbon y Panel de Navegacion.
'   - Maximiza el FORMULARIO dentro de Access.
'   - NO bloquea la ventana de Access.
'   - Access se puede minimizar, restaurar, mover y acomodar junto a Odoo.
'
' ADMINISTRADOR:
'   - Desde Configuracion del Sistema puede volver a mostrar Access completo.
'   - Puede abrir el Editor VBA con ALT+F11 y revisar los modulos.
' ==============================================================================

Private Const F_MENU As String = "frmSICOT_MenuPrincipal"
Private Const F_CONFIG As String = "frmSICOT_Configuracion"
Private Const F_LOGIN As String = "frmSICOT_Login"

Private Const C_WHITE As Long = 16777215
Private Const C_NAVY As Long = 5386245
Private Const C_GREEN As Long = 5210179
Private Const C_GRAY As Long = 7364695

' ==============================================================================
' INSTALADOR
' ==============================================================================
Public Sub SICOT_13_Instalar_VistaUsuarios_V2()
    On Error GoTo EH

    Application.Echo False
    DoCmd.SetWarnings False

    On Error Resume Next
    DoCmd.Close acForm, F_CONFIG, acSaveYes
    DoCmd.Close acForm, F_MENU, acSaveYes
    On Error GoTo EH

    SICOT_13_ConectarLogin
    SICOT_13_ConectarMenu
    SICOT_13_AgregarBotonesConfiguracion

    DoCmd.SetWarnings True
    Application.Echo True

    ' Volver a abrir la pantalla correcta.
    If SICOT_13_HaySesion() Then
        DoCmd.OpenForm F_MENU, acNormal
    Else
        DoCmd.OpenForm F_LOGIN, acNormal
    End If

    MsgBox "Vista de Usuario instalada correctamente." & vbCrLf & vbCrLf & _
           "SICOT quedara en vista limpia para trabajar." & vbCrLf & _
           "La ventana de Access se puede minimizar, restaurar y mover " & _
           "para trabajar al mismo tiempo con Odoo." & vbCrLf & vbCrLf & _
           "Como ADMINISTRADOR puede recuperar Access completo desde " & _
           "Configuracion del Sistema.", _
           vbInformation, "SICOT"
    Exit Sub

EH:
    DoCmd.SetWarnings True
    Application.Echo True

    MsgBox "No fue posible instalar la Vista de Usuario." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Sub

 ' ==============================================================================
' LOGIN - APLICA VISTA LIMPIA DESDE EL ARRANQUE
' ==============================================================================
Private Sub SICOT_13_ConectarLogin()
    On Error GoTo EH

    If Not SICOT_13_ExisteFormulario(F_LOGIN) Then
        Err.Raise vbObjectError + 1300, , _
                  "No existe " & F_LOGIN & ". Instale primero SICOT_11."
    End If

    On Error Resume Next
    DoCmd.Close acForm, F_LOGIN, acSaveYes
    On Error GoTo EH

    DoCmd.OpenForm F_LOGIN, acDesign, , , , acHidden

    Dim frm As Form
    Set frm = Forms(F_LOGIN)

    ' Conserva la limpieza de sesion del Modulo 11 y agrega vista limpia.
    frm.OnLoad = "=SICOT_13_LoginAlCargar()"

    DoCmd.Save acForm, F_LOGIN
    DoCmd.Close acForm, F_LOGIN, acSaveYes
    Exit Sub

EH:
    On Error Resume Next
    DoCmd.Close acForm, F_LOGIN, acSaveYes
    On Error GoTo 0
    Err.Raise Err.Number, "SICOT_13_ConectarLogin", Err.Description
End Sub

Public Function SICOT_13_LoginAlCargar() As Boolean
    On Error Resume Next

    ' Primero conservar el comportamiento original del Login.
    SICOT_11_LoginAlCargar

    ' Siempre arrancar en vista limpia.
    SICOT_13_AplicarVistaUsuario

    SICOT_13_LoginAlCargar = True
End Function

' ==============================================================================
' MENU - CONSERVA SEGURIDAD DEL MODULO 11
' ==============================================================================
Private Sub SICOT_13_ConectarMenu()
    On Error GoTo EH

    If Not SICOT_13_ExisteFormulario(F_MENU) Then
        Err.Raise vbObjectError + 1301, , _
                  "No existe " & F_MENU & "."
    End If

    DoCmd.OpenForm F_MENU, acDesign, , , , acHidden

    Dim frm As Form
    Set frm = Forms(F_MENU)

    frm.OnLoad = "=SICOT_13_MenuAlCargar()"

    DoCmd.Save acForm, F_MENU
    DoCmd.Close acForm, F_MENU, acSaveYes
    Exit Sub

EH:
    On Error Resume Next
    DoCmd.Close acForm, F_MENU, acSaveYes
    On Error GoTo 0
    Err.Raise Err.Number, "SICOT_13_ConectarMenu", Err.Description
End Sub

Public Function SICOT_13_MenuAlCargar() As Boolean
    On Error GoTo EH

    ' Mantener primero la validacion de sesion y encabezado del Modulo 11.
    On Error Resume Next
    SICOT_11_MenuAlCargar
    On Error GoTo EH

    If SICOT_13_HaySesion() Then
        If Not SICOT_13_EstaEnModoDesarrollo() Then
            SICOT_13_AplicarVistaUsuario
        End If
    End If

    SICOT_13_MenuAlCargar = True
    Exit Function

EH:
    MsgBox "No fue posible aplicar la vista de SICOT." & vbCrLf & _
           Err.Description, vbExclamation, "SICOT"
End Function

' ==============================================================================
' VISTA DE USUARIO
' ==============================================================================
Public Function SICOT_13_AplicarVistaUsuario() As Boolean
    On Error Resume Next

    SICOT_13_SetModoDesarrollo False

    ' Ocultar Ribbon.
    DoCmd.ShowToolbar "Ribbon", 2

    ' Ocultar panel de navegacion.
    On Error Resume Next
    DoCmd.NavigateTo "acNavigationCategoryObjectType"
    DoCmd.SelectObject acTable, , True
    DoCmd.RunCommand acCmdWindowHide
    On Error GoTo 0

    ' Ocultar barra de estado.
    Application.SetOption "Show Status Bar", False

    ' Maximizar SOLO el objeto/formulario activo dentro de Access.
    ' La ventana principal de Access conserva minimizar/restaurar/mover.
    DoCmd.Maximize

    SICOT_13_AplicarVistaUsuario = True
End Function

Public Function SICOT_13_VolverVistaUsuario() As Boolean
    On Error GoTo EH

    If UCase$(SICOT_13_RolActual()) <> "ADMINISTRADOR" Then
        MsgBox "ACCESO RESTRINGIDO." & vbCrLf & _
               "Esta opcion requiere permisos de ADMINISTRADOR.", _
               vbExclamation, "SICOT"
        Exit Function
    End If

    SICOT_13_AplicarVistaUsuario

    MsgBox "Vista de usuario activada.", vbInformation, "SICOT"

    SICOT_13_VolverVistaUsuario = True
    Exit Function

EH:
    MsgBox "No fue posible activar la vista de usuario." & vbCrLf & _
           Err.Description, vbExclamation, "SICOT"
End Function

' ==============================================================================
' MODO DESARROLLO / VER MODULOS
' ==============================================================================
Public Function SICOT_13_VerAccessModulos() As Boolean
    On Error GoTo EH

    If UCase$(SICOT_13_RolActual()) <> "ADMINISTRADOR" Then
        MsgBox "ACCESO RESTRINGIDO." & vbCrLf & vbCrLf & _
               "Solo un ADMINISTRADOR puede mostrar los objetos de Access.", _
               vbExclamation, "SICOT"
        Exit Function
    End If

    SICOT_13_SetModoDesarrollo True

    ' Restaurar vista normal del objeto activo.
    On Error Resume Next
    DoCmd.Restore
    On Error GoTo EH

    ' Mostrar Ribbon.
    DoCmd.ShowToolbar "Ribbon", 1

    ' Mostrar Panel de Navegacion.
    On Error Resume Next
    DoCmd.SelectObject acTable, , True
    On Error GoTo EH

    Application.SetOption "Show Status Bar", True

    MsgBox "VISTA DE ACCESS ACTIVADA." & vbCrLf & vbCrLf & _
           "Ya puede ver tablas, consultas, formularios y demas objetos." & vbCrLf & _
           "Para revisar los modulos VBA presione ALT + F11." & vbCrLf & vbCrLf & _
           "Cuando termine, regrese a Configuracion del Sistema y pulse " & _
           "VOLVER A VISTA USUARIO.", _
           vbInformation, "SICOT"

    SICOT_13_VerAccessModulos = True
    Exit Function

EH:
    MsgBox "No fue posible mostrar la vista completa de Access." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Function

' ==============================================================================
' BOTONES EN CONFIGURACION
' ==============================================================================
Private Sub SICOT_13_AgregarBotonesConfiguracion()
    On Error GoTo EH

    If Not SICOT_13_ExisteFormulario(F_CONFIG) Then
        Err.Raise vbObjectError + 1302, , _
                  "No existe " & F_CONFIG & ". Instale primero SICOT_12."
    End If

    DoCmd.OpenForm F_CONFIG, acDesign, , , , acHidden

    Dim frm As Form
    Set frm = Forms(F_CONFIG)

    ' Eliminar controles anteriores si el instalador se vuelve a ejecutar.
    SICOT_13_BorrarControl frm, "bxVistaAccess"
    SICOT_13_BorrarControl frm, "lblVistaAccess"
    SICOT_13_BorrarControl frm, "lblVistaNota"
    SICOT_13_BorrarControl frm, "cmdVerAccess"
    SICOT_13_BorrarControl frm, "cmdVistaUsuario"

    ' Crear una franja administrativa al pie.
    SICOT_13_Box frm, "bxVistaAccess", _
                 650, 10200, 17500, 900, _
                 RGB(242, 246, 250), RGB(198, 208, 218)

    SICOT_13_Label frm, "lblVistaAccess", _
                   "VISTA DE ACCESS / DESARROLLO", _
                   950, 10420, 3800, 280, _
                   10, RGB(38, 50, 62), True, 1

    SICOT_13_Label frm, "lblVistaNota", _
                   "Solo ADMINISTRADOR. Permite volver a ver objetos y modulos de Access.", _
                   950, 10700, 6500, 240, _
                   8, RGB(95, 105, 115), False, 1

    SICOT_13_Button frm, "cmdVerAccess", _
                    "VER ACCESS / MODULOS", _
                    11650, 10360, 2900, 500, _
                    RGB(47, 86, 120), C_WHITE, _
                    "=SICOT_13_VerAccessModulos()"

    SICOT_13_Button frm, "cmdVistaUsuario", _
                    "VOLVER A VISTA USUARIO", _
                    14800, 10360, 2850, 500, _
                    RGB(39, 128, 79), C_WHITE, _
                    "=SICOT_13_VolverVistaUsuario()"

    ' Aumentar un poco la altura para evitar cortes.
    If frm.Section(acDetail).Height < 11300 Then
        frm.Section(acDetail).Height = 11300
    End If

    DoCmd.Save acForm, F_CONFIG
    DoCmd.Close acForm, F_CONFIG, acSaveYes
    Exit Sub

EH:
    On Error Resume Next
    DoCmd.Close acForm, F_CONFIG, acSaveYes
    On Error GoTo 0
    Err.Raise Err.Number, "SICOT_13_AgregarBotonesConfiguracion", Err.Description
End Sub

' ==============================================================================
' ESTADO DE DESARROLLO
' ==============================================================================
Private Sub SICOT_13_SetModoDesarrollo(ByVal activo As Boolean)
    On Error Resume Next

    TempVars.Remove "SICOT_ModoDesarrollo"
    TempVars.Add "SICOT_ModoDesarrollo", activo
End Sub

Private Function SICOT_13_EstaEnModoDesarrollo() As Boolean
    On Error GoTo NO

    SICOT_13_EstaEnModoDesarrollo = _
        CBool(TempVars("SICOT_ModoDesarrollo").Value)

    Exit Function

NO:
    SICOT_13_EstaEnModoDesarrollo = False
End Function

Private Function SICOT_13_HaySesion() As Boolean
    On Error GoTo NO

    SICOT_13_HaySesion = _
        (Len(Trim$(Nz(TempVars("SICOT_Usuario").Value, ""))) > 0)

    Exit Function

NO:
    SICOT_13_HaySesion = False
End Function

Private Function SICOT_13_RolActual() As String
    On Error GoTo NO

    SICOT_13_RolActual = _
        Nz(TempVars("SICOT_Rol").Value, "")

    Exit Function

NO:
    SICOT_13_RolActual = ""
End Function

' ==============================================================================
' HELPERS FORMULARIOS
' ==============================================================================
Private Function SICOT_13_ExisteFormulario(ByVal nombre As String) As Boolean
    On Error GoTo NO

    Dim ao As AccessObject

    For Each ao In CurrentProject.AllForms
        If StrComp(ao.Name, nombre, vbTextCompare) = 0 Then
            SICOT_13_ExisteFormulario = True
            Exit Function
        End If
    Next ao

NO:
End Function

Private Function SICOT_13_FormCargado(ByVal nombre As String) As Boolean
    On Error GoTo NO

    SICOT_13_FormCargado = CurrentProject.AllForms(nombre).IsLoaded
    Exit Function

NO:
    SICOT_13_FormCargado = False
End Function

Private Sub SICOT_13_BorrarControl(ByVal frm As Form, ByVal nombre As String)
    On Error Resume Next
    DeleteControl frm.Name, nombre
    On Error GoTo 0
End Sub

Private Sub SICOT_13_Box(ByVal frm As Form, _
                         ByVal nombre As String, _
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
        .SpecialEffect = 0
    End With
End Sub

Private Sub SICOT_13_Label(ByVal frm As Form, _
                           ByVal nombre As String, _
                           ByVal texto As String, _
                           ByVal L As Long, ByVal T As Long, _
                           ByVal W As Long, ByVal H As Long, _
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

Private Sub SICOT_13_Button(ByVal frm As Form, _
                            ByVal nombre As String, _
                            ByVal texto As String, _
                            ByVal L As Long, ByVal T As Long, _
                            ByVal W As Long, ByVal H As Long, _
                            ByVal fondo As Long, _
                            ByVal colorTexto As Long, _
                            ByVal evento As String)

    Dim c As Control
    Set c = CreateControl(frm.Name, acCommandButton, acDetail, , , L, T, W, H)

    With c
        .Name = nombre
        .Caption = texto
        .FontName = "Segoe UI"
        .FontSize = 8
        .FontBold = True
        .ForeColor = colorTexto
        .BackColor = fondo
        .OnClick = evento
    End With
End Sub