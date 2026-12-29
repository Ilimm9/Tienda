package database

import (
	"strings"
	"sync"
	"testing"

	compraapp "tienda/backend/internal/application/compra"
	precioapp "tienda/backend/internal/application/precio"
	compradomain "tienda/backend/internal/domain/compra"
)

// TestCompraSinComprobante revisa el folio interno, que no haya impuestos y el cambio de tipo al editar.
func TestCompraSinComprobante(t *testing.T) {
	f := nuevoComprasFixture(t)
	crear := func(detalles ...compraapp.CrearDetalleInput) (compradomain.CompraProveedor, error) {
		input := f.entrada(detalles...)
		input.TipoDocumento, input.FolioDocumento = compradomain.DocumentoSinComprobante, "INVENTADO"
		return f.compras.Create(f.negocio.ID, f.usuario.ID, input)
	}
	tasas := func() [2]float64 {
		t.Helper()
		items, err := f.compras.ListProductos(f.negocio.ID, f.proveedor.ID)
		if err != nil {
			t.Fatal(err)
		}
		for _, item := range items {
			if item.ID == f.productos["Gomilocas"] && item.TasaIEPS != nil && item.TasaIVA != nil {
				return [2]float64{*item.TasaIEPS, *item.TasaIVA}
			}
		}
		t.Fatal("el producto no tiene tasas recordadas")
		return [2]float64{}
	}
	editar := func(compra compradomain.CompraProveedor, cambiar func(*compraapp.EditarCompraInput)) (compradomain.CompraProveedor, error) {
		input := edicion(compra)
		input.TotalDocumento = compra.TotalDocumento
		cambiar(&input)
		return f.compras.Edit(f.negocio.ID, f.usuario.ID, compra.ID, input)
	}
	renglon := func(compra compradomain.CompraProveedor, costo, ieps, iva float64) []compraapp.EditarDetalleInput {
		id := compra.Detalles[0].ID.String()
		fila := f.renglon("Gomilocas", costo, tasa(ieps), tasa(iva))
		fila.ImporteRenglon = &costo
		return []compraapp.EditarDetalleInput{{ID: &id, CrearDetalleInput: fila}}
	}

	conTicket := f.comprar(t, f.entrada(f.renglon("Gomilocas", 240, tasa(0.08), tasa(0.16))))
	recordadas := tasas()

	primera, err := crear(f.renglon("Gomilocas", 240, tasa(0), tasa(0)))
	if err != nil || primera.FolioDocumento != "SC-000001" || primera.Total != 240 || primera.Impuestos != 0 || primera.Detalles[0].CostoPieza != 20 {
		t.Fatalf("primera: %+v %v", primera, err)
	}
	if tasas() != recordadas {
		t.Fatal("una compra sin comprobante no debe cambiar las tasas del producto")
	}
	if _, err := crear(f.renglon("Gomilocas", 240, tasa(0), tasa(0.16))); err == nil || !strings.Contains(err.Error(), "IVA") {
		t.Fatalf("no debe aceptar impuestos: %v", err)
	}
	segunda, err := crear(f.renglon("Leche", 100, nil, nil))
	if err != nil || segunda.FolioDocumento != "SC-000002" {
		t.Fatalf("un intento rechazado no gasta folio: %+v %v", segunda.FolioDocumento, err)
	}

	var grupo sync.WaitGroup
	var candado sync.Mutex
	folios := map[string]bool{}
	for range 6 {
		grupo.Add(1)
		fila := f.renglon("Leche", 100, tasa(0), tasa(0))
		input := f.entrada(fila)
		input.TipoDocumento, input.FolioDocumento = compradomain.DocumentoSinComprobante, ""
		go func() {
			defer grupo.Done()
			compra, err := f.compras.Create(f.negocio.ID, f.usuario.ID, input)
			candado.Lock()
			defer candado.Unlock()
			if err != nil {
				t.Errorf("simultánea: %v", err)
			}
			folios[compra.FolioDocumento] = true
		}()
	}
	grupo.Wait()
	if len(folios) != 6 || !folios["SC-000008"] {
		t.Fatalf("folios simultáneos: %v", folios)
	}

	// Sin comprobante → ticket: pide el folio impreso. Guardar sin cambiar el tipo conserva el folio.
	misma, err := editar(primera, func(i *compraapp.EditarCompraInput) { i.FolioDocumento = "" })
	if err != nil || misma.FolioDocumento != "SC-000001" {
		t.Fatalf("conserva el folio: %v %v", misma.FolioDocumento, err)
	}
	for _, folio := range []string{"", "SC-000001"} {
		if _, err := editar(primera, func(i *compraapp.EditarCompraInput) { i.TipoDocumento, i.FolioDocumento = "TICKET", folio }); err == nil {
			t.Fatalf("el ticket exige su folio impreso, llegó %q", folio)
		}
	}
	ticket, err := editar(primera, func(i *compraapp.EditarCompraInput) { i.TipoDocumento, i.FolioDocumento = "TICKET", "A-55" })
	if err != nil || ticket.TipoDocumento != "TICKET" || ticket.FolioDocumento != "A-55" {
		t.Fatalf("a ticket: %+v %v", ticket, err)
	}

	// Factura → sin comprobante: hay que quitar los impuestos; el importe es lo pagado.
	aSinComprobante := func(i *compraapp.EditarCompraInput) { i.TipoDocumento = compradomain.DocumentoSinComprobante }
	if _, err := editar(conTicket, aSinComprobante); err == nil {
		t.Fatal("con impuestos y costos sin validar debe rechazarse")
	}
	pagado := conTicket.Total
	cambiada, err := editar(conTicket, func(i *compraapp.EditarCompraInput) {
		aSinComprobante(i)
		i.Detalles = renglon(conTicket, pagado, 0, 0)
	})
	if err != nil || cambiada.FolioDocumento != "SC-000009" || cambiada.Impuestos != 0 || cambiada.Total != pagado {
		t.Fatalf("a sin comprobante: %+v %v", cambiada, err)
	}
	if tasas() != recordadas {
		t.Fatal("editar a sin comprobante no debe cambiar las tasas del producto")
	}

	// Con el costo validado solo cambia el documento.
	validada := f.comprar(t, f.entrada(f.renglon("Gomilocas", 240, tasa(0.08), tasa(0.16))))
	propuesta := f.propuesta(t, validada.Detalles[0].ID)
	if _, err := f.precios.Authorize(f.negocio.ID, f.usuario.ID, propuesta.ID, precioapp.AutorizarInput{Costo: propuesta.CostoCapturado, Margen: 0.5, PrecioVenta: 40, ConfirmarCosto: true}); err != nil {
		t.Fatal(err)
	}
	corregida, err := editar(validada, aSinComprobante)
	if err != nil || corregida.FolioDocumento != "SC-000010" || corregida.Total != validada.Total {
		t.Fatalf("validada: %+v %v", corregida, err)
	}

	sinFolio := f.entrada(f.renglon("Leche", 100, tasa(0), tasa(0)))
	sinFolio.FolioDocumento = " "
	if _, err := f.compras.Create(f.negocio.ID, f.usuario.ID, sinFolio); err == nil {
		t.Fatal("ticket y factura siguen exigiendo folio")
	}
}
