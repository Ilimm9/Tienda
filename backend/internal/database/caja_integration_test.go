package database

import (
	"bytes"
	"errors"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	cajaapp "tienda/backend/internal/application/caja"
	ventaapp "tienda/backend/internal/application/venta"
	"tienda/backend/internal/domain"
	cajadomain "tienda/backend/internal/domain/caja"
	cuentadomain "tienda/backend/internal/domain/cuenta"
	negociodomain "tienda/backend/internal/domain/negocio"
	preciodomain "tienda/backend/internal/domain/precio"
	ventadomain "tienda/backend/internal/domain/venta"
	cajainfra "tienda/backend/internal/infrastructure/caja"
	negocioinfra "tienda/backend/internal/infrastructure/negocio"
	ventainfra "tienda/backend/internal/infrastructure/venta"

	"github.com/google/uuid"
	"github.com/xuri/excelize/v2"
)

// TestCaja cubre fondo, ventas, retiros, conteo, cancelaciones, concurrencia y reportes.
func TestCaja(t *testing.T) {
	url := os.Getenv("VENTAS_TEST_DATABASE_URL")
	if url == "" {
		t.Skip("VENTAS_TEST_DATABASE_URL no está configurada")
	}
	if !strings.Contains(url, "tienda_ventas_test") {
		t.Fatal("la prueba destructiva sólo puede usar una base llamada tienda_ventas_test")
	}
	db, err := Open(url)
	if err != nil {
		t.Fatal(err)
	}
	ok := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	ok(db.Exec(`DROP SCHEMA public CASCADE`).Error)
	ok(db.Exec(`CREATE SCHEMA public`).Error)
	ok(Init(db))
	ok(Init(db)) // Reiniciar la API no debe fallar ni duplicar.

	negocio := negociodomain.Negocio{ID: uuid.New(), Slug: "caja", NombreComercial: "Caja", Nombre: "Caja", CodigoMoneda: "MXN", ZonaHoraria: "America/Mexico_City", Estado: "activo"}
	ok(db.Create(&negocio).Error)
	sucursales := []negociodomain.Sucursal{}
	for _, codigo := range []string{"SUC-001", "SUC-002"} {
		s := negociodomain.Sucursal{ID: uuid.New(), NegocioID: negocio.ID, Codigo: codigo, Nombre: codigo, EsPrincipal: codigo == "SUC-001", Activo: true}
		ok(db.Create(&s).Error)
		sucursales = append(sucursales, s)
	}
	sucursal, otra := sucursales[0].ID, sucursales[1].ID
	persona := func(correo string) uuid.UUID {
		u := cuentadomain.Usuario{ID: uuid.New(), Correo: correo, HashContrasena: "no-usada-en-prueba", Estado: "activo"}
		ok(db.Create(&u).Error)
		ok(db.Create(&negociodomain.MembresiaNegocio{NegocioID: negocio.ID, UsuarioID: u.ID, TipoMiembro: "miembro", Estado: "activo"}).Error)
		return u.ID
	}
	jefa, ana, beto := persona("jefa@example.com"), persona("ana@example.com"), persona("beto@example.com")
	p := domain.Producto{NegocioID: negocio.ID, Nombre: "Café", Activo: true}
	ok(db.Create(&p).Error)
	oferta := domain.ProductoNegocio{NegocioID: negocio.ID, ProductoID: &p.ID, PrecioIncluyeImpuestos: true, Activo: true}
	ok(db.Create(&oferta).Error)
	ok(db.Create(&preciodomain.PrecioSucursal{NegocioID: negocio.ID, SucursalID: sucursal, ProductoNegocioID: oferta.ID, PrecioVenta: 100, CostoVigente: 60}).Error)
	ok(db.Create(&domain.InventarioSucursal{SucursalID: sucursal, ProductoNegocioID: oferta.ID, StockActual: 1000}).Error)

	ventasRepo := ventainfra.NewRepository(db)
	ventas := ventaapp.NewService(ventasRepo)
	cajas := cajaapp.NewService(cajainfra.NewRepository(db), cajainfra.Excel{})
	admin := cajaapp.Acceso{NegocioID: negocio.ID, UsuarioID: jefa, Sucursales: []uuid.UUID{sucursal, otra}, Administra: true}
	cajera := cajaapp.Acceso{NegocioID: negocio.ID, UsuarioID: ana, Sucursales: []uuid.UUID{sucursal}}
	cent := func(v int64) *domain.Centavos { c := domain.Centavos(v); return &c }
	vender := func(usuario uuid.UUID, piezas int, sesion *uuid.UUID) (ventadomain.Venta, error) {
		return ventas.Registrar(negocio.ID, usuario, ventaapp.RegistrarInput{SucursalID: sucursal.String(), FormaPago: ventadomain.PagoEfectivo,
			Recibido: cent(int64(piezas) * 10000), CajaSesionID: sesion, Lineas: []ventaapp.LineaInput{{ProductoNegocioID: oferta.ID.String(), Cantidad: domain.CantidadPiezas(piezas)}}})
	}
	cancelar := func(v ventadomain.Venta) {
		t.Helper()
		_, err := ventas.Cancelar(ventaapp.CancelarComando{NegocioID: negocio.ID, VentaID: v.ID, UsuarioID: jefa, MotivoCodigo: ventadomain.MotivoErrorCaptura, Sucursales: admin.Sucursales})
		ok(err)
	}
	falla := func(err, esperado error) {
		t.Helper()
		if !errors.Is(err, esperado) {
			t.Fatalf("error %v, esperado %v", err, esperado)
		}
	}

	sinCaja, err := vender(ana, 1, nil)
	ok(err)
	if sinCaja.CajaSesionID != nil {
		t.Fatal("sin caja abierta se vende sin caja")
	}

	// Dos primeras aperturas simultáneas: una sola caja y una sola sesión.
	var grupo sync.WaitGroup
	errores := make([]error, 2)
	for i := range errores {
		grupo.Add(1)
		go func() { defer grupo.Done(); _, errores[i] = cajas.Abrir(admin, sucursal, nil, cent(50000)) }()
	}
	grupo.Wait()
	if (errores[0] == nil) == (errores[1] == nil) {
		t.Fatalf("solo una apertura procede: %v", errores)
	}
	abiertas, err := cajas.Abiertas(admin)
	ok(err)
	if len(abiertas) != 1 || abiertas[0].Caja != "Caja 1" {
		t.Fatalf("abiertas: %+v", abiertas)
	}
	sesion := abiertas[0]

	// El ejemplo del plan: 500 + 2,300 − 1,000 = 1,800; contado 1,780, faltan 20.
	grande, err := vender(ana, 20, nil)
	ok(err)
	_, err = vender(beto, 3, &sesion.ID)
	ok(err)
	anulada, err := vender(ana, 2, nil)
	ok(err)
	cancelar(anulada)
	cancelar(sinCaja)
	_, err = cajas.Mover(admin, sesion.ID, cajadomain.MovimientoRetiro, cent(9999999), "Depósito")
	falla(err, cajaapp.ErrRetiroExcede)
	_, err = cajas.Mover(admin, sesion.ID, cajadomain.MovimientoRetiro, cent(100000), " ")
	falla(err, cajaapp.ErrMotivoRequerido)
	_, err = cajas.Mover(admin, sesion.ID, cajadomain.MovimientoRetiro, cent(100000), "Depósito")
	ok(err)
	ok(cajas.AbrirCajon(cajera, sesion.ID, "Dar cambio"))
	actual, err := cajas.Obtener(admin, sesion.ID)
	ok(err)
	if grande.CajaSesionID == nil || *grande.CajaSesionID != sesion.ID || actual.VentasEfectivo != 230000 || actual.Esperado != 180000 || len(actual.Movimientos) != 2 {
		t.Fatalf("esperado al momento: %+v", actual)
	}

	// Asignar la caja a Beto la quita del alcance de Ana, y con ello también su cobro.
	_, err = cajas.Actualizar(admin, sesion.CajaID, cajaapp.GuardarInput{Usuarios: &[]uuid.UUID{beto}})
	ok(err)
	_, err = cajas.Cerrar(cajera, sesion.ID, cent(0), "")
	falla(err, cajaapp.ErrSesionNoEncontrada)
	_, err = vender(ana, 1, &sesion.ID)
	falla(err, ventaapp.ErrCajaCerrada)
	_, err = cajas.Actualizar(admin, sesion.CajaID, cajaapp.GuardarInput{Usuarios: &[]uuid.UUID{uuid.New()}})
	falla(err, cajaapp.ErrPersonaInvalida)
	inactiva := false
	_, err = cajas.Actualizar(admin, sesion.CajaID, cajaapp.GuardarInput{Usuarios: &[]uuid.UUID{}, Activa: &inactiva})
	falla(err, cajaapp.ErrDesactivarAbierta)
	_, err = cajas.Actualizar(admin, sesion.CajaID, cajaapp.GuardarInput{Usuarios: &[]uuid.UUID{}})
	ok(err)
	ajeno := admin
	ajeno.Sucursales = []uuid.UUID{otra}
	_, err = cajas.Obtener(ajeno, sesion.ID)
	falla(err, cajaapp.ErrSesionNoEncontrada)

	corte, err := cajas.Cerrar(cajera, sesion.ID, cent(178000), "")
	ok(err)
	if corte.Esperado != 180000 || *corte.Diferencia != -2000 || corte.CerradaPor != "ana@example.com" {
		t.Fatalf("corte: %+v", corte)
	}
	_, err = cajas.Cerrar(cajera, sesion.ID, cent(178000), "")
	falla(err, cajaapp.ErrCajaCerrada)
	_, err = vender(ana, 1, &sesion.ID)
	falla(err, ventaapp.ErrCajaCerrada)

	// Cancelar algo ya cortado sale de la caja abierta ahora y no reescribe el corte.
	segunda, err := cajas.Abrir(admin, sucursal, nil, cent(300000))
	ok(err)
	cancelar(grande)
	segunda, err = cajas.Obtener(admin, segunda.ID)
	ok(err)
	if segunda.Esperado != 100000 || segunda.Salidas != 200000 || segunda.Movimientos[0].Tipo != cajadomain.MovimientoCancelacion {
		t.Fatalf("cancelación de otro corte: %+v", segunda)
	}
	if corte, err = cajas.Obtener(admin, sesion.ID); err != nil || corte.Esperado != 180000 || corte.VentasEfectivo != 230000 {
		t.Fatalf("el corte no cambia: %+v %v", corte, err)
	}

	// Ventas durante el cierre: cada una queda dentro de lo esperado o no entra en la sesión.
	segundaID := segunda.ID
	for i := 0; i < 12; i++ {
		grupo.Add(1)
		go func() {
			defer grupo.Done()
			if _, err := vender(ana, 1, &segundaID); err != nil && !errors.Is(err, ventaapp.ErrCajaCerrada) {
				t.Errorf("venta durante el cierre: %v", err)
			}
		}()
	}
	segunda, err = cajas.Cerrar(admin, segunda.ID, cent(0), "")
	ok(err)
	grupo.Wait()
	var enSesion int64
	ok(db.Raw(`SELECT COALESCE(SUM(total_centavos), 0) FROM ventas WHERE caja_sesion_id = ? AND estado = 'PAGADA'`, segunda.ID).Scan(&enSesion).Error)
	if int64(segunda.VentasEfectivo) != enSesion {
		t.Fatalf("el corte dice %d y la sesión vendió %d", segunda.VentasEfectivo, enSesion)
	}

	// Dos cajas abiertas: hay que elegir.
	nombre := "Caja 2"
	caja2, err := cajas.Crear(admin, sucursal, cajaapp.GuardarInput{Nombre: &nombre})
	ok(err)
	_, err = cajas.Crear(admin, sucursal, cajaapp.GuardarInput{Nombre: &nombre})
	falla(err, cajaapp.ErrNombreRepetido)
	_, err = cajas.Abrir(admin, sucursal, nil, cent(0))
	falla(err, cajaapp.ErrElegirCaja)
	for _, id := range []uuid.UUID{caja2.ID, sesion.CajaID} {
		_, err = cajas.Abrir(admin, sucursal, &id, cent(0))
		ok(err)
	}
	_, err = vender(beto, 1, nil)
	falla(err, ventaapp.ErrElegirCaja)

	// Reportes: personas = periodo = Excel.
	hoy := domain.Periodo{Nombre: "hoy"}
	reportes := ventaapp.NewReporteService(ventasRepo, ventainfra.Excel{})
	reporte, err := reportes.Obtener(negocio.ID, admin.Sucursales, hoy, true)
	ok(err)
	listado, err := ventas.Listar(negocio.ID, ventaapp.Filtro{Sucursales: admin.Sucursales, Periodo: "hoy"})
	ok(err)
	if reporte.Totales.Vendido != listado.Resumen.Vendido || reporte.Totales.Cancelaciones != 3 || len(reporte.Personas) < 1 ||
		*reporte.Totales.Utilidad != reporte.Totales.Vendido*40/100 {
		t.Fatalf("reporte %+v, resumen %+v", reporte.Totales, listado.Resumen)
	}
	for _, persona := range reporte.Personas {
		var suma domain.Centavos
		for _, producto := range persona.Productos {
			suma += producto.Vendido
		}
		if suma != persona.Vendido {
			t.Fatalf("productos de %s: %d de %d", persona.Nombre, suma, persona.Vendido)
		}
	}
	dia := reporte.Desde.In(zona(t)).Format("2006-01-02")
	rango, err := reportes.Obtener(negocio.ID, admin.Sucursales, domain.Periodo{Desde: dia, Hasta: dia}, false)
	ok(err)
	if !rango.Desde.Equal(reporte.Desde) || !rango.Hasta.Equal(reporte.Hasta) || rango.Totales.Utilidad != nil || rango.Personas[0].Utilidad != nil || rango.Personas[0].Productos[0].Utilidad != nil {
		t.Fatalf("las fechas de hoy equivalen a «hoy» y sin permiso no hay utilidad: %+v", rango)
	}
	_, err = reportes.Obtener(negocio.ID, admin.Sucursales, domain.Periodo{Desde: "2026-02-01", Hasta: "2026-01-01"}, false)
	falla(err, domain.ErrPeriodoInvalido)

	leer := func(archivo []byte, hoja string) [][]string {
		t.Helper()
		libro, err := excelize.OpenReader(bytes.NewReader(archivo))
		ok(err)
		defer libro.Close()
		filas, err := libro.GetRows(hoja, excelize.Options{RawCellValue: true})
		ok(err)
		return filas
	}
	archivo, err := reportes.Exportar(negocio.ID, admin.Sucursales, hoy, false)
	ok(err)
	if filas := leer(archivo, "Tickets"); len(filas)-1 != len(listado.Items) || strings.Contains(strings.Join(filas[0], ","), "Utilidad") {
		t.Fatalf("tickets del Excel: %d de %d", len(filas)-1, len(listado.Items))
	}
	if filas := leer(archivo, "Por persona"); len(filas)-1 != len(reporte.Personas) {
		t.Fatalf("personas del Excel: %v", filas)
	}
	archivo, err = cajas.ExportarCortes(admin, hoy)
	ok(err)
	filas := leer(archivo, "Cortes de caja")
	if len(filas) != 3 || filas[2][10] != "1800" || filas[2][11] != "1780" || filas[2][12] != "-20" {
		t.Fatalf("cortes del Excel: %v", filas)
	}

	// La migración del rol Cajero corre una vez y respeta que después se quite el permiso.
	rol := negociodomain.Rol{NegocioID: negocio.ID, Codigo: "CAJERO", Nombre: "Cajero", Activo: true}
	ok(db.Create(&rol).Error)
	permisos := func() (total int64) {
		ok(db.Raw(`SELECT COUNT(*) FROM permisos_rol pr JOIN permisos p ON p.id = pr.permiso_id WHERE pr.rol_id = ? AND p.codigo = 'caja.contar'`, rol.ID).Scan(&total).Error)
		return
	}
	ok(db.Exec(`DELETE FROM migraciones_aplicacion WHERE clave = 'caja_rol_cajero_v1'`).Error)
	ok(negocioinfra.MigrateRolCajeroCaja(db))
	if permisos() != 1 {
		t.Fatal("el rol Cajero recibe caja.contar")
	}
	ok(db.Exec(`DELETE FROM permisos_rol WHERE rol_id = ?`, rol.ID).Error)
	ok(negocioinfra.MigrateRolCajeroCaja(db))
	if permisos() != 0 {
		t.Fatal("la migración no se repite")
	}
}

func zona(t *testing.T) *time.Location {
	t.Helper()
	lugar, err := time.LoadLocation("America/Mexico_City")
	if err != nil {
		t.Fatal(err)
	}
	return lugar
}
