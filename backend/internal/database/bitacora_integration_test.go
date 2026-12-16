package database

import (
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	bitacoraapp "tienda/backend/internal/application/bitacora"
	"tienda/backend/internal/domain"
	"tienda/backend/internal/domain/bitacora"
	cajadomain "tienda/backend/internal/domain/caja"
	compradomain "tienda/backend/internal/domain/compra"
	cuentadomain "tienda/backend/internal/domain/cuenta"
	negociodomain "tienda/backend/internal/domain/negocio"
	preciodomain "tienda/backend/internal/domain/precio"
	ventadomain "tienda/backend/internal/domain/venta"
	bitacorainfra "tienda/backend/internal/infrastructure/bitacora"
	bitacorahttp "tienda/backend/internal/interfaces/http/bitacora"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

// TestBitacora cubre qué acciones aparecen, quién las ve, la paginación, la zona horaria y el registro de cambios.
func TestBitacora(t *testing.T) {
	url := os.Getenv("BITACORA_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("BITACORA_TEST_DATABASE_URL no está configurada")
	}
	if !strings.Contains(url, "tienda_bitacora_test") {
		t.Fatal("la prueba destructiva sólo puede usar una base llamada tienda_bitacora_test")
	}
	db, err := Open(url)
	if err != nil {
		t.Fatal(err)
	}
	for _, sql := range []string{`DROP SCHEMA public CASCADE`, `CREATE SCHEMA public`} {
		if err := db.Exec(sql).Error; err != nil {
			t.Fatal(err)
		}
	}
	if err := Init(db); err != nil {
		t.Fatal(err)
	}
	crear := func(valor any) {
		t.Helper()
		if err := db.Create(valor).Error; err != nil {
			t.Fatal(err)
		}
	}
	service := bitacoraapp.NewService(bitacorainfra.NewRepository(db))

	nuevoNegocio := func(slug string) (uuid.UUID, uuid.UUID, uuid.UUID) {
		negocio := negociodomain.Negocio{ID: uuid.New(), Slug: slug, NombreComercial: slug, Nombre: slug, CodigoMoneda: "MXN", ZonaHoraria: "America/Mexico_City", Estado: "activo"}
		crear(&negocio)
		centro := negociodomain.Sucursal{ID: uuid.New(), NegocioID: negocio.ID, Codigo: "SUC-001", Nombre: "Centro", EsPrincipal: true, Activo: true}
		norte := negociodomain.Sucursal{ID: uuid.New(), NegocioID: negocio.ID, Codigo: "SUC-002", Nombre: "Norte", Activo: true}
		crear(&centro)
		crear(&norte)
		return negocio.ID, centro.ID, norte.ID
	}
	negocio, centro, norte := nuevoNegocio("tienda")
	ajeno, centroAjeno, _ := nuevoNegocio("ajena")
	usuario := cuentadomain.Usuario{ID: uuid.New(), Correo: "ana@prueba.mx", HashContrasena: "x", Estado: "activo"}
	crear(&usuario)
	ana := usuario.ID

	// Todo ocurre el 10 de diciembre a mediodía en México, salvo donde se indica.
	mediodia := time.Date(2026, 12, 10, 18, 0, 0, 0, time.UTC)
	dia := domain.Periodo{Desde: "2026-12-10", Hasta: "2026-12-10"}
	texto := func(s string) *string { return &s }
	numero := func(f float64) *float64 { return &f }

	consecutivo := int64(0)
	venta := func(negocioID, sucursalID uuid.UUID, cuando time.Time) *ventadomain.Venta {
		consecutivo++
		return &ventadomain.Venta{NegocioID: negocioID, SucursalID: sucursalID, Numero: consecutivo, Folio: ventadomain.FormatoFolio(consecutivo), UsuarioID: ana,
			Total: 5000, Recibido: 5000, Piezas: 1, FormaPago: "EFECTIVO", Estado: "PAGADA", CreadoEn: cuando}
	}
	cancelada := venta(negocio, centro, mediodia)
	cancelada.Estado, cancelada.MotivoCancelacion, cancelada.CanceladaPorUsuarioID = "CANCELADA", texto("Cobro duplicado"), &ana
	hora := mediodia.Add(time.Minute)
	cancelada.CanceladaEn = &hora
	crear(cancelada)
	crear(venta(negocio, norte, mediodia))
	crear(venta(ajeno, centroAjeno, mediodia))

	producto := domain.Producto{NegocioID: negocio, Nombre: "Refresco", Activo: true}
	crear(&producto)
	oferta := domain.ProductoNegocio{NegocioID: negocio, ProductoID: &producto.ID, Activo: true}
	crear(&oferta)
	proveedor := domain.Proveedor{NegocioID: negocio, Nombre: "Distribuidora", Activo: true}
	crear(&proveedor)
	compra := compradomain.CompraProveedor{NegocioID: negocio, ProveedorID: proveedor.ID, SucursalID: centro, TipoDocumento: "TICKET", FolioDocumento: "F-1", FechaDocumento: mediodia,
		FechaRecepcion: mediodia, FormaPago: "EFECTIVO", Total: 120.5, CapturadoPorUsuarioID: ana, RecibidoPorUsuarioID: ana, CreadoEn: mediodia}
	crear(&compra)
	crear(&compradomain.CompraProveedorEvento{CompraID: compra.ID, UsuarioID: ana, Tipo: "EDICION", CreadoEn: mediodia,
		Antes: []byte(`{"folio_documento":"F-0","total":100,"detalles":[{"cancelado":false}]}`), Despues: []byte(`{"folio_documento":"F-1","total":120.5,"detalles":[{"cancelado":false}]}`)})
	crear(&compradomain.CompraProveedorEvento{CompraID: compra.ID, UsuarioID: ana, Tipo: "SUSPENSION", Motivo: texto("Repetida"), CreadoEn: mediodia})

	caja := cajadomain.Caja{NegocioID: negocio, SucursalID: centro, Nombre: "Caja 1", Activa: true}
	crear(&caja)
	contado, diferencia := domain.Centavos(9000), domain.Centavos(-1000)
	sesion := cajadomain.Sesion{NegocioID: negocio, CajaID: caja.ID, SucursalID: centro, Estado: "CERRADA", Fondo: 10000, Contado: &contado, Diferencia: &diferencia,
		AbiertaPorUsuarioID: ana, CerradaPorUsuarioID: &ana, AbiertaEn: mediodia, CerradaEn: &hora}
	crear(&sesion)
	for _, tipo := range []string{"ENTRADA", "RETIRO", "APERTURA_CAJON", "CANCELACION"} {
		crear(&cajadomain.Movimiento{SesionID: sesion.ID, Tipo: tipo, Importe: 500, Motivo: tipo, UsuarioID: ana, CreadoEn: mediodia})
	}
	historial := func(origen string, antes, despues, costoAntes, costo *float64, minuto int) {
		crear(&preciodomain.HistorialCostoPrecioSucursal{NegocioID: negocio, SucursalID: centro, ProductoNegocioID: oferta.ID, Origen: origen, PrecioAnterior: antes, PrecioNuevo: despues,
			CostoAnterior: costoAntes, CostoNuevo: costo, UsuarioID: &ana, CreadoEn: mediodia.Add(time.Duration(minuto) * time.Minute)})
	}
	historial("ALTA_INICIAL", nil, numero(10), nil, numero(8), 0)
	historial("AJUSTE_PRECIO_MANUAL", numero(5), numero(7), nil, nil, 1)          // sube, pero queda bajo el costo
	historial("COMPRA_AUTORIZADA", numero(7), numero(7), numero(8), numero(6), 2) // solo cambia el costo
	historial("AJUSTE_PRECIO_MANUAL", numero(7), numero(6.5), nil, nil, 3)        // baja
	for _, m := range []struct {
		tipo     string
		cantidad float64
	}{{"AJUSTE_MANUAL", 5}, {"AJUSTE_MANUAL", -2}, {"MERMA", -1}, {"AJUSTE_ENTRADA", 10}, {"VENTA_SALIDA", -1}} {
		crear(&domain.MovimientoInventario{SucursalID: centro, ProductoNegocioID: oferta.ID, Tipo: m.tipo, Cantidad: m.cantidad, StockAnterior: 10, StockNuevo: 10 + m.cantidad,
			CostoUnitario: numero(8), UsuarioID: &ana, CreadoEn: mediodia})
	}
	crear(&negociodomain.InvitacionNegocio{NegocioID: negocio, SucursalID: &centro, Correo: "leo@prueba.mx", HashToken: "h", Estado: "aceptada", InvitadoPorUsuarioID: ana,
		ExpiraEn: mediodia, AceptadoPorUsuarioID: &ana, AceptadoEn: &hora, CreadoEn: mediodia})
	crear(&bitacora.Evento{NegocioID: negocio, UsuarioID: ana, Accion: bitacora.RolEditado, Descripcion: "Encargado", CreadoEn: mediodia})

	todo := bitacoraapp.Filtro{Sucursales: []uuid.UUID{centro, norte}, Generales: true, VerCostos: true, Periodo: dia}
	listar := func(t *testing.T, filtro bitacoraapp.Filtro) []bitacoraapp.Accion {
		t.Helper()
		listado, err := service.Listar(negocio, filtro)
		if err != nil {
			t.Fatal(err)
		}
		return listado.Items
	}
	contar := func(items []bitacoraapp.Accion) (map[string]int, map[string]int) {
		total, revisar := map[string]int{}, map[string]int{}
		for _, item := range items {
			total[item.Accion]++
			if item.Revisar {
				revisar[item.Accion]++
			}
		}
		return total, revisar
	}
	iguales := func(t *testing.T, nombre string, tiene, espera map[string]int) {
		t.Helper()
		for clave := range espera {
			if tiene[clave] != espera[clave] {
				t.Errorf("%s: %s = %d, se esperaban %d", nombre, clave, tiene[clave], espera[clave])
			}
		}
		if len(tiene) != len(espera) {
			t.Errorf("%s: %v, se esperaba %v", nombre, tiene, espera)
		}
	}
	marcadas := map[string]int{"venta_cancelada": 1, "compra_suspendida": 1, "caja_cerrada": 1, "caja_retiro": 1, "cajon_abierto": 1,
		"precio_cambiado": 2, "existencia_ajustada": 1, "merma": 1, "rol_editado": 1}

	t.Run("cada acción aparece una vez y con su marca", func(t *testing.T) {
		items := listar(t, todo)
		total, revisar := contar(items)
		iguales(t, "total", total, map[string]int{"venta_cobrada": 2, "venta_cancelada": 1, "compra_registrada": 1, "compra_editada": 1, "compra_suspendida": 1,
			"caja_abierta": 1, "caja_cerrada": 1, "caja_entrada": 1, "caja_retiro": 1, "cajon_abierto": 1, "precio_cambiado": 3, "existencia_ajustada": 2, "merma": 1,
			"invitacion_enviada": 1, "invitacion_aceptada": 1, "rol_editado": 1})
		iguales(t, "por revisar", revisar, marcadas)
		for _, item := range items {
			if item.Usuario != "ana@prueba.mx" {
				t.Errorf("%s sin persona: %q", item.Accion, item.Usuario)
			}
			switch item.Accion {
			case "compra_editada":
				if len(item.Cambios) != 2 || item.Cambios[0] != (bitacoraapp.Cambio{Campo: "Folio", Antes: "F-0", Despues: "F-1"}) || item.Cambios[1].Campo != "Total" {
					t.Errorf("cambios de la compra: %+v", item.Cambios)
				}
			case "merma":
				if item.Importe == nil || *item.Importe != 800 || item.Referencia != "Refresco" {
					t.Errorf("merma: %+v", item)
				}
			case "caja_cerrada":
				if item.Diferencia == nil || *item.Diferencia != -1000 {
					t.Errorf("cierre: %+v", item)
				}
			}
		}
	})

	t.Run("filtros", func(t *testing.T) {
		filtro := todo
		filtro.Revisar = true
		total, _ := contar(listar(t, filtro))
		iguales(t, "solo por revisar", total, marcadas)
		filtro = todo
		filtro.Sucursales, filtro.Generales = []uuid.UUID{norte}, false
		total, _ = contar(listar(t, filtro))
		iguales(t, "norte", total, map[string]int{"venta_cobrada": 1})
		filtro = todo
		filtro.Grupo = bitacora.GrupoCaja
		if items := listar(t, filtro); len(items) != 5 {
			t.Errorf("caja: %d", len(items))
		}
		filtro = todo
		otra := uuid.New()
		filtro.UsuarioID = &otra
		if items := listar(t, filtro); len(items) != 0 {
			t.Errorf("otra persona: %d", len(items))
		}
		filtro = todo
		filtro.Sucursales, filtro.Generales = nil, false
		if items := listar(t, filtro); len(items) != 0 {
			t.Errorf("sin sucursales: %d", len(items))
		}
	})

	t.Run("sin permiso de costos no se filtra ningún costo", func(t *testing.T) {
		filtro := todo
		filtro.VerCostos = false
		items := listar(t, filtro)
		total, revisar := contar(items)
		if total["precio_cambiado"] != 2 || revisar["precio_cambiado"] != 1 {
			t.Errorf("precios: %v, por revisar %v", total, revisar)
		}
		for _, item := range items {
			if item.EsCosto && item.Importe != nil {
				t.Errorf("%s muestra su costo", item.Accion)
			}
			for _, cambio := range item.Cambios {
				if cambio.Campo == "Costo" || cambio.Campo == "Total" {
					t.Errorf("%s muestra %s", item.Accion, cambio.Campo)
				}
			}
		}
	})

	t.Run("las páginas no repiten ni pierden acciones de la misma hora", func(t *testing.T) {
		otroDia := time.Date(2026, 11, 5, 18, 0, 0, 123456000, time.UTC)
		for range 120 {
			crear(venta(negocio, centro, otroDia))
		}
		filtro := todo
		filtro.Periodo = domain.Periodo{Desde: "2026-11-05", Hasta: "2026-11-05"}
		vistas := map[string]bool{}
		paginas := 0
		for {
			listado, err := service.Listar(negocio, filtro)
			if err != nil {
				t.Fatal(err)
			}
			paginas++
			for _, item := range listado.Items {
				if vistas[item.ID] {
					t.Fatalf("repetida %s", item.ID)
				}
				vistas[item.ID] = true
			}
			if listado.Siguiente == "" {
				break
			}
			filtro.Cursor = listado.Siguiente
		}
		if len(vistas) != 120 || paginas != 3 {
			t.Fatalf("%d acciones en %d páginas", len(vistas), paginas)
		}
	})

	t.Run("el día es el del negocio", func(t *testing.T) {
		crear(venta(negocio, centro, time.Date(2026, 10, 2, 5, 59, 0, 0, time.UTC))) // 1 de octubre, 23:59
		crear(venta(negocio, centro, time.Date(2026, 10, 2, 6, 0, 0, 0, time.UTC)))  // 2 de octubre, 00:00
		filtro := todo
		filtro.Periodo = domain.Periodo{Desde: "2026-10-01", Hasta: "2026-10-01"}
		if items := listar(t, filtro); len(items) != 1 {
			t.Fatalf("1 de octubre: %d", len(items))
		}
	})

	t.Run("todas las fotos se leen y solo se registran cambios reales", func(t *testing.T) {
		empleado := negociodomain.Empleado{NegocioID: negocio, Nombre: "Leo", PrimerApellido: "Paz", Telefono: texto("5550001"), Estado: "activo", CreadoPorUsuarioID: ana}
		crear(&empleado)
		rol := negociodomain.Rol{NegocioID: negocio, Codigo: "ENC", Nombre: "Encargado", Activo: true}
		crear(&rol)
		membresia := negociodomain.MembresiaNegocio{NegocioID: negocio, UsuarioID: ana, TipoMiembro: "empleado", Estado: "activo"}
		crear(&membresia)
		var invitacion negociodomain.InvitacionNegocio
		if err := db.First(&invitacion).Error; err != nil {
			t.Fatal(err)
		}
		for entidad, id := range map[bitacora.Entidad]uuid.UUID{bitacora.EntidadProducto: producto.ID, bitacora.EntidadProveedor: proveedor.ID, bitacora.EntidadEmpleado: empleado.ID,
			bitacora.EntidadAsignacion: empleado.ID, bitacora.EntidadInvitacion: invitacion.ID, bitacora.EntidadRol: rol.ID, bitacora.EntidadMembresia: membresia.ID} {
			foto, err := service.Foto(entidad, negocio, id)
			if err != nil || foto == nil || foto.Nombre == "" {
				t.Errorf("foto de %s: %+v %v", entidad, foto, err)
			}
			if foto, err = service.Foto(entidad, ajeno, id); err != nil || foto != nil {
				t.Errorf("%s se ve desde otro negocio", entidad)
			}
		}

		gin.SetMode(gin.TestMode)
		h := bitacorahttp.NewHandler(service, nil, nil)
		router := gin.New()
		router.Use(func(c *gin.Context) { c.Set("authenticated_user_id", ana) })
		var cambio func() int
		router.PATCH("/:negocioId/productos/:id", h.Registra(bitacora.ProductoEditado, bitacora.EntidadProducto, "id"), func(c *gin.Context) { c.Status(cambio()) })
		router.PATCH("/:negocioId/empleados/:id", h.Registra(bitacora.EmpleadoEditado, bitacora.EntidadEmpleado, "id"), func(c *gin.Context) { c.Status(cambio()) })
		pedir := func(ruta string, accion func() int) []bitacora.Evento {
			t.Helper()
			db.Where("accion <> ?", bitacora.RolEditado).Delete(&bitacora.Evento{})
			cambio = accion
			router.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodPatch, "/"+negocio.String()+ruta, nil))
			var eventos []bitacora.Evento
			db.Where("accion <> ?", bitacora.RolEditado).Find(&eventos)
			return eventos
		}
		rutaProducto, rutaEmpleado := "/productos/"+producto.ID.String(), "/empleados/"+empleado.ID.String()
		renombrar := func(nombre string, estado int) func() int {
			return func() int { db.Model(&producto).Update("nombre", nombre); return estado }
		}
		if eventos := pedir(rutaProducto, renombrar("Refresco", 204)); len(eventos) != 0 {
			t.Errorf("guardar sin cambios dejó %d eventos", len(eventos))
		}
		if eventos := pedir(rutaProducto, renombrar("Otro", 400)); len(eventos) != 0 {
			t.Errorf("una operación fallida dejó %d eventos", len(eventos))
		}
		eventos := pedir(rutaProducto, renombrar("Refresco de cola", 204))
		if len(eventos) != 1 || eventos[0].Descripcion != "Refresco de cola" || !strings.Contains(string(eventos[0].Antes), "Otro") {
			t.Errorf("edición: %+v", eventos)
		}
		eventos = pedir(rutaEmpleado, func() int { db.Model(&empleado).Update("telefono", "5559999"); return 200 })
		if len(eventos) != 1 || !strings.Contains(string(eventos[0].Despues), "Datos de contacto") {
			t.Fatalf("cambio de teléfono: %+v", eventos)
		}
		if guardado := string(eventos[0].Antes) + string(eventos[0].Despues); strings.Contains(guardado, "555") {
			t.Errorf("la bitácora guardó el teléfono: %s", guardado)
		}
	})
}
