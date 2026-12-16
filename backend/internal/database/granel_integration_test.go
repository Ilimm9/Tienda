package database

import (
	"errors"
	"math"
	"strings"
	"sync"
	"testing"

	compraapp "tienda/backend/internal/application/compra"
	inventarioapp "tienda/backend/internal/application/inventario"
	precioapp "tienda/backend/internal/application/precio"
	ventaapp "tienda/backend/internal/application/venta"
	"tienda/backend/internal/domain"
	ventadomain "tienda/backend/internal/domain/venta"
	"tienda/backend/internal/infrastructure"
	inventarioinfra "tienda/backend/internal/infrastructure/inventario"
	ventainfra "tienda/backend/internal/infrastructure/venta"

	"github.com/google/uuid"
)

// TestGranel recorre un producto por kilo: compra por peso real, precio, venta, cancelación, merma, edición y suspensión.
func TestGranel(t *testing.T) {
	f := nuevoComprasFixture(t)
	productos := infrastructure.NewProductRepository(f.db)
	ventas := ventaapp.NewService(ventainfra.NewRepository(f.db))
	mermas := inventarioapp.NewMermaService(inventarioinfra.NewMermaRepository(f.db))
	hoy := domain.Periodo{Nombre: "hoy"}

	kg := func(texto string) *domain.Cantidad {
		valor, err := domain.ParseCantidad(texto)
		if err != nil {
			t.Fatal(err)
		}
		return &valor
	}
	base := func(id uuid.UUID) uuid.UUID {
		var fila struct{ ProductoID uuid.UUID }
		f.db.Raw(`SELECT producto_id FROM producto_negocio WHERE id = ?`, id).Scan(&fila)
		return fila.ProductoID
	}
	esperarStock := func(id uuid.UUID, esperado float64) {
		t.Helper()
		var stock float64
		f.db.Raw(`SELECT stock_actual FROM inventario_sucursal WHERE producto_negocio_id = ? AND sucursal_id = ?`, id, f.sucursal.ID).Scan(&stock)
		if stock != esperado {
			t.Fatalf("stock %v, se esperaba %v", stock, esperado)
		}
	}
	vender := func(lineas ...ventaapp.LineaInput) (ventadomain.Venta, error) {
		recibido := ventadomain.Centavos(100_000_00)
		return ventas.Registrar(f.negocio.ID, f.usuario.ID, ventaapp.RegistrarInput{SucursalID: f.sucursal.ID.String(), FormaPago: ventadomain.PagoEfectivo, Recibido: &recibido, Lineas: lineas})
	}

	// Compra: una caja, 48.5 kg reales, $900; el producto se crea desde la compra.
	fila := compraapp.CrearDetalleInput{UnidadMedidaID: f.caja.ID.String(), CantidadEmpaques: 1, CostoEmpaque: 900, TasaIEPS: tasa(0), TasaIVA: tasa(0),
		ProductoNuevo: true, NombreProductoNuevo: "Jitomate", VentaPor: domain.VentaPorKilo}
	if _, err := f.compras.Create(f.negocio.ID, f.usuario.ID, f.entrada(fila)); err == nil || !strings.Contains(err.Error(), "kg") {
		t.Fatalf("a granel se exige el peso: %v", err)
	}
	fila.CantidadRecibida = kg("48.5")
	compra := f.comprar(t, f.entrada(fila))
	detalle := compra.Detalles[0]
	jitomate := detalle.ProductoNegocioID
	esperarStock(jitomate, 48.5)
	if detalle.PiezasBuenas != 1 || detalle.CostoPieza != 18.5567 || detalle.VentaPor != domain.VentaPorKilo {
		t.Fatalf("renglón: %+v", detalle)
	}
	piezas := f.renglon("Leche", 100, tasa(0), tasa(0))
	piezas.CantidadRecibida = kg("3")
	if _, err := f.compras.Create(f.negocio.ID, f.usuario.ID, f.entrada(piezas)); err == nil {
		t.Fatal("un producto por pieza no acepta peso")
	}
	pendientes, err := f.precios.ListPending(f.negocio.ID, f.sucursal.ID, precioapp.FiltroPendientes{})
	if err != nil || len(pendientes) != 1 || pendientes[0].CostoCapturado != 18.5567 || pendientes[0].CantidadRecibida != 48500 || !strings.Contains(pendientes[0].Nota, "48.500 kg") {
		t.Fatalf("propuesta: %+v %v", pendientes, err)
	}

	// Editar el peso recibido mueve solo la diferencia.
	id := detalle.ID.String()
	edicion := compraapp.EditarCompraInput{TipoDocumento: compra.TipoDocumento, FolioDocumento: compra.FolioDocumento, FechaDocumento: "2026-11-01", FechaRecepcion: "2026-11-03", FormaPago: "EFECTIVO"}
	fila.ProductoNuevo, fila.ProductoNegocioID, fila.CantidadRecibida = false, jitomate.String(), kg("50.25")
	edicion.Detalles = []compraapp.EditarDetalleInput{{ID: &id, CrearDetalleInput: fila}}
	if _, err := f.compras.Edit(f.negocio.ID, f.usuario.ID, compra.ID, edicion); err != nil {
		t.Fatal(err)
	}
	esperarStock(jitomate, 50.25)
	edicion.Detalles[0].CantidadRecibida = kg("48.5")
	if _, err := f.compras.Edit(f.negocio.ID, f.usuario.ID, compra.ID, edicion); err != nil {
		t.Fatal(err)
	}
	esperarStock(jitomate, 48.5)
	if _, err := f.compras.Suspend(f.negocio.ID, f.usuario.ID, compra.ID, "prueba"); err != nil {
		t.Fatal(err)
	}
	esperarStock(jitomate, 0)
	if _, err := f.compras.Reactivate(f.negocio.ID, f.usuario.ID, compra.ID, ""); err != nil {
		t.Fatal(err)
	}
	esperarStock(jitomate, 48.5)
	pendientes, _ = f.precios.ListPending(f.negocio.ID, f.sucursal.ID, precioapp.FiltroPendientes{})
	if _, err := f.precios.Authorize(f.negocio.ID, f.usuario.ID, pendientes[0].ID, precioapp.AutorizarInput{Costo: 18.5567, Margen: 0.7245, PrecioVenta: 32}); err != nil {
		t.Fatal(err)
	}

	// Venta: 0.350 kg × $32 = $11.20, junto con piezas enteras.
	if err := f.db.Exec(`UPDATE inventario_sucursal SET stock_actual = 10 WHERE producto_negocio_id = ?`, f.productos["Leche"]).Error; err != nil {
		t.Fatal(err)
	}
	busqueda, err := ventas.Buscar(f.negocio.ID, f.sucursal.ID, "jito", false)
	if err != nil || len(busqueda.Items) != 1 || busqueda.Items[0].VentaPor != domain.VentaPorKilo || busqueda.Items[0].Existencia != 48500 {
		t.Fatalf("búsqueda: %+v %v", busqueda, err)
	}
	pesar := func(texto string) ventaapp.LineaInput {
		return ventaapp.LineaInput{ProductoNegocioID: jitomate.String(), Cantidad: *kg(texto)}
	}
	leche := ventaapp.LineaInput{ProductoNegocioID: f.productos["Leche"].String(), Cantidad: domain.CantidadPiezas(2)}
	venta, err := vender(pesar("0.350"), leche)
	if err != nil {
		t.Fatal(err)
	}
	if venta.Total != 1120+5400 || venta.Piezas != 3 || venta.Lineas[0].Importe != 1120 || *venta.Lineas[0].CantidadMilesimas != 350 || venta.Lineas[1].CantidadMilesimas != nil {
		t.Fatalf("venta: %+v", venta)
	}
	if venta.Atendio == "" || !venta.Cancelable {
		t.Fatalf("el ticket recién cobrado debe decir quién atendió: %+v", venta)
	}
	esperarStock(jitomate, 48.15)
	leche.Cantidad = 1500
	if _, err := vender(leche); !errors.Is(err, ventaapp.ErrVentaInvalida) {
		t.Fatalf("no se vende media pieza: %v", err)
	}
	var falta *ventadomain.ExistenciaInsuficienteError
	if _, err := vender(pesar("48.151")); !errors.As(err, &falta) || !strings.Contains(err.Error(), "48.150 kg") {
		t.Fatalf("existencia: %v", err)
	}
	reportes := ventaapp.NewReporteService(ventainfra.NewRepository(f.db), ventainfra.Excel{})
	reporte, err := reportes.Obtener(f.negocio.ID, []uuid.UUID{f.sucursal.ID}, hoy, true)
	// Utilidad: 1120 − round(1856 × 0.35) + 2 × (2700 − 2100).
	if err != nil || reporte.Totales.Kilos != 350 || reporte.Totales.Piezas != 3 || *reporte.Totales.Utilidad != 1120-650+1200 {
		t.Fatalf("reporte: %+v %v", reporte.Totales, err)
	}
	if _, err := reportes.Exportar(f.negocio.ID, []uuid.UUID{f.sucursal.ID}, hoy, true); err != nil {
		t.Fatal(err)
	}
	if _, err := ventas.Cancelar(ventaapp.CancelarComando{NegocioID: f.negocio.ID, VentaID: venta.ID, UsuarioID: f.usuario.ID, MotivoCodigo: ventadomain.MotivoErrorCaptura, Sucursales: []uuid.UUID{f.sucursal.ID}}); err != nil {
		t.Fatal(err)
	}
	esperarStock(jitomate, 48.5)

	// Merma: 1.2 kg a costo, sin dejar el inventario en negativo.
	merma := inventarioapp.MermaInput{SucursalID: f.sucursal.ID, Cantidad: *kg("1.2"), Motivo: "CADUCO"}
	if err := mermas.Registrar(f.negocio.ID, base(jitomate), f.usuario.ID, merma); err != nil {
		t.Fatal(err)
	}
	esperarStock(jitomate, 47.3)
	merma.Cantidad = *kg("47.301")
	var insuficiente *inventarioapp.ExistenciaInsuficienteError
	if err := mermas.Registrar(f.negocio.ID, base(jitomate), f.usuario.ID, merma); !errors.As(err, &insuficiente) {
		t.Fatalf("merma mayor al inventario: %v", err)
	}
	merma.Cantidad = *kg("0.5")
	if err := mermas.Registrar(f.negocio.ID, base(f.productos["Leche"]), f.usuario.ID, merma); err == nil {
		t.Fatal("la merma por pieza es entera")
	}
	if err := mermas.Registrar(uuid.New(), base(jitomate), f.usuario.ID, merma); err == nil {
		t.Fatal("otro negocio no puede registrar merma")
	}
	lista, err := mermas.Listar(f.negocio.ID, f.sucursal.ID, hoy, true)
	if err != nil || len(lista.Items) != 1 || lista.Items[0].Cantidad != 1200 || lista.Items[0].VentaPor != domain.VentaPorKilo || *lista.Perdido != domain.Centavos(math.Round(1.2*1856)) {
		t.Fatalf("mermas: %+v %v", lista, err)
	}
	if lista, _ = mermas.Listar(f.negocio.ID, f.sucursal.ID, hoy, false); lista.Perdido != nil || lista.Items[0].Perdido != nil {
		t.Fatal("sin permiso no se ve el costo")
	}
	if _, err := f.compras.Suspend(f.negocio.ID, f.usuario.ID, compra.ID, "ya se vendió"); err == nil {
		t.Fatal("no se suspende una compra cuya mercancía ya salió")
	}

	// «Se vende por» solo cambia con stock 0.
	pieza := domain.VentaPorPieza
	cambio := domain.UpdateProductInput{SucursalID: f.sucursal.ID, Nombre: "Jitomate", PrecioVenta: 32, VentaPor: &pieza, UsuarioID: f.usuario.ID, PuedeCambiarPrecio: true}
	if err := productos.Update(f.negocio.ID, base(jitomate), cambio); err == nil || !strings.Contains(err.Error(), "stock") {
		t.Fatalf("con existencias no cambia: %v", err)
	}
	cambio.VentaPor = nil
	if err := productos.Update(f.negocio.ID, base(jitomate), cambio); err != nil {
		t.Fatal(err)
	}

	// Dos ventas simultáneas del último kilo: solo una pasa.
	if _, err := vender(pesar("46.3")); err != nil {
		t.Fatal(err)
	}
	esperarStock(jitomate, 1)
	var grupo sync.WaitGroup
	resultados := make([]error, 2)
	for i := range resultados {
		grupo.Add(1)
		go func() {
			defer grupo.Done()
			_, resultados[i] = vender(pesar("0.6"))
		}()
	}
	grupo.Wait()
	if (resultados[0] == nil) == (resultados[1] == nil) {
		t.Fatalf("debía pasar exactamente una: %v", resultados)
	}
	esperarStock(jitomate, 0.4)
	ultima, err := vender(pesar("0.4"))
	if err != nil {
		t.Fatal(err)
	}
	esperarStock(jitomate, 0)

	// Ya en 0 se puede vender por pieza; las ventas y compras por kilo no regresan como piezas.
	cambio.VentaPor = &pieza
	if err := productos.Update(f.negocio.ID, base(jitomate), cambio); err != nil {
		t.Fatal(err)
	}
	if _, err := ventas.Cancelar(ventaapp.CancelarComando{NegocioID: f.negocio.ID, VentaID: ultima.ID, UsuarioID: f.usuario.ID, MotivoCodigo: ventadomain.MotivoErrorCaptura, Sucursales: []uuid.UUID{f.sucursal.ID}}); !errors.Is(err, ventaapp.ErrVentaPorCambio) {
		t.Fatalf("cancelar con otra medida: %v", err)
	}
	esperarStock(jitomate, 0)
	if err := Init(f.db); err != nil {
		t.Fatalf("reiniciar la API con ventas a granel: %v", err)
	}
}
