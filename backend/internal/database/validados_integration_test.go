package database

import (
	"bytes"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	compraapp "tienda/backend/internal/application/compra"
	precioapp "tienda/backend/internal/application/precio"
	preciodomain "tienda/backend/internal/domain/precio"
	precioinfra "tienda/backend/internal/infrastructure/precio"

	"github.com/google/uuid"
	"github.com/xuri/excelize/v2"
)

func (f *comprasFixture) deshacer(t *testing.T, propuestaID uuid.UUID) {
	t.Helper()
	if _, err := f.precios.Deshacer(f.negocio.ID, f.usuario.ID, propuestaID, "costo mal capturado"); err != nil {
		t.Fatal(err)
	}
}

// noDeshace comprueba que se rechaza, que la vista previa da la misma razón y que nada cambió.
func (f *comprasFixture) noDeshace(t *testing.T, nombre string, propuestaID uuid.UUID, razon string) {
	t.Helper()
	antes := f.vigente(t, nombre)
	_, err := f.precios.Deshacer(f.negocio.ID, f.usuario.ID, propuestaID, "x")
	var impedido *precioapp.ErrNoDeshacer
	if !errors.As(err, &impedido) || !strings.Contains(impedido.Motivo, razon) {
		t.Fatalf("esperaba «%s»: %v", razon, err)
	}
	previa, err := f.precios.RevisarDeshacer(f.negocio.ID, propuestaID)
	if err != nil || previa.Impedimento != impedido.Motivo {
		t.Fatalf("la vista previa no coincide: %+v %v", previa, err)
	}
	if ahora := f.vigente(t, nombre); ahora.PrecioVenta != antes.PrecioVenta || ahora.CostoVigente != antes.CostoVigente {
		t.Fatalf("cambió lo vigente: %+v", ahora)
	}
}

func (f *comprasFixture) espera(t *testing.T, nombre string, costo, precio float64) {
	t.Helper()
	if v := f.vigente(t, nombre); !cerca(v.CostoVigente, costo) || !cerca(v.PrecioVenta, precio) {
		t.Fatalf("%s: costo %v precio %v; esperaba %v y %v", nombre, v.CostoVigente, v.PrecioVenta, costo, precio)
	}
}

func TestDeshacerValidacion(t *testing.T) {
	f := nuevoComprasFixture(t)
	n, u, s := f.negocio.ID, f.usuario.ID, f.sucursal.ID
	servicio := precioapp.NewService(f.precios, precioinfra.Excel{})

	t.Run("validar, deshacer, editar y validar otra vez", func(t *testing.T) {
		f.fijarPrecio(t, "Leche", 21, 27)
		margen := f.vigente(t, "Leche").Margen
		compra := f.recibir(t, "2026-11-10", "Leche", 24)
		detalle := compra.Detalles[0].ID
		if err := f.validar(t, detalle, 30); err != nil {
			t.Fatal(err)
		}
		propuesta := f.propuesta(t, detalle)
		cambio := edicion(compra)
		cambio.Detalles = []compraapp.EditarDetalleInput{renglonEditado(compra.Detalles[0], 1, 23*12)}
		total := 23.0 * 12
		cambio.TotalDocumento = &total
		if _, err := f.compras.Edit(n, u, compra.ID, cambio); err == nil {
			t.Fatal("con el costo validado no debe dejar cambiar productos")
		}
		previa, err := servicio.RevisarDeshacer(n, propuesta.ID)
		if err != nil || previa.Impedimento != "" || previa.SoloReabre || previa.Costo != 24 || previa.Precio != 30 || previa.CostoAnterior != 21 || previa.PrecioAnterior != 27 {
			t.Fatalf("vista previa: %+v %v", previa, err)
		}
		f.espera(t, "Leche", 24, 30)
		for _, motivo := range []string{"", "   "} {
			if _, err := servicio.Deshacer(n, u, propuesta.ID, motivo); !errors.Is(err, precioapp.ErrMotivoDeshacer) {
				t.Fatalf("sin motivo: %v", err)
			}
		}
		if _, err := servicio.Deshacer(n, u, propuesta.ID, strings.Repeat("ñ", precioapp.MaxMotivo+1)); !errors.Is(err, precioapp.ErrMotivoLargo) {
			t.Fatalf("motivo largo: %v", err)
		}
		if _, err := servicio.Deshacer(n, u, propuesta.ID, " costo mal capturado "); err != nil {
			t.Fatal(err)
		}
		f.espera(t, "Leche", 21, 27)
		if m := f.vigente(t, "Leche").Margen; m == nil || margen == nil || !cerca(*m, *margen) {
			t.Fatalf("margen: %v, antes %v", m, margen)
		}
		if p := f.propuesta(t, detalle); p.Estado != preciodomain.EstadoPendiente || p.CostoAutorizado != nil || p.PrecioAutorizado != nil || p.AutorizadoPorUsuarioID != nil || p.AutorizadoEn != nil {
			t.Fatalf("propuesta: %+v", p)
		}
		if _, err := servicio.Deshacer(n, u, propuesta.ID, "otra vez"); !errors.Is(err, precioapp.ErrNoValidado) {
			t.Fatalf("deshacer dos veces: %v", err)
		}
		editada, err := f.compras.Edit(n, u, compra.ID, cambio)
		if err != nil {
			t.Fatal(err)
		}
		if err := f.validar(t, editada.Detalles[0].ID, 29); err != nil {
			t.Fatal(err)
		}
		f.espera(t, "Leche", 23, 29)
		historial, err := servicio.ListHistory(n, s, f.productos["Leche"], 10)
		if err != nil || len(historial) < 3 {
			t.Fatalf("historial: %d %v", len(historial), err)
		}
		if e := historial[1]; e.Origen != preciodomain.OrigenValidacionDeshecha || *e.Motivo != "costo mal capturado" || *e.PrecioAnterior != 30 || *e.PrecioNuevo != 27 || e.Usuario != f.usuario.Correo {
			t.Fatalf("evento de deshacer: %+v", e)
		}
		if historial[0].FolioDocumento != compra.FolioDocumento {
			t.Fatalf("documento: %+v", historial[0])
		}
	})

	t.Run("la misma propuesta se valida, deshace y valida varias veces", func(t *testing.T) {
		f.fijarPrecio(t, "Arroz", 20, 30)
		detalle := f.recibir(t, "2026-11-11", "Arroz", 22).Detalles[0].ID
		for _, precio := range []float64{33, 34, 35} {
			if err := f.validar(t, detalle, precio); err != nil {
				t.Fatal(err)
			}
			f.espera(t, "Arroz", 22, precio)
			f.deshacer(t, f.propuesta(t, detalle).ID)
			f.espera(t, "Arroz", 20, 30)
		}
	})

	t.Run("dos compras se deshacen en orden", func(t *testing.T) {
		f.fijarPrecio(t, "Arroz", 20, 30)
		primera := f.recibir(t, "2026-11-12", "Arroz", 22).Detalles[0].ID
		segunda := f.recibir(t, "2026-11-13", "Arroz", 25).Detalles[0].ID
		if err := errors.Join(f.validar(t, primera, 32), f.validar(t, segunda, 36)); err != nil {
			t.Fatal(err)
		}
		f.noDeshace(t, "Arroz", f.propuesta(t, primera).ID, "Deshaz primero esa validación")
		f.deshacer(t, f.propuesta(t, segunda).ID)
		f.espera(t, "Arroz", 22, 32)
		f.deshacer(t, f.propuesta(t, primera).ID)
		f.espera(t, "Arroz", 20, 30)
	})

	t.Run("un ajuste manual intermedio lo impide y dice cuál", func(t *testing.T) {
		f.fijarPrecio(t, "Gomilocas", 19, 28)
		detalle := f.recibir(t, "2026-11-14", "Gomilocas", 20).Detalles[0].ID
		if err := f.validar(t, detalle, 31); err != nil {
			t.Fatal(err)
		}
		if _, err := f.precios.AdjustPrice(n, u, f.productos["Gomilocas"], precioapp.AjustarPrecioInput{SucursalID: s, PrecioVenta: 33, Motivo: "competencia"}); err != nil {
			t.Fatal(err)
		}
		f.noDeshace(t, "Gomilocas", f.propuesta(t, detalle).ID, f.usuario.Correo+" cambió el precio a $33.00 el ")
	})

	t.Run("un cambio que no dejó historial también lo impide", func(t *testing.T) {
		f.fijarPrecio(t, "Leche", 21, 27)
		detalle := f.recibir(t, "2026-11-15", "Leche", 24).Detalles[0].ID
		if err := f.validar(t, detalle, 30); err != nil {
			t.Fatal(err)
		}
		f.fijarPrecio(t, "Leche", 24, 31)
		f.noDeshace(t, "Leche", f.propuesta(t, detalle).ID, "no son los de esta validación")
	})

	t.Run("una compra vieja que no cambió nada solo se reabre", func(t *testing.T) {
		f.fijarPrecio(t, "Arroz", 20, 30)
		vieja := f.recibir(t, "2026-11-20", "Arroz", 18).Detalles[0].ID
		nueva := f.recibir(t, "2026-11-21", "Arroz", 26).Detalles[0].ID
		if err := errors.Join(f.validar(t, nueva, 38), f.validar(t, vieja, 25)); err != nil {
			t.Fatal(err)
		}
		f.espera(t, "Arroz", 26, 38)
		// Con la vieja validada, regresar la nueva dejaría un costo que ninguna compra respalda.
		f.noDeshace(t, "Arroz", f.propuesta(t, nueva).ID, "Deshaz primero esa validación")
		previa, err := f.precios.RevisarDeshacer(n, f.propuesta(t, vieja).ID)
		if err != nil || !previa.SoloReabre || previa.Impedimento != "" {
			t.Fatalf("vista previa: %+v %v", previa, err)
		}
		f.deshacer(t, f.propuesta(t, vieja).ID)
		f.espera(t, "Arroz", 26, 38)
		if p := f.propuesta(t, vieja); p.Estado != preciodomain.EstadoPendiente {
			t.Fatalf("no se reabrió: %+v", p)
		}
		f.deshacer(t, f.propuesta(t, nueva).ID)
		f.espera(t, "Arroz", 20, 30)
	})

	t.Run("el primer precio vuelve a quedar sin precio y conserva el registro", func(t *testing.T) {
		if err := f.db.Exec(`UPDATE precios_sucursal SET costo_vigente = 0, precio_venta = 0, margen = NULL WHERE sucursal_id = ? AND producto_negocio_id = ?`, s, f.productos["Leche"]).Error; err != nil {
			t.Fatal(err)
		}
		registro := f.vigente(t, "Leche").ID
		detalle := f.recibir(t, "2026-11-22", "Leche", 20).Detalles[0].ID
		if err := f.validar(t, detalle, 28); err != nil {
			t.Fatal(err)
		}
		f.deshacer(t, f.propuesta(t, detalle).ID)
		f.espera(t, "Leche", 0, 0)
		if v := f.vigente(t, "Leche"); v.ID != registro || v.Margen != nil {
			t.Fatalf("registro: %+v", v)
		}
		if err := f.validar(t, detalle, 29); err != nil {
			t.Fatal(err)
		}
		f.espera(t, "Leche", 20, 29)
	})

	t.Run("dos personas deshacen a la vez: una sola queda", func(t *testing.T) {
		f.fijarPrecio(t, "Arroz", 20, 30)
		detalle := f.recibir(t, "2026-11-23", "Arroz", 23).Detalles[0].ID
		if err := f.validar(t, detalle, 34); err != nil {
			t.Fatal(err)
		}
		id := f.propuesta(t, detalle).ID
		errores, salida := make([]error, 2), make(chan struct{})
		var espera sync.WaitGroup
		for i := range errores {
			espera.Add(1)
			go func() {
				defer espera.Done()
				<-salida
				_, errores[i] = f.precios.Deshacer(n, u, id, "a la vez")
			}()
		}
		close(salida)
		espera.Wait()
		if (errores[0] == nil) == (errores[1] == nil) || !errors.Is(errors.Join(errores...), precioapp.ErrNoValidado) {
			t.Fatalf("debe deshacer exactamente una: %v", errores)
		}
		f.espera(t, "Arroz", 20, 30)
		var eventos int64
		f.db.Model(&preciodomain.HistorialCostoPrecioSucursal{}).Where("propuesta_origen_id = ? AND origen = ?", id, preciodomain.OrigenValidacionDeshecha).Count(&eventos)
		if eventos != 1 {
			t.Fatalf("eventos: %d", eventos)
		}
	})

	t.Run("deshacer mientras otra persona cambia el precio no pierde ningún cambio", func(t *testing.T) {
		for range 10 {
			f.fijarPrecio(t, "Arroz", 20, 30)
			detalle := f.recibir(t, "2026-11-24", "Arroz", 23).Detalles[0].ID
			if err := f.validar(t, detalle, 34); err != nil {
				t.Fatal(err)
			}
			id := f.propuesta(t, detalle).ID
			var deshecho, ajuste error
			var espera sync.WaitGroup
			espera.Add(2)
			go func() { defer espera.Done(); _, deshecho = f.precios.Deshacer(n, u, id, "a la vez") }()
			go func() {
				defer espera.Done()
				_, ajuste = f.precios.AdjustPrice(n, u, f.productos["Arroz"], precioapp.AjustarPrecioInput{SucursalID: s, PrecioVenta: 40, Motivo: "a la vez"})
			}()
			espera.Wait()
			var impedido *precioapp.ErrNoDeshacer
			if ajuste != nil || (deshecho != nil && !errors.As(deshecho, &impedido)) {
				t.Fatalf("ajuste %v, deshacer %v", ajuste, deshecho)
			}
			costo := 20.0
			if deshecho != nil {
				costo = 23
			}
			f.espera(t, "Arroz", costo, 40)
		}
	})

	t.Run("una compra suspendida se reactiva antes de deshacer", func(t *testing.T) {
		f.fijarPrecio(t, "Gomilocas", 19, 28)
		compra := f.recibir(t, "2026-11-25", "Gomilocas", 20)
		if err := f.validar(t, compra.Detalles[0].ID, 31); err != nil {
			t.Fatal(err)
		}
		if _, err := f.compras.Suspend(n, u, compra.ID, "devolución"); err != nil {
			t.Fatal(err)
		}
		f.noDeshace(t, "Gomilocas", f.propuesta(t, compra.Detalles[0].ID).ID, "La compra está suspendida")
	})

	t.Run("una validación de la versión anterior no se deshace: su precio anterior no es confiable", func(t *testing.T) {
		f.fijarPrecio(t, "Leche", 21, 27)
		detalle := f.recibir(t, "2026-11-26", "Leche", 24).Detalles[0].ID
		if err := f.validar(t, detalle, 30); err != nil {
			t.Fatal(err)
		}
		id := f.propuesta(t, detalle).ID
		if err := f.db.Exec(`UPDATE historial_costo_precio_sucursal SET propuesta_origen_id = NULL, costo_anterior = NULL, precio_anterior = 0 WHERE propuesta_id = ?`, id).Error; err != nil {
			t.Fatal(err)
		}
		f.noDeshace(t, "Leche", id, "Se validó antes de que existiera «Deshacer»")
		pagina, err := servicio.ListarValidados(n, s, precioapp.FiltroValidados{})
		if err != nil {
			t.Fatal(err)
		}
		for _, item := range pagina.Items {
			if item.ID == id && (item.Etiqueta != precioapp.EtiquetaSinRegistro || item.PrecioAnterior != nil || item.CostoAnterior != nil) {
				t.Fatalf("%+v", item)
			}
		}
		if err := servicio.MarcarEtiquetas(n, u, []uuid.UUID{id}, true); !errors.Is(err, precioapp.ErrNoValidado) {
			t.Fatalf("etiqueta: %v", err)
		}
	})

	t.Run("otro negocio no puede deshacer", func(t *testing.T) {
		f.fijarPrecio(t, "Leche", 21, 27)
		detalle := f.recibir(t, "2026-11-27", "Leche", 24).Detalles[0].ID
		if err := f.validar(t, detalle, 30); err != nil {
			t.Fatal(err)
		}
		if _, err := f.precios.Deshacer(uuid.New(), u, f.propuesta(t, detalle).ID, "x"); !errors.Is(err, precioapp.ErrNoValidado) {
			t.Fatalf("otro negocio: %v", err)
		}
		f.espera(t, "Leche", 24, 30)
	})
}

func TestValidadosYEtiquetas(t *testing.T) {
	f := nuevoComprasFixture(t)
	n, u, s := f.negocio.ID, f.usuario.ID, f.sucursal.ID
	servicio := precioapp.NewService(f.precios, precioinfra.Excel{})
	listar := func(t *testing.T, filtro precioapp.FiltroValidados) precioapp.PaginaValidados {
		t.Helper()
		pagina, err := servicio.ListarValidados(n, s, filtro)
		if err != nil {
			t.Fatal(err)
		}
		return pagina
	}
	validado := func(t *testing.T, id uuid.UUID) precioapp.Validado {
		t.Helper()
		for _, item := range listar(t, precioapp.FiltroValidados{}).Items {
			if item.ID == id {
				return item
			}
		}
		t.Fatalf("no aparece %s", id)
		return precioapp.Validado{}
	}
	nueva := func(t *testing.T, fecha, nombre string, costo, precio float64) uuid.UUID {
		t.Helper()
		detalle := f.recibir(t, fecha, nombre, costo).Detalles[0].ID
		if err := f.validar(t, detalle, precio); err != nil {
			t.Fatal(err)
		}
		return f.propuesta(t, detalle).ID
	}
	f.fijarPrecio(t, "Gomilocas", 19, 28)
	f.fijarPrecio(t, "Leche", 21, 27)
	f.fijarPrecio(t, "Arroz", 20, 30)
	if err := f.db.Exec(`INSERT INTO producto_codigos (id, negocio_id, producto_id, tipo, codigo, es_principal) SELECT gen_random_uuid(), negocio_id, producto_id, 'BARRAS', '0750100', true FROM producto_negocio WHERE id = ?`, f.productos["Leche"]).Error; err != nil {
		t.Fatal(err)
	}
	mismo := nueva(t, "2026-11-01", "Gomilocas", 20, 28)
	leche := nueva(t, "2026-11-02", "Leche", 24, 30)
	arroz := nueva(t, "2026-11-03", "Arroz", 22, 33)

	t.Run("antes y después, con quién y qué documento", func(t *testing.T) {
		item := validado(t, leche)
		if item.Costo != 24 || *item.CostoAnterior != 21 || item.Precio != 30 || *item.PrecioAnterior != 27 || item.PrecioVigente != 30 || item.Codigo != "0750100" ||
			item.Producto != "Leche" || item.Proveedor != f.proveedor.Nombre || item.Usuario != f.usuario.Correo || item.ValidadoEn == nil || item.Etiqueta != precioapp.EtiquetaPendiente {
			t.Fatalf("%+v", item)
		}
		if e := validado(t, mismo).Etiqueta; e != precioapp.EtiquetaSinCambio {
			t.Fatalf("mismo precio: %s", e)
		}
	})

	t.Run("filtros", func(t *testing.T) {
		if p := listar(t, precioapp.FiltroValidados{SoloPendientes: true}); p.Total != 2 || p.Todos != 3 || len(p.Pendientes) != 2 || len(p.Items) != 2 || p.Items[0].ID != arroz {
			t.Fatalf("pendientes: %+v", p)
		}
		otro := uuid.New()
		if p := listar(t, precioapp.FiltroValidados{FiltroPendientes: precioapp.FiltroPendientes{ProveedorID: &otro}}); p.Total != 0 || p.Items == nil {
			t.Fatalf("otro proveedor: %+v", p)
		}
		if p := listar(t, precioapp.FiltroValidados{FiltroPendientes: precioapp.FiltroPendientes{ProveedorID: &f.proveedor.ID}}); p.Total != 3 {
			t.Fatalf("proveedor: %+v", p)
		}
		for texto, total := range map[string]int{"LECHE": 1, "0750100": 1, "depósito": 3, "%": 0, "nada": 0} {
			if p := listar(t, precioapp.FiltroValidados{FiltroPendientes: precioapp.FiltroPendientes{Texto: texto}}); p.Total != total {
				t.Fatalf("%q: %d", texto, p.Total)
			}
		}
		// 23:30 del 5 de noviembre en México ya es día 6 en UTC.
		if err := f.db.Exec(`UPDATE propuestas_costo_precio SET autorizado_en = '2026-11-06T05:30:00Z' WHERE id = ?`, mismo).Error; err != nil {
			t.Fatal(err)
		}
		for dia, total := range map[string]int{"2026-11-04": 0, "2026-11-05": 1, "2026-11-06": 0} {
			fecha, _ := time.Parse("2006-01-02", dia)
			if p := listar(t, precioapp.FiltroValidados{FiltroPendientes: precioapp.FiltroPendientes{Desde: &fecha, Hasta: &fecha}}); p.Total != total {
				t.Fatalf("%s: %d", dia, p.Total)
			}
		}
	})

	t.Run("marcar, desmarcar y conservar quién la cambió", func(t *testing.T) {
		if err := servicio.MarcarEtiquetas(n, u, []uuid.UUID{leche, arroz}, true); err != nil {
			t.Fatal(err)
		}
		primera := validado(t, leche)
		if primera.Etiqueta != precioapp.EtiquetaCambiada || primera.EtiquetaEn == nil || primera.EtiquetaPor != f.usuario.Correo {
			t.Fatalf("%+v", primera)
		}
		if err := servicio.MarcarEtiquetas(n, uuid.New(), []uuid.UUID{leche}, true); err != nil || validado(t, leche).EtiquetaPor != f.usuario.Correo {
			t.Fatalf("cambió quién la marcó: %v", err)
		}
		if err := servicio.MarcarEtiquetas(n, u, []uuid.UUID{leche}, false); err != nil || validado(t, leche).Etiqueta != precioapp.EtiquetaPendiente {
			t.Fatalf("desmarcar: %v", err)
		}
		// Con una sola que no se puede, no se marca ninguna.
		if err := servicio.MarcarEtiquetas(n, u, []uuid.UUID{leche, mismo}, true); !errors.Is(err, precioapp.ErrNoValidado) || validado(t, leche).Etiqueta != precioapp.EtiquetaPendiente {
			t.Fatalf("todas o ninguna: %v", err)
		}
		if err := servicio.MarcarEtiquetas(uuid.New(), u, []uuid.UUID{leche}, true); !errors.Is(err, precioapp.ErrNoValidado) {
			t.Fatalf("otro negocio: %v", err)
		}
	})

	t.Run("Excel con el precio de hoy", func(t *testing.T) {
		if _, err := f.precios.AdjustPrice(n, u, f.productos["Leche"], precioapp.AjustarPrecioInput{SucursalID: s, PrecioVenta: 31, Motivo: "competencia"}); err != nil {
			t.Fatal(err)
		}
		archivo, err := servicio.ExportarEtiquetas(n, s, precioapp.FiltroValidados{})
		if err != nil {
			t.Fatal(err)
		}
		libro, err := excelize.OpenReader(bytes.NewReader(archivo))
		if err != nil {
			t.Fatal(err)
		}
		defer libro.Close()
		filas, err := libro.GetRows("Etiquetas", excelize.Options{RawCellValue: true})
		if err != nil || len(filas) != 2 || strings.Join(filas[0], "|") != "Código|Producto|Precio anterior|Precio nuevo" || strings.Join(filas[1], "|") != "0750100|Leche|27|31" {
			t.Fatalf("%v %v", filas, err)
		}
		if _, err := servicio.ExportarEtiquetas(n, s, precioapp.FiltroValidados{FiltroPendientes: precioapp.FiltroPendientes{Texto: "arroz"}}); !errors.Is(err, precioapp.ErrSinEtiquetas) {
			t.Fatalf("sin pendientes: %v", err)
		}
	})

	t.Run("una validación más nueva reemplaza la etiqueta y al deshacerla vuelve", func(t *testing.T) {
		segunda := nueva(t, "2026-11-08", "Leche", 26, 34)
		if a, b := validado(t, leche).Etiqueta, validado(t, segunda).Etiqueta; a != precioapp.EtiquetaReemplazada || b != precioapp.EtiquetaPendiente {
			t.Fatalf("%s %s", a, b)
		}
		f.deshacer(t, segunda)
		if e := validado(t, leche).Etiqueta; e != precioapp.EtiquetaPendiente {
			t.Fatalf("%s", e)
		}
		if err := servicio.MarcarEtiquetas(n, u, []uuid.UUID{segunda}, true); !errors.Is(err, precioapp.ErrNoValidado) {
			t.Fatalf("marcar deshecha: %v", err)
		}
	})

	t.Run("pagina en el servidor sin repetir ni perder", func(t *testing.T) {
		for range precioapp.PorPagina {
			nueva(t, "2026-11-09", "Arroz", 22, 33)
		}
		vistos := map[uuid.UUID]bool{}
		for pagina := 1; pagina <= 2; pagina++ {
			for _, item := range listar(t, precioapp.FiltroValidados{Pagina: pagina}).Items {
				vistos[item.ID] = true
			}
		}
		ultima := listar(t, precioapp.FiltroValidados{Pagina: 99})
		if ultima.Pagina != 2 || ultima.Total != precioapp.PorPagina+3 || len(vistos) != ultima.Total || len(ultima.Items) != 3 {
			t.Fatalf("página %d, total %d, vistos %d, items %d", ultima.Pagina, ultima.Total, len(vistos), len(ultima.Items))
		}
	})
}
