package database

import (
	"reflect"
	"strings"
	"testing"

	app "tienda/backend/internal/application/compra"
	"tienda/backend/internal/domain"
	cd "tienda/backend/internal/domain/compra"
	"tienda/backend/internal/infrastructure"
	repo "tienda/backend/internal/infrastructure/compra"

	"github.com/google/uuid"
)

func TestCompraCajaSurtida(t *testing.T) {
	f := nuevoComprasFixture(t)
	n, s, u := f.negocio.ID, f.sucursal.ID, f.usuario.ID
	productos := infrastructure.NewProductRepository(f.db)
	f.compras.ConAltaVariante(infrastructure.AltaVarianteCompra{Catalogo: productos})
	variantes := []domain.CreateProductVariantInput{}
	for _, sabor := range []string{"Coco", "Chamoy"} {
		variantes = append(variantes, domain.CreateProductVariantInput{GenerarSKUInterno: true, PrecioVenta: 15, Atributos: []domain.ProductVariantAttributeInput{{Nombre: "Sabor", Valor: sabor}}})
	}
	if err := productos.Create(n, domain.CreateProductInput{Nombre: "Paleta mini", SucursalID: s, UsuarioID: u, CostoProveedor: 9.5, Variantes: variantes}); err != nil {
		t.Fatal(err)
	}
	productosCompra, err := f.compras.ListProductos(n, f.proveedor.ID, s)
	if err != nil {
		t.Fatal(err)
	}
	var familia uuid.UUID
	for _, p := range productosCompra {
		if p.FamiliaProductoID != nil && p.FamiliaNombre == "Paleta mini" {
			familia = *p.FamiliaProductoID
		}
	}
	datos, err := f.compras.Variantes(n, s, familia)
	if err != nil || len(datos.Variantes) != 2 || datos.PrecioReferencia != 15 || datos.Variantes[0].CostoVigente == nil || *datos.Variantes[0].CostoVigente != 9.5 {
		t.Fatalf("variantes: %+v %v", datos, err)
	}
	codigo := "7501234567890"
	nueva := func(nombre string, codigo *string) *app.VarianteNuevaInput {
		return &app.VarianteNuevaInput{Atributos: []app.AtributoInput{{Nombre: "Sabor", Valor: nombre}}, PrecioVenta: 15, CodigoBarras: codigo}
	}
	caja := f.renglon("Arroz", 0, tasa(.08), tasa(.16))
	caja.ProductoNegocioID = datos.Variantes[0].ProductoNegocioID.String()
	caja.ImporteRenglon = tasa(245)
	caja.Descuento = 5
	caja.CantidadEmpaques = 2
	caja.Reparto = []app.RepartoInput{{ProductoNegocioID: caja.ProductoNegocioID, Piezas: 10}, {ProductoNegocioID: datos.Variantes[1].ProductoNegocioID.String(), Piezas: 8}, {VarianteNueva: nueva("Mango", &codigo), Piezas: 6}}
	input := f.entrada(caja, f.renglon("Arroz", 100, tasa(0), tasa(0)))
	input.TotalDocumento = tasa(400.67)
	compra := f.comprar(t, input)
	if len(compra.Detalles) != 4 {
		t.Fatal("faltan detalles")
	}
	for i, piezas := range []int{10, 8, 6} {
		d := compra.Detalles[i]
		if d.CajaSurtidaID == nil || *d.CajaSurtidaID != *compra.Detalles[0].CajaSurtidaID || *d.CajaSubtotal != 240 || d.PiezasBuenas != piezas || d.Subtotal != float64(10*piezas) || d.ProductoNuevo != (i == 2) || d.TasaIEPS != .08 || d.TasaIVA != .16 {
			t.Fatalf("detalle %d: %+v", i, d)
		}
		var inv []domain.InventarioSucursal
		if err := f.db.Where("sucursal_id=? AND producto_negocio_id=?", s, d.ProductoNegocioID).Find(&inv).Error; err != nil || len(inv) != 1 || inv[0].StockActual != float64(piezas) {
			t.Fatalf("inventario: %v %v", inv, err)
		}
		if p := f.propuesta(t, d.ID); p.PiezasBuenas != piezas || p.CostoCapturado != cd.CostoFinal(compra, d) {
			t.Fatal("propuesta incorrecta")
		}
	}
	var sku string
	if err := f.db.Raw(`SELECT sku_interno FROM producto_negocio pn JOIN producto_variante_atributos a ON a.producto_variante_id=pn.producto_variante_id JOIN producto_codigos c ON c.producto_variante_id=pn.producto_variante_id WHERE pn.id=? AND a.valor='Mango' AND c.codigo=?`, compra.Detalles[2].ProductoNegocioID, codigo).Scan(&sku).Error; err != nil || sku == "" {
		t.Fatalf("alta incompleta: %v", err)
	}
	antes, err := f.compras.View(n, compra.ID)
	if err != nil {
		t.Fatal(err)
	}
	ed := edicion(compra)
	ed.Detalles = []app.EditarDetalleInput{renglonEditado(compra.Detalles[3], 1, 110)}
	if _, err := f.compras.Edit(n, u, compra.ID, ed); err == nil {
		t.Fatal("permitió descuadre omitiendo el total")
	}
	ed.TotalDocumento = tasa(410.67)
	if _, err := f.compras.Edit(n, u, compra.ID, ed); err != nil {
		t.Fatal(err)
	}
	despues, err := f.compras.View(n, compra.ID)
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range antes.Renglones {
		if r.CajaSurtidaID != nil {
			for _, d := range despues.Renglones {
				if r.ID == d.ID && !reflect.DeepEqual(r, d) {
					t.Fatal("recalculó la caja")
				}
			}
		}
	}
	ed.Detalles = append(ed.Detalles, renglonEditado(compra.Detalles[0], 1, 1))
	if _, err := f.compras.Edit(n, u, compra.ID, ed); err == nil {
		t.Fatal("permitió editar la caja")
	}
	archivo, _, err := app.NewService(f.compras).ConExportador(repo.NewExcel()).Exportar(n, app.FiltroExportacion{SucursalID: s, CompraIDs: []uuid.UUID{compra.ID}})
	if err != nil {
		t.Fatal(err)
	}
	filas, err := leerExcel(t, archivo).GetRows("hoja 1")
	if err != nil || len(filas) != 5 || filas[0][32] != "Caja surtida" || filas[0][33] != "Total del ticket" {
		t.Fatal("Excel incorrecto")
	}
	// La primera caja llega a crear otra variante antes de encontrar el código duplicado en la segunda.
	otra := caja
	otra.Reparto = []app.RepartoInput{{Piezas: 24, VarianteNueva: nueva("Fresa", nil)}}
	caja.Reparto[2].VarianteNueva = nueva("Sandía", &codigo)
	fallo := f.entrada(otra, caja)
	fallo.TotalDocumento = tasa(601.34)
	if _, err := f.compras.Create(n, u, fallo); err == nil || !strings.Contains(err.Error(), "código") {
		t.Fatalf("duplicado: %v", err)
	}
	if _, err := f.compras.Suspend(n, u, compra.ID, "prueba"); err != nil {
		t.Fatal(err)
	}
	lista, err := f.compras.Variantes(n, s, familia)
	if err != nil || len(lista.Variantes) != 3 {
		t.Fatalf("variantes tras reversión y suspensión: %d %v", len(lista.Variantes), err)
	}
	var count int64
	if err := f.db.Model(&cd.CompraProveedorDetalle{}).Count(&count).Error; err != nil || count != 4 {
		t.Fatal("reversión incompleta")
	}
	if _, err := f.compras.Reactivate(n, u, compra.ID, ""); err != nil {
		t.Fatal(err)
	}
}

func TestCompraAnteriorSinTotal(t *testing.T) {
	f := nuevoComprasFixture(t)
	n, u := f.negocio.ID, f.usuario.ID
	c := f.comprar(t, f.entrada(f.renglon("Arroz", 120, tasa(0), tasa(0))))
	if err := f.db.Model(&c).Update("total_documento", nil).Error; err != nil {
		t.Fatal(err)
	}
	vista, err := f.compras.View(n, c.ID)
	if err != nil || vista.TotalDocumento != nil || vista.Renglones[0].ImporteRenglon != nil {
		t.Fatal("lectura anterior incorrecta")
	}
	ed := edicion(c)
	ed.Detalles = []app.EditarDetalleInput{renglonEditado(c.Detalles[0], 2, 120)}
	editada, err := f.compras.Edit(n, u, c.ID, ed)
	if err != nil || editada.Total != 240 || editada.TotalDocumento != nil {
		t.Fatalf("edición anterior: %v", err)
	}
	if _, err := f.compras.Suspend(n, u, c.ID, "prueba"); err != nil || f.stock(t, "Arroz") != 0 {
		t.Fatalf("suspensión: %v", err)
	}
	archivo, _, err := app.NewService(f.compras).ConExportador(repo.NewExcel()).Exportar(n, app.FiltroExportacion{SucursalID: f.sucursal.ID, IncluirSuspendidas: true})
	if err != nil {
		t.Fatal(err)
	}
	x := leerExcel(t, archivo)
	for _, celda := range []string{"AE2", "AG2", "AH2"} {
		if v, err := x.GetCellValue("hoja 1", celda); err != nil || v != "" {
			t.Errorf("columna anterior %s = %s", celda, v)
		}
	}
}

func TestCompraImporteExacto(t *testing.T) {
	f := nuevoComprasFixture(t)
	n, u := f.negocio.ID, f.usuario.ID
	entrada := f.renglon("Arroz", 0, tasa(0), tasa(0))
	entrada.CantidadEmpaques = 3
	entrada.ImporteRenglon = tasa(804.01)
	input := f.entrada(entrada)
	for _, total := range []*float64{nil, tasa(804), tasa(804.02)} {
		input.TotalDocumento = total
		if _, err := f.compras.Create(n, u, input); err == nil || f.stock(t, "Arroz") != 0 {
			t.Fatalf("ticket inválido afectó el inventario: %v", err)
		}
	}
	input.TotalDocumento = tasa(804.01)
	c := f.comprar(t, input)
	d := c.Detalles[0]
	if d.CostoEmpaque != 268 || d.Subtotal != 804.01 || c.ImportePagado != 804.01 {
		t.Fatal("el ticket perdió el centavo")
	}
	ed := edicion(c)
	ed.Detalles = []app.EditarDetalleInput{renglonEditado(d, 3, 268)}
	guardada, err := f.compras.Edit(n, u, c.ID, ed)
	if err != nil || guardada.Total != 804.01 || guardada.Detalles[0].ImporteRenglon == nil {
		t.Fatalf("perdió el importe al editar: %v", err)
	}
	ed.Detalles[0].ImporteRenglon = tasa(804.02)
	if _, err := f.compras.Edit(n, u, c.ID, ed); err == nil {
		t.Fatal("se aceptó un centavo de más")
	}
	ed.TotalDocumento = tasa(804.02)
	guardada, err = f.compras.Edit(n, u, c.ID, ed)
	if err != nil || guardada.Total != 804.02 || *guardada.TotalDocumento != 804.02 {
		t.Fatalf("edición por importe: %v", err)
	}
	ed.Detalles[0].PorPrecioEmpaque = true
	ed.Detalles[0].ImporteRenglon = nil
	ed.TotalDocumento = tasa(804)
	guardada, err = f.compras.Edit(n, u, c.ID, ed)
	if err != nil || guardada.Total != 804 || guardada.Detalles[0].ImporteRenglon != nil {
		t.Fatalf("edición por precio: %v", err)
	}
}
