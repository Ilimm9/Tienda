# Inventario de controles por formulario (generado de los .txt exportados)

Columnas: tipo | nombre | caption | eventos/origen. Se omiten Label/Rectangle/Line sin eventos.

## frmSICOT_CajaSurtida

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - Distribucion de Caja Surtida | OnLoad="=SICOT_07_RefrescarCajaSurtida()" |
| CommandButton | cmdCerrarS |  | OnClick="=SICOT_07_CerrarCajaSurtida()" |
| TextBox | txtFamilia |  |  |
| TextBox | txtPiezasEsperadas |  |  |
| TextBox | txtPiezasDistribuidas |  |  |
| TextBox | txtPiezasPendientes |  |  |
| TextBox | txtCostoPiezaCaja |  |  |
| TextBox | txtImporteCaja |  |  |
| TextBox | txtImporteDistribuido |  |  |
| TextBox | txtImportePendiente |  |  |
| TextBox | txtPrecioFamilia |  |  |
| Subform | subVariantes |  | SourceObject="Form.frmSICOT_CajaSurtida_Lista" |
| TextBox | txtNuevaVariante |  |  |
| TextBox | txtNuevoCodigoSurtida |  |  |
| TextBox | txtCostoFamiliaOdoo |  |  |
| TextBox | txtCostoNuevoFamilia |  |  |
| TextBox | txtPrecioSugeridoNueva |  |  |
| CommandButton | cmdNuevaVar |  | OnClick="=SICOT_07_AgregarNuevaVarianteSurtida()" |
| CommandButton | cmdRegistrarS |  | OnClick="=SICOT_07_RegistrarCajaSurtida()" |

## frmSICOT_CajaSurtida_Lista

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | Variantes Caja Surtida | RecordSource="SELECT * FROM SICOT_TMP_CAJA_SURTIDA ORDER BY EsNuevo, NombreCompleto; " |
| TextBox | txtIdTmp |  | ControlSource="IdTmp" |
| TextBox | txtNombreVar |  | ControlSource="NombreCompleto" |
| TextBox | txtCodigoVar |  | ControlSource="CodigoBarras" |
| TextBox | txtPiezasVar |  | ControlSource="Piezas"<br>AfterUpdate="=SICOT_07_GuardarPiezasSurtida()" |
| TextBox | txtPrecioVentaVar |  | ControlSource="=IIf([EsNuevo],[PrecioVentaSugerido],[PrecioVentaOdoo])" |
| TextBox | txtCostoOdooVar |  | ControlSource="CosteOdoo" |
| TextBox | txtCostoNuevoVar |  | ControlSource="CostoNuevo" |
| TextBox | txtImporteVar |  | ControlSource="ImporteAsignado" |
| TextBox | txtEstadoVar |  | ControlSource="EstadoCosto" |

## frmSICOT_CapturaTicket

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - Captura de Ticket | OnLoad="=SICOT_07_AlCargar()" |
| CommandButton | cmdGuardarAvance |  | OnClick="=SICOT_07_GuardarAvance()" |
| CommandButton | cmdNuevoTicket |  | OnClick="=SICOT_07_NuevoTicket()" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_07_Regresar()" |
| TextBox | txtFolio |  |  |
| TextBox | txtFecha |  |  |
| ComboBox | cboProveedor |  | RowSource="SELECT DISTINCT CategoriaPuntoVenta FROM SICOT_PRODUCTOS_ODOO WHERE CategoriaPun"<br>AfterUpdate="=SICOT_07_EncabezadoActualizado()" |
| TextBox | txtTotalTicket |  | AfterUpdate="=SICOT_07_EncabezadoActualizado()" |
| TextBox | txtRutaComprobante |  |  |
| CommandButton | cmdAdjuntar |  | OnClick="=SICOT_07_AdjuntarComprobante()" |
| CommandButton | cmdVer |  | OnClick="=SICOT_07_VerComprobante()" |
| CommandButton | cmdCodigo |  | OnClick="=SICOT_07_CambiarModo(\"CODIGO\")" |
| CommandButton | cmdNombre |  | OnClick="=SICOT_07_CambiarModo(\"NOMBRE\")" |
| CommandButton | cmdNuevo |  | OnClick="=SICOT_07_CambiarModo(\"NUEVO\")" |
| TextBox | txtBuscarProducto |  | AfterUpdate="=SICOT_07_BuscarProducto()" |
| CommandButton | cmdBuscar |  | OnClick="=SICOT_07_BuscarProducto()" |
| ListBox | lstResultados |  | OnDblClick="=SICOT_07_SeleccionarResultado()"<br>OnClick="=SICOT_07_SeleccionarResultado()" |
| TextBox | txtCodigoProducto |  |  |
| TextBox | txtNombreProducto |  |  |
| CheckBox | chkCambioCodigo |  | AfterUpdate="=SICOT_07_ToggleCambioCodigo()" |
| TextBox | txtNuevoCodigo |  |  |
| TextBox | txtCantidad |  | AfterUpdate="=SICOT_07_RecalcularLinea()" |
| ComboBox | cboPresentacion |  | RowSource="SELECT IdPresentacion, Presentacion, PiezasPorPresentacion FROM SICOT_PRESENTACI"<br>AfterUpdate="=SICOT_07_RecalcularLinea()" |
| TextBox | txtTotalPiezas |  |  |
| TextBox | txtImporteBase |  | AfterUpdate="=SICOT_07_RecalcularLinea()" |
| CheckBox | chkIEPS |  | AfterUpdate="=SICOT_07_RecalcularLinea()" |
| TextBox | txtImporteConIEPS |  |  |
| CheckBox | chkBonificacion |  | AfterUpdate="=SICOT_07_ToggleBonificacion()" |
| CheckBox | chkCajaSurtida |  | AfterUpdate="=SICOT_07_ToggleCajaSurtida()" |
| CommandButton | cmdDistribuirSurtida |  | OnClick="=SICOT_07_AbrirCajaSurtida()" |
| TextBox | txtPrecioVentaOdoo |  |  |
| TextBox | txtCostoPresentacion |  |  |
| TextBox | txtCostoPieza |  |  |
| TextBox | txtCompOdoo |  |  |
| TextBox | txtDiferenciaCosto |  |  |
| CommandButton | cmdAgregar |  | OnClick="=SICOT_07_AgregarOModificarLinea()" |
| TextBox | txtNuevoNombre |  | AfterUpdate="=SICOT_07_ArmarNombreNuevo()" |
| TextBox | txtNuevoSabor |  | AfterUpdate="=SICOT_07_ArmarNombreNuevo()" |
| TextBox | txtNuevoContenido |  | AfterUpdate="=SICOT_07_ArmarNombreNuevo()" |
| TextBox | txtPrecioSugerido |  |  |
| TextBox | txtCodigoNuevoProducto |  | AfterUpdate="=SICOT_07_ArmarNombreNuevo()" |
| TextBox | txtNombreCompletoNuevo |  |  |
| ListBox | lstDetalle |  | OnDblClick="=SICOT_07_EditarLinea()" |
| CommandButton | cmdEditarLinea |  | OnClick="=SICOT_07_EditarLinea()" |
| CommandButton | cmdEliminarLinea |  | OnClick="=SICOT_07_EliminarLinea()" |
| TextBox | txtResumenProductos |  |  |
| TextBox | txtResumenCapturado |  |  |
| TextBox | txtResumenDiferencia |  |  |
| CommandButton | cmdFinalizar |  | OnClick="=SICOT_07_FinalizarTicket()" |
| TextBox | txtIdTicket |  |  |
| TextBox | txtIdDetalle |  |  |
| TextBox | txtIdProductoOdoo |  |  |
| TextBox | txtModo |  |  |
| TextBox | txtCosteOdoo |  |  |

## frmSICOT_CargarOdoo

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - Cargar Base de Odoo | OnLoad="=SICOT_04_AlCargar()" |
| CommandButton | cmdSeleccionar |  | OnClick="=SICOT_04_SeleccionarArchivo()" |
| CommandButton | cmdHistorial |  | OnClick="=SICOT_04_AbrirHistorial()" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_04_Regresar()" |
| TextBox | txtEstado |  |  |
| TextBox | txtFecha |  |  |
| TextBox | txtRegistros |  |  |
| TextBox | txtProveedores |  |  |
| TextBox | txtRutaArchivo |  |  |
| CommandButton | cmdCargar |  | OnClick="=SICOT_04_CargarArchivo()" |
| TextBox | txtTipoReporte |  |  |
| TextBox | txtRegsImport |  |  |
| TextBox | txtRegsOmit |  |  |
| TextBox | txtProvDetect |  |  |
| TextBox | txtCampoCodigo |  |  |
| TextBox | txtCampoNombre |  |  |
| TextBox | txtCampoVariantes |  |  |
| TextBox | txtCampoPrecio |  |  |
| TextBox | txtCampoCoste |  |  |
| TextBox | txtCampoProveedor |  |  |

## frmSICOT_Configuracion

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - Configuracion del Sistema | OnLoad="=SICOT_12_AlCargar()" |
| CommandButton | cmdGuardar |  | OnClick="=SICOT_12_Guardar()" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_12_Regresar()" |
| TextBox | txtSucursal |  |  |
| TextBox | txtVersion |  |  |
| TextBox | txtUsuarioActual |  |  |
| TextBox | txtRolActual |  |  |
| TextBox | txtUmbral |  |  |
| TextBox | txtIEPS |  |  |
| TextBox | txtRutaReportes |  |  |
| CommandButton | cmdAbrirReportes |  | OnClick="=SICOT_12_AbrirCarpetaReportes()" |
| CommandButton | cmdRutaDefault |  | OnClick="=SICOT_12_RutaPredeterminada()" |
| TextBox | txtRutaTickets |  |  |
| CommandButton | cmdSeleccionarTickets |  | OnClick="=SICOT_12_SeleccionarRutaTickets()" |
| CommandButton | cmdAbrirTickets |  | OnClick="=SICOT_12_AbrirCarpetaTickets()" |
| CommandButton | cmdTicketsDefault |  | OnClick="=SICOT_12_RutaTicketsPredeterminada()" |
| TextBox | txtEstadoOdoo |  |  |
| TextBox | txtFechaOdoo |  |  |
| TextBox | txtRequiereOdoo |  |  |
| CommandButton | cmdReiniciarSistema |  | OnClick="=SICOT_12_ReiniciarSistema()" |

## frmSICOT_EstadoOdoo

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - Estado de Actualizacion Odoo | OnLoad="=SICOT_06_AlCargar()" |
| CommandButton | cmdHistorial |  | OnClick="=SICOT_06_AbrirHistorial()" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_06_Regresar()" |
| CommandButton | cmdCargarAhora |  | OnClick="=SICOT_06_IrACargarOdoo()" |
| TextBox | txtUltimaCarga |  |  |
| TextBox | txtRegistros |  |  |
| TextBox | txtRequiere |  |  |
| TextBox | txtIdCarga |  |  |
| TextBox | txtMotivo |  |  |
| TextBox | txtFechaSolicitud |  |  |

## frmSICOT_HistorialCargasOdoo

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - Historial de Cargas Odoo | OnLoad="=SICOT_05_AlCargar()" |
| CommandButton | cmdExportar |  | OnClick="=SICOT_05_ExportarHistorial()" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_05_Regresar()" |
| TextBox | txtTotalCargas |  |  |
| TextBox | txtCargaVigente |  |  |
| TextBox | txtRegistrosVigentes |  |  |
| TextBox | txtFechaUltimaCarga |  |  |
| ListBox | lstCargas |  | OnDblClick="=SICOT_05_SeleccionarCarga()"<br>OnClick="=SICOT_05_SeleccionarCarga()" |
| TextBox | txtFechaCarga |  |  |
| TextBox | txtArchivo |  |  |
| TextBox | txtTipoReporte |  |  |
| TextBox | txtRegistros |  |  |
| TextBox | txtUsuario |  |  |
| TextBox | txtEstado |  |  |

## frmSICOT_HistorialTicket_Detalle

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - Detalle del Ticket |  |
| CommandButton | cmdCerrarD |  | OnClick="=SICOT_09_CerrarDetalle()" |
| TextBox | txtIdTicketD |  |  |
| TextBox | txtFolioD |  |  |
| TextBox | txtFechaD |  |  |
| TextBox | txtProveedorD |  |  |
| TextBox | txtProductosD |  |  |
| TextBox | txtTotalD |  |  |
| TextBox | txtFinalD |  |  |
| TextBox | txtComprobanteD |  |  |
| CommandButton | cmdVerCompD |  | OnClick="=SICOT_09_VerComprobanteDetalle()" |
| CommandButton | cmdExportarDetalle |  | OnClick="=SICOT_09_ExportarDetalleExcel()" |
| Subform | subProductosD |  | SourceObject="Form.frmSICOT_HistorialTicket_Productos"<br>LinkChildFields="IdTicket"<br>LinkMasterFields="txtIdTicketD" |

## frmSICOT_HistorialTicket_Productos

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - Productos del Ticket Historico | RecordSource="SELECT IdDetalle, IdTicket, NombreCompleto, IIf([TipoBusqueda]='SURTIDA',[TotalP" |
| TextBox | txtProdD |  | ControlSource="NombreCompleto" |
| TextBox | txtCantD |  | ControlSource="CantidadVista" |
| TextBox | txtPresD |  | ControlSource="PresentacionVista" |
| TextBox | txtPiezasD |  | ControlSource="TotalPiezas" |
| TextBox | txtImporteD |  | ControlSource="ImporteConIEPS" |
| TextBox | txtCostoPresD |  | ControlSource="CostoPorPresentacion" |
| TextBox | txtCostoD |  | ControlSource="CostoPorPieza" |
| TextBox | txtOdooD |  | ControlSource="CosteOdoo" |
| TextBox | txtTipoD |  | ControlSource="=IIf([EsNuevoProducto],'NUEVO PRODUCTO',IIf([CambioCodigoBarras],'CAMBIO CODIGO'" |

## frmSICOT_HistorialTickets

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - Historial de Tickets | OnLoad="=SICOT_09_AlCargar()" |
| CommandButton | cmdExportar |  | OnClick="=SICOT_09_ExportarExcel()" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_09_Regresar()" |
| TextBox | txtTickets |  |  |
| TextBox | txtImporte |  |  |
| TextBox | txtProductos |  |  |
| TextBox | txtUltimo |  |  |
| TextBox | txtBuscar |  | AfterUpdate="=SICOT_09_AplicarFiltro()" |
| CommandButton | cmdBuscar |  | OnClick="=SICOT_09_AplicarFiltro()" |
| CommandButton | cmdLimpiar |  | OnClick="=SICOT_09_LimpiarFiltro()" |
| Subform | subHistorial |  | SourceObject="Form.frmSICOT_HistorialTickets_Lista" |
| TextBox | txtIdSeleccionado |  |  |
| TextBox | txtFolio |  |  |
| TextBox | txtProveedor |  |  |
| TextBox | txtTotal |  |  |
| TextBox | txtProdSel |  |  |
| TextBox | txtFinal |  |  |
| TextBox | txtComprobante |  |  |
| CommandButton | cmdVer |  | OnClick="=SICOT_09_VerComprobante()" |
| CommandButton | cmdDetalle |  | OnClick="=SICOT_09_AbrirDetalleSeleccionado()" |
| CommandButton | cmdEliminarAdmin | ELIMINAR TICKET DE PRUEBA | OnClick="=SICOT_09_EliminarTicketAdministrador()" |

## frmSICOT_HistorialTickets_Lista

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - Historial Tickets Lista | RecordSource="SELECT IdTicket, FechaCaptura, FolioSistema, Proveedor, TotalProductos, ImporteT" |
| TextBox | txtIdHist |  | ControlSource="IdTicket" |
| TextBox | txtFechaL |  | ControlSource="FechaCaptura"<br>OnDblClick="=SICOT_09_AbrirDetalleFila([txtIdHist])"<br>OnClick="=SICOT_09_Seleccionar([txtIdHist])" |
| TextBox | txtFolioL |  | ControlSource="FolioSistema"<br>OnDblClick="=SICOT_09_AbrirDetalleFila([txtIdHist])"<br>OnClick="=SICOT_09_Seleccionar([txtIdHist])" |
| TextBox | txtProveedorL |  | ControlSource="Proveedor"<br>OnDblClick="=SICOT_09_AbrirDetalleFila([txtIdHist])"<br>OnClick="=SICOT_09_Seleccionar([txtIdHist])" |
| TextBox | txtProductosL |  | ControlSource="TotalProductos"<br>OnDblClick="=SICOT_09_AbrirDetalleFila([txtIdHist])"<br>OnClick="=SICOT_09_Seleccionar([txtIdHist])" |
| TextBox | txtTotalL |  | ControlSource="ImporteTotalTicket"<br>OnDblClick="=SICOT_09_AbrirDetalleFila([txtIdHist])"<br>OnClick="=SICOT_09_Seleccionar([txtIdHist])" |
| TextBox | txtCapturadoL |  | ControlSource="ImporteCapturadoConIEPS"<br>OnDblClick="=SICOT_09_AbrirDetalleFila([txtIdHist])"<br>OnClick="=SICOT_09_Seleccionar([txtIdHist])" |
| TextBox | txtFinalizadoL |  | ControlSource="FechaFinalizacion"<br>OnDblClick="=SICOT_09_AbrirDetalleFila([txtIdHist])"<br>OnClick="=SICOT_09_Seleccionar([txtIdHist])" |

## frmSICOT_Login

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - Iniciar Sesion | OnLoad="=SICOT_13_LoginAlCargar()" |
| TextBox | txtUsuario |  |  |
| TextBox | txtClave |  |  |
| CommandButton | cmdEntrar |  | OnClick="=SICOT_11_IniciarSesion()" |
| CommandButton | cmdCancelar |  | OnClick="=SICOT_11_CancelarLogin()" |

## frmSICOT_MenuPrincipal

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - Sistema de Captura de Tickets y Control de Compras | OnLoad="=SICOT_13_MenuAlCargar()" |
| CommandButton | cmdCerrarSesion | Cerrar Sesion | OnClick="=SICOT_11_MenuAccion(\"CERRAR\")" |
| CommandButton | cmdCapturar |  | OnClick="=SICOT_11_MenuAccion(\"CAPTURAR\")" |
| CommandButton | cmdEnCaptura |  | OnClick="=SICOT_11_MenuAccion(\"ENCAPTURA\")" |
| CommandButton | cmdHistorial |  | OnClick="=SICOT_11_MenuAccion(\"HISTORIAL\")" |
| CommandButton | cmdPresentaciones |  | OnClick="=SICOT_11_MenuAccion(\"PRESENTACIONES\")" |
| CommandButton | cmdCargarOdoo |  | OnClick="=SICOT_11_MenuAccion(\"CARGARODOO\")" |
| CommandButton | cmdHistCargas |  | OnClick="=SICOT_11_MenuAccion(\"HISTCARGAS\")" |
| CommandButton | cmdEstadoOdoo |  | OnClick="=SICOT_11_MenuAccion(\"ESTADOODOO\")" |
| CommandButton | cmdNuevos |  | OnClick="=SICOT_11_MenuAccion(\"NUEVOS\")" |
| CommandButton | cmdPrecio |  | OnClick="=SICOT_11_MenuAccion(\"PRECIO\")" |
| CommandButton | cmdCodigo |  | OnClick="=SICOT_11_MenuAccion(\"CODIGO\")" |
| CommandButton | cmdComprasPend |  | OnClick="=SICOT_11_MenuAccion(\"COMPRASPEND\")" |
| CommandButton | cmdElaborados |  | OnClick="=SICOT_11_MenuAccion(\"ELABORADOS\")" |
| CommandButton | cmdUsuarios |  | OnClick="=SICOT_11_MenuAccion(\"USUARIOS\")" |
| CommandButton | cmdConfiguracion |  | OnClick="=SICOT_11_MenuAccion(\"CONFIG\")" |
| CommandButton | cmdIrCargar | Ir a Cargar Base de Odoo | OnClick="=SICOT_01_MenuAccion(\"CARGARODOO\")" |

## frmSICOT_Presentaciones

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - Catalogo de Presentaciones | OnLoad="=SICOT_03_AlCargar()" |
| CommandButton | cmdImportar |  | OnClick="=SICOT_03_ImportarExcel()" |
| CommandButton | cmdExportar |  | OnClick="=SICOT_03_ExportarExcel()" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_03_Regresar()" |
| TextBox | txtTotal |  |  |
| TextBox | txtActivas |  |  |
| TextBox | txtInactivas |  |  |
| TextBox | txtBuscar |  | AfterUpdate="=SICOT_03_Buscar()" |
| CommandButton | cmdLimpiarBusca |  | OnClick="=SICOT_03_LimpiarBusqueda()" |
| ListBox | lstPresentaciones |  | OnDblClick="=SICOT_03_SeleccionarPresentacion()"<br>OnClick="=SICOT_03_SeleccionarPresentacion()" |
| TextBox | txtIdPresentacion |  |  |
| TextBox | txtPresentacion |  | AfterUpdate="=SICOT_03_SiguienteCampo(\"txtPiezas\")" |
| TextBox | txtPiezas |  | AfterUpdate="=SICOT_03_Guardar()" |
| CommandButton | cmdNuevo |  | OnClick="=SICOT_03_Nueva()" |
| CommandButton | cmdGuardar |  | OnClick="=SICOT_03_Guardar()" |
| CommandButton | cmdEliminar |  | OnClick="=SICOT_03_EliminarOInactivar()" |
| CommandButton | cmdReactivar |  | OnClick="=SICOT_03_Reactivar()" |

## frmSICOT_RepCambiosCodigo

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - CAMBIO DE CODIGO | OnLoad="=SICOT_10_AlCargarReporteTipo('CODIGO')" |
| CommandButton | cmdExportarTodos |  | OnClick="=SICOT_10_ExportarTodosReportes()" |
| CommandButton | cmdExportar |  | OnClick="=SICOT_10_ExportarActual('CAMBIO_CODIGO','CODIGO')" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_10_CerrarReporteActual()" |
| TextBox | txtBuscar |  |  |
| CommandButton | cmdBuscar |  | OnClick="=SICOT_10_FiltrarActual()" |
| CommandButton | cmdLimpiar |  | OnClick="=SICOT_10_LimpiarFiltroActual()" |
| TextBox | txtContador |  |  |
| ListBox | lstReporte |  | RowSource="SICOT_Q_10_CODIGOS"<br>OnDblClick="=SICOT_10_MarcarSeleccionElaborado('CODIGO')" |
| CommandButton | cmdElaborado |  | OnClick="=SICOT_10_MarcarSeleccionElaborado('CODIGO')" |

## frmSICOT_RepCambiosPrecio

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - CAMBIO DE PRECIO | OnLoad="=SICOT_10_AlCargarReporteTipo('PRECIO')" |
| CommandButton | cmdExportarTodos |  | OnClick="=SICOT_10_ExportarTodosReportes()" |
| CommandButton | cmdExportar |  | OnClick="=SICOT_10_ExportarActual('CAMBIO_PRECIO','PRECIO')" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_10_CerrarReporteActual()" |
| TextBox | txtBuscar |  |  |
| CommandButton | cmdBuscar |  | OnClick="=SICOT_10_FiltrarActual()" |
| CommandButton | cmdLimpiar |  | OnClick="=SICOT_10_LimpiarFiltroActual()" |
| TextBox | txtContador |  |  |
| ListBox | lstReporte |  | RowSource="SICOT_Q_10_PRECIOS"<br>OnDblClick="=SICOT_10_MarcarSeleccionElaborado('PRECIO')" |
| CommandButton | cmdElaborado |  | OnClick="=SICOT_10_MarcarSeleccionElaborado('PRECIO')" |

## frmSICOT_RepComprasPendientes

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - COMPRAS PENDIENTES DE REGISTRAR | OnLoad="=SICOT_10_AlCargarReporteTipo('COMPRA')" |
| CommandButton | cmdExportarTodos |  | OnClick="=SICOT_10_ExportarTodosReportes()" |
| CommandButton | cmdExportar |  | OnClick="=SICOT_10_ExportarActual('COMPRAS_PENDIENTES','COMPRA')" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_10_CerrarReporteActual()" |
| TextBox | txtBuscar |  |  |
| CommandButton | cmdBuscar |  | OnClick="=SICOT_10_FiltrarActual()" |
| CommandButton | cmdLimpiar |  | OnClick="=SICOT_10_LimpiarFiltroActual()" |
| TextBox | txtContador |  |  |
| ListBox | lstReporte |  | RowSource="SICOT_Q_10_COMPRAS"<br>OnDblClick="=SICOT_10_MarcarSeleccionElaborado('COMPRA')" |
| CommandButton | cmdElaborado |  | OnClick="=SICOT_10_MarcarSeleccionElaborado('COMPRA')" |

## frmSICOT_RepElaborados

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - ELABORADOS / SEGUIMIENTO | OnLoad="=SICOT_10_AlCargarReporteTipo('ELABORADO')" |
| CommandButton | cmdExportarTodos |  | OnClick="=SICOT_10_ExportarTodosReportes()" |
| CommandButton | cmdExportar |  | OnClick="=SICOT_10_ExportarActual('ELABORADOS_SEGUIMIENTO','ELABORADO')" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_10_CerrarReporteActual()" |
| TextBox | txtBuscar |  |  |
| CommandButton | cmdBuscar |  | OnClick="=SICOT_10_FiltrarActual()" |
| CommandButton | cmdLimpiar |  | OnClick="=SICOT_10_LimpiarFiltroActual()" |
| TextBox | txtContador |  |  |
| ListBox | lstReporte |  | RowSource="SICOT_Q_10_ELABORADOS"<br>OnDblClick="=SICOT_10_MarcarSeleccionElaborado('ELABORADO')" |

## frmSICOT_RepNuevosProductos

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - NUEVOS PRODUCTOS | OnLoad="=SICOT_10_AlCargarReporteTipo('NUEVO')" |
| CommandButton | cmdExportarTodos |  | OnClick="=SICOT_10_ExportarTodosReportes()" |
| CommandButton | cmdExportar |  | OnClick="=SICOT_10_ExportarActual('NUEVOS_PRODUCTOS','NUEVO')" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_10_CerrarReporteActual()" |
| TextBox | txtBuscar |  |  |
| CommandButton | cmdBuscar |  | OnClick="=SICOT_10_FiltrarActual()" |
| CommandButton | cmdLimpiar |  | OnClick="=SICOT_10_LimpiarFiltroActual()" |
| TextBox | txtContador |  |  |
| ListBox | lstReporte |  | RowSource="SICOT_Q_10_NUEVOS"<br>OnDblClick="=SICOT_10_MarcarSeleccionElaborado('NUEVO')" |
| CommandButton | cmdElaborado |  | OnClick="=SICOT_10_MarcarSeleccionElaborado('NUEVO')" |

## frmSICOT_ReporteCodigos

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - CAMBIO DE CODIGO |  |
| CommandButton | cmdExportar |  | OnClick="=SICOT_10_ExportarActual('CAMBIO_CODIGO','CODIGO')" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_10_CerrarReporteActual()" |
| TextBox | txtBuscar |  |  |
| CommandButton | cmdBuscar |  | OnClick="=SICOT_10_FiltrarActual()" |
| CommandButton | cmdLimpiar |  | OnClick="=SICOT_10_LimpiarFiltroActual()" |
| ListBox | lstReporte |  | RowSource="SELECT C.IdDetalle AS ID, T.FolioSistema AS FOLIO, D.NombreCompleto AS PRODUCTO,"<br>OnDblClick="=SICOT_10_MarcarSeleccionElaborado('CODIGO')" |
| CommandButton | cmdElaborado |  | OnClick="=SICOT_10_MarcarSeleccionElaborado('CODIGO')" |
| TextBox | txtTipoReporte |  |  |
| TextBox | txtPrefijoExcel |  |  |

## frmSICOT_ReporteComprasPendientes

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - COMPRAS PENDIENTES DE REGISTRAR |  |
| CommandButton | cmdExportar |  | OnClick="=SICOT_10_ExportarActual('COMPRAS_PENDIENTES','COMPRA')" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_10_CerrarReporteActual()" |
| TextBox | txtBuscar |  |  |
| CommandButton | cmdBuscar |  | OnClick="=SICOT_10_FiltrarActual()" |
| CommandButton | cmdLimpiar |  | OnClick="=SICOT_10_LimpiarFiltroActual()" |
| ListBox | lstReporte |  | RowSource="SELECT T.IdTicket AS ID, T.FechaCaptura AS FECHA, T.FolioSistema AS FOLIO, T.Pro"<br>OnDblClick="=SICOT_10_MarcarSeleccionElaborado('COMPRA')" |
| CommandButton | cmdElaborado |  | OnClick="=SICOT_10_MarcarSeleccionElaborado('COMPRA')" |
| TextBox | txtTipoReporte |  |  |
| TextBox | txtPrefijoExcel |  |  |

## frmSICOT_ReporteElaborados

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - ELABORADOS / SEGUIMIENTO |  |
| CommandButton | cmdExportar |  | OnClick="=SICOT_10_ExportarActual('ELABORADOS_SEGUIMIENTO','ELABORADO')" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_10_CerrarReporteActual()" |
| TextBox | txtBuscar |  |  |
| CommandButton | cmdBuscar |  | OnClick="=SICOT_10_FiltrarActual()" |
| CommandButton | cmdLimpiar |  | OnClick="=SICOT_10_LimpiarFiltroActual()" |
| ListBox | lstReporte |  | RowSource="SELECT IdMovimiento AS ID, Tipo AS TIPO, Folio AS FOLIO, Descripcion AS DESCRIPC"<br>OnDblClick="=SICOT_10_MarcarSeleccionElaborado('ELABORADO')" |
| TextBox | txtTipoReporte |  |  |
| TextBox | txtPrefijoExcel |  |  |

## frmSICOT_ReporteNuevos

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - NUEVOS PRODUCTOS |  |
| CommandButton | cmdExportar |  | OnClick="=SICOT_10_ExportarActual('NUEVOS_PRODUCTOS','NUEVO')" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_10_CerrarReporteActual()" |
| TextBox | txtBuscar |  |  |
| CommandButton | cmdBuscar |  | OnClick="=SICOT_10_FiltrarActual()" |
| CommandButton | cmdLimpiar |  | OnClick="=SICOT_10_LimpiarFiltroActual()" |
| ListBox | lstReporte |  | RowSource="SELECT N.IdDetalle AS [ID],T.FolioSistema AS [FOLIO],D.NombreCompleto AS [PRODUC"<br>OnDblClick="=SICOT_10_MarcarSeleccionElaborado('NUEVO')" |
| CommandButton | cmdElaborado |  | OnClick="=SICOT_10_MarcarSeleccionElaborado('NUEVO')" |
| TextBox | txtTipoReporte |  |  |
| TextBox | txtPrefijoExcel |  |  |

## frmSICOT_ReportePrecios

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - CAMBIO DE PRECIO |  |
| CommandButton | cmdExportar |  | OnClick="=SICOT_10_ExportarActual('CAMBIO_PRECIO','PRECIO')" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_10_CerrarReporteActual()" |
| TextBox | txtBuscar |  |  |
| CommandButton | cmdBuscar |  | OnClick="=SICOT_10_FiltrarActual()" |
| CommandButton | cmdLimpiar |  | OnClick="=SICOT_10_LimpiarFiltroActual()" |
| ListBox | lstReporte |  | RowSource="SELECT C.IdDetalle AS [ID],T.FolioSistema AS [FOLIO],D.NombreCompleto AS [PRODUC"<br>OnDblClick="=SICOT_10_MarcarSeleccionElaborado('PRECIO')" |
| CommandButton | cmdElaborado |  | OnClick="=SICOT_10_MarcarSeleccionElaborado('PRECIO')" |
| TextBox | txtTipoReporte |  |  |
| TextBox | txtPrefijoExcel |  |  |

## frmSICOT_TicketsEnCaptura

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - Tickets en Captura | OnLoad="=SICOT_08_AlCargarV6()" |
| CommandButton | cmdExportar |  | OnClick="=SICOT_08_ExportarExcelV6()" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_08_RegresarV6()" |
| TextBox | txtPendientes |  |  |
| TextBox | txtImporteTotal |  |  |
| TextBox | txtTotalCapturado |  |  |
| TextBox | txtDiferenciaTotal |  |  |
| TextBox | txtBuscar |  | AfterUpdate="=SICOT_08_AplicarFiltroV6()" |
| CommandButton | cmdBuscar |  | OnClick="=SICOT_08_AplicarFiltroV6()" |
| CommandButton | cmdLimpiar |  | OnClick="=SICOT_08_LimpiarFiltroV6()" |
| Subform | subTickets |  | SourceObject="Form.frmSICOT_TicketsEnCaptura_Lista" |
| TextBox | txtFolio |  |  |
| TextBox | txtProveedor |  |  |
| TextBox | txtTotalTicket |  |  |
| TextBox | txtCapturado |  |  |
| TextBox | txtDiferencia |  |  |
| TextBox | txtProductos |  |  |
| TextBox | txtComprobante |  |  |
| CommandButton | cmdVer |  | OnClick="=SICOT_08_VerComprobanteV6()" |
| CommandButton | cmdContinuar |  | OnClick="=SICOT_08_ContinuarSeleccionadoV6()" |
| CommandButton | cmdEliminar |  | OnClick="=SICOT_08_EliminarTicketV6()" |
| TextBox | txtUltimaMod |  |  |
| TextBox | txtIdSeleccionado |  |  |

## frmSICOT_TicketsEnCaptura_Lista

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - Lista Tickets en Captura | RecordSource="SELECT IdTicket, FechaCaptura, FolioSistema, Proveedor, TotalProductos, ImporteT" |
| TextBox | txtIdTicketLista |  | ControlSource="IdTicket" |
| TextBox | txtFechaLista |  | ControlSource="FechaCaptura"<br>OnDblClick="=SICOT_08_ContinuarFilaV6([txtIdTicketLista])"<br>OnClick="=SICOT_08_SeleccionarFilaV6([txtIdTicketLista])" |
| TextBox | txtFolioLista |  | ControlSource="FolioSistema"<br>OnDblClick="=SICOT_08_ContinuarFilaV6([txtIdTicketLista])"<br>OnClick="=SICOT_08_SeleccionarFilaV6([txtIdTicketLista])" |
| TextBox | txtProveedorLista |  | ControlSource="Proveedor"<br>OnDblClick="=SICOT_08_ContinuarFilaV6([txtIdTicketLista])"<br>OnClick="=SICOT_08_SeleccionarFilaV6([txtIdTicketLista])" |
| TextBox | txtProductosLista |  | ControlSource="TotalProductos"<br>OnDblClick="=SICOT_08_ContinuarFilaV6([txtIdTicketLista])"<br>OnClick="=SICOT_08_SeleccionarFilaV6([txtIdTicketLista])" |
| TextBox | txtTotalLista |  | ControlSource="ImporteTotalTicket"<br>OnDblClick="=SICOT_08_ContinuarFilaV6([txtIdTicketLista])"<br>OnClick="=SICOT_08_SeleccionarFilaV6([txtIdTicketLista])" |
| TextBox | txtCaptLista |  | ControlSource="ImporteCapturadoConIEPS"<br>OnDblClick="=SICOT_08_ContinuarFilaV6([txtIdTicketLista])"<br>OnClick="=SICOT_08_SeleccionarFilaV6([txtIdTicketLista])" |
| TextBox | txtDifLista |  | ControlSource="DiferenciaTicket"<br>OnDblClick="=SICOT_08_ContinuarFilaV6([txtIdTicketLista])"<br>OnClick="=SICOT_08_SeleccionarFilaV6([txtIdTicketLista])" |
| TextBox | txtUltLista |  | ControlSource="FechaUltimaModificacion"<br>OnDblClick="=SICOT_08_ContinuarFilaV6([txtIdTicketLista])"<br>OnClick="=SICOT_08_SeleccionarFilaV6([txtIdTicketLista])" |

## frmSICOT_Usuarios

| Tipo | Nombre | Caption | Eventos / origen |
|---|---|---|---|
| Form |  | SICOT - Usuarios | OnLoad="=SICOT_11_UsuariosAlCargar()" |
| CommandButton | cmdRegresar |  | OnClick="=SICOT_11_CerrarUsuarios()" |
| ListBox | lstUsuarios |  | RowSource="SELECT IdUsuario, Usuario, Nombre, Rol, IIf([Activo]=True,'SI','NO') AS EstadoAc"<br>OnClick="=SICOT_11_SeleccionarUsuario()" |
| TextBox | txtUsuarioEdit |  |  |
| TextBox | txtNombreEdit |  |  |
| ComboBox | cboRol |  | RowSource="ADMINISTRADOR;CAPTURISTA" |
| TextBox | txtClaveEdit |  |  |
| CheckBox | chkActivo |  |  |
| TextBox | txtIdUsuario |  |  |
| CommandButton | cmdNuevo |  | OnClick="=SICOT_11_NuevoUsuario()" |
| CommandButton | cmdGuardar |  | OnClick="=SICOT_11_GuardarUsuario()" |
| CommandButton | cmdCambiarClave |  | OnClick="=SICOT_11_CambiarClaveSeleccionada()" |
