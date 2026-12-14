Option Compare Database
Option Explicit

' ==============================================================================
' SICOT - MODULO 11
' USUARIOS, LOGIN Y PERMISOS
'
' EJECUTAR:
'   SICOT_11_Instalar_UsuariosAcceso_V10
'
' CREA:
'   SICOT_USUARIOS
'   frmSICOT_Login
'   frmSICOT_Usuarios
'
' ROLES:
'   ADMINISTRADOR = acceso total
'   CAPTURISTA    = Capturar Ticket, Tickets en Captura,
'                   Historial de Tickets y Catalogo de Presentaciones
'
' El CAPTURISTA ve todo el menu, pero las opciones no autorizadas
' quedan bloqueadas al intentar ingresar.
' ==============================================================================

Private Const F_LOGIN As String = "frmSICOT_Login"
Private Const F_USUARIOS As String = "frmSICOT_Usuarios"
Private Const F_MENU As String = "frmSICOT_MenuPrincipal"

Private Const C_WHITE As Long = 16777215
Private Const C_TEXT As Long = 2500134
Private Const C_MUTED As Long = 6974058
Private Const C_NAVY As Long = 538629
Private Const C_BLUE As Long = 12096254
Private Const C_GREEN As Long = 5219128
Private Const C_RED As Long = 3156924
Private Const C_GRAY As Long = 7368816

' ==============================================================================
' INSTALADOR
' ==============================================================================
Public Sub SICOT_11_Instalar_UsuariosAcceso_V10()
    On Error GoTo EH

    Application.Echo False
    DoCmd.SetWarnings False

    On Error Resume Next
    DoCmd.Close acForm, "Formulario1", acSaveNo
    DoCmd.Close acForm, F_LOGIN, acSaveNo
    DoCmd.Close acForm, F_USUARIOS, acSaveNo
    DoCmd.Close acForm, F_MENU, acSaveYes
    On Error GoTo EH

    SICOT_11_CrearTablaUsuarios
    SICOT_11_CrearUsuarioInicialSiHaceFalta
    SICOT_11_AjustarClaveInicial

    SICOT_11_EliminarFormulario F_LOGIN
    SICOT_11_EliminarFormulario F_USUARIOS

    SICOT_11_CrearLogin
    SICOT_11_CrearUsuarios
    SICOT_11_ConectarMenuSeguridad
    SICOT_11_ConfigurarAutoExec

    DoCmd.SetWarnings True
    Application.Echo True

    ' Finalizar siempre sin sesión y mostrar Login para probar de inmediato.
    SICOT_11_LimpiarSesion

    If Not SICOT_11_FormCargado(F_LOGIN) Then
        DoCmd.OpenForm F_LOGIN, acNormal
    End If

    MsgBox "Usuarios y acceso instalados correctamente." & vbCrLf & vbCrLf & _
           "SICOT quedo configurado para iniciar por LOGIN." & vbCrLf & _
           "Usuario inicial: ADMINISTRADOR" & vbCrLf & _
           "Clave temporal: SICOT2026" & vbCrLf & vbCrLf & _
           "Al cerrar y volver a abrir la base, volvera a pedir credenciales.", _
           vbInformation, "SICOT"
    Exit Sub

EH:
    DoCmd.SetWarnings True
    Application.Echo True

    MsgBox "No fue posible instalar Usuarios y Acceso." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Sub

' ==============================================================================
' TABLA
' ==============================================================================
Private Sub SICOT_11_CrearTablaUsuarios()
    On Error GoTo EH

    If Not SICOT_11_ExisteTabla("SICOT_USUARIOS") Then

        CurrentDb.Execute _
            "CREATE TABLE SICOT_USUARIOS (" & _
            "IdUsuario COUNTER CONSTRAINT PK_SICOT_USUARIOS PRIMARY KEY," & _
            "Usuario TEXT(50)," & _
            "Nombre TEXT(100)," & _
            "ClaveHash TEXT(100)," & _
            "Rol TEXT(20)," & _
            "Activo YESNO," & _
            "FechaAlta DATETIME," & _
            "UltimoAcceso DATETIME)"

    Else
        ' Reparar estructuras incompletas dejadas por instalaciones anteriores.
        On Error Resume Next
        CurrentDb.TableDefs.Refresh
        On Error GoTo EH

        SICOT_11_AsegurarCampo "SICOT_USUARIOS", "Usuario", "TEXT(50)"
        SICOT_11_AsegurarCampo "SICOT_USUARIOS", "Nombre", "TEXT(100)"
        SICOT_11_AsegurarCampo "SICOT_USUARIOS", "ClaveHash", "TEXT(100)"
        SICOT_11_AsegurarCampo "SICOT_USUARIOS", "Rol", "TEXT(20)"
        SICOT_11_AsegurarCampo "SICOT_USUARIOS", "Activo", "YESNO"
        SICOT_11_AsegurarCampo "SICOT_USUARIOS", "FechaAlta", "DATETIME"
        SICOT_11_AsegurarCampo "SICOT_USUARIOS", "UltimoAcceso", "DATETIME"
    End If

    On Error Resume Next
    CurrentDb.Execute _
        "CREATE UNIQUE INDEX UX_SICOT_USUARIO " & _
        "ON SICOT_USUARIOS (Usuario)"
    On Error GoTo 0

    Exit Sub

EH:
    Err.Raise Err.Number, "SICOT_11_CrearTablaUsuarios", Err.Description
End Sub

Private Function SICOT_11_ExisteTabla(ByVal nombreTabla As String) As Boolean
    On Error GoTo NO

    Dim td As Object
    Set td = CurrentDb.TableDefs(nombreTabla)

    SICOT_11_ExisteTabla = True
    Exit Function

NO:
    SICOT_11_ExisteTabla = False
End Function

Private Function SICOT_11_ExisteCampo(ByVal tabla As String, _
                                      ByVal campo As String) As Boolean
    On Error GoTo NO

    Dim td As Object
    Dim f As Object

    Set td = CurrentDb.TableDefs(tabla)
    Set f = td.Fields(campo)

    SICOT_11_ExisteCampo = True
    Exit Function

NO:
    SICOT_11_ExisteCampo = False
End Function

Private Sub SICOT_11_AsegurarCampo(ByVal tabla As String, _
                                   ByVal campo As String, _
                                   ByVal tipoSQL As String)
    On Error GoTo EH

    If SICOT_11_ExisteCampo(tabla, campo) Then Exit Sub

    CurrentDb.Execute _
        "ALTER TABLE [" & tabla & "] ADD COLUMN [" & campo & "] " & tipoSQL

    Exit Sub

EH:
    ' 3380 = el campo ya existe. En una reinstalación esto no es error.
    If Err.Number = 3380 Then
        Err.Clear
        Exit Sub
    End If

    Err.Raise Err.Number, "SICOT_11_AsegurarCampo", _
              "Campo " & campo & ": " & Err.Description
End Sub

Private Sub SICOT_11_CrearUsuarioInicialSiHaceFalta()
    On Error GoTo EH

    If DCount("*", "SICOT_USUARIOS") > 0 Then Exit Sub

    Dim H As String
    H = SICOT_11_HashClave("SICOT2026")

    CurrentDb.Execute _
        "INSERT INTO SICOT_USUARIOS " & _
        "(Usuario,Nombre,ClaveHash,Rol,Activo,FechaAlta) VALUES (" & _
        "'ADMINISTRADOR','Administrador del Sistema'," & _
        "'" & SICOT_11_SQLText(H) & "'," & _
        "'ADMINISTRADOR',True,Now())"

    Exit Sub

EH:
    Err.Raise Err.Number, , Err.Description
End Sub

Private Sub SICOT_11_AjustarClaveInicial()
    On Error GoTo EH

    ' Durante la instalación inicial, si únicamente existe el usuario
    ' ADMINISTRADOR, asegurar que la clave temporal sea compatible
    ' con el método de hash vigente.
    If DCount("*", "SICOT_USUARIOS") = 1 Then

        If DCount("*", "SICOT_USUARIOS", _
                  "[Usuario]='ADMINISTRADOR'") = 1 Then

            CurrentDb.Execute _
                "UPDATE [SICOT_USUARIOS] SET " & _
                "[ClaveHash]='" & _
                SICOT_11_SQLText(SICOT_11_HashClave("SICOT2026")) & "' " & _
                "WHERE [Usuario]='ADMINISTRADOR'"
        End If
    End If

    Exit Sub

EH:
    Err.Raise Err.Number, "SICOT_11_AjustarClaveInicial", Err.Description
End Sub

' ==============================================================================
' LOGIN
' ==============================================================================
Private Sub SICOT_11_CrearLogin()
    On Error GoTo EH

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "SICOT - Iniciar Sesion"
        .RecordSelectors = False
        .NavigationButtons = False
        .DividingLines = False
        .ScrollBars = 0
        .AutoCenter = True
        .AutoResize = True
        .PopUp = True
        .Modal = True
        .BorderStyle = 1
        .Width = 9000
        .Section(acDetail).Height = 6500
        .Section(acDetail).BackColor = RGB(248, 250, 252)
        .OnLoad = "=SICOT_11_LoginAlCargar()"
    End With

    SICOT_11_Box frm, "bxHead", 0, 0, 9000, 1450, _
                 RGB(5, 48, 82), RGB(5, 48, 82)

    SICOT_11_Label frm, "lblLogo", "SICOT", _
                   500, 250, 3000, 520, 24, C_WHITE, True, 1

    SICOT_11_Label frm, "lblSub", _
                   "Sistema de Captura de Tickets y Control de Compras", _
                   500, 840, 7800, 320, 9, C_WHITE, False, 1

    SICOT_11_Label frm, "lblTitulo", "INICIAR SESION", _
                   650, 1950, 3000, 380, 15, C_TEXT, True, 1

    SICOT_11_Label frm, "lblUsuario", "USUARIO", _
                   650, 2700, 1800, 260, 9, C_TEXT, True, 1

    SICOT_11_Text frm, "txtUsuario", _
                  650, 3020, 7500, 480, False

    SICOT_11_Label frm, "lblClave", "CONTRASEÑA", _
                   650, 3800, 1800, 260, 9, C_TEXT, True, 1

    Dim txt As Control
    Set txt = CreateControl(frm.Name, acTextBox, acDetail, , , _
                            650, 4120, 7500, 480)

    With txt
        .Name = "txtClave"
        .FontName = "Segoe UI"
        .FontSize = 10
        .BackColor = RGB(255, 255, 255)
        .BorderColor = RGB(190, 198, 206)
        .InputMask = "Password"
    End With

    SICOT_11_Button frm, "cmdEntrar", "ENTRAR", _
                    650, 5050, 3650, 560, _
                    RGB(39, 128, 79), C_WHITE, _
                    "=SICOT_11_IniciarSesion()"

    SICOT_11_Button frm, "cmdCancelar", "CANCELAR", _
                    4500, 5050, 3650, 560, _
                    RGB(100, 110, 120), C_WHITE, _
                    "=SICOT_11_CancelarLogin()"

    ' Enter ejecuta el botón ENTRAR sin usar eventos KeyDown.
    frm.Controls("cmdEntrar").Default = True

    SICOT_11_Label frm, "lblAviso", _
                   "Ingrese su usuario y contraseña para continuar.", _
                   650, 5850, 7500, 280, 8, C_MUTED, False, 1

    SICOT_11_GuardarRenombrar frm, F_LOGIN
    Exit Sub

EH:
    Err.Raise Err.Number, , Err.Description
End Sub

Public Function SICOT_11_LoginAlCargar() As Boolean
    On Error Resume Next

    ' Si el login se abrió como pantalla inicial, no debe conservar
    ' credenciales de una ejecución anterior.
    SICOT_11_LimpiarSesion

    If SICOT_11_FormCargado(F_MENU) Then
        Forms(F_MENU).Visible = False
    End If

    SICOT_11_LoginAlCargar = True
End Function

Public Function SICOT_11_IniciarSesion() As Boolean
    On Error GoTo EH

    Dim paso As String
    paso = "Inicio"

    If Not SICOT_11_FormCargado(F_LOGIN) Then Exit Function

    Dim frm As Form
    Set frm = Forms(F_LOGIN)

    Dim usuario As String
    Dim clave As String

    usuario = UCase$(Trim$(Nz(frm!txtUsuario, "")))
    clave = Nz(frm!txtClave, "")

    If Len(usuario) = 0 Or Len(clave) = 0 Then
        MsgBox "Capture usuario y contraseña.", _
               vbInformation, "SICOT"
        Exit Function
    End If

    ' Asegurar que la tabla tenga todos los campos antes de consultar.
    paso = "Verificar estructura de usuarios"
    SICOT_11_CrearTablaUsuarios

    Dim sql As String
    sql = "SELECT TOP 1 " & _
          "[IdUsuario],[Usuario],[Nombre],[ClaveHash],[Rol],[Activo] " & _
          "FROM [SICOT_USUARIOS] " & _
          "WHERE [Usuario]='" & SICOT_11_SQLText(usuario) & "' " & _
          "AND [Activo]=True;"

    paso = "Buscar usuario"

    Dim rs As Object
    Set rs = CurrentDb.OpenRecordset(sql)

    If rs.EOF Then
        rs.Close
        Set rs = Nothing

        MsgBox "Usuario o contraseña incorrectos.", _
               vbExclamation, "SICOT"
        frm!txtClave = Null
        Exit Function
    End If

    Dim idUsuario As Long
    Dim hashGuardado As String
    Dim rol As String
    Dim nombre As String

    idUsuario = CLng(rs.Fields("IdUsuario").Value)
    hashGuardado = Nz(rs.Fields("ClaveHash").Value, "")
    rol = UCase$(Nz(rs.Fields("Rol").Value, "CAPTURISTA"))
    nombre = Nz(rs.Fields("Nombre").Value, usuario)

    rs.Close
    Set rs = Nothing

    paso = "Validar contraseña"

    If StrComp(hashGuardado, SICOT_11_HashClave(clave), vbBinaryCompare) <> 0 Then
        MsgBox "Usuario o contraseña incorrectos.", _
               vbExclamation, "SICOT"
        frm!txtClave = Null
        Exit Function
    End If

    paso = "Crear sesión"

    SICOT_11_SetTemp "SICOT_IdUsuario", idUsuario
    SICOT_11_SetTemp "SICOT_Usuario", usuario
    SICOT_11_SetTemp "SICOT_Nombre", nombre
    SICOT_11_SetTemp "SICOT_Rol", rol

    paso = "Registrar último acceso"

    CurrentDb.Execute _
        "UPDATE [SICOT_USUARIOS] SET [UltimoAcceso]=Now() " & _
        "WHERE [IdUsuario]=" & idUsuario

    paso = "Abrir menú"

    DoCmd.Close acForm, F_LOGIN, acSaveNo

    If SICOT_11_FormCargado(F_MENU) Then
        Forms(F_MENU).Visible = True
        SICOT_11_ActualizarCabeceraMenu
    Else
        DoCmd.OpenForm F_MENU, acNormal
    End If

    SICOT_11_IniciarSesion = True
    Exit Function

EH:
    On Error Resume Next
    If Not rs Is Nothing Then rs.Close
    Set rs = Nothing
    On Error GoTo 0

    MsgBox "No fue posible iniciar sesión." & vbCrLf & _
           "Paso: " & paso & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Function

Public Function SICOT_11_CancelarLogin() As Boolean
    On Error Resume Next

    DoCmd.Close acForm, F_LOGIN, acSaveNo

    If SICOT_11_FormCargado(F_MENU) Then
        DoCmd.Close acForm, F_MENU, acSaveNo
    End If

    SICOT_11_CancelarLogin = True
End Function

Public Function SICOT_11_IniciarSistema() As Boolean
    On Error GoTo EH

    ' Cada apertura del sistema inicia SIN sesión previa.
    SICOT_11_LimpiarSesion

    ' Ocultar el menú hasta autenticar.
    If SICOT_11_FormCargado(F_MENU) Then
        Forms(F_MENU).Visible = False
    End If

    ' Cerrar login duplicado si hubiera quedado abierto.
    If SICOT_11_FormCargado(F_LOGIN) Then
        DoCmd.Close acForm, F_LOGIN, acSaveNo
    End If

    DoCmd.OpenForm F_LOGIN, acNormal

    SICOT_11_IniciarSistema = True
    Exit Function

EH:
    MsgBox "No fue posible iniciar SICOT." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Function

' ==============================================================================
' SESION / MENU
' ==============================================================================
Public Function SICOT_11_MenuAlCargar() As Boolean
    On Error GoTo EH

    If Not SICOT_11_HaySesion() Then
        Forms(F_MENU).Visible = False

        If Not SICOT_11_FormCargado(F_LOGIN) Then
            DoCmd.OpenForm F_LOGIN, acNormal
        End If
    Else
        Forms(F_MENU).Visible = True
        SICOT_11_ActualizarCabeceraMenu
    End If

    SICOT_11_MenuAlCargar = True
    Exit Function

EH:
    MsgBox "No fue posible validar la sesión." & vbCrLf & _
           Err.Description, vbCritical, "SICOT"
End Function

Public Function SICOT_11_MenuAccion(ByVal accion As String) As Boolean
    On Error GoTo EH

    accion = UCase$(Trim$(accion))

    If accion = "CERRAR" Then
        SICOT_11_CerrarSesion
        SICOT_11_MenuAccion = True
        Exit Function
    End If

    If Not SICOT_11_HaySesion() Then
        MsgBox "Debe iniciar sesión para continuar.", _
               vbInformation, "SICOT"
        SICOT_11_MenuAlCargar
        Exit Function
    End If

    If Not SICOT_11_TienePermiso(accion) Then
        MsgBox "ACCESO RESTRINGIDO" & vbCrLf & vbCrLf & _
               "Esta opción requiere permisos de ADMINISTRADOR.", _
               vbExclamation, "SICOT"
        Exit Function
    End If

    ' La navegacion original del menu sigue siendo la oficial.
    SICOT_01_MenuAccion accion

    SICOT_11_MenuAccion = True
    Exit Function

EH:
    MsgBox "No fue posible abrir la opción seleccionada." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbExclamation, "SICOT"
End Function

Private Function SICOT_11_TienePermiso(ByVal accion As String) As Boolean

    Dim rol As String
    rol = UCase$(SICOT_11_RolActual())

    If rol = "ADMINISTRADOR" Then
        SICOT_11_TienePermiso = True
        Exit Function
    End If

    If rol = "CAPTURISTA" Then
        Select Case UCase$(accion)
            Case "CAPTURAR", "ENCAPTURA", "HISTORIAL", "PRESENTACIONES"
                SICOT_11_TienePermiso = True
            Case Else
                SICOT_11_TienePermiso = False
        End Select
    End If
End Function

Public Function SICOT_11_CerrarSesion() As Boolean
    On Error Resume Next

    SICOT_11_LimpiarSesion

    If SICOT_11_FormCargado(F_MENU) Then
        Forms(F_MENU).Visible = False
    End If

    If Not SICOT_11_FormCargado(F_LOGIN) Then
        DoCmd.OpenForm F_LOGIN, acNormal
    End If

    SICOT_11_CerrarSesion = True
End Function

Private Function SICOT_11_HaySesion() As Boolean
    On Error GoTo NO

    SICOT_11_HaySesion = _
        Len(Nz(TempVars("SICOT_Usuario").Value, "")) > 0
    Exit Function

NO:
    SICOT_11_HaySesion = False
End Function

Private Function SICOT_11_RolActual() As String
    On Error GoTo NO
    SICOT_11_RolActual = Nz(TempVars("SICOT_Rol").Value, "")
    Exit Function
NO:
    SICOT_11_RolActual = ""
End Function

Private Sub SICOT_11_ActualizarCabeceraMenu()
    On Error Resume Next

    If Not SICOT_11_FormCargado(F_MENU) Then Exit Sub

    Forms(F_MENU)!lblUsuario.Caption = Nz(TempVars("SICOT_Usuario").Value, "")
    Forms(F_MENU)!lblRol.Caption = SICOT_11_RolActual()
End Sub

Private Sub SICOT_11_SetTemp(ByVal nombre As String, ByVal valor As Variant)
    On Error Resume Next
    TempVars.Remove nombre
    On Error GoTo 0
    TempVars.Add nombre, valor
End Sub

Private Sub SICOT_11_LimpiarSesion()
    On Error Resume Next
    TempVars.Remove "SICOT_IdUsuario"
    TempVars.Remove "SICOT_Usuario"
    TempVars.Remove "SICOT_Nombre"
    TempVars.Remove "SICOT_Rol"
End Sub

' ==============================================================================
' CONECTAR SEGURIDAD AL MENU OFICIAL
' ==============================================================================
Private Sub SICOT_11_ConectarMenuSeguridad()
    On Error GoTo EH

    If Not SICOT_11_ExisteFormulario(F_MENU) Then
        Err.Raise vbObjectError + 1101, , _
                  "No existe el menu principal de SICOT."
    End If

    DoCmd.OpenForm F_MENU, acDesign, , , , acHidden

    Dim frm As Form
    Set frm = Forms(F_MENU)

    frm.OnLoad = "=SICOT_11_MenuAlCargar()"

    SICOT_11_SetEvento frm, "cmdCapturar", "CAPTURAR"
    SICOT_11_SetEvento frm, "cmdEnCaptura", "ENCAPTURA"
    SICOT_11_SetEvento frm, "cmdHistorial", "HISTORIAL"
    SICOT_11_SetEvento frm, "cmdPresentaciones", "PRESENTACIONES"

    SICOT_11_SetEvento frm, "cmdCargarOdoo", "CARGARODOO"
    SICOT_11_SetEvento frm, "cmdHistCargas", "HISTCARGAS"
    SICOT_11_SetEvento frm, "cmdEstadoOdoo", "ESTADOODOO"

    SICOT_11_SetEvento frm, "cmdNuevos", "NUEVOS"
    SICOT_11_SetEvento frm, "cmdPrecio", "PRECIO"
    SICOT_11_SetEvento frm, "cmdCodigo", "CODIGO"
    SICOT_11_SetEvento frm, "cmdComprasPend", "COMPRASPEND"
    SICOT_11_SetEvento frm, "cmdElaborados", "ELABORADOS"

    SICOT_11_SetEvento frm, "cmdUsuarios", "USUARIOS"
    SICOT_11_SetEvento frm, "cmdConfiguracion", "CONFIG"
    SICOT_11_SetEvento frm, "cmdCerrarSesion", "CERRAR"

    DoCmd.Save acForm, F_MENU
    DoCmd.Close acForm, F_MENU, acSaveYes
    Exit Sub

EH:
    On Error Resume Next
    DoCmd.Close acForm, F_MENU, acSaveYes
    Err.Raise Err.Number, , Err.Description
End Sub

Private Sub SICOT_11_SetEvento(ByVal frm As Form, _
                               ByVal controlName As String, _
                               ByVal accion As String)
    On Error Resume Next
    frm.Controls(controlName).OnClick = _
        "=SICOT_11_MenuAccion(""" & accion & """)"
End Sub

Private Sub SICOT_11_ConfigurarAutoExec()
    On Error GoTo EH

    ' Configurar formulario de inicio de la base de datos.
    SICOT_11_SetDatabaseProperty "StartupForm", 10, F_LOGIN

    Exit Sub

EH:
    Err.Raise Err.Number, "SICOT_11_ConfigurarAutoExec", Err.Description
End Sub

Private Sub SICOT_11_SetDatabaseProperty(ByVal propName As String, _
                                         ByVal propType As Integer, _
                                         ByVal propValue As Variant)
    On Error GoTo CREAR

    Dim db As Object
    Set db = CurrentDb

    db.Properties(propName) = propValue

    Set db = Nothing
    Exit Sub

CREAR:
    If Err.Number = 3270 Then
        Err.Clear

        Dim p As Object
        Set p = db.CreateProperty(propName, propType, propValue)
        db.Properties.Append p

        Set p = Nothing
        Set db = Nothing
        Exit Sub
    End If

    Dim nErr As Long
    Dim dErr As String

    nErr = Err.Number
    dErr = Err.Description

    Set db = Nothing

    Err.Raise nErr, "SICOT_11_SetDatabaseProperty", dErr
End Sub

' ==============================================================================
' FORMULARIO USUARIOS
' ==============================================================================
Private Sub SICOT_11_CrearUsuarios()
    On Error GoTo EH

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "SICOT - Usuarios"
        .RecordSelectors = False
        .NavigationButtons = False
        .DividingLines = False
        .ScrollBars = 0
        .AutoCenter = True
        .AutoResize = True
        .BorderStyle = 1
        .Width = 18000
        .Section(acDetail).Height = 10300
        .Section(acDetail).BackColor = RGB(248, 250, 252)
        .OnLoad = "=SICOT_11_UsuariosAlCargar()"
    End With

    SICOT_11_Box frm, "bxHead", 0, 0, 18000, 1400, _
                 RGB(5, 48, 82), RGB(5, 48, 82)

    SICOT_11_Label frm, "lblTit", "USUARIOS", _
                   550, 280, 4000, 430, 19, C_WHITE, True, 1

    SICOT_11_Label frm, "lblSub", _
                   "Administracion de usuarios y permisos de acceso", _
                   550, 780, 7000, 280, 9, C_WHITE, False, 1

    SICOT_11_Button frm, "cmdRegresar", "REGRESAR", _
                    15100, 380, 1900, 520, _
                    RGB(255, 255, 255), RGB(5, 48, 82), _
                    "=SICOT_11_CerrarUsuarios()"

    ' Lista
    SICOT_11_Label frm, "h1", "USUARIO", 600, 2050, 2600, 260, 8, C_TEXT, True, 1
    SICOT_11_Label frm, "h2", "NOMBRE", 3200, 2050, 3600, 260, 8, C_TEXT, True, 1
    SICOT_11_Label frm, "h3", "ROL", 6800, 2050, 2200, 260, 8, C_TEXT, True, 1
    SICOT_11_Label frm, "h4", "ACTIVO", 9000, 2050, 1200, 260, 8, C_TEXT, True, 1
    SICOT_11_Label frm, "h5", "ULTIMO ACCESO", 10200, 2050, 2600, 260, 8, C_TEXT, True, 1

    Dim lst As Control
    Set lst = CreateControl(frm.Name, acListBox, acDetail, , , _
                            600, 2370, 12200, 5200)

    With lst
        .Name = "lstUsuarios"
        .RowSourceType = "Table/Query"
        .RowSource = _
            "SELECT IdUsuario,Usuario,Nombre,Rol," & _
            "IIf([Activo]=True,'SI','NO') AS EstadoActivo,UltimoAcceso " & _
            "FROM SICOT_USUARIOS ORDER BY Usuario;"
        .ColumnCount = 6
        .BoundColumn = 1
        .ColumnHeads = False
        .ColumnWidths = "0;2600;3600;2200;1400;2600"
        .FontName = "Segoe UI"
        .FontSize = 9
        .OnClick = "=SICOT_11_SeleccionarUsuario()"
    End With

    ' Editor
    SICOT_11_Box frm, "bxEdit", 13200, 1900, 4200, 6500, _
                 RGB(255, 255, 255), RGB(210, 218, 225)

    SICOT_11_Label frm, "lblEdit", "DATOS DEL USUARIO", _
                   13500, 2200, 3200, 300, 11, C_TEXT, True, 1

    SICOT_11_Label frm, "lu", "USUARIO", _
                   13500, 2800, 1800, 240, 8, C_TEXT, True, 1
    SICOT_11_Text frm, "txtUsuarioEdit", _
                  13500, 3080, 3400, 420, False

    SICOT_11_Label frm, "ln", "NOMBRE", _
                   13500, 3700, 1800, 240, 8, C_TEXT, True, 1
    SICOT_11_Text frm, "txtNombreEdit", _
                  13500, 3980, 3400, 420, False

    SICOT_11_Label frm, "lr", "ROL", _
                   13500, 4600, 1800, 240, 8, C_TEXT, True, 1

    Dim cbo As Control
    Set cbo = CreateControl(frm.Name, acComboBox, acDetail, , , _
                            13500, 4880, 3400, 420)

    With cbo
        .Name = "cboRol"
        .RowSourceType = "Value List"
        .RowSource = "ADMINISTRADOR;CAPTURISTA"
        .LimitToList = True
        .FontName = "Segoe UI"
        .FontSize = 9
    End With

    SICOT_11_Label frm, "lc", "CONTRASEÑA", _
                   13500, 5500, 1800, 240, 8, C_TEXT, True, 1

    Dim txt As Control
    Set txt = CreateControl(frm.Name, acTextBox, acDetail, , , _
                            13500, 5780, 3400, 420)

    With txt
        .Name = "txtClaveEdit"
        .InputMask = "Password"
        .FontName = "Segoe UI"
        .FontSize = 9
    End With

    Dim chk As Control
    Set chk = CreateControl(frm.Name, acCheckBox, acDetail, , , _
                            13500, 6400, 300, 300)
    chk.Name = "chkActivo"
    chk.DefaultValue = "-1"

    SICOT_11_Label frm, "la", "ACTIVO", _
                   13900, 6380, 1500, 260, 8, C_TEXT, True, 1

    Dim hid As Control
    Set hid = CreateControl(frm.Name, acTextBox, acDetail, , , _
                            10, 10, 100, 100)
    hid.Name = "txtIdUsuario"
    hid.Visible = False

    SICOT_11_Button frm, "cmdNuevo", "NUEVO", _
                    13500, 7050, 1550, 480, _
                    RGB(70, 91, 112), C_WHITE, _
                    "=SICOT_11_NuevoUsuario()"

    SICOT_11_Button frm, "cmdGuardar", "GUARDAR", _
                    15350, 7050, 1550, 480, _
                    RGB(39, 128, 79), C_WHITE, _
                    "=SICOT_11_GuardarUsuario()"

    SICOT_11_Button frm, "cmdCambiarClave", "CAMBIAR CONTRASEÑA", _
                    13500, 7700, 3400, 480, _
                    RGB(102, 67, 148), C_WHITE, _
                    "=SICOT_11_CambiarClaveSeleccionada()"

    SICOT_11_Label frm, "lblAyuda", _
                   "El Administrador puede crear usuarios y definir su rol.", _
                   600, 8250, 9000, 280, 9, C_MUTED, False, 1

    SICOT_11_GuardarRenombrar frm, F_USUARIOS
    Exit Sub

EH:
    Err.Raise Err.Number, , Err.Description
End Sub

Public Function SICOT_11_UsuariosAlCargar() As Boolean
    On Error GoTo EH

    If UCase$(SICOT_11_RolActual()) <> "ADMINISTRADOR" Then
        MsgBox "Acceso restringido. Esta opción requiere permisos de ADMINISTRADOR.", _
               vbExclamation, "SICOT"
        DoCmd.Close acForm, F_USUARIOS, acSaveNo
        Exit Function
    End If

    SICOT_11_RefrescarUsuarios
    SICOT_11_NuevoUsuario

    SICOT_11_UsuariosAlCargar = True
    Exit Function

EH:
    MsgBox Err.Description, vbExclamation, "SICOT"
End Function

Public Function SICOT_11_SeleccionarUsuario() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_USUARIOS)

    If IsNull(frm!lstUsuarios) Then Exit Function

    Dim id As Long
    id = CLng(frm!lstUsuarios.Column(0))

    frm!txtIdUsuario = id
    frm!txtUsuarioEdit = Nz(DLookup("Usuario", "SICOT_USUARIOS", "IdUsuario=" & id), "")
    frm!txtNombreEdit = Nz(DLookup("Nombre", "SICOT_USUARIOS", "IdUsuario=" & id), "")
    frm!cboRol = Nz(DLookup("Rol", "SICOT_USUARIOS", "IdUsuario=" & id), "CAPTURISTA")
    frm!chkActivo = Nz(DLookup("Activo", "SICOT_USUARIOS", "IdUsuario=" & id), True)
    frm!txtClaveEdit = Null

    SICOT_11_SeleccionarUsuario = True
    Exit Function

EH:
    MsgBox Err.Description, vbExclamation, "SICOT"
End Function

Public Function SICOT_11_NuevoUsuario() As Boolean
    On Error Resume Next

    Dim frm As Form
    Set frm = Forms(F_USUARIOS)

    frm!txtIdUsuario = Null
    frm!txtUsuarioEdit = Null
    frm!txtNombreEdit = Null
    frm!cboRol = "CAPTURISTA"
    frm!chkActivo = True
    frm!txtClaveEdit = Null

    SICOT_11_NuevoUsuario = True
End Function

Public Function SICOT_11_GuardarUsuario() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_USUARIOS)

    Dim usuario As String
    Dim nombre As String
    Dim rol As String
    Dim clave As String
    Dim activo As Boolean

    usuario = UCase$(Trim$(Nz(frm!txtUsuarioEdit, "")))
    nombre = Trim$(Nz(frm!txtNombreEdit, ""))
    rol = UCase$(Trim$(Nz(frm!cboRol, "")))
    clave = Nz(frm!txtClaveEdit, "")
    activo = Nz(frm!chkActivo, True)

    If Len(usuario) = 0 Then
        MsgBox "Capture el usuario.", vbInformation, "SICOT"
        Exit Function
    End If

    If Len(nombre) = 0 Then
        MsgBox "Capture el nombre.", vbInformation, "SICOT"
        Exit Function
    End If

    If rol <> "ADMINISTRADOR" And rol <> "CAPTURISTA" Then
        MsgBox "Seleccione un rol válido.", vbInformation, "SICOT"
        Exit Function
    End If

    Dim id As Long
    id = CLng(Nz(frm!txtIdUsuario, 0))

    If id = 0 Then

        If Len(clave) < 4 Then
            MsgBox "La contraseña debe tener al menos 4 caracteres.", _
                   vbInformation, "SICOT"
            Exit Function
        End If

        If DCount("*", "SICOT_USUARIOS", _
                  "UCase([Usuario])='" & SICOT_11_SQLText(usuario) & "'") > 0 Then
            MsgBox "Ese usuario ya existe.", vbExclamation, "SICOT"
            Exit Function
        End If

        CurrentDb.Execute _
            "INSERT INTO SICOT_USUARIOS " & _
            "(Usuario,Nombre,ClaveHash,Rol,Activo,FechaAlta) VALUES (" & _
            "'" & SICOT_11_SQLText(usuario) & "'," & _
            "'" & SICOT_11_SQLText(nombre) & "'," & _
            "'" & SICOT_11_SQLText(SICOT_11_HashClave(clave)) & "'," & _
            "'" & SICOT_11_SQLText(rol) & "'," & _
            IIf(activo, "True", "False") & ",Now())"

    Else

        CurrentDb.Execute _
            "UPDATE SICOT_USUARIOS SET " & _
            "Usuario='" & SICOT_11_SQLText(usuario) & "'," & _
            "Nombre='" & SICOT_11_SQLText(nombre) & "'," & _
            "Rol='" & SICOT_11_SQLText(rol) & "'," & _
            "Activo=" & IIf(activo, "True", "False") & " " & _
            "WHERE IdUsuario=" & id
    End If

    SICOT_11_RefrescarUsuarios
    SICOT_11_NuevoUsuario

    MsgBox "Usuario guardado correctamente.", vbInformation, "SICOT"

    SICOT_11_GuardarUsuario = True
    Exit Function

EH:
    MsgBox "No fue posible guardar el usuario." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Function

Public Function SICOT_11_CambiarClaveSeleccionada() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Forms(F_USUARIOS)

    Dim id As Long
    id = CLng(Nz(frm!txtIdUsuario, 0))

    If id = 0 Then
        MsgBox "Seleccione primero un usuario.", _
               vbInformation, "SICOT"
        Exit Function
    End If

    Dim clave As String
    clave = Nz(frm!txtClaveEdit, "")

    If Len(clave) < 4 Then
        MsgBox "Escriba la nueva contraseña. Debe tener al menos 4 caracteres.", _
               vbInformation, "SICOT"
        Exit Function
    End If

    CurrentDb.Execute _
        "UPDATE SICOT_USUARIOS SET " & _
        "ClaveHash='" & SICOT_11_SQLText(SICOT_11_HashClave(clave)) & "' " & _
        "WHERE IdUsuario=" & id

    frm!txtClaveEdit = Null

    MsgBox "Contraseña actualizada correctamente.", _
           vbInformation, "SICOT"

    SICOT_11_CambiarClaveSeleccionada = True
    Exit Function

EH:
    MsgBox "No fue posible cambiar la contraseña." & vbCrLf & _
           Err.Description, vbCritical, "SICOT"
End Function

Private Sub SICOT_11_RefrescarUsuarios()
    On Error Resume Next

    If SICOT_11_FormCargado(F_USUARIOS) Then
        Forms(F_USUARIOS)!lstUsuarios.Requery
    End If
End Sub

Public Function SICOT_11_CerrarUsuarios() As Boolean
    On Error Resume Next
    DoCmd.Close acForm, F_USUARIOS, acSaveNo
    SICOT_11_CerrarUsuarios = True
End Function

' ==============================================================================
' HASH SIMPLE DE CONTRASEÑA
' ==============================================================================
Private Function SICOT_11_HashClave(ByVal clave As String) As String
    On Error GoTo EH

    ' Hash sencillo y estable para SICOT, compatible con VBA/Access.
    ' Evita operadores bit a bit sobre valores fuera del rango Long.
    Dim h1 As Double
    Dim h2 As Double
    Dim i As Long
    Dim c As Long

    h1 = 5381#
    h2 = 52711#

    For i = 1 To Len(clave)
        c = AscW(Mid$(clave, i, 1))

        h1 = SICOT_11_ModSeguro((h1 * 33#) + c + i)
        h2 = SICOT_11_ModSeguro((h2 * 131#) + (c * 17#) + (i * 7#))
    Next i

    SICOT_11_HashClave = _
        Right$("00000000" & Hex$(CLng(h1)), 8) & _
        Right$("00000000" & Hex$(CLng(h2)), 8) & _
        Right$("00000000" & Hex$(Len(clave) * 104729), 8)

    Exit Function

EH:
    Err.Raise Err.Number, "SICOT_11_HashClave", Err.Description
End Function

Private Function SICOT_11_ModSeguro(ByVal v As Double) As Double
    Const M As Double = 2147483000#

    v = v - Int(v / M) * M

    If v < 0 Then v = v + M

    SICOT_11_ModSeguro = v
End Function

' ==============================================================================
' HELPERS VISUALES
' ==============================================================================
Private Sub SICOT_11_Box(ByVal frm As Form, _
                         ByVal nombre As String, _
                         ByVal L As Long, ByVal T As Long, _
                         ByVal W As Long, ByVal H As Long, _
                         ByVal fondo As Long, ByVal borde As Long)

    Dim c As Control
    Set c = CreateControl(frm.Name, acRectangle, acDetail, , , _
                          L, T, W, H)

    With c
        .Name = nombre
        .BackStyle = 1
        .BackColor = fondo
        .BorderColor = borde
        .SpecialEffect = 0
    End With
End Sub

Private Sub SICOT_11_Label(ByVal frm As Form, _
                           ByVal nombre As String, _
                           ByVal texto As String, _
                           ByVal L As Long, ByVal T As Long, _
                           ByVal W As Long, ByVal H As Long, _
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

Private Sub SICOT_11_Text(ByVal frm As Form, _
                          ByVal nombre As String, _
                          ByVal L As Long, ByVal T As Long, _
                          ByVal W As Long, ByVal H As Long, _
                          ByVal bloqueado As Boolean)

    Dim c As Control
    Set c = CreateControl(frm.Name, acTextBox, acDetail, , , _
                          L, T, W, H)

    With c
        .Name = nombre
        .FontName = "Segoe UI"
        .FontSize = 9
        .BackColor = IIf(bloqueado, RGB(240, 243, 246), RGB(255, 255, 255))
        .ForeColor = C_TEXT
        .BorderColor = RGB(192, 200, 208)
        .Locked = bloqueado
        .TabStop = Not bloqueado
    End With
End Sub

Private Sub SICOT_11_Button(ByVal frm As Form, _
                            ByVal nombre As String, _
                            ByVal texto As String, _
                            ByVal L As Long, ByVal T As Long, _
                            ByVal W As Long, ByVal H As Long, _
                            ByVal fondo As Long, _
                            ByVal colorTexto As Long, _
                            ByVal evento As String)

    SICOT_11_Box frm, "bg_" & nombre, L, T, W, H, fondo, fondo

    SICOT_11_Label frm, "tx_" & nombre, texto, _
                   L + 50, T + 110, W - 100, H - 150, _
                   9, colorTexto, True, 2

    Dim c As Control
    Set c = CreateControl(frm.Name, acCommandButton, acDetail, , , _
                          L, T, W, H)

    With c
        .Name = nombre
        .Caption = ""
        .Transparent = True
        .OnClick = evento
    End With
End Sub

Private Sub SICOT_11_GuardarRenombrar(ByVal frm As Form, _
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
Private Sub SICOT_11_EliminarFormulario(ByVal nombre As String)
    On Error Resume Next

    DoCmd.Close acForm, nombre, acSaveNo

    If SICOT_11_ExisteFormulario(nombre) Then
        DoCmd.DeleteObject acForm, nombre
    End If

    On Error GoTo 0
End Sub

Private Function SICOT_11_ExisteFormulario(ByVal nombre As String) As Boolean
    On Error GoTo NO

    Dim ao As AccessObject

    For Each ao In CurrentProject.AllForms
        If StrComp(ao.Name, nombre, vbTextCompare) = 0 Then
            SICOT_11_ExisteFormulario = True
            Exit Function
        End If
    Next ao

NO:
End Function

Private Function SICOT_11_FormCargado(ByVal nombre As String) As Boolean
    On Error GoTo NO

    SICOT_11_FormCargado = CurrentProject.AllForms(nombre).IsLoaded
    Exit Function

NO:
    SICOT_11_FormCargado = False
End Function

Private Function SICOT_11_SQLText(ByVal s As String) As String
    SICOT_11_SQLText = Replace(s, "'", "''")
End Function