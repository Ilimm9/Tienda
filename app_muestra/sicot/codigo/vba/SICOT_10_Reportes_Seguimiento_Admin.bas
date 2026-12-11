Option Compare Database
Option Explicit

' ==============================================================================
' SICOT - SISTEMA DE CAPTURA DE TICKETS Y CONTROL DE COMPRAS
' MODULO 10 - REPORTES Y SEGUIMIENTO ADMINISTRATIVO
'
' EJECUTAR:
'   SICOT_10_Instalar_ReportesSeguimiento
'
' CREA (nombres exactos enlazados desde el menu oficial):
'   frmSICOT_RepNuevosProductos
'   frmSICOT_RepCambiosPrecio
'   frmSICOT_RepCambiosCodigo
'   frmSICOT_RepComprasPendientes
'   frmSICOT_RepElaborados
'
' NO crea un panel adicional de reportes.
'
' REGLAS:
'   - Todo reporte exportable a Excel.
'   - Carpeta automatica:
'       <Carpeta de la BD>\REPORTES SICOT\AAAA\MM-MES\AAAA-MM-DD\
'   - Nuevos / precios / codigos al marcar ELABORADO:
'       pasan a seguimiento y marcan que la Base Odoo requiere actualizacion.
'   - Compras pendientes al marcar ELABORADO:
'       desaparecen de pendientes y pasan a seguimiento.
' ==============================================================================

Private Const F_MAIN As String = "frmSICOT_ReportesAdmin_NO_USAR"
Private Const F_NUEVOS As String = "frmSICOT_RepNuevosProductos"
Private Const F_PRECIOS As String = "frmSICOT_RepCambiosPrecio"
Private Const F_CODIGOS As String = "frmSICOT_RepCambiosCodigo"
Private Const F_COMPRAS As String = "frmSICOT_RepComprasPendientes"
Private Const F_ELAB As String = "frmSICOT_RepElaborados"

Private Const Q_NUEVOS As String = "SICOT_Q_10_NUEVOS"
Private Const Q_PRECIOS As String = "SICOT_Q_10_PRECIOS"
Private Const Q_CODIGOS As String = "SICOT_Q_10_CODIGOS"
Private Const Q_COMPRAS As String = "SICOT_Q_10_COMPRAS"
Private Const Q_ELAB As String = "SICOT_Q_10_ELABORADOS"

Private Const C_WHITE As Long = 16777215
Private Const C_TEXT As Long = 2500134
Private Const C_MUTED As Long = 6974058
Private Const C_BLUE As Long = 13064704
Private Const C_GREEN As Long = 5219128
Private Const C_PURPLE As Long = 10040217
Private Const C_AMBER As Long = 42495
Private Const C_RED As Long = 3421236

' ==============================================================================
' INSTALADOR
' ==============================================================================
Public Sub SICOT_10_Instalar_ReportesSeguimiento_V15()
    SICOT_10_Instalar_ReportesSeguimiento
End Sub

Public Sub SICOT_10_Instalar_ReportesSeguimiento()
    On Error GoTo EH

    Application.Echo False
    DoCmd.SetWarnings False

    On Error Resume Next
    DoCmd.Close acForm, "Formulario1", acSaveNo
    DoCmd.Close acForm, "frmSICOT_ReportesAdmin", acSaveNo
    If SICOT_10_ExisteFormulario("frmSICOT_ReportesAdmin") Then
        DoCmd.DeleteObject acForm, "frmSICOT_ReportesAdmin"
    End If
    On Error GoTo EH

    SICOT_10_AsegurarEstructuraSeguimiento

    ' Reparar/sincronizar pendientes desde el detalle REAL ya capturado.
    SICOT_10_SincronizarPendientesDesdeDetalle

    ' Crear consultas guardadas para que los ListBox no dependan
    ' de SQL largo escrito directamente en el control.
    SICOT_10_CrearConsultasReportes

    ' SOLO instala los cinco reportes que ya enlaza el menu oficial.
    SICOT_10_EliminarFormulario F_NUEVOS
    SICOT_10_EliminarFormulario F_PRECIOS
    SICOT_10_EliminarFormulario F_CODIGOS
    SICOT_10_EliminarFormulario F_COMPRAS
    SICOT_10_EliminarFormulario F_ELAB

    SICOT_10_CrearFrmNuevos
    SICOT_10_CrearFrmPrecios
    SICOT_10_CrearFrmCodigos
    SICOT_10_CrearFrmCompras
    SICOT_10_CrearFrmElaborados

    SICOT_10_AsegurarCarpetaReportes

    MsgBox "Reportes SICOT instalados correctamente." & vbCrLf & vbCrLf & _
           "Use los cinco botones de REPORTES del menu principal.", _
           vbInformation, "SICOT"

SALIR:
    DoCmd.SetWarnings True
    Application.Echo True
    Exit Sub

EH:
    DoCmd.SetWarnings True
    Application.Echo True

    MsgBox "No fue posible instalar Reportes y Seguimiento." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Sub

' ==============================================================================
' ESTRUCTURA DE SEGUIMIENTO
' ==============================================================================
Private Sub SICOT_10_AsegurarEstructuraSeguimiento()
    On Error Resume Next

    ' Fechas de elaboracion en buzones administrativos.
    CurrentDb.Execute _
        "ALTER TABLE SICOT_NUEVOS_PRODUCTOS ADD COLUMN FechaElaborado DATETIME"

    CurrentDb.Execute _
        "ALTER TABLE SICOT_CAMBIOS_PRECIO ADD COLUMN FechaElaborado DATETIME"

    CurrentDb.Execute _
        "ALTER TABLE SICOT_CAMBIOS_CODIGO ADD COLUMN FechaElaborado DATETIME"

    ' Seguimiento de compras registradas en Odoo.
    CurrentDb.Execute _
        "ALTER TABLE SICOT_TICKETS ADD COLUMN EstadoRegistroOdoo TEXT(20)"

    CurrentDb.Execute _
        "ALTER TABLE SICOT_TICKETS ADD COLUMN FechaRegistroOdoo DATETIME"

    ' Inicializar tickets ya capturados.
    CurrentDb.Execute _
        "UPDATE SICOT_TICKETS SET EstadoRegistroOdoo='PENDIENTE' " & _
        "WHERE EstadoTicket='CAPTURADO' " & _
        "AND (EstadoRegistroOdoo Is Null OR EstadoRegistroOdoo='')"

    On Error GoTo 0
End Sub

Private Sub SICOT_10_SincronizarPendientesDesdeDetalle()
    On Error GoTo EH

    Dim db As Object
    Set db = CurrentDb

    ' ----------------------------------------------------------
    ' COMPRAS PENDIENTES:
    ' Reparar tickets CAPTURADOS cuyo EstadoRegistroOdoo quedó vacío.
    ' Esto recupera tickets históricos y evita que desaparezcan del reporte.
    ' ----------------------------------------------------------
    db.Execute _
        "UPDATE SICOT_TICKETS SET EstadoRegistroOdoo='PENDIENTE' " & _
        "WHERE EstadoTicket='CAPTURADO' " & _
        "AND (EstadoRegistroOdoo Is Null OR EstadoRegistroOdoo='')"

    ' ----------------------------------------------------------
    ' NUEVOS PRODUCTOS:
    ' Si el detalle dice EsNuevoProducto=True y no existe pendiente,
    ' se reconstruye SIN duplicar registros existentes.
    ' ----------------------------------------------------------
    db.Execute _
        "INSERT INTO SICOT_NUEVOS_PRODUCTOS " & _
        "(IdDetalle,Estado,FechaGenerado) " & _
        "SELECT D.IdDetalle,'PENDIENTE',Nz(D.FechaAlta,Now()) " & _
        "FROM SICOT_TICKET_DETALLE AS D " & _
        "LEFT JOIN SICOT_NUEVOS_PRODUCTOS AS N " & _
        "ON D.IdDetalle=N.IdDetalle " & _
        "WHERE D.EsNuevoProducto=True " & _
        "AND N.IdDetalle Is Null"

    ' ----------------------------------------------------------
    ' CAMBIOS DE PRECIO:
    ' Sólo productos existentes, con costo Odoo > 0 y costo nuevo mayor.
    ' El precio nuevo = precio venta Odoo + diferencia de costo.
    ' ----------------------------------------------------------
    ' Eliminar SOLO falsos positivos pendientes cuya diferencia visible es 0.00.
    ' No toca movimientos ya elaborados.
    db.Execute _
        "DELETE FROM SICOT_CAMBIOS_PRECIO " & _
        "WHERE Estado='PENDIENTE' " & _
        "AND Round(Nz(CosteNuevoTicket,0),2)<=Round(Nz(CosteAnteriorOdoo,0),2)"

    db.Execute _
        "INSERT INTO SICOT_CAMBIOS_PRECIO " & _
        "(IdDetalle,CosteAnteriorOdoo,CosteNuevoTicket,DiferenciaCoste," & _
        "PrecioVentaAnteriorOdoo,PrecioVentaNuevoCalculado,Estado,FechaGenerado) " & _
        "SELECT D.IdDetalle,Round(D.CosteOdoo,2),Round(D.CostoPorPieza,2)," & _
        "(Round(D.CostoPorPieza,2)-Round(D.CosteOdoo,2))," & _
        "Nz(D.PrecioVentaOdoo,0)," & _
        "(Nz(D.PrecioVentaOdoo,0)+(Round(D.CostoPorPieza,2)-Round(D.CosteOdoo,2)))," & _
        "'PENDIENTE',Nz(D.FechaAlta,Now()) " & _
        "FROM SICOT_TICKET_DETALLE AS D " & _
        "LEFT JOIN SICOT_CAMBIOS_PRECIO AS C " & _
        "ON D.IdDetalle=C.IdDetalle " & _
        "WHERE Nz(D.EsNuevoProducto,False)=False " & _
        "AND Round(Nz(D.CosteOdoo,0),2)>0 " & _
        "AND Round(Nz(D.CostoPorPieza,0),2)>Round(Nz(D.CosteOdoo,0),2) " & _
        "AND C.IdDetalle Is Null"

    ' ----------------------------------------------------------
    ' CAMBIOS DE CODIGO:
    ' Reconstruir únicamente cuando la bandera exista y no haya pendiente.
    ' ----------------------------------------------------------
    db.Execute _
        "INSERT INTO SICOT_CAMBIOS_CODIGO " & _
        "(IdDetalle,CodigoAnterior,CodigoNuevo,Estado,FechaGenerado) " & _
        "SELECT D.IdDetalle,D.CodigoBarrasOriginal,D.CodigoBarrasActual," & _
        "'PENDIENTE',Nz(D.FechaAlta,Now()) " & _
        "FROM SICOT_TICKET_DETALLE AS D " & _
        "LEFT JOIN SICOT_CAMBIOS_CODIGO AS C " & _
        "ON D.IdDetalle=C.IdDetalle " & _
        "WHERE Nz(D.CambioCodigoBarras,False)=True " & _
        "AND C.IdDetalle Is Null"

    Exit Sub

EH:
    Err.Raise Err.Number, "SICOT_10_SincronizarPendientesDesdeDetalle", Err.Description
End Sub

Private Sub SICOT_10_CrearConsultasReportes()
    On Error GoTo EH

    SICOT_10_GuardarConsulta Q_NUEVOS, SICOT_10_SQLNuevos(False)
    SICOT_10_GuardarConsulta Q_PRECIOS, SICOT_10_SQLPrecios(False)
    SICOT_10_GuardarConsulta Q_CODIGOS, SICOT_10_SQLCodigos(False)
    SICOT_10_GuardarConsulta Q_COMPRAS, SICOT_10_SQLCompras(False)
    SICOT_10_GuardarConsulta Q_ELAB, SICOT_10_SQLElaborados()

    Exit Sub

EH:
    Err.Raise Err.Number, "SICOT_10_CrearConsultasReportes", Err.Description
End Sub

Private Sub SICOT_10_GuardarConsulta(ByVal nombre As String, _
                                     ByVal sql As String)
    On Error Resume Next
    DoCmd.DeleteObject acQuery, nombre
    On Error GoTo 0

    CurrentDb.CreateQueryDef nombre, sql
End Sub

Private Function SICOT_10_NombreFormularioPorTipo(ByVal tipo As String) As String

    Select Case UCase$(Trim$(tipo))
        Case "NUEVO"
            SICOT_10_NombreFormularioPorTipo = F_NUEVOS
        Case "PRECIO"
            SICOT_10_NombreFormularioPorTipo = F_PRECIOS
        Case "CODIGO"
            SICOT_10_NombreFormularioPorTipo = F_CODIGOS
        Case "COMPRA"
            SICOT_10_NombreFormularioPorTipo = F_COMPRAS
        Case "ELABORADO"
            SICOT_10_NombreFormularioPorTipo = F_ELAB
    End Select
End Function

Public Function SICOT_10_AlCargarReporteTipo(ByVal tipo As String) As Boolean
    On Error GoTo EH

    SICOT_10_SincronizarPendientesDesdeDetalle
    SICOT_10_CrearConsultasReportes

    Dim nombreForm As String
    nombreForm = SICOT_10_NombreFormularioPorTipo(tipo)

    If Len(nombreForm) = 0 Then
        Err.Raise vbObjectError + 1001, , _
                  "Tipo de reporte no reconocido: " & tipo
    End If

    If Not SICOT_10_FormCargado(nombreForm) Then
        SICOT_10_AlCargarReporteTipo = True
        Exit Function
    End If

    Dim frm As Form
    Set frm = Forms(nombreForm)

    Select Case UCase$(Trim$(tipo))
        Case "NUEVO"
            frm!lstReporte.RowSource = Q_NUEVOS

        Case "PRECIO"
            frm!lstReporte.RowSource = Q_PRECIOS

        Case "CODIGO"
            frm!lstReporte.RowSource = Q_CODIGOS

        Case "COMPRA"
            frm!lstReporte.RowSource = Q_COMPRAS

        Case "ELABORADO"
            frm!lstReporte.RowSource = Q_ELAB
    End Select

    frm!lstReporte.Requery

    SICOT_10_ActualizarContadorReporte frm, UCase$(Trim$(tipo))

    SICOT_10_AlCargarReporteTipo = True
    Exit Function

EH:
    MsgBox "No fue posible cargar los datos del reporte." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Function

' ==============================================================================
' PRINCIPAL
' ==============================================================================
Private Sub SICOT_10_CrearFrmPrincipal()
    On Error GoTo EH

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "SICOT - Reportes y Seguimiento"
        .RecordSelectors = False
        .NavigationButtons = False
        .DividingLines = False
        .ScrollBars = 0
        .AutoCenter = True
        .AutoResize = True
        .BorderStyle = 1
        .Width = 19000
        .Section(acDetail).Height = 10400
        .Section(acDetail).BackColor = RGB(248, 250, 252)
        .OnLoad = "=SICOT_10_AlCargarPrincipal()"
    End With

    SICOT_10_Box frm, "bxHead", 0, 0, 19000, 1400, _
                 RGB(5, 48, 82), RGB(5, 48, 82)

    SICOT_10_Label frm, "lblTitulo", _
                   "REPORTES Y SEGUIMIENTO", _
                   550, 270, 6500, 430, 20, C_WHITE, True, 1

    SICOT_10_Label frm, "lblSub", _
                   "Buzones administrativos y seguimiento de actividades en Odoo", _
                   550, 760, 9000, 300, 10, C_WHITE, False, 1

    SICOT_10_Button frm, "cmdRegresar", "REGRESAR", _
                    16300, 390, 1900, 540, _
                    RGB(255, 255, 255), RGB(5, 48, 82), _
                    "=SICOT_10_RegresarPrincipal()"

    ' Cards
    SICOT_10_ReportCard frm, "NUEVOS PRODUCTOS", _
                        "Productos y variantes que deben darse de alta en Odoo", _
                        "txtNuevos", 650, 2050, 5450, 1750, C_PURPLE, _
                        "=SICOT_10_AbrirNuevos()"

    SICOT_10_ReportCard frm, "CAMBIO DE PRECIO", _
                        "Productos existentes cuyo costo de compra aumento", _
                        "txtPrecios", 6350, 2050, 5450, 1750, C_AMBER, _
                        "=SICOT_10_AbrirPrecios()"

    SICOT_10_ReportCard frm, "CAMBIO DE CODIGO", _
                        "Codigos de barras modificados durante la captura", _
                        "txtCodigos", 12100, 2050, 5450, 1750, C_BLUE, _
                        "=SICOT_10_AbrirCodigos()"

    SICOT_10_ReportCard frm, "COMPRAS PENDIENTES DE REGISTRAR", _
                        "Tickets terminados que aun deben registrarse en Odoo", _
                        "txtCompras", 3500, 4350, 5450, 1750, C_RED, _
                        "=SICOT_10_AbrirCompras()"

    SICOT_10_ReportCard frm, "ELABORADOS / SEGUIMIENTO", _
                        "Historico de actividades administrativas terminadas", _
                        "txtElaborados", 9450, 4350, 5450, 1750, C_GREEN, _
                        "=SICOT_10_AbrirElaborados()"

    ' Folder status
    SICOT_10_Box frm, "bxRuta", 1000, 6900, 17000, 1500, _
                 RGB(255, 255, 255), RGB(214, 220, 226)

    SICOT_10_Label frm, "lblRutaTit", "CARPETA AUTOMATICA DE REPORTES", _
                   1350, 7200, 5000, 260, 10, C_TEXT, True, 1

    SICOT_10_Text frm, "txtRutaReportes", _
                  1350, 7600, 14500, 430, True

    SICOT_10_Button frm, "cmdAbrirCarpeta", "ABRIR CARPETA", _
                    16000, 7540, 1500, 500, _
                    RGB(70, 91, 112), C_WHITE, _
                    "=SICOT_10_AbrirCarpetaReportes()"

    SICOT_10_Label frm, "lblPie", _
                   "Todos los Excel se guardan automaticamente por año, mes y fecha.", _
                   1000, 9000, 12000, 300, 9, C_MUTED, False, 1

    SICOT_10_GuardarRenombrar frm, F_MAIN
    Exit Sub

EH:
    Err.Raise Err.Number, , Err.Description
End Sub

Private Sub SICOT_10_ReportCard(ByVal frm As Form, _
                                ByVal titulo As String, _
                                ByVal subtexto As String, _
                                ByVal campo As String, _
                                ByVal L As Long, _
                                ByVal T As Long, _
                                ByVal W As Long, _
                                ByVal H As Long, _
                                ByVal accent As Long, _
                                ByVal evento As String)

    Dim etiquetaContador As String

    If campo = "txtElaborados" Then
        etiquetaContador = "ELABORADOS"
    Else
        etiquetaContador = "PENDIENTES"
    End If

    SICOT_10_Box frm, "bx_" & campo, L, T, W, H, _
                 RGB(255, 255, 255), RGB(214, 220, 226)

    SICOT_10_Box frm, "acc_" & campo, L, T, 150, H, accent, accent

    SICOT_10_Label frm, "lt_" & campo, titulo, _
                   L + 400, T + 250, W - 800, 320, _
                   11, C_TEXT, True, 1

    SICOT_10_Label frm, "ls_" & campo, subtexto, _
                   L + 400, T + 650, W - 800, 430, _
                   8, C_MUTED, False, 1

    Dim txtContador As Control
    Set txtContador = CreateControl(frm.Name, acTextBox, acDetail, , , _
                                    L + 400, T + 1070, 1550, 430)

    With txtContador
        .Name = campo
        .Locked = True
        .TabStop = False
        .BackStyle = 0
        .BorderStyle = 0
        .FontName = "Segoe UI"
        .FontSize = 18
        .FontBold = True
        .ForeColor = accent
        .TextAlign = 2
    End With

    SICOT_10_Label frm, "lc_" & campo, etiquetaContador, _
                   L + 400, T + 1490, 1550, 220, _
                   8, C_MUTED, True, 2

    SICOT_10_Button frm, "cmd_" & campo, "ABRIR", _
                    L + W - 1700, T + 1120, 1300, 430, _
                    accent, C_WHITE, evento
End Sub

Public Function SICOT_10_AlCargarPrincipal() As Boolean
    SICOT_10_RefrescarPrincipal
    SICOT_10_AlCargarPrincipal = True
End Function

Public Sub SICOT_10_RefrescarPrincipal()
    On Error Resume Next

    If Not SICOT_10_FormCargado(F_MAIN) Then Exit Sub

    Dim frm As Form
    Set frm = Forms(F_MAIN)

    frm!txtNuevos = DCount("*", "SICOT_NUEVOS_PRODUCTOS", _
                           "Estado='PENDIENTE'")

    frm!txtPrecios = DCount("*", "SICOT_CAMBIOS_PRECIO", _
                            "Estado='PENDIENTE'")

    frm!txtCodigos = DCount("*", "SICOT_CAMBIOS_CODIGO", _
                            "Estado='PENDIENTE'")

    frm!txtCompras = DCount("*", "SICOT_TICKETS", _
                            "EstadoTicket='CAPTURADO' " & _
                            "AND EstadoRegistroOdoo='PENDIENTE'")

    frm!txtElaborados = SICOT_10_TotalElaborados()

    frm!txtRutaReportes = SICOT_10_RutaReportesHoy()
End Sub

' ==============================================================================
' FORMULARIO GENERICO DE REPORTE
' ==============================================================================
Private Sub SICOT_10_CrearFrmNuevos()
    SICOT_10_CrearReporte _
        F_NUEVOS, _
        "NUEVOS PRODUCTOS", _
        "Productos y variantes pendientes de alta en Odoo", _
        SICOT_10_SQLNuevos(False), _
        "NUEVOS_PRODUCTOS", _
        "NUEVO"
End Sub

Private Sub SICOT_10_CrearFrmPrecios()
    SICOT_10_CrearReporte _
        F_PRECIOS, _
        "CAMBIO DE PRECIO", _
        "Productos existentes cuyo costo de compra aumento", _
        SICOT_10_SQLPrecios(False), _
        "CAMBIO_PRECIO", _
        "PRECIO"
End Sub

Private Sub SICOT_10_CrearFrmCodigos()
    SICOT_10_CrearReporte _
        F_CODIGOS, _
        "CAMBIO DE CODIGO", _
        "Codigos de barras modificados durante la captura", _
        SICOT_10_SQLCodigos(False), _
        "CAMBIO_CODIGO", _
        "CODIGO"
End Sub

Private Sub SICOT_10_CrearFrmCompras()
    SICOT_10_CrearReporte _
        F_COMPRAS, _
        "COMPRAS PENDIENTES DE REGISTRAR", _
        "Tickets terminados que aun deben registrarse en Odoo", _
        SICOT_10_SQLCompras(False), _
        "COMPRAS_PENDIENTES", _
        "COMPRA"
End Sub

Private Sub SICOT_10_CrearFrmElaborados()
    SICOT_10_CrearReporte _
        F_ELAB, _
        "ELABORADOS / SEGUIMIENTO", _
        "Historico de actividades administrativas terminadas", _
        SICOT_10_SQLElaborados(), _
        "ELABORADOS_SEGUIMIENTO", _
        "ELABORADO"
End Sub

Private Sub SICOT_10_CrearReporte(ByVal nombreForm As String, _
                                  ByVal titulo As String, _
                                  ByVal subtitulo As String, _
                                  ByVal sqlLista As String, _
                                  ByVal prefijoExcel As String, _
                                  ByVal tipo As String)
    On Error GoTo EH

    Dim frm As Form
    Set frm = CreateForm

    With frm
        .Caption = "SICOT - " & titulo
        .RecordSelectors = False
        .NavigationButtons = False
        .DividingLines = False
        .ScrollBars = 0
        .AutoCenter = True
        .AutoResize = True
        .BorderStyle = 1
        .Width = 19300
        .Section(acDetail).Height = 10600
        .Section(acDetail).BackColor = RGB(248, 250, 252)
    End With

    frm.OnLoad = "=SICOT_10_AlCargarReporteTipo('" & tipo & "')"

    SICOT_10_Box frm, "bxHead", 0, 0, 19300, 1350, _
                 RGB(5, 48, 82), RGB(5, 48, 82)

    SICOT_10_Label frm, "lblTit", titulo, _
                   500, 260, 9000, 420, 18, C_WHITE, True, 1

    SICOT_10_Label frm, "lblSub", subtitulo, _
                   500, 750, 10000, 280, 9, C_WHITE, False, 1

    SICOT_10_Button frm, "cmdExportarTodos", "EXPORTAR TODOS LOS REPORTES", _
                    10850, 360, 2750, 520, _
                    RGB(70, 91, 112), C_WHITE, _
                    "=SICOT_10_ExportarTodosReportes()"

    SICOT_10_Button frm, "cmdExportar", "EXPORTAR ESTE REPORTE", _
                    13800, 360, 2400, 520, _
                    RGB(39, 128, 79), C_WHITE, _
                    "=SICOT_10_ExportarActual('" & prefijoExcel & "','" & tipo & "')"

    SICOT_10_Button frm, "cmdRegresar", "REGRESAR", _
                    16400, 360, 1800, 520, _
                    RGB(255, 255, 255), RGB(5, 48, 82), _
                    "=SICOT_10_CerrarReporteActual()"

    SICOT_10_Label frm, "lblBuscar", "Buscar:", _
                   650, 1750, 900, 260, 9, C_TEXT, True, 1

    SICOT_10_Text frm, "txtBuscar", _
                  1500, 1690, 4200, 430, False

    SICOT_10_Button frm, "cmdBuscar", "BUSCAR", _
                    5900, 1690, 1200, 430, _
                    RGB(70, 91, 112), C_WHITE, _
                    "=SICOT_10_FiltrarActual()"

    SICOT_10_Button frm, "cmdLimpiar", "LIMPIAR", _
                    7300, 1690, 1200, 430, _
                    RGB(110, 120, 130), C_WHITE, _
                    "=SICOT_10_LimpiarFiltroActual()"

    ' Contador visible en TODOS los reportes.
    Dim textoContador As String

    If tipo = "ELABORADO" Then
        textoContador = "ELABORADOS:"
    Else
        textoContador = "PENDIENTES:"
    End If

    SICOT_10_Label frm, "lblContador", textoContador, _
                   9000, 1750, 1500, 260, 10, C_TEXT, True, 1

    SICOT_10_Text frm, "txtContador", _
                  10550, 1690, 900, 430, True

    ' Lista principal
    Dim lst As Control
    Set lst = CreateControl(frm.Name, acListBox, acDetail, , , _
                            650, 2780, 17900, 5870)

    With lst
        .Name = "lstReporte"
        .RowSourceType = "Table/Query"

        Select Case tipo
            Case "NUEVO": .RowSource = Q_NUEVOS
            Case "PRECIO": .RowSource = Q_PRECIOS
            Case "CODIGO": .RowSource = Q_CODIGOS
            Case "COMPRA": .RowSource = Q_COMPRAS
            Case "ELABORADO": .RowSource = Q_ELAB
        End Select
        .ColumnHeads = False
        .BoundColumn = 1
        .FontName = "Segoe UI"
        .FontSize = 8
        .BackColor = RGB(255, 255, 255)
        .BorderColor = RGB(205, 212, 219)
        .OnDblClick = "=SICOT_10_MarcarSeleccionElaborado('" & tipo & "')"
    End With

    SICOT_10_ConfigurarColumnas lst, tipo
    SICOT_10_CrearEncabezadosReporte frm, tipo

    ' Acción elaborado sólo para pendientes.
    If tipo <> "ELABORADO" Then
        SICOT_10_Button frm, "cmdElaborado", "MARCAR ELABORADO", _
                        13700, 9000, 2500, 520, _
                        RGB(39, 128, 79), C_WHITE, _
                        "=SICOT_10_MarcarSeleccionElaborado('" & tipo & "')"

        SICOT_10_Label frm, "lblAyuda", _
                       "Doble clic sobre una fila también marca el movimiento como elaborado.", _
                       650, 9140, 9000, 260, 9, C_MUTED, False, 1
    Else
        SICOT_10_Label frm, "lblAyuda", _
                       "Histórico de solo lectura.", _
                       650, 9140, 9000, 260, 9, C_MUTED, False, 1
    End If

    ' Sin controles ocultos de tipo/prefijo.

    SICOT_10_GuardarRenombrar frm, nombreForm
    Exit Sub

EH:
    Err.Raise Err.Number, , Err.Description
End Sub

Private Sub SICOT_10_ConfigurarColumnas(ByVal lst As Control, ByVal tipo As String)

    Select Case tipo

        Case "NUEVO"
            lst.ColumnCount = 12
            lst.ColumnWidths = "0;1500;2750;1650;1900;1150;1450;1350;1350;1200;1450;2300"

        Case "PRECIO"
            lst.ColumnCount = 11
            lst.ColumnWidths = "0;1500;2900;1700;1600;1550;1650;1350;1500;1400;2350"

        Case "CODIGO"
            lst.ColumnCount = 8
            lst.ColumnWidths = "0;1800;3500;2200;2200;1600;1500;1800"

        Case "COMPRA"
            lst.ColumnCount = 8
            lst.ColumnWidths = "0;1800;1800;3200;1500;1500;1500;2000"

        Case "ELABORADO"
            lst.ColumnCount = 7
            lst.ColumnWidths = "0;1800;1800;3600;1800;1700;2200"
    End Select
End Sub

Private Sub SICOT_10_CrearEncabezadosReporte(ByVal frm As Form, _
                                                ByVal tipo As String)

    Dim x As Long
    x = 650

    Select Case tipo
        Case "NUEVO"
            SICOT_10_Head frm, "h1", "FOLIO", x, 2450, 1500: x = x + 1500
            SICOT_10_Head frm, "h2", "PRODUCTO", x, 2450, 2750: x = x + 2750
            SICOT_10_Head frm, "h3", "CODIGO", x, 2450, 1650: x = x + 1650
            SICOT_10_Head frm, "h4", "PRESENTACION", x, 2450, 1900: x = x + 1900
            SICOT_10_Head frm, "h5", "PZAS/PRESENT.", x, 2450, 1150: x = x + 1150
            SICOT_10_Head frm, "h6", "COSTO PRESENT.", x, 2450, 1450: x = x + 1450
            SICOT_10_Head frm, "h7", "COSTO/PZA", x, 2450, 1350: x = x + 1350
            SICOT_10_Head frm, "h8", "P.V. SUGERIDO", x, 2450, 1350: x = x + 1350
            SICOT_10_Head frm, "h9", "TOTAL PIEZAS", x, 2450, 1200: x = x + 1200
            SICOT_10_Head frm, "h10", "PROVEEDOR", x, 2450, 1450: x = x + 1450
            SICOT_10_Head frm, "h11", "GENERADO", x, 2450, 2300

        Case "PRECIO"
            SICOT_10_Head frm, "h1", "FOLIO", x, 2450, 1500: x = x + 1500
            SICOT_10_Head frm, "h2", "PRODUCTO", x, 2450, 2900: x = x + 2900
            SICOT_10_Head frm, "h3", "CODIGO", x, 2450, 1700: x = x + 1700
            SICOT_10_Head frm, "h4", "COSTO PRESENT.", x, 2450, 1600: x = x + 1600
            SICOT_10_Head frm, "h5", "COSTO ODOO/PZA", x, 2450, 1550: x = x + 1550
            SICOT_10_Head frm, "h6", "COSTO NUEVO/PZA", x, 2450, 1650: x = x + 1650
            SICOT_10_Head frm, "h7", "DIFERENCIA", x, 2450, 1350: x = x + 1350
            SICOT_10_Head frm, "h8", "P.V. ANTERIOR", x, 2450, 1500: x = x + 1500
            SICOT_10_Head frm, "h9", "P.V. NUEVO", x, 2450, 1400: x = x + 1400
            SICOT_10_Head frm, "h10", "GENERADO", x, 2450, 2350

        Case "CODIGO"
            SICOT_10_Head frm, "h1", "FOLIO", x, 2450, 1800: x = x + 1800
            SICOT_10_Head frm, "h2", "PRODUCTO", x, 2450, 3500: x = x + 3500
            SICOT_10_Head frm, "h3", "CODIGO ANTERIOR", x, 2450, 2200: x = x + 2200
            SICOT_10_Head frm, "h4", "CODIGO NUEVO", x, 2450, 2200: x = x + 2200
            SICOT_10_Head frm, "h5", "PROVEEDOR", x, 2450, 1800: x = x + 1800
            SICOT_10_Head frm, "h6", "ESTADO", x, 2450, 1500: x = x + 1500
            SICOT_10_Head frm, "h7", "GENERADO", x, 2450, 1800

        Case "COMPRA"
            SICOT_10_Head frm, "h1", "FECHA", x, 2450, 1800: x = x + 1800
            SICOT_10_Head frm, "h2", "FOLIO", x, 2450, 1800: x = x + 1800
            SICOT_10_Head frm, "h3", "PROVEEDOR", x, 2450, 3200: x = x + 3200
            SICOT_10_Head frm, "h4", "PRODUCTOS", x, 2450, 1500: x = x + 1500
            SICOT_10_Head frm, "h5", "TOTAL", x, 2450, 1500: x = x + 1500
            SICOT_10_Head frm, "h6", "CAPTURADO", x, 2450, 1500: x = x + 1500
            SICOT_10_Head frm, "h7", "REGISTRADO SICOT", x, 2450, 2500

        Case "ELABORADO"
            SICOT_10_Head frm, "h1", "TIPO", x, 2450, 1800: x = x + 1800
            SICOT_10_Head frm, "h2", "FOLIO", x, 2450, 1800: x = x + 1800
            SICOT_10_Head frm, "h3", "DESCRIPCION", x, 2450, 3600: x = x + 3600
            SICOT_10_Head frm, "h4", "GENERADO", x, 2450, 1800: x = x + 1800
            SICOT_10_Head frm, "h5", "ELABORADO", x, 2450, 1700: x = x + 1700
            SICOT_10_Head frm, "h6", "ESTADO", x, 2450, 2200
    End Select
End Sub

Private Sub SICOT_10_Head(ByVal frm As Form, _
                          ByVal nombre As String, _
                          ByVal texto As String, _
                          ByVal L As Long, _
                          ByVal T As Long, _
                          ByVal W As Long)

    Dim c As Control
    Set c = CreateControl(frm.Name, acLabel, acDetail, , , _
                          L, T, W, 300)

    With c
        .Name = nombre
        .Caption = texto
        .BackStyle = 1
        .BackColor = RGB(235, 240, 244)
        .ForeColor = C_TEXT
        .BorderStyle = 1
        .BorderColor = RGB(198, 207, 216)
        .FontName = "Segoe UI"
        .FontSize = 8
        .FontBold = True
    End With
End Sub

' ==============================================================================
' SQL REPORTES
' ==============================================================================
Private Function SICOT_10_SQLNuevos(ByVal elaborados As Boolean) As String

    Dim estado As String
    estado = IIf(elaborados, "ELABORADO", "PENDIENTE")

    Dim s As String

    s = "SELECT N.IdNuevoProducto AS [ID],"
    s = s & "T.FolioSistema AS [FOLIO],"
    s = s & "D.NombreCompleto AS [PRODUCTO],"
    s = s & "D.CodigoBarrasActual AS [CODIGO],"
    s = s & "D.PresentacionSnapshot AS [PRESENTACION],"
    s = s & "D.PiezasPorPresentacion AS [PZAS/PRESENT],"
    s = s & "D.CostoPorPresentacion AS [COSTO PRESENT],"
    s = s & "D.CostoPorPieza AS [COSTO/PZA],"
    s = s & "D.PrecioVentaSugerido AS [PV SUGERIDO],"
    s = s & "D.TotalPiezas AS [TOTAL PIEZAS],"
    s = s & "T.Proveedor AS [PROVEEDOR],"
    s = s & "N.FechaGenerado AS [GENERADO] "
    s = s & "FROM (SICOT_NUEVOS_PRODUCTOS AS N "
    s = s & "INNER JOIN SICOT_TICKET_DETALLE AS D "
    s = s & "ON N.IdDetalle=D.IdDetalle) "
    s = s & "INNER JOIN SICOT_TICKETS AS T "
    s = s & "ON D.IdTicket=T.IdTicket "
    s = s & "WHERE N.Estado='" & estado & "' "
    s = s & "ORDER BY N.FechaGenerado DESC;"

    SICOT_10_SQLNuevos = s
End Function

Private Function SICOT_10_SQLPrecios(ByVal elaborados As Boolean) As String

    Dim estado As String
    estado = IIf(elaborados, "ELABORADO", "PENDIENTE")

    Dim s As String

    s = "SELECT C.IdCambioPrecio AS [ID],"
    s = s & "T.FolioSistema AS [FOLIO],"
    s = s & "D.NombreCompleto AS [PRODUCTO],"
    s = s & "D.CodigoBarrasActual AS [CODIGO],"
    s = s & "D.CostoPorPresentacion AS [COSTO PRESENT],"
    s = s & "C.CosteAnteriorOdoo AS [COSTO ODOO/PZA],"
    s = s & "C.CosteNuevoTicket AS [COSTO NUEVO/PZA],"
    s = s & "C.DiferenciaCoste AS [DIFERENCIA],"
    s = s & "C.PrecioVentaAnteriorOdoo AS [PV ANTERIOR],"
    s = s & "C.PrecioVentaNuevoCalculado AS [PV NUEVO],"
    s = s & "C.FechaGenerado AS [GENERADO] "
    s = s & "FROM (SICOT_CAMBIOS_PRECIO AS C "
    s = s & "INNER JOIN SICOT_TICKET_DETALLE AS D "
    s = s & "ON C.IdDetalle=D.IdDetalle) "
    s = s & "INNER JOIN SICOT_TICKETS AS T "
    s = s & "ON D.IdTicket=T.IdTicket "
    s = s & "WHERE C.Estado='" & estado & "' "
    s = s & "ORDER BY C.FechaGenerado DESC;"

    SICOT_10_SQLPrecios = s
End Function

Private Function SICOT_10_SQLCodigos(ByVal elaborados As Boolean) As String

    Dim estado As String
    estado = IIf(elaborados, "ELABORADO", "PENDIENTE")

    Dim s As String

    s = "SELECT C.IdCambioCodigo AS [ID],"
    s = s & "T.FolioSistema AS [FOLIO],"
    s = s & "D.NombreCompleto AS [PRODUCTO],"
    s = s & "C.CodigoAnterior AS [CODIGO ANTERIOR],"
    s = s & "C.CodigoNuevo AS [CODIGO NUEVO],"
    s = s & "T.Proveedor AS [PROVEEDOR],"
    s = s & "C.Estado AS [ESTADO],"
    s = s & "C.FechaGenerado AS [GENERADO] "
    s = s & "FROM (SICOT_CAMBIOS_CODIGO AS C "
    s = s & "INNER JOIN SICOT_TICKET_DETALLE AS D "
    s = s & "ON C.IdDetalle=D.IdDetalle) "
    s = s & "INNER JOIN SICOT_TICKETS AS T "
    s = s & "ON D.IdTicket=T.IdTicket "
    s = s & "WHERE C.Estado='" & estado & "' "
    s = s & "ORDER BY C.FechaGenerado DESC;"

    SICOT_10_SQLCodigos = s
End Function

Private Function SICOT_10_SQLCompras(ByVal elaborados As Boolean) As String

    Dim estado As String
    estado = IIf(elaborados, "ELABORADO", "PENDIENTE")

    Dim s As String
    s = "SELECT T.IdTicket AS [ID],"
    s = s & "T.FechaCaptura AS [FECHA],"
    s = s & "T.FolioSistema AS [FOLIO],"
    s = s & "T.Proveedor AS [PROVEEDOR],"
    s = s & "T.TotalProductos AS [PRODUCTOS],"
    s = s & "T.ImporteTotalTicket AS [TOTAL],"
    s = s & "T.ImporteCapturadoConIEPS AS [CAPTURADO],"
    s = s & "T.FechaFinalizacion AS [REGISTRADO SICOT] "
    s = s & "FROM SICOT_TICKETS AS T "
    s = s & "WHERE T.EstadoTicket='CAPTURADO' "
    s = s & "AND T.EstadoRegistroOdoo='" & estado & "' "
    s = s & "ORDER BY T.FechaFinalizacion DESC;"

    SICOT_10_SQLCompras = s
End Function

Private Function SICOT_10_SQLComprasDetalleExcel() As String

    Dim s As String

    s = "SELECT "
    s = s & "T.FechaCaptura AS [FECHA TICKET],"
    s = s & "T.FolioSistema AS [FOLIO SICOT],"
    s = s & "T.Proveedor AS [PROVEEDOR],"
    s = s & "T.ImporteTotalTicket AS [TOTAL TICKET],"
    s = s & "T.FechaFinalizacion AS [REGISTRADO SICOT],"
    s = s & "D.Renglon AS [RENGLON],"
    s = s & "CStr(D.CodigoBarrasActual) AS [CODIGO BARRAS],"
    s = s & "D.NombreCompleto AS [PRODUCTO],"
    s = s & "D.CantidadComprada AS [CANTIDAD COMPRADA],"
    s = s & "D.PresentacionSnapshot AS [PRESENTACION],"
    s = s & "D.PiezasPorPresentacion AS [PIEZAS POR PRESENTACION],"
    s = s & "D.TotalPiezas AS [TOTAL PIEZAS],"
    s = s & "D.ImporteBase AS [IMPORTE BASE],"
    s = s & "D.AplicaIEPS AS [APLICA IEPS],"
    s = s & "D.TasaIEPS AS [TASA IEPS],"
    s = s & "D.ImporteIEPS AS [IMPORTE IEPS],"
    s = s & "D.ImporteConIEPS AS [IMPORTE CON IEPS],"
    s = s & "D.CostoPorPresentacion AS [COSTO POR PRESENTACION],"
    s = s & "D.CostoPorPieza AS [COSTO POR PIEZA],"
    s = s & "D.CosteOdoo AS [COSTO ODOO],"
    s = s & "D.DiferenciaCoste AS [DIFERENCIA COSTO],"
    s = s & "D.DiferenciaCostePct AS [DIFERENCIA COSTO PCT],"
    s = s & "D.PrecioVentaOdoo AS [PRECIO VENTA ODOO],"
    s = s & "D.PrecioVentaSugerido AS [PRECIO VENTA SUGERIDO],"
    s = s & "D.EsNuevoProducto AS [NUEVO PRODUCTO],"
    s = s & "D.CambioCodigoBarras AS [CAMBIO CODIGO],"
    s = s & "CStr(D.CodigoBarrasOriginal) AS [CODIGO ORIGINAL],"
    s = s & "CStr(D.CodigoBarrasActual) AS [CODIGO ACTUAL],"
    s = s & "D.TipoBusqueda AS [TIPO CAPTURA] "
    s = s & "FROM SICOT_TICKETS AS T "
    s = s & "INNER JOIN SICOT_TICKET_DETALLE AS D "
    s = s & "ON T.IdTicket=D.IdTicket "
    s = s & "WHERE T.EstadoTicket='CAPTURADO' "
    s = s & "AND T.EstadoRegistroOdoo='PENDIENTE' "
    s = s & "ORDER BY T.FechaFinalizacion,D.Renglon,D.IdDetalle;"

    SICOT_10_SQLComprasDetalleExcel = s
End Function

Private Function SICOT_10_SQLElaborados() As String

    Dim s As String

    s = "SELECT N.IdNuevoProducto AS [ID],"
    s = s & "'NUEVO PRODUCTO' AS [TIPO],"
    s = s & "T.FolioSistema AS [FOLIO],"
    s = s & "D.NombreCompleto AS [DESCRIPCION],"
    s = s & "N.FechaGenerado AS [GENERADO],"
    s = s & "N.FechaElaborado AS [ELABORADO],"
    s = s & "N.Estado AS [ESTADO] "
    s = s & "FROM (SICOT_NUEVOS_PRODUCTOS AS N "
    s = s & "INNER JOIN SICOT_TICKET_DETALLE AS D "
    s = s & "ON N.IdDetalle=D.IdDetalle) "
    s = s & "INNER JOIN SICOT_TICKETS AS T "
    s = s & "ON D.IdTicket=T.IdTicket "
    s = s & "WHERE N.Estado='ELABORADO' "

    s = s & "UNION ALL "

    s = s & "SELECT C.IdCambioPrecio,"
    s = s & "'CAMBIO PRECIO',"
    s = s & "T.FolioSistema,"
    s = s & "D.NombreCompleto,"
    s = s & "C.FechaGenerado,"
    s = s & "C.FechaElaborado,"
    s = s & "C.Estado "
    s = s & "FROM (SICOT_CAMBIOS_PRECIO AS C "
    s = s & "INNER JOIN SICOT_TICKET_DETALLE AS D "
    s = s & "ON C.IdDetalle=D.IdDetalle) "
    s = s & "INNER JOIN SICOT_TICKETS AS T "
    s = s & "ON D.IdTicket=T.IdTicket "
    s = s & "WHERE C.Estado='ELABORADO' "

    s = s & "UNION ALL "

    s = s & "SELECT C.IdCambioCodigo,"
    s = s & "'CAMBIO CODIGO',"
    s = s & "T.FolioSistema,"
    s = s & "D.NombreCompleto,"
    s = s & "C.FechaGenerado,"
    s = s & "C.FechaElaborado,"
    s = s & "C.Estado "
    s = s & "FROM (SICOT_CAMBIOS_CODIGO AS C "
    s = s & "INNER JOIN SICOT_TICKET_DETALLE AS D "
    s = s & "ON C.IdDetalle=D.IdDetalle) "
    s = s & "INNER JOIN SICOT_TICKETS AS T "
    s = s & "ON D.IdTicket=T.IdTicket "
    s = s & "WHERE C.Estado='ELABORADO' "

    s = s & "UNION ALL "

    s = s & "SELECT T.IdTicket,"
    s = s & "'COMPRA REGISTRADA',"
    s = s & "T.FolioSistema,"
    s = s & "T.Proveedor,"
    s = s & "T.FechaFinalizacion,"
    s = s & "T.FechaRegistroOdoo,"
    s = s & "T.EstadoRegistroOdoo "
    s = s & "FROM SICOT_TICKETS AS T "
    s = s & "WHERE T.EstadoRegistroOdoo='ELABORADO' "

    s = s & "ORDER BY [ELABORADO] DESC;"

    SICOT_10_SQLElaborados = s
End Function

' ==============================================================================
' ABRIR REPORTES
' ==============================================================================
Public Function SICOT_10_AbrirNuevos() As Boolean
    DoCmd.OpenForm F_NUEVOS, acNormal
    SICOT_10_AbrirNuevos = True
End Function

Public Function SICOT_10_AbrirPrecios() As Boolean
    DoCmd.OpenForm F_PRECIOS, acNormal
    SICOT_10_AbrirPrecios = True
End Function

Public Function SICOT_10_AbrirCodigos() As Boolean
    DoCmd.OpenForm F_CODIGOS, acNormal
    SICOT_10_AbrirCodigos = True
End Function

Public Function SICOT_10_AbrirCompras() As Boolean
    DoCmd.OpenForm F_COMPRAS, acNormal
    SICOT_10_AbrirCompras = True
End Function

Public Function SICOT_10_AbrirElaborados() As Boolean
    DoCmd.OpenForm F_ELAB, acNormal
    SICOT_10_AbrirElaborados = True
End Function

' ==============================================================================
' FILTRO
' ==============================================================================
Public Function SICOT_10_FiltrarActual() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Screen.ActiveForm

    Dim texto As String
    texto = Trim$(Nz(frm!txtBuscar, ""))

    If Len(texto) = 0 Then
        SICOT_10_LimpiarFiltroActual
        SICOT_10_FiltrarActual = True
        Exit Function
    End If

    SICOT_10_SincronizarPendientesDesdeDetalle

    Dim tipo As String
    Dim sqlBase As String
    tipo = SICOT_10_TipoReporteFormulario(frm)

    Select Case tipo
        Case "NUEVO": sqlBase = SICOT_10_SQLNuevos(False)
        Case "PRECIO": sqlBase = SICOT_10_SQLPrecios(False)
        Case "CODIGO": sqlBase = SICOT_10_SQLCodigos(False)
        Case "COMPRA": sqlBase = SICOT_10_SQLCompras(False)
        Case "ELABORADO": sqlBase = SICOT_10_SQLElaborados()
    End Select

    ' Para evitar romper el SQL original, crear una consulta temporal
    ' y aplicar filtro sobre sus campos visibles.
    Dim q As String
    q = "SICOT_Q_10_BUSQUEDA"

    SICOT_10_GuardarConsulta q, sqlBase

    Dim filtro As String
    texto = Replace(texto, "'", "''")

    Select Case tipo
        Case "NUEVO", "PRECIO", "CODIGO"
            filtro = "SELECT * FROM [" & q & "] WHERE " & _
                     "[FOLIO] Like '*" & texto & "*' OR " & _
                     "[PRODUCTO] Like '*" & texto & "*';"
        Case "COMPRA"
            filtro = "SELECT * FROM [" & q & "] WHERE " & _
                     "[FOLIO] Like '*" & texto & "*' OR " & _
                     "[PROVEEDOR] Like '*" & texto & "*';"
        Case "ELABORADO"
            filtro = "SELECT * FROM [" & q & "] WHERE " & _
                     "[FOLIO] Like '*" & texto & "*' OR " & _
                     "[DESCRIPCION] Like '*" & texto & "*';"
    End Select

    frm!lstReporte.RowSource = filtro
    frm!lstReporte.Requery

    SICOT_10_ActualizarContadorReporte frm, tipo

    SICOT_10_FiltrarActual = True
    Exit Function

EH:
    MsgBox "No fue posible buscar en el reporte." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbExclamation, "SICOT"
End Function

Public Function SICOT_10_LimpiarFiltroActual() As Boolean
    On Error GoTo EH

    Dim frm As Form
    Set frm = Screen.ActiveForm

    frm!txtBuscar = Null

    SICOT_10_SincronizarPendientesDesdeDetalle
    SICOT_10_CrearConsultasReportes

    Dim tipo As String
    tipo = SICOT_10_TipoReporteFormulario(frm)

    Select Case tipo
        Case "NUEVO"
            frm!lstReporte.RowSource = Q_NUEVOS
        Case "PRECIO"
            frm!lstReporte.RowSource = Q_PRECIOS
        Case "CODIGO"
            frm!lstReporte.RowSource = Q_CODIGOS
        Case "COMPRA"
            frm!lstReporte.RowSource = Q_COMPRAS
        Case "ELABORADO"
            frm!lstReporte.RowSource = Q_ELAB
    End Select

    frm!lstReporte.Requery

    SICOT_10_ActualizarContadorReporte frm, tipo

    SICOT_10_LimpiarFiltroActual = True
    Exit Function

EH:
    MsgBox "No fue posible refrescar el reporte." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Function

' ==============================================================================
' CONTADORES DE REPORTES
' ==============================================================================
Private Sub SICOT_10_ActualizarContadorReporte(ByVal frm As Form, _
                                               ByVal tipo As String)
    On Error GoTo SALIR

    ' El contador representa el total REAL del buzón,
    ' aunque la lista esté filtrada por una búsqueda.
    Select Case UCase$(Trim$(tipo))
        Case "NUEVO"
            frm!txtContador = DCount("*", "SICOT_NUEVOS_PRODUCTOS", _
                                     "Estado='PENDIENTE'")
        Case "PRECIO"
            frm!txtContador = DCount("*", "SICOT_CAMBIOS_PRECIO", _
                                     "Estado='PENDIENTE'")
        Case "CODIGO"
            frm!txtContador = DCount("*", "SICOT_CAMBIOS_CODIGO", _
                                     "Estado='PENDIENTE'")
        Case "COMPRA"
            frm!txtContador = DCount("*", "SICOT_TICKETS", _
                                     "EstadoTicket='CAPTURADO' " & _
                                     "AND EstadoRegistroOdoo='PENDIENTE'")
        Case "ELABORADO"
            frm!txtContador = SICOT_10_TotalElaborados()
    End Select

SALIR:
End Sub

' ==============================================================================
' MARCAR ELABORADO
' ==============================================================================
Public Function SICOT_10_MarcarSeleccionElaborado(ByVal tipo As String) As Boolean
    On Error GoTo EH

    If tipo = "ELABORADO" Then Exit Function

    Dim frm As Form
    Set frm = Screen.ActiveForm

    If IsNull(frm!lstReporte) Then
        MsgBox "Seleccione un registro.", vbInformation, "SICOT"
        Exit Function
    End If

    Dim id As Long
    id = CLng(frm!lstReporte.Column(0))

    Dim descripcion As String
    descripcion = Nz(frm!lstReporte.Column(2), "")

    If MsgBox("MARCAR COMO ELABORADO" & vbCrLf & vbCrLf & _
              descripcion & vbCrLf & vbCrLf & _
              "¿Confirma que esta actividad ya fue realizada en Odoo?", _
              vbQuestion + vbYesNo + vbDefaultButton2, _
              "SICOT - Seguimiento") <> vbYes Then
        Exit Function
    End If

    Select Case tipo

        Case "NUEVO"
            CurrentDb.Execute _
                "UPDATE SICOT_NUEVOS_PRODUCTOS SET " & _
                "Estado='ELABORADO',FechaElaborado=Now() " & _
                "WHERE IdNuevoProducto=" & id

            On Error Resume Next
            SICOT_06_MarcarRequiereActualizacion _
                "Se elaboro un NUEVO PRODUCTO en Odoo."
            On Error GoTo EH

        Case "PRECIO"
            CurrentDb.Execute _
                "UPDATE SICOT_CAMBIOS_PRECIO SET " & _
                "Estado='ELABORADO',FechaElaborado=Now() " & _
                "WHERE IdCambioPrecio=" & id

            On Error Resume Next
            SICOT_06_MarcarRequiereActualizacion _
                "Se elaboro un CAMBIO DE PRECIO en Odoo."
            On Error GoTo EH

        Case "CODIGO"
            CurrentDb.Execute _
                "UPDATE SICOT_CAMBIOS_CODIGO SET " & _
                "Estado='ELABORADO',FechaElaborado=Now() " & _
                "WHERE IdCambioCodigo=" & id

            On Error Resume Next
            SICOT_06_MarcarRequiereActualizacion _
                "Se elaboro un CAMBIO DE CODIGO en Odoo."
            On Error GoTo EH

        Case "COMPRA"
            CurrentDb.Execute _
                "UPDATE SICOT_TICKETS SET " & _
                "EstadoRegistroOdoo='ELABORADO'," & _
                "FechaRegistroOdoo=Now() " & _
                "WHERE IdTicket=" & id
    End Select

    SICOT_10_LimpiarFiltroActual

    MsgBox "Actividad marcada como ELABORADA." & vbCrLf & _
           "Ya aparece en Elaborados / Seguimiento.", _
           vbInformation, "SICOT"

    SICOT_10_MarcarSeleccionElaborado = True
    Exit Function

EH:
    MsgBox "No fue posible actualizar el seguimiento." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Function

' ==============================================================================
' EXPORTACION AUTOMATICA
' ==============================================================================
Public Function SICOT_10_ExportarTodosReportes() As Boolean
    On Error GoTo EH

    SICOT_10_SincronizarPendientesDesdeDetalle

    Dim carpeta As String
    carpeta = SICOT_10_RutaReportesHoy()

    Dim sello As String
    sello = Format(Now(), "yyyymmdd_hhnnss")

    Dim generados As Long
    generados = 0

    If SICOT_10_ExportarSQLDirecto( _
        SICOT_10_SQLNuevos(False), _
        carpeta & "\NUEVOS_PRODUCTOS_" & sello & ".xlsx") Then
        generados = generados + 1
    End If

    If SICOT_10_ExportarSQLDirecto( _
        SICOT_10_SQLPrecios(False), _
        carpeta & "\CAMBIO_PRECIO_" & sello & ".xlsx") Then
        generados = generados + 1
    End If

    If SICOT_10_ExportarSQLDirecto( _
        SICOT_10_SQLCodigos(False), _
        carpeta & "\CAMBIO_CODIGO_" & sello & ".xlsx") Then
        generados = generados + 1
    End If

    If SICOT_10_ExportarSQLDirecto( _
        SICOT_10_SQLComprasDetalleExcel(), _
        carpeta & "\COMPRAS_PENDIENTES_DETALLE_" & sello & ".xlsx") Then
        generados = generados + 1
    End If

    If SICOT_10_ExportarSQLDirecto( _
        SICOT_10_SQLElaborados(), _
        carpeta & "\ELABORADOS_SEGUIMIENTO_" & sello & ".xlsx") Then
        generados = generados + 1
    End If

    MsgBox "Exportacion general terminada." & vbCrLf & vbCrLf & _
           "Reportes generados: " & generados & " de 5" & vbCrLf & _
           "Carpeta:" & vbCrLf & carpeta, _
           vbInformation, "SICOT"

    SICOT_10_ExportarTodosReportes = (generados = 5)
    Exit Function

EH:
    MsgBox "No fue posible completar la exportacion general." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Function

Private Function SICOT_10_ExportarSQLDirecto(ByVal sql As String, _
                                             ByVal archivo As String) As Boolean
    On Error GoTo EH

    Dim db As Object
    Dim rs As Object
    Dim xl As Object
    Dim wb As Object
    Dim ws As Object

    Set db = CurrentDb
    Set rs = db.OpenRecordset(sql)

    Set xl = CreateObject("Excel.Application")
    Set wb = xl.Workbooks.Add
    Set ws = wb.Worksheets(1)

    SICOT_10_EscribirRecordsetExcel ws, rs

    xl.DisplayAlerts = False
    wb.SaveAs archivo, 51
    xl.DisplayAlerts = True

    wb.Close True
    xl.Quit
    rs.Close

    Set ws = Nothing
    Set wb = Nothing
    Set xl = Nothing
    Set rs = Nothing
    Set db = Nothing

    SICOT_10_ExportarSQLDirecto = True
    Exit Function

EH:
    On Error Resume Next
    If Not rs Is Nothing Then rs.Close
    If Not wb Is Nothing Then wb.Close False
    If Not xl Is Nothing Then xl.Quit
    Set ws = Nothing
    Set wb = Nothing
    Set xl = Nothing
    Set rs = Nothing
    Set db = Nothing

    SICOT_10_ExportarSQLDirecto = False
End Function

Private Sub SICOT_10_EscribirRecordsetExcel(ByVal ws As Object, _
                                             ByVal rs As Object)
    On Error GoTo EH

    Dim i As Long
    Dim col As Long
    Dim fila As Long
    Dim titulo As String

    ' Encabezados y formato de columna ANTES de escribir los datos.
    For i = 0 To rs.Fields.Count - 1

        col = i + 1
        titulo = UCase$(Trim$(rs.Fields(i).Name))

        ws.Cells(1, col).Value = rs.Fields(i).Name
        ws.Cells(1, col).Font.Bold = True

        Select Case titulo

            Case "CODIGO", "CODIGO BARRAS", _
                 "CODIGO ORIGINAL", "CODIGO ACTUAL", _
                 "CODIGO ANTERIOR", "CODIGO NUEVO"

                ws.Columns(col).NumberFormat = "@"

            Case "RENGLON", "PRODUCTOS", "PIEZAS", _
                 "CANTIDAD COMPRADA", _
                 "PIEZAS POR PRESENTACION", _
                 "PZAS/PRESENT", _
                 "TOTAL PIEZAS"

                ws.Columns(col).NumberFormat = "0"

            Case "TASA IEPS", "DIFERENCIA COSTO PCT", _
                 "DIFERENCIA COSTO PORCENTAJE"

                ws.Columns(col).NumberFormat = "0.00%"

            Case "COSTO NUEVO", "COSTO ODOO", _
                 "COSTO PRESENT", "COSTO/PZA", _
                 "COSTO ODOO/PZA", "COSTO NUEVO/PZA", _
                 "COSTO POR PRESENTACION", "COSTO POR PIEZA", _
                 "DIFERENCIA", "DIFERENCIA COSTO", _
                 "PV SUGERIDO", "PV ANTERIOR", "PV NUEVO", _
                 "PRECIO VENTA ODOO", "PRECIO VENTA SUGERIDO", _
                 "IMPORTE BASE", "IMPORTE IEPS", "IMPORTE CON IEPS", _
                 "TOTAL", "TOTAL TICKET", "CAPTURADO"

                ws.Columns(col).NumberFormat = "$#,##0.00;-$#,##0.00"
        End Select
    Next i

    fila = 2

    Do While Not rs.EOF

        For i = 0 To rs.Fields.Count - 1

            col = i + 1
            titulo = UCase$(Trim$(rs.Fields(i).Name))

            If IsNull(rs.Fields(i).Value) Then
                ws.Cells(fila, col).Value = ""

            ElseIf titulo = "CODIGO" Or _
                   titulo = "CODIGO BARRAS" Or _
                   titulo = "CODIGO ORIGINAL" Or _
                   titulo = "CODIGO ACTUAL" Or _
                   titulo = "CODIGO ANTERIOR" Or _
                   titulo = "CODIGO NUEVO" Then

                ws.Cells(fila, col).NumberFormat = "@"
                ws.Cells(fila, col).Value = CStr(rs.Fields(i).Value)

            Else
                ws.Cells(fila, col).Value = rs.Fields(i).Value
            End If
        Next i

        fila = fila + 1
        rs.MoveNext
    Loop

    ws.Rows(1).AutoFilter
    ws.Cells.EntireColumn.AutoFit

    For i = 1 To ws.UsedRange.Columns.Count
        If ws.Columns(i).ColumnWidth > 45 Then
            ws.Columns(i).ColumnWidth = 45
        End If
    Next i

    Exit Sub

EH:
    Err.Raise Err.Number, , Err.Description
End Sub

Public Function SICOT_10_ExportarActual(ByVal prefijo As String, _
                                        ByVal tipo As String) As Boolean
    On Error GoTo EH

    SICOT_10_SincronizarPendientesDesdeDetalle

    Dim sql As String

    Select Case tipo
        Case "NUEVO"
            sql = SICOT_10_SQLNuevos(False)

        Case "PRECIO"
            sql = SICOT_10_SQLPrecios(False)

        Case "CODIGO"
            sql = SICOT_10_SQLCodigos(False)

        Case "COMPRA"
            sql = SICOT_10_SQLComprasDetalleExcel()

        Case "ELABORADO"
            sql = SICOT_10_SQLElaborados()
    End Select

    Dim carpeta As String
    carpeta = SICOT_10_RutaReportesHoy()

    Dim archivo As String
    archivo = carpeta & "\" & prefijo & "_" & _
              Format(Now(), "yyyymmdd_hhnnss") & ".xlsx"

    If Not SICOT_10_ExportarSQLDirecto(sql, archivo) Then
        Err.Raise vbObjectError + 810, , _
                  "No se pudo generar el archivo Excel."
    End If

    MsgBox "Reporte exportado correctamente:" & vbCrLf & vbCrLf & _
           archivo, vbInformation, "SICOT"

    SICOT_10_ExportarActual = True
    Exit Function

EH:
    MsgBox "No fue posible exportar el reporte." & vbCrLf & _
           "Error " & Err.Number & ": " & Err.Description, _
           vbCritical, "SICOT"
End Function

Private Sub SICOT_10_FormatearExcel(ByVal archivo As String)
    On Error GoTo SALIR

    Dim xl As Object
    Dim wb As Object
    Dim ws As Object
    Dim c As Object

    Set xl = CreateObject("Excel.Application")
    Set wb = xl.Workbooks.Open(archivo)
    Set ws = wb.Worksheets(1)

    ws.Rows(1).Font.Bold = True
    ws.Rows(1).AutoFilter
    ws.Cells.EntireColumn.AutoFit

    For Each c In ws.UsedRange.Columns
        If c.ColumnWidth > 45 Then c.ColumnWidth = 45
    Next c

    ' Codigos como texto
    Dim i As Long
    Dim titulo As String

    For i = 1 To ws.UsedRange.Columns.Count
        titulo = UCase$(Trim$(CStr(ws.Cells(1, i).Value)))

        If InStr(1, titulo, "CODIGO", vbTextCompare) > 0 Then
            ws.Columns(i).NumberFormat = "@"
        End If

        If InStr(1, titulo, "COSTO", vbTextCompare) > 0 Or _
           InStr(1, titulo, "TOTAL", vbTextCompare) > 0 Or _
           InStr(1, titulo, "P.V.", vbTextCompare) > 0 Or _
           InStr(1, titulo, "DIFERENCIA", vbTextCompare) > 0 Then

            ws.Columns(i).NumberFormat = "$#,##0.00;-$#,##0.00"
        End If
    Next i

    wb.Save
    wb.Close True
    xl.Quit

SALIR:
    On Error Resume Next
    If Not wb Is Nothing Then wb.Close True
    If Not xl Is Nothing Then xl.Quit

    Set ws = Nothing
    Set wb = Nothing
    Set xl = Nothing
End Sub

' ==============================================================================
' CARPETA REPORTES SICOT
' ==============================================================================
Private Sub SICOT_10_AsegurarCarpetaReportes()
    Dim r As String
    r = SICOT_10_RutaReportesHoy()
End Sub

Public Function SICOT_10_RutaReportesHoy() As String

    Dim base As String
    Dim anio As String
    Dim mes As String
    Dim dia As String

    base = CurrentProject.Path & "\REPORTES SICOT"

    anio = Format(Date, "yyyy")
    mes = Format(Date, "mm") & "-" & SICOT_10_NombreMes(Month(Date))
    dia = Format(Date, "yyyy-mm-dd")

    SICOT_10_CrearCarpetaSiNoExiste base
    SICOT_10_CrearCarpetaSiNoExiste base & "\" & anio
    SICOT_10_CrearCarpetaSiNoExiste base & "\" & anio & "\" & mes
    SICOT_10_CrearCarpetaSiNoExiste base & "\" & anio & "\" & mes & "\" & dia

    SICOT_10_RutaReportesHoy = _
        base & "\" & anio & "\" & mes & "\" & dia
End Function

Private Sub SICOT_10_CrearCarpetaSiNoExiste(ByVal ruta As String)
    If Len(Dir(ruta, vbDirectory)) = 0 Then MkDir ruta
End Sub

Private Function SICOT_10_NombreMes(ByVal n As Integer) As String
    Select Case n
        Case 1: SICOT_10_NombreMes = "ENERO"
        Case 2: SICOT_10_NombreMes = "FEBRERO"
        Case 3: SICOT_10_NombreMes = "MARZO"
        Case 4: SICOT_10_NombreMes = "ABRIL"
        Case 5: SICOT_10_NombreMes = "MAYO"
        Case 6: SICOT_10_NombreMes = "JUNIO"
        Case 7: SICOT_10_NombreMes = "JULIO"
        Case 8: SICOT_10_NombreMes = "AGOSTO"
        Case 9: SICOT_10_NombreMes = "SEPTIEMBRE"
        Case 10: SICOT_10_NombreMes = "OCTUBRE"
        Case 11: SICOT_10_NombreMes = "NOVIEMBRE"
        Case 12: SICOT_10_NombreMes = "DICIEMBRE"
    End Select
End Function

Public Function SICOT_10_AbrirCarpetaReportes() As Boolean
    On Error GoTo EH

    Dim ruta As String
    ruta = SICOT_10_RutaReportesHoy()

    Shell "explorer.exe """ & ruta & """", vbNormalFocus

    SICOT_10_AbrirCarpetaReportes = True
    Exit Function

EH:
    MsgBox Err.Description, vbExclamation, "SICOT"
End Function

' ==============================================================================
' CIERRES
' ==============================================================================
Public Function SICOT_10_CerrarReporteActual() As Boolean
    On Error Resume Next

    DoCmd.Close acForm, Screen.ActiveForm.Name, acSaveNo

    SICOT_10_CerrarReporteActual = True
End Function

Public Function SICOT_10_RegresarPrincipal() As Boolean
    On Error Resume Next

    SICOT_10_CerrarSiCargado F_NUEVOS
    SICOT_10_CerrarSiCargado F_PRECIOS
    SICOT_10_CerrarSiCargado F_CODIGOS
    SICOT_10_CerrarSiCargado F_COMPRAS
    SICOT_10_CerrarSiCargado F_ELAB

    If Not SICOT_10_FormCargado("frmSICOT_MenuPrincipal") Then
        If SICOT_10_ExisteFormulario("frmSICOT_MenuPrincipal") Then
            DoCmd.OpenForm "frmSICOT_MenuPrincipal", acNormal
        End If
    End If

    SICOT_10_RegresarPrincipal = True
End Function

Private Sub SICOT_10_CerrarSiCargado(ByVal nombreForm As String)
    On Error Resume Next
    If SICOT_10_FormCargado(nombreForm) Then
        DoCmd.Close acForm, nombreForm, acSaveNo
    End If
End Sub

' ==============================================================================
' CONTADORES
' ==============================================================================
Private Function SICOT_10_TotalElaborados() As Long
    On Error Resume Next

    SICOT_10_TotalElaborados = _
        DCount("*", "SICOT_NUEVOS_PRODUCTOS", "Estado='ELABORADO'") + _
        DCount("*", "SICOT_CAMBIOS_PRECIO", "Estado='ELABORADO'") + _
        DCount("*", "SICOT_CAMBIOS_CODIGO", "Estado='ELABORADO'") + _
        DCount("*", "SICOT_TICKETS", "EstadoRegistroOdoo='ELABORADO'")
End Function

' ==============================================================================
' HELPERS VISUALES
' ==============================================================================
Private Sub SICOT_10_Box(ByVal frm As Form, _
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

Private Sub SICOT_10_Label(ByVal frm As Form, _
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

Private Sub SICOT_10_Text(ByVal frm As Form, _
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

Private Sub SICOT_10_Button(ByVal frm As Form, _
                            ByVal nombre As String, _
                            ByVal texto As String, _
                            ByVal L As Long, ByVal T As Long, _
                            ByVal W As Long, ByVal H As Long, _
                            ByVal fondo As Long, _
                            ByVal colorTexto As Long, _
                            ByVal evento As String)

    SICOT_10_Box frm, "bg_" & nombre, L, T, W, H, fondo, fondo

    SICOT_10_Label frm, "tx_" & nombre, texto, _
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

Private Sub SICOT_10_GuardarRenombrar(ByVal frm As Form, _
                                      ByVal nombreFinal As String)

    DoCmd.Save acForm, frm.Name

    Dim tmp As String
    tmp = frm.Name

    DoCmd.Close acForm, tmp, acSaveYes
    DoCmd.Rename nombreFinal, acForm, tmp
End Sub

Private Function SICOT_10_TipoReporteFormulario(ByVal frm As Form) As String

    Select Case frm.Name
        Case F_NUEVOS
            SICOT_10_TipoReporteFormulario = "NUEVO"

        Case F_PRECIOS
            SICOT_10_TipoReporteFormulario = "PRECIO"

        Case F_CODIGOS
            SICOT_10_TipoReporteFormulario = "CODIGO"

        Case F_COMPRAS
            SICOT_10_TipoReporteFormulario = "COMPRA"

        Case F_ELAB
            SICOT_10_TipoReporteFormulario = "ELABORADO"

        Case Else
            SICOT_10_TipoReporteFormulario = ""
    End Select
End Function

' ==============================================================================
' HELPERS OBJETOS
' ==============================================================================
Private Sub SICOT_10_EliminarFormulario(ByVal nombre As String)
    On Error Resume Next
    DoCmd.Close acForm, nombre, acSaveNo
    If SICOT_10_ExisteFormulario(nombre) Then
        DoCmd.DeleteObject acForm, nombre
    End If
    On Error GoTo 0
End Sub

Private Function SICOT_10_ExisteFormulario(ByVal nombre As String) As Boolean
    On Error GoTo NO

    Dim ao As AccessObject
    For Each ao In CurrentProject.AllForms
        If StrComp(ao.Name, nombre, vbTextCompare) = 0 Then
            SICOT_10_ExisteFormulario = True
            Exit Function
        End If
    Next ao

NO:
End Function

Private Function SICOT_10_FormCargado(ByVal nombre As String) As Boolean
    On Error GoTo NO

    SICOT_10_FormCargado = CurrentProject.AllForms(nombre).IsLoaded
    Exit Function

NO:
    SICOT_10_FormCargado = False
End Function