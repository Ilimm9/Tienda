Option Compare Database
Option Explicit

' ==========================================================
' EXPORTADOR DE VARIOS MÓDULOS DE ACCESS
' Exporta módulos estándar, clases, formularios y reportes
' como archivos de texto .bas / .cls / .frm / .rpt
'
' IMPORTANTE:
' En Access debe estar habilitado:
' Archivo > Opciones > Centro de confianza >
' Configuración del Centro de confianza >
' Configuración de macros >
' "Confiar en el acceso al modelo de objetos de proyectos de VBA"
' ==========================================================

Public Sub ExportarVariosModulos()

    Dim carpeta As String
    Dim componentes As Variant
    Dim i As Long

    ' ------------------------------------------------------
    ' CARPETA DE DESTINO
    ' Se crea dentro de la misma carpeta de la base actual.
    ' ------------------------------------------------------
    carpeta = CurrentProject.Path & "\MODULOS_EXPORTADOS\"

    If Dir(carpeta, vbDirectory) = "" Then
        MkDir carpeta
    End If

    ' ------------------------------------------------------
    ' MODULOS A EXPORTAR
    ' CAMBIA / AGREGA AQUÍ LOS NOMBRES QUE QUIERAS.
    ' ------------------------------------------------------
    componentes = Array( _
        "modSIFA_01_Menu", _
        "modSIFA_02_Disponibilidad", _
        "modSIFA_03_Facturacion", _
        "modSIFA_04_Reportes" _
    )

    On Error GoTo Err_Handler

    For i = LBound(componentes) To UBound(componentes)
        ExportarComponente CStr(componentes(i)), carpeta
    Next i

    MsgBox "Exportación terminada." & vbCrLf & vbCrLf & _
           "Carpeta:" & vbCrLf & carpeta, _
           vbInformation, "Exportador de módulos"

    Exit Sub

Err_Handler:
    MsgBox "Ocurrió un error:" & vbCrLf & _
           Err.Number & " - " & Err.Description, _
           vbCritical, "Exportar módulos"

End Sub


Private Sub ExportarComponente(ByVal nombreComponente As String, _
                               ByVal carpeta As String)

    Dim vbComp As Object
    Dim extension As String
    Dim archivo As String

    On Error GoTo NoEncontrado

    Set vbComp = Application.VBE.ActiveVBProject.VBComponents(nombreComponente)

    Select Case vbComp.Type

        Case 1      ' vbext_ct_StdModule
            extension = ".bas"

        Case 2      ' vbext_ct_ClassModule
            extension = ".cls"

        Case 3      ' vbext_ct_MSForm
            extension = ".frm"

        Case 100    ' vbext_ct_Document
            extension = ".cls"

        Case Else
            extension = ".txt"

    End Select

    archivo = carpeta & nombreComponente & extension

    ' Si ya existe, lo reemplaza.
    If Dir(archivo) <> "" Then
        Kill archivo
    End If

    vbComp.Export archivo

    Debug.Print "EXPORTADO: " & nombreComponente & " -> " & archivo

    Set vbComp = Nothing
    Exit Sub

NoEncontrado:
    Debug.Print "NO SE PUDO EXPORTAR: " & nombreComponente & _
                " | " & Err.Number & " - " & Err.Description
    Err.Clear
    Resume Next

End Sub


' ==========================================================
' OPCIONAL:
' EXPORTAR TODOS LOS MÓDULOS VBA DEL PROYECTO
' ==========================================================
Public Sub ExportarTodosLosModulos()

    Dim carpeta As String
    Dim vbComp As Object
    Dim extension As String
    Dim archivo As String

    carpeta = CurrentProject.Path & "\MODULOS_EXPORTADOS\"

    If Dir(carpeta, vbDirectory) = "" Then
        MkDir carpeta
    End If

    On Error GoTo Err_Handler

    For Each vbComp In Application.VBE.ActiveVBProject.VBComponents

        Select Case vbComp.Type

            Case 1
                extension = ".bas"

            Case 2
                extension = ".cls"

            Case 3
                extension = ".frm"

            Case 100
                extension = ".cls"

            Case Else
                extension = ".txt"

        End Select

        archivo = carpeta & vbComp.Name & extension

        If Dir(archivo) <> "" Then
            Kill archivo
        End If

        vbComp.Export archivo

    Next vbComp

    MsgBox "Todos los módulos fueron exportados a:" & vbCrLf & _
           carpeta, vbInformation, "Exportación terminada"

    Exit Sub

Err_Handler:
    MsgBox "Error " & Err.Number & ":" & vbCrLf & _
           Err.Description, vbCritical, "Exportar todos"

End Sub