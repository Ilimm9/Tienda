package main

import (
	"log"
	"net/http"
	"time"

	"tienda/backend/internal/application"
	bitacoraapplication "tienda/backend/internal/application/bitacora"
	cajaapplication "tienda/backend/internal/application/caja"
	compraapplication "tienda/backend/internal/application/compra"
	correoapplication "tienda/backend/internal/application/correo"
	cuentaapplication "tienda/backend/internal/application/cuenta"
	imagenapplication "tienda/backend/internal/application/imagen"
	inventarioapplication "tienda/backend/internal/application/inventario"
	negocioapplication "tienda/backend/internal/application/negocio"
	plataformaapplication "tienda/backend/internal/application/plataforma"
	precioapplication "tienda/backend/internal/application/precio"
	tableroapplication "tienda/backend/internal/application/tablero"
	ventaapplication "tienda/backend/internal/application/venta"
	"tienda/backend/internal/config"
	"tienda/backend/internal/database"
	bitacoradomain "tienda/backend/internal/domain/bitacora"
	negociodomain "tienda/backend/internal/domain/negocio"
	plataformadomain "tienda/backend/internal/domain/plataforma"
	"tienda/backend/internal/infrastructure"
	bitacorainfra "tienda/backend/internal/infrastructure/bitacora"
	cajainfra "tienda/backend/internal/infrastructure/caja"
	comprainfra "tienda/backend/internal/infrastructure/compra"
	correoinfra "tienda/backend/internal/infrastructure/correo"
	cuentainfra "tienda/backend/internal/infrastructure/cuenta"
	imageninfra "tienda/backend/internal/infrastructure/imagen"
	inventarioinfra "tienda/backend/internal/infrastructure/inventario"
	negocioinfra "tienda/backend/internal/infrastructure/negocio"
	plataformainfra "tienda/backend/internal/infrastructure/plataforma"
	precioinfra "tienda/backend/internal/infrastructure/precio"
	tableroinfra "tienda/backend/internal/infrastructure/tablero"
	ventainfra "tienda/backend/internal/infrastructure/venta"
	transporthttp "tienda/backend/internal/interfaces/http"
	bitacorahttp "tienda/backend/internal/interfaces/http/bitacora"
	cajahttp "tienda/backend/internal/interfaces/http/caja"
	comprahttp "tienda/backend/internal/interfaces/http/compra"
	cuentahttp "tienda/backend/internal/interfaces/http/cuenta"
	imagenhttp "tienda/backend/internal/interfaces/http/imagen"
	inventariohttp "tienda/backend/internal/interfaces/http/inventario"
	negociohttp "tienda/backend/internal/interfaces/http/negocio"
	plataformahttp "tienda/backend/internal/interfaces/http/plataforma"
	preciohttp "tienda/backend/internal/interfaces/http/precio"
	tablerohttp "tienda/backend/internal/interfaces/http/tablero"
	ventahttp "tienda/backend/internal/interfaces/http/venta"

	"github.com/gin-gonic/gin"
)

func main() {
	cfg, err := config.Load()
	if err != nil {
		log.Fatal(err)
	}
	db, err := database.Open(cfg.DatabaseURL)
	if err != nil {
		log.Fatal(err)
	}
	if err := database.Init(db); err != nil {
		log.Fatal(err)
	}
	cuentaRepo := cuentainfra.NewUserRepository(db)
	sessionRepo := cuentainfra.NewSessionRepository(db)
	verificationRepo := cuentainfra.NewVerificationRepository(db)
	sessionService := cuentaapplication.NewSessionService(sessionRepo, cuentaapplication.SessionConfig{
		Duration:              cfg.SessionDuration,
		RememberDuration:      cfg.RememberDuration,
		RememberIdleDuration:  cfg.RememberIdle,
		ActivityTouchInterval: cfg.SessionTouchInterval,
	})
	go func() {
		ticker := time.NewTicker(cfg.SessionCleanup)
		defer ticker.Stop()
		for range ticker.C {
			if err := sessionService.CleanupInactive(cfg.SessionRetention); err != nil {
				log.Printf("no fue posible depurar sesiones inactivas: %v", err)
			}
		}
	}()
	mailer, err := newMailer(cfg)
	if err != nil {
		log.Fatal(err)
	}
	verificationService := cuentaapplication.NewVerificationService(cuentaRepo, verificationRepo, mailer, cuentaapplication.VerificationConfig{
		HMACSecret: cfg.OTPHMACSecret, TTL: cfg.OTPTTL, MaxAttempts: cfg.OTPMaxAttempts,
		ResendWait: cfg.OTPResendWait, HourlySendMax: cfg.OTPHourlySendMax,
	})
	passwordResetHandler := cuentahttp.NewPasswordResetHandler(cuentaapplication.NewPasswordResetService(cuentaRepo, verificationRepo, mailer, cuentaapplication.PasswordResetConfig{
		HMACSecret: cfg.OTPHMACSecret, TTL: cfg.PasswordResetTTL, MaxAttempts: cfg.OTPMaxAttempts,
		ResendWait: cfg.OTPResendWait, HourlySendMax: cfg.OTPHourlySendMax,
	}))
	plataformaRepo := plataformainfra.NewRepository(db)
	plataformaService := plataformaapplication.NewService(plataformaRepo)
	go func() {
		ticker := time.NewTicker(24 * time.Hour)
		defer ticker.Stop()
		for range ticker.C {
			if err := plataformaService.LimpiarActividad(); err != nil {
				log.Printf("no fue posible depurar actividad de plataforma: %v", err)
			}
		}
	}()
	cuentaHandler := cuentahttp.NewAuthHandler(cuentaapplication.NewAuthService(cuentaRepo), sessionService, verificationService, cfg).WithPlatformRoles(plataformaService).WithPerfiles(cuentaapplication.NewPerfilService(cuentaRepo))
	productRepo := infrastructure.NewProductRepository(db)
	precioCheckClient := infrastructure.NewPrecioCheckClient(cfg.PrecioCheckBaseURL, cfg.PrecioCheckAPIKey)
	upcItemDBClient := infrastructure.NewUPCItemDBClient(cfg.UPCItemDBBaseURL)
	productLookup := infrastructure.NewFallbackProductLookup(precioCheckClient, upcItemDBClient)
	archivoService := newArchivos(cfg.R2, db)
	go limpiarArchivos(archivoService)
	catalogoImagenService := imagenapplication.NewCatalogoService(imageninfra.NewRepository(db), archivoService, plataformaRepo)
	imagenProductoService := imagenapplication.NewProductoService(catalogoImagenService, archivoService, productRepo)
	imagenPlataformaHandler := imagenhttp.NewPlataformaHandler(catalogoImagenService)
	imagenProductoHandler := imagenhttp.NewProductoHandler(imagenProductoService, archivoService)
	productService := application.NewProductService(productRepo, productLookup).ConImagenes(imagenProductoService, productRepo)
	negocioRepo := negocioinfra.NewNegocioRepository(db)
	negocioHandler := negociohttp.NewNegocioHandler(negocioapplication.NewNegocioService(negocioRepo).ConSembrador(infrastructure.NewCatalogSeeder(db)))
	sucursalRepo := negocioinfra.NewSucursalRepository(db)
	sucursalHandler := negociohttp.NewSucursalHandler(negocioapplication.NewSucursalService(sucursalRepo))
	contextoRepo := negocioinfra.NewContextoRepository(db)
	contextoService := negocioapplication.NewContextoService(contextoRepo)
	contextoHandler := negociohttp.NewContextoHandler(contextoService)
	vistaHandler := negociohttp.NewVistaHandler(negocioapplication.NewVistaService(negocioinfra.NewVistaRepository(db), contextoRepo))
	rolRepo := negocioinfra.NewRolRepository(db)
	rolService := negocioapplication.NewRolService(rolRepo)
	rolHandler := negociohttp.NewRolHandler(rolService)
	empleadoRepo := negocioinfra.NewEmpleadoRepository(db)
	empleadoService := negocioapplication.NewEmpleadoService(empleadoRepo)
	empleadoHandler := negociohttp.NewEmpleadoHandler(empleadoService)
	puestoHandler := negociohttp.NewPuestoHandler(negocioapplication.NewPuestoService(negocioinfra.NewPuestoRepository(db), empleadoService))
	invitacionRepo := negocioinfra.NewInvitacionRepository(db)
	invitacionHandler := negociohttp.NewInvitacionHandler(negocioapplication.NewInvitacionService(invitacionRepo, mailer, registroInvitacion{verificacion: verificationService}))
	asignacionRepo := negocioinfra.NewAsignacionRepository(db)
	asignacionHandler := negociohttp.NewAsignacionHandler(negocioapplication.NewAsignacionService(asignacionRepo))
	productHandler := transporthttp.NewProductHandler(productService, contextoService, rolService)
	compraRepo := comprainfra.NewRepository(db).ConAltaVariante(infrastructure.AltaVarianteCompra{Catalogo: productRepo})
	compraHandler := comprahttp.NewHandler(compraapplication.NewService(compraRepo).ConExportador(comprainfra.NewExcel()), contextoService).
		ConComprobantes(compraapplication.NewComprobanteService(compraRepo, archivoService))
	precioHandler := preciohttp.NewHandler(precioapplication.NewService(precioinfra.NewRepository(db), precioinfra.Excel{}), contextoService)
	ventaRepo := ventainfra.NewRepository(db)
	ventaHandler := ventahttp.NewHandler(ventaapplication.NewService(ventaRepo), contextoService, rolService)
	ventaReporteHandler := ventahttp.NewReporteHandler(ventaHandler, ventaapplication.NewReporteService(ventaRepo, ventainfra.Excel{}))
	cajaHandler := cajahttp.NewHandler(cajaapplication.NewService(cajainfra.NewRepository(db), cajainfra.Excel{}), contextoService, rolService)
	mermaHandler := inventariohttp.NewMermaHandler(inventarioapplication.NewMermaService(inventarioinfra.NewMermaRepository(db)), contextoService, rolService)
	tableroHandler := tablerohttp.NewHandler(tableroapplication.NewService(tableroinfra.NewRepository(db)), contextoService, rolService)
	bitacoraHandler := bitacorahttp.NewHandler(bitacoraapplication.NewService(bitacorainfra.NewRepository(db)), contextoService, rolService)
	plataformaHandler := plataformahttp.NewHandler(plataformaService)
	router := gin.Default()
	if err := router.SetTrustedProxies([]string{"127.0.0.1", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"}); err != nil {
		log.Fatal(err)
	}
	router.Use(transporthttp.CORSMiddleware(cfg.FrontendURL))
	router.Use(transporthttp.RequireTrustedOrigin(cfg.FrontendURL))
	router.GET("/api/v1/health", func(c *gin.Context) { c.JSON(http.StatusOK, gin.H{"estado": "ok"}) })
	auth := router.Group("/api/v1/auth")
	// El registro informa si un correo ya tiene cuenta; el límite por IP frena el sondeo masivo.
	auth.POST("/register", transporthttp.LimitarPorIP(10, time.Minute), cuentaHandler.Register)
	auth.POST("/login", cuentaHandler.Login)
	auth.POST("/verificar-correo", cuentaHandler.VerifyEmail)
	auth.POST("/reenviar-verificacion", cuentaHandler.ResendVerification)
	auth.POST("/solicitar-recuperacion", passwordResetHandler.Request)
	auth.POST("/restablecer-contrasena", passwordResetHandler.Reset)
	authProtected := auth.Group("")
	authProtected.Use(transporthttp.RequireAuth(sessionService, cfg.SessionCookieName()), transporthttp.RequireCSRF())
	authProtected.POST("/logout", cuentaHandler.Logout)
	authProtected.GET("/me", cuentaHandler.Me)
	negocios := router.Group("/api/v1/negocios")
	negocios.Use(transporthttp.RequireAuth(sessionService, cfg.SessionCookieName()), transporthttp.RequireCSRF())
	negocios.Use(plataformahttp.RejectPlatformAdmin(plataformaService))
	negocios.Use(plataformahttp.RegistrarActividadNegocio(plataformaService))
	negocios.GET("", negocioHandler.Listar)
	negocios.POST("", negocioHandler.Crear)
	negocios.GET("/:negocioId", negocioHandler.Obtener)
	negocios.PATCH("/:negocioId", negocioHandler.Actualizar)
	negocios.DELETE("/:negocioId", negocioHandler.Archivar)
	negocios.POST("/:negocioId/restaurar", negocioHandler.Restaurar)
	negocios.GET("/:negocioId/administracion/sucursales", sucursalHandler.Listar)
	negocios.POST("/:negocioId/administracion/sucursales", sucursalHandler.Crear)
	negocios.GET("/:negocioId/administracion/sucursales/:sucursalId", sucursalHandler.Obtener)
	negocios.PATCH("/:negocioId/administracion/sucursales/:sucursalId", sucursalHandler.Actualizar)
	negocios.DELETE("/:negocioId/administracion/sucursales/:sucursalId", sucursalHandler.Archivar)
	negocios.POST("/:negocioId/administracion/sucursales/:sucursalId/restaurar", sucursalHandler.Restaurar)
	negocios.GET("/:negocioId/administracion/permisos", rolHandler.Permisos)
	negocios.GET("/:negocioId/administracion/mis-permisos", rolHandler.MisPermisos)
	negocios.GET("/:negocioId/administracion/roles", rolHandler.Listar)
	negocios.POST("/:negocioId/administracion/roles", bitacoraHandler.Registra(bitacoradomain.RolCreado, bitacoradomain.EntidadRol, ""), rolHandler.Crear)
	negocios.GET("/:negocioId/administracion/roles/:rolId", rolHandler.Obtener)
	negocios.PATCH("/:negocioId/administracion/roles/:rolId", bitacoraHandler.Registra(bitacoradomain.RolEditado, bitacoradomain.EntidadRol, "rolId"), rolHandler.Actualizar)
	negocios.DELETE("/:negocioId/administracion/roles/:rolId", bitacoraHandler.Registra(bitacoradomain.RolEliminado, bitacoradomain.EntidadRol, "rolId"), rolHandler.Eliminar)
	negocios.GET("/:negocioId/administracion/miembros", rolHandler.ListarMiembros)
	negocios.PUT("/:negocioId/administracion/miembros/:membresiaId/roles", bitacoraHandler.Registra(bitacoradomain.RolesAsignados, bitacoradomain.EntidadMembresia, "membresiaId"), rolHandler.AsignarRoles)
	negocios.GET("/:negocioId/administracion/empleados", empleadoHandler.Listar)
	negocios.POST("/:negocioId/administracion/empleados", bitacoraHandler.Registra(bitacoradomain.EmpleadoCreado, bitacoradomain.EntidadEmpleado, ""), empleadoHandler.Crear)
	negocios.GET("/:negocioId/administracion/empleados/:empleadoId", empleadoHandler.Obtener)
	negocios.PATCH("/:negocioId/administracion/empleados/:empleadoId", bitacoraHandler.Registra(bitacoradomain.EmpleadoEditado, bitacoradomain.EntidadEmpleado, "empleadoId"), empleadoHandler.Actualizar)
	negocios.POST("/:negocioId/administracion/empleados/:empleadoId/reactivar", bitacoraHandler.Registra(bitacoradomain.EmpleadoReactivado, bitacoradomain.EntidadEmpleado, "empleadoId"), empleadoHandler.Reactivar)
	negocios.GET("/:negocioId/administracion/puestos", puestoHandler.Listar)
	negocios.POST("/:negocioId/administracion/puestos", puestoHandler.Crear)
	negocios.PATCH("/:negocioId/administracion/puestos/:puestoId", puestoHandler.Actualizar)
	negocios.GET("/:negocioId/administracion/invitaciones", invitacionHandler.Listar)
	negocios.POST("/:negocioId/administracion/invitaciones", invitacionHandler.Crear)
	negocios.DELETE("/:negocioId/administracion/invitaciones/:invitacionId", bitacoraHandler.Registra(bitacoradomain.InvitacionCancelada, bitacoradomain.EntidadInvitacion, "invitacionId"), invitacionHandler.Cancelar)
	negocios.POST("/:negocioId/administracion/invitaciones/:invitacionId/reenviar", invitacionHandler.Reenviar)
	negocios.GET("/:negocioId/administracion/empleados/:empleadoId/sucursales", asignacionHandler.Listar)
	negocios.POST("/:negocioId/administracion/empleados/:empleadoId/sucursales", bitacoraHandler.Registra(bitacoradomain.SucursalesEmpleado, bitacoradomain.EntidadAsignacion, "empleadoId"), asignacionHandler.Asignar)
	negocios.POST("/:negocioId/administracion/empleados/:empleadoId/sucursales/:asignacionId/principal", bitacoraHandler.Registra(bitacoradomain.SucursalesEmpleado, bitacoradomain.EntidadAsignacion, "empleadoId"), asignacionHandler.EstablecerPrincipal)
	negocios.DELETE("/:negocioId/administracion/empleados/:empleadoId/sucursales/:asignacionId", bitacoraHandler.Registra(bitacoradomain.SucursalesEmpleado, bitacoradomain.EntidadAsignacion, "empleadoId"), asignacionHandler.Finalizar)
	// Consulta y registro son públicos: quien abre el enlace todavía puede no tener cuenta.
	invitacionesPublicas := router.Group("/api/v1/invitaciones")
	invitacionesPublicas.GET("/:token", transporthttp.LimitarPorIP(60, time.Minute), invitacionHandler.Consultar)
	invitacionesPublicas.POST("/:token/registro", transporthttp.LimitarPorIP(10, time.Minute), invitacionHandler.Registrar)
	// Aceptar sí exige sesión verificada con el correo invitado.
	invitaciones := router.Group("/api/v1/invitaciones")
	invitaciones.Use(transporthttp.RequireAuth(sessionService, cfg.SessionCookieName()), transporthttp.RequireCSRF())
	invitaciones.Use(plataformahttp.RejectPlatformAdmin(plataformaService))
	invitaciones.POST("/:token/aceptar", invitacionHandler.Aceptar)
	plataforma := router.Group("/api/v1/plataforma")
	plataforma.Use(transporthttp.RequireAuth(sessionService, cfg.SessionCookieName()), plataformahttp.RequireAdminLectura(plataformaService))
	plataforma.GET("/resumen", plataformaHandler.Resumen)
	plataforma.GET("/negocios", plataformaHandler.ListarNegocios)
	plataforma.GET("/cuentas", plataformaHandler.ListarCuentas)
	plataforma.GET("/negocios/:negocioId", plataformaHandler.ObtenerNegocio)
	plataforma.GET("/negocios/:negocioId/usuarios", plataformaHandler.ListarUsuarios)
	// Catálogo de imágenes. Consultan los dos roles; solo ADMIN_CATALOGO modifica.
	imagenes := router.Group("/api/v1/plataforma/imagenes")
	imagenes.Use(transporthttp.RequireAuth(sessionService, cfg.SessionCookieName()), transporthttp.RequireCSRF(),
		plataformahttp.RequireRol(plataformaService, plataformadomain.RolAdminLectura, plataformadomain.RolAdminCatalogo))
	imagenes.GET("", imagenPlataformaHandler.Listar)
	imagenes.GET("/carpetas", imagenPlataformaHandler.Carpetas)
	imagenesGestion := imagenes.Group("")
	imagenesGestion.Use(plataformahttp.RequireRol(plataformaService, plataformadomain.RolAdminCatalogo))
	imagenesGestion.POST("/carpetas", imagenPlataformaHandler.CrearCarpeta)
	imagenesGestion.PATCH("/carpetas/:carpetaId", imagenPlataformaHandler.CambiarCarpeta)
	imagenesGestion.DELETE("/carpetas/:carpetaId", imagenPlataformaHandler.EliminarCarpeta)
	imagenesGestion.POST("/cargas", imagenPlataformaHandler.Preparar)
	imagenesGestion.POST("/cargas/:grupoId/confirmar", imagenPlataformaHandler.Confirmar)
	imagenesGestion.POST("/mover", imagenPlataformaHandler.Mover)
	imagenesGestion.POST("/estado", imagenPlataformaHandler.CambiarEstado)
	imagenesGestion.PATCH("/:imagenId", imagenPlataformaHandler.Editar)

	contexto := router.Group("/api/v1/contexto")
	contexto.Use(transporthttp.RequireAuth(sessionService, cfg.SessionCookieName()))
	contexto.GET("/opciones", contextoHandler.Opciones)
	negocioActual := router.Group("/api/v1/negocios/:negocioId")
	negocioActual.Use(transporthttp.RequireAuth(sessionService, cfg.SessionCookieName()), transporthttp.RequireCSRF(), negociohttp.RequireNegocioActivo(contextoService))
	// Configuración > Vistas: cualquier miembro la lee para armar su menú; solo el propietario la cambia.
	negocioActual.GET("/configuracion/vistas", vistaHandler.Obtener)
	negocioActual.PUT("/configuracion/vistas", vistaHandler.Guardar)
	negocioActual.GET("/archivos/disponibles", imagenProductoHandler.Disponibles)
	catalogoLectura := negocioActual.Group("")
	catalogoLectura.Use(negociohttp.RequierePermiso(rolService, negociodomain.PermisoCatalogoVer))
	catalogoLectura.GET("/catalogo/productos", productHandler.List)
	catalogoLectura.GET("/catalogo/productos/consulta-codigo/:codigoBarras", productHandler.LookupProduct)
	catalogoLectura.GET("/catalogo/productos/consulta-preciocheck/:codigoBarras", productHandler.LookupProduct)
	catalogoLectura.GET("/catalogo/categorias", productHandler.ListCategoriesAdmin)
	catalogoLectura.GET("/catalogo/marcas", productHandler.ListBrandsAdmin)
	catalogoLectura.GET("/catalogo/unidades-medida", productHandler.ListUnits)
	catalogoLectura.GET("/catalogo/proveedores", productHandler.ListProviders)
	catalogoLectura.GET("/sucursales", productHandler.Branches)
	comprasLectura := negocioActual.Group("")
	comprasLectura.Use(negociohttp.RequierePermiso(rolService, negociodomain.PermisoCompraVer))
	comprasLectura.GET("/compras", compraHandler.List)
	comprasLectura.GET("/compras/:compraId", compraHandler.Get)
	comprasLectura.GET("/compras/productos", compraHandler.Products)
	comprasLectura.GET("/compras/familias/:id/variantes", compraHandler.Variantes)
	comprasLectura.GET("/compras/codigo-ocupado", compraHandler.CodigoOcupado)
	comprasLectura.GET("/compras/:compraId/comprobantes/:archivoId", compraHandler.VerComprobante)
	// El Excel lleva costos y precios: exige también precios.ver.
	comprasLectura.GET("/compras/exportar", negociohttp.RequierePermiso(rolService, negociodomain.PermisoPrecioVer), compraHandler.Export)

	catalogoGestion := negocioActual.Group("")
	catalogoGestion.Use(negociohttp.RequierePermiso(rolService, negociodomain.PermisoCatalogoGestionar))
	catalogoGestion.POST("/catalogo/productos", productHandler.SoloPropietario(), bitacoraHandler.Registra(bitacoradomain.ProductoCreado, bitacoradomain.EntidadProducto, ""), productHandler.Create)
	catalogoGestion.GET("/catalogo/productos/fuera-de-sucursal", productHandler.SoloPropietario(), productHandler.CatalogNotInBranch)
	catalogoGestion.POST("/catalogo/productos/agregar-a-sucursal", productHandler.SoloPropietario(), bitacoraHandler.Registra(bitacoradomain.ProductoEnSucursal, bitacoradomain.EntidadProducto, ""), productHandler.AddToBranch)
	catalogoGestion.POST("/catalogo/productos/:productoId/agregar-a-sucursal", productHandler.SoloPropietario(), bitacoraHandler.Registra(bitacoradomain.ProductoEnSucursal, bitacoradomain.EntidadProducto, "productoId"), productHandler.AddProductToBranch)
	// Imágenes de producto: misma regla que editar productos; asignar en grupo es del propietario, como la carga masiva.
	catalogoGestion.GET("/catalogo/imagenes", imagenProductoHandler.Listar)
	catalogoGestion.GET("/catalogo/imagenes/carpetas", imagenProductoHandler.Carpetas)
	catalogoGestion.GET("/catalogo/imagenes/por-codigo/:codigo", imagenProductoHandler.PorCodigo)
	catalogoGestion.POST("/catalogo/imagenes/firmas", imagenProductoHandler.FirmarFoto)
	catalogoGestion.POST("/catalogo/imagenes/:grupoId/confirmar", imagenProductoHandler.ConfirmarFoto)
	catalogoGestion.GET("/catalogo/imagenes/asignacion", productHandler.SoloPropietario(), imagenProductoHandler.VistaPreviaAsignacion)
	catalogoGestion.POST("/catalogo/imagenes/asignacion", productHandler.SoloPropietario(), bitacoraHandler.Registra(bitacoradomain.ImagenesAsignadas, bitacoradomain.EntidadProducto, ""), imagenProductoHandler.Asignar)
	comprasGestion := negocioActual.Group("")
	comprasGestion.Use(negociohttp.RequierePermiso(rolService, negociodomain.PermisoCompraRegistrar))
	comprasGestion.POST("/compras", compraHandler.Create)
	comprasGestion.POST("/compras/unidades", productHandler.CreateUnit)
	// Durante la captura basta `compras.registrar`; en una compra ya registrada se exige `compras.editar`.
	comprasGestion.POST("/compras/comprobantes/firmas", compraHandler.FirmarComprobantes)
	comprasGestion.POST("/compras/comprobantes/:archivoId/confirmar", compraHandler.ConfirmarComprobante)
	comprasEdicion := negocioActual.Group("")
	comprasEdicion.Use(negociohttp.RequierePermiso(rolService, negociodomain.PermisoCompraEditar))
	comprasEdicion.POST("/compras/:compraId/comprobantes/firmas", compraHandler.FirmarParaCompra)
	comprasEdicion.PUT("/compras/:compraId/comprobantes/:archivoId", compraHandler.AgregarComprobante)
	comprasEdicion.DELETE("/compras/:compraId/comprobantes/:archivoId", compraHandler.QuitarComprobante)
	negocioActual.PATCH("/compras/:compraId", negociohttp.RequierePermiso(rolService, negociodomain.PermisoCompraEditar), compraHandler.Edit)
	negocioActual.POST("/compras/:compraId/suspender", negociohttp.RequierePermiso(rolService, negociodomain.PermisoCompraSuspender), compraHandler.Suspend)
	negocioActual.POST("/compras/:compraId/reactivar", negociohttp.RequierePermiso(rolService, negociodomain.PermisoCompraSuspender), compraHandler.Reactivate)
	// Ventas (capability 37). Listar y ver un ticket aceptan `ventas.ver` o `ventas.registrar` (solo propias); el handler decide.
	negocioActual.GET("/ventas/productos", negociohttp.RequierePermiso(rolService, negociodomain.PermisoVentaRegistrar), ventaHandler.Productos)
	negocioActual.POST("/ventas", negociohttp.RequierePermiso(rolService, negociodomain.PermisoVentaRegistrar), ventaHandler.Registrar)
	negocioActual.GET("/ventas", ventaHandler.List)
	negocioActual.GET("/ventas/reporte", ventaReporteHandler.Reporte)
	negocioActual.GET("/ventas/reporte/exportar", ventaReporteHandler.Exportar)
	negocioActual.GET("/ventas/:ventaId", ventaHandler.Get)
	negocioActual.POST("/ventas/:ventaId/cancelar", negociohttp.RequierePermiso(rolService, negociodomain.PermisoVentaCancelar), ventaHandler.Cancelar)
	// Inicio. Cada ruta exige su permiso en el handler y omite lo que la persona no puede ver.
	negocioActual.GET("/tablero/administrador", tableroHandler.Administrador)
	negocioActual.GET("/tablero/compras-sugeridas", tableroHandler.ComprasSugeridas)
	negocioActual.GET("/tablero/vendedor", tableroHandler.Vendedor)
	// Caja. El handler comprueba `caja.administrar` o `caja.contar` porque la respuesta cambia según el permiso.
	negocioActual.GET("/bitacora", bitacoraHandler.Listar)
	negocioActual.GET("/cajas", cajaHandler.Cajas)
	negocioActual.POST("/cajas", cajaHandler.Crear)
	negocioActual.PATCH("/cajas/:cajaId", cajaHandler.Actualizar)
	negocioActual.GET("/cajas/sesiones", cajaHandler.Abiertas)
	negocioActual.POST("/cajas/sesiones", cajaHandler.Abrir)
	negocioActual.POST("/cajas/sesiones/:sesionId/movimientos", cajaHandler.Mover)
	negocioActual.POST("/cajas/sesiones/:sesionId/abrir-cajon", cajaHandler.AbrirCajon)
	negocioActual.POST("/cajas/sesiones/:sesionId/cerrar", cajaHandler.Cerrar)
	negocioActual.GET("/cajas/cortes", cajaHandler.Cortes)
	negocioActual.GET("/cajas/cortes/exportar", cajaHandler.ExportarCortes)
	negocioActual.GET("/precios/propuestas", negociohttp.RequierePermiso(rolService, negociodomain.PermisoPrecioVer), precioHandler.ListPending)
	negocioActual.GET("/precios/historial", negociohttp.RequierePermiso(rolService, negociodomain.PermisoPrecioVer), precioHandler.ListHistory)
	negocioActual.PATCH("/precios/propuestas/:propuestaId/autorizar", negociohttp.RequierePermiso(rolService, negociodomain.PermisoPrecioAutorizar), precioHandler.Authorize)
	negocioActual.PATCH("/precios/compras/:compraId/autorizar", negociohttp.RequierePermiso(rolService, negociodomain.PermisoPrecioAutorizar), precioHandler.AuthorizePurchase)
	negocioActual.PATCH("/precios/seleccion/autorizar", negociohttp.RequierePermiso(rolService, negociodomain.PermisoPrecioAutorizar), precioHandler.AuthorizeSelection)
	negocioActual.GET("/precios/propuestas/:propuestaId/deshacer", negociohttp.RequierePermiso(rolService, negociodomain.PermisoPrecioDeshacer), precioHandler.RevisarDeshacer)
	negocioActual.POST("/precios/propuestas/:propuestaId/deshacer", negociohttp.RequierePermiso(rolService, negociodomain.PermisoPrecioDeshacer), precioHandler.Deshacer)
	negocioActual.GET("/precios/validados", negociohttp.RequierePermiso(rolService, negociodomain.PermisoPrecioVer), precioHandler.ListarValidados)
	negocioActual.GET("/precios/validados/etiquetas/exportar", negociohttp.RequierePermiso(rolService, negociodomain.PermisoPrecioVer), precioHandler.ExportarEtiquetas)
	negocioActual.PATCH("/precios/validados/etiquetas", negociohttp.RequierePermiso(rolService, negociodomain.PermisoPrecioAutorizar), precioHandler.MarcarEtiquetas)
	// La regla no lleva costos: Compras también la usa para mostrar el precio sugerido.
	negocioActual.GET("/precios/configuracion/:sucursalId", precioHandler.Configuracion)
	negocioActual.PUT("/precios/configuracion/:sucursalId", negociohttp.RequierePermiso(rolService, negociodomain.PermisoPrecioConfigurar),
		bitacoraHandler.Registra(bitacoradomain.ReglaPreciosEditada, bitacoradomain.EntidadReglaPrecios, "sucursalId"), precioHandler.GuardarConfiguracion)
	negocioActual.PATCH("/precios/productos/:productoNegocioId", negociohttp.RequierePermiso(rolService, negociodomain.PermisoPrecioAutorizar), precioHandler.AdjustPrice)
	catalogoGestion.PATCH("/catalogo/productos/:productoId", bitacoraHandler.Registra(bitacoradomain.ProductoEditado, bitacoradomain.EntidadProducto, "productoId"), productHandler.Update)
	catalogoGestion.PATCH("/catalogo/productos/:productoId/inventario", negociohttp.RequierePermiso(rolService, negociodomain.PermisoInventarioAjustar), productHandler.AdjustInventory)
	// Registrar merma solo pide ajustar existencias; no exige gestionar el catálogo.
	negocioActual.POST("/catalogo/productos/:productoId/merma", negociohttp.RequierePermiso(rolService, negociodomain.PermisoInventarioAjustar), mermaHandler.Registrar)
	negocioActual.GET("/inventario/mermas", negociohttp.RequierePermiso(rolService, negociodomain.PermisoInventarioAjustar), mermaHandler.Listar)
	catalogoGestion.DELETE("/catalogo/productos/:productoId", bitacoraHandler.Registra(bitacoradomain.ProductoDesactivado, bitacoradomain.EntidadProducto, "productoId"), productHandler.Deactivate)
	catalogoGestion.GET("/catalogo/productos/importacion/plantilla", productHandler.ProductImportTemplate)
	catalogoGestion.POST("/catalogo/productos/validar-importacion", productHandler.SoloPropietario(), productHandler.PreviewProductImport)
	catalogoGestion.POST("/catalogo/productos/importacion/errores", productHandler.SoloPropietario(), productHandler.ProductImportErrors)
	catalogoGestion.POST("/catalogo/productos/importar", productHandler.SoloPropietario(), bitacoraHandler.Registra(bitacoradomain.ProductosImportacion, bitacoradomain.EntidadProducto, ""), productHandler.ImportProducts)
	catalogoGestion.GET("/catalogo/productos/importaciones/:importacionId", productHandler.SoloPropietario(), productHandler.ProductImportStatus)
	catalogoGestion.POST("/catalogo/marcas", productHandler.CreateBrand)
	catalogoGestion.PATCH("/catalogo/marcas/:id", productHandler.UpdateBrand)
	catalogoGestion.GET("/catalogo/marcas/:id/uso", productHandler.CheckBrandDeletion)
	catalogoGestion.DELETE("/catalogo/marcas/:id", productHandler.DeleteBrand)
	catalogoGestion.GET("/catalogo/marcas/importacion/plantilla", productHandler.BrandImportTemplate)
	catalogoGestion.POST("/catalogo/marcas/importar", productHandler.ImportBrands)
	catalogoGestion.POST("/catalogo/marcas/lista", productHandler.ImportBrandList)
	catalogoGestion.POST("/catalogo/categorias", productHandler.CreateCategory)
	catalogoGestion.PATCH("/catalogo/categorias/:id", productHandler.UpdateCategory)
	catalogoGestion.GET("/catalogo/categorias/:id/uso", productHandler.CheckCategoryDeletion)
	catalogoGestion.DELETE("/catalogo/categorias/:id", productHandler.DeleteCategory)
	catalogoGestion.GET("/catalogo/categorias/importacion/plantilla", productHandler.CategoryImportTemplate)
	catalogoGestion.POST("/catalogo/categorias/importar", productHandler.ImportCategories)
	catalogoGestion.POST("/catalogo/categorias/lista", productHandler.ImportCategoryList)
	catalogoGestion.POST("/catalogo/unidades-medida", productHandler.CreateUnit)
	catalogoGestion.PATCH("/catalogo/unidades-medida/:id", productHandler.UpdateUnit)
	catalogoGestion.GET("/catalogo/unidades-medida/:id/uso", productHandler.CheckUnitDeletion)
	catalogoGestion.DELETE("/catalogo/unidades-medida/:id", productHandler.DeleteUnit)
	catalogoGestion.GET("/catalogo/unidades/importacion/plantilla", productHandler.UnitImportTemplate)
	catalogoGestion.POST("/catalogo/unidades/importar", productHandler.ImportUnits)
	catalogoGestion.POST("/catalogo/unidades/lista", productHandler.ImportUnitList)
	catalogoGestion.POST("/catalogo/proveedores", bitacoraHandler.Registra(bitacoradomain.ProveedorCreado, bitacoradomain.EntidadProveedor, ""), productHandler.CreateProvider)
	catalogoGestion.PATCH("/catalogo/proveedores/:id", bitacoraHandler.Registra(bitacoradomain.ProveedorEditado, bitacoradomain.EntidadProveedor, "id"), productHandler.UpdateProvider)
	catalogoGestion.GET("/catalogo/proveedores/:id/uso", productHandler.CheckProviderDeletion)
	catalogoGestion.DELETE("/catalogo/proveedores/:id", bitacoraHandler.Registra(bitacoradomain.ProveedorEliminado, bitacoradomain.EntidadProveedor, "id"), productHandler.DeleteProvider)
	catalogoGestion.GET("/catalogo/proveedores/importacion/plantilla", productHandler.ProviderImportTemplate)
	catalogoGestion.POST("/catalogo/proveedores/importar", bitacoraHandler.Registra(bitacoradomain.ProveedoresImportado, bitacoradomain.EntidadProveedor, ""), productHandler.ImportProviders)
	catalogoGestion.POST("/catalogo/proveedores/lista", bitacoraHandler.Registra(bitacoradomain.ProveedoresImportado, bitacoradomain.EntidadProveedor, ""), productHandler.ImportProviderList)
	log.Printf("API escuchando en http://localhost:%s", cfg.AppPort)
	if err := router.Run(":" + cfg.AppPort); err != nil {
		log.Fatal(err)
	}
}

// newMailer arma el servicio de correo: Mailpit en desarrollo y Amazon SES por SMTP en producción.
func newMailer(cfg config.Config) (*correoapplication.Servicio, error) {
	plantillas, err := correoinfra.NewRenderizador()
	if err != nil {
		return nil, err
	}
	logo, err := correoinfra.Logo()
	if err != nil {
		return nil, err
	}
	transporte, err := correoinfra.NewSMTPTransporte(correoinfra.SMTPConfig{
		Host: cfg.SMTPHost, Port: cfg.SMTPPort, TLS: cfg.SMTPTLS,
		Usuario: cfg.SMTPUsername, Contrasena: cfg.SMTPPassword, Timeout: cfg.SMTPTimeout,
		Remitente: cfg.MailFrom, NombreRemitente: cfg.MailFromName, ResponderA: cfg.MailReplyTo,
		ConfigurationSetSES: cfg.SESConfigurationSet,
	}, logo)
	if err != nil {
		return nil, err
	}
	return correoapplication.NewServicio(transporte, plantillas, correoapplication.Config{
		NombreApp: cfg.MailFromName, FrontendURL: cfg.FrontendURL,
	}), nil
}
