Option Compare Database
Option Explicit

' ==============================================================================
' SICOT - MODULO 12
' CONFIGURACION DEL SISTEMA
'
' EJECUTAR:
'   SICOT_12_Instalar_Configuracion
'
' CREA:
'   frmSICOT_Configuracion
'
' USA:
'   SICOT_CONFIG
'
' SOLO ADMINISTRADOR.
' ==============================================================================

Private Const F_CONFIG As String = "frmSICOT_Configuracion"
Private Const F_MENU As String = "frmSICOT_MenuPrincipal"

Private Const C_WHITE As Long = 16777215
Private Const C_TEXT As Long = 2500134
Private Const C_MUTED As Long = 6974058

' ==============================================================================
' INSTALADOR
' ==============================================================================
Public Sub SICOT_12_Instalar_Configuracion_V3()
    SICOT_12_Instalar_Configuracion_V2
End Sub

Public Sub SICOT_12_Instalar_Configuracion_V2()
    On Error GoTo EH

    Application.Echo False
    DoCmd.SetWarnings False

    On Error Resume Next
    DoCmd.Close acForm, "Formulario1", acSaveNo
    DoCmd.Close acForm, F_CONFIG, acSaveNo
    On Error GoTo EH

    SICOT_12_AsegurarEstructura
    SICOT_12_AsegurarRegistroConfig

    SICOT_12_EliminarFormulario F_CONFIG
    SICOT_12_CrearFormulario

    DoCmd.SetWarnings True
    Application.Echo True

    MsgBox "Configuracion del Sistema instalada correctamente.", _
           vbInformation, "SICOT"
    Exit Sub

EH:
    DoCmd.SetWarnings True
    Application.Echo True

    MsgBox "No fue posible instalar Configuracion del Sistema." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Sub

' ==============================================================================
' ESTRUCTURA
' ==============================================================================
Private Sub SICOT_12_AsegurarEstructura()
    On Error GoTo EH

    If Not SICOT_12_ExisteTabla("SICOT_CONFIG") Then
        Err.Raise vbObjectError + 1201, , _
                  "No existe la tabla SICOT_CONFIG. Instale primero la estructura base."
    End If

    SICOT_12_AsegurarCampo "SICOT_CONFIG", "Sucursal", "TEXT(100)"
    SICOT_12_AsegurarCampo "SICOT_CONFIG", "RutaDatos", "TEXT(255)"
    SICOT_12_AsegurarCampo "SICOT_CONFIG", "RutaTickets", "TEXT(255)"
    SICOT_12_AsegurarCampo "SICOT_CONFIG", "RutaReportes", "TEXT(255)"
    SICOT_12_AsegurarCampo "SICOT_CONFIG", "UmbralAlertaCostoPct", "DOUBLE"
    SICOT_12_AsegurarCampo "SICOT_CONFIG", "TasaIEPSPredeterminada", "DOUBLE"
    SICOT_12_AsegurarCampo "SICOT_CONFIG", "VersionSistema", "TEXT(20)"
    SICOT_12_AsegurarCampo "SICOT_CONFIG", "EstadoBaseOdoo", "TEXT(40)"
    SICOT_12_AsegurarCampo "SICOT_CONFIG", "FechaUltimaCargaOdoo", "DATETIME"
    SICOT_12_AsegurarCampo "SICOT_CONFIG", "RequiereActualizarOdoo", "YESNO"
    SICOT_12_AsegurarCampo "SICOT_CONFIG", "MotivoActualizacionOdoo", "MEMO"

    Exit Sub

EH:
    Err.Raise Err.Number, "SICOT_12_AsegurarEstructura", Err.Description
End Sub

Private Sub SICOT_12_AsegurarRegistroConfig()
    On Error GoTo EH

    If DCount("*", "SICOT_CONFIG") = 0 Then
        CurrentDb.Execute _
            "INSERT INTO SICOT_CONFIG " & _
            "(Sucursal,RutaDatos,RutaTickets,RutaReportes," & _
            "UmbralAlertaCostoPct,TasaIEPSPredeterminada," & _
            "EstadoBaseOdoo,RequiereActualizarOdoo,VersionSistema) VALUES (" & _
            "'','','','" & SICOT_12_SQLText(CurrentProject.Path & "\REPORTES SICOT") & "'," & _
            "0.15,0.08,'SIN CARGA',True,'1.0.0')"
    Else
        CurrentDb.Execute _
            "UPDATE SICOT_CONFIG SET " & _
            "RutaReportes='" & SICOT_12_SQLText(CurrentProject.Path & "\REPORTES SICOT") & "' " & _
            "WHERE RutaReportes Is Null OR RutaReportes=''"

        CurrentDb.Execute _
            "UPDATE SICOT_CONFIG SET UmbralAlertaCostoPct=0.15 " & _
            "WHERE UmbralAlertaCostoPct Is Null OR UmbralAlertaCostoPct=0"

        CurrentDb.Execute _
            "UPDATE SICOT_CONFIG SET TasaIEPSPredeterminada=0.08 " & _
            "WHERE TasaIEPSPredeterminada Is Null OR TasaIEPSPredeterminada=0"
    End If

    Exit Sub

EH:
    Err.Raise Err.Number, "SICOT_12_AsegurarRegistroConfig", Err.Description
End Sub

' ==============================================================================
' FORMULARIO
' ==============================================================================
Private Sub SICOT_12_CrearFormulario()
    On Error GoTo EH

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "SICOT - Configuracion del Sistema"
        .RecordSelectors = False
        .NavigationButtons = False
        .DividingLines = False
        .ScrollBars = 0
        .AutoCenter = True
        .AutoResize = True
        .BorderStyle = 1
        .Width = 18800
        .Section(acDetail).Height = 12400
        .Section(acDetail).BackColor = RGB(248, 250, 252)
        .OnLoad = "=SICOT_12_AlCargar()"
    End With

    ' Encabezado
    SICOT_12_Box frm, "bxHead", 0, 0, 18800, 1400, _
                 RGB(5, 48, 82), RGB(5, 48, 82)

    SICOT_12_Label frm, "lblTitulo", "CONFIGURACION DEL SISTEMA", _
                   550, 250, 7600, 460, 20, C_WHITE, True, 1

    SICOT_12_Label frm, "lblSub", _
                   "Parametros generales de SICOT", _
                   550, 800, 6500, 300, 9, C_WHITE, False, 1

    SICOT_12_Button frm, "cmdGuardar", "GUARDAR CAMBIOS", _
                    13700, 380, 2300, 520, _
                    RGB(39, 128, 79), C_WHITE, _
                    "=SICOT_12_Guardar()"

    SICOT_12_Button frm, "cmdRegresar", "REGRESAR", _
                    16200, 380, 1800, 520, _
                    RGB(255, 255, 255), RGB(5, 48, 82), _
                    "=SICOT_12_Regresar()"

    ' Panel izquierda: instalación
    SICOT_12_Box frm, "bxGeneral", 650, 1900, 8500, 3500, _
                 RGB(255, 255, 255), RGB(211, 219, 226)

    SICOT_12_Label frm, "lblGen", "DATOS GENERALES", _
                   950, 2200, 3000, 300, 11, C_TEXT, True, 1

    SICOT_12_Label frm, "lSucursal", "NOMBRE DE INSTALACION / SUCURSAL", _
                   950, 2850, 4000, 240, 8, C_TEXT, True, 1
    SICOT_12_Text frm, "txtSucursal", 950, 3150, 7300, 430, False

    SICOT_12_Label frm, "lVersion", "VERSION DEL SISTEMA", _
                   950, 3850, 3000, 240, 8, C_TEXT, True, 1
    SICOT_12_Text frm, "txtVersion", 950, 4150, 2600, 430, True

    SICOT_12_Label frm, "lUsuario", "USUARIO ACTUAL", _
                   3950, 3850, 2500, 240, 8, C_TEXT, True, 1
    SICOT_12_Text frm, "txtUsuarioActual", 3950, 4150, 2300, 430, True

    SICOT_12_Label frm, "lRol", "ROL", _
                   6550, 3850, 1500, 240, 8, C_TEXT, True, 1
    SICOT_12_Text frm, "txtRolActual", 6550, 4150, 1700, 430, True

    ' Panel derecha: parámetros
    SICOT_12_Box frm, "bxParametros", 9500, 1900, 8650, 3500, _
                 RGB(255, 255, 255), RGB(211, 219, 226)

    SICOT_12_Label frm, "lblPar", "PARAMETROS DE CAPTURA", _
                   9800, 2200, 3500, 300, 11, C_TEXT, True, 1

    SICOT_12_Label frm, "lUmbral", _
                   "ALERTA POR DIFERENCIA DE COSTO (%)", _
                   9800, 2850, 3900, 240, 8, C_TEXT, True, 1
    SICOT_12_Text frm, "txtUmbral", 9800, 3150, 2200, 430, False

    SICOT_12_Label frm, "lUmbralAyuda", _
                   "Ejemplo: 15 = alertar desde 15% de diferencia.", _
                   12250, 3210, 4800, 260, 8, C_MUTED, False, 1

    SICOT_12_Label frm, "lIEPS", "IEPS PREDETERMINADO (%)", _
                   9800, 3850, 3300, 240, 8, C_TEXT, True, 1
    SICOT_12_Text frm, "txtIEPS", 9800, 4150, 2200, 430, False

    SICOT_12_Label frm, "lIEPSAyuda", _
                   "Ejemplo: 8 = tasa IEPS del 8%.", _
                   12250, 4210, 4000, 260, 8, C_MUTED, False, 1

    ' Rutas
    SICOT_12_Box frm, "bxRutas", 650, 5800, 17500, 2700, _
                 RGB(255, 255, 255), RGB(211, 219, 226)

    SICOT_12_Label frm, "lblRutas", "RUTAS DEL SISTEMA", _
                   950, 6100, 3000, 300, 11, C_TEXT, True, 1

    SICOT_12_Label frm, "lReportes", "CARPETA REPORTES SICOT", _
                   950, 6650, 3300, 240, 8, C_TEXT, True, 1
    SICOT_12_Text frm, "txtRutaReportes", 950, 6950, 12300, 430, False

    SICOT_12_Button frm, "cmdAbrirReportes", "ABRIR CARPETA", _
                    13150, 6930, 1750, 470, _
                    RGB(70, 91, 112), C_WHITE, _
                    "=SICOT_12_AbrirCarpetaReportes()"

    SICOT_12_Button frm, "cmdRutaDefault", "USAR PREDETERMINADA", _
                    15100, 6930, 2600, 470, _
                    RGB(102, 67, 148), C_WHITE, _
                    "=SICOT_12_RutaPredeterminada()"

    SICOT_12_Label frm, "lRutaTickets", "RUTA DE TICKETS / COMPROBANTES", _
                   950, 7650, 3800, 240, 8, C_TEXT, True, 1
    SICOT_12_Text frm, "txtRutaTickets", 950, 7950, 9800, 430, False

    SICOT_12_Button frm, "cmdSeleccionarTickets", "SELECCIONAR CARPETA", _
                    10950, 7930, 2500, 470, _
                    RGB(39, 128, 79), C_WHITE, _
                    "=SICOT_12_SeleccionarRutaTickets()"

    SICOT_12_Button frm, "cmdAbrirTickets", "ABRIR CARPETA", _
                    13650, 7930, 1800, 470, _
                    RGB(70, 91, 112), C_WHITE, _
                    "=SICOT_12_AbrirCarpetaTickets()"

    SICOT_12_Button frm, "cmdTicketsDefault", "USAR PREDETERMINADA", _
                    15650, 7930, 2000, 470, _
                    RGB(102, 67, 148), C_WHITE, _
                    "=SICOT_12_RutaTicketsPredeterminada()"

    ' Estado Odoo
    SICOT_12_Box frm, "bxOdoo", 650, 8900, 17500, 1200, _
                 RGB(255, 248, 225), RGB(235, 195, 83)

    SICOT_12_Label frm, "lblOdoo", "ESTADO ODOO", _
                   950, 9180, 2300, 280, 10, C_TEXT, True, 1

    SICOT_12_Text frm, "txtEstadoOdoo", 3300, 9100, 3300, 420, True
    SICOT_12_Text frm, "txtFechaOdoo", 6850, 9100, 3500, 420, True
    SICOT_12_Text frm, "txtRequiereOdoo", 10600, 9100, 2800, 420, True

    ' Reinicio total para nueva instalacion / sucursal.
    SICOT_12_Box frm, "bxReinicio", 650, 10250, 17500, 1450, _
                 RGB(255, 245, 245), RGB(190, 45, 45)

    SICOT_12_Label frm, "lblReinicioTit", "REINICIO TOTAL DEL SISTEMA", _
                   950, 10500, 4300, 300, 11, RGB(150, 30, 30), True, 1

    SICOT_12_Label frm, "lblReinicioAyuda", _
                   "Borra TODOS los tickets y datos operativos/Odoo. Conserva usuarios, configuracion y presentaciones.", _
                   950, 10900, 10400, 420, 8, C_MUTED, False, 1

    SICOT_12_Button frm, "cmdReiniciarSistema", "REINICIAR SISTEMA", _
                    14350, 10650, 3000, 560, _
                    RGB(190, 45, 45), C_WHITE, _
                    "=SICOT_12_ReiniciarSistema()"

    SICOT_12_Label frm, "lblNota", _
                   "Solo ADMINISTRADOR. Esta accion no se puede deshacer.", _
                   650, 11900, 11000, 280, 9, C_MUTED, True, 1

    SICOT_12_GuardarRenombrar frm, F_CONFIG
    Exit Sub

EH:
    Err.Raise Err.Number, "SICOT_12_CrearFormulario", Err.Description
End Sub

' ==============================================================================
' CARGA / GUARDADO
' ==============================================================================
Public Function SICOT_12_AlCargar() As Boolean
    On Error GoTo EH

    If UCase$(SICOT_12_RolActual()) <> "ADMINISTRADOR" Then
        MsgBox "ACCESO RESTRINGIDO" & vbCrLf & vbCrLf & _
               "Esta opcion requiere permisos de ADMINISTRADOR.", _
               vbExclamation, "SICOT"

        DoCmd.Close acForm, F_CONFIG, acSaveNo
        Exit Function
    End If

    SICOT_12_AsegurarRegistroConfig

    Dim frm As Form
    Set frm = Forms(F_CONFIG)

    Dim id As Long
    id = SICOT_12_IdConfig()

    frm!txtSucursal = Nz(DLookup("Sucursal", "SICOT_CONFIG", "IdConfig=" & id), "")
    frm!txtVersion = Nz(DLookup("VersionSistema", "SICOT_CONFIG", "IdConfig=" & id), "1.0.0")

    frm!txtRutaReportes = Nz(DLookup("RutaReportes", "SICOT_CONFIG", "IdConfig=" & id), _
                              CurrentProject.Path & "\REPORTES SICOT")

    frm!txtRutaTickets = Nz(DLookup("RutaTickets", "SICOT_CONFIG", "IdConfig=" & id), "")

    Dim umbral As Double
    umbral = Nz(DLookup("UmbralAlertaCostoPct", "SICOT_CONFIG", "IdConfig=" & id), 0.15)

    If umbral <= 1 Then
        frm!txtUmbral = Round(umbral * 100, 2)
    Else
        frm!txtUmbral = Round(umbral, 2)
    End If

    Dim ieps As Double
    ieps = Nz(DLookup("TasaIEPSPredeterminada", "SICOT_CONFIG", "IdConfig=" & id), 0.08)

    If ieps <= 1 Then
        frm!txtIEPS = Round(ieps * 100, 2)
    Else
        frm!txtIEPS = Round(ieps, 2)
    End If

    frm!txtUsuarioActual = SICOT_12_UsuarioActual()
    frm!txtRolActual = SICOT_12_RolActual()

    frm!txtEstadoOdoo = Nz(DLookup("EstadoBaseOdoo", "SICOT_CONFIG", "IdConfig=" & id), "SIN CARGA")

    Dim fOdoo As Variant
    fOdoo = DLookup("FechaUltimaCargaOdoo", "SICOT_CONFIG", "IdConfig=" & id)

    If IsNull(fOdoo) Then
        frm!txtFechaOdoo = "Sin carga registrada"
    Else
        frm!txtFechaOdoo = Format(fOdoo, "dd/mm/yyyy hh:nn")
    End If

    If Nz(DLookup("RequiereActualizarOdoo", "SICOT_CONFIG", "IdConfig=" & id), False) Then
        frm!txtRequiereOdoo = "REQUIERE ACTUALIZACION"
    Else
        frm!txtRequiereOdoo = "BASE ACTUALIZADA"
    End If

    SICOT_12_AlCargar = True
    Exit Function

EH:
    MsgBox "No fue posible cargar la configuracion." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Function

Public Function SICOT_12_Guardar() As Boolean
    On Error GoTo EH

    If UCase$(SICOT_12_RolActual()) <> "ADMINISTRADOR" Then
        MsgBox "Acceso restringido.", vbExclamation, "SICOT"
        Exit Function
    End If

    Dim frm As Form
    Set frm = Forms(F_CONFIG)

    Dim sucursal As String
    Dim rutaReportes As String
    Dim rutaTickets As String
    Dim umbralPct As Double
    Dim iepsPct As Double

    sucursal = Trim$(Nz(frm!txtSucursal, ""))
    rutaReportes = Trim$(Nz(frm!txtRutaReportes, ""))
    rutaTickets = Trim$(Nz(frm!txtRutaTickets, ""))

    If Not IsNumeric(Nz(frm!txtUmbral, "")) Then
        MsgBox "El porcentaje de alerta de costo debe ser numerico.", _
               vbInformation, "SICOT"
        frm!txtUmbral.SetFocus
        Exit Function
    End If

    If Not IsNumeric(Nz(frm!txtIEPS, "")) Then
        MsgBox "El IEPS predeterminado debe ser numerico.", _
               vbInformation, "SICOT"
        frm!txtIEPS.SetFocus
        Exit Function
    End If

    umbralPct = CDbl(frm!txtUmbral)
    iepsPct = CDbl(frm!txtIEPS)

    If umbralPct < 0 Or umbralPct > 100 Then
        MsgBox "La alerta de costo debe estar entre 0 y 100%.", _
               vbInformation, "SICOT"
        Exit Function
    End If

    If iepsPct < 0 Or iepsPct > 100 Then
        MsgBox "El IEPS debe estar entre 0 y 100%.", _
               vbInformation, "SICOT"
        Exit Function
    End If

    If Len(rutaReportes) = 0 Then
        rutaReportes = CurrentProject.Path & "\REPORTES SICOT"
        frm!txtRutaReportes = rutaReportes
    End If

    SICOT_12_CrearRutaCompleta rutaReportes

    Dim id As Long
    id = SICOT_12_IdConfig()

    CurrentDb.Execute _
        "UPDATE SICOT_CONFIG SET " & _
        "Sucursal='" & SICOT_12_SQLText(sucursal) & "'," & _
        "RutaReportes='" & SICOT_12_SQLText(rutaReportes) & "'," & _
        "RutaTickets='" & SICOT_12_SQLText(rutaTickets) & "'," & _
        "UmbralAlertaCostoPct=" & SICOT_12_NumSQL(umbralPct / 100) & "," & _
        "TasaIEPSPredeterminada=" & SICOT_12_NumSQL(iepsPct / 100) & " " & _
        "WHERE IdConfig=" & id

    MsgBox "Configuracion guardada correctamente.", _
           vbInformation, "SICOT"

    SICOT_12_Guardar = True
    Exit Function

EH:
    MsgBox "No fue posible guardar la configuracion." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Function

Private Function SICOT_12_SeleccionarCarpeta(ByVal titulo As String, _
                                             ByVal rutaInicial As String) As String
    On Error GoTo EH

    Dim fd As Object
    Set fd = Application.FileDialog(4) ' msoFileDialogFolderPicker

    With fd
        .Title = titulo
        .AllowMultiSelect = False

        If Len(Trim$(rutaInicial)) > 0 Then
            On Error Resume Next
            .InitialFileName = rutaInicial & "\"
            On Error GoTo EH
        End If

        If .Show = -1 Then
            SICOT_12_SeleccionarCarpeta = .SelectedItems(1)
        Else
            SICOT_12_SeleccionarCarpeta = ""
        End If
    End With

    Set fd = Nothing
    Exit Function

EH:
    Set fd = Nothing
    SICOT_12_SeleccionarCarpeta = ""
End Function

Public Function SICOT_12_SeleccionarRutaTickets() As Boolean
    On Error GoTo EH

    Dim actual As String
    Dim nueva As String

    actual = Trim$(Nz(Forms(F_CONFIG)!txtRutaTickets, ""))
    nueva = SICOT_12_SeleccionarCarpeta( _
                "Seleccione la carpeta para Tickets / Comprobantes", _
                actual)

    If Len(nueva) > 0 Then
        Forms(F_CONFIG)!txtRutaTickets = nueva
    End If

    SICOT_12_SeleccionarRutaTickets = True
    Exit Function

EH:
    MsgBox "No fue posible seleccionar la carpeta de tickets." & vbCrLf & _
           Err.Description, vbExclamation, "SICOT"
End Function

Public Function SICOT_12_AbrirCarpetaTickets() As Boolean
    On Error GoTo EH

    Dim ruta As String
    ruta = Trim$(Nz(Forms(F_CONFIG)!txtRutaTickets, ""))

    If Len(ruta) = 0 Then
        MsgBox "Primero asigne una carpeta para Tickets / Comprobantes.", _
               vbInformation, "SICOT"
        Exit Function
    End If

    SICOT_12_CrearRutaCompleta ruta
    Shell "explorer.exe """ & ruta & """", vbNormalFocus

    SICOT_12_AbrirCarpetaTickets = True
    Exit Function

EH:
    MsgBox "No fue posible abrir la carpeta de tickets." & vbCrLf & _
           Err.Description, vbExclamation, "SICOT"
End Function

Public Function SICOT_12_RutaTicketsPredeterminada() As Boolean
    On Error Resume Next

    Forms(F_CONFIG)!txtRutaTickets = _
        CurrentProject.Path & "\TICKETS SICOT"

    SICOT_12_RutaTicketsPredeterminada = True
End Function

 ' ==============================================================================
' REINICIAR SISTEMA - SOLO ADMINISTRADOR
' Deja SICOT listo para una instalacion limpia:
'   - 0 tickets
'   - 0 detalle de tickets
'   - 0 nuevos productos / cambios de codigo / cambios de precio
'   - 0 compras pendientes / seguimiento derivado
'   - 0 cargas y productos Odoo
' Conserva:
'   - SICOT_USUARIOS
'   - SICOT_PRESENTACIONES
'   - SICOT_CONFIG (solo reinicia el estado de Odoo)
' ==============================================================================
Public Function SICOT_12_ReiniciarSistema() As Boolean
    On Error GoTo EH

    If UCase$(Trim$(SICOT_12_RolActual())) <> "ADMINISTRADOR" Then
        MsgBox "ACCESO RESTRINGIDO" & vbCrLf & vbCrLf & _
               "Solo el ADMINISTRADOR puede reiniciar el sistema.", _
               vbExclamation, "SICOT"
        Exit Function
    End If

    Dim r As VbMsgBoxResult

    r = MsgBox( _
        "REINICIO TOTAL DEL SISTEMA" & vbCrLf & vbCrLf & _
        "Esta accion eliminara DEFINITIVAMENTE:" & vbCrLf & _
        "- Todos los tickets EN CAPTURA y CAPTURADOS" & vbCrLf & _
        "- Todo el detalle de productos de los tickets" & vbCrLf & _
        "- Nuevos productos pendientes/elaborados" & vbCrLf & _
        "- Cambios de precio" & vbCrLf & _
        "- Cambios de codigo" & vbCrLf & _
        "- Compras pendientes y seguimiento asociado" & vbCrLf & _
        "- Historial de cargas Odoo y productos Odoo cargados" & vbCrLf & vbCrLf & _
        "SE CONSERVAN usuarios, configuracion y catalogo de presentaciones." & vbCrLf & vbCrLf & _
        "¿Desea continuar?", _
        vbCritical + vbYesNo + vbDefaultButton2, _
        "SICOT - REINICIO TOTAL")

    If r <> vbYes Then Exit Function

    Dim confirmacion As String
    confirmacion = InputBox( _
        "Para confirmar escriba exactamente:" & vbCrLf & vbCrLf & _
        "REINICIAR" & vbCrLf & vbCrLf & _
        "Si no desea continuar, deje el cuadro vacio.", _
        "SICOT - CONFIRMACION FINAL")

    If UCase$(Trim$(confirmacion)) <> "REINICIAR" Then
        MsgBox "Reinicio cancelado. No se elimino ningun dato.", _
               vbInformation, "SICOT"
        Exit Function
    End If

    ' Cerrar formularios que puedan mantener recordsets abiertos.
    SICOT_12_CerrarFormularioSiAbierto "frmSICOT_CapturaTicket"
    SICOT_12_CerrarFormularioSiAbierto "frmSICOT_CajaSurtida"
    SICOT_12_CerrarFormularioSiAbierto "frmSICOT_CajaSurtida_Lista"
    SICOT_12_CerrarFormularioSiAbierto "frmSICOT_TicketsEnCaptura"
    SICOT_12_CerrarFormularioSiAbierto "frmSICOT_HistorialTickets"
    SICOT_12_CerrarFormularioSiAbierto "frmSICOT_HistorialTicketDetalle"
    SICOT_12_CerrarFormularioSiAbierto "frmSICOT_ReportesSeguimiento"
    SICOT_12_CerrarFormularioSiAbierto "frmSICOT_RepNuevosProductos"
    SICOT_12_CerrarFormularioSiAbierto "frmSICOT_RepCambioPrecio"
    SICOT_12_CerrarFormularioSiAbierto "frmSICOT_RepCambioCodigo"
    SICOT_12_CerrarFormularioSiAbierto "frmSICOT_RepComprasPendientes"
    SICOT_12_CerrarFormularioSiAbierto "frmSICOT_RepElaborados"
    SICOT_12_CerrarFormularioSiAbierto "frmSICOT_HistorialCargasOdoo"
    SICOT_12_CerrarFormularioSiAbierto "frmSICOT_EstadoActualizacionOdoo"

    Dim ws As Object
    Dim db As Object

    Set ws = DBEngine.Workspaces(0)
    Set db = CurrentDb

    ws.BeginTrans

    ' Hijos / movimientos administrativos.
    SICOT_12_DeleteSiExiste db, "SICOT_CAMBIOS_PRECIO"
    SICOT_12_DeleteSiExiste db, "SICOT_CAMBIOS_CODIGO"
    SICOT_12_DeleteSiExiste db, "SICOT_NUEVOS_PRODUCTOS"
    SICOT_12_DeleteSiExiste db, "SICOT_TMP_CAJA_SURTIDA"

    ' Tickets y detalle.
    SICOT_12_DeleteSiExiste db, "SICOT_TICKET_DETALLE"
    SICOT_12_DeleteSiExiste db, "SICOT_TICKETS"

    ' Base Odoo e historial de cargas.
    SICOT_12_DeleteSiExiste db, "SICOT_PRODUCTOS_ODOO"
    SICOT_12_DeleteSiExiste db, "SICOT_CARGAS_ODOO"

    ' Estado central de Odoo: queda como instalacion limpia.
    If SICOT_12_ExisteTabla("SICOT_CONFIG") Then
        db.Execute _
            "UPDATE SICOT_CONFIG SET " & _
            "EstadoBaseOdoo='SIN CARGA'," & _
            "FechaUltimaCargaOdoo=Null," & _
            "IdUltimaCargaOdoo=Null," & _
            "RequiereActualizarOdoo=True," & _
            "MotivoActualizacionOdoo='Instalacion reiniciada. Cargue la base Odoo de la sucursal.'," & _
            "FechaSolicitudActualizacion=Now()", _
            128
    End If

    ws.CommitTrans

    Set db = Nothing
    Set ws = Nothing

    ' Refrescar Configuracion.
    SICOT_12_AlCargar

    MsgBox _
        "SICOT fue reiniciado correctamente." & vbCrLf & vbCrLf & _
        "TICKETS: 0" & vbCrLf & _
        "PRODUCTOS CAPTURADOS: 0" & vbCrLf & _
        "REPORTES OPERATIVOS: 0" & vbCrLf & _
        "BASE ODOO: SIN CARGA" & vbCrLf & vbCrLf & _
        "El siguiente ticket iniciara nuevamente desde el folio 000001 del ejercicio actual.", _
        vbInformation, "SICOT"

    SICOT_12_ReiniciarSistema = True
    Exit Function

EH:
    On Error Resume Next
    If Not ws Is Nothing Then ws.Rollback
    Set db = Nothing
    Set ws = Nothing
    On Error GoTo 0

    MsgBox _
        "NO se pudo completar el reinicio." & vbCrLf & _
        "No se confirmo la eliminacion completa de los datos." & vbCrLf & vbCrLf & _
        "Error " & Err.Number & ": " & Err.Description, _
        vbCritical, "SICOT"
End Function

Private Sub SICOT_12_DeleteSiExiste(ByVal db As Object, ByVal nombreTabla As String)
    If SICOT_12_ExisteTabla(nombreTabla) Then
        db.Execute "DELETE FROM [" & nombreTabla & "]", 128
    End If
End Sub

Private Sub SICOT_12_CerrarFormularioSiAbierto(ByVal nombreFormulario As String)
    On Error Resume Next

    If CurrentProject.AllForms(nombreFormulario).IsLoaded Then
        DoCmd.Close acForm, nombreFormulario, acSaveNo
    End If

    On Error GoTo 0
End Sub

' ==============================================================================
' RUTAS
' ==============================================================================
Public Function SICOT_12_RutaPredeterminada() As Boolean
    On Error Resume Next

    Forms(F_CONFIG)!txtRutaReportes = _
        CurrentProject.Path & "\REPORTES SICOT"

    SICOT_12_RutaPredeterminada = True
End Function

Public Function SICOT_12_AbrirCarpetaReportes() As Boolean
    On Error GoTo EH

    Dim ruta As String
    ruta = Trim$(Nz(Forms(F_CONFIG)!txtRutaReportes, ""))

    If Len(ruta) = 0 Then
        ruta = CurrentProject.Path & "\REPORTES SICOT"
        Forms(F_CONFIG)!txtRutaReportes = ruta
    End If

    SICOT_12_CrearRutaCompleta ruta

    Shell "explorer.exe """ & ruta & """", vbNormalFocus

    SICOT_12_AbrirCarpetaReportes = True
    Exit Function

EH:
    MsgBox "No fue posible abrir la carpeta." & vbCrLf & _
           Err.Description, vbExclamation, "SICOT"
End Function

Private Sub SICOT_12_CrearRutaCompleta(ByVal ruta As String)
    On Error GoTo EH

    If Len(ruta) = 0 Then Exit Sub
    If Len(Dir(ruta, vbDirectory)) > 0 Then Exit Sub

    Dim partes() As String
    Dim actual As String
    Dim i As Long

    partes = Split(ruta, "\")

    If InStr(ruta, ":\") = 2 Then
        actual = partes(0) & "\"

        For i = 1 To UBound(partes)
            If Len(partes(i)) > 0 Then
                If Right$(actual, 1) <> "\" Then actual = actual & "\"
                actual = actual & partes(i)

                If Len(Dir(actual, vbDirectory)) = 0 Then
                    MkDir actual
                End If
            End If
        Next i
    Else
        ' Para rutas relativas, crear al menos el directorio final.
        MkDir ruta
    End If

    Exit Sub

EH:
    Err.Raise Err.Number, "SICOT_12_CrearRutaCompleta", Err.Description
End Sub

' ==============================================================================
' GETTERS PUBLICOS PARA OTROS MODULOS
' ==============================================================================
Public Function SICOT_12_UmbralCosto() As Double
    On Error GoTo DEF

    Dim id As Long
    id = SICOT_12_IdConfig()

    SICOT_12_UmbralCosto = _
        Nz(DLookup("UmbralAlertaCostoPct", "SICOT_CONFIG", "IdConfig=" & id), 0.15)

    If SICOT_12_UmbralCosto <= 0 Then SICOT_12_UmbralCosto = 0.15
    Exit Function

DEF:
    SICOT_12_UmbralCosto = 0.15
End Function

Public Function SICOT_12_TasaIEPS() As Double
    On Error GoTo DEF

    Dim id As Long
    id = SICOT_12_IdConfig()

    SICOT_12_TasaIEPS = _
        Nz(DLookup("TasaIEPSPredeterminada", "SICOT_CONFIG", "IdConfig=" & id), 0.08)

    If SICOT_12_TasaIEPS < 0 Then SICOT_12_TasaIEPS = 0.08
    Exit Function

DEF:
    SICOT_12_TasaIEPS = 0.08
End Function

Public Function SICOT_12_RutaReportes() As String
    On Error GoTo DEF

    Dim id As Long
    id = SICOT_12_IdConfig()

    SICOT_12_RutaReportes = _
        Nz(DLookup("RutaReportes", "SICOT_CONFIG", "IdConfig=" & id), "")

    If Len(SICOT_12_RutaReportes) = 0 Then
        SICOT_12_RutaReportes = CurrentProject.Path & "\REPORTES SICOT"
    End If

    Exit Function

DEF:
    SICOT_12_RutaReportes = CurrentProject.Path & "\REPORTES SICOT"
End Function

' ==============================================================================
' REGRESAR
' ==============================================================================
Public Function SICOT_12_Regresar() As Boolean
    On Error Resume Next

    DoCmd.Close acForm, F_CONFIG, acSaveNo

    If SICOT_12_ExisteFormulario(F_MENU) Then
        If Not SICOT_12_FormCargado(F_MENU) Then
            DoCmd.OpenForm F_MENU, acNormal
        End If
    End If

    SICOT_12_Regresar = True
End Function

' ==============================================================================
' SESION
' ==============================================================================
Private Function SICOT_12_RolActual() As String
    On Error GoTo NO

    SICOT_12_RolActual = Nz(TempVars("SICOT_Rol").Value, "")
    Exit Function

NO:
    SICOT_12_RolActual = ""
End Function

Private Function SICOT_12_UsuarioActual() As String
    On Error GoTo NO

    SICOT_12_UsuarioActual = Nz(TempVars("SICOT_Usuario").Value, "")
    Exit Function

NO:
    SICOT_12_UsuarioActual = ""
End Function

' ==============================================================================
' HELPERS DE DATOS
' ==============================================================================
Private Function SICOT_12_IdConfig() As Long
    On Error GoTo EH

    Dim v As Variant
    v = DMin("IdConfig", "SICOT_CONFIG")

    If IsNull(v) Then
        SICOT_12_AsegurarRegistroConfig
        v = DMin("IdConfig", "SICOT_CONFIG")
    End If

    SICOT_12_IdConfig = CLng(v)
    Exit Function

EH:
    Err.Raise Err.Number, "SICOT_12_IdConfig", Err.Description
End Function

Private Function SICOT_12_ExisteTabla(ByVal tabla As String) As Boolean
    On Error GoTo NO

    Dim td As Object
    Set td = CurrentDb.TableDefs(tabla)

    SICOT_12_ExisteTabla = True
    Exit Function

NO:
    SICOT_12_ExisteTabla = False
End Function

Private Function SICOT_12_ExisteCampo(ByVal tabla As String, _
                                      ByVal campo As String) As Boolean
    On Error GoTo NO

    Dim td As Object
    Dim f As Object

    Set td = CurrentDb.TableDefs(tabla)
    Set f = td.Fields(campo)

    SICOT_12_ExisteCampo = True
    Exit Function

NO:
    SICOT_12_ExisteCampo = False
End Function

Private Sub SICOT_12_AsegurarCampo(ByVal tabla As String, _
                                   ByVal campo As String, _
                                   ByVal tipoSQL As String)
    On Error GoTo EH

    If SICOT_12_ExisteCampo(tabla, campo) Then Exit Sub

    CurrentDb.Execute _
        "ALTER TABLE [" & tabla & "] ADD COLUMN [" & campo & "] " & tipoSQL

    Exit Sub

EH:
    If Err.Number = 3380 Then
        Err.Clear
        Exit Sub
    End If

    Err.Raise Err.Number, "SICOT_12_AsegurarCampo", _
              "Campo " & campo & ": " & Err.Description
End Sub

Private Function SICOT_12_SQLText(ByVal s As String) As String
    SICOT_12_SQLText = Replace(s, "'", "''")
End Function

Private Function SICOT_12_NumSQL(ByVal n As Double) As String
    SICOT_12_NumSQL = Replace(Format$(n, "0.############"), ",", ".")
End Function

' ==============================================================================
' HELPERS VISUALES
' ==============================================================================
Private Sub SICOT_12_Box(ByVal frm As Form, _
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

Private Sub SICOT_12_Label(ByVal frm As Form, _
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

Private Sub SICOT_12_Text(ByVal frm As Form, _
                          ByVal nombre As String, _
                          ByVal L As Long, ByVal T As Long, _
                          ByVal W As Long, ByVal H As Long, _
                          ByVal bloqueado As Boolean)

    Dim c As Control
    Set c = CreateControl(frm.Name, acTextBox, acDetail, , , L, T, W, H)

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

Private Sub SICOT_12_Button(ByVal frm As Form, _
                            ByVal nombre As String, _
                            ByVal texto As String, _
                            ByVal L As Long, ByVal T As Long, _
                            ByVal W As Long, ByVal H As Long, _
                            ByVal fondo As Long, _
                            ByVal colorTexto As Long, _
                            ByVal evento As String)

    SICOT_12_Box frm, "bg_" & nombre, L, T, W, H, fondo, fondo

    SICOT_12_Label frm, "tx_" & nombre, texto, _
                   L + 50, T + 110, W - 100, H - 150, _
                   9, colorTexto, True, 2

    Dim c As Control
    Set c = CreateControl(frm.Name, acCommandButton, acDetail, , , L, T, W, H)

    With c
        .Name = nombre
        .Caption = ""
        .Transparent = True
        .OnClick = evento
    End With
End Sub

Private Sub SICOT_12_GuardarRenombrar(ByVal frm As Form, _
                                      ByVal nombreFinal As String)

    DoCmd.Save acForm, frm.Name

    Dim tmp As String
    tmp = frm.Name

    DoCmd.Close acForm, tmp, acSaveYes
    DoCmd.Rename nombreFinal, acForm, tmp
End Sub

Private Sub SICOT_12_EliminarFormulario(ByVal nombre As String)
    On Error Resume Next

    DoCmd.Close acForm, nombre, acSaveNo

    If SICOT_12_ExisteFormulario(nombre) Then
        DoCmd.DeleteObject acForm, nombre
    End If

    On Error GoTo 0
End Sub

Private Function SICOT_12_ExisteFormulario(ByVal nombre As String) As Boolean
    On Error GoTo NO

    Dim ao As AccessObject

    For Each ao In CurrentProject.AllForms
        If StrComp(ao.Name, nombre, vbTextCompare) = 0 Then
            SICOT_12_ExisteFormulario = True
            Exit Function
        End If
    Next ao

NO:
End Function

Private Function SICOT_12_FormCargado(ByVal nombre As String) As Boolean
    On Error GoTo NO

    SICOT_12_FormCargado = CurrentProject.AllForms(nombre).IsLoaded
    Exit Function

NO:
    SICOT_12_FormCargado = False
End Function