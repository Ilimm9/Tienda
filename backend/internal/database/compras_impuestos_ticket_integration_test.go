package database

import (
	"testing"

	compraapp "tienda/backend/internal/application/compra"
	"tienda/backend/internal/domain"
	compradomain "tienda/backend/internal/domain/compra"

	"github.com/google/uuid"
)

func incluye(v bool) *bool { return &v }

func (f *comprasFixture) impuestosProveedor(t *testing.T) (iva, ieps *bool) {
	t.Helper()
	var p domain.Proveedor
	if err := f.db.First(&p, "id = ?", f.proveedor.ID).Error; err != nil {
		t.Fatal(err)
	}
	return p.IVAIncluido, p.IEPSIncluido
}

func (f *comprasFixture) compraGuardada(t *testing.T, id uuid.UUID) compradomain.CompraProveedor {
	t.Helper()
	var c compradomain.CompraProveedor
	if err := f.db.First(&c, "id = ?", id).Error; err != nil {
		t.Fatal(err)
	}
	return c
}

func TestComprasImpuestosDelTicket(t *testing.T) {
	f := nuevoComprasFixture(t)

	if iva, ieps := f.impuestosProveedor(t); iva != nil || ieps != nil {
		t.Fatal("un proveedor sin compras no tiene nada recordado")
	}

	t.Run("IVA incluido e IEPS aparte: solo se suma el IEPS", func(t *testing.T) {
		input := f.entrada(f.renglon("Arroz", 87, tasa(0), tasa(.16)), f.renglon("Leche", 142.69, tasa(.08), tasa(0)))
		total := 241.11
		input.IVAIncluido, input.TotalDocumento = true, &total
		compra := f.comprar(t, input)
		if compra.Subtotal != 229.69 || compra.IVA != 12 || compra.IEPS != 11.42 || compra.Impuestos != 11.42 || compra.Total != 241.11 {
			t.Fatalf("totales: %+v", compra)
		}
		if arroz, leche := f.propuesta(t, compra.Detalles[0].ID), f.propuesta(t, compra.Detalles[1].ID); !cerca(arroz.CostoCapturado, 7.25) || !cerca(leche.CostoCapturado, 12.8425) {
			t.Fatalf("costos: %v y %v", arroz.CostoCapturado, leche.CostoCapturado)
		}
		// El costo de Validar costos se calcula en SQL: debe dar lo mismo.
		if item := f.pendiente(t, compra.Detalles[0].ID); !cerca(item.CostoCapturado, 7.25) {
			t.Fatalf("costo en Validar costos: %v", item.CostoCapturado)
		}
		if iva, ieps := f.impuestosProveedor(t); iva == nil || !*iva || ieps == nil || *ieps {
			t.Fatal("no se recordó cómo vienen los impuestos del proveedor")
		}

		cambio := edicion(compra)
		cambio.TotalDocumento = &total
		cambio.Detalles = []compraapp.EditarDetalleInput{renglonEditado(compra.Detalles[0], 1, 87), renglonEditado(compra.Detalles[1], 1, 142.69)}
		if _, err := f.compras.Edit(f.negocio.ID, f.usuario.ID, compra.ID, cambio); err != nil {
			t.Fatal(err)
		}
		if c := f.compraGuardada(t, compra.ID); !c.IVAIncluido || c.IEPSIncluido || c.Total != 241.11 {
			t.Fatalf("editar sin mencionar los impuestos debe conservarlos: %+v", c)
		}
		total = 255.03
		cambio.IVAIncluido = incluye(false)
		if _, err := f.compras.Edit(f.negocio.ID, f.usuario.ID, compra.ID, cambio); err != nil {
			t.Fatal(err)
		}
		if c := f.compraGuardada(t, compra.ID); c.IVAIncluido || c.IVA != 13.92 || c.Total != 255.03 {
			t.Fatalf("al pasar el IVA a aparte se suma: %+v", c)
		}
	})

	t.Run("sin mencionarlos se suman al final, como siempre", func(t *testing.T) {
		compra := f.comprar(t, f.entrada(f.renglon("Arroz", 100, tasa(.08), tasa(.16))))
		if compra.IVAIncluido || compra.IEPSIncluido || compra.Total != 125.28 || compra.Impuestos != 25.28 {
			t.Fatalf("%+v", compra)
		}
	})

	t.Run("refresco: el IEPS por litro se recuerda y no lleva tasa", func(t *testing.T) {
		renglon := f.renglon("Gomilocas", 116, tasa(0), tasa(.16))
		renglon.IEPSCuota = true
		input := f.entrada(renglon)
		total := 116.0
		input.IVAIncluido, input.IEPSIncluido, input.TotalDocumento = true, true, &total
		compra := f.comprar(t, input)
		if compra.IEPS != 0 || compra.Total != 116 || !compra.Detalles[0].IEPSCuota {
			t.Fatalf("%+v", compra)
		}
		productos, err := f.compras.ListProductos(f.negocio.ID, f.proveedor.ID, f.sucursal.ID)
		if err != nil {
			t.Fatal(err)
		}
		for _, p := range productos {
			if p.ID == f.productos["Gomilocas"] && !p.IEPSCuota {
				t.Fatal("no se recordó el refresco")
			}
		}
		renglon.TasaIEPS = tasa(.08)
		if _, err := f.compras.Create(f.negocio.ID, f.usuario.ID, f.entrada(renglon)); err == nil {
			t.Fatal("un refresco no lleva tasa de IEPS")
		}
	})

	t.Run("el servidor rechaza un total que suma lo incluido y ajustar un IEPS incluido", func(t *testing.T) {
		input := f.entrada(f.renglon("Arroz", 100, tasa(0), tasa(.16)))
		input.IVAIncluido = true
		if _, err := f.compras.Create(f.negocio.ID, f.usuario.ID, input); err == nil {
			t.Fatal("116 no es el total si el IVA ya viene en los 100")
		}
		input = f.entrada(f.renglon("Arroz", 100, tasa(.08), tasa(0)))
		total := 100.0
		input.IEPSIncluido, input.IEPSAjustado, input.TotalDocumento = true, tasa(5), &total
		if _, err := f.compras.Create(f.negocio.ID, f.usuario.ID, input); err == nil {
			t.Fatal("un IEPS incluido no se ajusta")
		}
	})

	t.Run("el Excel separa lo incluido y la suma sigue dando el total", func(t *testing.T) {
		input := f.entrada(f.renglon("Arroz", 116, tasa(0), tasa(.16)))
		total := 116.0
		input.IVAIncluido, input.TotalDocumento = true, &total
		compra := f.comprar(t, input)
		compras, err := f.compras.ListExport(f.negocio.ID, compraapp.FiltroExportacion{SucursalID: f.sucursal.ID, CompraIDs: []uuid.UUID{compra.ID}})
		if err != nil {
			t.Fatal(err)
		}
		if r := compras[0].Renglones[0]; r.Subtotal != 100 || r.IVA != 16 || compras[0].Total != 116 {
			t.Fatalf("%+v", r)
		}
	})
}
